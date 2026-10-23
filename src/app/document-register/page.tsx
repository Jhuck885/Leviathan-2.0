import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { GeneratorOmLaunch } from '@/components/GeneratorOmLaunch';
import { AppNav } from '@/components/AppNav';

export default function DocumentRegisterPage() {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />
      <GeneratorOmLaunch />
      <DocumentNumberGenerator />
    </div>
  );
}
