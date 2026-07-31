/**
 * Document Number Generator page.
 * Will be fully ported from the original index.html in the next increment.
 * For now this is a placeholder so the home links resolve.
 */

import Link from 'next/link';

export default function GeneratorPage() {
  return (
    <div className="min-h-screen bg-[#f5f5f5]">
      <header className="bg-mci-charcoal border-b-[3px] border-mci-red px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-white font-bold tracking-tight hover:text-mci-red transition-colors">
            LEVIATHAN
          </Link>
          <span className="text-gray-400 text-sm">Document Number Generator</span>
        </div>
        <span className="text-xs text-gray-500 font-mono">Coming next</span>
      </header>

      <main className="max-w-3xl mx-auto p-8">
        <div className="bg-white border border-mci-border rounded-lg p-8 shadow-sm">
          <h1 className="text-xl font-bold text-mci-charcoal mb-2">Document Number Generator</h1>
          <p className="text-sm text-gray-600 mb-6">
            The full generator (exact MCI format, taxonomies, superseding logic, and register) is being
            ported from the original static prototype into this Next.js app using the repository pattern.
          </p>
          <div className="rounded-md bg-mci-red-light border border-mci-red-mid p-4 text-sm text-mci-red-dark">
            <strong>Next increment:</strong> Port the complete form + live preview + register table,
            wired to <code className="font-mono text-xs">LocalDocumentRegisterRepository</code>.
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
