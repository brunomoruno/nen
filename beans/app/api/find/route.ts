import { NextResponse } from "next/server";

import { generateSearchQueries } from "../../../dist/steps/generateSearchQueries.js";
import { searchWeb } from "../../../dist/steps/searchWeb.js";
import { extractJournalists } from "../../../dist/steps/extractJournalists.js";
import { buildJournalistProfiles } from "../../../dist/steps/buildJournalistProfiles.js";
import { rankJournalists } from "../../../dist/steps/rankJournalists.js";

export const runtime = "nodejs";

type Body = {
  companyDescription: string;
  launchAngle: string;
  top?: number;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;
    const companyDescription = String(body.companyDescription ?? "").trim();
    const launchAngle = String(body.launchAngle ?? "").trim();
    const top = Math.min(Math.max(Number(body.top ?? 15) || 15, 10), 20);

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
    const ranked = await rankJournalists(input, profiles, { topN: top });

    return NextResponse.json(ranked, { status: 200 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

