export type ScriptSegment = {
  text: string;
  why: string;
};

export function segmentsCoverScript(
  script: string,
  segments: ScriptSegment[]
): boolean {
  if (!segments.length) return false;
  return segments.map((s) => s.text).join("") === script;
}
