import {
  House, Zap, Wifi, ShoppingCart, Utensils, Car, Fuel, Shield, HeartPulse, Baby, GraduationCap, SprayCan,
  Hammer, ShoppingBag, Shirt, Sparkles, Ticket, Repeat, PawPrint, Gift, Plane, Landmark, PiggyBank, Receipt,
  Ellipsis, Briefcase, Coins, RotateCcw, CircleDollarSign, type LucideProps,
} from "lucide-react";
import type { ComponentType } from "react";

const ICONS: Record<string, ComponentType<LucideProps>> = {
  House, Zap, Wifi, ShoppingCart, Utensils, Car, Fuel, Shield, HeartPulse, Baby, GraduationCap, SprayCan,
  Hammer, ShoppingBag, Shirt, Sparkles, Ticket, Repeat, PawPrint, Gift, Plane, Landmark, PiggyBank, Receipt,
  Ellipsis, Briefcase, Coins, RotateCcw, CircleDollarSign,
};

export const ICON_NAMES = Object.keys(ICONS);

export function Icon({ name, size = 18, ...rest }: { name: string } & LucideProps) {
  const C = ICONS[name] ?? Ellipsis;
  return <C size={size} strokeWidth={2.2} aria-hidden {...rest} />;
}

/** Settings-style rounded tile with a white glyph on a system color. */
export function Glyph({ icon, color, size = "md", round }: { icon: string; color: string; size?: "md" | "lg" | "xl"; round?: boolean }) {
  const px = size === "xl" ? 30 : size === "lg" ? 24 : 18;
  return (
    <span className={`glyph ${size === "md" ? "" : size} ${round ? "round" : ""}`} style={{ background: `var(--${color})` }} aria-hidden>
      <Icon name={icon} size={px} />
    </span>
  );
}
