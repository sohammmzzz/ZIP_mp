import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminLoginForm } from './AdminLoginForm';

export const metadata: Metadata = { title: 'admin login', robots: { index: false, follow: false } };

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-soft">
        <h1 className="font-display text-2xl text-ink">
          tincan <span className="text-muted">· admin</span>
        </h1>
        <p className="mt-1 text-sm text-muted">Sign in with the admin account.</p>
        <Suspense fallback={<div className="h-48" />}>
          <AdminLoginForm />
        </Suspense>
      </div>
    </main>
  );
}
