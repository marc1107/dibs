import { expect, test } from "@playwright/test";
import { devLogin, gotoNextMonth, household, newUser, nextMonthDay, scrollWheelTo, setWheelTime } from "./helpers";

test.describe.configure({ mode: "serial" });

test("shows the login page to signed-out visitors", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "dibs" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Mit Passkey/ })).toBeVisible();
});

test("offers the dark Home Screen icon while the system is dark", async ({ page }) => {
  const touchIcon = page.locator('link[rel="apple-touch-icon"]');
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/login");
  await expect(touchIcon).toHaveAttribute("href", "/icons/apple-touch-icon.png");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(touchIcon).toHaveAttribute("href", "/icons/apple-touch-icon-dark.png");
  await expect((await page.request.get("/icons/apple-touch-icon-dark.png")).ok()).toBe(true);
});

test("keeps new people waiting until the admin approves them", async ({ page, browser }) => {
  await devLogin(page, "marc@example.com", "Marc");
  const newbie = await newUser(browser, "neu@example.com", "Neu");
  await newbie.page.goto("/");
  await expect(newbie.page.getByText("Wartet auf Freigabe")).toBeVisible();

  await page.goto("/admin");
  await expect(page.getByText("neu@example.com")).toBeVisible();
  await page.getByRole("button", { name: "Freischalten" }).click();
  await expect(page.getByText("Freigabe-Anfragen (0)")).toBeVisible();

  await newbie.page.reload();
  await expect(newbie.page.getByRole("heading", { name: "dibs", exact: true })).toBeVisible();
  await newbie.context.close();
});

test("books a whole day with two taps", async ({ page, browser }) => {
  await household(browser, page);
  const day = nextMonthDay(10);
  await gotoNextMonth(page);
  await page.getByRole("button", { name: new RegExp(`^${day.label}`) }).click();
  await page.getByRole("region", { name: "Auswahl" }).getByRole("button", { name: "Reservieren" }).click();
  await expect(page.getByRole("button", { name: `${day.label}, Marc` })).toBeVisible();
});

test("picks a time with the scroll wheels after tapping \"Uhrzeit …\"", async ({ page }) => {
  await devLogin(page, "marc@example.com", "Marc");
  const day = nextMonthDay(14);
  await gotoNextMonth(page);
  await page.getByRole("button", { name: new RegExp(`^${day.label}`) }).click();
  await page.getByRole("region", { name: "Auswahl" }).getByRole("button", { name: "Uhrzeit …" }).click();

  const sheet = page.getByRole("dialog", { name: "Reservieren" });
  await expect(sheet.getByRole("radio", { name: "Mit Uhrzeit" })).toHaveAttribute("aria-checked", "true");
  const fromHour = sheet.getByRole("spinbutton", { name: "Von Stunde" });
  const fromMinute = sheet.getByRole("spinbutton", { name: "Von Minute" });
  const toHour = sheet.getByRole("spinbutton", { name: "Bis Stunde" });
  const toMinute = sheet.getByRole("spinbutton", { name: "Bis Minute" });
  await expect(fromHour).toHaveAttribute("aria-valuetext", "17:00");
  await expect(toHour).toHaveAttribute("aria-valuetext", "22:00");

  // Scrolling the hour wheel updates the value and the heading live.
  await scrollWheelTo(fromHour, 18);
  await expect(fromHour).toHaveAttribute("aria-valuetext", "18:00");
  await expect(sheet.getByRole("heading")).toContainText("18:00–22:00");

  // Arrow keys step the minute wheel in quarters.
  await fromMinute.focus();
  await fromMinute.press("ArrowUp");
  await fromMinute.press("ArrowUp");
  await expect(fromMinute).toHaveAttribute("aria-valuetext", "18:30");

  // The end can be midnight, but only exactly 24:00: a scrolled-to 24:30 snaps back to 24:00. The wheel
  // keeps the minute that was picked, so going back to 23 gives 23:30 (as on iOS).
  await toHour.focus();
  await toHour.press("End");
  await expect(toHour).toHaveAttribute("aria-valuetext", "24:00");
  await scrollWheelTo(toMinute, 2);
  await expect(toMinute).toHaveAttribute("aria-valuenow", "0");
  await expect.poll(() => toMinute.evaluate((el) => el.scrollTop)).toBe(0);

  await toHour.press("ArrowDown");
  await expect(toHour).toHaveAttribute("aria-valuetext", "23:30");
  await expect(sheet.getByRole("heading")).toContainText("18:30–23:30");
  await sheet.getByRole("button", { name: "Reservieren" }).click();

  await page.getByRole("button", { name: new RegExp(`^${day.label}`) }).click();
  await expect(page.getByText(/Marc · .*18:30–23:30/)).toBeVisible();
});

test("turns an overlap into a request that the first booker can grant", async ({ page, browser }) => {
  const { tim, lena } = await household(browser, page);
  const day = nextMonthDay(12);

  await gotoNextMonth(tim.page);
  await tim.page.getByRole("button", { name: new RegExp(`^${day.label}`) }).click();
  await tim.page.getByRole("region", { name: "Auswahl" }).getByRole("button", { name: "Reservieren" }).click();
  await expect(tim.page.getByRole("button", { name: `${day.label}, Tim` })).toBeVisible();

  await gotoNextMonth(lena.page);
  await lena.page.getByRole("button", { name: `${day.label}, Tim` }).click();
  await lena.page.getByRole("region", { name: "Auswahl" }).getByRole("button", { name: "Uhrzeit …" }).click();
  const sheet = lena.page.getByRole("dialog", { name: "Reservieren" });
  await setWheelTime(sheet, "Von", "18:00");
  await setWheelTime(sheet, "Bis", "23:00");
  await expect(sheet.getByText("Überschneidet sich mit Tim")).toBeVisible();
  await sheet.getByRole("button", { name: "Tim fragen" }).click();
  await expect(lena.page.getByRole("status").filter({ hasText: "Wird zur Anfrage" })).toBeVisible();

  await tim.page.goto("/");
  await tim.page.getByText("1 Anfrage wartet auf deine Antwort").click();
  await tim.page.getByText("Lena möchte das Auto").click();
  await tim.page.getByRole("button", { name: /Klar, nimm's/ }).click();
  await expect(tim.page.getByText("Antwort gesendet")).toBeVisible();

  await lena.page.goto("/requests");
  await expect(lena.page.getByText("Du hast gerade keine offenen Anfragen.")).toBeVisible();
  await tim.context.close();
  await lena.context.close();
});

test("queues bookings while offline and sends them when back online", async ({ page, browser, context }) => {
  await household(browser, page);
  const day = nextMonthDay(20);
  await gotoNextMonth(page);
  await context.setOffline(true);
  await page.getByRole("button", { name: new RegExp(`^${day.label}`) }).click();
  await page.getByRole("region", { name: "Auswahl" }).getByRole("button", { name: "Reservieren" }).click();
  await expect(page.getByText("1 Buchung noch nicht gesendet")).toBeVisible();
  await expect(page.getByText(/Offline/).first()).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText("1 Buchung noch nicht gesendet")).toBeHidden({ timeout: 15_000 });
  const res = await page.request.get("/api/history");
  const history = (await res.json()) as { audit: { action: string; source: string }[] };
  expect(history.audit.find((a) => a.action === "booking.created")?.source).toBe("offline-sync");
});
