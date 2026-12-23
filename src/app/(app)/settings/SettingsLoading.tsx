const block = "animate-pulse bg-[var(--surface-hover)]";

/** The page's shape while it loads. */
export function SettingsLoading() {
  return (
    <div aria-hidden="true" className="settings-page" data-open="list">
      <div className="settings-list">
        {Array.from({ length: 7 }, (_, i) => (
          <div
            key={i}
            className="flex min-h-[50px] items-center px-3.5 max-md:min-h-[68px]"
          >
            <div className={`h-4 w-32 rounded-lg ${block}`} />
          </div>
        ))}
      </div>
      <div className="settings-section">
        <div className={`h-8 w-40 rounded-lg ${block}`} />
        <div className={`h-44 rounded-[18px] ${block}`} />
      </div>
    </div>
  );
}
