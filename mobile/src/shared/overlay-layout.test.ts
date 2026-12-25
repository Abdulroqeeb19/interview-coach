import { describe, expect, it } from "vitest";
import { clampToWorkArea, defaultOverlayPosition } from "./overlay-layout";

const SIZE = { width: 400, height: 300 };
const AREA = { x: 1920, y: 0, width: 1920, height: 1040 };

describe("clampToWorkArea", () => {
  it("leaves a panel that already fits alone", () => {
    expect(clampToWorkArea({ x: 2100, y: 100 }, SIZE, AREA)).toEqual({ x: 2100, y: 100 });
  });

  it("pulls a panel back from the left and top edges of a second display", () => {
    expect(clampToWorkArea({ x: 1700, y: -40 }, SIZE, AREA)).toEqual({ x: 1920, y: 0 });
  });

  it("pulls a panel back from the right and bottom edges", () => {
    expect(clampToWorkArea({ x: 3800, y: 900 }, SIZE, AREA)).toEqual({ x: 3440, y: 740 });
  });

  it("pins a panel larger than the work area to its top-left", () => {
    expect(clampToWorkArea({ x: 2500, y: 500 }, { width: 2200, height: 1200 }, AREA)).toEqual({
      x: 1920,
      y: 0,
    });
  });
});

describe("defaultOverlayPosition", () => {
  it("centres the panel horizontally and sits 24 px below the top", () => {
    expect(defaultOverlayPosition(SIZE, AREA)).toEqual({ x: 1920 + (1920 - 400) / 2, y: 24 });
  });

  it("stays inside a short work area", () => {
    const short = { x: 0, y: 0, width: 1280, height: 320 };
    expect(defaultOverlayPosition(SIZE, short)).toEqual({ x: 440, y: 20 });
  });
});
