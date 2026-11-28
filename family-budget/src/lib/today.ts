import "server-only";
import { cookies } from "next/headers";

/**
 * The family's "today", in the time zone of the phone they're using (sent as a cookie),
 * so evenings in the US don't roll over to tomorrow the way UTC would.
 */
export async function getTimeZone() {
  const tz = (await cookies()).get("tz")?.value;
  if (tz) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return tz;
    } catch {}
  }
  return process.env.DEFAULT_TIME_ZONE || "America/New_York";
}

export async function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: await getTimeZone(), year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
