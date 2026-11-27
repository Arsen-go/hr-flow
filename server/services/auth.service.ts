import "server-only";
import { compare, hash } from "bcryptjs";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { loginSchema, registerSchema } from "@/lib/validations/auth";

export async function registerUser(input: unknown) {
  const data = registerSchema.parse(input);
  const passwordHash = await hash(data.password, 12);
  try {
    return await db().$transaction(async tx => {
      const user = await tx.user.create({ data: { name: data.name, email: data.email, passwordHash }, select: { id: true, name: true, email: true } });
      const company = await tx.company.create({ data: { name: data.companyName, timezone: "UTC" }, select: { id: true, name: true } });
      await tx.companyMember.create({ data: { userId: user.id, companyId: company.id, role: "OWNER" } });
      return { user, company };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new RegistrationConflictError();
    throw error;
  }
}

export class RegistrationConflictError extends Error {}

export async function verifyCredentials(input: unknown) {
  // Auth.js includes its own CSRF and callback fields in the credentials body.
  // Validate only the two fields this provider accepts.
  const fields = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const parsed = loginSchema.safeParse({ email: fields.email, password: fields.password });
  if (!parsed.success) return null;
  const user = await db().user.findUnique({ where: { email: parsed.data.email }, select: { id: true, name: true, email: true, passwordHash: true } });
  if (!user || !await compare(parsed.data.password, user.passwordHash)) return null;
  return { id: user.id, name: user.name, email: user.email };
}
