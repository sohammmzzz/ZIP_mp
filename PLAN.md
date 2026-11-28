# Implementation Plan: **tincan**, a long-distance game portal for couples

> *two cans, one string, any distance.* The brand name is a proposal (§1). The first game, working name "Zip", is a number-path puzzle with couples' multiplayer.
>
> Status: **draft for review**. Nothing has been built yet. Open decisions are listed in §16. Every decision has a default, so building can start once you confirm them.

---

## 0. Summary

- **What we're building:** a small, calm web portal where two people in a long-distance relationship play short puzzle games together.
  - The portal is called **tincan** (proposed).
  - Game #1 is a number-path puzzle with the working display name **"Zip"**; in code its short id ("slug") is `path`.
  - It's based on the *genre* behind LinkedIn's Zip: draw one line, visit 1→N in order, fill every cell, and don't cross walls.
  - It has **single-player** and a **1v1 race against your partner**.
- **One Next.js app does everything.** It's a single Next.js 16 app (App Router, TypeScript) for the whole frontend *and* backend: pages, API endpoints ("route handlers"), Server Actions, the scheduled level-generation ticker and the admin dashboard. There is **no separate backend service**. Supabase is used only for **Postgres, Auth and Realtime**.
- **Levels are written by an AI model, and our code decides which to keep.**
  - **Groq `openai/gpt-oss-120b`** proposes levels as strict JSON. **NVIDIA NIM Nemotron** is the fallback.
  - Our deterministic TypeScript **validator and solver** acts as the gate. It checks the format, checks the solution, checks that there's exactly one solution, and rates difficulty. It then accepts the level, repairs it, or asks the model to try again with feedback.
  - The rollout is **20 levels per difficulty at launch**, then **5 per difficulty per day**. Those are generated in staggered jobs through the day so we stay inside Groq's free-tier limits.
- **Both players get the same stored level.** Matches pick a level by `level_id` that neither partner has seen before. The level's solution never reaches a client in a race.
- **Admin dashboard:** a separate admin account, under `/admin` with server-side role checks. It can:
  - trigger generation by hand;
  - view job runs and AI usage;
  - edit the scheduler;
  - pause everything;
  - browse, retire and delete levels;
  - set the retention policy.
- **Logins:** Supabase Auth with username and password. Usernames are mapped to made-up emails behind the scenes. Sessions use JWT tokens in cookies, set up with `@supabase/ssr`.
- **One partner per account.** There's one partner per account, ever. Onboarding is built around inviting "your person".
- **The server decides results.** It sets start times, checks submitted paths, and stamps the finish times.
- **Storage:** in-round state lives in `sessionStorage`. Each finished round is written to Supabase for history and analytics.
- **Animation:** calm and alive, built with **Motion for React**. The motion design system and the full list of small interactions are in §3.
- **Built for phones first, and installable as an app (PWA).**
  - **Navigation:** a bottom tab bar, bottom sheets, actions within thumb reach, and safe-area padding.
  - **Install:** a web app manifest, plus a service worker built with **Serwist**. It keeps the app shell available offline and lets you play solo offline with saved levels.
  - **Install prompts:** a custom install button on Android, and a step-by-step "Add to Home Screen" guide on iOS.
  - **Web push** for invites is optional (§16).
  - Desktop shows the same app in a centred phone-width column.
- **Startup animation** (§3.5), about 2.5s and skippable: two cans in different timezones, a string travelling across the distance, tying into the logo knot. It hands off seamlessly from the PWA splash screen.

---

## 1. Naming & IP

**The portal brand is the main identity.** Games are entries inside it. "Zip Multiplayer" is dropped as a title.

### 1.1 Portal brand options

| # | Name | Tagline | Notes |
|---|---|---|---|
| ★ 1 | **tincan** | *two cans, one string, any distance.* | **Recommended.** Named after the tin-can telephone: playful and nostalgic. The string echoes the path you draw in game #1, and it suggests a simple logo of two small cans joined by a curved line. |
| 2 | **Overlap** | *the best part of the day is the overlap.* | Refers to the hours two timezones share. Calm and grown-up. |
| 3 | **Pinkie** | *small games, pinkie-promise serious.* | Cute and quirky, but may feel young. |
| 4 | **Nearly** | *nearly there. together.* | Minimal and soft, but a bit generic. |
| 5 | **Two Timezones** | *play together, whenever "now" is for you.* | Says exactly what it is. Long, but charming. |
| 6 | **Postcard** | *a little game, sent with love.* | Has the warmth of a letter, and suits async features later. |
| 7 | **Closer** | *small games for big distances.* | Clean, but it's a common word, so it's hard to own. |
| 8 | **Heartline** | *a daily line between two hearts.* | Ties directly to the path game. The most romantic of the eight. |

Each name needs domain, app-store and trademark checks before launch.

**Renaming:** the brand lives in one file, `src/config/brand.ts` (`{ name, tagline, domain }`), so renaming is a one-file change. Storage keys use the prefix `tincan:`.

### 1.2 First game: "Zip" (configurable)

- **Where the name lives:** in the game registry, as `{ key: 'path', displayName: 'Zip', … }`. The slug and the database key stay neutral (`path`), so routes are `/games/path/…`.
- **Why reconsider the name:** LinkedIn ships a game called "Zip", so an original public name may avoid confusion and trademark trouble (see §16 Q1). Alternatives:
  - **Knot**: you "tie" the numbers together.
  - **Stitch**: one continuous stitch through every cell.
  - **Lifeline**: one line that connects you.

### 1.3 IP guardrails

The mechanic is a generic puzzle genre: a path that visits every cell once (a "Hamiltonian path") with ordered waypoints. Related puzzles are Numbrix, Hidato and one-stroke puzzles. We don't reuse:
- LinkedIn branding, logos, icons or colors, or how its "Zip" title looks;
- LinkedIn's layout, share-text format, percentile copy ("smarter than X% of CEOs"), sounds or animations;
- LinkedIn's actual puzzles.

Every level is newly made by our pipeline (§5). The model prompts never ask it to reproduce existing puzzles.

---

## 2. Product & UX

### 2.0 Mobile-first (main target: phones, portrait)

Most players are on phones, so every screen is designed at **360–430px wide, in portrait**, first. It should feel like a native app.

- **App shell:**
  - **Bottom tab bar** with 3 tabs: **Home** (portal), **Play** (the current game's home, Zip for now) and **Us** (history, partner, settings). Settings is reached from Us.
  - The tab bar hides during a match and on the admin pages.
  - There's a top app bar with a title, plus a back arrow on sub-pages.
- **Thumbs first:**
  - primary actions (Start, Send invite, Ready, Give up) sit in the **bottom third**, as full-width buttons at least 52px tall;
  - nothing important is in the top corners;
  - every touch target is **at least 44×44px**.
- **Bottom sheets, not modals,** for confirmations, the invite share, match setup on small screens, the install guide and pickers. They use a drag handle, swipe down to close, and a spring motion (`spring.soft`). The page behind dims to 40%.
- **Safe areas:**
  - `viewport-fit=cover`;
  - padding with `env(safe-area-inset-*)` on the app bar, tab bar, sheets and toasts;
  - toasts sit above the tab bar.
- **Viewport height:** use `100dvh` / `svh` for screen height (not `vh`), so the board never sits under the browser's bars.
- **Gestures and scrolling:**
  - **`touch-action: none`** on the game board, so drawing never scrolls the page or zooms;
  - `overscroll-behavior: none` on the app shell, so there's no pull-to-refresh or scroll bounce while playing;
  - `user-select: none` and `-webkit-touch-callout: none` on the board;
  - no double-tap zoom on controls (`touch-action: manipulation`);
  - edge-swipe back still works on other screens.
- **No hover-only interactions:**
  - everything works by tap;
  - hover effects (§3.3 #16) are bonuses, behind `@media (hover: hover)`;
  - long-press is never required.
- **Vibration:** through `navigator.vibrate` where the browser supports it (Android Chrome). iOS has no Vibration API, so there it quietly does nothing, and a sound tick (if sound is on) takes its place. It can be switched off in settings.
- **Sizing:**
  - the board fills the width minus 16px gutters;
  - cells are about 48px on a 360px phone for 7×7 (about 55px for 6×6);
  - the numbers are large enough to read at arm's length.
- **Keyboard on mobile:** the username and password fields use `autocapitalize="none"`, `autocomplete="username"` / `"current-password"` / `"new-password"`, and `enterkeyhint`.
- **Desktop and tablet:**
  - the same app appears as a **centred column, max 480px**, on a soft paper background;
  - on screens wider than 1024px, the history and admin pages use a wider layout (admin is built for desktop first, but still usable on a phone);
  - keyboard controls (arrow keys) work on the board.
- **Landscape on phones:** the board stays usable, with the controls moved to the side, but layouts are designed for portrait. During a match on a short landscape screen, a gentle "rotate for a bigger board" hint appears.

### 2.1 Core principles
1. **Two people, not a social network.** There's no friend list, search or feed. There's *you* and *your person*.
2. **Minimal first, sweet second.** The UI is clean and quiet. Couple-ish touches are small details, not decoration. Rule of thumb: **at most one heart-ish motif per screen.**
3. **Fast to a game.** Once you're paired, getting to a race takes at most 3 taps from opening the app.
4. **Fair and calm competition.** The timer is honest and checked by the server. Losing copy is kind.

### 2.2 Screen list

| # | Route | Screen | Access |
|---|---|---|---|
| 1 | `/` | Landing page (logged out): one-line pitch, "Play solo" and "Sign up / Log in" | public |
| 2 | `/login`, `/signup` | Username + password forms | public |
| 3 | `/onboarding` | Name and emoji, then timezone, then invite your person | player |
| 4 | `/join/[code]` | Accept a partner invite | public, then player |
| 5 | `/home` | **Portal home**: partner card (online status) and game cards (Zip plus a "Coming soon" card) | player |
| 6 | `/games/path` | **Zip home**: solo play (grid size × difficulty) and "Challenge [partner]" | public (solo) |
| 7 | `/games/path/solo?size=6&d=easy` | Single-player board | public |
| 8 | `/games/path/new` | Match setup | player + paired |
| 9 | `/games/path/match/[id]` | Lobby, then countdown, round, round result, final summary | player + match member |
| 10 | `/history`, `/history/[matchId]` | Match history and analytics | player |
| 11 | `/settings` | Profile, theme, sounds and vibration, unpair | player |
| 12 | `/admin/login` | **Admin** login (a separate page and account type, §7) | public |
| 13 | `/admin/**` | Admin dashboard: overview, levels, generate, jobs, scheduler, retention | admin only |

Logged-out solo play keeps progress only in `localStorage`. Multiplayer and history need an account.

### 2.3 Onboarding (one partner only)

```
Sign up (username + password)
   ↓
Step 1: "What should your person call you?"   [display name] [pick an emoji 🦦🐢🌙🍓☕…]
Step 2: "Where are you right now?"            [timezone auto-detected → confirm]
Step 3: "Invite your person"                   ┌──────────────────────────┐
                                               │  tincan.app/join/K7Q2MD  │ [Copy] [Share…]
                                               │  or tell them:  K7Q2MD   │
                                               └──────────────────────────┘
        "We'll let you know the moment they join."   [Skip for now → solo is still available]
```

- **Joining by code:** step 3 offers *"Enter their code instead"* for someone who already has a code.
- **Pairing:** pairing happens all at once in one database function, so it can't half-succeed. Both people then see the one-time **"strings connected"** moment (§3.3 #14).
- **One partner rule:** you can't create or accept a second partnership. Unpair is in Settings, behind a confirmation. The old partnership is archived, so its history stays viewable.
- **Invite codes:** 6 characters, without look-alike characters (0/O, 1/I). A code expires after 7 days and can be regenerated.

### 2.4 Portal home (`/home`)

```
 phone · 390×844
┌──────────────────────────────┐
│▒▒▒▒▒▒▒ status bar / notch ▒▒▒│  ← safe-area top
│ tincan                       │
│                              │
│ ┌──────────────────────────┐ │
│ │ 🍓 Arya      ● online     │ │  ← breathing dot
│ │ 9:14 pm for her           │ │
│ └──────────────────────────┘ │
│                              │
│ games                        │
│ ┌────────────┐┌────────────┐ │
│ │  1─2       ││            │ │
│ │    │       ││  more      │ │
│ │  4─3       ││  games     │ │
│ │ Zip        ││  soon ✧    │ │
│ │ one line,  ││ (dashed)   │ │
│ │ two of you ││            │ │
│ └────────────┘└────────────┘ │
│ last race: you 3–2 Arya  ›   │
│                              │
│ ┌──────────────────────────┐ │
│ │   Challenge Arya  ↗      │ │  ← primary CTA, thumb zone
│ └──────────────────────────┘ │
├──────────────────────────────┤
│  ⌂ Home    ▶ Play    ♡ Us    │  ← bottom tab bar
│▒▒▒▒▒▒▒ home indicator ▒▒▒▒▒▒▒│  ← safe-area bottom
└──────────────────────────────┘
```

- **Game registry:** `src/games/registry.ts` holds entries shaped like `{ key, displayName, tagline, status: 'live' | 'soon', href, Thumbnail }`. The "Coming soon" card comes from entries with `status: 'soon'`.
- **Partner status:** `online`, `playing`, or `offline · last seen 2h ago`.
- **Match invites:** a pending invite shows as a toast plus a banner: *"Arya wants a race · 7×7 · Best of 5 [Join] [Not now]"*.

### 2.5 Zip home (`/games/path`)

```
┌──────────────────────────────┐
│ ← Zip                    ?   │  ← ? opens how-to-play sheet
│                              │
│ race your person             │
│ ┌──────────────────────────┐ │
│ │ 🍓 Arya ● online          │ │
│ │ [  Set up a race  →    ] │ │
│ └──────────────────────────┘ │
│                              │
│ play solo                    │
│ grid   [ 6×6 | 7×7 ]         │  ← segmented, 44px tall
│ level  [easy|medium|hard]    │
│ best · 7×7 hard · 0:48       │
│ ◌ 12 levels saved offline    │
│                              │
│ ┌──────────────────────────┐ │
│ │        Start solo        │ │  ← thumb zone
│ └──────────────────────────┘ │
├──────────────────────────────┤
│  ⌂ Home    ▶ Play    ♡ Us    │
└──────────────────────────────┘
```

### 2.6 Match setup (`/games/path/new`)

```
┌──────────────────────────────┐
│ ← new race with Arya         │
│                              │
│ grid                         │
│ [   6×6    |    7×7    ]     │
│ difficulty                   │
│ [easy|medium|hard|🎲 mix]    │
│ mix = random level per round │
│ rounds                       │
│ ‹ 2 3 4 [5] 6 7 8 9 10 ⋯ ›   │  ← horizontal chip scroller
│ ⋯ = custom → number sheet    │     (3–99, numeric keypad)
│                              │
│ send as                      │
│ (•) in-app · Arya is online  │
│ ( ) link  [copy] [share…]    │  ← Web Share API sheet
│                              │
│ ┌──────────────────────────┐ │
│ │     Send invite 💌       │ │
│ └──────────────────────────┘ │
└──────────────────────────────┘
```

- **Rounds:** a preset from 2 to 10, or a custom number with `2 < n < 100`, i.e. 3 to 99. The server enforces the same range in the database and in the API.
- **Sending the invite:** an in-app invite pops up for your partner right away. A link opens the match lobby, and only your partner can use it. Invites expire after 15 minutes.
- **Before sending,** the server checks there are enough levels neither of you has seen for the chosen settings. If not, it says how levels will be reused (§6.4).

### 2.7 Match flow (`/games/path/match/[id]`)

```
 invited ──(accept)──▶ lobby ──(both ready)──▶ countdown 3·2·1 ──▶ solving
    │                                                           │ first finish
 declined/expired/cancelled                                     ▼ (other sees Give up)
                                   round_result (both Ready, or ~8s) ─▶ countdown ─▶ …
                                                                │ last round
                                                                ▼
                                                         final_summary
```

```
┌──────────────────────────────┐
│ ✕   round 2/5 · 7×7 · med    │  ← ✕ = leave (confirm sheet)
│ you 1840          Arya 1650  │
│          ⏱ 0:23.4            │
│ ┌──┬──┬──┬──┬──┬──┬──┐       │
│ │1━━━━━━┓ │  │  │ 5│       │  ← board: full width − 16px,
│ ├──┼──┼──┼┃─┼──┼──┼──┤       │    touch-action:none
│ │  │  │  ┃ │  ┃  │  │       │    thick bar = wall
│ │  │ 3│  ┗━━━ 2│  │  │       │
│ │  …                  │       │
│ └──┴──┴──┴──┴──┴──┴──┘       │
│ 🍓 Arya ▓▓▓▓▓▓░░░░ 58%        │  ← optional (§16)
│                              │
│  [ ↶ ]     [ ⟲ ]    [ 💡+15s ] │  ← 56px round buttons, thumb row
│▒▒▒▒▒▒▒ safe area ▒▒▒▒▒▒▒▒▒▒▒▒│  (no tab bar in-match)
└──────────────────────────────┘
```

When your partner finishes first, a banner slides down over the score bar, and **Give up** appears as a quiet text button in the thumb row.

- **The player who finishes first** sees *"Done in 0:41 ✓ waiting for Arya… (no pressure)"*.
- **The other player** sees a banner: *"Arya finished in 0:41"*. The **Give up** button appears **only now**. They can still finish for partial points.
- **Time limit:** each round ends after 10 minutes (configurable). Anyone who hasn't finished by then counts as having given up.

```
┌──────────────────────────────┐
│                              │
│     round 2 goes to you ✦    │
│                              │
│  you    0:41   +1000  ✓ flawless │
│  Arya   0:58   +707          │
│  ───────────────────────     │
│  total  you 2840 · Arya 2357 │
│                              │
│     next round in 3·2·1      │
│ ┌──────────────────────────┐ │
│ │         Ready            │ │
│ └──────────────────────────┘ │
└──────────────────────────────┘
```

The **final summary** shows:
- the winner, or *"perfectly matched"* on a tie;
- total scores and rounds won;
- a small chart of each player's round times;
- each player's fastest round;
- buttons for **[Rematch] [Home] [History]**.

### 2.8 History & analytics (`/history`)

- **Head-to-head:** an overall record (*"You 14 · Arya 11 · 2 ties"*) and the current streak.
- **Charts:** wins per week, average solve time by grid size and difficulty, and personal bests.
- **Match list:** click a match to see each round's times, scores, give-ups and hints used.
- **Data:** read from a summary view in the database, `v_match_summary` (§9).

### 2.9 Visual direction

**Mood:** a handwritten note on good paper. Soft, warm, a little playful, mostly quiet.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FBF7F2` (warm paper) | `#1C1820` (plum night) | page |
| `--surface` | `#FFFFFF` | `#26212B` | cards |
| `--ink` | `#2A2430` | `#F2ECE6` | text |
| `--muted` | `#8A8090` | `#9C93A2` | secondary |
| `--line` | `#E9E1D8` | `#3A3340` | grid lines |
| `--wall` | `#2A2430` | `#F2ECE6` | walls (thick, rounded caps) |
| `--you` | `#E2725B` (terracotta rose) | `#F08C78` | your path and score |
| `--them` | `#7C8CE0` (periwinkle) | `#97A4F0` | partner |
| `--ok` | `#5BAA8A` | `#6CC09C` | online dot, success |

- **Typography:**
  - **Fraunces** for headings and numbers;
  - **DM Sans** for UI text;
  - **DM Mono** (fixed-width digits) for timers;
  - all loaded through `next/font`.
- **Board:**
  - cells have 10px rounded corners and hairline grid lines;
  - checkpoints are ink circles with Fraunces numerals;
  - the path is a thick, rounded "thread" stroke with a very subtle hand-drawn wobble.
- **Copy tone:** warm and short, never sappy. For example:
  - "your person is online"
  - "waiting for Arya… take your time"
  - "give up (no judgment)"
  - "tie. perfectly matched."
- **Accessibility:**
  - play with the keyboard (arrow keys);
  - visible focus outlines;
  - colour is never the only signal;
  - text meets AA contrast;
  - touch targets are at least 44px.

### 2.10 Admin dashboard screens (§7)

```
┌──────────────────────────────────────────────────────────────┐
│ tincan · admin                     [● schedulers running] [⏸ Pause all] │
│ Levels  Generate  Jobs  Scheduler  Retention                   │
│                                                                │
│ Active levels     6×6: E 34 · M 31 · H 29    7×7: E 33 · M 30 · H 27 │
│ Today             9/15 generated · next slot 14:20 (hard 7×7)  │
│ Groq today        41 req · 162K / 200K tokens · cooldown: none  │
│ NIM today         3 req · fallback used 1×                      │
│ Recent failures   ⚠ 13:40 medium 6×6 — non-unique after 3 tries → NIM ✓ │
└──────────────────────────────────────────────────────────────┘
```

---

## 3. Motion & interaction design

### 3.1 Library and setup
- **Motion for React:** the `motion` package (`import { motion } from 'motion/react'`), with an exact version pinned.
- **`LazyMotion`** loads only the `domAnimation` features, so the bundle stays small. Use the `m.*` components.
- **`<MotionConfig reducedMotion="user">`** at the app root.
- **Plain CSS** for ambient, always-running effects (the breathing dot), so they don't need JavaScript every frame.
- **SVG** for the board and path. Path drawing uses `pathLength`.
- **Sound** comes from 3 tiny sound clips via the Web Audio API. It's off by default.
- **Vibration** uses `navigator.vibrate`, which works on Android only. iOS Safari doesn't support it, so there it silently does nothing.

### 3.2 Motion tokens (`src/styles/motion.ts`)

| Token | Value | Use |
|---|---|---|
| `dur.instant` | 80ms | press feedback |
| `dur.quick` | 140ms | cell fill, toggles |
| `dur.base` | 220ms | page and card transitions |
| `dur.gentle` | 360ms | banners, sheets |
| `dur.slow` | 600ms | reveals, score count-ups |
| `dur.ambient` | 2400ms | breathing loops |
| `ease.standard` | `cubic-bezier(0.2, 0, 0, 1)` | most things |
| `ease.enter` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | things arriving |
| `ease.exit` | `cubic-bezier(0.3, 0, 0.8, 0.15)` | things leaving |
| `spring.snappy` | `{ type:'spring', stiffness:520, damping:34 }` | path head, buttons |
| `spring.soft` | `{ stiffness:260, damping:26 }` | cards, banners |
| `spring.pop` | `{ stiffness:380, damping:18 }` | checkpoint pops only (used sparingly) |

**Rules:**
- **Calm limits:**
  - at most **2** animations calling for attention at once;
  - celebrations last **≤ 1.2s**;
  - nothing loops forever except the presence dot, which pauses when the tab is hidden;
  - no confetti storms, flashing, or full-screen shakes.
- **Performance:**
  - animate only `transform` and `opacity` (and SVG `pathLength`);
  - apply `will-change` only while an animation is running.

### 3.3 Catalogue of small interactions

| # | Moment | Animation | Timing |
|---|---|---|---|
| 1 | **Drawing the path** | The path is one SVG `<path>`. Each new segment grows from 0 to full length, and a small glowing "needle" dot follows the head with `spring.snappy`. | 90ms per segment |
| 2 | **Cell filled** | The cell fades to a 12% tint of your colour and pulses to 1.04× scale and back. | `quick` |
| 3 | **Checkpoint reached** | The ring pops to 1.18× and back (`spring.pop`) and the numeral turns your colour. An optional tick sound and an 8ms vibration play. The *next* checkpoint gets a faint 35% halo for one beat. | 260ms |
| 4 | **Backtrack** | The segment shrinks back. No penalty effect. | 120ms |
| 5 | **Blocked move** | The target cell nudges 2px, and the wall hit darkens briefly. There's never a popup. | 160ms + 200ms |
| 6 | **Puzzle complete** | The thread "tightens": the stroke briefly thickens and its corners smooth. A small **knot** loop draws at the end, a tiny ♡ floats up 12px and fades out, and a 20ms vibration plays. | ≤ 1.2s total |
| 7 | **Timer** | It doesn't jitter, thanks to fixed-width digits. On finish it freezes and fades to your colour. | `base` |
| 8 | **Countdown 3·2·1** | Each Fraunces numeral grows from 0.6× to 1× (`spring.soft`) and fades out. "go" becomes a line that draws across the board, and the board fades in. It's timed to server time. | 1s per digit |
| 9 | **Partner finished** | A banner slides down (`gentle`, `ease.enter`) and the partner's emoji hops 4px once. | 360ms |
| 10 | **Give up** | The button fades in 600ms after the banner, so it never jumps out. On press, the board's colours fade and the thread droops slightly. The copy says "no judgment". | 300ms |
| 11 | **Round result** | Scores count up, an underline draws under the winner's name, and the other player gets a kind line. | 600ms |
| 12 | **Final summary** | Two tin-can avatars slide toward each other and the string pulls taut. On a tie, both get a ♡. | 800ms |
| 13 | **Partner online** | When your partner comes online, the dot springs in and a one-time toast says "Arya is here". While they stay online, the dot breathes slowly (scale 1→1.15, opacity 0.7→1). | 2400ms loop |
| 14 | **Partner invite accepted** | Two dots sit on either side of the screen. A string draws between them, then a tiny "clink". This plays once in your lifetime as a couple. | 900ms |
| 15 | **Race invite toast** | The toast slides up and the 💌 wiggles once. | 360ms |
| 16 | **Idle touches** | After 20s idle on home, the logo string sways once (not looped). After 12s idle on a board, the next checkpoint's halo pulses once, as a nudge rather than a hint. Hovering a game card lifts it 2px and redraws the path in its thumbnail. | — |
| 17 | **Page transitions** | Pages fade in while rising 4px. The Zip card expands into the Zip home page (shared-layout `layoutId`). | `base` |
| 18 | **Buttons** | Pressing a button scales it to 0.97×. | `instant` |

### 3.4 Reduced motion

When `prefers-reduced-motion` is on:
- movement and scaling are replaced by opacity fades;
- the breathing dot and idle sway are off;
- the countdown digits swap with no scaling;
- completion shows the knot drawn instantly, with no floating heart;
- path segments appear instantly.

This is handled with `useReducedMotion()` plus `MotionConfig`. Sound and vibration have their own settings, separate from motion.

### 3.5 Startup animation: "the string across the distance"

**Concept.** Two little tin cans sit far apart, each with its own small clock showing a different time. A string leaves one can, drifts across a soft, faint dotted map of the distance, reaches the other can, and ties a tiny knot that becomes a heart. That knot settles into the **tincan** logo: two cans, a curved string and a small knot. The whole animation shows the idea of the app: separate places, one line between them.

**Storyboard** (full version is about 2.6s):

| Beat | Time | What happens | Motion |
|---|---|---|---|
| 0 | 0–150ms | Paper background (`--bg`), the same colour as the PWA splash, so there's no flash | — |
| 1 | 150–550ms | Two cans fade in at the far left and far right edges. Each has a tiny clock (one shows ☾ 11:40, the other ☀ 7:40) | opacity + 6px rise, `ease.enter`, staggered by 80ms |
| 2 | 550–700ms | A faint dotted arc (the "map") appears between them | dashes fade to 25% |
| 3 | 700–1600ms | The string leaves the left can and travels along the arc, with a little needle-dot at its tip. The arc wobbles once, as if blown by wind | `pathLength` 0→1, `ease.standard`; the needle follows with `offset-path` |
| 4 | 1600–1950ms | The string reaches the right can, which does a tiny happy tilt (4°). The string pulls taut, and the dotted map fades away | `spring.soft` |
| 5 | 1950–2350ms | At the middle of the string, a small loop draws and tightens into a **knot / ♡** | loop `pathLength` + scale 0.8→1, `spring.pop` |
| 6 | 2350–2600ms | Cans, string and knot gather into the compact logo at the top of the screen. The tagline fades in below, and the app appears underneath (cross-fade) | shared layout (`layoutId="logo"`), `base` |

**Variants:**
- **First launch, and the first launch after installing:** the full version, about 2.6s.
- **Later launches:** a **short version, about 900ms**: the cans are already in place, the string zips across in 400ms, then the knot and the logo. It's skipped entirely on in-app navigation and whenever the app was opened within the last 30 minutes. A timestamp in `localStorage` tracks that.
- **Skippable:** tapping anywhere jumps straight to beat 6, taking 150ms.
- **Not blocking:** the animation runs *on top of* the app as it loads, so it never delays the app by itself. Auth and data load in parallel. If loading takes longer, beat 6 holds on the logo with a gentle string "breath" until the app is ready (with a 4s cap).
- **Reduced motion:** a static logo fades in over 300ms, then fades out. No travel or knot drawing.

**Technology (recommended): inline SVG with Motion for React**, rather than Lottie.
- **Why:**
  - it adds no extra runtime: Lottie's web player is about 60KB gzipped or more, plus the JSON file;
  - it uses the same colour tokens, so dark mode works automatically;
  - the same SVG pieces are reused for the logo, the "strings connected" moment (§3.3 #14) and the final summary.
- **How the parts move:**
  - **the string:** an SVG path animated with `pathLength`;
  - **the needle:** follows the path using CSS `offset-path`;
  - **the cans:** small SVG groups.

**Pairing with the PWA splash (avoiding a double splash):**
- **Matching colours:** the manifest's `background_color` = `--bg` (`#FBF7F2`) and `theme_color` = `#FBF7F2`. In dark mode, a `theme-color` meta tag with `media="(prefers-color-scheme: dark)"` sets `#1C1820`.
- **Android:** the system splash shows the app icon on the background colour. Our animation then starts on the **same colour**, beginning with the cans *where the icon was* (centre). Beat 1 is adjusted for installed launches: the cans split outward from the centre, so the system splash flows into our animation.
- **iOS:** the `apple-touch-startup-image` splash images (generated per device size) show **only the paper background and the small logo knot in the centre**. The animation's first frame is identical (the knot then "unties" into the string), so there's no flash.
- **Inline first frame:** the first frame is rendered inline in the HTML that the server sends, with critical CSS inlined, so nothing jumps while JavaScript loads.

**Performance budget:**
- **Size:** under **8KB** gzipped for the SVG and animation code, loaded lazily with `LazyMotion` `domAnimation`.
- **Assets:** no images or fonts besides Fraunces. The tagline uses a font that's already preloaded.
- **Smoothness:** **60 fps** on a mid-range Android phone. Only transforms, opacity and stroke dash values are animated.
- **No delay:** it never delays first contentful paint (FCP) or largest contentful paint (LCP); the app renders underneath.
- **Testing:** checked in a Lighthouse "PWA cold start" run and with a CPU-throttled trace (4×).

### 3.6 Performance rules
- **Rendering the board:**
  - cells are memoised and never re-render while you drag;
  - only the path's `d` attribute and the head position change, batched once per animation frame;
  - pointer handling lives in refs, not React state.
- **Targets:** **60 fps** on a mid-range Android phone, and input response under 16ms.
- **Background tabs:** ambient animations pause when `document.hidden`.
- **No layout reads during drag:** the board's size is measured once, and again only when the window resizes.

---

## 4. Puzzle engine (`src/games/path/engine/`, plain TypeScript, shared by browser, server and tests)

The engine is **no longer the source of levels**; AI models propose them (§5). The engine is the **judge and toolbox**. It holds the validator, solver, uniqueness check, difficulty rater, repair tools, duplicate-detection hashing, hints, and an algorithmic generator. That generator is used for test data, for "guided" AI prompts, and as an optional emergency fallback.

### 4.1 Data model

```ts
type Cell = number;                         // r*n + c
interface Puzzle {
  v: 1; size: 6 | 7;
  checkpoints: Cell[];                      // [0] = "1", last = "N"
  walls: [Cell, Cell][];                    // blocked orthogonal edges, a<b
}
interface Level extends Puzzle {
  id: string; code: string;                 // e.g. "M7-0042"
  difficulty: 'easy' | 'medium' | 'hard';
  solution: Cell[];                         // server-side for multiplayer
  metrics: LevelMetrics;
}
```

A valid solution path:
- starts at `checkpoints[0]`;
- moves only between orthogonal neighbours with no wall between them;
- visits every cell exactly once;
- reaches the checkpoints in order;
- ends on `checkpoints.at(-1)`.

### 4.2 Modules
- **`validate.ts`:**
  - checks a puzzle's structure (bounds, duplicates, walls only between neighbouring cells, first ≠ last checkpoint);
  - checks a path against a puzzle;
  - is used for AI proposals **and** for players' submitted paths.
- **`solver.ts`:** a depth-first search that counts solutions up to a limit (`maxSolutions = 2` for the uniqueness check). It cuts off dead branches early:
  - checkpoint order, so you can't step on a later checkpoint early;
  - the next checkpoint must still be reachable;
  - **checkerboard parity:** the path alternates square colours, so the leftover counts must stay balanced, and the distance to the next checkpoint must have the right parity;
  - **dead ends:** at most one unvisited cell may have only one free neighbour, and only the final cell may be a dead end;
  - **connectivity:** flood-fill to make sure no unvisited cell is cut off;
  - **pockets:** checks for cells that split the board into two pockets (Tarjan's algorithm, run every few steps);
  - **move ordering:** try the neighbour with the fewest free neighbours first;
  - **step limit:** stops after a fixed number of steps, which counts as a rejection.
- **`rater.ts`:** a "human-style" logic solver that only makes forced moves:
  - a cell with only 2 open sides must use both;
  - corridors forced by walls;
  - dead-end reasoning;
  - parity contradictions.

  It produces `LevelMetrics`: the share of the board solvable by logic alone, how many guesses the full solver needs, checkpoint count, wall count, and turns per cell. It then maps those metrics to a difficulty band (§4.3).
- **`repair.ts`:** small, deterministic fixes (§5.5):
  - **add a wall at a divergence point:** where a second solution first leaves the intended path, it uses an edge the intended path doesn't. Walling that edge removes the second solution and is always safe;
  - **promote a cell to a checkpoint**, renumbering the rest;
  - **drop a redundant wall** to lower difficulty.
- **`canonical.ts`:** a hash of the level that's the same under all 8 rotations and reflections. It's used to reject duplicates, including levels that are just a mirror image of an existing one.
- **`hint.ts`:** finds the longest correct prefix of your path, then returns `{ truncateTo, nextCell }`.
- **`algo/`:** a deterministic generator (seeded random numbers with `cyrb128` → `sfc32`):
  1. start from a snake path;
  2. randomise it with "backbite" moves;
  3. place checkpoints;
  4. add walls until there's exactly one solution;
  5. rate it.

  It's used for the "guided" prompt skeletons (§5.4), test data, and the optional fallback.

### 4.3 Difficulty bands (starting values, to be tuned in playtesting)

| | Easy | Medium | Hard |
|---|---|---|---|
| Checkpoints, 6×6 | 10–12 | 7–9 | 5–7 |
| Checkpoints, 7×7 | 12–14 | 9–11 | 6–8 |
| Walls | 0–4 | 4–10 | 6–14 |
| Solvable by logic alone | ≥ 90% | 60–90% | < 60% |
| Guesses the solver needs | ≤ 2 | 3–15 | 16+ |

The research saw real boards around 6×6–7×7 with roughly 8–11 checkpoints and 10–11 walls, which is about our "medium".

**A level's difficulty is decided by the rater, not the AI.** If the model asks for "hard" but produces a "medium", the level can be filed under medium when that pool needs levels (§5.5).

**Performance targets in Node:** under 5ms to check uniqueness on a typical 7×7, and under 50ms for the full gate excluding the AI call.

### 4.4 Input model (`usePathInput`)

- **Start:** press on checkpoint 1, or on the end of your current path, to start drawing (`setPointerCapture`).
- **Fast drags:** if the pointer skips cells, the engine walks along the line one cell at a time.
- **Extending:** the path can only grow from its end, into a neighbouring cell that is wall-free, unvisited, and doesn't break checkpoint order. Anything else gives the "blocked move" nudge (§3.3 #5).
- **Backtracking:**
  - dragging onto the previous cell removes the last step;
  - dragging onto any earlier cell, or tapping a cell on your path, cuts the path back to it;
  - each backtrack counts once, and "flawless" means zero backtracks.
- **Undo / Reset:**
  - Undo (`Ctrl/Cmd+Z`) undoes your last action;
  - Reset clears back to cell 1;
  - Reset asks for confirmation if the path is longer than 10 cells.
- **Keyboard:** arrow keys extend or backtrack, and Backspace backtracks.
- **Hint:**
  - **in solo play** it's worked out locally, because solo levels come with their solution;
  - **in a race** it comes from the server and adds **+15s** to your time.
- **Winning:**
  - the browser checks after every step, for instant feedback;
  - in a race, the server also re-checks the submitted path before it counts.
- **Recovery:** the path, undo history and backtrack count are saved to `sessionStorage` after every step, so a page refresh mid-round restores your board.

---

## 5. Level pipeline: AI generation with a deterministic gate

### 5.1 Being honest about AI models and this puzzle

AI language models are **not reliable** at directly producing valid puzzles of this kind, where one path must cover every cell and there must be exactly one solution. They're even worse at it when they also have to hit a difficulty target. Typical mistakes we should expect:
- claimed solution paths that skip or repeat cells;
- paths that pass through their own walls;
- checkpoints out of order;
- puzzles with many solutions;
- coordinates off by one.

Reasoning models like gpt-oss do better, but a token budget for reasoning is still costly.

So the design treats the AI as a **creative proposer** and our engine as the **only authority**. Nothing reaches players unless the validator and solver accept it. Every rejection becomes concrete feedback for a retry. We'll **measure the acceptance rate in a spike (M3)** before relying on it, and tune the prompt and mode based on what we see.

### 5.2 Providers

| | Primary | Fallback |
|---|---|---|
| Provider | **Groq** | **NVIDIA NIM** (build.nvidia.com) |
| Endpoint (OpenAI-compatible) | `https://api.groq.com/openai/v1/chat/completions` | `https://integrate.api.nvidia.com/v1/chat/completions` |
| Model | `openai/gpt-oss-120b` | `nvidia/nemotron-3-super-120b-a12b` (alternatives: `nvidia/llama-3.3-nemotron-super-49b-v1.5`, `nvidia/nemotron-3-ultra-550b-a55b`). **Check the exact id on build.nvidia.com**, because forum posts show variations. |
| Key (server-only) | `GROQ_API_KEY` | `NVIDIA_API_KEY` |
| Free-tier limits | Groq's docs table shows **30 requests/min, 1,000/day, 8,000 tokens/min, 200,000 tokens/day** for this model. Limits apply to the whole organisation; check the console's limits page for the live numbers. | Developers report about **40 requests/min**. NVIDIA doesn't publish an official TPM or daily figure, so treat it as uncertain. |
| Structured output | `response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } }`. Groq documents strict mode for gpt-oss-20b and 120b, but **community reports say it's sometimes ignored or rejects some schema features**. So we keep the schema simple (no unions, `additionalProperties:false`, every field required) and **always validate again with zod**. | Try `response_format: { type: 'json_object' }` or NIM's guided JSON (`nvext.guided_json`). If it isn't supported, use prompt-only JSON plus zod. |
| Reasoning | `reasoning_effort: 'medium'`, adjustable from the admin page. Reasoning tokens **count against the per-minute token limit**. `max_completion_tokens` is about 4,000. | Use the model's own "detailed thinking" setting if it has one. |

**Client code:** a thin `LlmProvider` interface (`src/server/llm/`) using the official `openai` npm package pointed at each provider's URL. It returns the parsed JSON plus usage info: prompt, completion and reasoning tokens, latency, and rate-limit headers. All model calls run **only on the server**, inside the Next.js app.

### 5.3 What the model must return (strict JSON)

Coordinates are `[row, col]` starting at 0. The solution is a start cell plus a **string of moves**. That uses few tokens and is easy for us to check.

```json
{
  "size": 6,
  "difficulty": "medium",
  "checkpoints": [[0,0],[2,3],[4,1],[5,5],[1,4],[3,2],[5,0]],
  "walls": [{"r":1,"c":2,"side":"E"},{"r":3,"c":3,"side":"S"}],
  "solution": {"start":[0,0], "moves":"RRRRRDLLLLDRRRRDLLLLDRRRRDLLLLL"},
  "design_note": "short rationale (≤ 200 chars)"
}
```

- **Moves** are `U/D/L/R`, with exactly `n² − 1` of them.
- **Walls** use only `E` (east) or `S` (south) sides, so each wall has exactly one way to be written down.
- **zod** sets the rules: checkpoint count range for the difficulty, coordinate bounds, and no duplicates.

### 5.4 Prompt strategy (versioned as `prompts/v{N}.ts`, with the version id stored on each level)

There are two **modes**, switchable from the admin page:
1. **`guided` (default, expected to be accepted much more often).**
   - The server builds a random full-coverage path with `algo/`, from a seed, and hands it to the model as a **skeleton** (a move string).
   - The model's creative job is to choose **which cells become checkpoints, and where walls go**, so the puzzle has a satisfying flow at the requested difficulty. It must stay within the checkpoint range and wall budget.
   - Because the solution is fixed, path-validity failures disappear. The gate only has to fix uniqueness and difficulty.
2. **`freeform`.** The model invents everything, including the solution path. It gives more variety but is accepted less often. It's useful for experiments, or as a mix (for example 1 in 5 jobs).

**The prompt includes:**
- the rules, in very short form;
- the JSON schema;
- the bands for the requested difficulty (§4.3);
- 1–2 **accepted** levels as compact examples, rotated so outputs don't converge;
- "do-not" rules: don't put checkpoints next to each other, don't put the first and last checkpoint together, don't copy the examples.

**On a retry,** the next message adds the gate's **specific feedback**, for example:
- "moves[17] enters cell (3,4) twice";
- "puzzle has ≥2 solutions; they diverge at (2,2): add a wall or checkpoint there";
- "rated easy (logic 96%); for hard use fewer checkpoints, e.g. 6".

### 5.5 The gate (`src/server/levels/gate.ts`)

```
LLM JSON ─▶ 1 parse + zod schema ─▶ 2 normalise (dedupe walls, sort)
         ─▶ 3 solution check (validate.ts)
               └ invalid? → run solver on the puzzle itself:
                    exactly 1 solution → ACCEPT with OUR solution (repair: "solution_replaced")
                    0 → reject "unsolvable"   ≥2 → go to 4 with solver's first solution
         ─▶ 4 uniqueness (solver, max 2)
               └ ≥2 → repair: add divergence walls (≤ wall budget) / promote checkpoint, re-check (≤ 6 repair steps)
         ─▶ 5 rate difficulty (rater.ts)
               └ in requested band → ok
               └ in another band → re-label if that bucket is below quota, else reject "out_of_band" with feedback
         ─▶ 6 dedupe (canonical hash vs levels table)
         ─▶ 7 ACCEPT → insert into `levels` (status 'active') + provenance
```

**Retry policy for each requested level:**
1. Groq, up to `max_attempts_groq` tries (default **3**), with feedback after each.
2. Then NIM, up to `max_attempts_nim` tries (default **2**).
3. Then the optional **algorithmic fallback**, which is admin-switchable and labelled `source='engine'` (see §16).
4. If that's off too, the job slot is marked `failed`, and the admin overview shows it.

**What we record for every attempt** (`generation_attempts`):
- provider, model, prompt version, mode, attempt number;
- prompt, completion and reasoning tokens, and latency;
- the outcome: `accepted`, `invalid_json`, `invalid_schema`, `invalid_path`, `unsolvable`, `non_unique`, `out_of_band`, `duplicate`, `rate_limited` or `provider_error`;
- error details, and the raw response (cut to 8KB and deleted after 30 days).

**On each accepted level** we store `source` (`llm`, `llm_repaired` or `engine`), provider, model, prompt version, mode, attempt count, total tokens, and the repair log.

### 5.6 Token budget (this is the main constraint)

**Rough cost:**
- each attempt uses about **1.5K prompt tokens** and **1.5–3K completion tokens**, including reasoning at medium effort;
- so about **3–5K tokens per attempt**.

**What Groq's free tier allows:**
- **8K tokens per minute** means at most about 1–2 attempts per minute, so we space Groq calls **≥ 60–90s apart**;
- **200K tokens per day** means about **40–60 attempts per day**.

**The daily target:**
- 15 levels at about 1.5–3 attempts each is **25–45 attempts**, which fits, but leaves little room.
- The scheduler keeps track of `tokens_today` per provider. It **stops using Groq at 85%** of the daily budget and moves on to NIM.

**Launch seeding:**
- 20 levels per difficulty is 60 levels, or **120 if it's per grid size** (§16).
- That's roughly 90–360 attempts, which is **more than one day of Groq's free tier**. Options:
  - (a) spread the seed over 2–4 days;
  - (b) seed mainly with NIM;
  - (c) allow engine fallback for seeding only.
- Default: **(a) and (b) together**, picking up where it left off if interrupted (§6.5).

---

## 6. Scheduling, ingestion & level selection

### 6.1 Approach: one frequent "ticker", configured from the database

We use **Vercel Schedules**, which replaces the legacy Cron Jobs.
- **Configuration:** a static `schedules` entry in `vercel.json` targets the **path** `/api/internal/scheduler/tick` (POST) on a short interval (default every 10 minutes, `*/10 * * * *`).
- **Why static, not dynamic:** dynamic `@vercel/schedules` `Schedules.create()` schedules publish to Queues, which we don't need. The **actual timings live in the database**, so the admin can change them with **no redeploy**.
- **Security:** the handler checks a `CRON_SECRET` header itself. Vercel's docs say `handleSchedule` does *not* check `CRON_SECRET`, so the route handler must.
- **Check before relying on it:** Vercel Schedules is in public beta, so check the frequency limits for your plan (§16). Backup option: Supabase `pg_cron` with `pg_net` calling the same route every few minutes. The route is the same either way.
- **Running time:** `export const maxDuration = 300`. Each tick works for at most about 240s, then stops cleanly.

### 6.2 What each tick does (`src/server/scheduler/tick.ts`)

1. **Take the lock.** A database function `try_scheduler_lock(lease_seconds)` uses `pg_try_advisory_xact_lock` plus a lease row. If another tick is already running, this tick exits immediately.
2. **Read `scheduler_config`.** If `frozen` is set, record nothing and exit. "Pause all" stops both generation **and** retention, so the number of levels stays constant.
3. **Housekeeping** (cheap):
   - expire old invites;
   - time out rounds past their deadline. The API also does this lazily whenever a match is read;
   - mark matches abandoned after 30 minutes idle;
   - delete raw model responses older than 30 days.
4. **Create today's jobs.** For each enabled slot whose local time today has passed and which has no `job_runs` row for `(slot_id, run_date)`, insert a `pending` job. A unique key makes this **safe to run more than once**: a slot can't run twice in a day.
5. **Run jobs.** Pick the oldest pending job (manual jobs come first) and run **one model attempt at a time**. The tick respects `min_seconds_between_calls` and each provider's `cooldown_until`. It keeps going until its time budget is used up. A job that is part-done stays `running` with its progress saved and continues on the next tick.
6. **Retention.** Once a day, if enabled and not frozen, apply `retention_policy` (§6.6).
7. **Release the lock and write a summary** to `job_runs`.

### 6.3 Slots and quotas (default: 15 per day, spread out)

`generation_slots` rows look like `{ local_time, timezone, difficulty, size, count, enabled }`. **Default:** 15 slots, one level each, spaced about 80–100 minutes apart and alternating difficulty:

| Easy | Medium | Hard |
|---|---|---|
| 00:30, 05:10, 09:50, 14:30, 19:10 | 02:00, 06:40, 11:20, 16:00, 20:40 | 03:30, 08:10, 12:50, 17:30, 22:10 |

**Grid size per slot:** sizes alternate 6×6 and 7×7 by default, which gives about 2–3 of each per difficulty per day (§16).

**Rate limits:**
- **On a 429 ("too many requests"):**
  - read `retry-after`, or Groq's `x-ratelimit-reset-requests` / `x-ratelimit-reset-tokens` headers;
  - set the provider's `cooldown_until`;
  - back off exponentially with random jitter (30s → 60s → 120s…, capped at 15 minutes);
  - the job stays pending.
- **Repeated 5xx errors:** if a provider returns server errors **3 times in a row**, the job switches to the fallback provider for this run.

### 6.4 Ingestion & picking levels

- **Accepted levels** go into `levels` as `active` and are **immediately available** to solo play and races.
- **What counts as "seen":** `level_plays(user_id, level_id, context, played_at)` is recorded the moment a level is **shown** to a player, solo or race.
- **Race picks** (`pick_level(partnership_id, size, difficulty, exclude[])`, run when each round starts):
  1. **First choice:** an active level of the right size and difficulty that **neither partner** has played, newest first, plus a little randomness.
  2. **If there are none,** the least recently played level, counted across both partners.
  3. **Last resort,** if a bucket is empty (only during launch problems): engine fallback, if enabled, or the nearest other difficulty. The players see a small notice.
- **Solo picks:**
  - a logged-in player gets an unseen level for themselves;
  - a logged-out visitor gets a random active level not in the list of ids their browser sends from `localStorage`.
- **Pool warning:** match setup warns if a long match (for example 99 rounds) needs more levels than the unseen pool has, and explains that levels will be reused.

### 6.5 Seed script

```
pnpm levels:seed --per-difficulty 20 --sizes 6,7 [--provider auto|groq|nim] [--mode guided]
```

- **No separate service.** It's a `tsx` script that imports the **same** `src/server/levels/pipeline.ts`, so it's part of the same Next.js project.
- **What it does:** it writes with the server's service key, respects the same pacing and cooldowns, and can be **resumed**: it fills only what's missing in each size and difficulty.
- **Alternative:** the admin "Generate" page can queue the seed as `kind='seed'` jobs, which the ticker then works through over a few days.

### 6.6 Retention

`retention_policy` (one row of settings, editable in admin):
- **`mode`:** `none`, `keep_newest_n` or `retire_older_than_days` (default **`none`** at launch);
- **`keep_n_per_bucket`** (default 200);
- **`max_age_days`** (default 90);
- **`action`:** `retire` (default) or `delete`;
- **`purge_retired_after_days`:** permanently delete retired levels after this long (default off).

**Hard rule:** a level used by any match round is **never** deleted. The database's foreign key is `ON DELETE RESTRICT`, so the code can only retire such a level. A retired level stays in history and replays, but is never picked again.

**Dry run:** the admin page offers a preview, e.g. "Policy would retire 12, delete 0".

---

## 7. Admin

### 7.1 Admin identity (recommended approach)

- **Separate Supabase Auth user:** the admin is its own Supabase Auth user, made by `pnpm admin:create --username <name>`. The script prompts for the password, so it's never in a file.
- **The role is in the login token:** `app_metadata.role = 'admin'` is set by the server's service key. Users can't change `app_metadata`, so the role is included in the JWT token safely.
- **Same synthetic-email scheme as players:** the username maps to a made-up email address, under a separate prefix (`admin.{username}@…`).
- **Login:** a **separate** page, `/admin/login`.
- **Kept apart from players:** admin accounts have **no player profile**, can't be partnered, and never show up in games.
- **Checked in layers:**
  1. `proxy.ts` sends anyone on `/admin/**` without an admin role to `/admin/login`. It reads the role with `getClaims()`.
  2. **Every** admin page and Server Action calls `requireAdmin()` on the server.
  3. The database's row-level security uses `is_admin()`, which checks `auth.jwt()->'app_metadata'->>'role' = 'admin'`.
- **Audit log:** every change an admin makes is recorded in `admin_audit_log`.
- **Considered and rejected:** an env-var username and password with its own cookie. It's simpler, but it duplicates the login system, can't be revoked, and doesn't show up in the database's security rules.

### 7.2 Admin pages (Server Components and Server Actions, all inside the Next.js app)

| Page | What it does |
|---|---|
| **Overview** `/admin` | Active level counts per size and difficulty, today's slot progress, Groq and NIM usage today against the limits, cooldowns, recent failures, and the global **Pause all / Resume** switch. |
| **Levels** `/admin/levels` | Filter by size, difficulty, status, source and date. Preview each level on the real board, with a "show solution" toggle. Shows metrics, provenance and the attempt history. Actions: retire, restore, delete (only if never used in a match), and bulk actions. |
| **Generate** `/admin/generate` | Generate levels by hand: difficulty (or all), size, count (1–20), provider (auto, Groq or NIM), mode (guided or freeform), reasoning effort. Creates `manual` jobs that are processed right away within the request's time budget, with the rest left to the ticker. Shows live progress. |
| **Jobs** `/admin/jobs` | Job runs with status, how many levels each produced, tokens and duration. Open a job to see each attempt's outcome, the gate's feedback and the raw response. Retry failed jobs. |
| **Scheduler** `/admin/scheduler` | Edit slots (time, timezone, difficulty, size, count, on/off), the daily quota per difficulty, mode, retry limits, the minimum gap between calls, the token budget threshold, and the engine-fallback switch. Also shows "next 5 runs". |
| **Retention** `/admin/retention` | Edit the policy, preview it as a dry run, and run it now. |

---

## 8. Architecture (one Next.js app)

### 8.1 Stack & boundaries
- **One Next.js 16 app** (App Router, TypeScript strict, React 19), deployed on **Vercel** using the default Node.js runtime with Fluid Compute. There are no `edge` routes.
  - **UI:** React Server Components and client components.
  - **Game backend:** **route handlers** under `src/app/api/**`. These are called by the realtime game client.
  - **Admin forms:** **Server Actions**, for admin and settings forms.
  - **Scheduled work:** the scheduler ticker is a route handler triggered by Vercel Schedules.
  - **Server-only code:** `src/server/**`, which holds the AI clients, the gate, the scheduler, and match logic. It's marked with `import 'server-only'` so it can't end up in the browser.
- **Supabase is only Postgres, Auth and Realtime.** We use **no Supabase Edge Functions**. Business rules live in TypeScript in the Next.js app, plus a few small database functions that need locking or must run as one atomic step.
- **Libraries:**
  - Tailwind CSS v4 for styling;
  - Motion for React for animation;
  - Zustand for the match state in the browser;
  - zod for validating every input;
  - `openai` (the SDK pointed at Groq or NIM);
  - `@supabase/supabase-js` and `@supabase/ssr`.
- **Before writing code,** read the docs bundled with Next.js (`node_modules/next/dist/docs/`). In Next 16, `proxy.ts` replaces `middleware.ts`.

### 8.2 Auth (players)
- **Usernames:** a username maps to a made-up email address, `{username}@users.tincan.invalid`, and the project's **"Confirm email" setting is turned off**.
- **Sign-up and log-in** go through route handlers that check the username format first.
- **Sessions:** they're kept in **HTTP-only cookies** through `@supabase/ssr`, and `proxy.ts` refreshes them on every request.
- **Checking identity on the server:** server code verifies who you are with `getClaims()` (or `getUser()`), **never** `getSession()`.
- **Password recovery:** there's none by email, because there are no real emails (§16).

### 8.3 Realtime

| Need | How |
|---|---|
| Partner online, playing or offline | **Presence** on the channel `couple:{partnershipId}`, plus `profiles.last_seen_at` updated every 60s |
| Match and round state | **Postgres Changes** on `matches`, `match_rounds` and `round_results`. These respect row-level security and are the source of truth. |
| Short-lived signals: progress %, ready taps, emoji pokes | **Broadcast** on the private channel `match:{id}`, with Realtime Authorization so only the two members can join |
| Reconnecting | Fetch a fresh copy from `GET /api/matches/[id]` |

### 8.4 What the server decides

| Concern | How |
|---|---|
| Which level each round uses | The server calls `pick_level` and stores `match_rounds.level_id`. |
| Keeping the level secret | The **`levels` table can't be read by players directly**. Route handlers serve the puzzle **without its solution**, and only from `starts_at − 300ms`. |
| Round start time | Set by the database's clock: `starts_at = now() + countdown`. |
| Finish time | The handler checks the submitted path with `validate.ts`, then a database function stamps `clock_timestamp()` and calculates the time (plus any hint penalty). |
| Give up | Only allowed after the opponent has finished, or after the deadline. |
| Ending a round and starting the next | `resolve_round` locks the round row (`FOR UPDATE`). It's **safe if it runs twice**. |
| Clock sync between players | The browser calls `GET /api/time` 5 times and keeps the reading with the shortest round trip. Countdowns use that offset. |

### 8.5 Browser storage (as you asked)
- **`sessionStorage`**, key `tincan:path:match:{id}`, holds:
  - the current round;
  - round scores so far;
  - my path and undo history;
  - backtracks and hints used.

  It's cleared when the match ends.
- **`localStorage`** holds:
  - preferences;
  - solo personal bests for logged-out visitors;
  - which levels they've seen;
  - whether they've seen the tutorial.
- **Wrapped in try/catch:** every storage access is, so the app still works when storage is blocked.
- **Supabase** keeps the permanent records: round results, match summaries, level plays and solo runs.

### 8.6 Installable app (PWA)

**Web app manifest:** `src/app/manifest.ts`, using Next's built-in `MetadataRoute.Manifest`.

```ts
{ name: 'tincan', short_name: 'tincan', description: 'two cans, one string, any distance.',
  id: '/', start_url: '/home?source=pwa', scope: '/',
  display: 'standalone', display_override: ['standalone'], orientation: 'portrait',
  background_color: '#FBF7F2', theme_color: '#FBF7F2',
  icons: [ {src:'/icons/192.png',sizes:'192x192',type:'image/png'},
           {src:'/icons/512.png',sizes:'512x512',type:'image/png'},
           {src:'/icons/maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'},
           {src:'/icons/mono.svg',sizes:'any',type:'image/svg+xml',purpose:'monochrome'} ],
  shortcuts: [ {name:'Play solo',url:'/games/path?quick=1'}, {name:'Challenge my person',url:'/games/path/new'} ],
  screenshots: [ /* 2 portrait 1080×1920, form_factor:'narrow' — for the richer Android install sheet */ ] }
```

**Icons and splash screens:**
- **App icons:**
  - a master `icon.svg` of the logo: two cans and a knot on paper;
  - generated sizes 192 and 512;
  - a **maskable** 512 with the logo kept inside the central 80% safe zone;
  - a monochrome SVG.
- **Apple icons:** `src/app/apple-icon.png`, 180×180, with no transparency. Next adds the `<link rel="apple-touch-icon">` automatically.
- **Browser tab icons:** a favicon `icon.svg`, plus `favicon.ico` as a fallback.
- **iOS splash screens:** `apple-touch-startup-image` links, one per device resolution and orientation, generated by a build script (`pwa-asset-generator`, or a small `sharp` script, in `scripts/`). They show the paper background with a small centred knot, the same as the first frame of the startup animation (§3.5).

**iOS meta tags,** set through Next's `metadata` and `viewport` exports:
- `appleWebApp: { capable: true, title: 'tincan', statusBarStyle: 'default' }`;
- `viewport: { viewportFit: 'cover', themeColor: [light, dark], width: 'device-width', initialScale: 1 }`;
- `format-detection: telephone=no`.

The design depends on the safe-area padding from §2.0, because with `viewport-fit=cover` the page draws under the notch and home indicator.

**Service worker: Serwist, recommended over writing our own.**
- **Package:** use **`@serwist/turbopack`**, Serwist's Turbopack integration. Next 16 builds with Turbopack by default, and the older webpack plugin `@serwist/next` would force `next build --webpack`.
- **How it's built:** the worker source is `src/app/sw.ts`, served through Serwist's route-handler setup, and registered with `SerwistProvider` in the root layout.
- **In development:** the worker is **turned off**.
- **Check first:** Serwist's Turbopack integration is new, so confirm the setup in M2b. If it's unstable, fall back to `@serwist/next` with a webpack build, or a small hand-written `public/sw.js` (Workbox-style strategies written directly).

**Caching strategy:**

| Request | Strategy |
|---|---|
| App shell, `/_next/static/*`, fonts, icons | **Precache** (versioned) and **CacheFirst** |
| Navigations (HTML) | **NetworkFirst** with a 3s timeout, falling back to the cached shell for `/home`, `/games/path` and `/games/path/solo`, and an **offline page** for the rest |
| `GET /api/solo/level` | **Not** cached by the service worker. The app keeps its own **offline level pack** instead (below). |
| `/api/auth/*`, `/api/matches/*`, `/api/rounds/*`, `/api/partner/*`, `/api/internal/*`, `/admin/**`, Supabase URLs (REST, Auth, Realtime websocket) | **NetworkOnly**, never cached |
| Any response with `Set-Cookie`, `Cache-Control: private/no-store`, or an `Authorization` header | Never cached, enforced by a plugin |
| `POST` requests | Never cached. Solo results made offline are queued in IndexedDB and **synced later** (Background Sync where supported, otherwise on the next app launch). |

**Offline solo play:**
- **The pack:** when online, the app downloads an **offline pack** of **12 levels per difficulty**, each with its solution. It's stored in IndexedDB (via `idb-keyval`) and topped up after levels are played.
- **Size:** about 1–2KB per level, so about 50KB in total.
- **Playing offline:** solo play works fully, including hints, because the solution is in the pack. Results are queued, and the levels are marked as seen when the app syncs.
- **Races need a connection.** The Challenge buttons are disabled while offline, with a note: "you're offline — races need a connection".

**Update flow:**
- The new service worker installs in the background, **without `skipWaiting` by default**.
- The app then shows a small bottom toast: *"a new version of tincan is ready · [refresh]"*. Tapping refresh sends `SKIP_WAITING`, and the app reloads on `controllerchange`.
- **During a match,** the toast waits until the match ends, so a reload never interrupts a race.
- **Breaking changes:** a version check on `/api/time` (`minClientVersion`) can force the update toast.

**Install prompts:**
- **Android and desktop Chrome:** capture `beforeinstallprompt` (`preventDefault`, keep the event). Then show our own gentle install card:
  - on the Home tab, **after** the first finished game or after pairing, never on first load;
  - *"keep tincan on your home screen — it opens like an app"* [Install] [later];
  - [Install] calls `prompt()`;
  - "later" hides it for 14 days;
  - `appinstalled` is recorded.
- **iOS Safari** has no install prompt API. When the app detects iOS Safari and isn't installed (`navigator.standalone !== true` and not `display-mode: standalone`), it shows the same card, opening an **"Add to Home Screen" guide sheet**:
  1. tap the Share icon (⬆︎, shown in the sheet);
  2. choose "Add to Home Screen";
  3. tap Add.

  The sheet has a small animated arrow pointing toward the share icon's position (bottom bar on iPhone, top bar on iPad). It also notes that installing is needed for notifications (if push is on).
- **In-app browsers** (Instagram, WhatsApp): show "open in Safari/Chrome to install".
- **Once installed:** the app checks `display-mode: standalone` to hide the install card, and links open inside the app.

**Optional: web push for invites and challenges** (§16).
- **When it would fire:**
  - "Arya wants a race 💌";
  - "Arya joined tincan";
  - (optional) "your round is waiting".
- **How it would be built:**
  - VAPID keys, with the private key **server-only**;
  - a `push_subscriptions(user_id, endpoint, p256dh, auth, ua, created_at)` table;
  - `POST /api/push/subscribe`;
  - sending from a route handler with the `web-push` package when an invite is created, if the partner isn't currently online;
  - the service worker's `push` and `notificationclick` handlers open the match lobby.
- **iOS:** push works **only on iOS 16.4+ and only when the app is installed** to the Home Screen. Permission must be requested **from a tap** (our "turn on race alerts" toggle), never automatically.
- **Respectful by design:** at most 1 push per invite, quiet hours honoured (from the partner's timezone, 23:00–08:00 by default), and it's easy to turn off.

---

## 9. Database schema (Supabase Postgres, `supabase/migrations/*.sql`)

```sql
create extension if not exists citext;

-- ── Players ──────────────────────────────────────────────
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username citext unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 30),
  emoji text not null default '🌙', accent text not null default 'rose',
  timezone text not null default 'UTC',
  last_seen_at timestamptz not null default now(), created_at timestamptz not null default now()
);  -- created by trigger on auth.users when raw_app_meta_data.role is null (not for admins)

create table partnerships (
  id uuid primary key default gen_random_uuid(),
  status text not null check (status in ('pending','active','ended')),
  invite_code text unique, code_expires_at timestamptz,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(), paired_at timestamptz, ended_at timestamptz
);
create table partnership_members (
  partnership_id uuid references partnerships(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  is_current boolean not null default true,
  primary key (partnership_id, user_id)
);
create unique index one_current_partnership on partnership_members(user_id) where is_current;

-- ── Levels ───────────────────────────────────────────────
create table levels (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,                      -- "M7-0042"
  size smallint not null check (size in (6,7)),
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  puzzle jsonb not null,                          -- {checkpoints, walls}
  solution smallint[] not null,
  canonical_hash text unique not null,
  metrics jsonb not null,                         -- logic_ratio, guesses, turns, counts
  status text not null default 'active' check (status in ('active','retired')),
  source text not null check (source in ('llm','llm_repaired','engine')),
  provider text, model text, prompt_version text, gen_mode text,
  attempts smallint, total_tokens integer, repairs jsonb not null default '[]',
  job_run_id uuid, play_count integer not null default 0,
  created_at timestamptz not null default now(), retired_at timestamptz
);
create index levels_pick on levels(size, difficulty, status, created_at desc);

create table level_plays (
  user_id uuid references profiles(id) on delete cascade,
  level_id uuid references levels(id) on delete cascade,
  context text not null check (context in ('solo','match')),
  played_at timestamptz not null default now(),
  primary key (user_id, level_id)
);

-- ── Matches ──────────────────────────────────────────────
create table matches (
  id uuid primary key default gen_random_uuid(),
  partnership_id uuid not null references partnerships(id),
  game_key text not null default 'path',
  created_by uuid not null references profiles(id),
  opponent_id uuid not null references profiles(id),
  status text not null check (status in ('invited','lobby','active','completed','declined','expired','cancelled','abandoned')),
  grid_size smallint not null check (grid_size in (6,7)),
  difficulty text not null check (difficulty in ('easy','medium','hard','mix')),
  total_rounds smallint not null check (total_rounds between 2 and 99),
  current_round smallint not null default 0,
  ready uuid[] not null default '{}',
  score_creator integer not null default 0, score_opponent integer not null default 0,
  winner_id uuid references profiles(id),
  invite_expires_at timestamptz not null default now() + interval '15 minutes',
  created_at timestamptz not null default now(), started_at timestamptz, ended_at timestamptz
);
create unique index one_live_match on matches(partnership_id) where status in ('invited','lobby','active');

create table match_rounds (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches(id) on delete cascade,
  round_number smallint not null,
  level_id uuid not null references levels(id) on delete restrict,   -- never delete referenced levels
  difficulty text not null,                                          -- resolved (mix → concrete)
  starts_at timestamptz not null, deadline_at timestamptz not null,
  first_finished_at timestamptz,
  status text not null check (status in ('scheduled','live','resolved')),
  winner_id uuid references profiles(id), resolved_at timestamptz,
  unique (match_id, round_number)
);
create table round_results (
  round_id uuid references match_rounds(id) on delete cascade,
  user_id uuid references profiles(id),
  status text not null check (status in ('solving','finished','gave_up','timeout')),
  finished_at timestamptz, time_ms integer, raw_time_ms integer,
  backtracks integer not null default 0, hints_used smallint not null default 0,
  score integer not null default 0,
  primary key (round_id, user_id)
);
create table solo_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  level_id uuid references levels(id) on delete set null,
  time_ms integer not null, backtracks integer not null, hints_used smallint not null,
  created_at timestamptz not null default now()
);

-- ── Generation & scheduling ──────────────────────────────
create table scheduler_config (                  -- singleton (id = 1)
  id smallint primary key default 1 check (id = 1),
  frozen boolean not null default false,          -- "pause all": no generation, no retention
  generation_enabled boolean not null default true,
  retention_enabled boolean not null default false,
  gen_mode text not null default 'guided' check (gen_mode in ('guided','freeform','mixed')),
  provider_order text[] not null default '{groq,nim}',
  max_attempts_groq smallint not null default 3, max_attempts_nim smallint not null default 2,
  engine_fallback_enabled boolean not null default false,
  min_seconds_between_calls integer not null default 75,
  groq_daily_token_budget integer not null default 200000, budget_stop_ratio numeric not null default 0.85,
  reasoning_effort text not null default 'medium',
  lock_until timestamptz, updated_at timestamptz not null default now(), updated_by uuid
);
create table generation_slots (
  id uuid primary key default gen_random_uuid(),
  local_time time not null, timezone text not null default 'UTC',
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  size smallint not null check (size in (6,7)),
  count smallint not null default 1 check (count between 1 and 20),
  enabled boolean not null default true
);
create table job_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('scheduled','manual','seed')),
  slot_id uuid references generation_slots(id) on delete set null,
  run_date date,                                  -- for scheduled idempotency
  size smallint not null, difficulty text not null,
  requested integer not null, produced integer not null default 0,
  status text not null check (status in ('pending','running','succeeded','partial','failed','cancelled')),
  attempts integer not null default 0, tokens integer not null default 0,
  last_error text, requested_by uuid,
  created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz,
  unique (slot_id, run_date)
);
create table generation_attempts (
  id bigint generated always as identity primary key,
  job_run_id uuid not null references job_runs(id) on delete cascade,
  attempt_no smallint not null, provider text not null, model text not null,
  prompt_version text not null, gen_mode text not null,
  prompt_tokens integer, completion_tokens integer, reasoning_tokens integer, latency_ms integer,
  outcome text not null, error_detail text, raw_response text,   -- truncated, purged after 30d
  level_id uuid references levels(id) on delete set null,
  created_at timestamptz not null default now()
);
create table llm_provider_state (
  provider text primary key,                      -- 'groq' | 'nim'
  day date not null default current_date,
  requests_today integer not null default 0, tokens_today integer not null default 0,
  cooldown_until timestamptz, consecutive_errors smallint not null default 0
);
create table retention_policy (                  -- singleton
  id smallint primary key default 1 check (id = 1),
  mode text not null default 'none' check (mode in ('none','keep_newest_n','retire_older_than_days')),
  keep_n_per_bucket integer not null default 200, max_age_days integer not null default 90,
  action text not null default 'retire' check (action in ('retire','delete')),
  purge_retired_after_days integer, last_run_at timestamptz
);
create table admin_audit_log (
  id bigint generated always as identity primary key,
  admin_id uuid not null, action text not null, details jsonb,
  created_at timestamptz not null default now()
);
```

**Helper functions:** `is_admin()`, `my_partnership_id()` and `my_partner_id()`, all `security definer` and `stable`.

**Who can read and write what** (row-level security is on for every table):

| Table | Players | Admin |
|---|---|---|
| profiles | read self and partner; update own fields | read |
| partnerships, members | read own (current and past) | read |
| matches, match_rounds, round_results | read if a member of the match | read |
| solo_runs, level_plays | read and insert own | read |
| **levels** | **no direct access**; served by route handlers | read and update |
| scheduler_config, generation_slots, retention_policy | none | read and update |
| job_runs, generation_attempts, llm_provider_state, admin_audit_log | none | read |

All writes except updating your own profile go through **route handlers or Server Actions** using the service key, or `security definer` database functions.

**Database functions:**
- partner invites: `create_partner_invite`, `accept_partner_invite`, `unpair`;
- matches: `create_match`, `respond_match`, `set_ready`;
- rounds: `pick_level`, `start_round`, `record_finish`, `record_give_up`, `resolve_round`;
- scheduler: `try_scheduler_lock`, `release_scheduler_lock`, `bump_provider_usage`;
- utilities: `server_time`, `username_available`.

**View:** `v_match_summary` powers history and analytics.

---

## 10. Scoring

**Each round:**
- the fastest finisher scores **1000**;
- a slower finisher scores `round(1000 × fastest_time / their_time)`;
- giving up or timing out scores **0**;
- if both give up or time out, it's 0–0 and nobody wins the round;
- an exact tie gives both players 1000;
- hint penalties are already included in the times;
- optional, off by default: **+50 for a flawless solve** (no backtracks).

**The match:**
- the higher total score wins;
- if tied: more rounds won;
- if still tied: lower total time across rounds both players finished;
- if still tied: a tie, shown as *"perfectly matched."*
- All N rounds are played, and "best of N" is just a label (§16).

---

## 11. API surface (route handlers; Node runtime; zod; `getClaims()` auth)

| Method & path | Purpose |
|---|---|
| `POST /api/auth/signup` · `/login` · `/logout` | Player login and sign-up |
| `POST /api/admin/login` | Admin login: checks the role and refuses non-admin accounts |
| `GET /api/time` | Server clock |
| `POST /api/partner/invite` · `/accept` · `/unpair` | Partnering |
| `POST /api/matches` · `/[id]/respond` · `/cancel` · `/ready` | Lobby. Once both are ready, `pick_level` and `start_round` run. |
| `GET /api/matches/[id]` | A snapshot of the match's current state |
| `GET /api/rounds/[id]/puzzle` | The puzzle without its solution, released at `starts_at − 300ms` |
| `POST /api/rounds/[id]/finish` · `/give-up` · `/hint` | Actions during a round |
| `GET /api/solo/level?size&d` | The next unseen level, **with** its solution, for solo play only |
| `POST /api/solo/runs` | Save a solo result |
| `POST /api/internal/scheduler/tick` | Vercel Schedules target. Needs `CRON_SECRET`. `maxDuration = 300`. |
| Admin Server Actions (`src/app/admin/**/actions.ts`) | Generate now, retire, delete, restore, pause or resume, edit slots, config and retention, retry a job |

---

## 12. Folder structure

```
zip_mp/
├─ PLAN.md
├─ proxy.ts                         # session refresh; player + admin route guards
├─ vercel.json                      # schedules: level ticker → /api/internal/scheduler/tick
├─ scripts/  seed-levels.ts  create-admin.ts
├─ public/ icons/{192,512,maskable-512}.png icons/mono.svg  splash/*.png (generated)  offline.html
├─ supabase/ config.toml  migrations/0001_init.sql 0002_levels.sql 0003_scheduler.sql …  seed.sql
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx globals.css            # fonts, tokens, MotionConfig/LazyMotion, SerwistProvider
│  │  ├─ manifest.ts  sw.ts  icon.svg  apple-icon.png  offline/page.tsx
│  │  ├─ (shell)/ BottomTabBar  AppBar  Sheet  InstallCard  IosInstallSheet  UpdateToast  LaunchAnimation
│  │  ├─ page.tsx  (auth)/login  (auth)/signup  join/[code]
│  │  ├─ (app)/layout.tsx                   # player auth, PresenceProvider, InviteToaster
│  │  ├─ (app)/onboarding  (app)/home  (app)/history  (app)/history/[matchId]  (app)/settings
│  │  ├─ games/path/page.tsx  games/path/solo/page.tsx
│  │  ├─ (app)/games/path/new  (app)/games/path/match/[id]
│  │  ├─ admin/login/page.tsx
│  │  ├─ admin/(dash)/layout.tsx            # requireAdmin()
│  │  ├─ admin/(dash)/page.tsx levels/ generate/ jobs/ scheduler/ retention/  (+ actions.ts)
│  │  └─ api/ auth/ admin/ time/ partner/ matches/ rounds/ solo/ internal/scheduler/tick/
│  ├─ config/brand.ts
│  ├─ games/
│  │  ├─ registry.ts
│  │  └─ path/
│  │     ├─ engine/ types grid validate solver rater repair canonical hint  algo/{rng,backbite,generate}
│  │     ├─ components/ Board PathLayer Walls Checkpoint Controls Timer Countdown OpponentBar
│  │     │              RoundResult FinalSummary MatchSetupForm LevelPreview(admin)
│  │     ├─ hooks/ usePathInput useBoardState useSoloGame
│  │     └─ match/ matchStore matchMachine useMatchChannel
│  ├─ server/                               # import 'server-only'
│  │  ├─ llm/ provider.ts groq.ts nim.ts prompts/v1.ts schema.ts
│  │  ├─ levels/ pipeline.ts gate.ts pick.ts retention.ts
│  │  ├─ scheduler/ tick.ts slots.ts lock.ts backoff.ts housekeeping.ts
│  │  ├─ match/ rounds.ts scoring.ts
│  │  └─ auth/ requireUser.ts requireAdmin.ts
│  ├─ components/ui/ Button Card Sheet Toast Segmented PresenceDot Avatar EmojiPicker
│  ├─ lib/ supabase/{client,server,admin,types}.ts  auth/username.ts  clock.ts  storage.ts  presence.tsx
│  └─ styles/ tokens.css motion.ts
└─ tests/ unit/ integration/ e2e/
```

---

## 13. Testing

- **Engine unit tests (Vitest):**
  - **validator:** rejects diagonal moves, crossing walls, revisiting cells, checkpoints out of order, and short paths;
  - **solver:** gives correct solution counts, including a brute-force check on 4×4 and 5×5 that pruning never removes a valid solution;
  - **repair:** always ends with exactly one solution, within its step limits;
  - **canonical hash:** gives the same value for all 8 rotations and reflections;
  - **algorithmic generator:** 500 out of 500 levels have exactly one solution.
- **Gate tests (unit):** a library of **recorded and hand-made model outputs**:
  - valid;
  - broken JSON;
  - bad path, but a unique puzzle (should be accepted with our solution);
  - more than one solution (should be repaired);
  - out of band (should be re-labelled or rejected);
  - duplicate.

  Each must produce the right outcome and the right feedback text.
- **Provider tests:** use mock HTTP servers (msw) to check:
  - 429 with `retry-after` triggers a cooldown;
  - 5xx triggers the fallback;
  - when strict JSON is ignored, zod still catches bad output;
  - token counting is right.
- **Scheduler tests:** run against a local Supabase:
  - two ticks at once, so only one gets the lock;
  - running the same slot twice in a day doesn't create a second job;
  - frozen means nothing runs;
  - over budget means it switches to NIM;
  - a manual job jumps the queue;
  - retention never deletes a level used in a match.
- **Database security and function tests:**
  - an outsider can't read a couple's match;
  - players can't select from `levels`;
  - only admins can read `scheduler_config`;
  - `resolve_round` is safe to run twice;
  - give-up is rejected too early.
- **End-to-end tests (Playwright):**
  - two browser windows as two partners: pair them, race a best-of-2, and check the result and history;
  - the Give up button only appears after the other player finishes;
  - admin: log in, generate one level (mocked provider), see it under Levels, retire it, pause all;
  - a player account is turned away from `/admin`.
- **Live check (manual, run by hand):** `pnpm llm:probe --n 10` calls the real Groq and NIM and reports the acceptance rate, attempts and tokens per accepted level. It's used for the M3 go/no-go.
- **PWA and mobile checks:**
  - Playwright on mobile device profiles (iPhone 14 and Pixel 7) tests the tab bar, sheets, safe areas and that the board doesn't scroll while drawing;
  - service worker tests for offline solo play, `/api/*` and auth never being cached, and the update toast;
  - a Lighthouse installability audit;
  - manual install on a real iPhone (iOS 17+) and an Android phone.
- **Motion checks:**
  - reduced-motion snapshot tests;
  - a performance trace of dragging on a mid-range Android phone (60 fps target).

---

## 14. Environment & deployment

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=            # server only
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_VAPID_PUBLIC_KEY=         # only if web push is enabled
VAPID_PRIVATE_KEY=                    # server only, only if web push is enabled
AUTH_EMAIL_DOMAIN=users.tincan.invalid
GROQ_API_KEY=                         # server only (you provide)
GROQ_MODEL=openai/gpt-oss-120b
NVIDIA_API_KEY=                       # server only (you provide)
NVIDIA_MODEL=nvidia/nemotron-3-super-120b-a12b
CRON_SECRET=                          # verified by the ticker route
ROUND_TIME_CAP_SECONDS=600
HINT_PENALTY_SECONDS=15
```

- **Vercel:**
  - set the env vars;
  - add the `schedules` entry to `vercel.json`;
  - check the frequency limits for your plan;
  - test with the dashboard's **Run Schedule** button.
- **Supabase:**
  - turn email confirmation off;
  - enable Realtime for `matches`, `match_rounds` and `round_results`;
  - set Realtime Authorization rules for the private broadcast channel.
- **Local development:**
  - `supabase start` and `pnpm dev`;
  - `pnpm db:types` to generate TypeScript types;
  - `pnpm admin:create`;
  - `pnpm levels:seed` (or `--provider engine` to work offline).
  - `seed.sql` creates two players who are already paired.

---

## 15. Milestones

| # | Milestone | Key tasks | Done when |
|---|---|---|---|
| **M0** | Scaffold | Next app, Tailwind tokens, fonts, Motion setup, lint, Vitest and Playwright, Supabase CLI, env example | `pnpm dev` shows the styled landing page; CI runs lint, typecheck and tests |
| **M1** | Engine core | validate, solver, rater, repair, canonical hash, hint, algorithmic generator | Engine tests pass; uniqueness checked in under 5ms; 500/500 levels from the algorithmic generator have one solution |
| **M2** | Solo board + motion system | Board SVG, `usePathInput`, timer, hint, motion tokens, interactions #1–8 and #16–18, reduced motion | Feels smooth at 60 fps on a phone; every input rule works; reduced-motion version checked; uses engine test levels |
| **M2b** | Mobile shell, PWA & startup animation | Bottom tab bar, app bars, bottom-sheet component, safe areas, `dvh`, `touch-action` and overscroll rules, vibration helper. `manifest.ts`, icons (maskable and Apple), iOS splash generator script, Serwist (`@serwist/turbopack`) with the caching rules, offline page, offline level pack in IndexedDB, update toast, Android install card, iOS "Add to Home Screen" sheet. Startup animation, full and short versions, skippable, with reduced-motion variant. | Installs on Android Chrome and iOS Safari. Opens standalone with **no white flash or double splash**. Solo play works in airplane mode. Auth and API responses are never in the cache (checked in DevTools). Drawing on the board never scrolls or refreshes the page. Lighthouse installability checks pass. The animation stays under 8KB and plays at 60 fps. |
| **M3** | AI pipeline spike | Groq and NIM clients, JSON schema, prompts v1 (guided and freeform), gate, feedback retries, provenance, probe script | **Go/no-go:** in guided mode, **≥ 60% of requested levels are accepted within 3 Groq tries**, and the average is **≤ 15K tokens per accepted level**. If not, tune the prompt or mode, or enable the engine fallback (§16). |
| **M4** | Accounts, admin role, levels DB, seeding | Player login and sign-up, `proxy.ts`, admin create script and login, `requireAdmin`, `levels` and generation tables plus access rules, seed script | 20 levels per difficulty (and size, §16) are active; a player is turned away from `/admin` |
| **M5** | Scheduler and admin dashboard | `vercel.json` schedule, tick route (lock, slots, budget, backoff, housekeeping), the admin pages (Overview, Levels, Generate, Jobs, Scheduler, Retention), audit log | 15 levels arrive per day, spread out; Pause all freezes the level count; a manual generate works; retention dry-run matches the real run |
| **M6** | Partner and portal | Partnering, onboarding invite, `/join`, portal home with the registry and Coming soon card, online status, "strings connected" moment | Two accounts pair; a third can't join; online status updates within about 5s |
| **M7** | Match setup and invites | Setup form (presets plus custom 3–99, Mix), invite toast and link, unseen-pool warning | Validation works; invites arrive in real time |
| **M8** | Real-time race | Clock sync, `pick_level` (unseen by either partner), puzzle released at start time, finish check, Give up, safe round resolution, round result, countdown, final summary, interactions #9–15, refresh recovery | The two-browser test passes; both players get the same `level_id`; a tampered path is rejected |
| **M9** | History and analytics | Summary view, history pages, charts | Numbers match the database |
| **M10** | Polish and launch | Accessibility, empty and error states, rate limits, sound and vibration, deploy to Vercel and production Supabase | Works end to end on two real devices; Lighthouse accessibility score ≥ 95 |

---

## 16. Open questions

1. **Names.** (a) Portal brand: go with **tincan**, or another from §1.1? (b) Game #1's display name: keep **"Zip"**, or switch to an original name to avoid confusion with LinkedIn (**Knot**, **Stitch**, **Lifeline**)?
2. **Seed and daily counts by grid size.** Should "20 per difficulty" and "5 per difficulty per day" apply **to each grid size** (120 seed levels and 30 per day)? Or to all sizes together (60 seed levels and 15 per day, alternating 6×6 and 7×7; that's the default)?
3. **Token budget.** Groq's free tier (about 200K tokens per day) covers about 15 levels a day, but **not** the launch seed in one day. Is it OK to spread the seed over a few days and use NIM for most of it? Or would you upgrade Groq to a paid plan?
4. **Algorithmic fallback.** When both AI providers fail, should the engine generate the level (marked `source='engine'`), or should the slot just be skipped? The default is **off for daily slots** and allowed for seeding and for an empty pool.
5. **Generation mode.** Should the default be **guided** (our skeleton path, with the AI designing checkpoints and walls; much more reliable) or **freeform** (the AI invents everything)? Or mixed, for example 80/20?
6. **Running out of unseen levels.** In long matches, is reusing the least recently played levels OK once both partners have seen everything in that size and difficulty?
7. **Admin.** One admin account, or several? Should the owner also be able to play as a normal player, using a separate player account (recommended)?
8. **Retention defaults.** Start with `none`, then later "retire after 90 days" or "keep newest 200 per bucket"? Should retired, never-played levels ever be permanently deleted?
9. **Vercel plan.** Hobby or Pro? This affects how often the ticker can run. The fallback is Supabase `pg_cron`.
10. **Best of N.** Always play all N rounds and add up points (default), or stop early once one player can't be caught?
11. **Scoring.** Is `1000 × fastest ÷ yours` OK, with give-up = 0? Add the **+50 flawless bonus**?
12. **Hints in races.** Use a **+15s penalty** (default), allow them freely, or turn them off?
13. **Round time limit.** Is 10 minutes OK?
14. **Between rounds.** Both tap Ready, or start automatically after about 8s, whichever comes first (default)?
15. **Opponent progress bar** during a race: show it or hide it?
16. **Disconnects mid-round.** Keep the clock running (default), or pause?
17. **Password recovery.** Is no recovery OK, or should we add a recovery code shown at sign-up, or an optional email?
18. **Solo play while logged out.** Keep it (default)?
19. **Couple touches.** Show the partner's local time (default yes)? Distance apart? Emoji pokes during a match? Sound on by default?
20. **5×5 warm-up size** for solo?
21. **Shareable result card,** or keep everything private?
22. **Setup.** Is pnpm OK? Do you have Supabase and Vercel projects yet, or should we start with local development?
23. **Web push.** Should we add push notifications for race invites and "your person joined" (iOS 16.4+, installed app only)? Or stick with in-app toasts for v1 (default)? If yes, are quiet hours of 23:00–08:00 OK?
24. **Offline pack size.** Is 12 levels per difficulty OK for offline solo? Should offline solo results count toward personal bests?
25. **Startup animation.** Is the "two cans, one string, knot into the logo" concept OK? Should the full version play only on the first launch (default), or on every cold start?
26. **Install prompt timing.** Show the install card after the first finished game or after pairing (default), or right after onboarding?
27. **Orientation.** Lock to portrait in the installed app (default), or allow landscape?

---

*Research sources used for provider and scheduler facts:*
- [Groq rate limits](https://console.groq.com/docs/rate-limits)
- [Groq gpt-oss-120b model page](https://console.groq.com/docs/model/openai/gpt-oss-120b)
- [Groq structured outputs](https://console.groq.com/docs/structured-outputs)
- [Groq community: strict mode ignored](https://community.groq.com/t/structured-outputs-ignored-by-openai-gpt-oss-120b/687)
- [NVIDIA forum: NIM 40 RPM reports](https://forums.developer.nvidia.com/t/request-to-increase-nvidia-nim-api-rate-limit-from-40-rpm-to-200rpm/379705)
- [NVIDIA forum: Nemotron 3 Super endpoint](https://forums.developer.nvidia.com/t/missing-public-api-endpoints-permission-in-personal-organization-403-forbidden-on-integrate-api-nvidia-com-for-nemotron-3-super/364127)
- [Vercel Schedules docs](https://vercel.com/docs/schedules)
- [Vercel Schedules: handle runs](https://vercel.com/docs/schedules/handle-runs)
- [Vercel Schedules: configuration](https://vercel.com/docs/schedules/configuration)
- [Vercel: migrate from Cron Jobs](https://vercel.com/docs/schedules/migrate-from-cron-jobs)
- [Serwist Turbopack docs](https://serwist.pages.dev/docs/next/turbo)
- [Next.js 16 (Turbopack default)](https://nextjs.org/blog/next-16)
