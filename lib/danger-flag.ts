export type DangerTag =
  | "phishing activity"
  | "malware"
  | "suspicious shortener"
  | "lookalike domain"
  | "unsafe link";

export type DangerFlag = {
  tag: DangerTag;
  meaning: string;
  why: string;
  links: string[];
};

const TAG_MEANING: Record<DangerTag, string> = {
  "phishing activity": "This tag means a link looks like a fake sign-in or account page. Those pages try to collect passwords, codes, or payment details.",
  malware: "This tag means a link points at a program, installer, or file type often used to deliver harmful software.",
  "suspicious shortener": "This tag means a shortened link hides the real destination. The visible address does not show which site will open.",
  "lookalike domain": "This tag means a site name uses encoded, mixed, or swapped characters so it can imitate a familiar name.",
  "unsafe link": "This tag means a link hides a name or password, uses a raw network address, or is not a normal web address.",
};

const SHORTENERS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "cutt.ly",
  "rb.gy", "shorturl.at", "tiny.cc", "v.gd", "rebrand.ly", "s.id", "lnkd.in", "trib.al",
]);

const OFFICIAL = new Set([
  "paypal.com", "apple.com", "google.com", "microsoft.com", "amazon.com", "facebook.com",
  "instagram.com", "whatsapp.com", "netflix.com", "github.com", "dropbox.com", "icloud.com",
  "outlook.com", "office.com", "live.com", "coinbase.com", "binance.com", "chase.com",
  "wellsfargo.com", "example.com",
]);

const BRANDS = [
  "paypal", "apple", "google", "microsoft", "amazon", "facebook", "instagram", "whatsapp",
  "netflix", "github", "dropbox", "icloud", "outlook", "coinbase", "binance", "metamask",
  "chase", "wellsfargo",
];

const MALWARE_EXT = /\.(exe|scr|bat|cmd|com|pif|msi|apk|dmg|pkg|jar|vbs|ps1|iso|img|cab|dll)(?:$|[?#])/i;
const PHISH_PATH = /(login|log-in|signin|sign-in|verify|verification|password|passwd|wallet|seed|recover|unlock|confirm[-_]?account|update[-_]?billing|secure[-_]?login)/i;
const LINK = /https?:\/\/[^\s<>"']+/gi;

function hostOf(value: string) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function registrable(host: string) {
  const parts = host.split(".").filter(Boolean);
  if (parts.length <= 2) return host;
  const last = parts[parts.length - 1];
  const second = parts[parts.length - 2];
  if (last.length === 2 && second.length <= 3 && parts.length >= 3) return parts.slice(-3).join(".");
  return parts.slice(-2).join(".");
}

function officialHost(host: string) {
  const base = registrable(host);
  return OFFICIAL.has(base) || OFFICIAL.has(host);
}

function brandForms(brand: string) {
  const forms = new Set([brand]);
  const swaps: [RegExp, string][] = [[/o/g, "0"], [/l/g, "1"], [/i/g, "1"], [/e/g, "3"], [/a/g, "4"]];
  for (const [pattern, digit] of swaps) {
    for (const form of [...forms]) forms.add(form.replace(pattern, digit));
  }
  forms.delete(brand);
  return [...forms];
}

function lookalikeHost(host: string) {
  if (/[^\u0000-\u007f]/.test(host) || host.includes("xn--")) return true;
  const compact = host.replace(/[^a-z0-9]/g, "");
  return BRANDS.some((brand) => brandForms(brand).some((form) => compact.includes(form)));
}

function brandImpersonation(host: string) {
  if (officialHost(host)) return "";
  const compact = host.replace(/[^a-z0-9]/g, "");
  return BRANDS.find((brand) => compact.includes(brand) || brandForms(brand).some((form) => compact.includes(form))) || "";
}

function collectLinks(text: string) {
  const found: string[] = [];
  for (const match of text.match(LINK) || []) {
    const raw = match.replace(/[),.;]+$/, "");
    if (!found.includes(raw)) found.push(raw);
  }
  return found;
}

function addFlag(flags: Map<DangerTag, { links: string[]; reasons: string[] }>, tag: DangerTag, link: string, reason: string) {
  const current = flags.get(tag) || { links: [], reasons: [] };
  if (!current.links.includes(link)) current.links.push(link);
  if (!current.reasons.includes(reason)) current.reasons.push(reason);
  flags.set(tag, current);
}

export function flagDangerousPost(text: string): DangerFlag[] {
  const flags = new Map<DangerTag, { links: string[]; reasons: string[] }>();
  for (const link of collectLinks(text)) {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      addFlag(flags, "unsafe link", link, "The address could not be read as a normal web link.");
      continue;
    }
    const host = url.hostname.toLowerCase();
    if (url.username || url.password) {
      addFlag(flags, "unsafe link", link, "The address hides a name or password before the site name.");
      addFlag(flags, "phishing activity", link, "A hidden name or password in the address is a common phishing disguise.");
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      addFlag(flags, "unsafe link", link, "This is not a normal http or https web link.");
    }
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
      addFlag(flags, "unsafe link", link, "The link uses a raw network address instead of a site name.");
    }
    if (SHORTENERS.has(host) || SHORTENERS.has(registrable(host))) {
      addFlag(flags, "suspicious shortener", link, `${host} is a link shortener, so the real destination is hidden.`);
    }
    if (lookalikeHost(host)) {
      addFlag(flags, "lookalike domain", link, `${host} uses encoded, mixed, or swapped characters that can imitate another name.`);
    }
    const brand = brandImpersonation(host);
    if (brand) {
      addFlag(flags, "phishing activity", link, `${host} uses the name ${brand} but is not that service's own site.`);
    }
    if (!officialHost(host) && PHISH_PATH.test(`${url.pathname} ${url.search}`)) {
      addFlag(flags, "phishing activity", link, `${host} asks for a login, verification, or account step on a site that is not a known official service.`);
    }
    if (MALWARE_EXT.test(`${url.pathname}${url.search}`)) {
      addFlag(flags, "malware", link, `${host} points at a program or installer file type.`);
    }
  }
  return [...flags.entries()].map(([tag, item]) => ({
    tag,
    meaning: TAG_MEANING[tag],
    why: `${item.reasons.join(" ")} Flagged ${item.links.length === 1 ? "link" : "links"}: ${item.links.join(", ")}.`,
    links: item.links,
  }));
}

export function dangerTagsForPost(text: string, own: boolean) {
  if (own) return [];
  return flagDangerousPost(text);
}
