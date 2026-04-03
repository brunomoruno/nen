"use client";

import Image from "next/image";
import { FormEvent, useMemo, useState } from "react";

type Article = { title: string; url: string; date?: string; outlet: string };
type ResultItem = {
  name: string;
  outlet: string;
  beat: string;
  relevanceScore: number;
  knownFor: string[];
  whyRelevant: string;
  articles: Article[];
  email?: string;
};

type ApiResponse = { journalists: ResultItem[] };

const fieldClass =
  "mt-1 w-full rounded-lg border border-white/20 bg-black px-3 py-2 text-sm shadow-sm outline-none transition placeholder:text-white/40 focus:border-white/50 focus:ring-2 focus:ring-white/10";

const textareaClass = `${fieldClass} resize-y min-h-[7rem]`;

function Dots() {
  return (
    <span className="inline-flex w-[2.2rem] justify-start" aria-hidden>
      <span className="animate-pulse">...</span>
    </span>
  );
}

function SearchingBanner() {
  return (
    <div className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white/90">
      <span className="font-medium">searching</span>
      <span className="ml-1 text-white/70">
        (queries, search, extract, rank 7/10+, find emails)
      </span>
      <span className="ml-1">
        <Dots />
      </span>
    </div>
  );
}

export function BeansPanel() {
  const [companyDescription, setCompanyDescription] = useState(
    "B2B fintech compliance software for mid-market lenders; automates AML/KYC monitoring, regulatory reporting, and audit trails."
  );
  const [launchAngle, setLaunchAngle] = useState(
    "Announcing a 30M Series A and an AI RegTech compliance copilot for AML/KYC + regulatory reporting that cuts review time 60% using verified transaction + policy data."
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<ApiResponse | null>(null);

  const count = useMemo(() => data?.journalists?.length ?? 0, [data]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setData(null);
    setLoading(true);

    try {
      const res = await fetch("/api/beans/find", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyDescription,
          launchAngle,
        }),
      });

      const json = (await res.json()) as ApiResponse & { error?: string };
      if (!res.ok) {
        setError(json.error ?? `request failed (${res.status}).`);
        return;
      }
      setData({ journalists: json.journalists ?? [] });
    } catch {
      setError("network error. try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen overflow-x-clip text-zinc-100">
      <div className="relative mx-auto flex min-h-screen w-full max-w-7xl flex-row items-start px-3 py-14 sm:px-6 sm:py-20">
        <div
          className="pointer-events-none absolute left-[clamp(-14rem,-10vw,-4rem)] top-[clamp(16.5rem,46vh,36rem)] z-10 sm:left-[clamp(-18rem,-12vw,-5rem)] sm:top-[clamp(20rem,52vh,41rem)]"
          aria-hidden
        >
          <Image
            src="/beans-eyes.png"
            alt=""
            width={840}
            height={840}
            className="h-auto w-[min(300px,92vw)] select-none -rotate-90 sm:w-[min(420px,85vw)]"
            priority
          />
        </div>

        <div className="min-w-0 flex-1" aria-hidden />

        <main className="w-full max-w-xl shrink-0 space-y-8">
          <header className="text-center">
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              beans
            </h1>
            <p className="mt-1 text-xs font-normal tracking-wide text-white/40">
              version a · up to 15 with score ≥7/10 · email lookup via web search
            </p>
          </header>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="text-sm font-medium text-white/80">
                company description
              </label>
              <textarea
                value={companyDescription}
                onChange={(ev) => setCompanyDescription(ev.target.value)}
                className={textareaClass}
                placeholder="what you do, for who, category keywords…"
              />
            </div>

            <div>
              <label className="text-sm font-medium text-white/80">
                launch angle
              </label>
              <textarea
                value={launchAngle}
                onChange={(ev) => setLaunchAngle(ev.target.value)}
                className={textareaClass}
                placeholder="what’s new + why it matters + proof (funding, metrics)…"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-white py-2.5 text-sm font-medium text-black shadow-sm transition hover:bg-white/90 focus:outline-none focus:ring-2 focus:ring-white/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "searching…" : "find journalists"}
            </button>
          </form>

          {loading ? <SearchingBanner /> : null}

          {error ? (
            <p
              className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white/90"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-medium text-white/80">results</h2>
              <span className="text-xs text-white/40">{count} shown</span>
            </div>

            <div className="space-y-3">
              {(data?.journalists ?? []).map((j) => (
                <article
                  key={`${j.name}@@${j.outlet}`}
                  className="rounded-lg border border-white/15 bg-white/5 p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-white">
                        {j.name}{" "}
                        <span className="font-normal text-white/50">
                          · {j.outlet}
                        </span>
                      </h3>
                      <p className="mt-1 text-xs text-white/60">{j.beat}</p>
                    </div>
                    <div className="shrink-0 rounded-full border border-white/15 bg-black px-2 py-1 text-xs text-white/80">
                      score {j.relevanceScore}/10
                    </div>
                  </div>

                  <ul className="mt-3 space-y-1 text-xs text-white/80">
                    {j.knownFor.map((k, idx) => (
                      <li key={idx} className="leading-snug">
                        - {k}
                      </li>
                    ))}
                  </ul>

                  <p className="mt-3 text-xs text-white/70">{j.whyRelevant}</p>

                  {j.email ? (
                    <p className="mt-2 text-xs text-white/90">
                      <span className="text-white/50">email </span>
                      <a
                        href={`mailto:${j.email}`}
                        className="break-all text-white underline decoration-white/30 underline-offset-2 hover:decoration-white/70"
                      >
                        {j.email}
                      </a>
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-white/45">no email found in search snippets</p>
                  )}

                  <div className="mt-3 space-y-1">
                    {j.articles.map((a) => (
                      <a
                        key={a.url}
                        href={a.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate text-xs text-white underline decoration-white/30 underline-offset-2 hover:decoration-white/70"
                        title={a.title}
                      >
                        {a.title}
                      </a>
                    ))}
                  </div>
                </article>
              ))}

              {!loading && !error && data === null ? (
                <div className="rounded-lg border border-white/15 bg-white/5 p-4 text-sm text-white/60">
                  results will show here.
                </div>
              ) : null}
              {!loading &&
              !error &&
              data !== null &&
              (data.journalists?.length ?? 0) === 0 ? (
                <div className="rounded-lg border border-white/15 bg-white/5 p-4 text-sm text-white/60">
                  no journalists scored 7/10 or above. try a broader company
                  description or launch angle.
                </div>
              ) : null}
            </div>
          </section>
        </main>

        <div className="min-w-0 flex-1" aria-hidden />
      </div>
    </div>
  );
}
