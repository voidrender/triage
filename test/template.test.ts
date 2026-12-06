import { describe, expect, it } from "vitest";
import { renderTemplate } from "../src/template.js";

describe("renderTemplate", () => {
  it("replaces every placeholder, including repeats", () => {
    expect(
      renderTemplate("{user}: {title} is #{issueNumber} ({issueUrl}). Thanks {user}!", {
        user: "<@1>",
        title: "Crash",
        issueNumber: "7",
        issueUrl: "https://github.com/o/r/issues/7",
      }),
    ).toBe("<@1>: Crash is #7 (https://github.com/o/r/issues/7). Thanks <@1>!");
  });

  it("leaves unknown placeholders alone", () => {
    expect(renderTemplate("Hi {foo} {user}", { user: "x" })).toBe("Hi {foo} x");
  });
});
