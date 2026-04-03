import { z } from "zod";
import { getAnthropic, getModel } from "../lib/anthropic.js";
import { mapPool } from "../lib/mapPool.js";
import type { ExtractedJournalist, WebArticle } from "../types.js";

function clean(s: string | undefined | null): string {
  return (s ?? "").toString().trim();
}

function outletFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host.endsWith("nytimes.com")) return "The New York Times";
    if (host.endsWith("wsj.com")) return "The Wall Street Journal";
    if (host.endsWith("ft.com")) return "Financial Times";
    if (host.endsWith("reuters.com")) return "Reuters";
    if (host.endsWith("axios.com")) return "Axios";
    if (host.endsWith("techcrunch.com")) return "TechCrunch";
    if (host.endsWith("theinformation.com")) return "The Information";
    if (host.endsWith("bloomberg.com")) return "Bloomberg";
    if (host.endsWith("forbes.com")) return "Forbes";
    if (host.endsWith("businessinsider.com")) return "Business Insider";
    if (host.endsWith("cnbc.com")) return "CNBC";
    if (host.endsWith("fintechfutures.com")) return "FinTech Futures";
    if (host.endsWith("washingtonpost.com")) return "The Washington Post";
    if (host.endsWith("bloomberglaw.com")) return "Bloomberg Law";
    return host;
  } catch {
    return "unknown";
  }
}

function normalizeName(name: string): string {
  return name
    .replace(/\s+/g, " ")
    .replace(/^By\s+/i, "")
    .trim();
}

/** Strip "Author", month tokens mistakenly glued to surname, etc. */
function stripTrailingBylineJunk(raw: string): string {
  let n = normalizeName(raw);
  n = n.replace(/\s+\bAuthor\b\s*$/i, "").trim();
  n = n.replace(/\s+\b(Senior|Staff)\s+Writer\b\s*$/i, "").trim();
  // "Mark WalkerMarch" -> "Mark Walker" if last segment looks like Month+rest
  n = n.replace(
    /(\s+[A-Z][a-z]+)(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:ember|uary|ch|il|e)?$/i,
    (_, first: string) => first.trim()
  );
  // Trailing standalone month
  n = n.replace(
    /\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December)\.?$/i,
    ""
  );
  return n.trim();
}

function looksLikeOrganization(name: string): boolean {
  const n = name.toLowerCase();
  const orgHints = [
    " bank",
    "bank ",
    " partners",
    " ventures",
    " venture ",
    " club",
    " university",
    " automation",
    " intelligence",
    " subscribe",
    "aisubscribe",
    " law ",
    " inc",
    " llc",
    " corp",
    " group", // "Oak HC" handled separately
    "foundation",
    "committee",
    "fifth third",
    "insight partners",
    "andreessen",
    "horowitz",
    "bloomberg law",
    "wp intelligence",
    "audacious ventures",
    "visionaries club",
  ];
  if (orgHints.some((h) => n.includes(h))) return true;
  if (/^oak\s+hc\b/i.test(name)) return true;
  if (/^ceo\s+/i.test(name)) return true;
  if (/\bautomation\.?\s*$/i.test(name)) return true;
  return false;
}

function looksLikePersonName(name: string): boolean {
  const n = stripTrailingBylineJunk(normalizeName(name));
  if (!n) return false;
  if (n.length < 4 || n.length > 60) return false;
  if (looksLikeOrganization(n)) return false;
  if (!/^[\p{L}][\p{L}\p{M}\p{Pd}'’. ]+$/u.test(n)) return false;
  const parts = n.split(" ").filter(Boolean);
  if (parts.length < 2) return false;
  const lower = n.toLowerCase();
  const bad = [
    "staff",
    "editor",
    "reporting",
    "newsletter",
    "team",
    " associated press",
    "ap news",
    "bloomberg ai",
    "martyn", // AI assistant name in some snippets
  ];
  if (bad.some((b) => lower.includes(b))) return false;
  // Reject "Firstname LastnameMarch" if still has glued month look
  if (/\w{3,}(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/i.test(parts[parts.length - 1] ?? "")) {
    const fixed = stripTrailingBylineJunk(n);
    if (fixed === n) return false;
  }
  return true;
}

/** Text before "By ..." suggests interviewee / attribution, not article byline */
function isFalseByAttributionContext(before: string): boolean {
  const b = before.toLowerCase();
  const badEndings = [
    "told ",
    "tells ",
    "said ",
    "says ",
    "according to ",
    "interview with ",
    "interviewed ",
    "spoke with ",
    "speaks with ",
    " cnbc's ",
    " cnbc’s ",
    " fox's ",
    " fox’s ",
    "funded by ",
    "led by ",
    "backed by ",
    "raised by ",
    "written by ", // often press release — still ambiguous; skip to reduce PR bylines
    "report by ",
    "statement by ",
  ];
  return badEndings.some((e) => b.endsWith(e) || b.includes(e));
}

/**
 * Real bylines usually appear at line start or right after title markdown — not mid-sentence.
 */
function tryExtractStrictByline(haystack: string): { name: string; evidence: string } | null {
  const t = clean(haystack);
  if (!t) return null;

  const patterns: RegExp[] = [
    /^\s*By\s+([A-Z][\p{L}\p{M}\p{Pd}'’.]+(?:\s+[A-Z][\p{L}\p{M}\p{Pd}'’.]+){1,4})(?=\s*[|•,\n]|\s*$)/u,
    /\n\s*By\s+([A-Z][\p{L}\p{M}\p{Pd}'’.]+(?:\s+[A-Z][\p{L}\p{M}\p{Pd}'’.]+){1,4})(?=\s*[|•,\n]|\s*$)/u,
    /#\s+[^\n]+\n+\s*By\s+([A-Z][\p{L}\p{M}\p{Pd}'’.]+(?:\s+[A-Z][\p{L}\p{M}\p{Pd}'’.]+){1,4})(?=\s*[|•,\n]|\s*$)/u,
    /\|\s*By\s+([A-Z][\p{L}\p{M}\p{Pd}'’.]+(?:\s+[A-Z][\p{L}\p{M}\p{Pd}'’.]+){1,4})(?=\s*[|•,\n]|\s*$)/u,
  ];

  for (const re of patterns) {
    const m = t.match(re);
    if (!m?.[1]) continue;
    const idx = m.index ?? 0;
    const before = t.slice(0, idx);
    if (isFalseByAttributionContext(before)) continue;

    let name = stripTrailingBylineJunk(m[1]);
    if (!looksLikePersonName(name)) continue;

    return { name, evidence: m[0].trim() };
  }

  return null;
}

/**
 * Forbes /sites/first-last/ only when slug is hyphenated (avoids inventing names from "conormurray").
 */
function tryForbesAuthorFromUrl(url: string): { name: string; evidence: string } | null {
  try {
    const u = new URL(url);
    if (!u.hostname.replace(/^www\./, "").endsWith("forbes.com")) return null;
    const m = u.pathname.match(/^\/sites\/([^/]+)\//);
    if (!m?.[1]) return null;
    const slug = m[1].toLowerCase();
    if (!/^[a-z][a-z-]{2,40}$/.test(slug) || !slug.includes("-")) return null;
    if (slug.includes("forbes")) return null;
    const parts = slug.split("-").filter((p) => p.length > 1);
    if (parts.length < 2) return null;
    const titleCase = (w: string) => w[0]!.toUpperCase() + w.slice(1).toLowerCase();
    const name = parts.map(titleCase).join(" ");
    if (!looksLikePersonName(name)) return null;
    const pathPrefix = `/sites/${m[1]}/`;
    return { name, evidence: `Author URL: ${u.origin}${pathPrefix}` };
  } catch {
    return null;
  }
}

function combinedArticleText(a: WebArticle): string {
  return `${a.title}\n${a.snippet}`;
}

function evidenceAppearsInArticle(evidence: string, a: WebArticle): boolean {
  const e = clean(evidence);
  if (!e) return false;
  const blob = combinedArticleText(a).toLowerCase();
  return blob.includes(e.toLowerCase());
}

/** Byline substring in title/snippet, or Forbes author URL line we derived from the same article URL */
function isValidEvidence(evidence: string, a: WebArticle): boolean {
  const e = clean(evidence);
  if (!e) return false;
  if (evidenceAppearsInArticle(e, a)) return true;
  if (/^Author URL:\s*/i.test(e)) {
    try {
      const articleUrl = new URL(a.url);
      const rest = e.replace(/^Author URL:\s*/i, "").trim();
      return (
        rest.includes(articleUrl.hostname) && articleUrl.pathname.includes("/sites/")
      );
    } catch {
      return false;
    }
  }
  return false;
}

const inferSchema = z.object({
  name: z.string().min(1),
  outlet: z.string().min(1),
  evidence: z.string().min(1),
  confident: z.boolean(),
});

const INFER_SYSTEM = `You are Beans. Identify the article's journalist (human author) and outlet using ONLY the provided title, url, and snippet.

Rules:
- DO NOT invent names. If there is no clear human author in title/snippet (and no Forbes /sites/author-slug/ in the URL), set confident=false.
- Do NOT treat interview subjects, CEOs quoted, company names, VC firms, "Bloomberg Automation", or newsletter products as the author.
- Evidence MUST be an exact copy-paste substring from the title or snippet (or the Forbes /sites/slug/ path from the URL if that is your only author signal).
- Output JSON only: {"name":"","outlet":"","evidence":"","confident":true|false}`;

async function inferAuthorWithAnthropic(a: WebArticle): Promise<{
  name: string;
  outlet: string;
  evidence: string;
} | null> {
  const anthropic = getAnthropic();
  const model = getModel();

  const msg = await anthropic.messages.create({
    model,
    max_tokens: 800,
    system: INFER_SYSTEM,
    messages: [
      {
        role: "user",
        content: JSON.stringify(
          {
            title: a.title,
            url: a.url,
            snippet: a.snippet,
            hintOutlet: outletFromUrl(a.url),
          },
          null,
          2
        ),
      },
    ],
  });

  const text = msg.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();

  const parsed = safeParseJson(text);
  const validated = inferSchema.safeParse(parsed);
  if (!validated.success) return null;
  if (!validated.data.confident) return null;

  const evidence = clean(validated.data.evidence);
  if (!isValidEvidence(evidence, a)) return null;

  const name = stripTrailingBylineJunk(normalizeName(validated.data.name));
  if (!looksLikePersonName(name)) return null;

  return {
    name,
    outlet: clean(validated.data.outlet) || outletFromUrl(a.url),
    evidence,
  };
}

function safeParseJson(raw: string): unknown {
  const s = raw.trim();
  const unfenced = s.startsWith("```")
    ? s.replace(/^```[^\n]*\n?/, "").replace(/\n```$/, "").trim()
    : s;
  try {
    return JSON.parse(unfenced) as unknown;
  } catch {
    const start = unfenced.indexOf("{");
    const end = unfenced.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1)) as unknown;
    }
    return null;
  }
}

export interface ExtractJournalistsOptions {
  allowModelFallback?: boolean;
}

function mergeArticleIntoMap(
  map: Map<string, ExtractedJournalist>,
  a: WebArticle,
  name: string,
  evidence: string,
  finalOutlet: string
): void {
  if (!name) return;
  if (finalOutlet === "unknown") return;
  if (!isValidEvidence(evidence, a)) return;

  const key = `${name.toLowerCase()}@@${finalOutlet.toLowerCase()}`;
  const existing = map.get(key);
  const ref = {
    title: a.title,
    url: a.url,
    date: a.date,
    outlet: finalOutlet,
  };

  if (!existing) {
    map.set(key, { name, outlet: finalOutlet, evidence, articles: [ref] });
  } else if (!existing.articles.some((x) => x.url.toLowerCase() === a.url.toLowerCase())) {
    existing.articles.push(ref);
  }
}

/**
 * Step 3: Extract journalists + outlet from each article.
 * Strict bylines first; Forbes slug from URL; then model with verified evidence.
 */
export async function extractJournalists(
  articles: WebArticle[],
  opts: ExtractJournalistsOptions = {}
): Promise<ExtractedJournalist[]> {
  const allowModelFallback = opts.allowModelFallback ?? true;
  const map = new Map<string, ExtractedJournalist>();
  const pendingInference: WebArticle[] = [];

  for (const a of articles) {
    const outlet = outletFromUrl(a.url);

    let name = "";
    let evidence = "";

    const fromSnippet = tryExtractStrictByline(a.snippet);
    const fromTitle = tryExtractStrictByline(a.title);
    if (fromSnippet) {
      name = fromSnippet.name;
      evidence = fromSnippet.evidence;
    } else if (fromTitle) {
      name = fromTitle.name;
      evidence = fromTitle.evidence;
    }

    if (!name) {
      const forbes = tryForbesAuthorFromUrl(a.url);
      if (forbes) {
        name = forbes.name;
        evidence = forbes.evidence;
      }
    }

    const finalOutlet = outlet;

    if (!name && allowModelFallback) {
      pendingInference.push(a);
      continue;
    }

    mergeArticleIntoMap(map, a, name, evidence, finalOutlet);
  }

  if (allowModelFallback && pendingInference.length > 0) {
    const inferred = await mapPool(pendingInference, 8, async (a) => {
      const outlet = outletFromUrl(a.url);
      const result = await inferAuthorWithAnthropic(a);
      return { a, outlet, result };
    });

    for (const { a, outlet, result } of inferred) {
      if (!result) continue;
      const name = result.name;
      const evidence = result.evidence;
      const finalOutlet = result.outlet || outlet;
      mergeArticleIntoMap(map, a, name, evidence, finalOutlet);
    }
  }

  return [...map.values()]
    .map((j) => ({ ...j, articles: j.articles.slice(0, 5) }))
    .sort((a, b) => b.articles.length - a.articles.length);
}
