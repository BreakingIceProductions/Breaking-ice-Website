import "server-only";
import { q, one, newId } from "./db";

/** Store a receipt image privately: Vercel Blob (private) when configured, otherwise in Postgres. */
export async function saveReceipt(householdId: string, data: Buffer, mime: string) {
  const id = newId();
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import("@vercel/blob");
    const ext = mime === "application/pdf" ? "pdf" : mime.split("/")[1] || "jpg";
    const blob = await put(`receipts/${householdId}/${id}.${ext}`, data, { access: "private", contentType: mime, addRandomSuffix: true });
    await q(`INSERT INTO receipts (id, household_id, blob_url, mime) VALUES ($1,$2,$3,$4)`, [id, householdId, blob.url, mime]);
  } else {
    await q(`INSERT INTO receipts (id, household_id, data, mime) VALUES ($1,$2,$3,$4)`, [id, householdId, data, mime]);
  }
  return id;
}

export async function loadReceipt(householdId: string, id: string): Promise<{ body: BodyInit; mime: string } | null> {
  const r = await one<{ blob_url: string | null; data: Uint8Array | null; mime: string }>(
    `SELECT blob_url, data, mime FROM receipts WHERE id = $1 AND household_id = $2`,
    [id, householdId],
  );
  if (!r) return null;
  if (r.blob_url) {
    const { get } = await import("@vercel/blob");
    const res = await get(r.blob_url, { access: "private" });
    if (!res || res.statusCode !== 200) return null;
    return { body: res.stream, mime: r.mime };
  }
  if (!r.data) return null;
  // Drivers return bytea either as bytes or as Postgres hex text ("\x89504e47…"); accept both.
  const raw = r.data as unknown;
  const bytes = typeof raw === "string" ? Buffer.from(raw.startsWith("\\x") ? raw.slice(2) : raw, raw.startsWith("\\x") ? "hex" : "base64") : new Uint8Array(raw as Uint8Array);
  return { body: new Uint8Array(bytes), mime: r.mime };
}
