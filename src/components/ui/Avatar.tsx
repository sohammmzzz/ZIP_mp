import { cx } from './cx';
import { PresenceDot, type PresenceStatus } from './PresenceDot';

export interface AvatarProps {
  emoji?: string | null;
  /** Used for the accessible label and as a fallback initial. */
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Ring colour: rose for me, periwinkle for my person. */
  who?: 'you' | 'them' | 'none';
  status?: PresenceStatus;
  className?: string;
}

const sizes = {
  sm: { box: 32, text: 17, dot: 8 },
  md: { box: 44, text: 23, dot: 10 },
  lg: { box: 60, text: 32, dot: 12 },
  xl: { box: 88, text: 48, dot: 14 },
};

export function Avatar({ emoji, name, size = 'md', who = 'none', status, className }: AvatarProps) {
  const s = sizes[size];
  const fallback = name?.trim()?.[0]?.toLowerCase() ?? '·';
  return (
    <span
      role="img"
      aria-label={name ? `${name}${status ? `, ${status}` : ''}` : 'avatar'}
      className={cx(
        'relative inline-flex shrink-0 items-center justify-center rounded-full bg-surface-2 no-select',
        who === 'you' && 'ring-2 ring-you/45 ring-offset-2 ring-offset-bg',
        who === 'them' && 'ring-2 ring-them/45 ring-offset-2 ring-offset-bg',
        className,
      )}
      style={{ width: s.box, height: s.box, fontSize: s.text, lineHeight: 1 }}
    >
      {emoji ? <span aria-hidden>{emoji}</span> : <span className="font-display text-muted" aria-hidden>{fallback}</span>}
      {status && (
        <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-bg p-[2px]">
          <PresenceDot status={status} size={s.dot} />
        </span>
      )}
    </span>
  );
}
