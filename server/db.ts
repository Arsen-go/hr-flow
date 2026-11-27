import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalDb = globalThis as unknown as { hireflowDb?: PrismaClient };

export function db() {
  if (!globalDb.hireflowDb) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
    globalDb.hireflowDb = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  }
  return globalDb.hireflowDb;
}
