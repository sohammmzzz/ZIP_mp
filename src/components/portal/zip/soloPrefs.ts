'use client';

import { local } from '@/lib/storage';

export type SizeOpt = '6' | '7';
export type DiffOpt = 'easy' | 'medium' | 'hard';

const KEY = 'tincan:path:solo:last';

export function getSoloChoice(): { size: SizeOpt; d: DiffOpt } {
  const v = local.get<{ size?: string; d?: string }>(KEY, {});
  return {
    size: v.size === '7' ? '7' : '6',
    d: v.d === 'medium' || v.d === 'hard' ? v.d : 'easy',
  };
}

export function setSoloChoice(c: { size: SizeOpt; d: DiffOpt }) {
  local.set(KEY, c);
}

export const soloHref = (size: string, d: string) => `/games/path/solo?size=${size}&d=${d}`;
