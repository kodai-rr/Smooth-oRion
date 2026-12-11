// SPDX-License-Identifier: Apache-2.0

export function normalizeSpeech(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
}

export function subtitleLines(value: string, width = 42) {
  const words = value.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function spokenCaption(value: string) {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const letters = cleaned.replace(/[^\p{L}]/gu, "");
  const upper = letters.replace(/[^\p{Lu}]/gu, "");
  const sentence = letters && upper.length / letters.length > 0.8
    ? cleaned.toLowerCase().replace(/(^\p{L}|[.!?]\s+\p{L})/gu, (part) => part.toUpperCase())
    : cleaned;
  return subtitleLines(sentence).join("\n");
}

export class OrderedTranslations {
  private chain: Promise<void> = Promise.resolve();
  private cache = new Map<string, string>();
  private seen = new Set<string>();

  private readonly limit: number;

  constructor(limit = 80) {
    this.limit = limit;
  }

  remember(id: string) {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    if (this.seen.size > this.limit) {
      const first = this.seen.values().next().value;
      if (first) this.seen.delete(first);
    }
    return true;
  }

  cached(key: string) {
    return this.cache.get(key) || "";
  }

  store(key: string, value: string) {
    this.cache.set(key, value);
    if (this.cache.size > this.limit) {
      const first = this.cache.keys().next().value;
      if (first) this.cache.delete(first);
    }
  }

  enqueue<T>(job: () => Promise<T>) {
    const run = this.chain.then(job, job);
    this.chain = run.then(() => undefined, () => undefined);
    return run;
  }
}
