const block = "animate-pulse bg-[var(--surface-hover)]";

/** The list's shape while it loads. */
export function TrashLoading() {
  return (
    <div role="status" aria-label="Loading trash" className="trash-list">
      {[0, 1, 2].map((i) => (
        <div key={i} className="trash-item">
          <div className={`size-[42px] shrink-0 rounded-[13px] ${block}`} />
          <div className="trash-text space-y-2.5 py-1">
            <div className={`h-5 w-40 rounded-lg ${block}`} />
            <div className={`h-4 w-52 max-w-full rounded-lg ${block}`} />
          </div>
          <div className="trash-acts">
            <div className={`h-11 w-28 rounded-full ${block}`} />
          </div>
        </div>
      ))}
    </div>
  );
}
