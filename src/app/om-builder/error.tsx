'use client';

import { ErrorScreen } from '@/components/ErrorScreen';

/** The builder crashed: Reload, or Export working copy from this browser's copy of the book. */
export default function OmBuilderError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen error={error} where="om-builder" offerExport />;
}
