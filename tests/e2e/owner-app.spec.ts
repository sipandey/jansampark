import { expect, test, type Page } from "@playwright/test";
import { cleanup, db, makeWorld, signInOwner, stubShare } from "./fixtures";

test.afterAll(async () => {
  await cleanup();
});

const shared = (page: Page) =>
  page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared);
const setShareMode = (page: Page, mode: "ok" | "cancel" | "fail") =>
  page.evaluate((m) => ((window as unknown as { __shareMode: string }).__shareMode = m), mode);

test.describe("owner PWA (mobile emulation, production build)", () => {
  test("AC5: push → shared in under 15 s on a throttled mid-range phone, with no login page", async ({
    page,
    context,
  }) => {
    const world = await makeWorld("ac5");
    await stubShare(page);
    await signInOwner(page, world);

    // Pixel 5 class: slow 4G (1.6 Mbps down, 750 Kbps up, 150 ms RTT) and a 4x slower CPU.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

    const visited: string[] = [];
    page.on(
      "framenavigated",
      (f) => f === page.mainFrame() && visited.push(new URL(f.url()).pathname),
    );
    const t0 = Date.now();
    await page.goto("/app?from=push");
    await page.getByTestId("post-card").first().click();
    await page.getByTestId("approve").click();
    await expect(page.getByTestId("approved-strip")).toBeVisible();
    await page.getByTestId("share").click();
    await expect(page.getByTestId("status-chip")).toHaveText(/शेयर हुआ/);
    const elapsed = Date.now() - t0;
    console.log(`AC5: notification → shared in ${elapsed} ms`);
    expect(elapsed).toBeLessThan(15_000);
    expect(visited.some((p) => p.startsWith("/login") || p.startsWith("/link"))).toBe(false);

    const calls = (await shared(page)) as {
      files: { type: string; size: number }[];
      text: string;
    }[];
    expect(calls).toHaveLength(1);
    expect(calls[0]!.files[0]).toMatchObject({ type: "image/jpeg" });
    expect(calls[0]!.text).toBe(world.caption);
    expect(
      (await db().from("posts").select("status").eq("id", world.postId).single()).data!.status,
    ).toBe("shared");
  });

  test("AC5 budget: first load is light (JS < 170 KB transferred, LCP reported) and tap targets are >= 48 px", async ({
    page,
    context,
  }) => {
    const world = await makeWorld("perf");
    // A cold first visit in a fresh context (no service worker or cache yet): the device-link redirect lands on /app.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    const types = new Map<string, string>();
    let js = 0;
    cdp.on("Network.responseReceived", (e) => types.set(e.requestId, e.type ?? ""));
    cdp.on("Network.loadingFinished", (e) => {
      if (types.get(e.requestId) === "Script") js += e.encodedDataLength; // compressed bytes over the wire
    });
    await page.addInitScript(() => {
      const w = window as unknown as { __lcp: number };
      new PerformanceObserver((l) => (w.__lcp = l.getEntries().at(-1)!.startTime)).observe({
        type: "largest-contentful-paint",
        buffered: true,
      });
    });
    await signInOwner(page, world);
    await expect(page.getByTestId("post-card").first()).toBeVisible();
    const lcp = await page.evaluate(() => (window as unknown as { __lcp?: number }).__lcp ?? -1);
    console.log(
      `cold first visit (includes the device-link redirect): JS ${(js / 1024).toFixed(0)} KB, LCP ${Math.round(lcp)} ms`,
    );
    expect(js).toBeGreaterThan(10 * 1024); // a real measurement, not a cache hit
    expect(js).toBeLessThan(170 * 1024); // docs/08: JS < 170 KB gzipped for owner routes
    expect(lcp).toBeGreaterThan(0);
    expect(lcp).toBeLessThan(4500); // cold + link exchange: informational ceiling, see docs/progress.md

    // A returning visit (what a push tap is): service worker active, static assets cached. This is the LCP budget.
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.goto("/app");
    await page.goto("/app");
    await expect(page.getByTestId("post-card").first()).toBeVisible();
    const lcpReturning = await page.evaluate(
      () => (window as unknown as { __lcp?: number }).__lcp ?? -1,
    );
    console.log(`returning visit (service worker active): LCP ${Math.round(lcpReturning)} ms`);
    expect(lcpReturning).toBeGreaterThan(0);
    expect(lcpReturning).toBeLessThan(2500); // docs/08: LCP < 2.5 s on a Moto G-class device, slow 4G
    for (const el of [
      page.getByTestId("post-card").first(),
      page.getByRole("link", { name: /इतिहास/ }),
    ]) {
      expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await page.getByTestId("post-card").first().click();
    for (const id of ["approve", "change", "skip"])
      expect((await page.getByTestId(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(48);
    void world;
  });

  test("M8: the change sheet takes a typed request, shows progress, and refreshes to the new draft (API stubbed: no AI call)", async ({
    page,
  }) => {
    const world = await makeWorld("m8req");
    await signInOwner(page, world);
    let posted: Record<string, unknown> | null = null;
    await page.route(`**/api/posts/${world.postId}/requests`, async (route) => {
      posted = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        json: { requestId: "11111111-1111-4111-8111-111111111111" },
      });
    });
    await page.route("**/api/requests/11111111-1111-4111-8111-111111111111", (route) =>
      route.fulfill({ json: { status: "rejected", clarify: "कौन सा हिस्सा छोटा करूँ?" } }),
    );
    await page.goto(`/app/post/${world.postId}`);
    await page.getByTestId("change").click();
    await page.getByTestId("req-type").click();
    await expect(page.getByTestId("req-send")).toBeDisabled();
    await page.getByTestId("req-text").fill("इसे छोटा करो");
    await page.getByTestId("req-send").click();
    await expect(page.getByTestId("req-message")).toContainText("कौन सा हिस्सा छोटा करूँ?", {
      timeout: 10_000,
    });
    expect(posted).toMatchObject({ baseRevisionId: world.revisionId, text: "इसे छोटा करो" });
    // nothing was changed or approved by asking
    const revs = (await db().from("revisions").select("id").eq("post_id", world.postId)).data!;
    expect(revs).toHaveLength(1);
  });

  test("M8: the recap page lists approved photos and needs three before it can be created", async ({
    page,
  }) => {
    const world = await makeWorld("m8recap");
    await signInOwner(page, world);
    await page.goto("/app/recap/new");
    await expect(page.getByTestId("recap-photo")).toHaveCount(0); // only one approved photo: not enough for a recap
    await expect(page.getByRole("main")).toContainText("3");
  });

  test("M9: an unknown page shows a friendly Hindi 404 with a way back", async ({ page }) => {
    await page.goto("/no-such-page");
    await expect(page.getByRole("heading")).toContainText("यह पेज नहीं मिला");
    await expect(page.getByRole("link", { name: /Today/ })).toBeVisible();
  });

  test("AC2: edit and save a Hindi caption, reload, share the saved revision; Cancel keeps the previous; poster files unchanged; no image work", async ({
    page,
  }) => {
    const world = await makeWorld("ac2");
    await stubShare(page);
    await signInOwner(page, world);
    const admin = db();
    const parent = (
      await admin
        .from("revisions")
        .select("poster_paths, render_inputs_hash")
        .eq("id", world.revisionId)
        .single()
    ).data!;
    const usageBefore = (
      await admin.from("ai_usage").select("id").eq("profile_id", world.profileId)
    ).data!.length;

    // Cancel keeps the previous caption and creates nothing
    await page.goto(`/app/post/${world.postId}`);
    await page.getByTestId("change").click();
    await page.getByTestId("edit-caption").click();
    await page.getByTestId("caption-input").fill("यह बदलाव सहेजा नहीं जाएगा");
    await page.getByTestId("cancel").click();
    await expect(page).toHaveURL(new RegExp(`/app/post/${world.postId}$`));
    await expect(page.getByTestId("caption")).toHaveText(world.caption);
    expect(
      (await admin.from("revisions").select("id").eq("post_id", world.postId)).data,
    ).toHaveLength(1);

    // Edit + Save
    const edited = "संशोधित कैप्शन: संविधान दिवस की हार्दिक बधाई। जय हिंद!";
    await page.getByTestId("change").click();
    await page.getByTestId("edit-caption").click();
    await expect(page.getByTestId("save")).toBeDisabled(); // nothing changed yet
    await page.getByTestId("caption-input").fill(edited);
    await page.getByTestId("save").click();
    await expect(page).toHaveURL(new RegExp(`/app/post/${world.postId}\\?saved=1$`));
    await expect(page.getByTestId("toast")).toHaveText(/सहेजा गया/);
    await expect(page.getByTestId("caption")).toHaveText(edited);

    // Reload: the saved revision persists
    await page.goto(`/app/post/${world.postId}`);
    await expect(page.getByTestId("caption")).toHaveText(edited);

    // Server side: new revision, SAME poster files, no render job, no AI usage
    const revs = (
      await admin
        .from("revisions")
        .select("id, n, caption, poster_paths, render_status, render_inputs_hash")
        .eq("post_id", world.postId)
        .order("n")
    ).data!;
    expect(revs.map((r) => r.n)).toEqual([1, 2]);
    expect(revs[1]).toMatchObject({
      caption: edited,
      render_status: "done",
      poster_paths: parent.poster_paths,
      render_inputs_hash: parent.render_inputs_hash,
    });
    expect((await admin.from("jobs").select("id").eq("key", `render:${revs[1]!.id}`)).data).toEqual(
      [],
    );
    expect(
      (await admin.from("ai_usage").select("id").eq("profile_id", world.profileId)).data!.length,
    ).toBe(usageBefore);

    // Approve + share the SAVED revision
    await page.getByTestId("approve").click();
    await expect(page.getByTestId("approved-strip")).toBeVisible();
    await page.getByTestId("share").click();
    await expect(page.getByTestId("status-chip")).toHaveText(/शेयर हुआ/);
    const calls = (await shared(page)) as { text: string }[];
    expect(calls[0]!.text).toBe(edited);
    const ev = (
      await admin.from("export_events").select("revision_id, kind, ok").eq("post_id", world.postId)
    ).data!;
    expect(ev).toEqual([{ revision_id: revs[1]!.id, kind: "share_sheet", ok: true }]);
    expect(
      (await admin.from("approvals").select("revision_id").eq("revision_id", revs[1]!.id)).data,
    ).toHaveLength(1);
  });

  test("Stitch 06/09: review shows the checklist and the no-publish note; approving shows the download steps and a user-reported share is recorded (D-007)", async ({
    page,
  }) => {
    const world = await makeWorld("stitch09");
    await signInOwner(page, world);
    await page.goto(`/app/post/${world.postId}`);
    await expect(page.getByRole("heading", { name: "पोस्टर की समीक्षा करें" })).toBeVisible();
    await expect(page.getByText(/जांच सूची/)).toBeVisible();
    await expect(page.getByText(/अपने आप फेसबुक या WhatsApp पर पोस्ट नहीं होती/)).toBeVisible();
    await expect(page.getByTestId("reported-share")).toHaveCount(0); // nothing to report before approval

    await page.getByTestId("approve").click();
    await expect(page.getByTestId("approved-strip")).toBeVisible();
    await expect(page.getByText(/सोशल मीडिया पर कैसे लगाएं/)).toBeVisible();
    await page.getByTestId("mark-shared").click();
    await expect(page.getByTestId("status-chip")).toHaveText(/शेयर हुआ/);
    const ev = (await db().from("export_events").select("kind, ok").eq("post_id", world.postId))
      .data!;
    expect(ev).toEqual([{ kind: "user_marked_shared", ok: true }]);
  });

  test("AC3: a cancelled share keeps the post approved; a retried or duplicate export is one post with one event per attempt", async ({
    page,
  }) => {
    const world = await makeWorld("ac3");
    await stubShare(page);
    await signInOwner(page, world);
    const admin = db();
    await page.goto(`/app/post/${world.postId}`);
    await page.getByTestId("approve").click();
    await expect(page.getByTestId("approved-strip")).toBeVisible();
    await expect(page.getByTestId("share")).toBeEnabled();

    // 1. user cancels the share sheet → recorded, status stays approved
    await setShareMode(page, "cancel");
    await page.getByTestId("share").click();
    await expect(page.getByTestId("toast")).toBeVisible();
    await expect(page.getByTestId("status-chip")).toHaveText(/मंज़ूर/);
    expect(
      (await admin.from("posts").select("status").eq("id", world.postId).single()).data!.status,
    ).toBe("approved");

    // 2. share succeeds, but the FIRST export request fails at the network: the client retries with the same id
    await setShareMode(page, "ok");
    let attempts = 0;
    const seen: string[] = [];
    await page.route("**/api/posts/*/exports", async (route) => {
      attempts++;
      seen.push((route.request().postDataJSON() as { clientEventId: string }).clientEventId);
      if (attempts === 1) return route.abort("failed");
      return route.continue();
    });
    await page.getByTestId("share").click();
    await expect(page.getByTestId("status-chip")).toHaveText(/शेयर हुआ/);
    expect(attempts).toBe(2);
    expect(new Set(seen).size).toBe(1); // same clientEventId on the retry

    // 3. sharing again later is another event, but still one post
    await page.unroute("**/api/posts/*/exports");
    await page.getByTestId("share").click();
    await expect
      .poll(
        async () =>
          (await admin.from("export_events").select("id").eq("post_id", world.postId)).data!.length,
      )
      .toBe(3);

    const ev = (
      await admin
        .from("export_events")
        .select("kind, ok, error, client_event_id")
        .eq("post_id", world.postId)
        .order("created_at")
    ).data!;
    expect(ev.map((e) => [e.kind, e.ok, e.error])).toEqual([
      ["share_sheet", false, "cancelled"],
      ["share_sheet", true, null],
      ["share_sheet", true, null],
    ]);
    expect(new Set(ev.map((e) => e.client_event_id)).size).toBe(3);
    expect(
      (await admin.from("posts").select("id, status").eq("profile_id", world.profileId)).data,
    ).toEqual([{ id: world.postId, status: "shared" }]);
  });

  test("download and copy caption record events without sharing; skip asks for confirmation and can be undone", async ({
    page,
  }) => {
    const world = await makeWorld("misc");
    await stubShare(page);
    await signInOwner(page, world);
    const admin = db();
    await page.goto(`/app/post/${world.postId}`);

    await page.getByTestId("skip").click();
    await page.getByRole("button", { name: /नहीं/ }).click(); // confirmation: "No"
    expect(
      (await admin.from("posts").select("status").eq("id", world.postId).single()).data!.status,
    ).toBe("draft");
    await page.getByTestId("skip").click();
    await page.getByTestId("skip-yes").click();
    await expect(page.getByText(/यह पोस्ट छोड़ी गई/)).toBeVisible();
    await page.getByRole("button", { name: /वापस लाएं/ }).click();
    await expect(page.getByTestId("approve")).toBeVisible();

    await page.getByTestId("approve").click();
    await expect(page.getByTestId("approved-strip")).toBeVisible();
    await expect(page.getByTestId("share")).toBeEnabled();
    const download = page.waitForEvent("download");
    await page.getByTestId("download").click();
    expect((await download).suggestedFilename()).toBe(`jansampark-${world.postId}.jpg`);
    await page.getByTestId("copy").click();
    await expect(page.getByTestId("toast")).toHaveText(/कैप्शन कॉपी हो गया/);
    const ev = (await admin.from("export_events").select("kind, ok").eq("post_id", world.postId))
      .data!;
    expect(ev.map((e) => e.kind).sort()).toEqual(["copy_caption", "download"]);
    expect(
      (await admin.from("posts").select("status").eq("id", world.postId).single()).data!.status,
    ).toBe("approved"); // not shared (AC3)
    const copied = await page.evaluate(
      () => (window as unknown as { __copied: string[] }).__copied,
    );
    expect(copied.at(-1)).toBe(world.caption);
  });

  test("AC1 in the browser: a signed-out visitor, or another profile's owner, sees nothing of a post", async ({
    page,
    browser,
  }) => {
    const mine = await makeWorld("ac1a");
    const other = await makeWorld("ac1b");
    await page.goto(`/app/post/${mine.postId}`); // no session: the generic "ask your office" page, no post content
    await expect(page.getByText(/नया लिंक मंगवाएं/)).toBeVisible();
    await expect(page.getByText(mine.caption.slice(0, 20))).toHaveCount(0);

    const ctx2 = await browser.newContext({ locale: "hi-IN" });
    const p2 = await ctx2.newPage();
    await signInOwner(p2, other);
    const res = await p2.goto(`/app/post/${mine.postId}`);
    expect(res!.status()).toBe(404);
    await expect(p2.getByText(mine.caption.slice(0, 20))).toHaveCount(0);
    const file = await p2.request.get(`/api/revisions/${mine.revisionId}/file`, {
      maxRedirects: 0,
    });
    expect([file.status(), file.headers()["location"]]).toEqual([403, undefined]);
    await ctx2.close();
  });

  test("history, settings, setup and the PWA shell", async ({ page, request }) => {
    const world = await makeWorld("shell");
    await signInOwner(page, world);

    await page.getByRole("link", { name: /इतिहास/ }).click();
    await expect(page.getByTestId("history")).toContainText("संविधान दिवस");
    await page.getByRole("link", { name: /^मंज़ूर$/ }).click();
    await page.waitForURL(/status=approved/);
    await expect(page.getByTestId("history-empty")).toContainText(/अभी कोई पुरानी पोस्ट नहीं है/);

    await page.goto("/app/setup");
    await expect(page.getByText(/होम स्क्रीन पर जनसंपर्क जोड़ें/)).toBeVisible();
    await expect(page.getByText(/सुबह की सूचना चालू करें/)).toBeVisible();
    await expect(page.getByRole("link", { name: /अभी नहीं|आगे बढ़ें/ })).toBeVisible();

    await page.goto("/app/settings");
    await page.getByTestId("app-language").getByRole("button", { name: "English" }).click();
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({
      name: "Jansampark",
      start_url: "/app",
      display: "standalone",
      theme_color: "#c2410c",
    });
    expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toContain("maskable");
    const sw = await request.get("/sw.js");
    expect(sw.status()).toBe(200);
    expect(await sw.text()).toContain("notificationclick");
  });

  test("the service worker registers and shows the offline page when the network is gone", async ({
    page,
    context,
  }) => {
    const world = await makeWorld("sw");
    await signInOwner(page, world);
    await page.goto("/app");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); // now controlled by the worker
    await context.setOffline(true);
    await page.goto("/app").catch(() => {});
    await expect(page.getByRole("heading", { name: /इंटरनेट नहीं है/ })).toBeVisible();
    await context.setOffline(false);
  });
});
