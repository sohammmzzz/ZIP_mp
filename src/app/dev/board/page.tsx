import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Playground } from './Playground';

export const metadata: Metadata = { title: 'board playground (dev)', robots: { index: false } };

/** TEMPORARY dev-only playground: solo board on a client-generated level. 404 in production. */
export default function DevBoardPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <Playground />;
}
