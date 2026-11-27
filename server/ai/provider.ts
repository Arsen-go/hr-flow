import { aiConfig } from "./config";
import { GeminiProvider } from "./gemini-provider";
import { MockProvider } from "./mock-provider";
import type { AiProvider } from "./types";

export function createAiProvider(): AiProvider {
  return aiConfig().AI_PROVIDER === "gemini" ? new GeminiProvider() : new MockProvider();
}
