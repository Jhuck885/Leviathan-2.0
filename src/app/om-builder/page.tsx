'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { OmContext } from '@/domain/types';

export default function OmBuilderPage() {
  const [ctx, setCtx] = useState<OmContext | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('mci_om_context');
      if (raw) {
        setCtx(JSON.parse(raw));
      }
    } catch {
      // ignore
    }
    setChecked(true);
  }, []);

  if (!checked) {
    return (
      <div className="min-h-screen bg-[#f0f2f5] flex items-center justify-center">
        <p className="text-sm text-gray-400">Loading…</p>
      </div>
    );
  }

  // Same behavior as original: if no context, prompt user to generate a number first
  if (!ctx) {
    return (
      <div className="min-h-screen bg-[#f0f2f5]">
        <header className="bg-mci-charcoal border-b-[3px] border-mci-red px-5 py-3 flex items-center gap-4">
          <Image
            src="/MCI_Primary_Red_Logo.png"
            alt="MCI"
            width={120}
            height={32}
            className="h-8 w-auto"
          />
          <span className="text-white text-sm font-medium">O&M Document Builder</span>
        </header>
        <main className="max-w-lg mx-auto p-8">
          <div className="bg-white border border-mci-border rounded-lg p-8 shadow-sm text-center">
            <h1 className="text-lg font-bold text-mci-charcoal mb-2">No document selected</h1>
            <p className="text-sm text-gray-600 mb-6">
              Generate a document number first (O&M category), add it to the register, then open the O&M Builder from there.
              This is the same workflow as the original system.
            </p>
            <Link
              href="/generator"
              className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-mci-red text-white hover:bg-mci-red-dark"
            >
              ← Go to Document Number Generator
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <header className="bg-mci-charcoal border-b-[3px] border-mci-red px-5 h-14 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-4">
          <Image
            src="/MCI_Primary_Red_Logo.png"
            alt="MCI"
            width={120}
            height={32}
            className="h-8 w-auto"
          />
          <span className="text-white text-sm font-medium">O&M Document Builder</span>
        </div>
        <div className="font-mono text-xs text-amber-200 bg-white/10 px-2.5 py-1 rounded">
          {ctx.documentNumber}
        </div>
      </header>

      <div className="max-w-[960px] mx-auto px-3.5 py-4">
        <Link href="/generator" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-mci-red mb-3.5">
          ← Back to Document Number Generator
        </Link>

        <div className="bg-white border border-mci-border rounded-md p-3.5 mb-4 grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
              Document Number
            </label>
            <div className="text-sm font-medium font-mono">{ctx.documentNumber}</div>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
              Document Type
            </label>
            <div className="text-sm font-medium">
              {ctx.docType} – {ctx.docTypeName}
            </div>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
              Client
            </label>
            <div className="text-sm font-medium">{ctx.client || '—'}</div>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
              Project
            </label>
            <div className="text-sm font-medium">
              {ctx.projectType} {ctx.projectNumber}
              {ctx.description ? ` · ${ctx.description}` : ''}
            </div>
          </div>
        </div>

        <div className="bg-white border border-mci-border rounded-lg p-8 shadow-sm">
          <h2 className="text-base font-bold text-mci-charcoal mb-2">O&M content editor</h2>
          <p className="text-sm text-gray-600 mb-4">
            Full section form (Flowtronex or WET template based on project type) will be rendered here in the next increment.
            The document number and context above are already loaded exactly as in the original prototype.
          </p>
          <div className="rounded-md bg-mci-red-light border border-mci-red-mid p-4 text-sm text-mci-red-dark">
            Template selection is driven by project type:
            <strong className="ml-1">
              {ctx.projectType === 'TRT' ? 'WET (Treatment)' : 'Flowtronex family'}
            </strong>
            . Branding is applied only to the final PDF output.
          </div>
        </div>
      </div>
    </div>
  );
}
