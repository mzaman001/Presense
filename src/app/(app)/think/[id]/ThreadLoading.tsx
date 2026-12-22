import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** The way back to the list, on the lake. */
export function ThreadBack() {
  return (
    <Link href="/think" className="thread-back">
      <ChevronLeft aria-hidden="true" className="size-[18px]" />
      Think
    </Link>
  );
}

const block = "animate-pulse rounded-lg bg-[var(--surface-hover)]";

/** A thread's shape while it loads. */
export function ThreadLoading() {
  return (
    <div aria-hidden="true" className="thread-page">
      <div className="space-y-6">
        <div className={`h-11 w-3/4 ${block}`} />
        <div className={`h-5 w-56 ${block}`} />
        <div className={`mt-10 ml-8 h-16 ${block}`} />
        <div className={`ml-8 h-16 w-5/6 ${block}`} />
      </div>
    </div>
  );
}
