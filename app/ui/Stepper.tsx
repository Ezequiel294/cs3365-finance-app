/** Numbered steps with the current one marked (class diagram 2b). */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="mb-6 flex flex-wrap gap-3 text-sm">
      {steps.map((label, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        return (
          <li key={label} aria-current={state === "current" ? "step" : undefined} className="flex items-center gap-2">
            <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${state === "current" ? "bg-accent text-white" : state === "done" ? "bg-good text-white" : "border border-border text-text-secondary"}`}>
              {i + 1}
            </span>
            <span className={state === "current" ? "font-medium" : "text-text-secondary"}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
