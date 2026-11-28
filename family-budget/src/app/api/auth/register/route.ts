import { NextResponse } from "next/server";
import { generateRegistrationOptions, verifyRegistrationResponse } from "@simplewebauthn/server";
import { q, one, newId } from "@/lib/db";
import { createHousehold, householdExists } from "@/lib/household";
import { createSession, getSession, relyingParty, setChallenge, takeChallenge } from "@/lib/session";

const MEMBER_COLORS = ["blue", "pink", "purple", "teal"];

/**
 * Step 1 (action "options"): returns WebAuthn creation options.
 *  - setup:  first person creates the family (only allowed while no family exists)
 *  - invite: someone joins with an invite code, or adds a new device to themselves
 * Step 2 (action "verify"): checks the passkey and signs the person in.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rp = await relyingParty();

    if (body.action === "options") {
      let userId: string;
      let userName: string;
      const extra: Record<string, string> = { mode: body.mode };
      const exclude: { id: string }[] = [];

      if (body.mode === "setup") {
        if (await householdExists()) return err("This family is already set up. Sign in instead.");
        const household = String(body.household || "").trim().slice(0, 60);
        userName = String(body.name || "").trim().slice(0, 40);
        if (!household || !userName) return err("Please enter your family name and your name.");
        userId = newId();
        Object.assign(extra, { household, name: userName, uid: userId });
      } else if (body.mode === "invite") {
        const invite = await one<{ code: string; user_id: string | null; name: string | null; household_id: string }>(
          `SELECT code, user_id, name, household_id FROM invites WHERE code = $1 AND used_at IS NULL AND expires_at > now()`,
          [String(body.code || "").toUpperCase()],
        );
        if (!invite) return err("This invite has expired or was already used. Ask for a new one.");
        if (invite.user_id) {
          const u = await one<{ name: string }>(`SELECT name FROM users WHERE id = $1`, [invite.user_id]);
          userId = invite.user_id;
          userName = u?.name ?? "Me";
          const creds = await q<{ id: string }>(`SELECT id FROM credentials WHERE user_id = $1`, [userId]);
          exclude.push(...creds);
        } else {
          userName = String(body.name || invite.name || "").trim().slice(0, 40);
          if (!userName) return err("Please enter your name.");
          userId = newId();
        }
        Object.assign(extra, { code: invite.code, name: userName, uid: userId });
      } else if (body.mode === "device") {
        const s = await getSession();
        if (!s) return err("Please sign in first.");
        userId = s.userId;
        userName = s.name;
        exclude.push(...(await q<{ id: string }>(`SELECT id FROM credentials WHERE user_id = $1`, [userId])));
        Object.assign(extra, { uid: userId });
      } else {
        return err("Unknown request.");
      }

      const options = await generateRegistrationOptions({
        rpName: rp.rpName,
        rpID: rp.rpID,
        userName,
        userDisplayName: userName,
        userID: new TextEncoder().encode(userId),
        attestationType: "none",
        excludeCredentials: exclude,
        authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
      });
      await setChallenge(options.challenge, extra);
      return NextResponse.json(options);
    }

    if (body.action === "verify") {
      const ch = await takeChallenge();
      const verification = await verifyRegistrationResponse({
        response: body.response,
        expectedChallenge: ch.c,
        expectedOrigin: rp.origin,
        expectedRPID: rp.rpID,
        requireUserVerification: false,
      });
      if (!verification.verified || !verification.registrationInfo) return err("Face ID setup didn't finish. Try again.");
      const { credential } = verification.registrationInfo;

      let householdId: string;
      const userId = ch.uid;
      if (ch.mode === "setup") {
        if (await householdExists()) return err("This family is already set up. Sign in instead.");
        householdId = await createHousehold(ch.household);
        await q(`INSERT INTO users (id, household_id, name, color) VALUES ($1,$2,$3,$4)`, [userId, householdId, ch.name, MEMBER_COLORS[0]]);
      } else if (ch.mode === "invite") {
        const invite = await one<{ household_id: string; user_id: string | null }>(
          `UPDATE invites SET used_at = now() WHERE code = $1 AND used_at IS NULL AND expires_at > now() RETURNING household_id, user_id`,
          [ch.code],
        );
        if (!invite) return err("This invite has expired or was already used.");
        householdId = invite.household_id;
        if (!invite.user_id) {
          const n = await one<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE household_id = $1`, [householdId]);
          await q(`INSERT INTO users (id, household_id, name, color) VALUES ($1,$2,$3,$4)`, [
            userId, householdId, ch.name, MEMBER_COLORS[(n?.n ?? 1) % MEMBER_COLORS.length],
          ]);
        }
      } else {
        const s = await getSession();
        if (!s || s.userId !== userId) return err("Please sign in first.");
        householdId = s.householdId;
      }

      await q(
        `INSERT INTO credentials (id, user_id, public_key, counter, transports, device) VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          credential.id,
          userId,
          Buffer.from(credential.publicKey).toString("base64url"),
          credential.counter,
          (credential.transports ?? []).join(","),
          deviceName(req.headers.get("user-agent") || ""),
        ],
      );
      await createSession(userId, householdId);
      return NextResponse.json({ ok: true });
    }
    return err("Unknown request.");
  } catch (e) {
    console.error(e);
    return err(e instanceof Error ? e.message : "Something went wrong.");
  }
}

function err(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

function deviceName(ua: string) {
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows PC";
  return "Device";
}
