import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, EYES, SHAPES, normalizeLook } from "./look";
import { FACES, PLUSH_FILES, SHAPE_PATHS } from "./avatar-data";

describe("normalizeLook", () => {
  it("keeps a valid look", () => {
    const look = { name: "Lia", shape: "cloud", eyes: "happy", color: "#EC4899", finish: "flat" } as const;
    expect(normalizeLook(look)).toEqual(look);
  });

  it("resets anything invalid to the default", () => {
    expect(normalizeLook({ name: "  ", shape: "star", eyes: "dots", color: "red", finish: "fur" })).toEqual(DEFAULT_LOOK);
    expect(normalizeLook({ shape: "toString" }).shape).toBe(DEFAULT_LOOK.shape);
    expect(normalizeLook(null)).toEqual(DEFAULT_LOOK);
  });

  it("trims and caps the name", () => {
    expect(normalizeLook({ name: "  " + "a".repeat(40) }).name).toHaveLength(24);
  });
});

describe("avatar data", () => {
  it("has an outline, a plush body and every face for each shape", () => {
    for (const s of SHAPES) {
      expect(SHAPE_PATHS[s.id]).toMatch(/^M.*Z$/);
      expect(PLUSH_FILES[s.id]).toMatch(/^[a-z]+$/);
      for (const e of EYES) {
        const face = FACES[s.id][e.id];
        expect(face).toHaveLength(2);
        for (const eye of face) {
          expect(eye).toHaveLength(8);
          expect(eye[0]).toBeGreaterThan(0);
          expect(eye[1]).toBeGreaterThan(0);
        }
      }
    }
  });
});
