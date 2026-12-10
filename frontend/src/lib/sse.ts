import { API, authHeaders } from "@/lib/api";

export type SseFrame = { event: string; data: string | null };

export type SseHandlers = {
  onMessage: (data: string) => void;
  onEnd: () => void;
  onError: (error: Error) => void;
};

/** Parse one server-sent-events frame (the text between blank lines). Comment lines are skipped. */
export function parseFrame(frame: string): SseFrame {
  let event = "message";
  const data: string[] = [];
  for (const line of frame.split(/\r?\n/)) {
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  return { event, data: data.length ? data.join("\n") : null };
}

/**
 * Read an SSE stream with fetch, so the request can carry the same headers as other API calls
 * (EventSource cannot send an Authorization header). Returns a function that stops the stream.
 */
export function streamEvents(path: string, handlers: SseHandlers): () => void {
  const ctrl = new AbortController();
  void (async () => {
    try {
      const headers = await authHeaders();
      headers.set("accept", "text/event-stream");
      const res = await fetch(`${API}${path}`, { headers, signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let cut = buffer.search(/\r?\n\r?\n/);
        while (cut !== -1) {
          const frame = parseFrame(buffer.slice(0, cut));
          buffer = buffer.slice(cut).replace(/^\r?\n\r?\n/, "");
          if (frame.event === "end") {
            ctrl.abort();
            handlers.onEnd();
            return;
          }
          if (frame.data !== null) handlers.onMessage(frame.data);
          cut = buffer.search(/\r?\n\r?\n/);
        }
      }
      handlers.onEnd();
    } catch (e) {
      if (!ctrl.signal.aborted) handlers.onError(e instanceof Error ? e : new Error(String(e)));
    }
  })();
  return () => ctrl.abort();
}
