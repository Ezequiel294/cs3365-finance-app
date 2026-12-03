import Link from "next/link";

export interface TabItem {
  label: string;
  value: string;
  count?: number;
  /** Where the tab links; without it, `basePath?tab=value` (004: links that keep other parameters). */
  href?: string;
}

/** Views of one page as links; the current tab is in the URL (class diagram 2b). */
export function Tabs({ items, current, basePath, label = "Tabs" }: { items: TabItem[]; current: string; basePath: string; label?: string }) {
  return (
    <nav className="flex flex-wrap gap-1 border-b border-border" aria-label={label}>
      {items.map((item) => {
        const active = item.value === current;
        return (
          <Link
            key={item.value}
            href={item.href ?? `${basePath}?tab=${item.value}`}
            aria-current={active ? "page" : undefined}
            className={`min-h-11 inline-flex items-center gap-1 border-b-2 px-3 text-sm ${active ? "border-accent font-semibold" : "border-transparent text-text-secondary hover:text-text"}`}
          >
            {item.label}
            {item.count ? <span className="text-text-secondary">({item.count})</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
