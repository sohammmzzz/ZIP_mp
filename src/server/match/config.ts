import 'server-only';

function intEnv(name: string, def: number, min: number, max: number): number {
  const n = Number.parseInt(process.env[name] ?? '', 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

/** Race tuning (env). */
export const matchConfig = {
  get timeCapSeconds() {
    return intEnv('ROUND_TIME_CAP_SECONDS', 600, 10, 3600);
  },
  get hintPenaltySeconds() {
    return intEnv('HINT_PENALTY_SECONDS', 15, 0, 300);
  },
  /** 3·2·1 plus a small buffer so the puzzle fetch at starts_at − 300ms lands before "go". */
  countdownMs: 3000 + 400,
  /** The puzzle is released this long before starts_at (PLAN §8.4). */
  puzzleLeadMs: 300,
};
