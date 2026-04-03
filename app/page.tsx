import Link from "next/link";
import { HOME_HEADLINE } from "@/lib/homeHeadline";

export default function Home() {
  return (
    <div className="relative min-h-screen bg-zinc-50 lowercase">
      <div className="relative z-0 w-full px-6 pt-[clamp(5rem,30vh,12rem)] sm:px-10 sm:pt-[clamp(6rem,34vh,14rem)]">
        <h1 className="mx-auto w-full max-w-3xl px-2 text-balance text-center text-xl font-semibold tracking-tight text-zinc-900 sm:text-2xl">
          {HOME_HEADLINE}
        </h1>
      </div>
      <nav
        className="pointer-events-auto absolute left-[2.5in] top-1/2 z-50 flex -translate-y-1/2 flex-col items-start gap-1"
        aria-label="choose app"
      >
        <Link
          href="/hisoka"
          className="cursor-pointer text-left text-sm font-semibold tracking-tight text-zinc-500 transition hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-50"
        >
          hisoka
        </Link>
        <Link
          href="/beans"
          className="cursor-pointer text-left text-sm font-semibold tracking-tight text-zinc-500 transition hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-50"
        >
          beans
        </Link>
      </nav>
    </div>
  );
}
