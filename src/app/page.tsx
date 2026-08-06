import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { DraftsList } from '@/components/DraftsList';
import { HomeSessionBar } from '@/components/HomeSessionBar';

/**
 * Home = Document Number Generator + shared server drafts.
 * O&M Builder opens after generating an O&M number or from Saved drafts.
 */
export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <HomeSessionBar />
      <DocumentNumberGenerator />
      <div className="max-w-[960px] mx-auto px-3.5 pb-10 -mt-2">
        <DraftsList />
      </div>
    </div>
  );
}
