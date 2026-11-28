import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NewMatchForm } from '@/components/match/NewMatchForm';

export const metadata: Metadata = { title: 'new race' };

export default function NewMatchPage() {
  return (
    <Suspense fallback={<div className="min-h-screen-d" />}>
      <NewMatchForm />
    </Suspense>
  );
}
