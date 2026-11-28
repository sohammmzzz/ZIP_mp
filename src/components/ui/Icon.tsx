import type { SVGProps } from 'react';

/** Small hand-tuned line icons (24px grid, 1.75 stroke, round caps). */
export type IconName =
  | 'home'
  | 'play'
  | 'heart'
  | 'back'
  | 'close'
  | 'undo'
  | 'reset'
  | 'hint'
  | 'share'
  | 'plus'
  | 'minus'
  | 'check'
  | 'copy'
  | 'eye'
  | 'eye-off'
  | 'arrow-right'
  | 'download'
  | 'wifi-off'
  | 'sparkle';

const PATHS: Record<IconName, React.ReactNode> = {
  home: (
    <>
      <path d="M4 10.5 12 4l8 6.5" />
      <path d="M6 9.5V19a1 1 0 0 0 1 1h3.5v-5.5h3V20H17a1 1 0 0 0 1-1V9.5" />
    </>
  ),
  play: <path d="M8 5.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2a.8.8 0 0 0-1.2.7Z" />,
  heart: <path d="M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10Z" />,
  back: <path d="M14.5 5.5 8 12l6.5 6.5" />,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  undo: (
    <>
      <path d="M9 7.5 5 11.5l4 4" />
      <path d="M5.5 11.5H14a4.5 4.5 0 0 1 0 9h-2" />
    </>
  ),
  reset: (
    <>
      <path d="M5 12a7 7 0 1 0 2.2-5.1" />
      <path d="M5 4.5v3.8h3.8" />
    </>
  ),
  hint: (
    <>
      <path d="M9.2 17.5h5.6" />
      <path d="M10 20.5h4" />
      <path d="M12 3.5a5.8 5.8 0 0 0-3.6 10.3c.6.5.8 1.1.8 1.8v.4h5.6v-.4c0-.7.3-1.3.8-1.8A5.8 5.8 0 0 0 12 3.5Z" />
    </>
  ),
  share: (
    <>
      <path d="M12 14.5V4" />
      <path d="m8 7.5 4-4 4 4" />
      <path d="M7 11H6a1 1 0 0 0-1 1v7.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V12a1 1 0 0 0-1-1h-1" />
    </>
  ),
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  minus: <path d="M5.5 12h13" />,
  check: <path d="m5.5 12.5 4.2 4.2 8.8-9.2" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  eye: (
    <>
      <path d="M2.8 12s3.3-6 9.2-6 9.2 6 9.2 6-3.3 6-9.2 6-9.2-6-9.2-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  'eye-off': (
    <>
      <path d="M4 4l16 16" />
      <path d="M9.9 6.3A9.6 9.6 0 0 1 12 6c5.9 0 9.2 6 9.2 6a15 15 0 0 1-2.5 3.2M6.4 7.9A15 15 0 0 0 2.8 12s3.3 6 9.2 6a9 9 0 0 0 3.8-.8" />
      <path d="M10.2 10.3a2.6 2.6 0 0 0 3.5 3.5" />
    </>
  ),
  'arrow-right': (
    <>
      <path d="M5 12h14" />
      <path d="m13.5 6.5 5.5 5.5-5.5 5.5" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v10.5" />
      <path d="m8 10.5 4 4 4-4" />
      <path d="M5 19.5h14" />
    </>
  ),
  'wifi-off': (
    <>
      <path d="M4 4l16 16" />
      <path d="M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.3M19 12.5a10 10 0 0 0-2.8-1.9M2 9a14 14 0 0 1 4.1-2.6M22 9a14 14 0 0 0-9.3-3.5" />
      <circle cx="12" cy="19.2" r=".6" />
    </>
  ),
  sparkle: <path d="M12 4.5c.5 3.8 2.2 6.5 6.5 7.5-4.3 1-6 3.7-6.5 7.5-.5-3.8-2.2-6.5-6.5-7.5 4.3-1 6-3.7 6.5-7.5Z" />,
};

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  filled?: boolean;
}

export function Icon({ name, size = 22, strokeWidth = 1.75, filled = false, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
