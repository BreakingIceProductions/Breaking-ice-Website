import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { one } from "./db";

const SESSION_COOKIE = "fb_session";
const CHALLENGE_COOKIE = "fb_challenge";
const SESSION_DAYS = 180;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s) {
    if (process.env.VERCEL) throw new Error("SESSION_SECRET is not set.");
    return new TextEncoder().encode("dev-only-secret-change-me-dev-only-secret");
  }
  return new TextEncoder().encode(s);
}

const secure = () => process.env.NODE_ENV === "production";

export interface Session {
  userId: string;
  householdId: string;
  name: string;
}

export async function createSession(userId: string, householdId: string) {
  const token = await new SignJWT({ hid: householdId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: secure(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (!payload.sub || typeof payload.hid !== "string") return null;
    // Confirm the person still exists (they may have been removed from the family).
    const user = await one<{ id: string; name: string; household_id: string }>(
      `SELECT id, name, household_id FROM users WHERE id = $1`,
      [payload.sub],
    );
    if (!user || user.household_id !== payload.hid) return null;
    return { userId: user.id, householdId: user.household_id, name: user.name };
  } catch {
    return null;
  }
}

/** For pages: redirect to sign-in when there's no session. */
export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/welcome");
  return s;
}

/** For server actions and API routes: throw instead of redirecting. */
export async function authed(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new Error("Please sign in again.");
  return s;
}

/* ---------- WebAuthn challenge, kept in a short-lived signed cookie ---------- */

export async function setChallenge(challenge: string, extra: Record<string, string> = {}) {
  const token = await new SignJWT({ c: challenge, ...extra })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("10m")
    .sign(secret());
  (await cookies()).set(CHALLENGE_COOKIE, token, {
    httpOnly: true,
    secure: secure(),
    sameSite: "strict",
    path: "/",
    maxAge: 600,
  });
}

export async function takeChallenge(): Promise<Record<string, string> & { c: string }> {
  const jar = await cookies();
  const token = jar.get(CHALLENGE_COOKIE)?.value;
  jar.delete(CHALLENGE_COOKIE);
  if (!token) throw new Error("Sign-in timed out. Please try again.");
  const { payload } = await jwtVerify(token, secret());
  return payload as unknown as Record<string, string> & { c: string };
}

/** The relying party is whatever host the app is served from, so it works on any domain. */
export async function relyingParty() {
  const h = await headers();
  const host = (h.get("x-forwarded-host") || h.get("host") || "localhost:3000").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https")).split(",")[0].trim();
  const rpID = host.replace(/:\d+$/, "");
  return { rpID, origin: `${proto}://${host}`, rpName: "Family Budget" };
}
