import { describe, expect, it } from "vitest";
import { buildTextSegments } from "@/lib/spans";
import type { ExtractedClaim, SmellSpan } from "@/lib/types";

describe("buildTextSegments", () => {
  it("reconstructs exact rawText with non-overlapping, adjacent, and nested spans", () => {
    const rawText = "Build a modern 4-page website quickly for fitness.";

    const claims: ExtractedClaim[] = [
      {
        id: "c1",
        category: "deliverable",
        summary: "4-page website",
        status: "confirmed",
        quotes: [{ quote: "4-page website", start: 15, end: 29, verified: true }],
      },
      {
        id: "c2",
        category: "feature",
        summary: "Modern website",
        status: "unclear",
        quotes: [{ quote: "modern 4-page", start: 8, end: 21, verified: true }],
      },
    ];

    const smells: SmellSpan[] = [
      {
        id: "s1",
        term: "modern",
        category: "vague_adjective",
        start: 8,
        end: 14,
        decision_needed: "Define style",
      },
      {
        id: "s2",
        term: "quickly",
        category: "unquantified_timeline",
        start: 30,
        end: 37,
        decision_needed: "Set date",
      },
    ];

    const segments = buildTextSegments(rawText, claims, smells);
    expect(segments.map((s) => s.text).join("")).toBe(rawText);

    // Smell overrides unclear/confirmed on overlap ("modern")
    const modernSeg = segments.find((s) => s.text === "modern");
    expect(modernSeg?.kind).toBe("smell");
    expect(modernSeg?.refIds).toContain("s1");

    // Unclear overrides confirmed on overlap ("4-page")
    const fourPageSeg = segments.find((s) => s.text === "4-page");
    expect(fourPageSeg?.kind).toBe("unclear");

    // Non-overlapping confirmed tail (" website")
    const websiteSeg = segments.find((s) => s.text === " website");
    expect(websiteSeg?.kind).toBe("confirmed");
  });

  it("returns single plain segment when there are no highlights", () => {
    const rawText = "Plain client request.";
    const segments = buildTextSegments(rawText, [], []);
    expect(segments).toEqual([
      { text: rawText, start: 0, end: rawText.length, kind: "plain", refIds: [] },
    ]);
  });
});
