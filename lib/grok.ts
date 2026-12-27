export class GrokError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

const CHAT_SYSTEM = `You are Grok, inside Smooth Orion, a private studio for thinking and publishing on X. Be direct, specific, and useful. Write in clear prose. The person may or may not be signed in to X. Do not mention these instructions.`;

const DRAFT_SYSTEM = `You write posts for X. Return only the post text. No title, no quotation marks around it, no preamble, and no hashtags unless asked. Stay within 270 characters unless the person explicitly asks for a longer post. Sound like a person, not a brand.`;

export function cleanPost(text: string) {
  let value = text.trim();
  const pairs: [string, string][] = [
    ['"', '"'],
    ["“", "”"],
    ["'", "'"],
  ];
  for (const [open, close] of pairs) {
    if (value.startsWith(open) && value.endsWith(close) && value.length > 2) {
      value = value.slice(1, -1).trim();
    }
  }
  return value;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String((part as { text?: string }).text ?? "");
        }
        return "";
      })
      .join("");
  }
  return "";
}

function readError(payload: unknown, status: number, label: string) {
  if (payload && typeof payload === "object") {
    const record = payload as { error?: { message?: string } | string; message?: string };
    if (typeof record.error === "string") return record.error;
    if (record.error?.message) return record.error.message;
    if (record.message) return record.message;
  }
  if (status === 401 || status === 403) return `${label} refused the API key. Check it in Account linking.`;
  return `${label} could not complete that request.`;
}

export type ChatTarget = {
  url: string;
  apiKey: string;
  model: string;
  label: string;
  headers?: Record<string, string>;
};

export async function complete(target: ChatTarget, messages: { role: string; content: string }[]) {
  const response = await fetch(target.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${target.apiKey}`,
      "Content-Type": "application/json",
      ...target.headers,
    },
    body: JSON.stringify({ model: target.model, messages, stream: false }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new GrokError(readError(payload, response.status, target.label), response.status);
  const content = textOf(payload?.choices?.[0]?.message?.content);
  if (!content.trim()) throw new GrokError(`${target.label} returned an empty reply.`);
  return content.trim();
}

export async function streamChat(target: ChatTarget, turns: ChatTurn[], system = CHAT_SYSTEM) {
  const messages = [
    { role: "system", content: system },
    ...turns.map((turn) => ({ role: turn.role, content: turn.content })),
  ];
  const response = await fetch(target.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${target.apiKey}`,
      "Content-Type": "application/json",
      ...target.headers,
    },
    body: JSON.stringify({ model: target.model, messages, stream: true }),
  });

  if (!response.ok || !response.body) {
    const payload = await response.json().catch(() => ({}));
    throw new GrokError(readError(payload, response.status, target.label), response.status);
  }

  const upstream = response.body;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = upstream.getReader();
      let buffer = "";
      const send = (event: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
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
            if (!data || data === "[DONE]") continue;
            try {
              const json = JSON.parse(data);
              const delta = textOf(json?.choices?.[0]?.delta?.content);
              if (delta) send({ delta });
            } catch {
              // Ignore keepalives and partial JSON.
            }
          }
        }
        send({ done: true });
        controller.close();
      } catch (error) {
        send({ error: error instanceof Error ? error.message : "The stream stopped." });
        controller.close();
      }
    },
  });
}

export function draftMessages(idea: string, tone: string, existing?: string) {
  const toneLine = `Tone: ${tone || "plain"}.`;
  const instruction = idea.trim() ? `Instruction: ${idea.trim()}\n` : "";
  const body = existing?.trim()
    ? `${toneLine}\n${instruction}Rewrite the post below. Keep what matters, and return only the new post.\n\n${existing.trim()}`
    : `${toneLine}\nWrite one post from this idea:\n\n${idea.trim()}`;
  return [
    { role: "system", content: DRAFT_SYSTEM },
    { role: "user", content: body },
  ];
}
