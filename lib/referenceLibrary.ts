import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export type ReferenceRow = {
  // Support both snake_case columns (expected) and "pretty" columns with spaces/caps from CSV imports.
  [key: string]: unknown;
};

const MAX_TOTAL_CHARS = 28_000;
const MAX_FIELD = 2_400;
const MAX_SCRIPT_EXCERPT = 4_500;
const FETCH_LIMIT = 48;
const USE_LIMIT = 10;

const DEFAULT_REFERENCE_TABLE = "nen_reference_library";
const DEFAULT_SOCIAL_POSTS_TABLE = "nen social posts";
const DEFAULT_FORMULA_GUIDE_TABLE = "nen formula guide";
const DEFAULT_VIDEO_TYPES_TABLE = "video types";

function truncate(s: string, max: number): string {
  const t = s.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max)}…`;
}

function extractOpeningLines(text: string, maxLines: number): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.slice(0, Math.max(1, maxLines)).join("\n");
}

function extractLines(text: string, maxLines: number): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, Math.max(1, maxLines));
}

function generalizeSkeletonLine(
  line: string,
  opts: { company?: string | null }
): string {
  let s = line;
  const company = (opts.company || "").trim();
  if (company) {
    const escaped = company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    s = s.replace(new RegExp(escaped, "gi"), "<COMPANY>");
  }

  s = s
    .replace(/\$?\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b/g, "<NUMBER>")
    .replace(/\$\s*\d+(?:\.\d+)?\s*(?:m|b|k)\b/gi, "<AMOUNT>")
    .replace(/\$\s*\d+(?:\.\d+)?\b/g, "<AMOUNT>")
    .replace(/\b\d+(?:\.\d+)?%\b/g, "<PERCENT>")
    .replace(/\b\d+(?:\.\d+)?\b/g, "<NUMBER>");

  s = s.replace(
    /\bhey,\s*i['’]?m\s+[^,]+,\s*(co-?founder|founder|ceo|cofounder)[^.\n]*\./i,
    "Hey, I'm <NAME>, founder of <COMPANY>."
  );

  return s;
}

function buildAnchorSkeleton(row: ReferenceRow): string | null {
  const n = normalizeReferenceRow(row);
  if (!n.full_script?.trim()) return null;
  const firstLines = extractLines(n.full_script.trim(), 14);
  if (!firstLines.length) return null;
  const skeleton = firstLines.map((l) =>
    generalizeSkeletonLine(l, { company: n.company })
  );
  return skeleton.join("\n");
}

function pickFirstString(row: ReferenceRow, keys: string[]): string | null {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}

function normalizeReferenceRow(row: ReferenceRow) {
  return {
    company: pickFirstString(row, ["company", "Company"]),
    raise_amount: pickFirstString(row, ["raise_amount", "Raise Amount"]),
    valuation: pickFirstString(row, ["valuation", "Valuation"]),
    investors: pickFirstString(row, ["investors", "Investors"]),
    video_length: pickFirstString(row, ["video_length", "Video Length"]),
    video_type: pickFirstString(row, ["video_type", "Video Type"]),
    full_script: pickFirstString(row, ["full_script", "Full Script"]),
    // Social captions are not in your `nen videos` table; keep for compatibility if you add them later.
    x_caption: pickFirstString(row, ["x_caption", "X Caption", "X caption"]),
    linkedin_caption: pickFirstString(row, [
      "linkedin_caption",
      "LinkedIn Caption",
      "Linkedin Caption",
    ]),
    hook_opening_line: pickFirstString(row, [
      "hook_opening_line",
      "Hook (Opening Line)",
      "Hook",
      "Hook Line",
    ]),
    core_problem: pickFirstString(row, [
      "core_problem",
      "Core Problem Stated",
      "Core Problem",
    ]),
    solution_product: pickFirstString(row, [
      "solution_product",
      "Solution / Product",
      "Solution",
      "Product",
    ]),
    social_proof_traction: pickFirstString(row, [
      "social_proof_traction",
      "Social Proof / Traction",
      "Social Proof",
      "Traction",
    ]),
    cta: pickFirstString(row, ["cta", "CTA (Call to Action)", "CTA Used", "CTA"]),
    key_nen_formulas: pickFirstString(row, [
      "key_nen_formulas",
      "Key NEN Formulas Used",
      "Key NEN Formulas",
    ]),
    notes_tags: pickFirstString(row, ["notes_tags", "Notes / Tags", "Notes", "Tags"]),
  };
}

function normalizeSocialPostRow(row: ReferenceRow) {
  return {
    company: pickFirstString(row, ["Company", "company"]),
    platform: pickFirstString(row, ["Platform", "platform"]),
    post_url: pickFirstString(row, ["Post URL", "post_url", "url"]),
    caption: pickFirstString(row, ["Caption (Full Text)", "caption", "Caption"]),
    hook_line: pickFirstString(row, ["Hook Line", "hook_line", "Hook"]),
    cta_used: pickFirstString(row, ["CTA Used", "cta", "cta_used"]),
    engagement_mechanic: pickFirstString(row, [
      "Engagement Mechanic",
      "engagement_mechanic",
    ]),
    script_id_link: pickFirstString(row, ["Script ID Link", "script_id", "script"]),
  };
}

function normalizeFormulaGuideRow(row: ReferenceRow) {
  return {
    pattern_name: pickFirstString(row, ["Pattern Name", "pattern_name", "name"]),
    description: pickFirstString(row, ["Description", "description"]),
    when_to_use: pickFirstString(row, ["When To Use", "when_to_use"]),
    examples_from_db: pickFirstString(row, [
      "Examples From Database",
      "examples_from_database",
      "examples",
    ]),
    ai_prompt_instruction: pickFirstString(row, [
      "AI Prompt Instruction",
      "ai_prompt_instruction",
      "prompt_instruction",
    ]),
  };
}

function normalizeVideoTypeRow(row: ReferenceRow) {
  return {
    video_type: pickFirstString(row, ["Video Type", "video_type", "type"]),
    description: pickFirstString(row, ["Description", "description"]),
    avg_length: pickFirstString(row, ["Avg Length", "avg_length"]),
    best_for: pickFirstString(row, ["Best For", "best_for"]),
    examples: pickFirstString(row, ["Examples", "examples"]),
    production_notes: pickFirstString(row, ["Production Notes", "production_notes"]),
  };
}

function getBuiltInNenPatterns(
  purpose: "script-creation" | "x-caption" | "linkedin-caption",
  videoType: string
): string {
  const vt = (videoType || "").trim() || "(not specified)";
  const shared = [
    "--- RETRIEVED NEN REFERENCE EXAMPLES ---",
    "(built-in fallback — Supabase reference library unavailable)",
    "Pattern library only. Do not copy phrases. Synthesize original work inspired by structure, pacing, and tone.",
    "",
    "### Core Nen talking-head shape (Exostong-like)",
    "- Opening: 1 punchy line that forces attention (a number, a contrarian claim, a sharp observation). No greetings.",
    "- Context in 1–2 lines: what this is about, in plain English.",
    "- Problem: name the real pain; make it specific; avoid vague market-speak.",
    "- Solution: what you built + why it’s different (one clean mechanism, not 5 features).",
    "- Proof: only facts from source (traction, customers, timeline, results, funding) — if missing, skip.",
    "- Turn: one sentence that reframes the stakes (why now / why it matters).",
    "- Close: crisp CTA (what you want: intros, users, hires, feedback) or a sharp final line.",
    "",
    "### Delivery + formatting rules",
    "- Write as spoken-to-camera: short to medium sentences; frequent line breaks; no essay paragraphs.",
    "- High-signal, founder voice: direct, specific, slightly opinionated when supported by source.",
    "- Avoid AI filler/clichés: no “excited to announce”, “reimagining”, “seamless”, “unlock”, “in today’s world”.",
    "- No invented details. If a fact isn’t in the source, omit it.",
    "",
    `### Target format: ${purpose} (video_type: ${vt})`,
  ];

  if (purpose === "x-caption") {
    shared.push(
      "- One caption. Strong first line. Native spacing. No hashtags/emoji unless requested.",
      "- Prioritize the single most interesting detail first; then 1–2 supporting details; then CTA (optional)."
    );
  } else if (purpose === "linkedin-caption") {
    shared.push(
      "- One caption. Short paras + whitespace. 1–3 bullets only if they add clarity.",
      "- Slightly more narrative than X; still avoid press-release tone."
    );
  } else {
    shared.push(
      "- Output only the script (no headings) unless the user asked for them.",
      "- Prefer ~8–20 lines with clean momentum over long blocks of text."
    );
  }

  shared.push("", "--- END REFERENCE EXAMPLES ---");
  return shared.join("\n");
}

function tokenizeForOverlap(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2 && w.length < 40);
  return new Set(words.slice(0, 60));
}

async function fetchRows(
  table: string,
  limit: number
): Promise<{ rows: ReferenceRow[]; error?: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { rows: [], error: "no supabase connection" };
  const { data, error } = await supabase.from(table).select("*").limit(limit);
  if (error) return { rows: [], error: error.message };
  return { rows: (data ?? []) as ReferenceRow[] };
}

function scoreRow(
  row: ReferenceRow,
  purpose: "script-creation" | "x-caption" | "linkedin-caption",
  videoType: string,
  sourceWords: Set<string>
): number {
  const n = normalizeReferenceRow(row);
  let score = 0;
  const vt = (videoType || "").toLowerCase();
  const rowVt = (n.video_type ?? "").toLowerCase();
  const tags = (n.notes_tags ?? "").toLowerCase();

  if (vt && vt !== "(not specified)") {
    const needle = vt.slice(0, 48);
    if (rowVt.includes(needle) || tags.includes(needle)) score += 12;
  }

  const blob = [
    n.company,
    n.video_type,
    n.notes_tags,
    n.hook_opening_line,
    n.core_problem,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  for (const w of sourceWords) {
    if (blob.includes(w)) score += 1;
  }

  if (purpose === "script-creation" && (n.full_script?.length ?? 0) > 80) score += 4;
  if (purpose === "x-caption" && (n.x_caption?.length ?? 0) > 20) score += 4;
  if (purpose === "linkedin-caption" && (n.linkedin_caption?.length ?? 0) > 40)
    score += 4;

  return score;
}

function scoreSocialPost(
  row: ReferenceRow,
  platformNeedle: "x" | "linkedin",
  sourceWords: Set<string>
): number {
  const n = normalizeSocialPostRow(row);
  let score = 0;
  const platform = (n.platform ?? "").toLowerCase();
  if (platformNeedle === "x") {
    if (platform.includes("x") || platform.includes("twitter")) score += 20;
  } else {
    if (platform.includes("linkedin")) score += 20;
  }

  const blob = [n.company, n.hook_line, n.caption, n.engagement_mechanic]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  for (const w of sourceWords) {
    if (blob.includes(w)) score += 1;
  }
  if ((n.caption?.length ?? 0) > 50) score += 4;
  if ((n.hook_line?.length ?? 0) > 10) score += 2;
  if ((n.cta_used?.length ?? 0) > 5) score += 1;
  return score;
}

function formatSocialExample(row: ReferenceRow, index: number): string {
  const n = normalizeSocialPostRow(row);
  const lines: string[] = [];
  lines.push(
    `### Social Reference ${index + 1}${n.company ? ` — ${n.company}` : ""}`
  );
  const meta: [string, string | null][] = [
    ["platform", n.platform],
    ["post_url", n.post_url],
    ["hook_line", n.hook_line],
    ["cta_used", n.cta_used],
    ["engagement_mechanic", n.engagement_mechanic],
    ["script_id_link", n.script_id_link],
  ];
  for (const [k, v] of meta) {
    if (v?.trim()) lines.push(`- ${k}: ${truncate(v, MAX_FIELD)}`);
  }
  if (n.caption?.trim()) {
    lines.push(`- caption_example: ${truncate(n.caption.trim(), MAX_FIELD * 2)}`);
  }
  return lines.join("\n");
}

function formatFormulaGuideBlock(rows: ReferenceRow[], maxItems: number): string {
  const picked = rows.slice(0, maxItems).map(normalizeFormulaGuideRow);
  const parts: string[] = [];
  parts.push("### Nen formula guide (patterns you can apply)");
  for (let i = 0; i < picked.length; i++) {
    const r = picked[i];
    const title = r.pattern_name || `Pattern ${i + 1}`;
    parts.push(`- ${title}`);
    if (r.when_to_use) parts.push(`  - when_to_use: ${truncate(r.when_to_use, 360)}`);
    if (r.ai_prompt_instruction)
      parts.push(`  - instruction: ${truncate(r.ai_prompt_instruction, 520)}`);
    if (r.description) parts.push(`  - description: ${truncate(r.description, 520)}`);
  }
  return parts.join("\n");
}

function pickPrimaryFormula(
  rows: ReferenceRow[],
  videoType: string,
  rawInput: string
): { name: string; instruction: string } | null {
  const vt = (videoType || "").toLowerCase();
  const src = (rawInput || "").toLowerCase();
  const normalized = rows.map(normalizeFormulaGuideRow).filter((r) => r.pattern_name);
  if (!normalized.length) return null;

  const byName = (needle: string) =>
    normalized.find((r) => (r.pattern_name ?? "").toLowerCase().includes(needle));

  const isFundraise =
    vt.includes("fund") ||
    src.includes("raising") ||
    src.includes("we raised") ||
    src.includes("seed") ||
    src.includes("series ");

  const chosen =
    (isFundraise ? byName("raise") : null) ||
    (vt.includes("explainer") ? byName("step-by-step") : null) ||
    byName("problem-first") ||
    normalized[0];

  const name = chosen.pattern_name?.trim();
  const instruction = chosen.ai_prompt_instruction?.trim();
  if (!name || !instruction) return null;
  return { name, instruction };
}

function formatVideoTypeGuidance(
  rows: ReferenceRow[],
  videoTypeNeedle: string
): string {
  const needle = (videoTypeNeedle || "").trim().toLowerCase();
  if (!needle || needle === "(not specified)") return "";

  const normalized = rows.map(normalizeVideoTypeRow).filter((r) => r.video_type);
  const best = normalized
    .map((r) => {
      const vt = (r.video_type ?? "").toLowerCase();
      let score = 0;
      if (vt === needle) score += 50;
      if (vt.includes(needle) || needle.includes(vt)) score += 20;
      return { r, score };
    })
    .sort((a, b) => b.score - a.score)[0];

  if (!best || best.score <= 0) return "";
  const r = best.r;
  const lines: string[] = [];
  lines.push(`### Video type guidance: ${r.video_type}`);
  if (r.description) lines.push(`- description: ${truncate(r.description, 700)}`);
  if (r.avg_length) lines.push(`- avg_length: ${truncate(r.avg_length, 120)}`);
  if (r.best_for) lines.push(`- best_for: ${truncate(r.best_for, 700)}`);
  if (r.production_notes)
    lines.push(`- production_notes: ${truncate(r.production_notes, 700)}`);
  return lines.join("\n");
}

function formatExample(
  row: ReferenceRow,
  index: number,
  purpose: "script-creation" | "x-caption" | "linkedin-caption"
): string {
  const n = normalizeReferenceRow(row);
  const lines: string[] = [];
  lines.push(`### Reference ${index + 1}${n.company ? ` — ${n.company}` : ""}`);
  const meta: [string, string | null][] = [
    ["video_type", n.video_type],
    ["video_length", n.video_length],
    ["raise_amount", n.raise_amount],
    ["valuation", n.valuation],
    ["investors", n.investors],
    ["hook_opening_line", n.hook_opening_line],
    ["core_problem", n.core_problem],
    ["solution_product", n.solution_product],
    ["social_proof_traction", n.social_proof_traction],
    ["cta", n.cta],
    ["key_nen_formulas", n.key_nen_formulas],
    ["notes_tags", n.notes_tags],
  ];
  for (const [k, v] of meta) {
    if (v?.trim()) lines.push(`- ${k}: ${truncate(v, MAX_FIELD)}`);
  }

  if (purpose === "script-creation" && n.full_script?.trim()) {
    const opening = extractOpeningLines(n.full_script.trim(), 3);
    if (opening) {
      lines.push(`- opening_lines_excerpt: ${truncate(opening, 520)}`);
    }
    lines.push(
      `- full_script_excerpt: ${truncate(n.full_script.trim(), MAX_SCRIPT_EXCERPT)}`
    );
  }
  if (purpose === "x-caption" && n.x_caption?.trim()) {
    lines.push(`- x_caption_example: ${truncate(n.x_caption.trim(), MAX_FIELD)}`);
  }
  if (purpose === "linkedin-caption" && n.linkedin_caption?.trim()) {
    lines.push(
      `- linkedin_caption_example: ${truncate(n.linkedin_caption.trim(), MAX_FIELD * 2)}`
    );
  }

  return lines.join("\n");
}

/**
 * Fetches Nen reference rows from Supabase, ranks by video type + word overlap with source, formats for the model.
 */
export async function buildReferenceLibraryContext(
  purpose: "script-creation" | "x-caption" | "linkedin-caption",
  videoType: string,
  rawInput: string
): Promise<string> {
  const sourceWords = tokenizeForOverlap(rawInput.slice(0, 6_000));

  const videosTable =
    process.env.NEN_REFERENCE_LIBRARY_TABLE?.trim() || DEFAULT_REFERENCE_TABLE;
  const socialTable =
    process.env.NEN_SOCIAL_POSTS_TABLE?.trim() || DEFAULT_SOCIAL_POSTS_TABLE;
  const formulaTable =
    process.env.NEN_FORMULA_GUIDE_TABLE?.trim() || DEFAULT_FORMULA_GUIDE_TABLE;
  const videoTypesTable =
    process.env.NEN_VIDEO_TYPES_TABLE?.trim() || DEFAULT_VIDEO_TYPES_TABLE;

  const [videosRes, socialRes, formulaRes, videoTypesRes] = await Promise.all([
    fetchRows(videosTable, FETCH_LIMIT),
    fetchRows(socialTable, FETCH_LIMIT),
    fetchRows(formulaTable, 32),
    fetchRows(videoTypesTable, 64),
  ]);

  const anyRows =
    videosRes.rows.length ||
    socialRes.rows.length ||
    formulaRes.rows.length ||
    videoTypesRes.rows.length;
  if (!anyRows) {
    const msg =
      videosRes.error || socialRes.error || formulaRes.error || videoTypesRes.error;
    if (msg) console.error("[reference library]", msg);
    return getBuiltInNenPatterns(purpose, videoType);
  }

  const parts: string[] = [
    "--- RETRIEVED NEN REFERENCE EXAMPLES ---",
    "Pattern library only. Do not copy phrases. Synthesize original work inspired by structure, pacing, and tone.",
    "",
  ];

  const vtBlock = formatVideoTypeGuidance(videoTypesRes.rows, videoType);
  if (vtBlock) parts.push(vtBlock, "");

  if (formulaRes.rows.length) {
    const primary = pickPrimaryFormula(formulaRes.rows, videoType, rawInput);
    if (primary) {
      parts.push(
        "### PRIMARY FORMULA (follow this order exactly)",
        `- name: ${primary.name}`,
        `- instruction: ${truncate(primary.instruction, 900)}`,
        ""
      );
    }
  }

  if (formulaRes.rows.length) {
    parts.push(formatFormulaGuideBlock(formulaRes.rows, 6), "");
  }

  let total = parts.join("\n").length;

  if (purpose === "script-creation" && videosRes.rows.length) {
    const ranked = [...videosRes.rows].sort(
      (a, b) =>
        scoreRow(b, "script-creation", videoType, sourceWords) -
        scoreRow(a, "script-creation", videoType, sourceWords)
    );

    const anchor = ranked[0];
    const anchorNorm = anchor ? normalizeReferenceRow(anchor) : null;
    const anchorSkeleton = anchor ? buildAnchorSkeleton(anchor) : null;
    if (anchorSkeleton) {
      parts.push(
        "### ANCHOR SCRIPT SKELETON (follow this beat-by-beat)",
        "Use this as the template. Keep the same transitions, line breaks, and cadence.",
        "Replace placeholders with only facts from the user's source material.",
        "If a line requires missing facts, omit that line (do not invent).",
        anchorNorm?.company
          ? `- anchor_company: ${anchorNorm.company}`
          : "- anchor_company: (unknown)",
        "",
        anchorSkeleton,
        ""
      );
    }

    const picked = ranked.slice(0, USE_LIMIT);
    for (let i = 0; i < picked.length; i++) {
      const block = formatExample(picked[i], i, "script-creation");
      if (total + block.length + 2 > MAX_TOTAL_CHARS) break;
      parts.push(block, "");
      total += block.length + 2;
    }
  }

  if ((purpose === "x-caption" || purpose === "linkedin-caption") && socialRes.rows.length) {
    const needle = purpose === "x-caption" ? "x" : "linkedin";
    const ranked = [...socialRes.rows].sort(
      (a, b) =>
        scoreSocialPost(b, needle, sourceWords) -
        scoreSocialPost(a, needle, sourceWords)
    );
    const picked = ranked.slice(0, USE_LIMIT);
    for (let i = 0; i < picked.length; i++) {
      const block = formatSocialExample(picked[i], i);
      if (total + block.length + 2 > MAX_TOTAL_CHARS) break;
      parts.push(block, "");
      total += block.length + 2;
    }
  }

  parts.push("--- END REFERENCE EXAMPLES ---");
  return parts.join("\n");
}
