import Anthropic from "@anthropic-ai/sdk";
import {
  type ScriptSegment,
  segmentsCoverScript,
} from "@/lib/scriptSegmentShared";

const ANNOTATE_SYSTEM =
  "You annotate marketing copy for non-technical clients. " +
  "Output ONLY valid JSON (no markdown code fences, no preamble, no commentary).";

function getTextFromMessage(msg: Anthropic.Messages.Message): string {
  return msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

function extractJsonObject(raw: string): string {
  let t = raw.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)```/m.exec(t);
  if (fence) t = fence[1].trim();
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start >= 0 && end > start) t = t.slice(start, end + 1);
  return t;
}

function parseSegmentsPayload(raw: string): ScriptSegment[] | null {
  try {
    const json = JSON.parse(extractJsonObject(raw)) as unknown;
    if (!json || typeof json !== "object") return null;
    const segs = (json as { segments?: unknown }).segments;
    if (!Array.isArray(segs) || !segs.length) return null;
    const out: ScriptSegment[] = [];
    for (const item of segs) {
      if (!item || typeof item !== "object") return null;
      const text = (item as { text?: unknown }).text;
      const why = (item as { why?: unknown }).why;
      if (typeof text !== "string" || typeof why !== "string") return null;
      out.push({ text, why: why.trim() });
    }
    return out;
  } catch {
    return null;
  }
}

function kindLabel(purpose: "script-creation" | "x-caption" | "linkedin-caption") {
  if (purpose === "x-caption") return "X (Twitter) caption";
  if (purpose === "linkedin-caption") return "LinkedIn caption";
  return "talking-head script";
}

/**
 * Second-pass call: splits the final script into hoverable segments with plain-language "why" notes.
 * Returns null if the model output cannot be validated against the script (caller shows plain text).
 */
export async function annotateScriptForClients(params: {
  client: Anthropic;
  model: string;
  script: string;
  purpose: "script-creation" | "x-caption" | "linkedin-caption";
}): Promise<ScriptSegment[] | null> {
  const { client, model, script, purpose } = params;
  const s = script;
  if (!s.trim()) return null;

  const buildUser = (extra?: string) =>
    [
      `The following ${kindLabel(purpose)} is final copy. Split it into segments for interactive explanations.`,
      "",
      "Rules (strict):",
      '1. Output a JSON object: {"segments":[{"text":"...","why":"..."}, ...]}.',
      '2. Concatenating every "text" field in array order must equal the SCRIPT below exactly — same characters, spaces, and line breaks. Do not change wording.',
      '3. Each "why" is 1–3 short sentences in plain language: what this part does for the viewer or reader and why it is there (structure, persuasion, clarity).',
      "4. Split on logical beats: paragraphs, or 1–3 spoken lines that belong together. For a short caption, 2–5 segments by sentence or phrase is fine.",
      "5. No keys other than segments.",
      extra ? `\n${extra}\n` : "",
      "SCRIPT:",
      s,
    ].join("\n");

  const run = async (user: string) => {
    const message = await client.messages.create({
      model,
      max_tokens: 4096,
      temperature: 0.15,
      system: ANNOTATE_SYSTEM,
      messages: [{ role: "user", content: user }],
    });
    return parseSegmentsPayload(getTextFromMessage(message));
  };

  let parsed = await run(buildUser());
  if (parsed && segmentsCoverScript(s, parsed)) return parsed;

  parsed = await run(
    buildUser(
      "Previous attempt failed: concatenated segment texts did not match the script exactly. Fix only the JSON so texts match verbatim."
    )
  );
  if (parsed && segmentsCoverScript(s, parsed)) return parsed;

  return null;
}
