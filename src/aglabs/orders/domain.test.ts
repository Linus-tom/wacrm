import { describe, expect, it } from "vitest";
import { asQueueStage, orderBusinessDay, readOrderCursor, writeOrderCursor } from "./domain";

const id = "10000000-0000-4000-8000-000000000001";
const at = "2026-12-09T00:05:11.123456+00:00";

describe("order queue cursor", () => {
  it("preserves ties and database microseconds", () => {
    expect(readOrderCursor(writeOrderCursor({ at, id }))).toEqual({ at, id });
  });
  it("rejects invalid values instead of extending a filter", () => {
    expect(readOrderCursor(writeOrderCursor({ at: at + ",extra", id }))).toBeUndefined();
    expect(readOrderCursor(writeOrderCursor({ at, id: "not-a-uuid" }))).toBeUndefined();
    expect(readOrderCursor("Z".repeat(180))).toBeUndefined();
    expect(readOrderCursor("garbage")).toBeUndefined();
    expect(asQueueStage("__proto__")).toBeUndefined();
    expect(asQueueStage("producao")).toBe("producao");
  });
});

describe("today in the order operation", () => {
  it("uses São Paulo midnight, not UTC midnight", () => {
    expect(orderBusinessDay(new Date("2026-12-09T02:59:59Z"))).toEqual({
      start: "2026-12-08T00:00:00-03:00", end: "2026-12-09T00:00:00-03:00",
    });
    expect(orderBusinessDay(new Date("2026-12-09T03:00:00Z")).start).toBe("2026-12-09T00:00:00-03:00");
  });
  it("crosses month and year according to the business date", () => {
    expect(orderBusinessDay(new Date("2027-01-01T01:30:00Z")).end).toBe("2027-01-01T00:00:00-03:00");
  });
});
