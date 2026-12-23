const block = "animate-pulse bg-[var(--surface-hover)]";

/** The list's shape while it loads. */
export function RememberLoading() {
  return (
    <div aria-hidden="true">
      <div className="remember-bar">
        <div className="remember-search">
          <div className={`h-5 w-48 rounded-lg ${block}`} />
        </div>
        <div className={`size-11 shrink-0 rounded-full md:w-32 ${block}`} />
      </div>
      <div className="remember-list">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="remember-item">
            <div className={`size-[42px] shrink-0 rounded-[13px] ${block}`} />
            <div className="flex-1 space-y-2.5 py-1">
              <div className={`h-5 w-32 rounded-lg ${block}`} />
              <div className={`h-4 w-52 max-w-full rounded-lg ${block}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
