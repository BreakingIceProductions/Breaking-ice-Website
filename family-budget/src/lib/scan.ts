import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Category } from "./categories";
import { DEFAULT_CATEGORIES } from "./categories";

const client = new Anthropic();

const SYSTEM = `You read photos and PDFs of household paperwork for a family budgeting app: store receipts, restaurant checks, utility and phone bills, invoices, pay stubs, and statements.

Extract exactly what is printed. Rules:
- merchant: the business name as a person would say it ("Trader Joe's", "PG&E", "Costco"), not a legal entity or address.
- total: the final amount paid or due, including tax and tip. For a bill, use the amount due this period (not a past-due or account balance unless that is the only amount).
- date: the purchase date for receipts; the statement/bill date for bills. Format YYYY-MM-DD. If the year is missing, use the most recent year that makes it not in the future relative to today.
- due_date: only for bills/invoices that print a due date.
- category: choose the single best category id from the list. Utility, phone, and internet bills map to those categories; groceries vs household supplies depends on what dominates the receipt.
- tags: 2–5 short lowercase search tags that a family member might type later (e.g. "costco", "birthday", "school", "electric", "auto-pay", the city). No duplicates of the category name.
- line_items: up to 25 of the main printed items with their amounts (skip subtotal/tax/total lines). Empty for bills without itemization.
- is_income: true only for pay stubs, refunds, or deposits.
- note: one short plain sentence a person would find useful later (e.g. "Weekly groceries plus birthday cake", "Electric bill for Oct 3 – Nov 2, auto-pay").
- confidence: low if the image is blurry, cut off, or not a financial document.
If the image is not a receipt or bill at all, set confidence to low, total to 0, and describe what you see in note.`;

export function scanSchema(categories: Category[]) {
  const ids = categories.map((c) => c.id) as [string, ...string[]];
  return z.object({
    document_type: z.enum(["receipt", "bill", "invoice", "pay_stub", "statement", "other"]),
    merchant: z.string(),
    date: z.string().describe("YYYY-MM-DD"),
    total: z.number().describe("Final total in dollars"),
    tax: z.number().nullable(),
    tip: z.number().nullable(),
    category: z.enum(ids),
    tags: z.array(z.string()),
    line_items: z.array(z.object({ description: z.string(), amount: z.number() })),
    due_date: z.string().nullable().describe("YYYY-MM-DD or null"),
    service_period: z.string().nullable().describe("e.g. 'Oct 3 – Nov 2' for bills, else null"),
    payment_method: z.string().nullable(),
    is_income: z.boolean(),
    note: z.string(),
    confidence: z.enum(["high", "medium", "low"]),
  });
}

export type ScanResult = z.infer<ReturnType<typeof scanSchema>>;

function categoryGuide(categories: Category[]) {
  const hints = new Map(DEFAULT_CATEGORIES.map((c) => [c.name, c.hint]));
  return categories
    .map((c) => `- ${c.id}: ${c.name} (${c.kind})${hints.get(c.name) ? ` — ${hints.get(c.name)}` : ""}`)
    .join("\n");
}

export async function readDocument(opts: {
  data: Buffer;
  mime: string;
  categories: Category[];
  today: string;
}): Promise<ScanResult> {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    throw new Error("Receipt reading isn't set up yet. Add ANTHROPIC_API_KEY in the Vercel project settings.");
  }
  const b64 = opts.data.toString("base64");
  const media: Anthropic.Beta.BetaContentBlockParam =
    opts.mime === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } }
      : {
          type: "image",
          source: { type: "base64", media_type: opts.mime as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: b64 },
        };

  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // Reading a receipt is extraction, not deep reasoning: low effort keeps it fast and cheap.
    output_config: { effort: "low", format: betaZodOutputFormat(scanSchema(opts.categories)) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          media,
          {
            type: "text",
            text: `Today is ${opts.today}.\n\nCategory ids:\n${categoryGuide(opts.categories)}\n\nRead this document.`,
          },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") throw new Error("Couldn't read this one. Try another photo or add it by hand.");
  if (response.stop_reason === "max_tokens") throw new Error("That document was too long to read. Try a single page.");
  const parsed = response.parsed_output;
  if (!parsed) throw new Error("Couldn't read this one. Try a clearer photo.");
  return parsed;
}

/** Suggest categories for many bank-statement descriptions at once (CSV import). */
export async function categorizeMerchants(merchants: string[], categories: Category[]): Promise<Record<string, string>> {
  if (!merchants.length || (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)) return {};
  const ids = categories.map((c) => c.id) as [string, ...string[]];
  const schema = z.object({
    results: z.array(z.object({ description: z.string(), category: z.enum(ids) })),
  });
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(schema) },
    system:
      "You categorize bank and credit card transaction descriptions for a family budget. Return one entry per description, echoing the description exactly, with the best category id. Transfers between the family's own accounts and credit card payments go to Debt Payments or Savings as appropriate.",
    messages: [
      {
        role: "user",
        content: `Category ids:\n${categoryGuide(categories)}\n\nDescriptions:\n${merchants.map((m) => `- ${m}`).join("\n")}`,
      },
    ],
  });
  const out: Record<string, string> = {};
  for (const r of response.parsed_output?.results ?? []) out[r.description] = r.category;
  return out;
}
