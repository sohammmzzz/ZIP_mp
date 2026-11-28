import type { MetadataRoute } from 'next';
import { brand } from '@/config/brand';

/** Web app manifest (PLAN §8.6). Colours match the launch animation's first frame (no flash). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: brand.name,
    short_name: brand.name,
    description: brand.tagline,
    id: '/',
    start_url: '/home?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone'],
    orientation: 'portrait',
    background_color: '#f6eee4',
    theme_color: '#f6eee4',
    categories: ['games', 'lifestyle'],
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/mono.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'monochrome' },
    ],
    shortcuts: [
      { name: 'Play solo', url: '/games/path?quick=1', icons: [{ src: '/icons/192.png', sizes: '192x192' }] },
      { name: 'Challenge my person', url: '/games/path/new', icons: [{ src: '/icons/192.png', sizes: '192x192' }] },
    ],
  };
}
