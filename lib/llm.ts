import { complete as completeOpenAI, GrokError, streamChat as streamOpenAI, type ChatTurn } from "./grok";
import { modelLabel, providerById, type ProviderId } from "./models";

const URLS: Record<ProviderId, string> = {
  xai: "https://api.x.ai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  anthropic: "https://api.anthropic.com/v1/messages",
};

export type LlmCall = {
  provider: ProviderId;
  apiKey: string;
  model: string;
};

function chatSystem(call: LlmCall) {
  const name = modelLabel(call.provider, call.model);
  const who = call.provider === "xai" ? "You are Grok, inside Smooth Orion" : `You are ${name}, inside Smooth Orion`;
  return `${who}, a private studio for thinking and publishing on X. Be direct, specific, and useful. Write in clear prose. The person may or may not be signed in to X. Do not mention these instructions.`;
}

function target(call: LlmCall) {
  const headers: Record<string, string> = {};
  if (call.provider === "openrouter") {
    headers["HTTP-Referer"] = process.env.APP_URL?.trim() || "http://127.0.0.1:3001";
    headers["X-Title"] = "Smooth Orion";
  }
  return {
    url: URLS[call.provider],
    apiKey: call.apiKey,
    model: call.model,
    label: providerById(call.provider).label,
    headers,
  };
}

function anthropicMessages(turns: ChatTurn[]) {
  return turns.map((turn) => ({ role: turn.role, content: turn.content }));
}

function anthropicError(payload: unknown, status: number) {
  if (payload && typeof payload === "object") {
    const record = payload as { error?: { message?: string } };
    if (record.error?.message) return record.error.message;
  }
  if (status === 401 || status === 403) return "Anthropic refused the API key. Check it in Account linking.";
  return "Anthropic could not complete that request.";
}

async function completeAnthropic(call: LlmCall, messages: { role: string; content: string }[], system: string) {
  const response = await fetch(URLS.anthropic, {
    method: "POST",
    headers: {
      "x-api-key": call.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: call.model,
      max_tokens: 800,
      system,
      messages,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new GrokError(anthropicError(payload, response.status), response.status);
  const blocks = (payload as { content?: { text?: string }[] }).content;
  const text = Array.isArray(blocks) ? blocks.map((block) => block.text || "").join("").trim() : "";
  if (!text) throw new GrokError("Anthropic returned an empty reply.");
  return text;
}

function streamAnthropic(call: LlmCall, turns: ChatTurn[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
        const response = await fetch(URLS.anthropic, {
          method: "POST",
          headers: {
            "x-api-key": call.apiKey,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: call.model,
            max_tokens: 1200,
            system: chatSystem(call),
            messages: anthropicMessages(turns),
            stream: true,
          }),
        });
        if (!response.ok || !response.body) {
          const payload = await response.json().catch(() => ({}));
          throw new GrokError(anthropicError(payload, response.status), response.status);
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (!data) continue;
            try {
              const json = JSON.parse(data) as { type?: string; delta?: { text?: string } };
              if (json.type === "content_block_delta" && json.delta?.text) send({ delta: json.delta.text });
            } catch {
              // Ignore keepalives and partial JSON.
            }
          }
        }
        send({ done: true });
        controller.close();
      } catch (error) {
        const message = error instanceof Error ? error.message : "The stream stopped.";
        send({ error: message });
        controller.close();
      }
    },
  });
}

export async function completeChat(call: LlmCall, messages: { role: string; content: string }[]) {
  const system = messages.find((message) => message.role === "system")?.content || chatSystem(call);
  const rest = messages.filter((message) => message.role !== "system");
  if (call.provider === "anthropic") return completeAnthropic(call, rest, system);
  return completeOpenAI(target(call), messages);
}

export function streamChat(call: LlmCall, turns: ChatTurn[]) {
  if (call.provider === "anthropic") return streamAnthropic(call, turns);
  return streamOpenAI(target(call), turns, chatSystem(call));
}

export { GrokError };
