interface WorkspaceSkeletonProps {
  label: string;
}

/** Calm placeholder that mirrors the map workspace layout while data loads. */
export function WorkspaceSkeleton({ label }: WorkspaceSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="view-enter flex flex-1 flex-col-reverse lg:h-[calc(100vh-60px)] lg:flex-row"
    >
      <span className="sr-only">{label}</span>
      <aside className="frost-rail w-full space-y-4 border-t p-4 lg:w-[360px] lg:shrink-0 lg:border-t-0 lg:border-r">
        <div className="flex items-center justify-between">
          <div className="skeleton h-5 w-40" />
          <div className="skeleton h-5 w-20 rounded-full" />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-[72px] rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-10" />
          ))}
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-2 rounded-xl border border-slate-100 bg-white p-3">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-4 w-4/5" />
            <div className="skeleton h-3 w-3/5" />
          </div>
        ))}
      </aside>
      <div className="relative h-[54vh] min-h-[340px] flex-1 overflow-hidden bg-[#e6edf5] lg:h-auto">
        <div className="skeleton absolute inset-0 rounded-none opacity-60" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="ui-floating flex items-center gap-3 px-4 py-3 text-sm font-medium text-slate-700">
            <span className="live-dot" aria-hidden="true" />
            {label}
          </div>
        </div>
      </div>
    </div>
  );
}
