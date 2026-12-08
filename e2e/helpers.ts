import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";

const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** A day in the next month, so it is never in the past. */
export function nextMonthDay(day: number) {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, day));
  return { iso: d.toISOString().slice(0, 10), label: `${day}. ${MONTHS[d.getUTCMonth()]}` };
}

export async function devLogin(page: Page, email: string, name: string) {
  const res = await page.request.post("/api/dev/login", { data: { email, name } });
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as { userId: string }).userId;
}

export async function newUser(browser: Browser, email: string, name: string): Promise<{ context: BrowserContext; page: Page; id: string }> {
  const context = await browser.newContext({ baseURL: "http://localhost:5173", locale: "de-DE", timezoneId: "Europe/Berlin", viewport: { width: 393, height: 852 } });
  const page = await context.newPage();
  const id = await devLogin(page, email, name);
  return { context, page, id };
}

/** Admin plus two approved members, approved through the admin API. */
export async function household(browser: Browser, page: Page) {
  const marcId = await devLogin(page, "marc@example.com", "Marc");
  const tim = await newUser(browser, "tim@example.com", "Tim");
  const lena = await newUser(browser, "lena@example.com", "Lena");
  for (const u of [tim, lena]) await page.request.post(`/api/admin/users/${u.id}/approve`);
  return { marcId, tim, lena };
}

export async function gotoNextMonth(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Weiter" }).click();
}

/** Sets a reserve-sheet time wheel ("Von"/"Bis") with the arrow keys, the way a keyboard user would. */
export async function setWheelTime(sheet: Locator, label: string, time: string) {
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  for (const [unit, target, step] of [["Stunde", hour, 1], ["Minute", minute, 15]] as const) {
    const wheel = sheet.getByRole("spinbutton", { name: `${label} ${unit}`, exact: true });
    const now = Number(await wheel.getAttribute("aria-valuenow"));
    const presses = (target - now) / step;
    await wheel.focus();
    for (let i = 0; i < Math.abs(presses); i++) await wheel.press(presses > 0 ? "ArrowUp" : "ArrowDown");
  }
  await expect(sheet.getByRole("spinbutton", { name: `${label} Stunde`, exact: true })).toHaveAttribute("aria-valuetext", time);
}

/**
 * Scrolls a time wheel column row by row, as a flick would pass through the snap points, and leaves it on
 * `row`. (WebKit snaps small programmatic offsets straight back, so the steps are whole rows.)
 */
export async function scrollWheelTo(wheel: Locator, row: number) {
  await wheel.evaluate(async (el, target) => {
    el.dispatchEvent(new Event("wheel", { bubbles: true }));
    const rowHeight = el.scrollHeight / (el.childElementCount + 4);
    let current = Math.round(el.scrollTop / rowHeight);
    while (current !== target) {
      current += Math.sign(target - current);
      el.scrollTop = current * rowHeight;
      await new Promise((r) => setTimeout(r, 30));
    }
  }, row);
}
