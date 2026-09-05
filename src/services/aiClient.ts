import { GoogleGenAI } from "@google/genai";
import { GEMMA_MODEL_FALLBACK_ORDER, getAiApiKey, getAiProvider } from "./aiSettings";

type GoogleGenerateRequest = Parameters<GoogleGenAI["models"]["generateContent"]>[0];
export type AiGenerateRequest = Omit<GoogleGenerateRequest, "model">;

export async function generateAiContent(request: AiGenerateRequest) {
  const provider = getAiProvider();
  const apiKey = await getAiApiKey(provider);
  if (!apiKey) {
    throw new Error("NO_API_KEY");
  }
  if (provider !== "google") {
    throw new Error(`AI_PROVIDER_MODELS_NOT_CONFIGURED:${provider}`);
  }

  const client = new GoogleGenAI({ apiKey });
  let lastError: unknown;
  for (const model of GEMMA_MODEL_FALLBACK_ORDER) {
    try {
      const result = await client.models.generateContent({ ...request, model });
      const text = result.text?.trim();
      if (text) return text;
      lastError = new Error(`AI_EMPTY_RESPONSE:${model}`);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AI_MODELS_UNAVAILABLE");
}
