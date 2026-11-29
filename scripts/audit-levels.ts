/**
 * Read-only audit of the stored level pool under the current rules (engine/validate.ts):
 * counts solutions per level and checks the stored solution is still valid.
 *
 *   npm run levels:audit          # summary
 *   npm run levels:audit -- -v    # also list every level with more than one solution
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { countSolutions, validateSolution, type Puzzle } from '@/games/path/engine';

interface Row {
  code: string;
  size: number;
  status: string;
  source: string;
  puzzle: { checkpoints: number[]; walls: number[][] };
  solution: number[];
}

async function main() {
  const t0 = Date.now();
  const verbose = process.argv.includes('-v');
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await db.from('levels').select('code, size, status, source, puzzle, solution').order('code');
  if (error) throw error;
  const rows = (data ?? []) as Row[];
  let multi = 0;
  let inconclusive = 0;
  let badStored = 0;
  for (const l of rows) {
    const puzzle: Puzzle = {
      size: l.size,
      checkpoints: l.puzzle.checkpoints.map(Number),
      walls: l.puzzle.walls.map((w) => [Number(w[0]), Number(w[1])] as [number, number]),
    };
    const r = countSolutions(puzzle, 2, 20_000_000);
    const storedOk = validateSolution(puzzle, l.solution).ok;
    if (r.count > 1) multi++;
    if (r.exhausted) inconclusive++;
    if (!storedOk) badStored++;
    if (verbose && (r.count !== 1 || r.exhausted || !storedOk)) {
      console.log(l.code, l.status, l.source, `count=${r.count}${r.count === 2 ? '+' : ''} exhausted=${r.exhausted} storedOk=${storedOk}`);
    }
  }
  console.log(
    `levels=${rows.length} unique=${rows.length - multi - inconclusive} multiSolution=${multi} inconclusive=${inconclusive} invalidStored=${badStored} (${Date.now() - t0}ms)`,
  );
}

void main();
