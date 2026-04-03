import { env } from "../env.js";

/** Strip wrapping quotes and accidental `Bearer ` from .env pastes. */
function normalizeTavilyApiKey(raw: string): string {
  let k = raw.trim();
  if (
    (k.startsWith('"') && k.endsWith('"')) ||
    (k.startsWith("'") && k.endsWith("'"))
  ) {
    k = k.slice(1, -1).trim();
  }
  if (k.toLowerCase().startsWith("bearer ")) {
    k = k.slice(7).trim();
  }
  return k;
}

export interface TavilySearchItem {
  title?: string;
  url?: string;
  content?: string;
  published_date?: string;
}

export interface TavilySearchResponse {
  results?: TavilySearchItem[];
}

/**
 * Tavily /search wrapper.
 * Docs: https://docs.tavily.com/documentation/api-reference/endpoint/search
 */
export async function tavilySearch(
  query: string
): Promise<TavilySearchResponse> {
  const apiKey = normalizeTavilyApiKey(env.tavilyApiKey());

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query,
      topic: "news",
      search_depth: "fast",
      max_results: 12,
      include_answer: false,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      `Tavily request failed: ${res.status} ${res.statusText} - ${body.slice(
        0,
        500
      )}`
    );
  }

  const json = (await res.json()) as unknown;
  if (!json || typeof json !== "object") {
    throw new Error("Tavily: response was not an object");
  }
  return json as TavilySearchResponse;
}

