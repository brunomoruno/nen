/** Input bundle for the full Journalist Finder pipeline */
export interface JournalistFinderInput {
  companyDescription: string;
  launchAngle: string;
}

/** Step 1 output: Tavily-oriented search strings */
export interface GeneratedQueriesResult {
  queries: string[];
}

/** Step 2 output: web articles collected from Tavily */
export interface WebArticle {
  title: string;
  url: string;
  snippet: string;
  /** ISO-ish date if Tavily provides it; otherwise omitted */
  date?: string;
  /** Which generated query produced this result */
  sourceQuery: string;
}

export interface JournalistArticleRef {
  title: string;
  url: string;
  date?: string;
  outlet: string;
}

export interface ExtractedJournalist {
  name: string;
  outlet: string;
  /** Why we think this is the author (brief evidence) */
  evidence: string;
  articles: JournalistArticleRef[];
}

/** Step 4 output: enriched journalist profile (still grounded only in attached articles) */
export interface JournalistProfile {
  name: string;
  outlet: string;
  beat: string;
  knownFor: string[];
  whyRelevant: string;
  articles: JournalistArticleRef[];
}

/** Step 5 output: scored profile */
export interface RankedJournalist extends JournalistProfile {
  relevanceScore: number; // 1–10
  /** Work email when found via web search (public sources only; verify before sending). */
  email?: string;
}

/** Final output format (Step 6) */
export interface JournalistFinderOutput {
  journalists: RankedJournalist[];
}
