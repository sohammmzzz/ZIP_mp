/**
 * RPCs raise `raise exception '<code>'`; PostgREST returns it as error.message.
 * Map those codes to a friendly message + HTTP status.
 */

export interface RpcErrorInfo {
  code: string;
  message: string;
  status: number;
}

const RPC_ERRORS: Record<string, { message: string; status: number }> = {
  not_authenticated: { message: 'please log in again', status: 401 },
  no_profile: { message: 'finish setting up your profile first', status: 403 },
  already_paired: { message: "you're already paired with someone", status: 409 },
  inviter_already_paired: { message: "they've already paired with someone else", status: 409 },
  invalid_code: { message: "that code doesn't work. check it with your person?", status: 404 },
  code_expired: { message: 'that code has expired. ask for a fresh one', status: 410 },
  own_code: { message: "that's your own code. send it to your person", status: 400 },
  not_paired: { message: "you're not paired with anyone yet", status: 409 },
  invite_code_collision: { message: 'could not make a code, try again', status: 503 },
  invalid_grid_size: { message: 'grid must be 6×6 or 7×7', status: 400 },
  invalid_difficulty: { message: 'pick easy, medium, hard or mix', status: 400 },
  invalid_rounds: { message: 'rounds must be between 2 and 99', status: 400 },
  match_in_progress: { message: 'you already have a race going', status: 409 },
  match_not_found: { message: 'race not found', status: 404 },
  not_invitee: { message: 'only your person can answer this invite', status: 403 },
  match_not_invited: { message: 'this invite was already answered', status: 409 },
  match_not_active: { message: 'this race is over', status: 409 },
  match_over: { message: 'this race is over', status: 409 },
  round_in_progress: { message: 'a round is still going', status: 409 },
  wrong_round: { message: 'out of step with the race, refreshing', status: 409 },
  no_level_available: { message: 'no puzzles available right now', status: 503 },
  level_not_found: { message: 'puzzle not found', status: 404 },
  round_not_found: { message: 'round not found', status: 404 },
  round_not_live: { message: 'this round is not running', status: 409 },
  round_not_started: { message: "the round hasn't started yet", status: 409 },
  round_resolved: { message: 'this round is already over', status: 409 },
  not_in_round: { message: "you're not in this round", status: 403 },
  give_up_not_allowed: { message: 'you can give up once your person finishes', status: 409 },
};

/** Extract the snake_case code from a PostgREST/Postgres error, if it is one of ours. */
export function rpcErrorCode(error: unknown): string | null {
  const msg = typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : '';
  const code = msg.trim();
  return code in RPC_ERRORS ? code : null;
}

export function mapRpcError(error: unknown): RpcErrorInfo {
  const code = rpcErrorCode(error);
  if (code) return { code, ...RPC_ERRORS[code] };
  return { code: 'unknown', message: 'something went wrong, try again', status: 500 };
}
