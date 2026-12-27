export type ChatTurn = { role: "user" | "assistant"; content: string };

const DESK_KEY = "smooth-orion-desk-chat";

export function loadDeskChat(): ChatTurn[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(DESK_KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as { role?: unknown; content?: unknown };
      if ((row.role !== "user" && row.role !== "assistant") || typeof row.content !== "string") return [];
      const content = row.content.trim();
      if (!content) return [];
      const role: ChatTurn["role"] = row.role;
      return [{ role, content: content.slice(0, 8000) }];
    }).slice(-30);
  } catch {
    return [];
  }
}

export function saveDeskChat(turns: ChatTurn[]) {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(DESK_KEY, JSON.stringify(turns.slice(-30)));
}

export async function readChatStream(response: Response, onDelta: (text: string) => void) {
  if (!response.body) throw new Error("The model returned an empty stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let assembled = "";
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
        const json = JSON.parse(data) as { delta?: string; error?: string; done?: boolean };
        if (json.error) throw new Error(json.error);
        if (json.delta) {
          assembled += json.delta;
          onDelta(assembled);
        }
      } catch (error) {
        if (error instanceof SyntaxError) continue;
        throw error;
      }
    }
  }
  return assembled;
}
