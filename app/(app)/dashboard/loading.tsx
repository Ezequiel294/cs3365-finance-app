/** Placeholders in the shape of the dashboard, with no figure in them (FR-027, S1.10). */
export default function DashboardLoading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="mb-3 h-7 w-40 rounded bg-border" />
      <div className="mb-4 h-10 w-64 rounded bg-border" />
      <div className="mb-6 grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-[72px] rounded-[8px] bg-border" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-64 rounded-[8px] bg-border" />
        <div className="h-64 rounded-[8px] bg-border" />
      </div>
      <div className="mt-4 h-56 rounded-[8px] bg-border" />
    </div>
  );
}
