import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getSessionUser, hasRole } from '@/lib/session';
import { FacebookView } from './facebook-view';

export const metadata: Metadata = { title: 'Facebook AI Удирдлага' };
export const dynamic = 'force-dynamic';

export default async function FacebookPage() {
  const user = await getSessionUser();
  if (!hasRole(user, 'OPERATOR')) {
    redirect('/');
  }
  return <FacebookView />;
}
