import { z } from "zod";

export const companyUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  website: z.union([z.url().max(500).refine(value => /^https?:\/\//i.test(value), "Use an HTTP or HTTPS website"), z.literal(""), z.null()]).optional(),
  industry: z.string().trim().max(120).nullable().optional(),
  country: z.string().trim().max(120).nullable().optional(),
  timezone: z.string().trim().min(1).max(100).refine(value => { try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; } }, "Invalid time zone").optional(),
}).strict().refine(value => Object.keys(value).length > 0, "No changes supplied");
