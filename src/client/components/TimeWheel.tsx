import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type TouchEvent } from "react";
import { WHEEL_SETTLE_MS } from "../lib/motion";
import { indexFromScroll, joinTime, padTime, wheelColumns } from "../lib/time-wheel";
import { cx } from "./ui";

const ROW = 36;
const VISIBLE_ROWS = 5;
const FADE = "linear-gradient(to bottom, transparent, black 32%, black 68%, transparent)";

/**
 * Inline time picker in the style of the iOS alarm clock: an hour and a quarter-hour wheel that snap to
 * the centred selection band. `value` and `onChange` use "HH:MM" strings restricted to `slots`.
 */
export function TimeWheel({ label, value, slots, onChange }: { label: string; value: string; slots: readonly string[]; onChange: (v: string) => void }) {
  const labelId = useId();
  const cols = wheelColumns(slots, value);
  const hour = cols.hours[cols.hourIndex]!;
  // The minute the user picked, kept while the value is clamped (23:30 → 24:00 → back to 23:30, as on iOS).
  const chosenMinute = useRef(cols.minutes[cols.minuteIndex]!);
  // Each column reports the row it landed on and gets back the row that is actually valid (24:15 → 24:00).
  const pick = (h: number, m: number) => {
    const next = joinTime(h, m, slots);
    onChange(next);
    return wheelColumns(slots, next);
  };
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1.5">
      <span id={labelId} className="text-[13px] text-muted">
        {label}
      </span>
      <div className="relative box-content grid grid-cols-2 rounded-xl border border-border bg-card px-1.5" style={{ height: ROW * VISIBLE_ROWS }}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-fill" style={{ height: ROW }} />
        <WheelColumn
          label={`${label} Stunde`}
          items={cols.hours}
          index={cols.hourIndex}
          valueText={value}
          onSelect={(i) => pick(cols.hours[i]!, chosenMinute.current).hourIndex}
        />
        <WheelColumn
          label={`${label} Minute`}
          items={cols.minutes}
          index={cols.minuteIndex}
          disabled={cols.disabledMinutes}
          valueText={value}
          onSelect={(i) => {
            chosenMinute.current = cols.minutes[i]!;
            return pick(hour, chosenMinute.current).minuteIndex;
          }}
        />
      </div>
    </div>
  );
}

/**
 * One scroll-snapping column. While a finger, wheel or trackpad scrolls it, the centred row is reported live;
 * once scrolling settles it snaps to the row the parent accepted. Programmatic scrolls never report rows.
 */
function WheelColumn({
  label,
  items,
  index,
  disabled = [],
  valueText,
  onSelect,
}: {
  label: string;
  items: number[];
  index: number;
  disabled?: number[];
  valueText: string;
  /** Selects a row and returns the row that is valid after the change. */
  onSelect: (index: number) => number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const select = useRef(onSelect);
  /** The row the column shows or is scrolling to. */
  const shown = useRef(index);
  /** The last row the parent accepted as valid; scrolling settles there. */
  const accepted = useRef(index);
  const userScrolling = useRef(false);
  /** Set by wheel, touch or pointer input; its scroll event may still be pending when the column settles. */
  const touched = useRef(false);
  /** A finger rests on the column: settling waits until it lifts. */
  const fingerDown = useRef(false);
  const programmatic = useRef(false);
  const settleTimer = useRef<number | undefined>(undefined);

  const scrollToIndex = useCallback(
    (i: number) => {
      const el = ref.current;
      shown.current = i;
      if (!el || Math.abs(el.scrollTop - i * ROW) < 1) return;
      programmatic.current = true;
      touched.current = false;
      el.scrollTo({ top: i * ROW, behavior: reduceMotion ? "instant" : "smooth" });
    },
    [reduceMotion],
  );

  useEffect(() => {
    select.current = onSelect;
  });

  // Start on the given value without animation.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.scrollTop === shown.current * ROW) return;
    programmatic.current = true;
    el.scrollTop = shown.current * ROW;
  }, []);

  // Follow changes from outside (e.g. the hour moved to 24, so the minute becomes 00), but never fight a finger.
  useEffect(() => {
    if (userScrolling.current || index === shown.current) return;
    accepted.current = index;
    scrollToIndex(index);
  }, [index, scrollToIndex]);

  useEffect(() => () => window.clearTimeout(settleTimer.current), []);

  // Only a scroll the user made can pick a row: a smooth programmatic scroll may stop short (WebKit re-snaps
  // it when retargeted quickly), and that position must not be mistaken for a choice.
  const settle = () => {
    if (fingerDown.current) return;
    const el = ref.current;
    const byUser = userScrolling.current || touched.current;
    programmatic.current = false;
    userScrolling.current = false;
    touched.current = false;
    if (!el) return;
    const landed = indexFromScroll(el.scrollTop, ROW, items.length);
    if (byUser && landed !== shown.current) accepted.current = select.current(landed);
    scrollToIndex(accepted.current);
  };

  // A finger, wheel or trackpad takes over from a programmatic scroll that is still running.
  const onUserInput = () => {
    programmatic.current = false;
    touched.current = true;
  };

  // Touch events, not pointer events: browsers send pointercancel as soon as a touch starts to scroll.
  const onTouchStart = () => {
    fingerDown.current = true;
    onUserInput();
  };
  const onTouchEnd = (e: TouchEvent) => {
    fingerDown.current = e.touches.length > 0;
    if (fingerDown.current) return;
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(settle, WHEEL_SETTLE_MS);
  };

  const onScroll = () => {
    const el = ref.current;
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(settle, WHEEL_SETTLE_MS);
    if (!el) return;
    if (programmatic.current) {
      if (Math.abs(el.scrollTop - shown.current * ROW) < 1) programmatic.current = false;
      return;
    }
    userScrolling.current = true;
    const i = indexFromScroll(el.scrollTop, ROW, items.length);
    if (i !== shown.current) {
      shown.current = i;
      accepted.current = select.current(i);
    }
  };

  const step = (i: number) => {
    const next = Math.min(items.length - 1, Math.max(0, i));
    if (next === accepted.current) return;
    accepted.current = select.current(next);
    scrollToIndex(accepted.current);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const delta = { ArrowUp: 1, ArrowDown: -1, PageUp: 4, PageDown: -4 }[e.key];
    if (delta !== undefined) step(accepted.current + delta);
    else if (e.key === "Home") step(0);
    else if (e.key === "End") step(items.length - 1);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={ref}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={items[0]}
      aria-valuemax={items.at(-1)}
      aria-valuenow={items[index]}
      aria-valuetext={valueText}
      onScroll={onScroll}
      onWheel={onUserInput}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
      onPointerDown={onUserInput}
      onKeyDown={onKeyDown}
      className="relative snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-lg outline-accent [scrollbar-width:none] focus-visible:outline-2 [&::-webkit-scrollbar]:hidden"
      style={{ paddingBlock: ROW * ((VISIBLE_ROWS - 1) / 2), maskImage: FADE, WebkitMaskImage: FADE }}
    >
      {items.map((n, i) => (
        <div
          key={n}
          aria-hidden="true"
          onClick={() => step(i)}
          className={cx(
            "flex cursor-pointer snap-center items-center justify-center font-rounded text-[21px] tabular-nums transition-colors",
            i === index ? "font-semibold text-ink" : disabled.includes(n) ? "text-faint" : "text-muted",
          )}
          style={{ height: ROW }}
        >
          {padTime(n)}
        </div>
      ))}
    </div>
  );
}
