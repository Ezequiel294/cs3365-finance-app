"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export interface NavItem {
  label: string;
  href: string;
  badge?: number;
  /** Other paths this item is current on ("Money in and out" marks Dashboard, 004 research R9). */
  also?: string[];
}

function isCurrent(pathname: string, href: string, also: string[] = []) {
  return [href, ...also].some((h) => pathname === h || pathname.startsWith(`${h}/`));
}

/**
 * Primary items in the top bar from 640 px, and in a fixed bottom tab bar below it; the rest,
 * and Sign out, under "More" (class diagram 2b).
 */
export function PrimaryNav({ primary, more, signOutAction }: { primary: NavItem[]; more: NavItem[]; signOutAction: () => Promise<void> }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const link = (item: NavItem, extra = "") => {
    const current = isCurrent(pathname, item.href, item.also);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={current ? "page" : undefined}
        className={`inline-flex min-h-11 items-center gap-1 border-b-2 px-2 text-sm ${current ? "border-accent font-semibold" : "border-transparent text-text-secondary hover:text-text"} ${extra}`}
      >
        {item.label}
        {item.badge ? (
          <span className="rounded-full bg-text px-1.5 text-xs font-semibold text-surface" aria-label={`${item.badge} to review`}>
            {item.badge}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <>
      {primary.length ? <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">{primary.map((i) => link(i))}</nav> : null}
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex min-h-11 items-center rounded-[6px] px-3 text-sm text-text-secondary hover:bg-page hover:text-text sm:min-h-9"
        >
          More ▾
        </button>
        {open ? (
          <div role="menu" className="absolute right-0 z-40 mt-1 w-56 rounded-[8px] border border-border bg-surface py-1 shadow-md">
            {more.map((item) => (
              <Link
                key={item.href}
                role="menuitem"
                href={item.href}
                aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
                className="block min-h-11 px-4 py-3 text-sm hover:bg-page aria-[current=page]:font-semibold"
              >
                {item.label}
              </Link>
            ))}
            <form action={signOutAction}>
              <button type="submit" role="menuitem" className="block min-h-11 w-full px-4 py-3 text-left text-sm hover:bg-page">
                Sign out
              </button>
            </form>
          </div>
        ) : null}
      </div>
      {primary.length ? (
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-border bg-surface sm:hidden">
          {primary.map((i) => link(i, "flex-1 justify-center"))}
        </nav>
      ) : null}
    </>
  );
}
