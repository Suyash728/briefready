"use client";

import { useState } from "react";
import AgentRun from "@/components/AgentRun";
import { api } from "@/lib/api";

type Sample = { id: string; title: string; input: string };

export default function Home() {
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function loadSample() {
    setError(null);
    try {
      const samples = await api<Sample[]>("/samples");
      if (samples[0]) setInput(samples[0].input);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <main aria-labelledby="page-title" className="mx-auto max-w-5xl space-y-3 p-4">
      <h1 id="page-title" className="text-2xl font-bold">
        BriefReady
      </h1>
      <label htmlFor="case-input" className="block text-sm font-medium">
        Case description
      </label>
      <textarea
        id="case-input"
        className="h-32 w-full rounded border p-2"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Describe the case..."
        maxLength={4000}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="rounded border px-3 py-1" onClick={loadSample}>
          Load sample case
        </button>
      </div>
      {error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-red-800">
          {error}
        </p>
      )}
      <AgentRun input={input} />
    </main>
  );
}
