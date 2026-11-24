'use client';

import { ErrorScreen } from '@/components/ErrorScreen';

/** The builder crashed: Reload, or Export working copy from this browser's copy of the book. */
export default function OmBuilderError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <ErrorScreen error={error} where="om-builder" offerExport />
    </div>
  );
}
