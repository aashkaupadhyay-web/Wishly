import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, readJson, requireUser, sameOrigin } from "@/lib/api";
import { watchPatchSchema } from "@/lib/validation";

const idSchema = z.string().uuid();
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const id = idSchema.safeParse((await ctx.params).id);
  if (!id.success) return jsonError("Not found", 404);
  const parsed = watchPatchSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid input", 422);

  const values: Record<string, unknown> = {};
  if (parsed.data.targetPrice !== undefined) values.target_price = parsed.data.targetPrice;
  if (parsed.data.active !== undefined) values.active = parsed.data.active;
  const { data, error } = await auth.supabase.from("price_watches").update(values).eq("id", id.data).eq("user_id", auth.user.id).select("id");
  if (error) return jsonError("Could not update", 500);
  if (!data || data.length === 0) return jsonError("Not found", 404);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const id = idSchema.safeParse((await ctx.params).id);
  if (!id.success) return jsonError("Not found", 404);
  const { error } = await auth.supabase.from("price_watches").delete().eq("id", id.data).eq("user_id", auth.user.id);
  if (error) return jsonError("Could not remove", 500);
  return NextResponse.json({ ok: true });
}
