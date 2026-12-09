import { NextResponse } from "next/server";
import { jsonError, requireUser, sameOrigin } from "@/lib/api";

/** Mark all of the caller's alerts as read. */
export async function PATCH(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { error } = await auth.supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", auth.user.id)
    .is("read_at", null);
  if (error) return jsonError("Could not update", 500);
  return NextResponse.json({ ok: true });
}
