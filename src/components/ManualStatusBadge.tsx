'use client';

/** Working / Master badges (Designer spec-rev3 §1). Replaces the Master/Working dropdown. */

export type BadgeKind = 'working' | 'working-unlinked' | 'working-duplicate' | 'master';

const STYLES: Record<BadgeKind, { label: string; className: string; title: string }> = {
  working: {
    label: 'Working',
    className: 'text-[#4A4A4A] bg-[#F5F5F5] border-[#E0E0E0]',
    title: 'Working copy. Only you can see it.',
  },
  'working-unlinked': {
    label: 'Working · unlinked',
    className: 'text-[#4A4A4A] bg-[#F5F5F5] border-[#E0E0E0]',
    title: 'Its Master was deleted.',
  },
  'working-duplicate': {
    label: 'Working · duplicate',
    className: 'text-[#4A4A4A] bg-[#F5F5F5] border-[#E0E0E0]',
    title: 'Another Working is linked to this Master.',
  },
  master: {
    label: 'Master',
    className: 'text-[#1B7A43] bg-[#E8F3EC] border-[#B7D9C3]',
    title: '', // set by caller (owner vs other)
  },
};

export function ManualStatusBadge({
  kind,
  owner = false,
  className = '',
}: {
  kind: BadgeKind;
  owner?: boolean;
  className?: string;
}) {
  const s = STYLES[kind];
  const title =
    kind === 'master'
      ? owner
        ? 'Your saves go live for everyone.'
        : 'Master. Read-only.'
      : s.title;
  return (
    <span
      data-manual-badge={kind}
      data-manual-label={kind === 'master' ? 'Master' : 'Working'}
      title={title}
      className={
        `inline-flex items-center h-5 px-1.5 rounded border text-[11px] font-semibold leading-none ` +
        `${s.className} ${className}`
      }
    >
      {kind.startsWith('working') ? (
        <span aria-hidden className="mr-1 text-[10px]">
          🔒
        </span>
      ) : null}
      {s.label}
    </span>
  );
}
