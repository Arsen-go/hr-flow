import { z } from "zod";

const boundedInt = (fallback: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(fallback);

const aiConfigSchema = z.object({
  AI_PROVIDER: z.enum(["mock", "gemini"]).default("mock"),
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_MODEL: z.string().min(1).default("gemini-2.5-flash-lite"),
  AI_REQUEST_TIMEOUT_MS: boundedInt(60000, 1000, 300000),
  AI_MAX_RETRIES: boundedInt(3, 0, 10),
  AI_WORKER_CONCURRENCY: boundedInt(1, 1, 8),
  AI_REQUESTS_PER_MINUTE: boundedInt(10, 1, 1000),
});

export function aiConfig() {
  const config = aiConfigSchema.parse(process.env);
  if (config.AI_PROVIDER === "gemini" && !config.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is required when AI_PROVIDER=gemini");
  return config;
}
