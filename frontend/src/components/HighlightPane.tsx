"use client";

import { useEffect, useRef } from "react";
import { buildTextSegments } from "@/lib/spans";
import type { ExtractedClaim, SmellSpan } from "@/lib/types";

interface HighlightPaneProps {
  rawText: string;
  claims: ExtractedClaim[];
  smells: SmellSpan[];
  activeRefId: string | null;
  onSelectRef: (refId: string) => void;
}

const SEGMENT_STYLES: Record<"confirmed" | "unclear" | "smell", string> = {
  confirmed: "bg-emerald-100 text-emerald-950 border-b-2 border-emerald-700 hover:bg-emerald-200",
  unclear:
    "bg-amber-100 text-amber-950 border-b-2 border-dashed border-amber-700 hover:bg-amber-200",
  smell: "bg-rose-100 text-rose-950 border-b-2 border-dotted border-rose-700 hover:bg-rose-200",
};

export default function HighlightPane({
  rawText,
  claims,
  smells,
  activeRefId,
  onSelectRef,
}: HighlightPaneProps) {
  const segments = buildTextSegments(rawText, claims, smells);
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (activeRefId && activeBtnRef.current) {
      activeBtnRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeRefId]);

  return (
    <section
      aria-labelledby="original-request-heading"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="original-request-heading" className="text-sm font-semibold text-slate-900">
          Original Client Wording (Verified Spans)
        </h2>
        <div className="flex flex-wrap gap-2 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 border-b-2 border-emerald-700">
            Confirmed
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 border-b-2 border-dashed border-amber-700">
            Unclear
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 border-b-2 border-dotted border-rose-700">
            Vague smell
          </span>
        </div>
      </div>

      <div className="whitespace-pre-wrap rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm leading-relaxed text-slate-900">
        {segments.map((seg, idx) => {
          if (seg.kind === "plain" || seg.refIds.length === 0) {
            return <span key={`${seg.start}-${idx}`}>{seg.text}</span>;
          }
          const primaryRef = seg.refIds[0];
          const isActive = activeRefId !== null && seg.refIds.includes(activeRefId);
          return (
            <button
              key={`${seg.start}-${idx}`}
              ref={isActive ? activeBtnRef : undefined}
              type="button"
              onClick={() => onSelectRef(primaryRef)}
              aria-pressed={isActive}
              aria-label={`${seg.kind} highlight: ${seg.text}`}
              className={`inline-flex min-h-[24px] min-w-[24px] items-center justify-center cursor-pointer rounded-sm px-1 py-0.5 text-left transition focus:outline-none focus:ring-2 focus:ring-slate-900 ${
                SEGMENT_STYLES[seg.kind]
              } ${isActive ? "ring-2 ring-slate-900 font-medium" : ""}`}
            >
              {seg.text}
            </button>
          );
        })}
      </div>
    </section>
  );
}
