import { generateSearchQueries } from "./steps/generateSearchQueries.js";
import { searchWeb } from "./steps/searchWeb.js";
import { extractJournalists } from "./steps/extractJournalists.js";
import { buildJournalistProfiles } from "./steps/buildJournalistProfiles.js";
import { findJournalistEmails } from "./steps/findJournalistEmails.js";
import { rankJournalists } from "./steps/rankJournalists.js";

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  if (i === -1 || i === process.argv.length - 1) return undefined;
  return process.argv[i + 1];
}

async function main(): Promise<void> {
  const cmd = process.argv[2];

  if (cmd === "generate-queries") {
    const company =
      argValue("--company") ??
      "B2B SaaS that automates SOC2 compliance for startups.";
    const angle =
      argValue("--angle") ??
      "Launching AI-powered policy drafting to reduce audit prep time.";

    const result = await generateSearchQueries({
      companyDescription: company,
      launchAngle: angle,
    });

    console.log(JSON.stringify({ step: 1, beans: true, ...result }, null, 2));
    return;
  }

  if (cmd === "run-step-2") {
    const company =
      argValue("--company") ??
      "B2B SaaS that automates SOC2 compliance for startups.";
    const angle =
      argValue("--angle") ??
      "Launching AI-powered policy drafting to reduce audit prep time.";

    const queriesResult = await generateSearchQueries({
      companyDescription: company,
      launchAngle: angle,
    });

    const articles = await searchWeb(queriesResult);

    // Step 2 output is intentionally raw: Step 3 will extract journalists later.
    console.log(
      JSON.stringify(
        {
          step: 2,
          queries: queriesResult.queries,
          articles,
        },
        null,
        2
      )
    );
    return;
  }

  if (cmd === "run-step-3") {
    const company =
      argValue("--company") ??
      "B2B SaaS that automates SOC2 compliance for startups.";
    const angle =
      argValue("--angle") ??
      "Launching AI-powered policy drafting to reduce audit prep time.";

    const queriesResult = await generateSearchQueries({
      companyDescription: company,
      launchAngle: angle,
    });

    const articles = await searchWeb(queriesResult);
    const journalists = await extractJournalists(articles, {
      allowModelFallback: true,
    });

    console.log(
      JSON.stringify(
        {
          step: 3,
          queries: queriesResult.queries,
          articleCount: articles.length,
          journalistCount: journalists.length,
          journalists,
        },
        null,
        2
      )
    );
    return;
  }

  if (cmd === "run-all") {
    const company =
      argValue("--company") ??
      "B2B SaaS that automates SOC2 compliance for startups.";
    const angle =
      argValue("--angle") ??
      "Launching AI-powered policy drafting to reduce audit prep time.";
    const top = Number(argValue("--top") ?? "15");

    const input = { companyDescription: company, launchAngle: angle };

    const queriesResult = await generateSearchQueries(input);
    const articles = await searchWeb(queriesResult);
    const extracted = await extractJournalists(articles, { allowModelFallback: true });
    const profiles = await buildJournalistProfiles(input, extracted, { minArticles: 1 });
    const ranked = await rankJournalists(input, profiles, {
      minScore: 7,
      maxResults: Math.min(15, Math.max(1, top)),
    });
    const withEmails = await findJournalistEmails(ranked.journalists);

    console.log(JSON.stringify({ journalists: withEmails }, null, 2));
    return;
  }

  console.error(`Beans — Journalist Finder

Usage:
  npm run generate-queries -- --company "..." --angle "..."
  npm run run-step-2 -- --company "..." --angle "..."
  npm run run-step-3 -- --company "..." --angle "..."
  npm run run-all -- --company "..." --angle "..." --top 15

Environment:
  ANTHROPIC_API_KEY   required
  ANTHROPIC_MODEL     optional (default: claude-sonnet-4-20250514)
  TAVILY_API_KEY      required for run-step-2
`);
  process.exit(cmd ? 1 : 0);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
