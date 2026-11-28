/** Formatting helpers shared by server and client. Amounts are integer cents. */

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const money = (cents: number) => usd.format(cents / 100);
export const moneyWhole = (cents: number) => usdWhole.format(Math.round(cents / 100));
/** "$850", "$1.2K", "$12K", "$1.5M" — formatted by hand so server and browser always agree. */
export const moneyCompact = (cents: number) => {
  const d = Math.abs(cents) / 100;
  if (d < 1000) return moneyWhole(cents);
  const [v, unit] = d >= 1e6 ? [d / 1e6, "M"] : [d / 1e3, "K"];
  const s = v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
  return `${cents < 0 ? "-" : ""}$${s}${unit}`;
};
/** "$1,204" when whole dollars, "$12.40" otherwise. */
export const moneySmart = (cents: number) => (cents % 100 === 0 ? moneyWhole(cents) : money(cents));

export const toCents = (value: string | number): number => {
  if (typeof value === "number") return Math.round(value * 100);
  const cleaned = value.replace(/[^0-9.\-()]/g, "");
  const negative = /^\(.*\)$/.test(cleaned) || cleaned.startsWith("-");
  const n = parseFloat(cleaned.replace(/[()\-]/g, ""));
  if (!isFinite(n)) return NaN;
  return Math.round(n * 100) * (negative ? -1 : 1);
};

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

/** Local calendar date as YYYY-MM-DD. */
export const isoDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const monthKey = (d = new Date()) => isoDate(d).slice(0, 7);

export const parseMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return { year: y, month: m }; // month is 1-12
};

export const shiftMonth = (key: string, delta: number) => {
  const { year, month } = parseMonth(key);
  const d = new Date(year, month - 1 + delta, 1);
  return monthKey(d);
};

export const monthLabel = (key: string, withYear = true) => {
  const { year, month } = parseMonth(key);
  const thisYear = new Date().getFullYear();
  return withYear || year !== thisYear ? `${MONTHS[month - 1]} ${year}` : MONTHS[month - 1];
};

export const daysInMonth = (key: string) => {
  const { year, month } = parseMonth(key);
  return new Date(year, month, 0).getDate();
};

/** "Today", "Yesterday", "Mon", or "Mar 4". */
export const relativeDay = (iso: string) => {
  const today = isoDate();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (iso === today) return "Today";
  if (iso === isoDate(y)) return "Yesterday";
  const [yy, mm, dd] = iso.split("-").map(Number);
  const d = new Date(yy, mm - 1, dd);
  const diff = (Date.now() - d.getTime()) / 86400000;
  if (diff < 7 && diff > 0) return d.toLocaleDateString("en-US", { weekday: "long" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: yy === new Date().getFullYear() ? undefined : "numeric" });
};

export const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
};

export const plural = (n: number, word: string, pluralWord = word + "s") => `${n} ${n === 1 ? word : pluralWord}`;
