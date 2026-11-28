import type { Metadata } from 'next';
import { Suspense, use } from 'react';
import { JoinInvite } from '@/components/auth/JoinInvite';

export const metadata: Metadata = {
  title: 'you’re invited',
  description: 'someone saved you a seat on tincan.',
};

function JoinFromParams({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  return <JoinInvite code={code} />;
}

export default function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-screen-d" />}>
      <JoinFromParams params={params} />
    </Suspense>
  );
}
