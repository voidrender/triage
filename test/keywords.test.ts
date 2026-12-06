import { describe, expect, it } from "vitest";
import { extractKeywords } from "../src/keywords.js";

describe("extractKeywords", () => {
  it("keeps meaningful words and drops stop words", () => {
    expect(extractKeywords("Crash when opening the map editor")).toEqual([
      "crash",
      "opening",
      "map",
      "editor",
    ]);
  });

  it("strips punctuation and quotes", () => {
    expect(extractKeywords('"Login" fails: error 500!')).toEqual(["login", "fails", "error", "500"]);
  });

  it("neutralizes search operators", () => {
    const keywords = extractKeywords("is:closed repo:other/x broken");
    expect(keywords).toEqual(["closed", "repo", "other", "broken"]);
    expect(keywords.join(" ")).not.toMatch(/[:/]/);
  });

  it("deduplicates and drops short tokens except numbers", () => {
    expect(extractKeywords("UI ui lag 4 lag")).toEqual(["lag", "4"]);
  });

  it("returns nothing for a title of stop words", () => {
    expect(extractKeywords("It is not the bug")).toEqual([]);
  });

  it("caps the number of keywords", () => {
    expect(extractKeywords("alpha bravo charlie delta echo foxtrot golf", 3)).toEqual([
      "alpha",
      "bravo",
      "charlie",
    ]);
  });
});
