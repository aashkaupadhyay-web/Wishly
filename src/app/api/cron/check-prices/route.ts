import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runPriceChecks } from "@/lib/pricewatch-server";

export const maxDuration = 60;

function authorized(req: Request): boolean | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return null; // never run open: an unset secret disables the job
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Called daily by Vercel Cron (which sends `Authorization: Bearer $CRON_SECRET`). */
export async function GET(req: Request) {
  const ok = authorized(req);
  if (ok === null) return NextResponse.json({ error: "Cron is not configured" }, { status: 503 });
  if (!ok) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const summary = await runPriceChecks();
  return NextResponse.json(summary);
}
