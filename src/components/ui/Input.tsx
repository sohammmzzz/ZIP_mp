'use client';

import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { cx } from './cx';
import { Icon } from './Icon';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'prefix'> {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Small text at the start of the field, e.g. "@". */
  prefix?: ReactNode;
  /** Renders a show/hide toggle for password fields. */
  revealable?: boolean;
  ref?: Ref<HTMLInputElement>;
}

/** Labelled text input, 52px tall. Error text replaces the hint and is announced. */
export function Input({ label, hint, error, prefix, revealable, className, id, type = 'text', ref, ...rest }: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const msgId = `${inputId}-msg`;
  const [revealed, setRevealed] = useState(false);
  const actualType = revealable ? (revealed ? 'text' : 'password') : type;

  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="px-1 text-[14px] font-medium text-ink no-select">
        {label}
      </label>
      <div
        className={cx(
          // .field (shell.css): warm inset, blush focus glow
          'field flex h-[54px] items-center gap-1 rounded-[18px] border bg-surface px-4 focus-within:border-you/70',
          error ? 'border-you/80 bg-[color-mix(in_oklab,var(--you-soft)_35%,var(--surface))]' : 'border-line',
        )}
      >
        {prefix && <span className="text-muted">{prefix}</span>}
        <input
          ref={ref}
          id={inputId}
          type={actualType}
          aria-invalid={!!error || undefined}
          aria-describedby={hint || error ? msgId : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-ink caret-you outline-none placeholder:text-faint"
          {...rest}
        />
        {revealable && (
          <button
            type="button"
            onClick={() => setRevealed((r) => !r)}
            aria-label={revealed ? 'hide password' : 'show password'}
            aria-pressed={revealed}
            className="press -mr-2 flex size-11 items-center justify-center rounded-full text-muted tap active:bg-surface-2 active:text-ink"
          >
            <Icon name={revealed ? 'eye-off' : 'eye'} size={20} />
          </button>
        )}
      </div>
      {(error || hint) && (
        <p id={msgId} className={cx('px-1 text-[13px]', error ? 'text-you-ink' : 'text-muted')} aria-live={error ? 'polite' : undefined}>
          {error || hint}
        </p>
      )}
    </div>
  );
}
