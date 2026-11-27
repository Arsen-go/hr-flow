import { z } from "zod";

const qualification = z.string().trim().min(2).max(500);
const fields = {
  name: z.string().trim().min(2).max(160),
  jobTitle: z.string().trim().min(2).max(160),
  jobDescription: z.string().trim().min(20).max(30000),
  requiredQualifications: z.array(qualification).max(50),
  preferredQualifications: z.array(qualification).max(50),
  status: z.enum(["ACTIVE", "ARCHIVED"]),
};

export const screeningProjectSchema = z.object(fields).strict();
export const projectUpdateSchema = z.object(fields).partial().strict().refine(value => Object.keys(value).length > 0, "No changes supplied");

export type ScreeningProjectInput = z.infer<typeof screeningProjectSchema>;
