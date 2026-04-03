import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import {
  SYSTEM_LINKEDIN_CAPTION_WRITER_VA,
  SYSTEM_SCRIPT_WRITER_VA,
  SYSTEM_X_CAPTION_WRITER_VA,
} from "@/lib/prompts/writersVa";
import { buildReferenceLibraryContext } from "@/lib/referenceLibrary";
import { annotateScriptForClients } from "@/lib/annotateScript";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import type { ScriptSegment } from "@/lib/scriptSegmentShared";

const MAX_RAW_CHARS = 80_000;
const MAX_ANNOTATE_SCRIPT_CHARS = 48_000;

const PURPOSES = [
  "script-creation",
  "x-caption",
  "linkedin-caption",
  "script-timer",
] as const;

type Purpose = (typeof PURPOSES)[number];

type ReferencePurpose = "script-creation" | "x-caption" | "linkedin-caption";

type Body = {
  purpose?: string;
  videoType?: string;
  rawInput?: string;
  specialInstructions?: string;
  edits?: string;
  previousOutput?: string;
  debugReference?: boolean;
  deepStyle?: boolean;
  debugTiming?: boolean;
};

function normalizePurpose(p: string | undefined): Purpose {
  const v = (p ?? "script-creation").trim().toLowerCase().replace(/\s+/g, "-");
  if (PURPOSES.includes(v as Purpose)) return v as Purpose;
  return "script-creation";
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function isLikelyDraftScript(rawInput: string): boolean {
  const t = rawInput.trim();
  if (!t) return false;
  const words = countWords(t);
  const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lineCount = lines.length;
  const firstPersonHits =
    (t.match(/\b(i'm|i am|we're|we are|we built|we raised|here's the problem|so we built|the way it works)\b/gi) ?? [])
      .length;
  // Heuristic: longer text with lots of spoken lines + first-person cadence usually means a draft script.
  return words >= 160 && (lineCount >= 10 || firstPersonHits >= 4);
}

function formatSecondsRange(minS: number, maxS: number): string {
  const fmt = (s: number) => {
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r ? `${m}m ${r}s` : `${m}m`;
  };
  return `${fmt(minS)} – ${fmt(maxS)} (about ${minS}–${maxS} seconds)`;
}

function getTextFromMessage(msg: Anthropic.Messages.Message) {
  return msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

function normalizeModelText(text: string): string {
  // Occasionally models return mojibake-like sequences for dashes when passing through various encodings.
  // This keeps output readable without changing meaning.
  return text
    .replace(/\uFFFD\?\?+/g, "—")
    .replace(/\uFFFD\?/g, "—")
    .replace(/\uFFFD/g, "");
}

type TimingTarget = {
  minSeconds: number;
  maxSeconds: number;
  source: string;
};

function wordNumberToInt(s: string): number | null {
  const t = s.trim().toLowerCase();
  const map: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
  };
  if (t in map) return map[t];
  return null;
}

function parseTimingTarget(specialInstructions: string): TimingTarget | null {
  const s = (specialInstructions || "").toLowerCase();
  if (!s) return null;

  // Look for a "leeway" hint (default ±10s).
  const leewayMatch =
    s.match(/(?:leeway|slack|buffer)\s*(?:of)?\s*(\d{1,3})\s*s/) ??
    s.match(/(\d{1,3})\s*seconds?\s*of\s*(?:leeway|slack|buffer)/);
  const leeway = leewayMatch ? Math.max(0, Number(leewayMatch[1])) : 10;

  // 1:00 / 01:10 formats
  const mmss = s.match(/\b(\d{1,2})\s*:\s*(\d{2})\b/);
  if (mmss) {
    const m = Number(mmss[1]);
    const sec = Number(mmss[2]);
    const center = m * 60 + sec;
    if (center > 0) {
      return {
        minSeconds: Math.max(1, center - leeway),
        maxSeconds: center + leeway,
        source: `${m}:${String(sec).padStart(2, "0")} ±${leeway}s`,
      };
    }
  }

  // "1m 45", "1min 45", "a minute 45", "1 minute 45", "1 minute and 45"
  const minSec = s.match(
    /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a)\s*(?:m|min|mins|minute|minutes)\b(?:\s*(?:and)?\s*(\d{1,2})\s*(?:s|sec|secs|second|seconds)?)?\b/
  );
  if (minSec) {
    const mRaw = minSec[1];
    const m =
      mRaw === "a"
        ? 1
        : /^\d+$/.test(mRaw)
          ? Number(mRaw)
          : wordNumberToInt(mRaw) ?? 0;
    const sec = minSec[2] ? Number(minSec[2]) : 0;
    const center = m * 60 + sec;
    if (m > 0 && center > 0) {
      return {
        minSeconds: Math.max(1, center - leeway),
        maxSeconds: center + leeway,
        source: `${m}m ${sec}s ±${leeway}s`,
      };
    }
  }

  // "1 minute", "2 minutes", "60 seconds", etc.
  const minutes = s.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:minute|minutes|min|mins)\b/);
  if (minutes) {
    const m =
      (/^\d+$/.test(minutes[1])
        ? Number(minutes[1])
        : wordNumberToInt(minutes[1])) ?? 0;
    const center = m * 60;
    if (m && center > 0) {
      return {
        minSeconds: Math.max(1, center - leeway),
        maxSeconds: center + leeway,
        source: `${m} minute(s) ±${leeway}s`,
      };
    }
  }

  const seconds = s.match(
    /\b(\d{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:second|seconds|sec|secs)\b/
  );
  if (seconds) {
    const center =
      (/^\d+$/.test(seconds[1])
        ? Number(seconds[1])
        : wordNumberToInt(seconds[1])) ?? 0;
    if (center > 0) {
      return {
        minSeconds: Math.max(1, center - leeway),
        maxSeconds: center + leeway,
        source: `${center}s ±${leeway}s`,
      };
    }
  }

  return null;
}

async function getCalibratedWpm(): Promise<number> {
  // We don't store audio durations, so we estimate a talking-head pace.
  // This uses a light calibration from recent saved scripts: longer scripts trend slightly slower.
  const historical = await fetchHistoricalScriptWordCounts(40);
  let wpmCenter = 130;
  if (historical.length >= 5) {
    const avg = historical.reduce((a, b) => a + b, 0) / historical.length;
    if (avg > 280) wpmCenter = 126;
    else if (avg < 160) wpmCenter = 134;
  }
  return wpmCenter;
}

function estimateSecondsFromWords(words: number, wpm: number): number {
  if (words <= 0 || wpm <= 0) return 0;
  return (words / wpm) * 60;
}

function formatTimingLine(target: TimingTarget, wpm: number): string {
  const minWords = Math.round((target.minSeconds / 60) * wpm);
  const maxWords = Math.round((target.maxSeconds / 60) * wpm);
  return `Timing target: ${target.minSeconds}–${target.maxSeconds}s (~${minWords}–${maxWords} words at ~${wpm} wpm).`;
}

function formatTimerTargetCheck(params: {
  target: TimingTarget;
  estimatedSecondsCenter: number;
}): string {
  const { target, estimatedSecondsCenter } = params;
  const delta = Math.round(estimatedSecondsCenter) - target.maxSeconds;
  const delta2 = target.minSeconds - Math.round(estimatedSecondsCenter);
  const inRange =
    estimatedSecondsCenter >= target.minSeconds &&
    estimatedSecondsCenter <= target.maxSeconds;
  if (inRange) return `target check: within ${target.minSeconds}–${target.maxSeconds}s`;
  if (estimatedSecondsCenter > target.maxSeconds)
    return `target check: OVER by ~${Math.max(1, delta)}s (target ${target.minSeconds}–${target.maxSeconds}s)`;
  if (estimatedSecondsCenter < target.minSeconds)
    return `target check: UNDER by ~${Math.max(1, delta2)}s (target ${target.minSeconds}–${target.maxSeconds}s)`;
  return `target check: out of range (target ${target.minSeconds}–${target.maxSeconds}s)`;
}

async function fetchHistoricalScriptWordCounts(limit: number): Promise<number[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("nen_generated_scripts")
    .select("script")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data?.length) return [];
  return data
    .map((row) => countWords(row.script ?? ""))
    .filter((n) => n > 0);
}

async function buildScriptTimerOutput(rawInput: string): Promise<string> {
  const words = countWords(rawInput);
  if (words === 0) {
    return "";
  }

  const historical = await fetchHistoricalScriptWordCounts(40);
  let wpmCenter = 130;
  if (historical.length >= 5) {
    const avg =
      historical.reduce((a, b) => a + b, 0) / historical.length;
    if (avg > 280) wpmCenter = 126;
    else if (avg < 160) wpmCenter = 134;
  }

  const secCenter = (words / wpmCenter) * 60;
  // keep the window ~12s wide (within the requested 10–15s band)
  const halfBand = 6;
  const minS = Math.max(1, Math.round(secCenter - halfBand));
  let maxS = Math.round(secCenter + halfBand);
  if (maxS - minS < 10) {
    maxS = minS + 10;
  }
  if (maxS - minS > 15) {
    maxS = minS + 15;
  }

  const rangeLine = formatSecondsRange(minS, maxS);
  const histNote =
    historical.length >= 3
      ? `calibrated with ${historical.length} recent saved scripts (avg ${Math.round(historical.reduce((a, b) => a + b, 0) / historical.length)} words).`
      : `no history in database yet; using a default talking-head pace (~${wpmCenter} wpm).`;

  return [
    "script timer",
    "",
    `words: ${words}`,
    "",
    `estimated read time: ~${rangeLine}`,
    "",
    `${histNote}`,
    "",
    "note: on-camera pace varies; treat this as a ballpark for talking-head delivery.",
  ].join("\n");
}

async function saveGeneration(
  body: Body,
  rawInput: string,
  script: string,
  videoTypeTag: string
) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase.from("nen_generated_scripts").insert({
    company: null,
    raise_amount: null,
    video_type: videoTypeTag || null,
    raw_input: rawInput,
    special_instructions: (body.specialInstructions ?? "").trim() || null,
    script,
  });
  if (error) {
    console.error("[Supabase]", error.message);
    return false;
  }
  return true;
}

async function buildDeepStyleGuide(params: {
  client: Anthropic;
  model: string;
  maxTokens: number;
  referenceBlock: string;
  videoType: string;
  purpose: "script-creation" | "x-caption" | "linkedin-caption";
}): Promise<string> {
  const { client, model, maxTokens, referenceBlock, videoType, purpose } = params;
  const system =
    "You are a style synthesizer. You will be given a reference library of Nen scripts/formulas. " +
    "Output a compact, actionable STYLE GUIDE the writer must follow. " +
    "Do not include any proper nouns from the references. Do not copy any unique line verbatim.";

  const user = [
    `Video type: ${videoType}`,
    `Purpose: ${purpose}`,
    "",
    referenceBlock,
    "",
    "Synthesize:",
    "- exact beat order templates (2–3 variants) in bullet form",
    "- reusable transition phrases (10–20) that are generic (no names/companies)",
    "- sentence/line-break rules (cadence) as constraints",
    "- how to handle: raise amount, proof, CTA, and 'the way it works' segments",
    "",
    "Return ONLY the style guide (no preamble).",
  ].join("\n");

  const msg = await client.messages.create({
    model,
    max_tokens: Math.min(2048, maxTokens),
    temperature: 0.2,
    system,
    messages: [{ role: "user", content: user }],
  });
  const text = getTextFromMessage(msg);
  return normalizeModelText(text || "");
}

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "invalid json body." }, { status: 400 });
  }

  const purpose = normalizePurpose(body.purpose);
  const rawInput = (body.rawInput ?? "").trim();
  if (!rawInput) {
    return NextResponse.json(
      { error: "raw input is required." },
      { status: 400 }
    );
  }
  if (rawInput.length > MAX_RAW_CHARS) {
    return NextResponse.json(
      { error: `raw input is too long (max ${MAX_RAW_CHARS} characters).` },
      { status: 400 }
    );
  }

  if (purpose === "script-timer") {
    const special = (body.specialInstructions ?? "").trim();
    const target =
      parseTimingTarget(special) ?? parseTimingTarget(rawInput) ?? null;
    if ((body.edits ?? "").trim()) {
      return NextResponse.json(
        { error: "edits are not used for script timer." },
        { status: 400 }
      );
    }
    const text = await buildScriptTimerOutput(rawInput);
    if (!text) {
      return NextResponse.json(
        { error: "could not count words in raw input." },
        { status: 400 }
      );
    }
    if (target) {
      const wpm = await getCalibratedWpm();
      const words = countWords(rawInput);
      const secCenter = estimateSecondsFromWords(words, wpm);
      const extra = [
        "",
        `timing target: ${target.source}`,
        formatTimerTargetCheck({
          target,
          estimatedSecondsCenter: secCenter,
        }),
      ].join("\n");
      const augmented = `${text}${extra}`;
      const saved = await saveGeneration(body, rawInput, augmented, "script-timer");
      return NextResponse.json({ script: augmented, saved, purpose });
    }
    const saved = await saveGeneration(body, rawInput, text, "script-timer");
    return NextResponse.json({ script: text, saved, purpose });
  }

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return NextResponse.json(
      { error: "missing anthropic_api_key on the server." },
      { status: 500 }
    );
  }

  const videoType = (body.videoType ?? "").trim() || "(not specified)";
  const specialRaw = (body.specialInstructions ?? "").trim();
  const special = specialRaw || "(none)";
  const timingTarget =
    parseTimingTarget(specialRaw) ?? parseTimingTarget(rawInput) ?? null;
  const edits = (body.edits ?? "").trim();
  const previousOutput = (body.previousOutput ?? "").trim();
  const isRevision = edits.length > 0;

  if (isRevision && !previousOutput) {
    return NextResponse.json(
      {
        error:
          "generate output first, then add edits in the edits box and run again.",
      },
      { status: 400 }
    );
  }

  const refPurpose: ReferencePurpose =
    purpose === "x-caption"
      ? "x-caption"
      : purpose === "linkedin-caption"
        ? "linkedin-caption"
        : "script-creation";

  const referenceBlock = await buildReferenceLibraryContext(
    refPurpose,
    videoType,
    rawInput
  );

  const debugReference =
    Boolean(body.debugReference) ||
    (process.env.DEBUG_REFERENCE_BLOCK?.trim() === "1" ||
      process.env.DEBUG_REFERENCE_BLOCK?.trim()?.toLowerCase() === "true");

  const debugTiming = Boolean(body.debugTiming);

  const calibratedWpm =
    purpose === "script-creation" && timingTarget ? await getCalibratedWpm() : null;
  const timingLine =
    purpose === "script-creation" && timingTarget && calibratedWpm
      ? formatTimingLine(timingTarget, calibratedWpm)
      : null;

  const draftRewriteHint =
    purpose === "script-creation" && !isRevision && isLikelyDraftScript(rawInput)
      ? `Rewrite mode: The source material appears to be an existing draft script.
- Treat it as raw material only.
- Do NOT preserve its structure or order.
- Do NOT keep phrases/sentences unless they are mission-critical facts.
- First extract facts into your own internal outline, then write a fresh Nen-structured script using the reference formulas/skeleton.`
      : null;

  let system = SYSTEM_SCRIPT_WRITER_VA;
  let userMessage = `Video type: ${videoType}
Special instructions: ${special}

${referenceBlock}

${timingLine ? `${timingLine}\nIf the source supports it, match this timing window.` : ""}

${draftRewriteHint ? `${draftRewriteHint}\n` : ""}

All company, raise, and deal context must come only from the source material below (do not invent details).

--- SOURCE MATERIAL (may be messy) ---
${rawInput}
--- END ---

Produce the final Nen-style talking-head script only (no preamble).`;
  let maxTokens = 8192;

  if (purpose === "x-caption") {
    system = SYSTEM_X_CAPTION_WRITER_VA;
    userMessage = `Video type: ${videoType}
Special instructions: ${special}

${referenceBlock}

--- SOURCE MATERIAL (truth source; includes any company/raise context) ---
${rawInput}
--- END ---

Write one X caption from this. Output only the caption.`;
    maxTokens = 512;
  } else if (purpose === "linkedin-caption") {
    system = SYSTEM_LINKEDIN_CAPTION_WRITER_VA;
    userMessage = `Video type: ${videoType}
Special instructions: ${special}

${referenceBlock}

--- SOURCE MATERIAL (truth source; includes any company/raise context) ---
${rawInput}
--- END ---

Write one LinkedIn caption from this. Output only the caption.`;
    maxTokens = 1024;
  }

  if (isRevision && previousOutput) {
    const revTail = `

--- CURRENT OUTPUT (revise this) ---
${previousOutput}
--- END ---

--- EDITS REQUESTED ---
${edits}
--- END ---

Apply the edits. Keep everything else intact unless the edits require a change. Output only the revised ${purpose === "x-caption" ? "X caption" : purpose === "linkedin-caption" ? "LinkedIn caption" : "full script"} — no preamble.`;

    if (purpose === "script-creation") {
      userMessage = `Video type: ${videoType}
Special instructions: ${special}

${referenceBlock}

Original source material (for context only; prefer not to contradict unless edits require):
--- SOURCE MATERIAL ---
${rawInput}
--- END ---${revTail}`;
    } else if (purpose === "x-caption") {
      userMessage = `Video type: ${videoType}
Special instructions: ${special}

${referenceBlock}

--- SOURCE MATERIAL ---
${rawInput}
--- END ---${revTail}`;
    } else if (purpose === "linkedin-caption") {
      userMessage = `Video type: ${videoType}
Special instructions: ${special}

${referenceBlock}

--- SOURCE MATERIAL ---
${rawInput}
--- END ---${revTail}`;
    }
  }

  const model =
    process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-20250514";
  const client = new Anthropic({ apiKey: key });

  try {
    const useDeepStyle =
      Boolean(body.deepStyle) ||
      process.env.DEEP_STYLE_GUIDE?.trim() === "1" ||
      process.env.DEEP_STYLE_GUIDE?.trim()?.toLowerCase() === "true";

    if (useDeepStyle) {
      const deepStyleGuide = await buildDeepStyleGuide({
        client,
        model,
        maxTokens,
        referenceBlock,
        videoType,
        purpose: refPurpose,
      });
      if (deepStyleGuide.trim()) {
        userMessage = `Video type: ${videoType}
Special instructions: ${special}

${referenceBlock}

--- DEEP STYLE GUIDE (follow strictly) ---
${deepStyleGuide}
--- END ---

${timingLine ? `${timingLine}\nIf the source supports it, match this timing window.` : ""}

All company, raise, and deal context must come only from the source material below (do not invent details).

--- SOURCE MATERIAL (may be messy) ---
${rawInput}
--- END ---

Produce the final Nen-style talking-head ${purpose === "x-caption" ? "X caption" : purpose === "linkedin-caption" ? "LinkedIn caption" : "script"} only (no preamble).`;
      }
    }

    const message = await client.messages.create({
      model,
      max_tokens: maxTokens,
      temperature: 0.4,
      system: system,
      messages: [{ role: "user", content: userMessage }],
    });

    const text = getTextFromMessage(message);
    if (!text) {
      return NextResponse.json(
        { error: "model returned no text." },
        { status: 502 }
      );
    }
    let cleaned = normalizeModelText(text);

    // Auto-adjust length for script timing targets (a few passes to converge).
    if (purpose === "script-creation" && timingTarget && calibratedWpm) {
      const targetWordsMin = Math.round((timingTarget.minSeconds / 60) * calibratedWpm);
      const targetWordsMax = Math.round((timingTarget.maxSeconds / 60) * calibratedWpm);

      for (let attempt = 1; attempt <= 3; attempt++) {
        const words = countWords(cleaned);
        const estSec = estimateSecondsFromWords(words, calibratedWpm);
        const within =
          estSec >= timingTarget.minSeconds && estSec <= timingTarget.maxSeconds;
        if (within) break;

        const direction = estSec < timingTarget.minSeconds ? "expand" : "tighten";
        const reviseMsg = `You wrote a draft script. It is estimated at ~${Math.round(
          estSec
        )} seconds at ~${calibratedWpm} wpm (${words} words).

Hard constraint: revise to fit ${timingTarget.minSeconds}–${timingTarget.maxSeconds} seconds.
Word target: ${targetWordsMin}–${targetWordsMax} words.

Task: ${direction} the script to fit the timing window while preserving facts and Nen cadence.
- Keep the same structure, transitions, and voice.
- Do not add new claims that are not in the source material.
- Prefer adjusting sentence count/length and removing/adding low-stakes connective tissue.
- If you are over the window: remove lines before removing key proof/CTA.
- If you are under the window: add specificity only from the source material (how it works / proof / CTA clarity).
- Output only the revised script (no preamble).

--- SOURCE MATERIAL (truth source) ---
${rawInput}
--- END ---

--- CURRENT SCRIPT (revise this) ---
${cleaned}
--- END ---`;

        const revision = await client.messages.create({
          model,
          max_tokens: maxTokens,
          temperature: 0.15,
          system,
          messages: [{ role: "user", content: reviseMsg }],
        });
        const revised = normalizeModelText(getTextFromMessage(revision) || "");
        if (revised.trim()) cleaned = revised;
      }
    }

    const tag =
      purpose === "x-caption"
        ? "x-caption"
        : purpose === "linkedin-caption"
          ? "linkedin-caption"
          : videoType;
    const saved = await saveGeneration(body, rawInput, cleaned, tag);

    let segments: ScriptSegment[] | undefined;
    const annotationsOff =
      process.env.HISOKA_SCRIPT_ANNOTATIONS?.trim() === "0";
    if (
      !annotationsOff &&
      cleaned.length <= MAX_ANNOTATE_SCRIPT_CHARS &&
      (purpose === "script-creation" ||
        purpose === "x-caption" ||
        purpose === "linkedin-caption")
    ) {
      try {
        const ann = await annotateScriptForClients({
          client,
          model,
          script: cleaned,
          purpose,
        });
        if (ann?.length) segments = ann;
      } catch (e) {
        console.error("[annotateScript]", e);
      }
    }

    return NextResponse.json({
      script: cleaned,
      saved,
      purpose,
      ...(segments ? { segments } : {}),
      ...(debugReference ? { referenceBlock } : {}),
      ...(debugTiming
        ? {
            timingTarget: timingTarget ?? null,
            calibratedWpm: calibratedWpm ?? null,
          }
        : {}),
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error
        ? err.message.toLowerCase()
        : "unknown error calling anthropic.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
