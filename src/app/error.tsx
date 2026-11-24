'use client';

import { ErrorScreen } from '@/components/ErrorScreen';

/** Any other page crashed (the root layout still stands). */
export default function AppError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen error={error} where="page" />;
}
