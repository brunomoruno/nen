import { z } from "zod";
import { getAnthropic, getModel } from "../lib/anthropic.js";
import type {
  JournalistFinderInput,
  JournalistFinderOutput,
  JournalistProfile,
  RankedJournalist,
} from "../types.js";

const rankItemSchema = z.object({
  name: z.string().min(1),
  outlet: z.string().min(1),
  relevanceScore: z.number().int().min(1).max(10),
  whyRelevant: z.string().min(1).max(300),
});

const rankSchema = z.object({
  rankings: z.array(rankItemSchema).min(1),
});

const baseSystem = `You are Beans, Journalist Finder.

You will rank journalists for pitching based on:
- topic match to the company + launch angle
- recency (based on the provided article dates)
- consistency of coverage (how well the attached articles fit a coherent beat)

Rules:
- Use ONLY the provided journalist profiles and their articles.
- Do NOT add new journalists.
- Scores are 1–10 integers. Use 7–10 only for strong, pitch-worthy fits; 1–6 for weak or tangential matches.
- You MUST include exactly one ranking object per candidate (same people as in the request—no omissions, no duplicates).
- Output JSON only: {"rankings":[{"name":"","outlet":"","relevanceScore":9,"whyRelevant":"..."}]}`;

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
    if (start >= 0 && end > start) return JSON.parse(unfenced.slice(start, end + 1)) as unknown;
    return null;
  }
}

function keyOf(name: string, outlet: string): string {
  return `${name.toLowerCase()}@@${outlet.toLowerCase()}`;
}

export async function rankJournalists(
  input: JournalistFinderInput,
  profiles: JournalistProfile[],
  opts: { minScore?: number; maxResults?: number } = {}
): Promise<JournalistFinderOutput> {
  const minScore = Math.min(10, Math.max(1, opts.minScore ?? 7));
  const maxResults = Math.min(15, Math.max(1, opts.maxResults ?? 15));
  if (profiles.length === 0) return { journalists: [] };

  const anthropic = getAnthropic();
  const model = getModel();

  const payload = {
    companyDescription: input.companyDescription,
    launchAngle: input.launchAngle,
    candidates: profiles.map((p) => ({
      name: p.name,
      outlet: p.outlet,
      beat: p.beat,
      knownFor: p.knownFor,
      articles: p.articles.map((a) => ({
        title: a.title,
        outlet: a.outlet,
        date: a.date,
        url: a.url,
      })),
    })),
    instruction: `There are ${profiles.length} candidates. Include every one in rankings with a relevanceScore. After scoring, only scores of ${minScore}–10 count as "top tier" for this product.`,
  };

  const msg = await anthropic.messages.create({
    model,
    max_tokens: Math.min(4096, 180 * profiles.length + 400),
    system: baseSystem,
    messages: [
      {
        role: "user",
        content: JSON.stringify(payload, null, 2),
      },
    ],
  });

  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
  const parsed = safeParseJson(text);
  const validated = rankSchema.safeParse(parsed);
  if (!validated.success) {
    return { journalists: [] };
  }

  const byKey = new Map<string, JournalistProfile>();
  for (const p of profiles) byKey.set(keyOf(p.name, p.outlet), p);

  const rows = [...validated.data.rankings];
  const seenKeys = new Set(rows.map((r) => keyOf(r.name, r.outlet)));
  for (const p of profiles) {
    const k = keyOf(p.name, p.outlet);
    if (!seenKeys.has(k)) {
      seenKeys.add(k);
      rows.push({
        name: p.name,
        outlet: p.outlet,
        relevanceScore: 4,
        whyRelevant: p.whyRelevant.slice(0, 300),
      });
    }
  }

  const ranked: RankedJournalist[] = [];
  for (const r of rows) {
    const p = byKey.get(keyOf(r.name, r.outlet));
    if (!p) continue;
    ranked.push({
      ...p,
      relevanceScore: r.relevanceScore,
      whyRelevant: r.whyRelevant || p.whyRelevant,
    });
  }

  ranked.sort((a, b) => b.relevanceScore - a.relevanceScore);
  const filtered = ranked.filter((j) => j.relevanceScore >= minScore);
  return { journalists: filtered.slice(0, maxResults) };
}

