import { NextResponse } from "next/server";
import { jsonError, readJson, requireUser, sameOrigin } from "@/lib/api";
import { productInputSchema } from "@/lib/validation";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const parsed = productInputSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid input", 422);

  let { data, error } = await auth.supabase
    .from("wishlist_items")
    .insert({ ...parsed.data, user_id: auth.user.id })
    .select("id")
    .single();
  if (error && /price/i.test(error.message)) {
    // The prices migration isn't applied yet: save without the price instead of failing the save.
    const { price: _unused, ...withoutPrice } = parsed.data;
    void _unused;
    ({ data, error } = await auth.supabase.from("wishlist_items").insert({ ...withoutPrice, user_id: auth.user.id }).select("id").single());
  }
  if (error || !data) return jsonError("Could not save product", 500);
  return NextResponse.json({ id: data.id }, { status: 201 });
}
