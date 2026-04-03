import { z } from "zod";
import { getAnthropic, getModel } from "../lib/anthropic.js";
import type { GeneratedQueriesResult, JournalistFinderInput } from "../types.js";

const responseSchema = z.object({
  queries: z.array(z.string().min(3)).min(8).max(12),
});

const SYSTEM = `You are Beans, the Journalist Finder assistant.

Your job is to turn a company description and a launch angle into 8–12 web search queries optimized for Tavily (or similar search APIs).

Rules:
- Each query must help find real journalists who write about this space AND their recent articles (bylines, topic + outlet, reporter name + sector, etc.).
- Vary query shape: reporter names are unknown, so mix outlet + topic, "journalist" + niche, beat keywords, and recent-news phrasing.
- Be specific to the company domain and launch angle; avoid generic fluff.
- Prefer queries that surface multiple recent articles by the same journalist (e.g., use outlet + beat + \"by\" / \"author\" / \"reporter\" / \"writes about\").
- Avoid irrelevant verticals (sports, entertainment) unless the company clearly fits them.
- Do not include instructions to the user—only search strings.
- Output MUST be valid JSON only, no markdown, no commentary.`;

function buildUserPayload(input: JournalistFinderInput): string {
  return `Company description:
${input.companyDescription.trim()}

Launch angle:
${input.launchAngle.trim()}

Return a JSON object with this exact shape:
{"queries":["query1","query2",...]}

There must be between 8 and 12 queries inclusive.`;
}

/**
 * Step 1: Use Anthropic (Beans) to produce 8–12 Tavily-oriented search queries.
 */
export async function generateSearchQueries(
  input: JournalistFinderInput
): Promise<GeneratedQueriesResult> {
  const anthropic = getAnthropic();
  const model = getModel();

  const message = await anthropic.messages.create({
    model,
    max_tokens: 2048,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: buildUserPayload(input),
      },
    ],
  });

  const text = message.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();

  const parsed = parseJsonObject(text);
  const validated = responseSchema.safeParse(parsed);

  if (!validated.success) {
    throw new Error(
      `Beans query generation: invalid JSON shape — ${validated.error.message}\nRaw: ${text.slice(0, 800)}`
    );
  }

  const unique = dedupeQueries(validated.data.queries);
  if (unique.length < 8) {
    throw new Error(
      `Beans query generation: need 8–12 unique queries, got ${unique.length}`
    );
  }

  return { queries: unique.slice(0, 12) };
}

function parseJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const unfenced = stripMarkdownFence(trimmed);
  try {
    return JSON.parse(unfenced) as unknown;
  } catch {
    const start = unfenced.indexOf("{");
    const end = unfenced.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1)) as unknown;
    }
    throw new Error("Beans: could not parse JSON from model response");
  }
}

function stripMarkdownFence(s: string): string {
  if (!s.startsWith("```")) return s;
  const lines = s.split("\n");
  if (lines.length < 2) return s;
  const inner = lines.slice(1);
  if (inner.length && inner[inner.length - 1].trim() === "```") {
    inner.pop();
  }
  return inner.join("\n").trim();
}

function dedupeQueries(queries: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const q of queries) {
    const key = q.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(q.trim());
  }
  return out;
}
