import type { Metadata } from 'next';
import Link from 'next/link';
import { AppNav } from '@/components/AppNav';

export const metadata: Metadata = { title: 'Page not found' };

/** Unknown URL (signed in; signed-out visitors are sent to login first). */
export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />
      <main className="max-w-[960px] mx-auto p-6">
        <div className="bg-white border border-mci-border rounded-lg p-8 shadow-sm text-center" data-testid="not-found">
          <h1 className="text-lg font-bold text-mci-charcoal mb-2">Page not found</h1>
          <p className="text-sm text-gray-600 mb-6">This address doesn&apos;t match a page in MCI Carta.</p>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-[#1565A3] text-white border border-[#1565A3] hover:bg-[#0F4F82]"
          >
            Go to Dashboard
          </Link>
        </div>
      </main>
    </div>
  );
}
