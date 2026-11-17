import { z } from "zod";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AiClient, type TaskSpec } from "@/ai/client";
import { fixture, FakeTransport, jsonReply } from "../fixtures/gemini/fake";
import { buildWorld, live, type World } from "./world";

// docs/06: budget first, structured output with one retry, usage logging; docs/11: fakes, no network.
describe.skipIf(!live)("AI client (hosted dev project, fake Gemini)", () => {
  let w: World;
  beforeAll(async () => {
    w = await buildWorld({ signIn: [] });
  });
  afterAll(async () => {
    await w?.cleanup();
  });

  const schema = z.object({ answer: z.string() });
  const spec = (profileId: string | null): TaskSpec<z.infer<typeof schema>> => ({
    task: "rank",
    profileId,
    tier: "lite",
    system: "sys",
    input: { q: "hello" },
    schema,
    maxOutputTokens: 50,
  });
  const make = (t: FakeTransport) => {
    const sleeps: number[] = [];
    const client = new AiClient({
      db: w.admin,
      transport: t,
      models: { text: "model-text", lite: "model-lite", transcribe: "model-tr" },
      sleep: async (ms) => void sleeps.push(ms),
    });
    return { client, sleeps };
  };
  const usage = async (profileId: string) =>
    (await w.admin.from("ai_usage").select("*").eq("profile_id", profileId).order("id")).data!;
  const setBudget = (paise: number) =>
    w.admin.from("profiles").update({ ai_budget_paise: paise }).eq("id", w.A1);

  it("returns validated data and logs usage (task, model, tokens, cost, ok)", async () => {
    await setBudget(15000);
    const t = new FakeTransport().enqueue(jsonReply({ answer: "hi" }, 123, 45));
    const { client } = make(t);
    const r = await client.runTask(spec(w.A1));
    expect(r).toEqual({ ok: true, data: { answer: "hi" }, model: "model-lite" });
    expect(t.calls[0]).toMatchObject({ model: "model-lite", system: "sys", timeoutMs: 20_000 });
    expect(JSON.parse(t.calls[0]!.input)).toEqual({ q: "hello" });
    expect((t.calls[0]!.jsonSchema as { properties: object }).properties).toHaveProperty("answer");
    const rows = await usage(w.A1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      task: "rank",
      model: "model-lite",
      input_tokens: 123,
      output_tokens: 45,
      ok: true,
    });
    expect(rows[0]!.est_cost_paise).toBeGreaterThanOrEqual(1);
  });

  it("tolerates a code-fenced JSON reply", async () => {
    const t = new FakeTransport().enqueue({ text: '```json\n{"answer":"fenced"}\n```' });
    expect(await make(t).client.runTask(spec(w.A1))).toMatchObject({
      ok: true,
      data: { answer: "fenced" },
    });
  });

  it("invalid JSON: retries once with the error appended, then succeeds", async () => {
    const t = new FakeTransport().enqueue(
      fixture("rank", "invalid-json"),
      jsonReply({ answer: "second try" }),
    );
    const r = await make(t).client.runTask(spec(w.A1));
    expect(r).toMatchObject({ ok: true, data: { answer: "second try" } });
    expect(t.calls).toHaveLength(2);
    expect(t.calls[1]!.input).toContain("Your previous reply was invalid");
  });

  it("invalid twice: reason 'invalid' (caller falls back) and both calls are logged as failed", async () => {
    const before = (await usage(w.A1)).length;
    const t = new FakeTransport().enqueue(
      fixture("rank", "invalid-json"),
      jsonReply({ wrong: true }),
    );
    expect(await make(t).client.runTask(spec(w.A1))).toEqual({ ok: false, reason: "invalid" });
    const rows = (await usage(w.A1)).slice(before);
    expect(rows.map((r) => r.ok)).toEqual([false, false]);
  });

  it("429 is retried once with jitter; twice in a row gives 'error'; a 400 is not retried", async () => {
    const ok = new FakeTransport().enqueue(
      fixture("rank", "rate-limited"),
      jsonReply({ answer: "after 429" }),
    );
    const a = make(ok);
    expect(await a.client.runTask(spec(w.A1))).toMatchObject({ ok: true });
    expect(ok.calls).toHaveLength(2);
    expect(a.sleeps).toHaveLength(1);
    expect(a.sleeps[0]).toBeGreaterThanOrEqual(200);

    const bad = new FakeTransport().enqueue({ error: 503 }, { error: 503 });
    expect(await make(bad).client.runTask(spec(w.A1))).toEqual({ ok: false, reason: "error" });
    expect(bad.calls).toHaveLength(2);

    const client400 = new FakeTransport().enqueue({ error: 400 });
    expect(await make(client400).client.runTask(spec(w.A1))).toEqual({
      ok: false,
      reason: "error",
    });
    expect(client400.calls).toHaveLength(1);
  });

  it("over budget: no paid call at all, nothing logged, reason 'budget'", async () => {
    await setBudget(0);
    const before = (await usage(w.A1)).length;
    const t = new FakeTransport().enqueue(jsonReply({ answer: "never" }));
    expect(await make(t).client.runTask(spec(w.A1))).toEqual({ ok: false, reason: "budget" });
    expect(t.calls).toHaveLength(0);
    expect((await usage(w.A1)).length).toBe(before);
  });

  it("budget counts this IST month's spend only, and includes it before the next call", async () => {
    await w.admin.from("profiles").update({ ai_budget_paise: 100 }).eq("id", w.A2);
    const old = new Date(Date.now() - 70 * 86_400_000).toISOString(); // two months ago: ignored
    await w.admin.from("ai_usage").insert({
      profile_id: w.A2,
      task: "rank",
      model: "m",
      est_cost_paise: 5000,
      ok: true,
      created_at: old,
    });
    const t = new FakeTransport().enqueue(jsonReply({ answer: "fits" }));
    const { client } = make(t);
    expect(await client.runTask(spec(w.A2))).toMatchObject({ ok: true });
    expect(await client.spentPaise(w.A2)).toBeGreaterThan(0);
    expect(await client.spentPaise(w.A2)).toBeLessThan(100);

    await w.admin
      .from("ai_usage")
      .insert({ profile_id: w.A2, task: "rank", model: "m", est_cost_paise: 100, ok: true }); // this month
    const t2 = new FakeTransport().enqueue(jsonReply({ answer: "blocked" }));
    expect(await make(t2).client.runTask(spec(w.A2))).toEqual({ ok: false, reason: "budget" });
    expect(t2.calls).toHaveLength(0);
  });

  it("system tasks without a profile skip the budget check", async () => {
    const t = new FakeTransport().enqueue(jsonReply({ answer: "system" }));
    expect(await make(t).client.runTask(spec(null))).toMatchObject({ ok: true });
  });
});
