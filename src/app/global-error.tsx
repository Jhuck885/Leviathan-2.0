'use client';

import './globals.css';
import { ErrorScreen } from '@/components/ErrorScreen';

/**
 * The root layout itself crashed: this replaces it, so it brings its own html and body. It can
 * catch a crash on any page, so Export (and "changes are kept") only on the builder's address.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <ErrorScreen error={error} where="global" offerExport="builder-path" />
      </body>
    </html>
  );
}
