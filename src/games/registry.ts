export interface GameEntry {
  slug: string;            // url + db key, never changes
  displayName: string;     // configurable
  tagline: string;
  href: string;
  status: 'live' | 'soon';
  emoji: string;
}

export const games: GameEntry[] = [
  {
    slug: 'path',
    displayName: 'Zip',
    tagline: 'one line, every square, together apart.',
    href: '/games/path',
    status: 'live',
    emoji: '🧵',
  },
];

export const getGame = (slug: string) => games.find((g) => g.slug === slug);
