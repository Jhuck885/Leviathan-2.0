import { Fragment } from 'react';

/** Splits a document number after each dash (-, –, —) so a line break can only fall there. */
export function docNumberParts(num: string): string[] {
  return String(num || '').match(/[^-–—]+[-–—]*|[-–—]+/g) ?? [];
}

/** A document number that wraps only after a dash, never inside a token like REV0.1. */
export function DocNumberText({ value, className }: { value: string; className?: string }) {
  const parts = docNumberParts(value);
  return (
    <span className={className} style={{ wordBreak: 'keep-all', overflowWrap: 'normal' }}>
      {parts.map((p, i) => (
        <Fragment key={i}>
          <span className="whitespace-nowrap">{p}</span>
          {i < parts.length - 1 ? <wbr /> : null}
        </Fragment>
      ))}
    </span>
  );
}
