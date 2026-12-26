import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

// Black Canyon admin smoke: guards the security contract (anonymous + non-admin are refused) and
// the core write flow (new day with a reservation, a booking, a payment, a CSV export). Users are
// provisioned through the service-role Admin API, so this needs the same env the app already has.
const SUPABASE_URL = process.env.SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY ?? "";
const PASSWORD = "e2e-Passw0rd!-" + randomUUID().slice(0, 6);
const BLACK_CANYON = "/admin/black-canyon";

const service = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function createUser(role: "admin" | "customer"): Promise<string> {
  const email = `e2e-${role}-${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user)
    throw new Error(`createUser failed: ${error?.message}`);
  if (role === "admin") {
    const { error: roleError } = await service
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", data.user.id);
    if (roleError) throw new Error(`promote failed: ${roleError.message}`);
  }
  return email;
}

/** A date far enough ahead (and random) that parallel/repeated runs never collide. */
function farFutureDate(): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 400 + Math.floor(Math.random() * 3000));
  return date.toISOString().slice(0, 10);
}

async function signIn(page: import("@playwright/test").Page, email: string) {
  await page.goto("/admin/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator("button[type=submit]").click();
}

test.describe("Black Canyon admin", () => {
  test("anonymous visitors are sent to login, not served the section or the export", async ({
    request,
  }) => {
    const section = await request.get(BLACK_CANYON, { maxRedirects: 0 });
    expect(section.status()).toBeGreaterThanOrEqual(300);
    expect(section.status()).toBeLessThan(400);

    const csv = await request.get(`${BLACK_CANYON}/export/bookings`, {
      maxRedirects: 0,
    });
    expect(csv.status()).toBeGreaterThanOrEqual(300);
    expect(csv.status()).toBeLessThan(400);
    expect(csv.headers()["content-type"] ?? "").not.toContain("text/csv");
  });

  test("a signed-in non-admin is never served the CSV export", async ({
    page,
  }) => {
    const email = await createUser("customer");
    await signIn(page, email);
    // The admin login rejects non-admins, so hit the endpoints with whatever session exists.
    const csv = await page.request.get(`${BLACK_CANYON}/export/bookings`, {
      maxRedirects: 0,
    });
    expect(csv.headers()["content-type"] ?? "").not.toContain("text/csv");
  });

  test("an admin creates a day, books a customer, records a payment and exports CSV", async ({
    page,
  }) => {
    const email = await createUser("admin");
    await signIn(page, email);
    await page.waitForURL("**/admin");

    const day = farFutureDate();
    const submit = () =>
      page
        .locator("button[type=submit]")
        .filter({ hasNotText: "יציאה" })
        .first()
        .click();

    // 1. A reservation with an amount due on a fresh day.
    await page.goto(`${BLACK_CANYON}/day/${day}/reservations/new`);
    await page.fill("input[name=seats]", "10");
    await page.fill("input[name=amount_due]", "1000");
    await page.fill("input[name=reference]", "NK-CI");
    await submit();
    await expect(page.getByText("התיאום נוסף")).toBeVisible();

    // 2. A booking whose name is a spreadsheet formula (must be neutralized in the CSV).
    await page.goto(`${BLACK_CANYON}/bookings/new?date=${day}`);
    await page.fill(
      "input[name=contact_name]",
      '=HYPERLINK("http://evil.example","x")',
    );
    // A failed save keeps what was typed.
    await page.fill("input[name=phone]", "123");
    await submit();
    await expect(page.getByText("מספר הטלפון קצר מדי")).toBeVisible();
    await expect(page.locator("input[name=contact_name]")).toHaveValue(
      /HYPERLINK/,
    );
    await page.fill("input[name=phone]", "050-222-3344");
    await submit();
    await expect(page.getByText(/ההזמנה של .* נשמרה/)).toBeVisible();

    // 3. A payment against the reservation shows up with its notice.
    await page.goto(`${BLACK_CANYON}/debts`);
    const option = page
      .locator("select[name=reservation_id] option", { hasText: "NK-CI" })
      .first();
    await page.selectOption(
      "select[name=reservation_id]",
      await option.getAttribute("value"),
    );
    await page.fill("input[name=amount]", "400");
    await submit();
    await expect(page.getByText(/נרשם תשלום: ₪400/)).toBeVisible();
    // The banner travels in a one-time cookie: never in the URL, gone after a reload, and a
    // crafted ?error= link shows nothing.
    expect(page.url()).not.toMatch(/notice|error/);
    // The page clears the cookie once it hydrates; reloading sooner would show the banner again.
    await expect
      .poll(async () =>
        (await page.context().cookies(page.url())).map((c) => c.name),
      )
      .not.toContain("bc_flash");
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "חובות מול הרשות" }),
    ).toBeVisible();
    await expect(page.getByText(/נרשם תשלום: ₪400/)).toHaveCount(0);
    await page.goto(
      `${BLACK_CANYON}/debts?error=${encodeURIComponent("התקשרו מיד")}`,
    );
    await expect(page.getByText("התקשרו מיד")).toHaveCount(0);

    // 4. The CSV is safe to open in a spreadsheet and not cacheable.
    const response = await page.request.get(
      `${BLACK_CANYON}/export/bookings?q=${encodeURIComponent("HYPERLINK")}`,
    );
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("no-store");
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    const body = await response.text();
    expect(body.startsWith("﻿")).toBe(true);
    expect(body).toContain("'=HYPERLINK");
    expect(body).not.toMatch(/(^|,)"?=HYPERLINK/m);
  });

  test("a form sent before JavaScript loads never puts customer details in the URL", async ({
    page,
  }) => {
    await signIn(page, await createUser("admin"));
    await page.waitForURL("**/admin");
    // A slow phone: the page has rendered but its script bundles have not arrived.
    await page.route("**/_next/static/**/*.js*", (route) => route.abort());

    await page.goto(`${BLACK_CANYON}/bookings/new?date=${farFutureDate()}`);
    await page.fill("input[name=contact_name]", "לקוח בדיקה");
    await page.fill("input[name=phone]", "123");
    await page
      .locator("form", { has: page.locator("input[name=contact_name]") })
      .locator("button[type=submit]")
      .click();

    await expect(page.getByText("מספר הטלפון קצר מדי")).toBeVisible();
    expect(page.url()).not.toMatch(/contact_name|phone/);
  });

  test("the admin fits a phone: a menu instead of a crowded bar, no sideways overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await signIn(page, await createUser("admin"));
    await page.waitForURL("**/admin");

    await page.getByRole("button", { name: "תפריט" }).click();
    await page.getByRole("link", { name: "הנקיק השחור" }).click();
    await page.waitForURL(`**${BLACK_CANYON}`);
    await expect(page.getByRole("link", { name: "חזרה לאתר" })).toBeHidden();

    for (const path of ["", "/calendar", "/bookings", "/debts", "/settings"]) {
      await page.goto(`${BLACK_CANYON}${path}`);
      await expect(page.getByRole("link", { name: "הגדרות" })).toBeVisible();
      const contentWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(contentWidth, path).toBeLessThanOrEqual(360);
    }
  });
});
