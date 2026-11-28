import type { Metadata } from 'next';
import { Suspense, use } from 'react';
import { MatchScreen } from '@/components/match/MatchScreen';

export const metadata: Metadata = { title: 'race' };

function MatchFromParams({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <MatchScreen matchId={id} />;
}

export default function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-screen-d" />}>
      <MatchFromParams params={params} />
    </Suspense>
  );
}
