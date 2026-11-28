import { NextResponse, connection } from 'next/server';

/**
 * GET /api/time → { now: epochMs, minClientVersion }
 * Clients call this ~5 times and keep the sample with the shortest round trip. Uses the server's
 * NTP-synced clock (round start/deadline are stamped by the database clock, also NTP-synced);
 * calling the DB here would only add asymmetric latency to the sample.
 */
export async function GET() {
  await connection(); // always run at request time (cacheComponents is on)
  return NextResponse.json(
    { now: Date.now(), minClientVersion: process.env.MIN_CLIENT_VERSION || '0.1.0' },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
