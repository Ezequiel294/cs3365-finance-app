export default function AuthLoading() {
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
      <div aria-busy="true" aria-label="Loading" className="h-80 w-full max-w-[400px] animate-pulse rounded-[8px] border border-border bg-surface" />
    </main>
  );
}
