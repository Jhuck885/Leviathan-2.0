'use client';

import { MCI_LOGO_DATA } from '@/lib/mci-logo-data';
import { HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';

/** Shared charcoal bar for login / register — official MCI mark, no Leviathan text. */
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
