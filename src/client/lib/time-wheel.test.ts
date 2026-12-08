import { timeSlots } from "@shared/time";
import { describe, expect, it } from "vitest";
import { indexFromScroll, joinTime, splitTime, wheelColumns } from "./time-wheel";

const START_SLOTS = timeSlots(false);
const END_SLOTS = timeSlots(true).slice(1);

describe("splitTime", () => {
  it("splits an HH:MM string into hour and minute", () => {
    expect(splitTime("17:15")).toEqual({ hour: 17, minute: 15 });
    expect(splitTime("24:00")).toEqual({ hour: 24, minute: 0 });
    expect(splitTime("00:45")).toEqual({ hour: 0, minute: 45 });
  });
});

describe("joinTime", () => {
  it("joins hour and minute into an allowed slot", () => {
    expect(joinTime(17, 15, START_SLOTS)).toBe("17:15");
    expect(joinTime(9, 0, END_SLOTS)).toBe("09:00");
  });

  it("clamps 24:xx to 24:00 on the end wheel", () => {
    expect(joinTime(24, 0, END_SLOTS)).toBe("24:00");
    expect(joinTime(24, 15, END_SLOTS)).toBe("24:00");
    expect(joinTime(24, 45, END_SLOTS)).toBe("24:00");
  });

  it("never lets the end be 00:00 (an end needs a duration)", () => {
    expect(joinTime(0, 0, END_SLOTS)).toBe("00:15");
  });

  it("never lets the start be 24:00", () => {
    expect(joinTime(24, 0, START_SLOTS)).toBe("23:45");
  });
});

describe("wheelColumns", () => {
  it("offers hours 00-23 and quarter minutes for the start", () => {
    const cols = wheelColumns(START_SLOTS, "17:15");
    expect(cols.hours).toEqual(Array.from({ length: 24 }, (_, h) => h));
    expect(cols.minutes).toEqual([0, 15, 30, 45]);
    expect(cols.hourIndex).toBe(17);
    expect(cols.minuteIndex).toBe(1);
    expect(cols.disabledMinutes).toEqual([]);
  });

  it("offers hour 24 on the end wheel, where only minute 00 is allowed", () => {
    const cols = wheelColumns(END_SLOTS, "24:00");
    expect(cols.hours.at(-1)).toBe(24);
    expect(cols.hourIndex).toBe(24);
    expect(cols.minuteIndex).toBe(0);
    expect(cols.disabledMinutes).toEqual([15, 30, 45]);
  });

  it("marks 00:00 as unavailable on the end wheel", () => {
    expect(wheelColumns(END_SLOTS, "00:15").disabledMinutes).toEqual([0]);
  });

  it("shows the nearest row for a value off the 15-minute grid", () => {
    const cols = wheelColumns(START_SLOTS, "08:50");
    expect(cols.hourIndex).toBe(8);
    expect(cols.minuteIndex).toBe(3);
  });
});

describe("indexFromScroll", () => {
  it("picks the row whose centre is closest to the selection band", () => {
    expect(indexFromScroll(0, 40, 24)).toBe(0);
    expect(indexFromScroll(19, 40, 24)).toBe(0);
    expect(indexFromScroll(21, 40, 24)).toBe(1);
    expect(indexFromScroll(680, 40, 24)).toBe(17);
  });

  it("stays within the list when scrolled past either end (rubber band)", () => {
    expect(indexFromScroll(-60, 40, 24)).toBe(0);
    expect(indexFromScroll(5000, 40, 24)).toBe(23);
  });
});
