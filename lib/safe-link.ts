const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|mc_eid|mc_cid|igshid|si|ref|ref_src|ref_url|spm|scm|yclid|twclid|li_fat_id|vero_id|oly_anon_id|oly_enc_id|_hsenc|_hsmi|mkt_tok|wickedid|ncid|sr_share|fb_action_ids|fb_action_types|action_object_map|action_type_map|action_ref_map)$/i;

export type LinkScan = {
  href: string;
  domain: string;
  cleaned: boolean;
  level: "safe" | "caution" | "unsafe";
  findings: string[];
  advice: string[];
};

function lookalike(host: string) {
  return /[^\u0000-\u007f]/.test(host) || host.includes("xn--");
}

export function stripTracking(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    const kept = [...url.searchParams.keys()].filter((key) => !TRACKING.test(key));
    const next = new URL(url.origin + url.pathname);
    for (const key of kept) {
      for (const item of url.searchParams.getAll(key)) next.searchParams.append(key, item);
    }
    next.hash = url.hash;
    return next.toString();
  } catch {
    return "";
  }
}

export function stripTrackingInText(text: string) {
  return text.replace(/https?:\/\/[^\s<>"']+/gi, (match) => {
    const trimmed = match.replace(/[),.;]+$/, "");
    const tail = match.slice(trimmed.length);
    return `${stripTracking(trimmed) || trimmed}${tail}`;
  });
}

export function scanLink(value: string): LinkScan {
  const cleanedHref = stripTracking(value);
  const href = cleanedHref || value;
  const findings: string[] = [];
  const advice = [
    "Check that the site name matches the place you meant to open.",
    "If you are unsure, type the known address yourself instead of opening this link.",
    "Do not enter passwords, keys, or payment details from a chat link.",
  ];
  let domain = "";
  let level: LinkScan["level"] = "safe";
  try {
    const original = new URL(value);
    if (original.username || original.password) {
      findings.push("This link hides a name or password in the address.");
      level = "unsafe";
    }
    const url = new URL(href);
    domain = url.hostname;
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      findings.push("This is not a normal web link.");
      level = "unsafe";
    }
    if (url.protocol === "http:") {
      findings.push("This link is not encrypted.");
      if (level !== "unsafe") level = "caution";
    }
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname) || url.hostname.includes(":")) {
      findings.push("This link uses a raw network address instead of a site name.");
      if (level !== "unsafe") level = "caution";
    }
    if (lookalike(url.hostname)) {
      findings.push("This site name uses lookalike or encoded characters.");
      level = "unsafe";
    }
    if (url.port && url.port !== "80" && url.port !== "443") {
      findings.push("This link uses an unusual port.");
      level = level === "unsafe" ? "unsafe" : "caution";
    }
    if (href.length > 300) {
      findings.push("This address is unusually long.");
      level = level === "unsafe" ? "unsafe" : "caution";
    }
    if (cleanedHref && cleanedHref !== value) findings.push("Tracking tags were removed from this link.");
  } catch {
    findings.push("This address could not be read.");
    level = "unsafe";
  }
  if (level === "unsafe") advice.unshift("Do not open this link until you can confirm it is safe.");
  else if (level === "caution") advice.unshift("Check this link carefully before opening it.");
  else advice.unshift("The scanner found no tracking or disguise in this address. Still check that it is safe before opening.");
  return {
    href,
    domain,
    cleaned: Boolean(cleanedHref && cleanedHref !== value),
    level,
    findings,
    advice,
  };
}
