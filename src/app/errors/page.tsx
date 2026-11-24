import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isOwner } from '@/lib/owner';
import { AppNav } from '@/components/AppNav';
import { listClientErrors } from '@/lib/client-error-store';
import { CLIENT_ERROR_KEEP, ERRORS_NONE, ERRORS_NOT_SET_UP } from '@/lib/client-error';

export const metadata: Metadata = { title: 'Errors' };
export const dynamic = 'force-dynamic';


const when = (d: Date) =>
  d.toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }) + ' CT';

/** Owner only: the newest crashes reported by pages and the server (read-only). */
export default async function ErrorsPage() {
  const session = await getServerSession(authOptions);
  if (!isOwner(session?.user?.email)) notFound();
  const rows = await listClientErrors(200);
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />
      <main className="max-w-[1200px] mx-auto p-6">
        <h1 className="text-lg font-semibold text-mci-charcoal mb-1">Errors</h1>
        <p className="text-sm text-gray-600 mb-4">Newest first. The last {CLIENT_ERROR_KEEP} are kept.</p>
        {rows === null ? (
          <p className="text-sm text-gray-700 bg-white border border-mci-border rounded p-4" data-testid="errors-not-set-up">
            {ERRORS_NOT_SET_UP}
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-700 bg-white border border-mci-border rounded p-4" data-testid="errors-none">
            {ERRORS_NONE}
          </p>
        ) : (
          <div className="bg-white border border-mci-border rounded overflow-x-auto">
            <table className="w-full text-sm" data-testid="errors-table">
              <thead className="bg-gray-50 text-xs uppercase text-gray-600">
                <tr>
                  <th className="p-2 font-bold text-center">When</th>
                  <th className="p-2 font-bold text-center">Where</th>
                  <th className="p-2 font-bold text-center">Page</th>
                  <th className="p-2 font-bold text-center">Who</th>
                  <th className="p-2 font-bold text-center">Error</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100 align-top">
                    <td className="p-2 whitespace-nowrap">{when(r.createdAt)}</td>
                    <td className="p-2 whitespace-nowrap">{r.where}</td>
                    <td className="p-2 break-all">{r.path}</td>
                    <td className="p-2 whitespace-nowrap">{r.email || 'server'}</td>
                    <td className="p-2">
                      <details>
                        <summary className="cursor-pointer">{r.message}</summary>
                        <pre className="text-xs whitespace-pre-wrap mt-1 text-gray-700">
                          {[r.digest && 'Reference: ' + r.digest, r.userAgent, r.stack].filter(Boolean).join('\n')}
                        </pre>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
