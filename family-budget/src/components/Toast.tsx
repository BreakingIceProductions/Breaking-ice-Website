"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { CircleCheck } from "lucide-react";

interface ToastMsg { text: string; action?: { label: string; run: () => void } }
const Ctx = createContext<(t: ToastMsg | string) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((t: ToastMsg | string) => {
    const m = typeof t === "string" ? { text: t } : t;
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), m.action ? 5000 : 2400);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div aria-live="polite" className="sr-only">{msg?.text}</div>
      {msg && (
        <div className="toast" role="status">
          <CircleCheck size={20} color="var(--green)" aria-hidden />
          <span>{msg.text}</span>
          {msg.action && (
            <button onClick={() => { msg.action!.run(); setMsg(null); }}>{msg.action.label}</button>
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
