import Link from "next/link";

export interface TabItem {
  label: string;
  value: string;
  count?: number;
}

/** Views of one page as links; the current tab is in the URL (class diagram 2b). */
export function Tabs({ items, current, basePath }: { items: TabItem[]; current: string; basePath: string }) {
  return (
    <nav className="flex flex-wrap gap-1 border-b border-border" aria-label="Tabs">
      {items.map((item) => {
        const active = item.value === current;
        return (
          <Link
            key={item.value}
            href={`${basePath}?tab=${item.value}`}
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
