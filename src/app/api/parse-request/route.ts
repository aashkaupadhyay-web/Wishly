import { NextResponse } from "next/server";
import { z } from "zod";
import { parseWithAi } from "@/lib/ai/parse";
import { aiParseConfig } from "@/lib/ai/runtime";
import { jsonError, readJson, requireUser, sameOrigin } from "@/lib/api";
import { parseRequest } from "@/lib/nlsearch";

const schema = z.object({ text: z.string().trim().min(1).max(300) });

// Best-effort per-instance throttle so one user can't burn the free AI quota.
const hits = new Map<string, number[]>();
const LIMIT = 12;
const WINDOW_MS = 60_000;
function throttled(userId: string): boolean {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(userId, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT;
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Describe what you want in up to 300 characters", 422);
  const { text } = parsed.data;

  const rules = parseRequest(text);
  const cfg = aiParseConfig();
  if (!cfg.available) return NextResponse.json({ ...rules, source: "rules", fallback: null });

  if (throttled(auth.user.id))
    return NextResponse.json({ ...rules, source: "rules", fallback: "Too many requests; used the built-in rules." });

  // Only the typed text is sent. No account data, wishlist items or screenshots.
  const ai = await parseWithAi(text, { apiKey: cfg.apiKey, model: cfg.model });
  if (!ai.ok) {
    console.error("[ai-parse]", ai.reason);
    return NextResponse.json({ ...rules, source: "rules", fallback: `AI unavailable (${ai.reason}); used the built-in rules.` });
  }
  return NextResponse.json({ ...ai.result, source: "ai", fallback: null });
}
