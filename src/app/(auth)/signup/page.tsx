import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthShell } from '@/components/auth/AuthShell';
import { SignupForm } from '@/components/auth/SignupForm';

export const metadata: Metadata = { title: 'sign up' };

export default function SignupPage() {
  return (
    <AuthShell title="make your can" subtitle="just a username and a password. no email, no fuss.">
      <Suspense fallback={null}>
        <SignupForm />
      </Suspense>
    </AuthShell>
  );
}
