import type { Metadata } from 'next';
import { VisitLink } from '@/components/visit/VisitLink';

export const metadata: Metadata = {
  title: { absolute: 'Your appointment' },
  description: 'Confirm, change or cancel your appointment.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/** Where the link in an appointment reminder leads. Public: no sign-in (middleware `openRoutes`). */
export default async function VisitPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <VisitLink token={token} />;
}
