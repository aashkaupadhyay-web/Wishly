/**
 * Minimal Google Gemini (free tier) JSON call shared by the AI features. Never throws.
 * The API key travels in a header, never in the URL or in any message we return.
 * Callers must treat the returned JSON as untrusted and validate it.
 */
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export interface GeminiDeps {
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };
export type GeminiOutcome = { ok: true; json: unknown } | { ok: false; reason: string };

function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  return JSON.parse(t);
}

export async function callGeminiJson(
  opts: { system: string; parts: GeminiPart[]; maxOutputTokens: number },
  deps: GeminiDeps,
): Promise<GeminiOutcome> {
  if (!/^[a-z0-9._-]+$/i.test(deps.model)) return { ok: false, reason: "invalid model name" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), deps.timeoutMs ?? 8000);
  try {
    const res = await (deps.fetchImpl ?? fetch)(`${ENDPOINT}/${deps.model}:generateContent`, {
      method: "POST",
      signal: ctrl.signal,
      cache: "no-store",
      headers: { "Content-Type": "application/json", "x-goog-api-key": deps.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts: opts.parts }],
        generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: opts.maxOutputTokens },
      }),
    });
    if (!res.ok) return { ok: false, reason: `AI HTTP ${res.status}` };
    const json = await res.json();
    const out = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof out !== "string") return { ok: false, reason: "empty AI answer" };
    return { ok: true, json: extractJson(out) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error && e.name === "AbortError" ? "AI timed out" : "AI request failed" };
  } finally {
    clearTimeout(timer);
  }
}
