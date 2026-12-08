import type { BookingsResponse, MutationResult, RequestDetailDto } from "@shared/api";
import { MAX_OCCURRENCES } from "@shared/constants";
import { addDays, localToUtc } from "@shared/time";
import { describe, expect, it } from "vitest";
import { cancelBooking, createBooking, updateBooking } from "../src/worker/services/bookings";
import { household, serviceCtx, uuid } from "./helpers";

// D1 binds at most 100 parameters per query. A series of MAX_OCCURRENCES weekly dates
// produces id lists far above that, so every query over those ids must stay below it.
const START = "2030-01-07";
const UNTIL = addDays(START, 7 * (MAX_OCCURRENCES - 1));
const NOW = new Date(localToUtc("2030-01-01", "12:00"));
const range = `from=${localToUtc("2030-01-01", "00:00")}&to=${localToUtc("2033-01-01", "00:00")}`;

function ok(r: MutationResult) {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
}

async function setup() {
  const h = await household();
  const tim = { id: h.tim.id, name: "Tim", role: "member" as const };
  const lena = { id: h.lena.id, name: "Lena", role: "member" as const };
  const series = (actor: typeof tim) =>
    createBooking(serviceCtx(actor, NOW), {
      clientId: uuid(),
      startDate: START,
      endDate: START,
      allDay: false,
      startTime: "17:00",
      endTime: "19:00",
      repeat: "weekly",
      until: UNTIL,
      note: null,
    });
  return { ...h, actors: { tim, lena }, series };
}

describe("long weekly series (D1 parameter limit)", () => {
  it("creates a series with the maximum number of occurrences", async () => {
    const { actors, series } = await setup();
    const res = ok(await series(actors.tim));
    expect(res.bookings).toHaveLength(MAX_OCCURRENCES);
    expect(res.bookings.every((b) => b.status === "active")).toBe(true);
  });

  it("turns a fully overlapping long series into requests and lists them", async () => {
    const { tim, lena, actors, series } = await setup();
    ok(await series(actors.tim));
    const asked = ok(await series(actors.lena));
    expect(asked.outcome).toBe("requested");
    expect(asked.requests).toHaveLength(MAX_OCCURRENCES);

    const all = await tim.json<BookingsResponse>(`/api/bookings?${range}`);
    expect(all.status).toBe(200);
    expect(all.body.bookings).toHaveLength(2 * MAX_OCCURRENCES);
    expect(all.body.requests).toHaveLength(MAX_OCCURRENCES);

    const incoming = await tim.json<{ incoming: RequestDetailDto[]; outgoing: RequestDetailDto[] }>("/api/requests");
    expect(incoming.status).toBe(200);
    expect(incoming.body.incoming).toHaveLength(MAX_OCCURRENCES);
    const outgoing = await lena.json<{ incoming: RequestDetailDto[]; outgoing: RequestDetailDto[] }>("/api/requests");
    expect(outgoing.body.outgoing).toHaveLength(MAX_OCCURRENCES);
  });

  it("cancels this and all following occurrences and frees the waiting requests", async () => {
    const { tim, actors, series } = await setup();
    const own = ok(await series(actors.tim));
    ok(await series(actors.lena));

    const out = ok(await cancelBooking(serviceCtx(actors.tim, NOW), own.bookings[1]!.id, { clientId: uuid(), scope: "following" }));
    expect(out.outcome).toBe("cancelled");
    expect(out.bookings).toHaveLength(MAX_OCCURRENCES - 1);
    expect(out.bookings.every((b) => b.status === "cancelled")).toBe(true);

    const all = await tim.json<BookingsResponse>(`/api/bookings?${range}`);
    const lenas = all.body.bookings.filter((b) => b.ownerId === actors.lena.id);
    expect(lenas.filter((b) => b.status === "active")).toHaveLength(MAX_OCCURRENCES - 1);
    expect(lenas.filter((b) => b.status === "requested")).toHaveLength(1);
  });

  it("edits this and all following occurrences", async () => {
    const { actors, series } = await setup();
    const own = ok(await series(actors.tim));
    ok(await series(actors.lena));

    const second = own.bookings[1]!;
    const upd = ok(
      await updateBooking(serviceCtx(actors.tim, NOW), second.id, {
        clientId: uuid(),
        startDate: "2030-01-14",
        endDate: "2030-01-14",
        allDay: false,
        startTime: "20:00",
        endTime: "21:00",
        note: "Training",
        scope: "following",
      }),
    );
    expect(upd.outcome).toBe("updated");
    expect(upd.bookings).toHaveLength(MAX_OCCURRENCES - 1);
    expect(upd.bookings.every((b) => b.note === "Training")).toBe(true);
    expect(upd.bookings.at(-1)!.startsAt).toBe(localToUtc(UNTIL, "20:00"));
  });
});
