import type { PrismaClient } from "@prisma/client";

type VerifiedIdentity = {
  id: string;
  email?: string;
  email_confirmed_at?: string;
};

export async function resolveAppUser(
  users: Pick<PrismaClient["user"], "findUnique" | "create">,
  identity: VerifiedIdentity,
  provision = false,
) {
  const bySubject = {
    where: { authUserId: identity.id },
    select: { id: true },
  } as const;

  const existing = await users.findUnique(bySubject);
  if (existing || !provision || !identity.email || !identity.email_confirmed_at) {
    return existing;
  }

  try {
    return await users.create({
      data: { authUserId: identity.id, email: identity.email, name: identity.email },
      select: { id: true },
    });
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "P2002") throw error;
    // A concurrent request may have provisioned this subject. An email collision never links a row.
    return users.findUnique(bySubject);
  }
}
