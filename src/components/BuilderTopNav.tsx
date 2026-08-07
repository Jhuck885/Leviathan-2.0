'use client';

import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/', label: 'Generator' },
  { href: '/om-builder', label: 'O&M Builder' },
] as const;

type Props = {
  onNavigate: (href: string) => void;
};

/**
 * Compact Dashboard | Generator | O&M Builder strip for the builder header.
 * Uses onNavigate so leave-save guard can intercept.
 */
export function BuilderTopNav({ onNavigate }: Props) {
  const pathname = usePathname();

  return (
    <nav className="flex items-center gap-1 flex-1 min-w-0">
      {LINKS.map(({ href, label }) => {
        const active =
          href === '/'
            ? pathname === '/'
            : pathname === href || pathname.startsWith(href + '/');
        return (
          <button
            key={href}
            type="button"
            onClick={() => onNavigate(href)}
            className={
              'text-[11px] font-semibold uppercase tracking-wide px-2 py-1 rounded ' +
              (active
                ? 'bg-white/15 text-white'
                : 'text-white/70 hover:text-white hover:bg-white/10')
            }
          >
            {label}
          </button>
        );
      })}
    </nav>
  );
}
