"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Share, Smartphone, UserPlus, Upload, Download, LogOut, Tags, Plus } from "lucide-react";
import { Page } from "@/components/Page";
import { Sheet } from "@/components/Sheet";
import { Glyph, ICON_NAMES } from "@/components/Icon";
import { useAppData } from "@/components/AppData";
import { useToast } from "@/components/Toast";
import { archiveCategory, createInvite, removeMember, renameHousehold, renameMember, saveCategory } from "@/lib/actions";
import { registerPasskey } from "@/app/welcome/WelcomeView";
import type { Category } from "@/lib/categories";

const COLORS = ["red", "orange", "yellow", "green", "mint", "teal", "cyan", "blue", "indigo", "purple", "pink", "brown", "gray"];

export function SettingsView({ devices }: { devices: { id: string; device: string | null; created_at: string; last_used_at: string | null }[] }) {
  const { household, me, members, categories } = useAppData();
  const toast = useToast();
  const router = useRouter();
  const [invite, setInvite] = useState<{ code: string; name: string } | null>(null);
  const [inviteName, setInviteName] = useState("");
  const [askInvite, setAskInvite] = useState(false);
  const [editCat, setEditCat] = useState<Partial<Category> | null>(null);
  const [showCats, setShowCats] = useState(false);
  const [pending, start] = useTransition();
  const link = invite ? `${typeof window !== "undefined" ? window.location.origin : ""}/join/${invite.code}` : "";

  async function shareInvite() {
    const text = `Join our family budget: ${link}`;
    if (navigator.share) await navigator.share({ title: "Family Budget", text, url: link }).catch(() => {});
    else { await navigator.clipboard.writeText(link); toast("Link copied"); }
  }

  return (
    <Page title="Settings" leading={<Link href="/" className="nav-btn"><ChevronLeft size={22} /> Summary</Link>}>
      <section className="section">
        <ul className="list">
          <li>
            <div className="row with-avatar" style={{ minHeight: 76 }}>
              <span className="avatar" style={{ width: 52, height: 52, fontSize: 22, background: "var(--blue)" }}>{me.name.slice(0, 1)}</span>
              <div className="row-main">
                <input aria-label="Your name" defaultValue={me.name} className="t-title3" onBlur={(e) => e.target.value !== me.name && start(() => renameMember(e.target.value))}
                  style={{ border: 0, outline: 0, background: "none", width: "100%", fontWeight: 600 }} />
                <input aria-label="Family name" defaultValue={household.name} className="row-sub" onBlur={(e) => e.target.value !== household.name && start(() => renameHousehold(e.target.value))}
                  style={{ border: 0, outline: 0, background: "none", width: "100%" }} />
              </div>
            </div>
          </li>
        </ul>
        <p className="section-footer">Tap a name to change it.</p>
      </section>

      <section className="section">
        <div className="section-header"><span className="caps">Family</span></div>
        <ul className="list">
          {members.map((m) => (
            <li key={m.id}>
              <div className="row with-avatar">
                <span className="avatar" style={{ background: `var(--${m.color})` }}>{m.name.slice(0, 1)}</span>
                <div className="row-main">
                  <div className="row-title">{m.name}{m.id === me.id ? " (you)" : ""}</div>
                  <div className="row-sub">{m.devices} {m.devices === 1 ? "device" : "devices"} with Face ID</div>
                </div>
                {m.id !== me.id && (
                  <button className="nav-btn" style={{ color: "var(--red-text)" }} disabled={pending}
                    onClick={() => confirm(`Remove ${m.name} from the family? Their transactions stay.`) && start(async () => { await removeMember(m.id); toast("Removed"); })}>Remove</button>
                )}
              </div>
            </li>
          ))}
          <li>
            <button className="row with-icon tinted" onClick={() => setAskInvite(true)}>
              <span className="glyph" style={{ background: "var(--green)" }}><UserPlus size={18} aria-hidden /></span>
              <span className="row-main">Invite Someone</span>
            </button>
          </li>
        </ul>
      </section>

      <section className="section">
        <div className="section-header"><span className="caps">My Devices</span></div>
        <ul className="list">
          {devices.map((d) => (
            <li key={d.id}>
              <div className="row with-icon">
                <span className="glyph" style={{ background: "var(--gray)" }}><Smartphone size={18} aria-hidden /></span>
                <div className="row-main">
                  <div className="row-title">{d.device ?? "Device"}</div>
                  <div className="row-sub">Added {new Date(d.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</div>
                </div>
              </div>
            </li>
          ))}
          <li>
            <button className="row with-icon tinted" disabled={pending} onClick={() => start(async () => {
              try { await registerPasskey({ mode: "device" }); toast("Face ID added on this device"); router.refresh(); }
              catch (e) { toast((e as Error).name === "InvalidStateError" ? "This device is already set up" : "Didn't finish. Try again."); }
            })}>
              <span className="glyph" style={{ background: "var(--blue)" }}><Plus size={18} aria-hidden /></span>
              <span className="row-main">Add Face ID on This Device</span>
            </button>
          </li>
        </ul>
        <p className="section-footer">Got a new phone? Open Invite Someone, choose yourself, and open the link on the new phone.</p>
      </section>

      <section className="section">
        <div className="section-header"><span className="caps">Money</span></div>
        <ul className="list">
          <li><button className="row with-icon" onClick={() => setShowCats(true)}>
            <span className="glyph" style={{ background: "var(--orange)" }}><Tags size={18} aria-hidden /></span>
            <span className="row-main row-title">Categories</span><span className="row-value">{categories.length}</span><ChevronRight size={16} className="chev" aria-hidden />
          </button></li>
          <li><Link className="row with-icon" href="/import">
            <span className="glyph" style={{ background: "var(--indigo)" }}><Upload size={18} aria-hidden /></span>
            <span className="row-main row-title">Import Bank CSV</span><ChevronRight size={16} className="chev" aria-hidden />
          </Link></li>
          <li><a className="row with-icon" href="/api/export" download>
            <span className="glyph" style={{ background: "var(--teal)" }}><Download size={18} aria-hidden /></span>
            <span className="row-main row-title">Export Everything (CSV)</span>
          </a></li>
        </ul>
      </section>

      <section className="section">
        <div className="section-header"><span className="caps">Tip</span></div>
        <div className="card card-pad hstack gap-12">
          <Share size={22} color="var(--blue)" aria-hidden style={{ flex: "none" }} />
          <p className="t-subhead" style={{ margin: 0 }}>In Safari, tap <strong>Share</strong> then <strong>Add to Home Screen</strong> to open the budget like an app.</p>
        </div>
      </section>

      <div className="list section">
        <button className="row destructive" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); router.replace("/welcome"); }}>
          <LogOut size={18} aria-hidden /> Sign Out
        </button>
      </div>

      <Sheet open={askInvite} onClose={() => { setAskInvite(false); setInvite(null); setInviteName(""); }} label="Invite someone">
        <div className="stack gap-24">
          <div className="sheet-head" style={{ margin: "-4px calc(-1 * var(--gutter)) 0" }}>
            <span />
            <h2>Invite</h2>
            <button className="nav-btn strong" onClick={() => { setAskInvite(false); setInvite(null); }}>Done</button>
          </div>
          {!invite ? (
            <>
              <p className="t-subhead c-2 center" style={{ margin: 0 }}>They&rsquo;ll open a link on their iPhone and set up Face ID. The link works once and expires in 7 days.</p>
              <div className="list">
                <div className="field"><label htmlFor="inv">Name</label><input id="inv" placeholder="Their first name" value={inviteName} onChange={(e) => setInviteName(e.target.value)} /></div>
              </div>
              <button className="btn" disabled={!inviteName.trim() || pending} onClick={() => start(async () => setInvite({ code: await createInvite({ name: inviteName }), name: inviteName }))}>Create Invite Link</button>
              <div className="list">
                <button className="row tinted" disabled={pending} onClick={() => start(async () => setInvite({ code: await createInvite({ userId: me.id }), name: me.name }))}>
                  <span className="row-main">It&rsquo;s me, on a new phone</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="card card-pad center stack gap-8">
                <div className="t-footnote c-2">Invite code for {invite.name}</div>
                <div className="rounded-num" style={{ fontSize: 34, fontWeight: 700, letterSpacing: 4 }}>{invite.code}</div>
                <div className="t-footnote c-2" style={{ wordBreak: "break-all" }}>{link}</div>
              </div>
              <button className="btn" onClick={shareInvite}><Share size={20} aria-hidden /> Send Link</button>
            </>
          )}
        </div>
      </Sheet>

      <Sheet open={showCats} onClose={() => setShowCats(false)} label="Categories">
        <div className="stack gap-24">
          <div className="sheet-head" style={{ margin: "-4px calc(-1 * var(--gutter)) 0" }}>
            <button className="nav-btn" onClick={() => setEditCat({ kind: "expense", icon: "Ellipsis", color: "blue", name: "" })}>Add</button>
            <h2>Categories</h2>
            <button className="nav-btn strong" onClick={() => setShowCats(false)}>Done</button>
          </div>
          {(["expense", "income"] as const).map((kind) => (
            <section key={kind}>
              <div className="section-header"><span className="caps">{kind === "expense" ? "Spending" : "Income"}</span></div>
              <ul className="list">
                {categories.filter((c) => c.kind === kind).map((c) => (
                  <li key={c.id}><button className="row with-icon" onClick={() => setEditCat(c)}>
                    <Glyph icon={c.icon} color={c.color} /><span className="row-main row-title">{c.name}</span><ChevronRight size={16} className="chev" aria-hidden />
                  </button></li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Sheet>

      <Sheet open={Boolean(editCat)} onClose={() => setEditCat(null)} label="Edit category">
        {editCat && (
          <div className="stack gap-24">
            <div className="sheet-head" style={{ margin: "-4px calc(-1 * var(--gutter)) 0" }}>
              <button className="nav-btn" onClick={() => setEditCat(null)}>Cancel</button>
              <h2>{editCat.id ? "Edit Category" : "New Category"}</h2>
              <button className="nav-btn strong" disabled={!editCat.name?.trim() || pending} onClick={() => start(async () => {
                await saveCategory({ id: editCat.id, name: editCat.name!, icon: editCat.icon!, color: editCat.color!, kind: editCat.kind ?? "expense" });
                toast("Saved"); setEditCat(null);
              })}>Save</button>
            </div>
            <div className="center"><span style={{ display: "inline-block" }}><Glyph icon={editCat.icon!} color={editCat.color!} size="xl" /></span></div>
            <div className="list"><div className="field"><label htmlFor="cn">Name</label><input id="cn" value={editCat.name} onChange={(e) => setEditCat({ ...editCat, name: e.target.value })} /></div></div>
            <div className="hstack wrap gap-12" style={{ justifyContent: "center" }} role="radiogroup" aria-label="Color">
              {COLORS.map((c) => <button key={c} role="radio" aria-checked={c === editCat.color} aria-label={c} onClick={() => setEditCat({ ...editCat, color: c as Category["color"] })}
                style={{ width: 30, height: 30, borderRadius: "50%", background: `var(--${c})`, boxShadow: c === editCat.color ? `0 0 0 3px var(--bg), 0 0 0 5px var(--${c})` : "none" }} />)}
            </div>
            <div className="card card-pad" role="radiogroup" aria-label="Icon" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(44px, 1fr))", gap: 8 }}>
              {ICON_NAMES.map((n) => <button key={n} role="radio" aria-checked={n === editCat.icon} aria-label={n} onClick={() => setEditCat({ ...editCat, icon: n })}
                style={{ display: "grid", placeItems: "center", height: 44, borderRadius: 10, background: n === editCat.icon ? "var(--fill-3)" : "none" }}>
                <Glyph icon={n} color={n === editCat.icon ? editCat.color! : "gray"} /></button>)}
            </div>
            {editCat.id && <button className="btn destructive" onClick={() => start(async () => { await archiveCategory(editCat.id!); toast("Category hidden"); setEditCat(null); })}>Hide Category</button>}
          </div>
        )}
      </Sheet>
    </Page>
  );
}
