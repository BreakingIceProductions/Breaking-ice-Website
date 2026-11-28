"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { ScanFace, ChartPie, ScanLine, PiggyBank } from "lucide-react";

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Something went wrong.");
  return json;
}

function friendly(e: unknown) {
  const err = e as Error;
  if (err?.name === "NotAllowedError") return "Face ID was cancelled. Tap the button to try again.";
  if (err?.name === "InvalidStateError") return "This device is already set up. Try signing in.";
  return err?.message || "Something went wrong.";
}

export async function registerPasskey(body: Record<string, unknown>) {
  const options = await post("/api/auth/register", { action: "options", ...body });
  const response = await startRegistration({ optionsJSON: options });
  await post("/api/auth/register", { action: "verify", response });
}

export function WelcomeView({ mode, invite }: { mode: "setup" | "signin" | "invite"; invite?: { code: string; name: string | null; household: string; existing: boolean } }) {
  const router = useRouter();
  const [household, setHousehold] = useState("");
  const [name, setName] = useState(invite?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn() {
    setBusy(true); setError("");
    try {
      const options = await post("/api/auth/login", { action: "options" });
      const response = await startAuthentication({ optionsJSON: options });
      await post("/api/auth/login", { action: "verify", response });
      router.replace("/");
      router.refresh();
    } catch (e) { setError(friendly(e)); setBusy(false); }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      if (mode === "invite") await registerPasskey({ mode: "invite", code: invite!.code, name });
      else await registerPasskey({ mode: "setup", household, name });
      router.replace("/");
      router.refresh();
    } catch (e) { setError(friendly(e)); setBusy(false); }
  }

  return (
    <main style={{ minHeight: "100dvh", display: "grid", gridTemplateColumns: "minmax(0, 400px)", justifyContent: "center", alignContent: "center", padding: "calc(var(--safe-top) + 32px) 24px calc(var(--safe-bottom) + 32px)" }}>
      <div style={{ width: "100%", maxWidth: 400 }} className="stack gap-24">
        <div className="center stack gap-12" style={{ alignItems: "center" }}>
          <div className="glyph xl" style={{ width: 84, height: 84, borderRadius: 20, background: "linear-gradient(160deg, #34c759, #30b0c7)" }}>
            <PiggyBank size={44} aria-hidden />
          </div>
          <h1 className="t-large" style={{ margin: 0 }}>
            {mode === "signin" ? "Welcome Back" : mode === "invite" ? `Join ${invite!.household}` : "Family Budget"}
          </h1>
          <p className="t-body c-2" style={{ margin: 0 }}>
            {mode === "signin" ? "Sign in with Face ID or Touch ID." : mode === "invite" ? (invite!.existing ? "Set up Face ID on this device." : "You've been invited to the family budget.") : "Your family's money, all in one place."}
          </p>
        </div>

        {mode === "setup" && (
          <ul className="list" aria-label="Features">
            {[
              { icon: ScanLine, color: "blue", t: "Snap receipts & bills", s: "Read, sorted and tagged automatically" },
              { icon: ChartPie, color: "orange", t: "See where it goes", s: "Rings, charts and monthly trends" },
              { icon: PiggyBank, color: "pink", t: "Kids' savings jars", s: "Allowance, chores and goals" },
            ].map(({ icon: I, color, t, s }) => (
              <li key={t}><div className="row with-icon" style={{ minHeight: 60 }}>
                <span className="glyph" style={{ background: `var(--${color})` }}><I size={18} aria-hidden /></span>
                <div className="row-main"><div className="row-title t-headline">{t}</div><div className="row-sub">{s}</div></div>
              </div></li>
            ))}
          </ul>
        )}

        {mode === "signin" ? (
          <button className="btn" onClick={signIn} disabled={busy}><ScanFace size={22} aria-hidden /> {busy ? "Waiting…" : "Sign In"}</button>
        ) : (
          <form onSubmit={create} className="stack gap-16">
            <div className="list">
              {mode === "setup" && (
                <div className="field"><label htmlFor="w-h">Family</label><input id="w-h" required placeholder="The Nortons" value={household} onChange={(e) => setHousehold(e.target.value)} autoComplete="family-name" /></div>
              )}
              {!invite?.existing && (
                <div className="field"><label htmlFor="w-n">Your Name</label><input id="w-n" required placeholder="First name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></div>
              )}
            </div>
            <button className="btn" disabled={busy}><ScanFace size={22} aria-hidden /> {busy ? "Waiting…" : "Continue with Face ID"}</button>
            <p className="t-footnote c-2 center" style={{ margin: 0 }}>No passwords. Your phone&rsquo;s Face ID or Touch ID keeps it private.</p>
          </form>
        )}
        {error && <p className="c-red t-subhead center" role="alert" style={{ margin: 0 }}>{error}</p>}
      </div>
    </main>
  );
}
