import { describe, expect, it } from "vitest";
import { rankRelated, stem, titleSimilarity } from "../src/similarity.js";

describe("stem", () => {
  it("folds common verb and plural endings together", () => {
    expect(["crash", "crashes", "crashed", "crashing"].map(stem)).toEqual(
      Array(4).fill("crash"),
    );
    expect(["load", "loads", "loaded", "loading"].map(stem)).toEqual(Array(4).fill("load"));
    expect(["save", "saves", "saved", "saving"].map(stem)).toEqual(Array(4).fill("sav"));
    expect(["entry", "entries"].map(stem)).toEqual(["entry", "entry"]);
  });

  it("leaves short words and numbers alone", () => {
    expect(["map", "ui", "500", "class"].map(stem)).toEqual(["map", "ui", "500", "class"]);
  });
});

describe("titleSimilarity", () => {
  it("is 1 for titles with the same keywords", () => {
    expect(titleSimilarity("Map editor crashes", "Crash in the map editor")).toBe(1);
  });

  it("scores shared keywords against all keywords in either title", () => {
    expect(titleSimilarity("Dice roller crashes on mobile", "Dice roller crashes on desktop")).toBe(
      3 / 5,
    );
  });

  it("scores a single shared word in long titles low", () => {
    expect(
      titleSimilarity("Crash when saving a character sheet", "Crash opening the map on iPad"),
    ).toBeLessThan(0.2);
  });

  it("is 0 when either title has no keywords", () => {
    expect(titleSimilarity("It is not the bug", "Map editor crashes")).toBe(0);
  });
});

describe("rankRelated", () => {
  const issue = (number: number, title: string) => ({ number, title, url: `u${number}` });

  it("drops weak matches, sorts the rest by score, and caps the count", () => {
    const candidates = [
      issue(1, "Crash opening a character sheet on iPad"),
      issue(2, "Map editor crash"),
      issue(3, "Map editor crashes on load"),
      issue(4, "Editor freezes"),
    ];
    const ranked = rankRelated("Map editor crashes", candidates, { limit: 5, minSimilarity: 0.4 });
    expect(ranked.map((i) => i.number)).toEqual([2, 3]);
    expect(
      rankRelated("Map editor crashes", candidates, { limit: 1, minSimilarity: 0.4 }).map(
        (i) => i.number,
      ),
    ).toEqual([2]);
  });

  it("keeps GitHub's order for equal scores", () => {
    const candidates = [issue(7, "Editor crash"), issue(5, "Crash in editor")];
    expect(
      rankRelated("Editor crashes", candidates, { limit: 5, minSimilarity: 0.4 }).map(
        (i) => i.number,
      ),
    ).toEqual([7, 5]);
  });
});
