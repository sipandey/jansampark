import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ingestPhotoBytes } from "@/core/photos/ingest";
import { enqueueJob } from "@/jobs/queue";
import { syntheticPortrait, syntheticScene } from "../fixtures/images/synthetic";
import { cleanup, db, makeOrg, makeStaff, makeWorld, signInOwner, signInStaff } from "./fixtures";

test.afterAll(async () => {
  await cleanup();
});

// Consultant console (desktop, 1440 px): onboarding (FR1), profile detail, photo library (FR9), approve on behalf.
test.describe("consultant console (desktop emulation, production build)", () => {
  test("an editor onboards a new profile end to end in under 15 minutes (FR1)", async ({
    page,
    context,
  }) => {
    const orgId = await makeOrg("onboard");
    const editor = await makeStaff(orgId, "editor");
    await signInStaff(context, editor);
    const started = Date.now();
    const ownerEmail = `e2e-owner-${Math.floor(Math.random() * 1e9)}@example.test`;

    await page.goto("/console");
    await expect(page.getByTestId("profiles-table")).toBeVisible();
    await page.getByTestId("new-profile").click();

    // 1 Basics
    await page.getByTestId("name-hi").fill("सुनीता देवी");
    await page.getByTestId("name-en").fill("Sunita Devi");
    await page.getByTestId("designation-en").fill("Councillor");
    await page.getByTestId("constituency-en").fill("Kothrud Ward");
    await page.getByTestId("brief-time").fill("07:00");
    await page.getByTestId("save-continue").click();
    await expect(page.getByTestId("step-regions")).toBeVisible();
    await expect(page.getByTestId("saved-note")).toHaveText("Saved as draft");
    await expect(page).toHaveURL(/\/console\/profiles\/[0-9a-f-]{36}\/onboarding$/);
    const profileId = /profiles\/([0-9a-f-]{36})\//.exec(page.url())![1]!;

    // 2 Region & calendar
    await expect(page.getByTestId("save-continue")).toBeDisabled(); // a region is required
    await page.getByRole("button", { name: /Pune/ }).click();
    await page.getByTestId("save-continue").click();
    await expect(page.getByTestId("step-photos")).toBeVisible();

    // 3 Photos: upload two, approve all
    await page.getByTestId("photo-input").setInputFiles([
      { name: "one.png", mimeType: "image/png", buffer: await syntheticPortrait(0, 800, 1000) },
      { name: "two.png", mimeType: "image/png", buffer: await syntheticPortrait(1, 700, 900) },
    ]);
    await expect(page.getByTestId("upload-list").getByText("Uploaded")).toHaveCount(2, {
      timeout: 60_000,
    });
    await expect(page.getByTestId("photo-counts")).toContainText("2 pending photo(s)");
    await page.getByTestId("approve-all").click();
    await expect(page.getByTestId("photo-counts")).toContainText("2 approved photo(s)");
    await page.getByTestId("save-continue").click();

    // 4 Writing style (optional)
    await expect(page.getByTestId("step-style")).toBeVisible();
    await page
      .getByTestId("samples")
      .fill(
        "जय हिंद! आज का दिन हमारे वार्ड के लिए गर्व का दिन है।\n\nसभी को गणेश चतुर्थी की हार्दिक शुभकामनाएं। जय हिंद।",
      );
    await page.getByTestId("save-continue").click();

    // 5 Owner access: the representative's email (D-027: they sign in with Clerk using it)
    await expect(page.getByTestId("step-whatsapp")).toBeVisible();
    await page.getByTestId("owner-email").fill(ownerEmail);
    await page.getByTestId("save-continue").click();

    // 6 Review → Finish
    await expect(page.getByTestId("review")).toContainText("Sunita Devi");
    await expect(page.getByTestId("review")).toContainText("Pune");
    await page.getByTestId("save-continue").click();
    await expect(page).toHaveURL(new RegExp(`/console/profiles/${profileId}$`));
    const minutes = (Date.now() - started) / 60_000;
    console.log(`onboarding took ${minutes.toFixed(2)} min`);
    expect(minutes).toBeLessThan(15);

    // server-side outcome
    const admin = db();
    const profile = (await admin.from("profiles").select("*").eq("id", profileId).single()).data!;
    expect(profile).toMatchObject({
      org_id: orgId,
      name_en: "Sunita Devi",
      onboarding_step: "done",
      region_ids: ["IN-MH-PUN"],
      brief_time: "07:00:00",
      primary_lang: "hi",
    });
    expect((profile.style_profile as { samples: string[] }).samples).toHaveLength(2);
    const photos = (
      await admin.from("photos").select("status, width, source").eq("profile_id", profileId)
    ).data!;
    expect(photos.every((p) => p.status === "approved" && p.source === "console")).toBe(true);
    expect(photos.map((p) => p.width).sort()).toEqual([700, 800]);
    expect(photos).toHaveLength(2);
    expect(
      (await admin.from("jobs").select("type").like("key", `style:${profileId}:%`)).data,
    ).toEqual([{ type: "refresh_style" }]);
    const tagJobs = (
      await admin
        .from("jobs")
        .select("key")
        .like("key", "tag:%")
        .in(
          "key",
          (await admin.from("photos").select("id").eq("profile_id", profileId)).data!.map(
            (p) => `tag:${p.id}`,
          ),
        )
    ).data!;
    expect(tagJobs).toHaveLength(2);

    // the profile page
    await expect(page.getByRole("heading", { name: /Sunita Devi/ })).toBeVisible();
    await expect(page.getByTestId("owner-access")).toContainText(ownerEmail);
    const ownerId = (await admin.rpc("auth_user_id_by_email", { p_email: ownerEmail })).data!;
    expect(
      (
        await admin
          .from("profile_members")
          .select("role, can_approve")
          .eq("profile_id", profileId)
          .eq("user_id", ownerId)
      ).data,
    ).toEqual([{ role: "owner", can_approve: true }]);

    await page.getByRole("link", { name: "Photos" }).click();
    await expect(page.getByTestId("photo-card")).toHaveCount(0); // default filter is Pending: both are approved
    await page.getByRole("tab", { name: "Approved" }).click();
    await expect(page.getByTestId("photo-card")).toHaveCount(2);
  });

  test("onboarding is resumable: leaving after the first step and coming back continues at the next one", async ({
    page,
    context,
  }) => {
    const orgId = await makeOrg("resume");
    await signInStaff(context, await makeStaff(orgId, "editor"));
    await page.goto("/console/profiles/new");
    await page.getByTestId("name-hi").fill("अनिल कुमार");
    await page.getByTestId("name-en").fill("Anil Kumar");
    await page.getByTestId("save-continue").click();
    await expect(page.getByTestId("step-regions")).toBeVisible();

    await page.goto("/console"); // walk away
    const row = page.getByTestId("profile-row").filter({ hasText: "Anil Kumar" });
    await expect(row).toContainText("Onboarding: basics");
    await row.getByRole("link", { name: "Open" }).click();
    await expect(page.getByTestId("step-regions")).toBeVisible(); // resumed at the next step
    await page.getByRole("button", { name: /Lucknow/ }).click();
    await page.getByTestId("save-continue").click();
    await expect(page.getByTestId("step-photos")).toBeVisible();

    await page.getByRole("button", { name: /Basics/ }).click(); // earlier steps stay editable, nothing is lost
    await expect(page.getByTestId("name-en")).toHaveValue("Anil Kumar");
    await page.getByTestId("name-en").fill("Anil K. Kumar");
    await page.getByTestId("save-continue").click();
    await expect(page.getByTestId("step-regions")).toBeVisible();
    const p = (
      await db()
        .from("profiles")
        .select("name_en, onboarding_step, region_ids")
        .eq("org_id", orgId)
        .single()
    ).data!;
    expect(p).toEqual({
      name_en: "Anil K. Kumar",
      onboarding_step: "regions",
      region_ids: ["IN-UP-LKO"],
    }); // step never went backwards
  });

  test("Today tab: draft cards with a compliance flag and Approve on behalf (channel console)", async ({
    page,
    context,
  }) => {
    const world = await makeWorld("console-today");
    const approver = await makeStaff(world.orgId, "approver");
    await signInStaff(context, approver);
    const admin = db();
    await admin.from("compliance_events").insert({
      revision_id: world.revisionId,
      event: "ai_check",
      details: { ok: false, flags: [{ type: "promise", excerpt: "x", suggestion: "y" }] },
    });

    await page.goto(`/console/profiles/${world.profileId}`);
    await expect(page.getByRole("heading", { name: /Rajesh Kumar/ })).toBeVisible();
    const card = page.getByTestId("draft-card");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Constitution Day");
    await expect(card.getByTestId("flag")).toHaveText(/⚑ 1/);
    await card.getByTestId("approve-behalf").click();
    await expect(card.getByTestId("approve-behalf")).toHaveCount(0);
    await expect(card).toContainText("Approved");

    const ap = (
      await admin
        .from("approvals")
        .select("channel, on_behalf, user_id")
        .eq("revision_id", world.revisionId)
    ).data!;
    expect(ap).toEqual([{ channel: "console", on_behalf: true, user_id: approver.id }]);
    expect(
      (await admin.from("posts").select("status").eq("id", world.postId).single()).data!.status,
    ).toBe("approved");

    // the console post page shows the timeline, approval and compliance log
    await card.getByRole("link").first().click();
    await expect(page.getByTestId("timeline")).toContainText("#1");
    await expect(page.getByTestId("approvals")).toContainText("approved via console (on behalf)");
    await expect(page.getByTestId("compliance-log")).toContainText("ai_check");
  });

  test("an editor without approval rights cannot approve on behalf (button disabled)", async ({
    page,
    context,
  }) => {
    const world = await makeWorld("console-noapprove");
    await signInStaff(context, await makeStaff(world.orgId, "editor"));
    await page.goto(`/console/profiles/${world.profileId}`);
    await expect(page.getByTestId("approve-behalf")).toBeDisabled();
  });

  test("Photo library: filters, tag chips, quality, source label, approve and reject (wireframe 13)", async ({
    page,
    context,
  }) => {
    const world = await makeWorld("console-photos");
    await signInStaff(context, await makeStaff(world.orgId, "editor"));
    const admin = db();
    const enq = (j: Parameters<typeof enqueueJob>[1]) => enqueueJob(admin, j);
    const a = await ingestPhotoBytes(admin, enq, {
      profileId: world.profileId,
      data: await syntheticPortrait(0, 640, 800),
      mime: "image/png",
      source: "whatsapp",
    });
    const b = await ingestPhotoBytes(admin, enq, {
      profileId: world.profileId,
      data: await syntheticScene(900, 600),
      mime: "image/png",
      source: "console",
    });
    await admin
      .from("photos")
      .update({
        quality: 0.81,
        tags: {
          tagged: true,
          attire: "traditional",
          setting: "stage",
          event_type: "festival",
          mood: "celebratory",
          issues: ["dark"],
          tagged_at: new Date().toISOString(),
        },
      })
      .eq("id", a.id);

    await page.goto(`/console/profiles/${world.profileId}?tab=photos`);
    const cards = page.getByTestId("photo-card");
    await expect(cards).toHaveCount(2); // Pending is the default filter (the world's own photo is approved)
    const tagged = cards.filter({ hasText: "traditional" });
    await expect(tagged).toContainText("stage");
    await expect(tagged).toContainText("⚠ dark");
    await expect(tagged).toContainText("Quality 0.81");
    await expect(tagged).toContainText("From WhatsApp");
    await expect(cards.filter({ hasText: "Not tagged yet" })).toContainText("Uploaded in console");

    await tagged.getByRole("button", { name: "Approve" }).click();
    await expect(cards).toHaveCount(1);
    await cards.first().getByRole("button", { name: "Reject" }).click();
    await expect(page.getByText("No photos here.")).toBeVisible();
    await page.getByRole("tab", { name: "Approved" }).click();
    await expect(cards).toHaveCount(2); // the world's photo plus the one just approved
    await page.getByRole("tab", { name: "Retired" }).click();
    await expect(cards).toHaveCount(1); // the rejected photo
    const rows = (
      await admin.from("photos").select("id, status, approved_by").in("id", [a.id, b.id])
    ).data!;
    expect(rows.find((r) => r.id === a.id)!.status).toBe("approved");
    expect(rows.find((r) => r.id === b.id)!.status).toBe("retired");
  });

  test("Members tab: an org admin invites staff; the Calendar tab saves per-profile overrides; Run today's plan queues drafts", async ({
    page,
    context,
  }) => {
    const world = await makeWorld("console-admin");
    const admin = await makeStaff(world.orgId, "org_admin");
    await signInStaff(context, admin);
    const sb = db();
    const occ = (
      await sb
        .from("occasions")
        .insert({
          slug: `e2e-${randomUUID().slice(0, 6)}`,
          category: "national",
          name_hi: "परीक्षण",
          name_en: "E2E Override Day",
          observed_on: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10),
          status: "verified",
          verified_at: new Date().toISOString(),
          sources: [{ name: "t", url: "https://example.org" }],
        })
        .select("id")
        .single()
    ).data!.id;

    await page.goto(`/console/profiles/${world.profileId}?tab=members`);
    const email = `e2e-aide-${randomUUID().slice(0, 8)}@example.test`;
    await page.getByTestId("member-email").fill(email);
    await page.getByTestId("add-member").click();
    await expect(page.getByTestId("members")).toContainText(email);
    await expect(page.getByTestId("members")).toContainText("Owner (signs in with email)"); // synthetic address hidden
    const { data: users } = await sb.auth.admin.listUsers({ perPage: 1000 });
    const invited = users.users.find((u) => u.email === email);
    if (invited) await sb.auth.admin.deleteUser(invited.id);

    await page.goto(`/console/profiles/${world.profileId}?tab=calendar`);
    await page.getByRole("combobox", { name: "E2E Override Day" }).selectOption("exclude");
    await page.getByTestId("save-overrides").click();
    await expect(page.getByText("Saved")).toBeVisible();
    expect(
      (
        await sb
          .from("profile_occasion_overrides")
          .select("include")
          .eq("profile_id", world.profileId)
          .eq("occasion_id", occ)
      ).data,
    ).toEqual([{ include: false }]);

    await page.goto("/console");
    await page.getByTestId("run-plan").click();
    await expect(page.getByTestId("plan-msg")).toContainText("Queued for 1 profile(s)");
    expect(
      (await sb.from("jobs").select("key").like("key", `prepare:${world.profileId}:%:manual:%`))
        .data!.length,
    ).toBe(1);
    await sb.from("jobs").delete().like("key", `prepare:${world.profileId}:%`);
    await sb.from("occasions").delete().eq("id", occ);
  });

  test("access: anonymous visitors go to sign-in; owners and other organisations' staff see nothing", async ({
    page,
    context,
    browser,
  }) => {
    const world = await makeWorld("console-access");
    await page.goto("/console");
    await expect(page).toHaveURL(/\/login/);

    const ownerCtx = await browser.newContext({ baseURL: "http://localhost:3100" });
    const ownerPage = await ownerCtx.newPage();
    await signInOwner(ownerPage, world);
    await ownerPage.goto("/console");
    await expect(ownerPage.getByText("You do not have access to this page.")).toBeVisible();
    await ownerCtx.close();

    const otherOrg = await makeOrg("console-other");
    await signInStaff(context, await makeStaff(otherOrg, "editor"));
    const res = await page.goto(`/console/profiles/${world.profileId}`);
    expect(res!.status()).toBe(404); // RLS: another organisation's profile does not exist for them
    await page.goto("/console");
    await expect(page.getByTestId("profile-row")).toHaveCount(0);
  });
});
