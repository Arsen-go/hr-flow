import { z } from "zod";

const text = z.string().max(4000);
export const cvProfileSchema = z.object({
  fullName: z.string().max(200).nullable(),
  professionalTitle: z.string().max(300).nullable(),
  summary: text,
  experience: z.array(z.object({ employer: text, jobTitle: text, startDate: text, endDate: text, responsibilities: z.array(text), achievements: z.array(text), evidence: text })).max(40),
  skills: z.array(z.object({ name: text, evidence: text })).max(100),
  education: z.array(z.object({ qualification: text, institution: text, dates: text, evidence: text })).max(30),
  certifications: z.array(z.object({ name: text, evidence: text })).max(40),
  languages: z.array(z.object({ name: text, evidence: text })).max(30),
  projects: z.array(z.object({ name: text, description: text, evidence: text })).max(40),
}).strict();

export const requirementSchema = z.object({ id: z.string().max(100), description: z.string().max(500), kind: z.enum(["REQUIRED", "PREFERRED"]) }).strict();
export const qualificationReviewSchema = z.object({
  requirements: z.array(z.object({
    requirementId: z.string().max(100), description: z.string().max(500),
    status: z.enum(["DOCUMENTED", "PARTIAL", "NOT_DOCUMENTED", "CONTRADICTED"]),
    evidence: z.array(text).max(10), explanation: text, clarification: text,
  }).strict()).max(100),
  professionalSummary: text,
  relevantExperience: z.array(text).max(30),
  clarificationQuestions: z.array(text).max(30),
  interviewQuestions: z.array(text).max(30),
}).strict();

export type CvProfile = z.infer<typeof cvProfileSchema>;
export type Requirement = z.infer<typeof requirementSchema>;
export type QualificationReview = z.infer<typeof qualificationReviewSchema>;
export type TokenUsage = { inputTokens: number; outputTokens: number };
export type AiResult<T> = { value: T; usage: TokenUsage; model: string };

export class AiResponseError extends Error {
  constructor(public usage: TokenUsage | null, public model: string) { super("AI provider returned invalid structured content"); }
}

export interface AiProvider {
  readonly name: "mock" | "gemini";
  extractProfile(text: string): Promise<AiResult<CvProfile>>;
  reviewQualifications(profile: CvProfile, requirements: Requirement[]): Promise<AiResult<QualificationReview>>;
}
