'use client';

import { HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';

/**
 * Shared charcoal bar for login / register.
 * Official MCI mark — same height as Flowtronex header logo.
 * File: public/branding/MCI_Primary_Red_Logo.png
 */
export function AuthHeader() {
  return (
    <header className="bg-mci-charcoal border-b-[3px] border-mci-red px-5 h-14 flex items-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/branding/MCI_Primary_Red_Logo.png"
        alt="MCI"
        style={{ height: HEADER_LOGO_HEIGHT, width: 'auto' }}
        className="object-contain"
      />
    </header>
  );
}
