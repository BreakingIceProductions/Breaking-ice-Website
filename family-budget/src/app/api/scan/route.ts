import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getCategories } from "@/lib/household";
import { readDocument } from "@/lib/scan";
import { saveReceipt } from "@/lib/receipts";
import { learnedCategory } from "@/lib/data";

export const maxDuration = 60;

const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  try {
    const form = await req.formData();
    const file = form.get("file");
    const today = String(form.get("today") || new Date().toISOString().slice(0, 10));
    if (!(file instanceof File)) return NextResponse.json({ error: "No photo received." }, { status: 400 });
    if (!ALLOWED.includes(file.type)) return NextResponse.json({ error: "Use a photo or a PDF." }, { status: 400 });
    if (file.size > 4.2 * 1024 * 1024) return NextResponse.json({ error: "That file is too big. Try a photo instead." }, { status: 400 });

    const data = Buffer.from(await file.arrayBuffer());
    const categories = await getCategories(s.householdId);
    const [result, receiptId] = await Promise.all([
      readDocument({ data, mime: file.type, categories, today }),
      saveReceipt(s.householdId, data, file.type),
    ]);
    // The family's own past choice for this merchant beats the model's guess.
    const learned = result.merchant ? await learnedCategory(s.householdId, result.merchant) : null;
    return NextResponse.json({ result, receiptId, categoryId: learned ?? result.category, learned: Boolean(learned) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't read that. Try again." }, { status: 500 });
  }
}
