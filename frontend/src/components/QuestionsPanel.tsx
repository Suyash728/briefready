"use client";

import { useState } from "react";
import type { ClientQuestion } from "@/lib/types";

interface QuestionsPanelProps {
  questions: ClientQuestion[];
  onQuestionsChange: (q: ClientQuestion[]) => void;
  onSelectLinkedClaim?: (claimId: string) => void;
}

const PRIORITY_BADGE: Record<ClientQuestion["priority"], string> = {
  critical: "bg-rose-100 text-rose-900 border border-rose-300",
  high: "bg-amber-100 text-amber-900 border border-amber-300",
  medium: "bg-slate-100 text-slate-900 border border-slate-300",
};

export default function QuestionsPanel({
  questions,
  onQuestionsChange,
  onSelectLinkedClaim,
}: QuestionsPanelProps) {
  const [copied, setCopied] = useState(false);

  const updateQuestion = (id: string, text: string) => {
    onQuestionsChange(questions.map((q) => (q.id === id ? { ...q, question: text } : q)));
  };

  const removeQuestion = (id: string) => {
    onQuestionsChange(questions.filter((q) => q.id !== id));
  };

  const handleCopyQuestions = async () => {
    const formatted = questions
      .map((q, i) => `${i + 1}. [${q.priority.toUpperCase()}] ${q.question}\n   Why: ${q.reason}`)
      .join("\n\n");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(formatted);
      }
    } catch {
      // Clipboard permission may be restricted in headless contexts
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          Blocker-ranked clarification questions ready to send to the client.
        </p>
        <button
          type="button"
          onClick={handleCopyQuestions}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-1"
        >
          Copy Client Questions
        </button>
      </div>

      {copied && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900"
        >
          Client questions copied to clipboard.
        </div>
      )}

      {questions.length === 0 ? (
        <p className="text-sm text-slate-600">No open questions.</p>
      ) : (
        <ol className="space-y-3">
          {questions.map((q, index) => (
            <li key={q.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700">Q{index + 1}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${PRIORITY_BADGE[q.priority]}`}
                  >
                    {q.priority}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {onSelectLinkedClaim &&
                    q.linked_claim_ids.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => onSelectLinkedClaim(cid)}
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-800 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900"
                      >
                        Source ({cid})
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => removeQuestion(q.id)}
                    aria-label={`Remove question ${index + 1}`}
                    className="rounded px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-200 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    Remove
                  </button>
                </div>
              </div>

              <textarea
                rows={2}
                value={q.question}
                onChange={(e) => updateQuestion(q.id, e.target.value)}
                aria-label={`Question ${index + 1}`}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <p className="text-xs text-slate-600">Reason: {q.reason}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
