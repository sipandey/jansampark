import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { enqueueJob } from "@/jobs/queue";
import { MAX_ATTEMPTS, makeContext, runJobs, type JobHandler } from "@/jobs/runner";
import { runTick } from "@/jobs/tick";
import { buildWorld, live, svc, type World } from "./world";

// The tick route reads CRON_SECRET through config; set it before anything loads config.
vi.hoisted(() => {
  process.env.CRON_SECRET = "test-cron-secret";
});
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));

// docs/02 jobs: unique keys, SKIP LOCKED claiming, backoff 1m/5m/25m/2h then failed, IST scheduling.
describe.skipIf(!live)("jobs (hosted dev project)", () => {
  const admin = live ? svc() : (null as never);
  const tag = randomUUID().slice(0, 8);
  const P = `it-${tag}-`; // key prefix isolating this file's jobs from parallel test files
  const T0 = new Date("2098-03-10T00:00:00Z");
  let w: World;
  beforeAll(async () => {
    w = await buildWorld({ signIn: ["adminA", "supportA", "editorA", "ownerA1", "editorB"] });
  });
  afterAll(async () => {
    await w?.cleanup();
    await admin.from("jobs").delete().like("key", `${P}%`);
    await admin.from("jobs").delete().like("key", "%:2098-03-10%");
  });

  const ctxAt = (at: Date) => makeContext(admin, null, { clock: () => at });
  const row = async (key: string) =>
    (await admin.from("jobs").select("*").eq("key", key).single()).data!;
  const ok: JobHandler = async () => {};
  const unique = (s: string) => `${P}${s}-${randomUUID().slice(0, 6)}`;

  it("enqueue is idempotent by key", async () => {
    const key = unique("idem");
    expect(await enqueueJob(admin, { type: "compliance_check", key, payload: { n: 1 } })).toBe(
      true,
    );
    expect(await enqueueJob(admin, { type: "compliance_check", key, payload: { n: 2 } })).toBe(
      false,
    );
    const { data } = await admin.from("jobs").select("payload").eq("key", key);
    expect(data).toEqual([{ payload: { n: 1 } }]); // first write wins
  });

  it("runs a ready job to done and records finish time", async () => {
    const key = unique("ok");
    await enqueueJob(admin, { type: "compliance_check", key });
    const seen: string[] = [];
    const s = await runJobs(
      ctxAt(T0),
      { compliance_check: async (j) => void seen.push(j.key) },
      { keyPrefix: key },
    );
    expect(s).toMatchObject({ claimed: 1, done: 1, retried: 0, failed: 0 });
    expect(seen).toEqual([key]);
    expect(await row(key)).toMatchObject({
      status: "done",
      attempts: 1,
      locked_at: null,
      last_error: null,
    });
  });

  it("does not run jobs scheduled for the future", async () => {
    const key = unique("future");
    await enqueueJob(admin, {
      type: "compliance_check",
      key,
      runAfter: new Date(T0.getTime() + 3_600_000),
    });
    expect((await runJobs(ctxAt(T0), { compliance_check: ok }, { keyPrefix: key })).claimed).toBe(
      0,
    );
    expect(
      (
        await runJobs(
          ctxAt(new Date(T0.getTime() + 3_700_000)),
          { compliance_check: ok },
          { keyPrefix: key },
        )
      ).claimed,
    ).toBe(1);
  });

  it("a failing job backs off 1m, 5m, 25m, 2h and is failed after the 5th attempt", async () => {
    const key = unique("fail");
    await enqueueJob(admin, { type: "compliance_check", key });
    const boom: JobHandler = async () => {
      throw new Error("boom: transient failure");
    };
    let at = T0;
    for (const [attempt, minutes] of [
      [1, 1],
      [2, 5],
      [3, 25],
      [4, 120],
    ] as const) {
      const s = await runJobs(ctxAt(at), { compliance_check: boom }, { keyPrefix: key });
      expect(s).toMatchObject({ claimed: 1, retried: 1, failed: 0 });
      const r = await row(key);
      expect(r).toMatchObject({
        status: "retry",
        attempts: attempt,
        last_error: "boom: transient failure",
      });
      expect(Date.parse(r.run_after) - at.getTime()).toBe(minutes * 60_000);
      // not claimable one second before it is due
      expect(
        (
          await runJobs(
            ctxAt(new Date(Date.parse(r.run_after) - 1000)),
            { compliance_check: ok },
            { keyPrefix: key },
          )
        ).claimed,
      ).toBe(0);
      at = new Date(r.run_after);
    }
    const last = await runJobs(ctxAt(at), { compliance_check: boom }, { keyPrefix: key });
    expect(last).toMatchObject({ claimed: 1, failed: 1, retried: 0 });
    expect(await row(key)).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS });
    expect(
      (
        await runJobs(
          ctxAt(new Date(at.getTime() + 1e10)),
          { compliance_check: ok },
          { keyPrefix: key },
        )
      ).claimed,
    ).toBe(0);
  });

  it("an unknown job type fails visibly instead of being dropped", async () => {
    const key = unique("nohandler");
    await enqueueJob(admin, { type: "compliance_check", key });
    await runJobs(ctxAt(T0), {}, { keyPrefix: key });
    expect(await row(key)).toMatchObject({
      status: "retry",
      last_error: "no handler for job type compliance_check",
    });
  });

  it("a hung handler times out and is retried", async () => {
    const key = unique("hang");
    await enqueueJob(admin, { type: "compliance_check", key });
    const s = await runJobs(
      ctxAt(T0),
      { compliance_check: () => new Promise(() => {}) },
      { keyPrefix: key, jobTimeoutMs: 100 },
    );
    expect(s.retried).toBe(1);
    expect((await row(key)).last_error).toMatch(/timed out/);
  });

  it("concurrent claimers never get the same job (FOR UPDATE SKIP LOCKED)", async () => {
    const prefix = unique("claim");
    for (let i = 0; i < 12; i++)
      await enqueueJob(admin, { type: "compliance_check", key: `${prefix}-${i}` });
    const claims = await Promise.all(
      [1, 2, 3].map(() =>
        admin.rpc("claim_jobs", { p_limit: 5, p_now: T0.toISOString(), p_key_prefix: prefix }),
      ),
    );
    const ids = claims.flatMap((c) => (c.data ?? []).map((j) => j.id));
    expect(new Set(ids).size).toBe(ids.length); // no duplicates
    expect(ids.length).toBe(12);
    expect(
      claims.every((c) => c.data!.every((j) => j.status === "running" && j.attempts === 1)),
    ).toBe(true);
  });

  it("reclaims a job whose worker died (stale lock) but not a freshly running one", async () => {
    const stale = unique("stale");
    const fresh = unique("fresh");
    await enqueueJob(admin, { type: "compliance_check", key: stale });
    await enqueueJob(admin, { type: "compliance_check", key: fresh });
    await admin
      .from("jobs")
      .update({
        status: "running",
        attempts: 1,
        locked_at: new Date(T0.getTime() - 20 * 60_000).toISOString(),
      })
      .eq("key", stale);
    await admin
      .from("jobs")
      .update({
        status: "running",
        attempts: 1,
        locked_at: new Date(T0.getTime() - 60_000).toISOString(),
      })
      .eq("key", fresh);
    const got = await admin.rpc("claim_jobs", {
      p_limit: 10,
      p_now: T0.toISOString(),
      p_key_prefix: P,
    });
    const keys = (got.data ?? []).map((j) => j.key);
    expect(keys).toContain(stale);
    expect(keys).not.toContain(fresh);
    expect((got.data ?? []).find((j) => j.key === stale)!.attempts).toBe(2);
  });

  it("client roles cannot claim, read or write jobs", async () => {
    expect((await w.users.adminA.client.rpc("claim_jobs", { p_limit: 1 })).error).not.toBeNull();
    expect((await w.users.adminA.client.from("jobs").select("*").limit(1)).error).not.toBeNull();
  });

  describe("tick scheduling in IST", () => {
    const prefix = "daily_plan:2098-03-10";
    it("schedules the daily plan from 03:30 IST on, once per date; nothing before", async () => {
      const calls: string[] = [];
      const record: JobHandler = async (j) => void calls.push(j.key);
      const run = (iso: string) =>
        runTick(ctxAt(new Date(iso)), { handlers: { daily_plan: record }, keyPrefix: prefix });

      expect((await run("2098-03-09T21:58:00Z")).planned).toBeNull(); // 03:28 IST on the 10th
      expect((await admin.from("jobs").select("id").eq("key", prefix)).data).toEqual([]);

      const at330 = await run("2098-03-09T22:00:00Z"); // 03:30 IST
      expect(at330).toMatchObject({ planned: "2098-03-10", done: 1 });
      expect(calls).toEqual([prefix]);

      expect((await run("2098-03-10T05:00:00Z")).done).toBe(0); // later the same day: same key, not enqueued again
      expect((await admin.from("jobs").select("id").eq("key", prefix)).data).toHaveLength(1);
    });

    it("23:59 IST still targets that day; 00:01 IST has nothing due until 03:30", async () => {
      const { dailyPlanDue } = await import("@/jobs/schedule");
      expect(dailyPlanDue(new Date("2098-03-10T18:29:00Z"))).toBe("2098-03-10");
      expect(dailyPlanDue(new Date("2098-03-10T18:31:00Z"))).toBeNull();
    });

    it("the real daily_plan handler enqueues one prepare_drafts per active profile, idempotently", async () => {
      const { handlers } = await import("@/jobs/handlers");
      const ctx = ctxAt(new Date("2098-03-10T05:00:00Z"));
      const job = {
        id: 0,
        type: "daily_plan",
        key: prefix,
        payload: { date: "2098-03-10" },
        status: "running",
        attempts: 1,
        run_after: "",
        locked_at: null,
        last_error: null,
        created_at: "",
        finished_at: null,
      };
      await handlers.daily_plan!(job, ctx);
      await handlers.daily_plan!(job, ctx);
      for (const p of [w.A1, w.A2, w.B1]) {
        expect(
          (await admin.from("jobs").select("id").eq("key", `prepare:${p}:2098-03-10`)).data,
        ).toHaveLength(1);
      }
      await admin.from("profiles").update({ active: false }).eq("id", w.A2);
      await admin.from("jobs").delete().eq("key", `prepare:${w.A2}:2098-03-10`);
      await handlers.daily_plan!(job, ctx);
      expect(
        (await admin.from("jobs").select("id").eq("key", `prepare:${w.A2}:2098-03-10`)).data,
      ).toEqual([]); // inactive: skipped
    });
  });

  describe("/api/jobs/tick auth", () => {
    it("rejects missing or wrong secrets with 401 and never runs jobs", async () => {
      const { GET } = await import("@/app/api/jobs/tick/route");
      for (const h of [
        undefined,
        "Bearer nope",
        "test-cron-secret",
        "bearer test-cron-secret",
        "Bearer test-cron-secre",
      ]) {
        const res = await GET(
          new Request("http://localhost:3000/api/jobs/tick", {
            headers: h ? { authorization: h } : {},
          }),
        );
        expect(res.status, String(h)).toBe(401);
      }
    });

    it("accepts the right secret and returns the run summary", async () => {
      vi.doMock("@/jobs/tick", () => ({
        runTick: async () => ({ claimed: 0, done: 0, retried: 0, failed: 0, planned: null }),
      }));
      vi.resetModules();
      const { GET } = await import("@/app/api/jobs/tick/route");
      const res = await GET(
        new Request("http://localhost:3000/api/jobs/tick", {
          headers: { authorization: "Bearer test-cron-secret" },
        }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ claimed: 0, planned: null });
      vi.doUnmock("@/jobs/tick");
    });
  });

  describe("admin jobs API", () => {
    const req = (url: string, jwt?: string, method = "GET", body?: unknown) =>
      new Request(`http://localhost:3000${url}`, {
        method,
        headers: {
          ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
          "content-type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    it("lists and retries failed jobs for support and org_admin only", async () => {
      vi.resetModules();
      const key = unique("admin");
      await enqueueJob(admin, { type: "compliance_check", key });
      await admin
        .from("jobs")
        .update({ status: "failed", attempts: 5, last_error: "gave up" })
        .eq("key", key);
      const { GET } = await import("@/app/api/admin/jobs/route");
      const { POST } = await import("@/app/api/admin/jobs/[id]/retry/route");
      for (const who of [w.users.supportA, w.users.adminA]) {
        const res = await GET(req("/api/admin/jobs?status=failed", who.jwt));
        expect(res.status).toBe(200);
        expect((await res.json()).jobs.some((j: { key: string }) => j.key === key)).toBe(true);
      }
      for (const who of [w.users.editorA, w.users.ownerA1, w.users.editorB])
        expect((await GET(req("/api/admin/jobs", who.jwt))).status).toBe(403);
      expect((await GET(req("/api/admin/jobs"))).status).toBe(401);
      expect((await GET(req("/api/admin/jobs?status=bogus", w.users.adminA.jwt))).status).toBe(400);

      const id = (await row(key)).id;
      const ctx = (i: number) => ({ params: Promise.resolve({ id: String(i) }) });
      expect(
        (await POST(req(`/api/admin/jobs/${id}/retry`, w.users.editorA.jwt, "POST"), ctx(id)))
          .status,
      ).toBe(403);
      expect(
        (await POST(req(`/api/admin/jobs/${id}/retry`, w.users.supportA.jwt, "POST"), ctx(id)))
          .status,
      ).toBe(200);
      expect(await row(key)).toMatchObject({ status: "retry", attempts: 0 });
      expect(
        (await POST(req(`/api/admin/jobs/${id}/retry`, w.users.supportA.jwt, "POST"), ctx(id)))
          .status,
      ).toBe(409); // no longer failed
      expect(
        (
          await POST(req(`/api/admin/jobs/abc/retry`, w.users.supportA.jwt, "POST"), {
            params: Promise.resolve({ id: "abc" }),
          })
        ).status,
      ).toBe(400);
    });

    it("run-plan is org_admin only and enqueues a re-runnable prepare_drafts job", async () => {
      const { POST } = await import("@/app/api/admin/run-plan/route");
      const post = (jwt: string | undefined, body: unknown) =>
        POST(req("/api/admin/run-plan", jwt, "POST", body));
      expect((await post(w.users.editorA.jwt, { profileId: w.A1 })).status).toBe(403);
      expect((await post(w.users.supportA.jwt, { profileId: w.A1 })).status).toBe(403);
      expect((await post(undefined, { profileId: w.A1 })).status).toBe(401);
      expect((await post(w.users.adminA.jwt, { profileId: "nope" })).status).toBe(400);
      expect((await post(w.users.adminA.jwt, { profileId: w.B1, date: "2098-03-10" })).status).toBe(
        403,
      ); // other org's profile
      const a = await post(w.users.adminA.jwt, { profileId: w.A1, date: "2098-03-10" });
      const b = await post(w.users.adminA.jwt, { profileId: w.A1, date: "2098-03-10" });
      expect([a.status, b.status]).toEqual([200, 200]);
      const { data } = await admin
        .from("jobs")
        .select("key")
        .like("key", `prepare:${w.A1}:2098-03-10:manual:%`);
      expect(data).toHaveLength(2);
    });
  });
});
