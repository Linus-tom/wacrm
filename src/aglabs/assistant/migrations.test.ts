import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  join(process.cwd(), "supabase", "migrations", "9004_aglabs_assistant_keep_on_redeem.sql"),
  "utf8"
);

describe("aglabs_assistant on invite redeem", () => {
  it("blocks deleting an account whose assistant holds typed-in data", () => {
    expect(sql).toMatch(/BEFORE DELETE ON accounts/i);
    expect(sql).toMatch(/business_summary/);
    expect(sql).toMatch(/cardinality\(a\.goals\) > 0/);
  });

  it("raises the same error redeem_invitation uses for other data", () => {
    expect(sql).toContain("Your account already contains data");
    expect(sql).toMatch(/ERRCODE = '23505'/);
  });
});
