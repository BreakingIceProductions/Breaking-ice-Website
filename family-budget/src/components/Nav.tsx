"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartPie, List, ScanLine, Target, Smile, Settings, Plus } from "lucide-react";
import { useAppData } from "./AppData";
import { useEditor } from "./Editor";

const TABS = [
  { href: "/", label: "Summary", icon: ChartPie },
  { href: "/activity", label: "Activity", icon: List },
  { href: "/scan", label: "Scan", icon: ScanLine },
  { href: "/budgets", label: "Budgets", icon: Target },
  { href: "/kids", label: "Kids", icon: Smile },
];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

export function TabBar() {
  const path = usePathname();
  const { pendingKids } = useAppData();
  if (path.startsWith("/scan") || /^\/kids\/[^/]+$/.test(path)) return null;
  return (
    <nav className="tabbar" aria-label="Main">
      <div className="tabbar-inner">
        {TABS.map(({ href, label, icon: I }) =>
          href === "/scan" ? (
            <Link key={href} href={href} className="tab tab-scan" aria-label="Scan a receipt or bill">
              <span className="scan-orb"><I size={24} strokeWidth={2.2} aria-hidden /></span>
              <span>{label}</span>
            </Link>
          ) : (
            <Link key={href} href={href} className="tab" aria-current={isActive(path, href) ? "page" : undefined}>
              <span style={{ position: "relative" }}>
                <I size={25} strokeWidth={isActive(path, href) ? 2.4 : 2} aria-hidden />
                {href === "/kids" && pendingKids > 0 && (
                  <span className="badge" style={{ position: "absolute", top: -4, right: -10, transform: "scale(.8)" }} aria-label={`${pendingKids} waiting`}>
                    {pendingKids}
                  </span>
                )}
              </span>
              <span>{label}</span>
            </Link>
          ),
        )}
      </div>
    </nav>
  );
}

export function Sidebar() {
  const path = usePathname();
  const { household, pendingKids } = useAppData();
  const { open } = useEditor();
  if (/^\/kids\/[^/]+$/.test(path)) return null;
  return (
    <aside className="sidebar" aria-label="Main">
      <div className="sidebar-title">
        <div className="t-caption c-2" style={{ textTransform: "uppercase", fontWeight: 600 }}>Family Budget</div>
        <div className="t-title2">{household.name}</div>
      </div>
      {TABS.filter((t) => t.href !== "/scan").map(({ href, label, icon: I }) => (
        <Link key={href} href={href} className="side-link" aria-current={isActive(path, href) ? "page" : undefined}>
          <I size={20} aria-hidden /> <span className="grow">{label}</span>
          {href === "/kids" && pendingKids > 0 && <span className="badge">{pendingKids}</span>}
        </Link>
      ))}
      <Link href="/settings" className="side-link" aria-current={isActive(path, "/settings") ? "page" : undefined}>
        <Settings size={20} aria-hidden /> Settings
      </Link>
      <div className="side-scan stack gap-8">
        <Link href="/scan" className="btn"><ScanLine size={20} aria-hidden /> Scan Receipt</Link>
        <button className="btn secondary" onClick={() => open()}><Plus size={20} aria-hidden /> Add Expense</button>
      </div>
    </aside>
  );
}
