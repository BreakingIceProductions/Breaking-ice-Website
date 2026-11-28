import { NextResponse } from "next/server";
import { generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
import { q, one } from "@/lib/db";
import { createSession, relyingParty, setChallenge, takeChallenge } from "@/lib/session";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rp = await relyingParty();

    if (body.action === "options") {
      const options = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: "preferred" });
      await setChallenge(options.challenge);
      return NextResponse.json(options);
    }

    if (body.action === "verify") {
      const ch = await takeChallenge();
      const cred = await one<{ id: string; user_id: string; public_key: string; counter: string | number; transports: string | null; household_id: string }>(
        `SELECT c.id, c.user_id, c.public_key, c.counter, c.transports, u.household_id
         FROM credentials c JOIN users u ON u.id = c.user_id WHERE c.id = $1`,
        [body.response?.id],
      );
      if (!cred) return NextResponse.json({ error: "This passkey isn't part of the family. Ask for an invite." }, { status: 400 });
      const v = await verifyAuthenticationResponse({
        response: body.response,
        expectedChallenge: ch.c,
        expectedOrigin: rp.origin,
        expectedRPID: rp.rpID,
        requireUserVerification: false,
        credential: {
          id: cred.id,
          publicKey: new Uint8Array(Buffer.from(cred.public_key, "base64url")),
          counter: Number(cred.counter),
          transports: cred.transports ? cred.transports.split(",") : undefined,
        },
      });
      if (!v.verified) return NextResponse.json({ error: "Couldn't verify. Try again." }, { status: 400 });
      await q(`UPDATE credentials SET counter = $2, last_used_at = now() WHERE id = $1`, [cred.id, v.authenticationInfo.newCounter]);
      await createSession(cred.user_id, cred.household_id);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown request." }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 400 });
  }
}
