import type { Metadata } from 'next';
import { getSessionUser, hasRole } from '@/lib/session';
import { RefundRequestsView } from './refund-requests-view';

export const metadata: Metadata = {
  title: 'Буцаалтын хүсэлт · Eplug Admin',
  description: 'Жолооч нарын хэтэвчний үлдэгдэл буцаах хүсэлтүүд.',
};

export const dynamic = 'force-dynamic';

export default async function RefundRequestsPage() {
  const user = await getSessionUser();
  return <RefundRequestsView canEdit={hasRole(user, 'OPERATOR')} />;
}
