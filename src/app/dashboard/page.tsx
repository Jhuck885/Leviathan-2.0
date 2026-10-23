import { DraftsList } from '@/components/DraftsList';
import { NewUnnumberedManual } from '@/components/NewUnnumberedManual';
import { AppNav } from '@/components/AppNav';
import Link from 'next/link';


export default function DashboardPage() {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />

      <main className="max-w-[960px] mx-auto px-3.5 py-6 pb-16">
        <div className="mb-5">
          <h1 className="text-lg font-bold text-mci-charcoal">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Open a saved draft or start a new O&amp;M document.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 mb-6">
          <Link
            href="/document-register#generator"
            className="bg-white border border-mci-border rounded-md p-4 hover:border-mci-red/50 hover:shadow-sm transition-shadow"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-mci-red mb-1">
              New document
            </div>
            <div className="text-sm font-semibold text-mci-charcoal">
              Document Number Generator
            </div>
            <p className="text-[12px] text-gray-500 mt-1">
              Create MCI–TYPE–PROJ… numbers, then open the O&amp;M Builder.
            </p>
          </Link>

          <Link
            href="/om-builder"
            className="bg-white border border-mci-border rounded-md p-4 hover:border-mci-red/50 hover:shadow-sm transition-shadow"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
              Continue
            </div>
            <div className="text-sm font-semibold text-mci-charcoal">O&amp;M Builder</div>
            <p className="text-[12px] text-gray-500 mt-1">
              Resume the last document context in this browser, or open a draft below.
            </p>
          </Link>

          <NewUnnumberedManual />
        </div>

        <DraftsList />
      </main>
    </div>
  );
}
