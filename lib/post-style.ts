export const POST_FONTS = ["sans", "serif", "mono"] as const;

export type PostFont = (typeof POST_FONTS)[number];

export type PostStyle = {
  italic: boolean;
  font: PostFont;
};

const STYLE = /^\[style:([^\]]+)\]\s*/i;

export function readPostStyle(text: string): PostStyle & { text: string } {
  const clean = text.replace(/\s+/g, " ").trim();
  const match = clean.match(STYLE);
  if (!match) return { italic: false, font: "sans", text: clean };
  const parts = match[1].toLowerCase().split(",").map((part) => part.trim()).filter(Boolean);
  const font = POST_FONTS.find((item) => parts.includes(item)) || "sans";
  return {
    italic: parts.includes("italic"),
    font,
    text: clean.slice(match[0].length).trim(),
  };
}

export function packPostStyle(text: string, style: PostStyle) {
  const body = text.replace(/\s+/g, " ").trim();
  const parts = [style.italic ? "italic" : "", style.font !== "sans" ? style.font : ""].filter(Boolean);
  return parts.length ? `[style:${parts.join(",")}] ${body}` : body;
}

export function postFontStack(font: PostFont) {
  if (font === "serif") return '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
  if (font === "mono") return 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
  return "var(--sans)";
}
