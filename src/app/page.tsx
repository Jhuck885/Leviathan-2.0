import { getServerSession } from 'next-auth';
import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { GeneratorOmLaunch } from '@/components/GeneratorOmLaunch';
import { AppNav } from '@/components/AppNav';
import { authOptions } from '@/lib/auth';
import { isRegisterAdmin } from '@/lib/register-admin';
import { isOwner } from '@/lib/owner';

export default async function HomePage() {
  // Clear all is only offered to the accounts DELETE /api/register accepts (same check).
  const session = await getServerSession(authOptions);
  const canClearRegister = isOwner(session?.user?.email) && isRegisterAdmin(session?.user?.email);
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />
      <GeneratorOmLaunch />
      <DocumentNumberGenerator canClearRegister={canClearRegister} />
    </div>
  );
}
