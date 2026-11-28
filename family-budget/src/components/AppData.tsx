"use client";

import { createContext, useContext } from "react";
import type { Category } from "@/lib/categories";

export interface Member { id: string; name: string; color: string; devices: number }
export interface AppData {
  household: { id: string; name: string };
  me: { id: string; name: string };
  members: Member[];
  categories: Category[];
  tags: string[];
  pendingKids: number;
}

const Ctx = createContext<AppData | null>(null);

export function AppDataProvider({ value, children }: { value: AppData; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppData() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAppData outside provider");
  return v;
}

export function useCategory(id: string | null | undefined) {
  const { categories } = useAppData();
  return categories.find((c) => c.id === id) ?? null;
}
