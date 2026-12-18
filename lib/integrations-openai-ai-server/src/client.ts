import OpenAI from "openai";

const apiKey =
  process.env.AI_INTEGRATIONS_OPENAI_API_KEY?.trim() ||
  process.env.OPENAI_API_KEY?.trim();

const baseURL =
  process.env.AI_INTEGRATIONS_OPENAI_BASE_URL?.trim() ||
  process.env.OPENAI_BASE_URL?.trim() ||
  undefined;

if (!apiKey) {
  throw new Error(
    "OPENAI_API_KEY (or AI_INTEGRATIONS_OPENAI_API_KEY) must be configured.",
  );
}

export const openai = new OpenAI({
  apiKey,
  ...(baseURL ? { baseURL } : {}),
});