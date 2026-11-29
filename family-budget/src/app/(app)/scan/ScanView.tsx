"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X, Images, Zap, ZapOff, RotateCcw, FileText, Check, Camera, Link2 } from "lucide-react";
import { useAppData } from "@/components/AppData";
import { CategoryPicker, TagInput } from "@/components/Editor";
import { useToast } from "@/components/Toast";
import { attachReceipt, findBankMatch, saveTransaction } from "@/lib/actions";
import { isoDate, money, relativeDay } from "@/lib/format";
import styles from "./scan.module.css";

interface ScanResponse {
  receiptId: string;
  categoryId: string;
  learned: boolean;
  result: {
    document_type: string;
    merchant: string;
    date: string;
    total: number;
    tax: number | null;
    tip: number | null;
    tags: string[];
    line_items: { description: string; amount: number }[];
    due_date: string | null;
    service_period: string | null;
    is_income: boolean;
    note: string;
    confidence: "high" | "medium" | "low";
  };
}

type Phase = "starting" | "camera" | "nocamera" | "reading" | "review" | "error";

const DOC_LABEL: Record<string, string> = { receipt: "Receipt", bill: "Bill", invoice: "Invoice", pay_stub: "Pay Stub", statement: "Statement", other: "Document" };

export function ScanView() {
  const router = useRouter();
  const toast = useToast();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("starting");
  const [preview, setPreview] = useState<string | null>(null);
  const [isPdf, setIsPdf] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [scan, setScan] = useState<ScanResponse | null>(null);
  const [saved, setSaved] = useState(0);
  const [flash, setFlash] = useState(false);

  const stopCamera = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const startCamera = useCallback(async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) return setPhase("nocamera");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => {});
      }
      const track = s.getVideoTracks()[0];
      const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
      setTorch(caps.torch ? false : null);
      setPhase("camera");
    } catch {
      setPhase("nocamera");
    }
  }, []);

  useEffect(() => {
    startCamera();
    return stopCamera;
  }, [startCamera, stopCamera]);

  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).catch(() => {});
    setTorch(!torch);
  }

  async function capture() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
    navigator.vibrate?.(10);
    const blob = await downscale(v, v.videoWidth, v.videoHeight);
    stopCamera();
    send(blob);
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    stopCamera();
    if (f.type === "application/pdf") return send(f);
    try {
      const bmp = await createImageBitmap(f);
      send(await downscale(bmp, bmp.width, bmp.height));
    } catch {
      send(f);
    }
  }

  async function send(file: Blob) {
    const pdf = file.type === "application/pdf";
    setIsPdf(pdf);
    setPreview(pdf ? null : URL.createObjectURL(file));
    setPhase("reading");
    const fd = new FormData();
    fd.append("file", file, pdf ? "document.pdf" : "receipt.jpg");
    fd.append("today", isoDate());
    try {
      const res = await fetch("/api/scan", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Couldn't read that.");
      setScan(json);
      setPhase("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that.");
      setPhase("error");
    }
  }

  function again() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setScan(null);
    setPhase("starting");
    startCamera();
  }

  function close() {
    stopCamera();
    if (window.history.length > 1) router.back();
    else router.push("/");
  }

  return (
    <div className={styles.screen}>
      <video ref={video} className={styles.video} playsInline muted autoPlay aria-hidden
        style={{ opacity: phase === "camera" ? 1 : 0 }} />
      {preview && phase !== "camera" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="" className={styles.video} style={{ objectFit: "contain", background: "#000" }} />
      )}
      {flash && <div className={styles.flash} aria-hidden />}

      <div className={styles.top}>
        <button className={styles.roundBtn} onClick={close} aria-label="Close"><X size={20} /></button>
        <div className={styles.topTitle}>{saved > 0 ? `${saved} saved` : phase === "reading" ? "Reading…" : "Scan"}</div>
        {torch !== null && phase === "camera" ? (
          <button className={styles.roundBtn} onClick={toggleTorch} aria-label={torch ? "Turn flashlight off" : "Turn flashlight on"} aria-pressed={torch}>
            {torch ? <Zap size={20} fill="currentColor" /> : <ZapOff size={20} />}
          </button>
        ) : <span style={{ width: 40 }} />}
      </div>

      {phase === "camera" && (
        <>
          <div className={styles.frame} aria-hidden><i /><i /><i /><i /></div>
          <p className={styles.hint}>Fit the receipt or bill inside the frame</p>
        </>
      )}

      {(phase === "starting") && <p className={styles.center}>Opening camera…</p>}

      {phase === "nocamera" && (
        <div className={styles.center}>
          <div className="glyph xl" style={{ background: "var(--blue)", margin: "0 auto 16px" }}><Camera size={30} aria-hidden /></div>
          <h2 className="t-title2" style={{ margin: "0 0 8px" }}>Take a Picture</h2>
          <p className="t-subhead" style={{ opacity: 0.7, margin: "0 0 24px" }}>Allow camera access, or choose a photo or PDF of a receipt or bill.</p>
          <div className="stack gap-8" style={{ width: 280, margin: "0 auto" }}>
            <label className="btn">
              <Camera size={20} aria-hidden /> Open Camera
              <input type="file" accept="image/*" capture="environment" onChange={onFile} className="sr-only" />
            </label>
            <button className="btn secondary" style={{ background: "rgba(255,255,255,.14)", color: "#fff" }} onClick={() => fileInput.current?.click()}>
              <Images size={20} aria-hidden /> Choose Photo or PDF
            </button>
          </div>
        </div>
      )}

      {phase === "reading" && (
        <div className={styles.readingWrap} aria-live="polite">
          {isPdf && <div className={styles.center}><FileText size={64} aria-hidden style={{ margin: "0 auto" }} /></div>}
          <div className={styles.scanLine} aria-hidden />
          <div className={styles.readingPill}><span className={styles.spinner} aria-hidden /> Reading your {isPdf ? "document" : "receipt"}…</div>
        </div>
      )}

      {phase === "error" && (
        <div className={styles.center} role="alert">
          <h2 className="t-title3" style={{ margin: "0 0 8px" }}>Couldn&rsquo;t read that one</h2>
          <p className="t-subhead" style={{ opacity: 0.75, margin: "0 0 20px" }}>{error}</p>
          <button className="btn" style={{ width: 240 }} onClick={again}><RotateCcw size={18} aria-hidden /> Try Again</button>
        </div>
      )}

      {phase === "camera" && (
        <div className={styles.controls}>
          <button className={styles.roundBtn} style={{ width: 52, height: 52 }} onClick={() => fileInput.current?.click()} aria-label="Choose a photo or PDF">
            <Images size={24} />
          </button>
          <button className={styles.shutter} onClick={capture} aria-label="Take picture"><span /></button>
          <span style={{ width: 52 }} />
        </div>
      )}
      <input ref={fileInput} type="file" accept="image/*,application/pdf" onChange={onFile} className="sr-only" tabIndex={-1} aria-hidden />

      {phase === "review" && scan && (
        <Review scan={scan} onRetake={again} onSaved={(amount) => {
          setSaved((n) => n + 1);
          toast(`Saved ${money(amount)}`);
          again();
        }} onDone={close} />
      )}
    </div>
  );
}

function Review({ scan, onRetake, onSaved, onDone }: { scan: ScanResponse; onRetake: () => void; onSaved: (cents: number) => void; onDone: () => void }) {
  const { categories, tags: knownTags } = useAppData();
  const r = scan.result;
  const [kind] = useState<"expense" | "income">(r.is_income ? "income" : "expense");
  const [merchant, setMerchant] = useState(r.merchant);
  const [amount, setAmount] = useState(r.total ? r.total.toFixed(2) : "");
  const [date, setDate] = useState(/^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : isoDate());
  const [categoryId, setCategoryId] = useState<string | null>(scan.categoryId);
  const [tags, setTags] = useState<string[]>(r.tags.map((t) => t.toLowerCase().replace(/\s+/g, "-")));
  const [notes, setNotes] = useState([r.note, r.service_period ? `Service period: ${r.service_period}` : ""].filter(Boolean).join("\n"));
  const [showItems, setShowItems] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const [bank, setBank] = useState<{ id: string; merchant: string; date: string; amount_cents: number } | null>(null);
  const [attach, setAttach] = useState(true);
  const cents = Math.round(parseFloat(amount || "0") * 100);

  // Was this purchase already brought in from a bank statement? Then attach the receipt to it.
  useEffect(() => {
    if (!(cents > 0)) return;
    let cancelled = false;
    findBankMatch({ date, merchant, amount_cents: cents, kind }).then((m) => { if (!cancelled) setBank(m); }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, cents]);
  const cats = categories.filter((c) => c.kind === kind);
  const cat = categories.find((c) => c.id === categoryId);

  function save(andDone: boolean) {
    if (!(cents > 0)) return setErr("Enter the total.");
    if (!merchant.trim()) return setErr("Enter where this was from.");
    start(async () => {
      try {
        const input = {
          date, merchant: merchant.trim(), amount_cents: cents, kind, category_id: categoryId, notes, tags,
          source: "scan" as const, doc_type: r.document_type, receipt_id: scan.receiptId, line_items: r.line_items, due_date: r.due_date,
        };
        if (bank && attach) await attachReceipt(bank.id, input);
        else await saveTransaction(input);
        if (andDone) onDone(); else onSaved(cents);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Couldn't save.");
      }
    });
  }

  return (
    <div className={styles.review} role="dialog" aria-modal="true" aria-label="Review scan">
      <div className="sheet-grabber" aria-hidden />
      <div className="sheet-head">
        <button className="nav-btn" onClick={onRetake}>Retake</button>
        <h2>{DOC_LABEL[r.document_type] ?? "Receipt"}</h2>
        <button className="nav-btn strong" onClick={() => save(true)} disabled={pending}>Save</button>
      </div>
      <div className="sheet-body stack gap-24">
        {r.confidence === "low" && (
          <p className="t-footnote" role="status" style={{ margin: 0, padding: "10px 12px", borderRadius: 10, background: "color-mix(in srgb, var(--orange) 16%, transparent)", color: "var(--label)" }}>
            This one was hard to read. Double-check the details below.
          </p>
        )}
        <div className="center">
          <input aria-label="Merchant" className="t-title3" value={merchant} onChange={(e) => setMerchant(e.target.value)}
            style={{ border: 0, outline: 0, background: "none", textAlign: "center", width: "100%", fontWeight: 600 }} />
          <label className="hstack" style={{ justifyContent: "center", marginTop: 2 }}>
            <span className="sr-only">Total</span>
            <span className="rounded-num" style={{ fontSize: 34, fontWeight: 600, color: "var(--label-2)" }}>$</span>
            <input className="rounded-num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              style={{ fontSize: 48, fontWeight: 700, border: 0, outline: 0, background: "none", width: `${Math.max(amount.length, 1) * 0.6}em`, color: kind === "income" ? "var(--green-text)" : "var(--label)" }} />
          </label>
          <div className="hstack gap-8" style={{ justifyContent: "center", flexWrap: "wrap", marginTop: 6 }}>
            {cat && <span className="chip" style={{ background: `color-mix(in srgb, var(--${cat.color}) 18%, transparent)`, height: 28, fontSize: 14 }}>{cat.name}{scan.learned ? " · remembered" : ""}</span>}
            {r.due_date && <span className="chip" style={{ height: 28, fontSize: 14, color: "var(--orange-text)" }}>Due {r.due_date}</span>}
          </div>
        </div>

        {bank && (
          <section className="card card-pad stack gap-12" aria-live="polite" style={{ boxShadow: `inset 0 0 0 1.5px var(--${attach ? "green" : "separator-opaque"})` }}>
            <div className="hstack gap-12">
              <span className="glyph" style={{ background: "var(--green)" }}><Link2 size={18} aria-hidden /></span>
              <div className="grow">
                <div className="t-headline">Already in your bank import</div>
                <div className="t-subhead c-2">{bank.merchant} · {money(bank.amount_cents)} · {relativeDay(bank.date)}</div>
              </div>
            </div>
            <div className="segmented" role="group" aria-label="What to do with this receipt">
              <span className="thumb" aria-hidden style={{ width: "calc((100% - 4px) / 2)", left: 2, transform: `translateX(${attach ? 0 : 100}%)` }} />
              <button type="button" aria-pressed={attach} onClick={() => setAttach(true)}>Attach Receipt to It</button>
              <button type="button" aria-pressed={!attach} onClick={() => setAttach(false)}>Save as New</button>
            </div>
            {attach && bank.amount_cents !== cents && (
              <p className="t-footnote c-2" style={{ margin: 0 }}>The bank amount ({money(bank.amount_cents)}) is kept, since it&rsquo;s what was actually charged.</p>
            )}
          </section>
        )}

        <section>
          <div className="section-header"><span className="caps">Category</span></div>
          <CategoryPicker categories={cats} value={categoryId} onChange={setCategoryId} />
        </section>

        <div className="list">
          <div className="field"><label htmlFor="sc-date">Date</label><input id="sc-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          {(r.tax ?? 0) > 0 && <div className="field"><label>Tax</label><span className="row-value" style={{ marginLeft: "auto" }}>{money(Math.round(r.tax! * 100))}</span></div>}
          {(r.tip ?? 0) > 0 && <div className="field"><label>Tip</label><span className="row-value" style={{ marginLeft: "auto" }}>{money(Math.round(r.tip! * 100))}</span></div>}
          {r.line_items.length > 0 && (
            <button className="field" onClick={() => setShowItems(!showItems)} style={{ width: "100%", textAlign: "left" }} aria-expanded={showItems}>
              <span className="grow">Items</span>
              <span className="row-value">{r.line_items.length} {showItems ? "▴" : "▾"}</span>
            </button>
          )}
          {showItems && r.line_items.map((li, i) => (
            <div className="field" key={i}>
              <span className="grow t-subhead" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{li.description}</span>
              <span className="row-value t-subhead">{money(Math.round(li.amount * 100))}</span>
            </div>
          ))}
        </div>

        <section>
          <div className="section-header"><span className="caps">Tags</span></div>
          <TagInput value={tags} onChange={setTags} suggestions={knownTags} />
        </section>

        <div className="list">
          <div className="field" style={{ alignItems: "flex-start" }}>
            <textarea aria-label="Notes" placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
        </div>

        {err && <p className="c-red t-subhead center" role="alert" style={{ margin: 0 }}>{err}</p>}

        <div className="stack gap-8">
          <button className="btn" onClick={() => save(true)} disabled={pending}><Check size={20} aria-hidden /> Save</button>
          <button className="btn secondary" onClick={() => save(false)} disabled={pending}>Save &amp; Scan Another</button>
        </div>
      </div>
    </div>
  );
}

/** Downscale to at most 1600px on the long edge and encode as JPEG — fast to upload, plenty for reading. */
async function downscale(src: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const scale = Math.min(1, 1600 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.85));
}
