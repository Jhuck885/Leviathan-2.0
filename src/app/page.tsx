import Link from 'next/link';
import Image from 'next/image';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f5f5f5] flex flex-col">
      {/* Exact original-style header */}
      <header className="bg-mci-charcoal">
        <div className="flex items-stretch border-b-[3px] border-mci-red">
          <div className="flex items-center px-5 py-3 border-r border-gray-700">
            <Image
              src="/MCI_Primary_Red_Logo.png"
              alt="MCI Logo"
              width={140}
              height={36}
              className="h-9 w-auto"
              priority
            />
          </div>
          <div className="flex items-center px-5">
            <span className="text-white text-sm font-semibold tracking-wide">
              Document Control System
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-8">
        <div className="max-w-2xl w-full space-y-6">
          <div className="text-center space-y-2">
            <h1 className="text-2xl font-bold text-mci-charcoal">MCI Document Control</h1>
            <p className="text-sm text-gray-500">
              Generate document numbers and build O&M manuals using the company standard format.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Link
              href="/generator"
              className="block rounded-lg border border-mci-border bg-white p-6 shadow-sm hover:border-mci-red transition-colors"
            >
              <h2 className="text-base font-bold text-mci-charcoal mb-1">Document Number Generator</h2>
              <p className="text-sm text-gray-500">
                Exact MCI format · Register · Superseding · Engineering / Procedure / O&M
              </p>
            </Link>

            <Link
              href="/om-builder"
              className="block rounded-lg border border-mci-border bg-white p-6 shadow-sm hover:border-mci-red transition-colors"
            >
              <h2 className="text-base font-bold text-mci-charcoal mb-1">O&M Manual Builder</h2>
              <p className="text-sm text-gray-500">
                Open from a generated O&M number, or select an existing Current O&M from the register.
              </p>
            </Link>
          </div>

          <p className="text-center text-xs text-gray-400">
            Same workflow as the original prototype · Output branding (Flowtronex / WET) is applied only to the final O&M PDF.
          </p>
        </div>
      </main>

      <footer className="bg-mci-charcoal px-5 py-2 flex justify-between text-[10px] text-gray-500 uppercase tracking-wider">
        <span>MCI Document Control System</span>
        <span className="font-mono">Leviathan</span>
      </footer>
    </div>
  );
}
