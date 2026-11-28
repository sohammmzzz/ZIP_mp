'use client';

import { startTransition, useActionState, type ReactNode } from 'react';
import type { ActionResult } from './types';

type Action = (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;

/**
 * A <form> bound to an admin Server Action with useActionState: disables its controls while the
 * action runs and shows the returned message (and optional JSON details) underneath.
 */
export function ActionForm({
  action,
  children,
  className,
  confirm,
  pendingText = 'Working…',
  showDetails = true,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  /** window.confirm text for submit buttons with data-confirm (or every submit if set here) */
  confirm?: string;
  pendingText?: string;
  showDetails?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(e) => {
        // Submit manually so React doesn't reset the form's uncontrolled fields after the action
        // (keeps unsaved values, e.g. for a retention dry run).
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        const text = submitter?.dataset.confirm ?? confirm;
        if (text && !window.confirm(text)) return;
        const fd = new FormData(e.currentTarget, submitter);
        startTransition(() => formAction(fd));
      }}
    >
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      {(pending || state) && (
        <div className="mt-2 basis-full text-sm" role="status" aria-live="polite">
          {pending ? (
            <p className="text-muted">{pendingText}</p>
          ) : state ? (
            <div className={state.ok ? 'text-ok' : 'text-you-ink'}>
              <p>{state.message}</p>
              {state.hint && <p className="mt-0.5 text-muted">{state.hint}</p>}
              {showDetails && state.details != null && (
                <details className="mt-1 text-muted">
                  <summary className="cursor-pointer text-xs">details</summary>
                  <pre className="mt-1 max-h-80 overflow-auto rounded-lg bg-surface-2 p-2 text-[11px] leading-snug text-ink">{JSON.stringify(state.details, null, 2)}</pre>
                </details>
              )}
            </div>
          ) : null}
        </div>
      )}
    </form>
  );
}
