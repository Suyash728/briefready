export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787";

export type Envelope<T> = { success: boolean; data: T | null; error: string | null };

/** Headers every API call carries (with sign-in: the user's bearer token). */
export async function authHeaders(): Promise<Headers> {
  const headers = new Headers();
  return headers;
}

/** Fetch an envelope endpoint; resolves to `data`, throws with the server's error message otherwise. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = await authHeaders();
  new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
  const res = await fetch(`${API}${path}`, { ...init, headers });
  const body = (await res.json()) as Envelope<T>;
  if (!body.success || body.data === null) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body.data;
}

export const postJson = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
