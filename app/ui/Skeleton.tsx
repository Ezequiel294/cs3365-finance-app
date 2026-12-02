/** Grey blocks in the shape of a page while it loads (loading.tsx). */
export function Skeleton({ rows = 3, tiles = 0 }: { rows?: number; tiles?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="mb-6 h-7 w-48 rounded bg-border" />
      {tiles ? (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: tiles }, (_, i) => (
            <div key={i} className="h-20 rounded-[8px] bg-border" />
          ))}
        </div>
      ) : null}
      <div className="rounded-[8px] border border-border bg-surface p-6">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="mb-3 h-5 rounded bg-border last:mb-0" />
        ))}
      </div>
    </div>
  );
}
