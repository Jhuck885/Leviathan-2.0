import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-mci-charcoal flex flex-col">
      {/* Header */}
      <header className="border-b-4 border-mci-red px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="text-white font-bold text-xl tracking-tight">LEVIATHAN</span>
          <span className="text-mci-red text-sm font-semibold uppercase tracking-widest">
            MCI Document Control
          </span>
        </div>
        <span className="text-gray-500 text-xs font-mono">v0.4 · Next.js Scaffold</span>
      </header>

      <main className="flex-1 flex items-center justify-center p-8">
        <div className="max-w-2xl w-full space-y-8">
          <div className="text-center space-y-3">
            <h1 className="text-3xl font-bold text-white">Document Control & O&M SaaS</h1>
            <p className="text-gray-400 text-sm">
              Evolving the static prototype into a production-grade system ready for SharePoint.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Link
              href="/generator"
              className="block rounded-lg border border-gray-700 bg-gray-900 p-6 hover:border-mci-red transition-colors"
            >
              <h2 className="text-lg font-semibold text-white mb-1">Document Number Generator</h2>
              <p className="text-sm text-gray-400">
                Exact MCI format · Register · Superseding · Engineering / Procedure / O&M
              </p>
            </Link>

            <Link
              href="/om-builder"
              className="block rounded-lg border border-gray-700 bg-gray-900 p-6 hover:border-mci-red transition-colors"
            >
              <h2 className="text-lg font-semibold text-white mb-1">O&M Manual Builder</h2>
              <p className="text-sm text-gray-400">
                Flowtronex & WET templates · Structured sections · PDF generation
              </p>
            </Link>
          </div>

          <div className="rounded-lg border border-gray-800 bg-gray-950 p-4 text-xs text-gray-500 space-y-1">
            <p><span className="text-mci-red font-semibold">Status:</span> Scaffold complete · Domain models & repository interfaces in place</p>
            <p><span className="text-mci-red font-semibold">Next:</span> Port Document Number Generator logic + Prisma + localStorage → Repository</p>
            <p className="pt-2 text-gray-600">Legacy static pages remain available during migration.</p>
          </div>
        </div>
      </main>

      <footer className="border-t border-gray-800 px-6 py-3 flex justify-between text-xs text-gray-600">
        <span>Motor Controls Inc. · Document Control System</span>
        <span className="font-mono">Leviathan</span>
      </footer>
    </div>
  );
}
