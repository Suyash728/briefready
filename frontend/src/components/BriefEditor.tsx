"use client";

import { useState } from "react";
import type { ChecklistItem, DraftBrief } from "@/lib/types";

interface BriefEditorProps {
  brief: DraftBrief;
  checklist: ChecklistItem[];
  onBriefChange: (b: DraftBrief) => void;
  onChecklistChange: (c: ChecklistItem[]) => void;
  onCopyBrief: () => void;
  onCopyChecklist: () => void;
}

function isUnresolved(value: string): boolean {
  return value.trim().toLowerCase() === "to be confirmed";
}

export default function BriefEditor({
  brief,
  checklist,
  onBriefChange,
  onChecklistChange,
  onCopyBrief,
  onCopyChecklist,
}: BriefEditorProps) {
  const [newItemLabel, setNewItemLabel] = useState("");
  const [copiedBanner, setCopiedBanner] = useState<string | null>(null);

  const updateListField = (key: "deliverables" | "features" | "constraints", text: string) => {
    const items = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    onBriefChange({ ...brief, [key]: items });
  };

  const toggleChecklistStatus = (id: string) => {
    onChecklistChange(
      checklist.map((item) =>
        item.id === id
          ? {
              ...item,
              status: item.status === "confirmed" ? "to_be_confirmed" : "confirmed",
            }
          : item,
      ),
    );
  };

  const updateChecklistLabel = (id: string, label: string) => {
    onChecklistChange(checklist.map((item) => (item.id === id ? { ...item, label } : item)));
  };

  const removeChecklistItem = (id: string) => {
    onChecklistChange(checklist.filter((item) => item.id !== id));
  };

  const addChecklistItem = () => {
    const trimmed = newItemLabel.trim();
    if (!trimmed) return;
    onChecklistChange([
      ...checklist,
      {
        id: `chk-custom-${Date.now()}`,
        label: trimmed,
        status: "to_be_confirmed",
      },
    ]);
    setNewItemLabel("");
  };

  const handleCopyBrief = () => {
    onCopyBrief();
    setCopiedBanner("Brief Markdown copied to clipboard.");
  };

  const handleCopyChecklist = () => {
    onCopyChecklist();
    setCopiedBanner("Deliverables checklist copied to clipboard.");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          Populated strictly from verified Confirmed details. Gaps remain{" "}
          <span className="font-semibold text-amber-900">To be confirmed</span>.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCopyBrief}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            Copy Brief (Markdown)
          </button>
          <button
            type="button"
            onClick={handleCopyChecklist}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            Copy Checklist
          </button>
        </div>
      </div>

      {copiedBanner && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900"
        >
          {copiedBanner}
        </div>
      )}

      <div className="space-y-4">
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label
              htmlFor="brief-project-summary"
              className="text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Project Summary
            </label>
            {isUnresolved(brief.project_summary) && (
              <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                To be confirmed
              </span>
            )}
          </div>
          <textarea
            id="brief-project-summary"
            rows={2}
            value={brief.project_summary}
            onChange={(e) => onBriefChange({ ...brief, project_summary: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="brief-deliverables"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Deliverables (one per line)
            </label>
            <textarea
              id="brief-deliverables"
              rows={3}
              value={brief.deliverables.join("\n")}
              placeholder="To be confirmed"
              onChange={(e) => updateListField("deliverables", e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-600 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="brief-features"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Confirmed Features
            </label>
            <textarea
              id="brief-features"
              rows={3}
              value={brief.features.join("\n")}
              placeholder="To be confirmed"
              onChange={(e) => updateListField("features", e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-600 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="brief-constraints"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Constraints
            </label>
            <textarea
              id="brief-constraints"
              rows={3}
              value={brief.constraints.join("\n")}
              placeholder="To be confirmed"
              onChange={(e) => updateListField("constraints", e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-600 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {(
            [
              ["timeline", "Timeline"],
              ["responsibilities", "Responsibilities"],
              ["definition_of_done", "Definition of Done"],
            ] as const
          ).map(([field, label]) => (
            <div key={field}>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor={`brief-${field}`}
                  className="text-xs font-semibold uppercase tracking-wide text-slate-700"
                >
                  {label}
                </label>
                {isUnresolved(brief[field]) && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                    To be confirmed
                  </span>
                )}
              </div>
              <input
                id={`brief-${field}`}
                type="text"
                value={brief[field]}
                onChange={(e) => onBriefChange({ ...brief, [field]: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          ))}
        </div>
      </div>

      <section aria-labelledby="checklist-heading" className="border-t border-slate-200 pt-4">
        <h3 id="checklist-heading" className="mb-3 text-sm font-semibold text-slate-900">
          Deliverables Checklist
        </h3>
        <ul className="space-y-2">
          {checklist.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2"
            >
              <input
                type="checkbox"
                checked={item.status === "confirmed"}
                onChange={() => toggleChecklistStatus(item.id)}
                aria-label={`Mark "${item.label}" as confirmed`}
                className="h-4 w-4 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
              />
              <input
                type="text"
                value={item.label}
                onChange={(e) => updateChecklistLabel(item.id, e.target.value)}
                aria-label={`Checklist item ${item.id}`}
                className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-2 py-1 text-sm text-slate-900 focus:border-slate-300 focus:bg-white focus:outline-none"
              />
              <span
                className={`rounded px-2 py-0.5 text-xs font-medium ${
                  item.status === "confirmed"
                    ? "bg-emerald-100 text-emerald-900"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                {item.status === "confirmed" ? "Confirmed" : "To be confirmed"}
              </span>
              <button
                type="button"
                onClick={() => removeChecklistItem(item.id)}
                aria-label={`Remove ${item.label}`}
                className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={newItemLabel}
            onChange={(e) => setNewItemLabel(e.target.value)}
            placeholder="Add checklist item..."
            aria-label="New checklist item"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-600 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          <button
            type="button"
            onClick={addChecklistItem}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-1"
          >
            Add Item
          </button>
        </div>
      </section>
    </div>
  );
}
