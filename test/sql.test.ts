import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createDb } from "../src/worker/db/client";
import { user } from "../src/worker/db/schema";
import { inIds } from "../src/worker/lib/sql";
import { household } from "./helpers";

describe("inIds", () => {
  it("binds the whole id list as one parameter", () => {
    const ids = Array.from({ length: 500 }, (_, i) => `id-${i}`);
    const query = createDb(env.DB).select().from(user).where(inIds(user.id, ids)).toSQL();
    expect(query.params).toEqual([JSON.stringify(ids)]);
  });

  it("matches exactly the listed ids, even far beyond D1's 100-parameter limit", async () => {
    const { tim, lena } = await household();
    const ids = [tim.id, lena.id, ...Array.from({ length: 1000 }, (_, i) => `missing-${i}`)];
    const rows = await createDb(env.DB).select({ id: user.id }).from(user).where(inIds(user.id, ids));
    expect(rows.map((r) => r.id).sort()).toEqual([tim.id, lena.id].sort());
  });

  it("matches nothing for an empty list", async () => {
    await household();
    const rows = await createDb(env.DB).select().from(user).where(inIds(user.id, []));
    expect(rows).toEqual([]);
  });

  it("treats ids as data, not SQL", async () => {
    const { tim } = await household();
    const ids = [`') OR 1=1 --`, `" OR "1"="1`, tim.id];
    const rows = await createDb(env.DB).select({ id: user.id }).from(user).where(inIds(user.id, ids));
    expect(rows.map((r) => r.id)).toEqual([tim.id]);
  });
});
