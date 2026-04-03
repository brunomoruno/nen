"use client";

import { FormEvent, useRef, useState } from "react";
import Image from "next/image";
import { AnnotatedScriptOutput } from "@/app/components/AnnotatedScriptOutput";
import type { ScriptSegment } from "@/lib/scriptSegmentShared";
import { HISOKA_VERSION } from "@/lib/version";

const VIDEO_TYPES = [
  { value: "", label: "select video type…" },
  { value: "seed-stage-product-launch", label: "seed stage product launch" },
  { value: "series-a", label: "series a" },
  { value: "series-b-plus", label: "series b+" },
  { value: "investor-update", label: "investor update" },
  { value: "general-launch", label: "general launch" },
  { value: "other", label: "other" },
];

const PURPOSE_OPTIONS = [
  { value: "", label: "select purpose…" },
  { value: "script-creation", label: "script creation" },
  { value: "x-caption", label: "x caption" },
  { value: "linkedin-caption", label: "linkedin caption" },
  { value: "script-timer", label: "script timer" },
];

const fieldClass =
  "mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm shadow-sm outline-none transition placeholder:text-zinc-400 focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 lowercase";

const selectWrapClass =
  "mt-1 flex h-8 w-full items-stretch rounded-lg border border-zinc-200 bg-white shadow-sm focus-within:border-zinc-400 focus-within:ring-2 focus-within:ring-zinc-200";

const selectInnerClass =
  "min-h-0 w-full flex-1 cursor-pointer border-0 bg-transparent px-2.5 py-0 text-sm lowercase text-zinc-900 outline-none ring-0 focus:ring-0 appearance-none [-webkit-appearance:none] [-moz-appearance:none]";

const FORM_ID = "hisoka-form";

export function HisokaPanel() {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState("");
  const [scriptSegments, setScriptSegments] = useState<
    ScriptSegment[] | null
  >(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [savedToSupabase, setSavedToSupabase] = useState(false);
  const [videoType, setVideoType] = useState("");
  const [videoTypeOther, setVideoTypeOther] = useState("");
  const [purpose, setPurpose] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = e.currentTarget;
    const fd = new FormData(form);

    const rawInput = String(fd.get("raw") ?? "").trim();
    const specialInstructions = String(fd.get("instructions") ?? "").trim();
    const edits = String(fd.get("edits") ?? "").trim();
    const previousOutput = result.trim();

    let resolvedVideoType: string;
    if (purpose === "script-timer") {
      resolvedVideoType = "(not specified)";
    } else {
      resolvedVideoType = videoType;
      if (videoType === "other") {
        resolvedVideoType = videoTypeOther.trim();
        if (!resolvedVideoType) {
          setError("describe the video type when you pick other.");
          return;
        }
      }
    }

    if (!rawInput) {
      setError("add something to raw input / existing script.");
      return;
    }

    if (!purpose) {
      setError("select a purpose.");
      return;
    }

    if (purpose === "script-creation" && !videoType) {
      setError("select a video type.");
      return;
    }

    if (edits && !previousOutput) {
      setError("run once to get output, then add edits and run again.");
      return;
    }

    setLoading(true);
    setSavedToSupabase(false);
    setScriptSegments(null);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose,
          videoType: resolvedVideoType || "(not specified)",
          rawInput,
          specialInstructions,
          edits: edits || undefined,
          previousOutput: edits ? previousOutput : undefined,
        }),
      });

      const data = (await res.json()) as {
        script?: string;
        error?: string;
        saved?: boolean;
        segments?: ScriptSegment[];
      };

      if (!res.ok) {
        setError(data.error ?? `request failed (${res.status}).`);
        return;
      }

      if (!data.script) {
        setError("no output in response.");
        return;
      }

      setResult(data.script);
      setScriptSegments(
        Array.isArray(data.segments) && data.segments.length
          ? data.segments
          : null
      );
      setSavedToSupabase(data.saved === true);
    } catch {
      setError("network error. try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-row items-start px-3 pb-14 pt-6 sm:px-6 sm:pb-20 sm:pt-8">
      <div className="min-w-0 flex-1" aria-hidden />

      <main className="w-full max-w-xl shrink-0 space-y-10">
        <header className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
            hisoka
          </h1>
          <p className="mt-1 text-xs font-normal tracking-wide text-zinc-400">
            version {HISOKA_VERSION}
          </p>
        </header>

        <form
          ref={formRef}
          id={FORM_ID}
          onSubmit={handleSubmit}
          className="space-y-5"
        >
          <div>
            <label
              htmlFor="purpose"
              className="text-sm font-medium text-zinc-700"
            >
              purpose
            </label>
            <div className={selectWrapClass}>
              <select
                id="purpose"
                name="purpose"
                className={selectInnerClass}
                value={purpose}
                onChange={(ev) => setPurpose(ev.target.value)}
              >
                {PURPOSE_OPTIONS.map((opt) => (
                  <option
                    key={opt.value || "placeholder"}
                    value={opt.value}
                    disabled={opt.value === ""}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {purpose !== "script-timer" ? (
            <div>
              <label
                htmlFor="videoType"
                className="text-sm font-medium text-zinc-700"
              >
                video type
                {purpose !== "script-creation" ? (
                  <span className="font-normal text-zinc-400"> (optional)</span>
                ) : null}
              </label>
              <div className={selectWrapClass}>
                <select
                  id="videoType"
                  name="videoType"
                  className={selectInnerClass}
                  value={videoType}
                  onChange={(ev) => {
                    setVideoType(ev.target.value);
                    if (ev.target.value !== "other") setVideoTypeOther("");
                  }}
                >
                  {VIDEO_TYPES.map((opt) => (
                    <option
                      key={opt.value || "placeholder"}
                      value={opt.value}
                      disabled={opt.value === ""}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              {videoType === "other" ? (
                <div className="mt-2">
                  <label htmlFor="videoTypeOther" className="sr-only">
                    describe video type
                  </label>
                  <input
                    id="videoTypeOther"
                    name="videoTypeOther"
                    type="text"
                    value={videoTypeOther}
                    onChange={(ev) => setVideoTypeOther(ev.target.value)}
                    placeholder="type the video type…"
                    className={fieldClass}
                    autoComplete="off"
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          <div>
            <label htmlFor="raw" className="text-sm font-medium text-zinc-700">
              raw input / existing script
            </label>
            <textarea
              id="raw"
              name="raw"
              rows={8}
              placeholder="notes, transcript, or paste an existing script…"
              className={`${fieldClass} resize-y min-h-[10rem]`}
            />
          </div>

          {purpose !== "script-timer" ? (
            <div>
              <label
                htmlFor="instructions"
                className="text-sm font-medium text-zinc-700"
              >
                special instructions
              </label>
              <textarea
                id="instructions"
                name="instructions"
                rows={3}
                placeholder="tone, length, must-include points…"
                className={`${fieldClass} resize-y`}
              />
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-zinc-900 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-400 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "running…" : "run"}
          </button>
        </form>

        {error ? (
          <p
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        <section className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-medium text-zinc-700">output</h2>
            {savedToSupabase ? (
              <span className="text-xs text-emerald-600">
                saved to supabase
              </span>
            ) : null}
          </div>
          <AnnotatedScriptOutput
            script={result}
            segments={scriptSegments}
            className="min-h-[8rem] rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-700 shadow-sm whitespace-pre-wrap"
          />
        </section>

        {result.trim() && purpose !== "script-timer" ? (
          <div>
            <label
              htmlFor="edits"
              className="text-sm font-medium text-zinc-700"
            >
              edits
            </label>
            <textarea
              id="edits"
              name="edits"
              form={FORM_ID}
              rows={4}
              placeholder="e.g. shorten the intro, add a line about traction, fix the cta…"
              className={`${fieldClass} resize-y min-h-[5.5rem]`}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" && !ev.shiftKey) {
                  ev.preventDefault();
                  formRef.current?.requestSubmit();
                }
              }}
            />
          </div>
        ) : null}
      </main>

      <div className="flex min-w-0 flex-1 justify-end pr-0 sm:-mr-6 md:-mr-10 lg:-mr-16 xl:-mr-20">
        <aside
          aria-hidden
          className="pointer-events-none w-[13.5rem] shrink-0 overflow-visible pt-8 sm:w-[15.75rem] sm:pt-12 md:w-[18rem] md:pt-16 lg:w-[20.7rem] lg:pt-20 xl:w-[24.3rem]"
        >
          <div className="flex justify-end pr-0">
            <div className="origin-center -translate-y-14 rotate-90 translate-x-11 sm:-translate-y-16 sm:translate-x-14 md:-translate-y-20 md:translate-x-16 lg:-translate-y-24 lg:translate-x-20 xl:translate-x-24">
              <Image
                src="/hisoka-eyes.png"
                alt=""
                width={400}
                height={400}
                className="h-[16.2rem] w-[16.2rem] max-h-[67.5vh] object-contain sm:h-[18.9rem] sm:w-[18.9rem] sm:max-h-[70.2vh] md:h-[24.3rem] md:w-[24.3rem] lg:h-[29.7rem] lg:w-[29.7rem] xl:h-[35.1rem] xl:w-[35.1rem]"
                priority
              />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
