'use client';

import { HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';
import { MCI_LOGO_DATA } from '@/lib/mci-logo-data';

/**
 * Shared charcoal bar for login / register.
 * Official MCI Primary Red mark (embedded data URL).
 */
export function AuthHeader() {
  return (
    <header className="bg-mci-charcoal border-b-[3px] border-mci-red px-5 h-14 flex items-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={MCI_LOGO_DATA}
        alt="MCI"
        style={{ height: HEADER_LOGO_HEIGHT, width: 'auto' }}
        className="object-contain"
      />
    </header>
  );
}
