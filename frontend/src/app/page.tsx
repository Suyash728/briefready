"use client";

import { useEffect, useRef, useState } from "react";
import BriefEditor from "@/components/BriefEditor";
import HighlightPane from "@/components/HighlightPane";
import QuestionsPanel from "@/components/QuestionsPanel";
import TracePanel from "@/components/TracePanel";
import { fetchSamples, startReviewRun, subscribeRunEvents, warmBackendHealth } from "@/lib/api";
import type {
  ChecklistItem,
  ClientQuestion,
  DraftBrief,
  ReadinessVerdict,
  ReviewResult,
  SampleRequest,
  TraceEvent,
} from "@/lib/types";

const DRAFT_STORAGE_KEY = "briefready_draft_v1";

type RightTab = "audit" | "brief" | "questions";

const VERDICT_LABEL: Record<ReadinessVerdict, { text: string; badge: string }> = {
  do_not_quote: {
    text: "Do Not Quote Yet",
    badge: "bg-rose-100 text-rose-900 border border-rose-300",
  },
  clarify_first: {
    text: "Clarify First",
    badge: "bg-amber-100 text-amber-900 border border-amber-300",
  },
  ready_to_scope: {
    text: "Ready to Scope",
    badge: "bg-emerald-100 text-emerald-900 border border-emerald-300",
  },
};

function formatBriefMarkdown(brief: DraftBrief): string {
  const listOrTbc = (items: string[]) =>
    items.length > 0 ? items.map((i) => `- ${i}`).join("\n") : "- To be confirmed";
  return [
    "# Project Brief",
    "",
    "## Project Summary",
    brief.project_summary,
    "",
    "## Deliverables",
    listOrTbc(brief.deliverables),
    "",
    "## Confirmed Features",
    listOrTbc(brief.features),
    "",
    "## Constraints",
    listOrTbc(brief.constraints),
    "",
    `## Timeline\n${brief.timeline}`,
    "",
    `## Responsibilities\n${brief.responsibilities}`,
    "",
    `## Definition of Done\n${brief.definition_of_done}`,
  ].join("\n");
}

function formatChecklistText(checklist: ChecklistItem[]): string {
  return checklist
    .map(
      (item) =>
        `- [${item.status === "confirmed" ? "x" : " "}] ${item.label} (${
          item.status === "confirmed" ? "Confirmed" : "To be confirmed"
        })`,
    )
    .join("\n");
}

function loadSavedDraft(): { rawText: string; result: ReviewResult | null } {
  if (typeof window === "undefined") return { rawText: "", result: null };
  try {
    const saved = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!saved) return { rawText: "", result: null };
    const parsed = JSON.parse(saved) as {
      rawText?: string;
      result?: ReviewResult | null;
    };
    return {
      rawText: typeof parsed.rawText === "string" ? parsed.rawText : "",
      result: parsed.result ?? null,
    };
  } catch {
    return { rawText: "", result: null };
  }
}

export default function HomePage() {
  const [samples, setSamples] = useState<SampleRequest[]>([]);
  const [rawText, setRawText] = useState(() => loadSavedDraft().rawText);
  const [result, setResult] = useState<ReviewResult | null>(() => loadSavedDraft().result);
  const [traces, setTraces] = useState<TraceEvent[]>([]);
  const [activeTab, setActiveTab] = useState<RightTab>("audit");
  const [activeRefId, setActiveRefId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [wakingEngine, setWakingEngine] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const unsubRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    void warmBackendHealth();
    fetchSamples()
      .then(setSamples)
      .catch(() => {
        // Samples remain optional if backend is still starting
      });

    return () => {
      unsubRef.current?.();
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ rawText, result }));
    } catch {
      // Ignore storage quota errors
    }
  }, [rawText, result]);

  const handleSelectSample = (sample: SampleRequest) => {
    setRawText(sample.raw_text);
    setErrorMsg(null);
  };

  const handleResetDraft = () => {
    unsubRef.current?.();
    setRawText("");
    setResult(null);
    setTraces([]);
    setActiveRefId(null);
    setErrorMsg(null);
    setIsRunning(false);
    setWakingEngine(false);
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = rawText.trim();
    if (trimmed.length < 20) {
      setErrorMsg("Please enter at least 20 characters so BriefReady can verify scope claims.");
      return;
    }
    if (trimmed.length > 15000) {
      setErrorMsg("Client request exceeds the 15,000-character limit.");
      return;
    }

    unsubRef.current?.();
    setErrorMsg(null);
    setTraces([]);
    setResult(null);
    setActiveRefId(null);
    setIsRunning(true);
    setWakingEngine(false);

    const wakeTimer = window.setTimeout(() => {
      setWakingEngine(true);
    }, 3000);

    try {
      const { run_id } = await startReviewRun(trimmed);
      unsubRef.current = subscribeRunEvents(
        run_id,
        (ev) => {
          setWakingEngine(false);
          setTraces((prev) => [...prev, ev]);
        },
        (completed) => {
          window.clearTimeout(wakeTimer);
          setWakingEngine(false);
          setIsRunning(false);
          setResult(completed);
          setActiveTab("audit");
        },
        (err) => {
          window.clearTimeout(wakeTimer);
          setWakingEngine(false);
          setIsRunning(false);
          setErrorMsg(err);
        },
      );
    } catch (err) {
      window.clearTimeout(wakeTimer);
      setWakingEngine(false);
      setIsRunning(false);
      setErrorMsg(err instanceof Error ? err.message : "Failed to start brief review.");
    }
  };

  const handleSelectHighlightRef = (refId: string) => {
    setActiveRefId(refId);
    setActiveTab("audit");
  };

  const updateBrief = (brief: DraftBrief) => {
    setResult((prev) => (prev ? { ...prev, brief } : prev));
  };

  const updateChecklist = (checklist: ChecklistItem[]) => {
    setResult((prev) => (prev ? { ...prev, checklist } : prev));
  };

  const updateQuestions = (questions: ClientQuestion[]) => {
    setResult((prev) => (prev ? { ...prev, questions } : prev));
  };

  const copyText = async (text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
    } catch {
      // Clipboard permission may be restricted in headless contexts
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">BriefReady</h1>
            <p className="text-xs text-slate-600">
              Quote-verified scope audit, Confirmed-only brief, and client questions
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {result && (
              <div
                aria-label="Brief Readiness Score"
                className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="text-sm font-bold text-slate-900">
                  Readiness: {result.readiness.score}/100
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-semibold ${
                    VERDICT_LABEL[result.readiness.verdict].badge
                  }`}
                >
                  {VERDICT_LABEL[result.readiness.verdict].text}
                </span>
                <span className="text-slate-700">
                  {result.readiness.confirmed_count} Confirmed · {result.readiness.unclear_count}{" "}
                  Unclear · {result.readiness.missing_count} Missing ·{" "}
                  {result.readiness.blocker_count} Blockers
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={handleResetDraft}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              Reset draft
            </button>
          </div>
        </div>
      </header>

      <main
        aria-label="BriefReady"
        className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12"
      >
        {/* Left Pane: Intake + Original Preserved Wording */}
        <div className="space-y-6 lg:col-span-5">
          <section
            aria-labelledby="intake-heading"
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <h2 id="intake-heading" className="mb-3 text-sm font-semibold text-slate-900">
              Client Request Intake
            </h2>

            {samples.length > 0 && (
              <div
                className="mb-3 flex flex-wrap gap-2"
                role="group"
                aria-label="Sample client requests"
              >
                {samples.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleSelectSample(sample)}
                    className="rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    {sample.title}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleReviewSubmit} className="space-y-3">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="raw-request-input" className="text-xs font-medium text-slate-700">
                    Paste raw client email, WhatsApp, or chat message
                  </label>
                  <span className="text-xs text-slate-500">{rawText.length} / 15,000</span>
                </div>
                <textarea
                  id="raw-request-input"
                  rows={7}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste the client's raw request here (20–15,000 characters)..."
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
                >
                  {errorMsg}
                </div>
              )}

              {wakingEngine && (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                >
                  Waking analysis engine...
                </div>
              )}

              <button
                type="submit"
                disabled={isRunning}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
              >
                {isRunning ? "Verifying Scope..." : "Review Brief"}
              </button>
            </form>
          </section>

          {result && (
            <HighlightPane
              rawText={result.raw_text}
              claims={result.claims}
              smells={result.smells}
              activeRefId={activeRefId}
              onSelectRef={handleSelectHighlightRef}
            />
          )}
        </div>

        {/* Right Pane: Trace + Audit / Editable Brief / Client Questions */}
        <div className="space-y-6 lg:col-span-7">
          <div className="flex flex-col gap-4">
            <TracePanel events={traces} />

            <section
              aria-label="Review Workspace"
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div
                role="tablist"
                aria-label="Brief review sections"
                className="mb-4 flex flex-wrap gap-2 border-b border-slate-200 pb-3"
              >
                {(
                  [
                    ["audit", "Audit (Confirmed / Unclear / Missing)"],
                    ["brief", "Editable Brief & Checklist"],
                    ["questions", "Client Questions"],
                  ] as const
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    id={`tab-${tabId}`}
                    aria-selected={activeTab === tabId}
                    aria-controls={result && activeTab === tabId ? `panel-${tabId}` : undefined}
                    onClick={() => setActiveTab(tabId)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-slate-900 ${
                      activeTab === tabId
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-800 hover:bg-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {!result ? (
                <p className="py-8 text-center text-sm text-slate-600">
                  Load a sample client request or paste your own message and click{" "}
                  <strong>Review Brief</strong> to run quote-verified extraction.
                </p>
              ) : (
                <>
                  {activeTab === "audit" && (
                    <div
                      id="panel-audit"
                      role="tabpanel"
                      aria-labelledby="tab-audit"
                      className="space-y-5"
                    >
                      <div className="flex flex-wrap gap-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                        <span>Claims: {result.verification.total_claims}</span>
                        <span>Verified Quotes: {result.verification.verified_quotes}</span>
                        <span>Auto-Demoted: {result.verification.demoted_count}</span>
                        <span>Repair Retries: {result.verification.retries_used}</span>
                      </div>

                      <div className="space-y-3">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                          Extracted Claims
                        </h3>
                        {result.claims.map((claim) => {
                          const isSelected = activeRefId === claim.id;
                          return (
                            <div
                              key={claim.id}
                              className={`rounded-lg border p-3 transition ${
                                isSelected
                                  ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                                  : "border-slate-200 bg-white"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${
                                      claim.status === "confirmed"
                                        ? "bg-emerald-100 text-emerald-900"
                                        : claim.status === "unclear"
                                          ? "bg-amber-100 text-amber-900"
                                          : "bg-rose-100 text-rose-900"
                                    }`}
                                  >
                                    {claim.status}
                                  </span>
                                  <span className="text-xs font-medium text-slate-600">
                                    {claim.category}
                                  </span>
                                </div>
                                {claim.audit_note && (
                                  <span className="rounded bg-amber-50 px-2 py-0.5 text-xs text-amber-900 border border-amber-200">
                                    {claim.audit_note}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1.5 text-sm font-medium text-slate-900">
                                {claim.summary}
                              </p>
                              {claim.quotes.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {claim.quotes.map((q, qi) => (
                                    <button
                                      key={qi}
                                      type="button"
                                      onClick={() => setActiveRefId(claim.id)}
                                      className="min-h-[24px] min-w-[24px] rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs text-slate-800 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900"
                                    >
                                      &ldquo;{q.quote}&rdquo;
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {result.smells.length > 0 && (
                        <div className="space-y-2 border-t border-slate-200 pt-4">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                            Vague-Term Smells (ISO 29148)
                          </h3>
                          <ul className="space-y-2">
                            {result.smells.map((smell) => (
                              <li key={smell.id}>
                                <button
                                  type="button"
                                  onClick={() => setActiveRefId(smell.id)}
                                  className={`w-full rounded-lg border p-2.5 text-left text-xs transition focus:outline-none focus:ring-2 focus:ring-slate-900 ${
                                    activeRefId === smell.id
                                      ? "border-slate-900 bg-rose-50"
                                      : "border-slate-200 bg-white hover:bg-slate-50"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-rose-900">
                                      &ldquo;{smell.term}&rdquo; ({smell.category.replace("_", " ")}
                                      )
                                    </span>
                                    <span className="text-slate-500">
                                      [{smell.start}:{smell.end}]
                                    </span>
                                  </div>
                                  <p className="mt-1 text-slate-700">
                                    Decision needed: {smell.decision_needed}
                                  </p>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === "brief" && (
                    <div id="panel-brief" role="tabpanel" aria-labelledby="tab-brief">
                      <BriefEditor
                        brief={result.brief}
                        checklist={result.checklist}
                        onBriefChange={updateBrief}
                        onChecklistChange={updateChecklist}
                        onCopyBrief={() => void copyText(formatBriefMarkdown(result.brief))}
                        onCopyChecklist={() => void copyText(formatChecklistText(result.checklist))}
                      />
                    </div>
                  )}

                  {activeTab === "questions" && (
                    <div id="panel-questions" role="tabpanel" aria-labelledby="tab-questions">
                      <QuestionsPanel
                        questions={result.questions}
                        onQuestionsChange={updateQuestions}
                        onSelectLinkedClaim={(cid) => handleSelectHighlightRef(cid)}
                      />
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
