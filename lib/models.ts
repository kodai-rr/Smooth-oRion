export const PROVIDER_IDS = ["xai", "openrouter", "groq", "gemini", "openai", "anthropic"] as const;

export type ProviderId = (typeof PROVIDER_IDS)[number];
export type Tier = "free" | "paid";

export type ModelChoice = {
  id: string;
  label: string;
  tier: Tier;
};

export type ProviderChoice = {
  id: ProviderId;
  label: string;
  keyLabel: string;
  placeholder: string;
  hint: string;
  models: ModelChoice[];
};

export const PROVIDERS: ProviderChoice[] = [
  {
    id: "xai",
    label: "xAI",
    keyLabel: "xAI API key",
    placeholder: "xai-...",
    hint: "Paid. Create the key at console.x.ai.",
    models: [
      { id: "grok-4.7", label: "Grok 4.7", tier: "paid" },
      { id: "grok-4.6", label: "Grok 4.6", tier: "paid" },
      { id: "grok-4.5", label: "Grok 4.5", tier: "paid" },
      { id: "grok-4.3", label: "Grok 4.3", tier: "paid" },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    keyLabel: "OpenRouter API key",
    placeholder: "sk-or-...",
    hint: "Free and paid. A free model id ends in :free, or use openrouter/free. Any other id on openrouter.ai is billed.",
    models: [
      { id: "openrouter/free", label: "Free router", tier: "free" },
      { id: "google/gemma-4-31b-it:free", label: "Gemma 4 31B", tier: "free" },
      { id: "google/gemma-4-26b-a4b-it:free", label: "Gemma 4 26B", tier: "free" },
    ],
  },
  {
    id: "groq",
    label: "Groq",
    keyLabel: "Groq API key",
    placeholder: "gsk_...",
    hint: "Paid rates, and new Groq accounts often include free credits. Create the key at console.groq.com.",
    models: [
      { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B", tier: "paid" },
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", tier: "paid" },
    ],
  },
  {
    id: "gemini",
    label: "Google Gemini",
    keyLabel: "Gemini API key",
    placeholder: "AIza...",
    hint: "Free tier on Google AI Studio for the Flash models. A billed project uses the same key for paid models.",
    models: [
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", tier: "free" },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", tier: "free" },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    keyLabel: "OpenAI API key",
    placeholder: "sk-...",
    hint: "Paid. Create the key at platform.openai.com. Type the model id from their docs if it is not listed.",
    models: [
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini", tier: "paid" },
      { id: "gpt-4.1", label: "GPT-4.1", tier: "paid" },
    ],
  },
  {
    id: "anthropic",
    label: "Anthropic",
    keyLabel: "Anthropic API key",
    placeholder: "sk-ant-...",
    hint: "Paid. Create the key at console.anthropic.com. Type the model id from their docs if it is not listed.",
    models: [
      { id: "claude-haiku-4-5", label: "Claude Haiku 4.5", tier: "paid" },
      { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5", tier: "paid" },
    ],
  },
];

const ENV_KEYS: Record<ProviderId, string> = {
  xai: "XAI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  groq: "GROQ_API_KEY",
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
};

export function providerById(id: string | undefined): ProviderChoice {
  return PROVIDERS.find((provider) => provider.id === id) ?? PROVIDERS[0];
}

export function safeProvider(value: string | undefined): ProviderId {
  const trimmed = value?.trim() || "";
  if ((PROVIDER_IDS as readonly string[]).includes(trimmed)) return trimmed as ProviderId;
  const fromEnv = process.env.LLM_PROVIDER?.trim() || "";
  if ((PROVIDER_IDS as readonly string[]).includes(fromEnv)) return fromEnv as ProviderId;
  return "xai";
}

export function defaultModel(provider: ProviderId) {
  if (provider === "xai") return process.env.GROK_MODEL?.trim() || "grok-4.7";
  return providerById(provider).models[0]?.id || "grok-4.7";
}

export function safeModel(value: string | undefined, provider: ProviderId) {
  const trimmed = value?.trim() || "";
  if (/^[A-Za-z0-9._:/~-]{1,120}$/.test(trimmed)) return trimmed;
  const fallback = defaultModel(provider);
  return /^[A-Za-z0-9._:/~-]{1,120}$/.test(fallback) ? fallback : "grok-4.7";
}

export function modelChoice(provider: ProviderId, model: string) {
  return providerById(provider).models.find((item) => item.id === model) ?? null;
}

export function modelTier(provider: ProviderId, model: string): Tier {
  return modelChoice(provider, model)?.tier ?? (model.endsWith(":free") || model === "openrouter/free" ? "free" : "paid");
}

export function modelLabel(provider: ProviderId, model: string) {
  return modelChoice(provider, model)?.label || model;
}

export function envKeyName(provider: ProviderId) {
  return ENV_KEYS[provider];
}
