import type { ExtractedClaim, SmellSpan } from "./types";

export interface TextSegment {
  text: string;
  start: number;
  end: number;
  kind: "plain" | "confirmed" | "unclear" | "smell";
  refIds: string[];
}

interface Annotation {
  start: number;
  end: number;
  kind: "confirmed" | "unclear" | "smell";
  refId: string;
}

const KIND_PRIORITY: Record<TextSegment["kind"], number> = {
  plain: 0,
  confirmed: 1,
  unclear: 2,
  smell: 3,
};

/**
 * Split rawText into deterministic, non-overlapping segments preserving 100% of characters.
 * Overlap priority: smell > unclear > confirmed.
 */
export function buildTextSegments(
  rawText: string,
  claims: ExtractedClaim[],
  smells: SmellSpan[],
): TextSegment[] {
  if (!rawText) return [];

  const annotations: Annotation[] = [];

  for (const smell of smells) {
    if (smell.start >= 0 && smell.end > smell.start && smell.end <= rawText.length) {
      annotations.push({
        start: smell.start,
        end: smell.end,
        kind: "smell",
        refId: smell.id,
      });
    }
  }

  for (const claim of claims) {
    if (claim.status !== "confirmed" && claim.status !== "unclear") continue;
    for (const q of claim.quotes) {
      if (q.verified && q.start >= 0 && q.end > q.start && q.end <= rawText.length) {
        annotations.push({
          start: q.start,
          end: q.end,
          kind: claim.status,
          refId: claim.id,
        });
      }
    }
  }

  if (annotations.length === 0) {
    return [{ text: rawText, start: 0, end: rawText.length, kind: "plain", refIds: [] }];
  }

  const boundaries = new Set<number>([0, rawText.length]);
  for (const ann of annotations) {
    boundaries.add(ann.start);
    boundaries.add(ann.end);
  }
  const sortedBounds = Array.from(boundaries).sort((a, b) => a - b);

  const segments: TextSegment[] = [];
  for (let i = 0; i < sortedBounds.length - 1; i++) {
    const start = sortedBounds[i];
    const end = sortedBounds[i + 1];
    if (start >= end) continue;

    let bestKind: TextSegment["kind"] = "plain";
    const refIds: string[] = [];

    for (const ann of annotations) {
      if (ann.start <= start && ann.end >= end) {
        if (!refIds.includes(ann.refId)) {
          refIds.push(ann.refId);
        }
        if (KIND_PRIORITY[ann.kind] > KIND_PRIORITY[bestKind]) {
          bestKind = ann.kind;
        }
      }
    }

    const prev = segments[segments.length - 1];
    if (
      prev &&
      prev.kind === bestKind &&
      prev.refIds.length === refIds.length &&
      prev.refIds.every((id, idx) => id === refIds[idx])
    ) {
      prev.end = end;
      prev.text = rawText.slice(prev.start, end);
    } else {
      segments.push({
        text: rawText.slice(start, end),
        start,
        end,
        kind: bestKind,
        refIds,
      });
    }
  }

  return segments;
}
