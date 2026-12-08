/**
 * Pure helpers for the scroll-wheel time picker. Values stay "HH:MM" strings; the wheel only
 * splits them into an hour and a quarter-hour column and joins them back to an allowed slot.
 */

const QUARTERS = [0, 15, 30, 45];

export const padTime = (n: number) => String(n).padStart(2, "0");
const toMinutes = (t: string) => {
  const { hour, minute } = splitTime(t);
  return hour * 60 + minute;
};

export function splitTime(value: string): { hour: number; minute: number } {
  const [h, m] = value.split(":");
  return { hour: Number(h), minute: Number(m) };
}

/** Joins the two wheel values and snaps them to the nearest allowed slot (e.g. 24:15 → 24:00). */
export function joinTime(hour: number, minute: number, slots: readonly string[]): string {
  const wanted = hour * 60 + minute;
  let best = slots[0]!;
  for (const slot of slots) {
    if (Math.abs(toMinutes(slot) - wanted) < Math.abs(toMinutes(best) - wanted)) best = slot;
  }
  return best;
}

export interface WheelColumns {
  hours: number[];
  minutes: number[];
  hourIndex: number;
  minuteIndex: number;
  /** Minutes that are not a valid slot in the selected hour (shown greyed out). */
  disabledMinutes: number[];
}

export function wheelColumns(slots: readonly string[], value: string): WheelColumns {
  const hours = [...new Set(slots.map((s) => splitTime(s).hour))];
  const { hour, minute } = splitTime(value);
  const minuteIndex = QUARTERS.reduce((best, q, i) => (Math.abs(q - minute) < Math.abs(QUARTERS[best]! - minute) ? i : best), 0);
  return {
    hours,
    minutes: QUARTERS,
    hourIndex: Math.max(0, hours.indexOf(hour)),
    minuteIndex,
    disabledMinutes: QUARTERS.filter((q) => !slots.includes(`${padTime(hour)}:${padTime(q)}`)),
  };
}

/** The row centred in the selection band for a given scroll offset (padding rows keep row 0 centrable at 0). */
export function indexFromScroll(scrollTop: number, rowHeight: number, count: number): number {
  return Math.min(count - 1, Math.max(0, Math.round(scrollTop / rowHeight)));
}
