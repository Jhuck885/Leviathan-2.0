'use client';

import { ErrorScreen } from '@/components/ErrorScreen';

/** Any other page crashed (the root layout still stands). */
export default function AppError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <ErrorScreen error={error} where="page" />
    </div>
  );
}
