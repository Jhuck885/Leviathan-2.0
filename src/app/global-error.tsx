'use client';

import './globals.css';
import { ErrorScreen } from '@/components/ErrorScreen';

/** The root layout itself crashed: this replaces it, so it brings its own html and body. */
export default function GlobalError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f0f2f5]">
        <ErrorScreen error={error} where="global" offerExport />
      </body>
    </html>
  );
}
