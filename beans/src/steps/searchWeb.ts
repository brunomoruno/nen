import { mapPool } from "../lib/mapPool.js";
import { tavilySearch } from "../lib/tavily.js";
import type { GeneratedQueriesResult, WebArticle } from "../types.js";

function clean(s: string | undefined | null): string {
  return (s ?? "").toString().trim();
}

function normalizeDate(s: string | undefined): string | undefined {
  const v = clean(s);
  if (!v) return undefined;
  // Tavily often returns ISO-like strings already; if not, keep raw.
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toISOString();
}

function shouldSkipUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    const path = u.pathname.toLowerCase();

    const blockedHosts = [
      "facebook.com",
      "x.com",
      "twitter.com",
      "instagram.com",
      "tiktok.com",
      "foxsports.com",
    ];
    if (blockedHosts.includes(host)) return true;

    // Common low-signal / off-topic aggregators for our use case
    if (host.endsWith("substack.com")) return true;

    // Sports odds/play-by-play/etc.
    if (path.includes("/soccer/") || path.includes("/odds") || path.includes("boxscore")) {
      return true;
    }

    return false;
  } catch {
    return true;
  }
}

/**
 * Step 2: Search the web for each query and collect candidate articles.
 */
export async function searchWeb(
  queriesResult: GeneratedQueriesResult
): Promise<WebArticle[]> {
  const articles: WebArticle[] = [];
  const seenByUrl = new Set<string>();

  const queries = queriesResult.queries;
  const responses = await mapPool(queries, 6, (query) => tavilySearch(query));

  for (let qi = 0; qi < queries.length; qi++) {
    const query = queries[qi];
    const resp = responses[qi];
    const items = resp.results ?? [];

    for (const item of items) {
      const title = clean(item.title);
      const url = clean(item.url);
      const snippet = clean(item.content);

      if (!title || !url || !snippet) continue; // skip low-quality
      if (shouldSkipUrl(url)) continue;

      const normalizedUrl = url.toLowerCase();
      if (seenByUrl.has(normalizedUrl)) continue;
      seenByUrl.add(normalizedUrl);

      articles.push({
        title,
        url,
        snippet,
        date: normalizeDate(item.published_date),
        sourceQuery: query,
      });
    }
  }

  return articles;
}

