import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { isoUint8Array } from "@simplewebauthn/server/helpers";
import { saveChallenge, RP_ID, RP_NAME } from "@/lib/webauthn";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id!;

  const existing = await prisma.webAuthnCredential.findMany({
    where: { userId },
    select: { credentialId: true, transports: true },
  });

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: RP_ID,
    // v10+ takes bytes; encode the same UTF-8 user handle v9 sent, so existing passkeys stay linked
    userID: isoUint8Array.fromUTF8String(userId),
    userName: session.user.name ?? userId,
    userDisplayName: session.user.name ?? userId,
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({
      id: c.credentialId, // stored as base64url, which v10+ takes directly
      transports: c.transports,
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
      authenticatorAttachment: "platform",
    },
  });

  await saveChallenge(options.challenge, "registration", userId);

  return Response.json(options);
}
