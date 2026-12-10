"use client";

import { useRef, useState } from "react";
import TracePanel, { type TraceEvent } from "@/components/TracePanel";
import { api, postJson } from "@/lib/api";
import { streamEvents } from "@/lib/sse";

/** Runs the agent on `input`: live trace over SSE, human approval, result. */
export default function AgentRun({ input }: { input: string }) {
  const [privacy, setPrivacy] = useState(false);
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [runId, setRunId] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);

  async function guarded(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  function listen(id: string) {
    stop.current?.();
    stop.current = streamEvents(`/runs/${id}/events`, {
      onMessage: (data) => {
        const ev: TraceEvent & { result?: string } = JSON.parse(data);
        setEvents((prev) => [...prev, ev]);
        if (ev.node === "approval" && ev.status === "waiting") setWaiting(true);
        if (ev.result) setResult(ev.result);
      },
      onEnd: () => {
        stop.current = null;
      },
      onError: (e) => setError(e.message),
    });
  }

  const run = () =>
    guarded(async () => {
      setEvents([]);
      setResult(null);
      setWaiting(false);
      const { run_id } = await api<{ run_id: string }>(
        "/runs",
        postJson({ input, privacy_mode: privacy }),
      );
      setRunId(run_id);
      listen(run_id);
    });

  const decide = (approve: boolean) =>
    guarded(async () => {
      setWaiting(false);
      await api<{ run_id: string }>(`/runs/${runId}/resume`, postJson({ approve }));
    });

  return (
    <div className="flex flex-col gap-4 md:flex-row">
      <div className="flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="rounded bg-black px-3 py-1 text-white disabled:opacity-40"
            onClick={run}
            disabled={!input.trim()}
          >
            Run agent
          </button>
          <label className="flex items-center gap-1 text-sm">
            <input
              type="checkbox"
              checked={privacy}
              onChange={(e) => setPrivacy(e.target.checked)}
            />
            Privacy Mode (local GPU only)
          </label>
        </div>
        {error && (
          <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-red-800">
            {error}
          </p>
        )}
        {waiting && (
          <div
            role="group"
            aria-labelledby="approval-q"
            className="rounded border border-amber-400 bg-amber-50 p-3"
          >
            <p id="approval-q" className="mb-2 font-medium">
              The agent wants to act. Approve?
            </p>
            <button
              type="button"
              className="mr-2 rounded bg-green-700 px-3 py-1 text-white"
              onClick={() => decide(true)}
            >
              Approve
            </button>
            <button
              type="button"
              className="rounded bg-red-700 px-3 py-1 text-white"
              onClick={() => decide(false)}
            >
              Reject
            </button>
          </div>
        )}
        <div role="status" aria-live="polite">
          {result && <p className="rounded bg-gray-100 p-3">Result: {result}</p>}
        </div>
      </div>
      <TracePanel events={events} />
    </div>
  );
}
