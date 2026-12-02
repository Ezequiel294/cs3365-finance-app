/** Placeholders in the shape of "Money in and out", with no figure in them (FR-027). */
export default function CashflowLoading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="mb-3 h-7 w-48 rounded bg-border" />
      <div className="mb-4 h-10 w-64 rounded bg-border" />
      <div className="mb-6 grid grid-cols-2 gap-2 lg:grid-cols-3 lg:gap-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-[72px] rounded-[8px] bg-border" />
        ))}
      </div>
      <div className="h-72 rounded-[8px] bg-border" />
      <div className="mt-4 h-48 rounded-[8px] bg-border" />
    </div>
  );
}
