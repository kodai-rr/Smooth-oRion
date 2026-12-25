import type { TranslateLang } from "./live-translation/languages";

const SCRIPT_LANG: { test: RegExp; lang: TranslateLang }[] = [
  { test: /[\u3040-\u30ff]/, lang: "ja" },
  { test: /[\uac00-\ud7af]/, lang: "ko" },
  { test: /[\u4e00-\u9fff]/, lang: "zh" },
  { test: /[\u0900-\u097f]/, lang: "hi" },
  { test: /[\u0980-\u09ff]/, lang: "bn" },
  { test: /[\u0b80-\u0bff]/, lang: "ta" },
  { test: /[\u0e00-\u0e7f]/, lang: "th" },
  { test: /[\u0590-\u05ff]/, lang: "he" },
  { test: /[\u0370-\u03ff]/, lang: "el" },
];

const LATIN_MARK: { test: RegExp; lang: TranslateLang }[] = [
  { test: /[ñ¿¡]/i, lang: "es" },
  { test: /[ãõ]/i, lang: "pt" },
  { test: /ß/, lang: "de" },
  { test: /[ăâîșț]/i, lang: "ro" },
  { test: /[ğıİş]/, lang: "tr" },
  { test: /[ąćęłńśźż]/i, lang: "pl" },
  { test: /[ơưđ]|[ảãạấầẩẫậắằẳẵặếềểễệốồổỗộớờởỡợứừửữự]/i, lang: "vi" },
];

const LATIN_WORDS: { lang: TranslateLang; words: string[] }[] = [
  { lang: "en", words: ["the", "and", "is", "are", "you", "this", "that", "with", "for", "from", "have", "not", "was", "were", "what", "when", "your", "they", "hello", "thanks", "please", "today", "closed", "good", "markets"] },
  { lang: "fil", words: ["ang", "mga", "nang", "ako", "ikaw", "hindi", "kumusta", "salamat", "po", "naman", "talaga", "kasi", "pwede", "bakit", "paano", "saan", "kailan", "kayo", "natin", "ninyo"] },
  { lang: "es", words: ["el", "los", "las", "una", "por", "para", "como", "pero", "hola", "gracias", "usted", "porque", "tambien", "también", "qué", "cómo"] },
  { lang: "fr", words: ["les", "une", "des", "est", "pas", "pour", "dans", "avec", "bonjour", "merci", "vous", "nous", "pourquoi", "comment"] },
  { lang: "de", words: ["der", "die", "das", "und", "ist", "nicht", "ich", "sie", "ein", "eine", "mit", "auf", "danke", "bitte", "warum"] },
  { lang: "nl", words: ["het", "een", "van", "niet", "voor", "met", "zijn", "dank", "alsjeblieft", "waarom", "hoe"] },
  { lang: "it", words: ["che", "non", "per", "sono", "come", "ciao", "grazie", "perché", "perche", "questo", "della"] },
  { lang: "pt", words: ["não", "nao", "uma", "para", "com", "você", "voce", "obrigado", "obrigada", "olá", "ola", "porque"] },
  { lang: "id", words: ["yang", "dan", "tidak", "untuk", "dengan", "ini", "itu", "saya", "anda", "terima", "kasih", "apa", "bagaimana"] },
  { lang: "ms", words: ["yang", "dan", "tidak", "untuk", "dengan", "ini", "itu", "saya", "anda", "terima", "kasih", "apa", "bagaimana", "awak"] },
  { lang: "pl", words: ["nie", "jest", "się", "sie", "czy", "dziękuję", "dziekuje", "proszę", "prosze", "dlaczego"] },
  { lang: "ro", words: ["și", "este", "nu", "pentru", "mulțumesc", "multumesc", "salut", "cum"] },
  { lang: "sw", words: ["habari", "asante", "sana", "ndiyo", "hapana", "tafadhali", "jambo", "karibu", "mambo", "vipi", "hali", "gani", "leo", "niaje", "sawa", "niko", "uko", "yako", "yangu", "kwako", "rafiki", "chakula", "maji", "asubuhi", "jioni", "usiku", "kwaheri", "samahani", "pole", "nzuri", "mbaya", "kazi", "nyumba", "shule", "pesa", "soko", "unaendeleaje", "mzima", "salama", "naomba", "wapi", "lini", "nani", "nini"] },
  { lang: "tr", words: ["bir", "ve", "bu", "için", "icin", "değil", "degil", "merhaba", "teşekkür", "tesekkur", "nasıl", "nasil"] },
  { lang: "vi", words: ["không", "khong", "của", "cua", "và", "cho", "xin", "chào", "chao", "cảm", "cam", "ơn", "toi", "tôi"] },
];

function wordsOf(text: string) {
  return text.toLowerCase().match(/[a-zà-ÿāăąćĉċčďđēĕėęěĝğġģĥħĩīĭįıĵķĺļľŀłńņňŉŋōŏőœŕŗřśŝşšţťŧũūŭůűųŵŷźżž]+/gi) || [];
}

function latinScore(text: string) {
  const words = wordsOf(text);
  const scores = new Map<TranslateLang, number>();
  for (const row of LATIN_WORDS) {
    let score = 0;
    for (const word of words) {
      if (row.words.includes(word)) score += word.length > 3 ? 2 : 1;
    }
    if (score) scores.set(row.lang, score);
  }
  let best: TranslateLang | "" = "";
  let bestScore = 0;
  let tied = false;
  for (const [lang, score] of scores) {
    if (score > bestScore) {
      best = lang;
      bestScore = score;
      tied = false;
    } else if (score === bestScore) {
      tied = true;
    }
  }
  if (!best || tied || bestScore < 1) return "";
  return best;
}

export function detectSourceLang(text: string): TranslateLang | "" {
  const sample = text.trim();
  if (!sample) return "";
  if (/[\u0600-\u06ff]/.test(sample)) {
    if (/[ٹڈڑںے]/u.test(sample)) return "ur";
    if (/[پچژگ]/u.test(sample)) return "fa";
    return "ar";
  }
  if (/[\u0400-\u04ff]/.test(sample)) return /[іїєґ]/iu.test(sample) ? "uk" : "ru";
  for (const row of SCRIPT_LANG) {
    if (row.test.test(sample)) return row.lang;
  }
  for (const row of LATIN_MARK) {
    if (row.test.test(sample)) return row.lang;
  }
  const scored = latinScore(sample);
  if (scored) return scored;
  return "";
}

export function guessSourceLang(text: string, fallback: TranslateLang): TranslateLang {
  return detectSourceLang(text) || fallback;
}

export function sourceForTranslate(text: string, picked: TranslateLang, target: TranslateLang): TranslateLang {
  const detected = detectSourceLang(text);
  if (detected && detected !== target) return detected;
  if (picked && picked !== target) return picked;
  if (!detected && target !== "en" && /[a-z]/i.test(text)) return "en";
  return detected || picked || "en";
}
