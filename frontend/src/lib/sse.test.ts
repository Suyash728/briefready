import { afterEach, describe, expect, it, vi } from "vitest";
import { parseFrame, streamEvents } from "./sse";

afterEach(() => vi.unstubAllGlobals());

function streamOf(...chunks: string[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
}

function collect(path = "/runs/r1/events") {
  const got: string[] = [];
  return new Promise<{ got: string[]; error?: string }>((resolve) => {
    streamEvents(path, {
      onMessage: (d) => got.push(d),
      onEnd: () => resolve({ got }),
      onError: (e) => resolve({ got, error: e.message }),
    });
  });
}

describe("parseFrame", () => {
  it("reads data, named events and multi-line data; skips comments", () => {
    expect(parseFrame('data: {"a":1}')).toEqual({ event: "message", data: '{"a":1}' });
    expect(parseFrame("event: end\ndata: {}")).toEqual({ event: "end", data: "{}" });
    expect(parseFrame("data: one\ndata: two")).toEqual({ event: "message", data: "one\ntwo" });
    expect(parseFrame(": keepalive")).toEqual({ event: "message", data: null });
  });
});

describe("streamEvents", () => {
  it("delivers messages split across chunks and stops at the end event", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      body: streamOf(
        'data: {"n',
        '":1}\n\n: keepalive\n\n',
        'data: {"n":2}\n\nevent: end\ndata: {}\n\n',
        'data: {"n":3}\n\n', // after the end event: never delivered
      ),
    });
    vi.stubGlobal("fetch", fetchMock);
    const { got, error } = await collect();
    expect(error).toBeUndefined();
    expect(got).toEqual(['{"n":1}', '{"n":2}']);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/runs\/r1\/events$/);
    expect((init.headers as Headers).get("accept")).toBe("text/event-stream");
  });

  it("reports the API's envelope error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        body: null,
        json: async () => ({ success: false, data: null, error: "sign-in required" }),
      }),
    );
    expect((await collect()).error).toBe("sign-in required");
  });
});
