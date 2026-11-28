import type { ProfileRow } from './types';

/** Shape used by the API contract for a player (self or partner). */
export interface PublicProfile {
  id: string;
  username: string;
  displayName: string;
  emoji: string;
  timezone: string;
}

export const PUBLIC_PROFILE_COLUMNS = 'id, username, display_name, emoji, timezone';

export function toPublicProfile(
  row: Pick<ProfileRow, 'id' | 'username' | 'display_name' | 'emoji' | 'timezone'>,
): PublicProfile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    emoji: row.emoji,
    timezone: row.timezone,
  };
}
