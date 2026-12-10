import type { ReviewResult, SampleRequest, TraceEvent } from "./types";

export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787";

export type Envelope<T> = { success: boolean; data: T | null; error: string | null };

export async function authHeaders(): Promise<Headers> {
  return new Headers();
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = await authHeaders();
  new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
  const res = await fetch(`${API}${path}`, { ...init, headers });
  const body = (await res.json()) as Envelope<T>;
  if (!body.success || body.data === null) {
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return body.data;
}

export const postJson = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export async function warmBackendHealth(): Promise<void> {
  try {
    await fetch(`${API}/health`, { method: "GET" });
  } catch {
    // Silent warm-up ping; errors are handled on actual user submission.
  }
}

export async function fetchSamples(): Promise<SampleRequest[]> {
  return api<SampleRequest[]>("/api/samples");
}

export async function startReviewRun(rawText: string): Promise<{ run_id: string; status: string }> {
  return api<{ run_id: string; status: string }>("/runs", postJson({ raw_text: rawText }));
}

export function subscribeRunEvents(
  runId: string,
  onTrace: (e: TraceEvent) => void,
  onComplete: (r: ReviewResult) => void,
  onError: (msg: string) => void,
): () => void {
  const es = new EventSource(`${API}/runs/${runId}/events`);
  let settled = false;

  es.addEventListener("trace", (ev: MessageEvent<string>) => {
    try {
      onTrace(JSON.parse(ev.data) as TraceEvent);
    } catch {
      // Ignore malformed trace frame
    }
  });

  es.addEventListener("complete", (ev: MessageEvent<string>) => {
    settled = true;
    es.close();
    try {
      onComplete(JSON.parse(ev.data) as ReviewResult);
    } catch {
      onError("Failed to parse completed review result.");
    }
  });

  es.addEventListener("error", (ev: Event) => {
    if (settled) return;
    settled = true;
    es.close();
    const messageEvent = ev as MessageEvent<string>;
    if (messageEvent.data) {
      try {
        const parsed = JSON.parse(messageEvent.data) as { error?: string };
        onError(parsed.error ?? "Review run failed.");
        return;
      } catch {
        // Fall through to generic message
      }
    }
    onError("Connection to analysis stream was interrupted.");
  });

  return () => {
    settled = true;
    es.close();
  };
}
