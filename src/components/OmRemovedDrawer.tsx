'use client';

import { useState } from 'react';

export function OmRemovedDrawer(props: {
  items: { id: string; label: string }[];
  onRestore: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!props.items.length) return null;
  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-[11px] font-semibold text-gray-600 hover:text-mci-charcoal underline-offset-2 hover:underline"
      >
        {open ? 'Hide' : 'Restore removed'} ({props.items.length})
      </button>
      {open ? (
        <div className="mt-2 rounded border border-gray-200 bg-white px-3 py-2 max-h-40 overflow-y-auto">
          {props.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => props.onRestore(item.id)}
              className="block w-full text-left text-[11px] py-0.5 text-gray-700 hover:text-mci-red"
            >
              Restore {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
