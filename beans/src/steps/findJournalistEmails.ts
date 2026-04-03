import { z } from "zod";
import { getAnthropic, getModel } from "../lib/anthropic.js";
import { mapPool } from "../lib/mapPool.js";
import { tavilySearch } from "../lib/tavily.js";
import type { RankedJournalist } from "../types.js";

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const JUNK =
  /noreply|no-reply|donotreply|newsletter|privacy|dmca|^ads@|^sales@|^hello@/i;

const pickSchema = z.object({
  email: z.union([z.string().email(), z.null()]),
});

function textFromResults(resp: {
  results?: { title?: string; content?: string; url?: string }[];
}): string {
  const items = resp.results ?? [];
  return items
    .map((i) => `${i.title ?? ""} ${i.content ?? ""} ${i.url ?? ""}`)
    .join("\n");
}

function extractEmails(text: string): string[] {
  const m = text.match(EMAIL_RE) || [];
  return [...new Set(m.map((e) => e.trim()))].filter(
    (e) => !JUNK.test(e) && e.length < 120
  );
}

function articleDomain(j: RankedJournalist): string {
  const url = j.articles[0]?.url;
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function domainScore(email: string, domain: string): number {
  if (!domain) return 0;
  const at = email.split("@")[1]?.toLowerCase() ?? "";
  if (at === domain) return 100;
  const parts = domain.split(".");
  const base = parts.length >= 2 ? parts.slice(-2).join(".") : domain;
  if (at === base || at.endsWith("." + base)) return 90;
  return at.includes(parts[0] ?? "") ? 40 : 0;
}

function bestByHeuristic(
  candidates: string[],
  j: RankedJournalist
): string | undefined {
  if (candidates.length === 0) return undefined;
  const dom = articleDomain(j);
  const sorted = [...candidates].sort(
    (a, b) => domainScore(b, dom) - domainScore(a, dom)
  );
  const top = sorted[0];
  if (domainScore(top, dom) >= 90) return top;
  if (sorted.length === 1 && domainScore(top, dom) >= 40) return top;
  return undefined;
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

async function pickEmailWithModel(
  j: RankedJournalist,
  candidates: string[],
  context: string
): Promise<string | undefined> {
  const anthropic = getAnthropic();
  const model = getModel();
  const msg = await anthropic.messages.create({
    model,
    max_tokens: 200,
    system: `You choose one work email for PR outreach to this journalist, or null.
You MUST return exactly one of the candidate strings (verbatim) or null if none clearly belong to this named person at this outlet.
Never invent an address. Output JSON only: {"email": string | null}`,
    messages: [
      {
        role: "user",
        content: JSON.stringify(
          {
            name: j.name,
            outlet: j.outlet,
            candidates,
            context: context.slice(0, 12_000),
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
  const v = pickSchema.safeParse(parsed);
  if (!v.success || v.data.email === null) return undefined;
  const e = v.data.email.trim();
  if (candidates.includes(e)) return e;
  const lower = e.toLowerCase();
  return candidates.find((c) => c.toLowerCase() === lower);
}

async function enrichOne(j: RankedJournalist): Promise<RankedJournalist> {
  const q1 = `"${j.name}" ${j.outlet} email`;
  const q2 = `"${j.name}" journalist contact email`;
  const [r1, r2] = await Promise.all([tavilySearch(q1), tavilySearch(q2)]);
  let blob = textFromResults(r1) + "\n" + textFromResults(r2);
  let candidates = extractEmails(blob);

  if (candidates.length < 3) {
    const r3 = await tavilySearch(`${j.name} ${j.outlet} email contact`);
    blob += "\n" + textFromResults(r3);
    candidates = [...new Set([...candidates, ...extractEmails(blob)])];
  }

  const uniq = [...new Set(candidates)];
  const quick = bestByHeuristic(uniq, j);
  if (quick) return { ...j, email: quick };

  if (uniq.length === 0) return { ...j };

  const picked = await pickEmailWithModel(j, uniq, blob);
  if (picked) return { ...j, email: picked };
  return { ...j };
}

/**
 * Web search (Tavily) + regex + optional LLM disambiguation to attach a best-guess email.
 * Public web only — always verify before sending.
 */
export async function findJournalistEmails(
  journalists: RankedJournalist[]
): Promise<RankedJournalist[]> {
  if (journalists.length === 0) return [];
  return mapPool(journalists, 4, (row) => enrichOne(row));
}
