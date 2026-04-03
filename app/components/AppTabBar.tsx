"use client";

import Link from "next/link";
import { HOME_HEADLINE } from "@/lib/homeHeadline";

type AppTab = "hisoka" | "beans";

export function AppTabBar({ activeTab }: { activeTab: AppTab }) {
  const onBeans = activeTab === "beans";

  return (
    <div className="flex flex-col items-center gap-4 px-3 pt-8 sm:pt-10">
      <Link
        href="/"
        className={`max-w-[min(100%,22rem)] text-balance text-center text-xs font-normal leading-snug tracking-wide transition focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
          onBeans
            ? "text-white/40 hover:text-white/70 focus-visible:ring-white/30 focus-visible:ring-offset-black"
            : "text-zinc-400 hover:text-zinc-600 focus-visible:ring-zinc-400 focus-visible:ring-offset-zinc-50"
        }`}
      >
        {HOME_HEADLINE}
      </Link>
      <div
        role="tablist"
        aria-label="app"
        className={`inline-flex rounded-full p-0.5 shadow-sm ${
          onBeans
            ? "border border-white/15 bg-white/10"
            : "border border-zinc-200 bg-white"
        }`}
      >
        <Link
          href="/hisoka"
          role="tab"
          aria-selected={activeTab === "hisoka"}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 ${
            activeTab === "hisoka"
              ? onBeans
                ? "bg-white text-black"
                : "bg-zinc-900 text-white"
              : onBeans
                ? "text-white/70 hover:text-white"
                : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          hisoka
        </Link>
        <Link
          href="/beans"
          role="tab"
          aria-selected={activeTab === "beans"}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 ${
            activeTab === "beans"
              ? onBeans
                ? "bg-white text-black"
                : "bg-zinc-900 text-white"
              : onBeans
                ? "text-white/70 hover:text-white"
                : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          beans
        </Link>
      </div>
    </div>
  );
}
