import { NextResponse } from "next/server";
import { z } from "zod";
import { aiVisionConfig } from "@/lib/ai/runtime";
import { MAX_IMAGE_BASE64, readImageWithAi } from "@/lib/ai/vision";
import { jsonError, readJson, requireUser, sameOrigin } from "@/lib/api";

// Vision calls are slower than text; give the request room on Vercel.
export const maxDuration = 30;

const schema = z.object({
  mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
  data: z.string().max(MAX_IMAGE_BASE64),
});

// Best-effort per-instance throttle so one user can't burn the free AI quota.
const hits = new Map<string, number[]>();
const LIMIT = 6;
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

  const cfg = aiVisionConfig();
  if (!cfg.available) return jsonError("AI photo reading isn't turned on.", 404);

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("That image is too large or isn't valid.", 422);
  if (throttled(auth.user.id)) return jsonError("Too many requests. Wait a minute and try again.", 429);

  // Only the image the user chose to send. No account data, wishlist items or other context.
  const out = await readImageWithAi(parsed.data.data, parsed.data.mime, { apiKey: cfg.apiKey, model: cfg.model });
  if (!out.ok) {
    console.error("[ai-vision]", out.reason); // never the image or the key
    return jsonError(`AI couldn't read this photo (${out.reason}). You can fill the details in yourself.`, 502);
  }
  return NextResponse.json({ attributes: out.attributes });
}
