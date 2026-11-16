import { Fragment } from 'react';

/** Splits a document number after each dash (-, –, —) so a line break can only fall there. */
export function docNumberParts(num: string): string[] {
  return String(num || '').match(/[^-–—]+[-–—]*|[-–—]+/g) ?? [];
}

/**
 * A document number that wraps after a dash (or at a space) first; a part wider than the
 * column still breaks inside so it never spills out.
 */
export function DocNumberText({ value, className }: { value: string; className?: string }) {
  const parts = docNumberParts(value);
  return (
    <span className={className} style={{ overflowWrap: 'anywhere' }}>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {p}
          {i < parts.length - 1 ? <wbr /> : null}
        </Fragment>
      ))}
    </span>
  );
}
