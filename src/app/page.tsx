import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { AppNav } from '@/components/AppNav';

/**
 * Document Number Generator.
 * Saved drafts live on /dashboard after login.
 */
export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />
      <DocumentNumberGenerator />
    </div>
  );
}
