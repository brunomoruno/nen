import { NextResponse } from "next/server";

import { generateSearchQueries } from "../../../../beans/dist/steps/generateSearchQueries.js";
import { searchWeb } from "../../../../beans/dist/steps/searchWeb.js";
import { extractJournalists } from "../../../../beans/dist/steps/extractJournalists.js";
import { buildJournalistProfiles } from "../../../../beans/dist/steps/buildJournalistProfiles.js";
import { findJournalistEmails } from "../../../../beans/dist/steps/findJournalistEmails.js";
import { rankJournalists } from "../../../../beans/dist/steps/rankJournalists.js";

export const runtime = "nodejs";

type Body = {
  companyDescription: string;
  launchAngle: string;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;
    const companyDescription = String(body.companyDescription ?? "").trim();
    const launchAngle = String(body.launchAngle ?? "").trim();

    if (!companyDescription || !launchAngle) {
      return NextResponse.json(
        { error: "companyDescription and launchAngle are required." },
        { status: 400 }
      );
    }

    const input = { companyDescription, launchAngle };

    const queries = await generateSearchQueries(input);
    const articles = await searchWeb(queries);
    const extracted = await extractJournalists(articles, {
      allowModelFallback: true,
    });
    const profiles = await buildJournalistProfiles(input, extracted, {
      minArticles: 1,
    });
    const ranked = await rankJournalists(input, profiles, {
      minScore: 7,
      maxResults: 15,
    });
    const withEmails = await findJournalistEmails(ranked.journalists);

    return NextResponse.json({ journalists: withEmails }, { status: 200 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("TAVILY_API_KEY")) {
      return NextResponse.json(
        {
          error:
            "add TAVILY_API_KEY to .env.local in the project root (same file as ANTHROPIC_API_KEY). get a free key at https://tavily.com — then restart npm run dev.",
        },
        { status: 503 }
      );
    }
    if (msg.includes("ANTHROPIC_API_KEY")) {
      return NextResponse.json(
        {
          error:
            "add ANTHROPIC_API_KEY to .env.local and restart npm run dev.",
        },
        { status: 503 }
      );
    }
    if (
      msg.includes("401") ||
      msg.toLowerCase().includes("unauthorized") ||
      msg.toLowerCase().includes("invalid api key")
    ) {
      return NextResponse.json(
        {
          error:
            "tavily rejected the API key (401). in .env.local use only the key value like tvly-xxxxxxxx (no word Bearer, no quotes). copy a fresh key from https://tavily.com → dashboard, save the file, then restart npm run dev.",
        },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
