# tincan · design makeover brief (v2, 2026-11-29)

> The shared contract for the redesign sprints. Every agent reads all of it before touching code.
> Brand voice: **"two cans, one string, any distance."** Long-distance couples, played on phones.

## 1. Principles (borrowed from the installed `anatomy` + `hairline` skills, adapted to a cute app)

1. **The object is the explanation.** Don't decorate pages with abstract blobs and labels. Each screen is built around one real little thing: two tin cans, the string between them, a clock in their timezone, a postcard, a scoreboard. The string *is* the connection. It sags when you're apart, goes taut when you play, and ties a knot when you finish.
2. **Every page says something.** Each screen has one idea, one hero element that moves, and one line of copy in the brand voice (lowercase, warm, a little wry, never cringe). No empty states that look like nothing rendered: an empty state is a can holding nothing, waiting.
3. **Rest is designed, never flat.** The still frame must look good alone. Compose an asymmetric rest pose (a lean, a sag, a glance), not a centred grid.
4. **Detail on purpose.** The cans are real objects: rolled rim, ribbed body bands, seam line, a pull-tab or punched hole where the string enters, a knot. Each detail belongs to the object. No noise and no random sparkles.
5. **Two clocks for motion.** Discrete changes (which item, page change) use a long ease-out of about 500–700ms on `cubic-bezier(.32,.72,0,1)`. Continuous input (finger, pointer, drag) uses a spring (`stiffness 100–260, damping 18–26`). Stagger by distance from the touch point (`delay = |i − a| × 30–60ms`), not by list order.
6. **Calm.** Ambient motion is slow (periods of 4–14s) and low amplitude (1–4px, ≤3°, opacity ≤ .08 swings). It pauses offscreen and when `<html data-hidden>` is set, and stops under reduced motion. Never more than **one** ambient loop competing in view, plus the characters' idle.
7. **One accent.** Colour carries meaning: blush = me, sage = my person, butter = time and celebration. Don't paint everything pink.
8. **Phone first.** Every interaction works by thumb: tap targets ≥ 44px, press feedback within 80ms (scale .97 plus a haptic via `src/lib/haptics.ts`), no hover-only affordances, `touch-action: manipulation`, and long-press or drag where it delights. Respect the safe areas.
9. **Honest motion.** Animate only `transform` and `opacity` (plus SVG `d` and `pathLength` for the string). Never animate layout properties in loops. Use one rAF or Motion value, with no React re-render per frame.
10. **Reduced motion** (`MotionConfig reducedMotion="user"`, CSS `prefers-reduced-motion`, and the in-app pref `<html data-motion="reduced">` set by MotionPrefs) means: no loops, no parallax, fades only, and the launch shows a still composed logo for about 600ms.

## 2. Palette: "oat & blush" (tokens live in `src/app/globals.css`; never hard-code hex in components)

Beige plus pink is the brief, chosen as a warm oat paper with a blush rose primary. Sea-glass sage is the complementary secondary for "my person": it reads clearly against pink, including for red-green colour-blind users, because the two differ in lightness as well as hue. Latte and cocoa make the tin and the string, and butter is the warm tertiary for sun, stars and wins. The dark theme is "cocoa night": a deep warm brown-plum, not grey, with cream ink and brighter blush and sage.

| token | light | dark | use |
|---|---|---|---|
| `bg` | `#f6eee4` oat | `#1e1618` cocoa night | page paper |
| `surface` / `surface-2` | `#fffaf4` / `#f1e6da` | `#2a1f22` / `#33262a` | cards / chips, tracks |
| `ink` / `muted` / `faint` | `#3a2a2e` / `#7a6467` / `#c4b2ac` | `#f5e9de` / `#b09a98` / `#6b5759` | text (AA checked) |
| `line` | `#e6d8ca` | `#43333a` | hairlines |
| `you` / `you-ink` / `you-soft` | `#e37f97` / `#a8445f` / `#f9dde3` | `#f29cb0` / `#f7b3c3` / `#4a2a33` | me: blush |
| `them` / `them-ink` / `them-soft` | `#6e9e95` / `#3f6d64` / `#dceae5` | `#8fc4b9` / `#a8d6cc` / `#23393a` | my person: sea-glass |
| `latte` | `#a77b67` | `#c9a08c` | string, tin accents, secondary |
| `butter` | `#f2d7a6` | `#e7cb95` | sun, stars, trophies, highlights |
| `tin` / `tin-shade` | `#d9cdc4` / `#b9aaa0` | `#6d5c5d` / `#514243` | can metal |
| `ok` / `warn` | `#6e9f6a` / `#d99a5b` | `#8cc487` / `#e8b070` | states |

Tailwind classes exist for all of them (`bg-you-soft`, `text-them-ink`, `fill-latte`…). Primary buttons are `bg-ink text-bg` or `bg-you text-ink`; a pink fill with white text fails contrast, so don't use it.

Type: Fraunces with the SOFT axis for display (headings, numbers), DM Sans for UI, DM Mono for clocks and timers. Keep it.

## 3. Ownership (sprint 1: agents work in parallel and touch ONLY their files)

| agent | owns |
|---|---|
| **A · brand & launch** | `src/components/brand/**`, `src/components/shell/LaunchAnimation.tsx`, `src/lib/launch.ts`, `src/app/layout.tsx`, `src/app/manifest.ts`, `src/app/icon.svg`, `src/app/apple-icon.png`, `scripts/gen-icons.mjs`, `public/icons/**`, `public/splash/**`, `src/components/portal/StringsConnected.tsx`, `src/styles/brand.css` |
| **B · shell & UI kit** | `src/components/ui/**`, `src/components/shell/**` (except LaunchAnimation), `src/components/providers/**`, `src/components/pwa/**`, `src/components/portal/MotionPrefs.tsx`, `src/styles/motion.ts`, `src/styles/shell.css` |
| **C · portal pages** | `src/components/portal/**` (except `zip/`, `StringsConnected.tsx`, `MotionPrefs.tsx`), `src/app/(app)/{home,us,history,settings,onboarding}/**`, `src/app/(app)/layout.tsx`, `src/styles/portal.css` |
| **D · game** | `src/games/path/components/**`, `src/components/portal/zip/**`, `src/components/match/**`, `src/app/games/**`, `src/app/(app)/games/**`, `src/styles/game.css` |
| **E · entry** | `src/app/page.tsx`, `src/app/(auth)/**`, `src/components/auth/**`, `src/app/join/**`, `src/app/offline/**`, `src/styles/entry.css` |

`globals.css` tokens are frozen; the orchestrator owns them. Put new CSS in **your** `src/styles/<sprint>.css` (it's already imported) as plain CSS using `var(--token)`. If you need something from another owner's file, use its contract below. If the contract is missing something, write a note in your final report; don't edit their file.

Don't change game logic, APIs, server code, the engine, hooks' public behaviour or tests. This is a visual and motion makeover. Keep every existing prop, route and feature working.

## 4. Contract: characters (`src/components/brand/CanBuddy.tsx`, agent A)

```ts
type CanMood = 'idle' | 'happy' | 'cheer' | 'sleepy' | 'sad' | 'thinking' | 'love';
<CanBuddy who="you"|"them" size={px height} mood interactive look facing="left"|"right" label onBoop className />
<CanPair width moodYou moodThem tension={0..1} themStatus="online"|"offline"|"playing" interactive className />
```
- The two cans are characters. The **blush** can is "you" and the **sage** can is "them". They are realistic tin cans (rolled rim, ribs, seam, label band, punched string hole, soft metal shading from `tin` / `tin-shade`) with simple, expressive faces.
- **Idle:** they breathe (a 1.5% squash over about 4s), blink every 3–7s at random, and glance around occasionally. Eyes follow the finger or pointer when `look` is set.
- **Tap (boop):** squash-and-stretch hop plus a haptic, and the eyes go `^ ^`.
- **Moods:** `cheer` hops, `sleepy` closes the eyes with a slow drift and a tiny "z", `love` shows a little heart, `sad` droops, `thinking` looks up.
- `CanPair` draws the string between them, which sags at `tension 0` and goes taut at 1. Its sway is spring-driven, it wobbles when either can is booped, and dragging it plucks it. When `themStatus` is offline, the sage can dozes.
- Both are cheap: one rAF per instance at most, paused offscreen (IntersectionObserver) and while hidden, and still under reduced motion.

## 5. Contract: launch (`src/lib/launch.ts`, agent A)
- `playLaunch('hello'|'goodbye'): Promise<void>` resolves once the overlay covers the screen. Navigate after it resolves: `await playLaunch('goodbye'); router.replace('/')`.
- **Must play on every cold start** of the app and PWA. It currently skips when the app was opened in the last 30 min; that's the bug the user reported. The fix is a sessionStorage marker, so it plays once per app launch and not on in-app reloads after the first. Login, signup and logout also call `playLaunch`.
- The animation is the art piece: the two can characters in two timezones, the string travelling across the distance, a knot tying, and a seamless loop while the app is not ready. It's tap-to-skip after the first beat.

## 6. Contract: page motion (`src/components/shell/{PageTransition,Reveal}.tsx`, agent B)
- `<PageTransition className>`: same API as today, with a more artistic entrance. Sections settle in with a gentle blur-to-sharp rise, and the stagger is handled by `Reveal`.
- `<Reveal index={n} kind="rise"|"unfurl"|"pop" className>` wraps page sections so they enter staggered (`index × 60ms`), and should be used on every page. `unfurl` is for cards and lists, where it reveals like a string being pulled. `pop` is for hero objects.
- Tab bar: the active indicator is a little knot that slides along a string between tabs (spring), and icons bounce on tap.

## 7. Contract: ambient (`src/components/shell/AmbientBackground.tsx`, agent B)
`<AmbientBackground variant="paper"|"sky"|"thread" intensity />` sits absolutely inside a `relative` parent, behind the content, with `pointer-events-none`. It's pure CSS or SVG transforms on a long loop (12–30s), very low contrast, paused when `[data-hidden]` is set, and off under reduced motion.
- `paper`: two huge, soft blush and sage blobs drifting.
- `sky`: an evening-to-day gradient with 6–10 slowly twinkling butter stars.
- `thread`: two faint latte strings that slowly sway.

Use it on the landing, auth, home, onboarding and match lobby/final pages. Don't use it on the board while playing.

## 8. Copy voice
Lowercase, short, warm and gently funny, with a little long-distance nostalgia. For example: "your can is ringing", "the string's a bit slack — send a race?", "it's 11:40pm for sam. probably asleep. probably.", "tied. perfectly matched.", "no matches yet — the string's still new." Never use exclamation spam or emoji walls; one emoji is fine where it already exists.

## 9. Verification rules (sprint 1)
- **Allowed:** `npx tsc --noEmit -p .`, `npx eslint <your files>`, and `npx vitest run` if you touched anything under `src/games/path/components`.
- **Don't:** run `next build` or `next dev`, start servers, git commit, or install packages (ask in your report instead; `motion` 12/14, `zustand` and `idb-keyval` are already available).
- The orchestrator integrates, builds, reviews screenshots on a phone viewport (390×844, light and dark), and runs the app on the LAN.
