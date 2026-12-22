import { ThinkLand } from "@/components/ui/ThinkLand";

/** The lake and the title, which paint before any thread has loaded. */
export function ThinkHeader() {
  return (
    <>
      <ThinkLand />
      <h1 className="home-title font-heading text-[var(--text-1)]">Think</h1>
      <p className="think-lede">Ideas with room to grow</p>
    </>
  );
}

const block = "animate-pulse bg-[var(--surface-hover)]";

/** The desk's shape while the threads load. */
export function ThinkLoading() {
  return (
    <div aria-hidden="true">
      <div className="do-toolbar mt-2">
        <div className={`h-6 w-52 rounded-lg ${block}`} />
        <div className={`size-11 rounded-full md:w-36 ${block}`} />
      </div>
      <div className="think-desk">
        <div className={`h-64 rounded-[26px] ${block}`} />
        <div className={`h-52 rounded-[22px] md:h-64 ${block}`} />
      </div>
    </div>
  );
}
