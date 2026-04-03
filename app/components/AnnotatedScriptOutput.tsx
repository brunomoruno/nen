"use client";

import { useCallback, useId, useRef, useState } from "react";
import {
  type ScriptSegment,
  segmentsCoverScript,
} from "@/lib/scriptSegmentShared";

type TipState = { x: number; y: number; text: string };

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

export function AnnotatedScriptOutput({
  script,
  segments,
  className,
}: {
  script: string;
  segments: ScriptSegment[] | null | undefined;
  className?: string;
}) {
  const tipId = useId();
  const [tip, setTip] = useState<TipState | null>(null);
  const activeSeg = useRef<number | null>(null);

  const hide = useCallback(() => {
    activeSeg.current = null;
    setTip(null);
  }, []);

  const showForSegment = useCallback(
    (index: number, text: string, clientX: number, clientY: number) => {
      activeSeg.current = index;
      const margin = 8;
      const boxW = 320;
      const boxH = 160;
      setTip({
        text,
        x: clamp(clientX + 14, margin, window.innerWidth - boxW - margin),
        y: clamp(clientY + 18, margin, window.innerHeight - boxH - margin),
      });
    },
    []
  );

  const moveTip = useCallback((clientX: number, clientY: number) => {
    setTip((prev) => {
      if (!prev) return prev;
      const margin = 8;
      const boxW = 320;
      const boxH = 160;
      return {
        ...prev,
        x: clamp(clientX + 14, margin, window.innerWidth - boxW - margin),
        y: clamp(clientY + 18, margin, window.innerHeight - boxH - margin),
      };
    });
  }, []);

  const useSegments =
    segments &&
    segments.length > 0 &&
    segmentsCoverScript(script, segments);

  if (!useSegments) {
    return (
      <div className={className} aria-live="polite">
        {script || (
          <span className="text-zinc-400 lowercase">
            output will show here.
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative ${className ?? ""}`}
      aria-live="polite"
      onMouseLeave={hide}
    >
      <p className="mb-2 text-xs font-normal normal-case text-zinc-500">
        hover highlighted parts for a short explanation.
      </p>
      <div className="whitespace-pre-wrap normal-case">
        {segments!.map((seg, i) => (
          <span
            key={i}
            tabIndex={0}
            className="cursor-help border-b border-dotted border-zinc-300 decoration-zinc-300 underline-offset-[3px] transition-colors hover:border-zinc-500 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-1"
            aria-describedby={tip && activeSeg.current === i ? tipId : undefined}
            onMouseEnter={(e) => showForSegment(i, seg.why, e.clientX, e.clientY)}
            onMouseMove={(e) => {
              if (activeSeg.current === i) moveTip(e.clientX, e.clientY);
            }}
            onFocus={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              showForSegment(i, seg.why, r.left, r.bottom + 4);
            }}
            onBlur={hide}
          >
            {seg.text}
          </span>
        ))}
      </div>

      {tip ? (
        <div
          id={tipId}
          role="tooltip"
          className="pointer-events-none fixed z-50 max-w-sm rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs leading-snug text-zinc-800 shadow-lg"
          style={{ left: tip.x, top: tip.y }}
        >
          {tip.text}
        </div>
      ) : null}
    </div>
  );
}
