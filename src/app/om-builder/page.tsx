/**
 * O&M Manual Builder page.
 * Will become a template-driven form that switches between Flowtronex and WET
 * structures based on the document number's project type.
 */

import Link from 'next/link';

export default function OmBuilderPage() {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <header className="bg-mci-charcoal border-b-[3px] border-mci-red px-5 py-3 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-white font-bold tracking-tight hover:text-mci-red transition-colors">
            LEVIATHAN
          </Link>
          <span className="text-gray-400 text-sm">O&M Document Builder</span>
        </div>
        <span className="text-xs text-gray-500 font-mono">Template-driven · Dual branding</span>
      </header>

      <main className="max-w-3xl mx-auto p-8">
        <div className="bg-white border border-mci-border rounded-lg p-8 shadow-sm">
          <h1 className="text-xl font-bold text-mci-charcoal mb-2">O&M Manual Builder</h1>
          <p className="text-sm text-gray-600 mb-6">
            This page will load the correct template (Flowtronex or WET) based on the project type
            in the document number, then render a structured form + live preview + PDF generation.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 mb-6">
            <div className="rounded-md border border-gray-200 p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">Flowtronex</div>
              <div className="text-sm font-semibold">PS / CP / FB</div>
              <div className="text-xs text-gray-500 mt-1">Pump Station style structure</div>
            </div>
            <div className="rounded-md border border-gray-200 p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-wet-blue mb-1">WET</div>
              <div className="text-sm font-semibold">TRT</div>
              <div className="text-xs text-gray-500 mt-1">Treatment / RO style structure</div>
            </div>
          </div>
          <div className="rounded-md bg-blue-50 border border-blue-100 p-4 text-sm text-blue-900">
            <strong>Next:</strong> Extract full section trees from the official manuals and wire the form renderer.
          </div>
          <div className="mt-6">
            <Link href="/" className="text-sm text-mci-red hover:underline">
              ← Back to home
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
