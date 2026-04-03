import { z } from "zod";
import { getAnthropic, getModel } from "../lib/anthropic.js";
import { mapPool } from "../lib/mapPool.js";
import type {
  ExtractedJournalist,
  JournalistProfile,
  JournalistFinderInput,
} from "../types.js";

const profileSchema = z.object({
  beat: z.string().min(1).max(80),
  knownFor: z.array(z.string().min(3).max(160)).min(1).max(4),
  whyRelevant: z.string().min(1).max(300),
});

const SYSTEM = `You are Beans, Journalist Finder.

You will receive:
- Company description
- Launch angle
- A single journalist with 1–5 article references (title + outlet + date + url)

Task:
- Infer the journalist's beat (what they cover) from ONLY those articles.
- Summarize what they are known for RECENTLY, based ONLY on patterns across those articles.
- Explain why they are relevant to the launch angle, grounded in those articles.

Rules:
- Do NOT invent facts not supported by the provided articles.
- If the articles do not show a clear beat, keep beat broad but accurate.
- If only 1 article is provided, knownFor MUST be phrased cautiously as \"Recently covered ...\" (do not imply a pattern).
- Output JSON only: {"beat":"...","knownFor":["..."],"whyRelevant":"..."}`; 

function journalistPayload(input: JournalistFinderInput, j: ExtractedJournalist): unknown {
  return {
    companyDescription: input.companyDescription,
    launchAngle: input.launchAngle,
    journalist: {
      name: j.name,
      outlet: j.outlet,
      articles: j.articles.map((a) => ({
        title: a.title,
        outlet: a.outlet,
        date: a.date,
        url: a.url,
      })),
    },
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
    if (start >= 0 && end > start) return JSON.parse(unfenced.slice(start, end + 1)) as unknown;
    return null;
  }
}

export async function buildJournalistProfiles(
  input: JournalistFinderInput,
  journalists: ExtractedJournalist[],
  opts: { minArticles?: number } = {}
): Promise<JournalistProfile[]> {
  const anthropic = getAnthropic();
  const model = getModel();
  const minArticles = Math.max(1, Math.min(opts.minArticles ?? 1, 2));

  const candidates = journalists.filter((j) => j.articles.length >= minArticles);

  const profiles = await mapPool(candidates, 6, async (j) => {
    const msg = await anthropic.messages.create({
      model,
      max_tokens: 900,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: JSON.stringify(journalistPayload(input, j), null, 2),
        },
      ],
    });

    const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    const parsed = safeParseJson(text);
    const validated = profileSchema.safeParse(parsed);

    if (!validated.success) {
      return null;
    }

    return {
      name: j.name,
      outlet: j.outlet,
      beat: validated.data.beat,
      knownFor: validated.data.knownFor,
      whyRelevant: validated.data.whyRelevant,
      articles: j.articles.slice(0, 5),
    } satisfies JournalistProfile;
  });

  return profiles.filter((p): p is JournalistProfile => p !== null);
}

