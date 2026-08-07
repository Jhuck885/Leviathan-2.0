import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { HomeSessionBar } from '@/components/HomeSessionBar';

/**
 * Document Number Generator.
 * Saved O&M drafts live on /dashboard after login.
 */
export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <HomeSessionBar />
      <DocumentNumberGenerator />
    </div>
  );
}
