import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { AppNav } from '@/components/AppNav';

/**
 * Document Number Generator.
 * App chrome = general MCI logo (same as Dashboard).
 * Division branding (Flowtronex / WET / …) applies only inside the O&M document.
 */
export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />
      <DocumentNumberGenerator />
    </div>
  );
}
