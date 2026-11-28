/**
 * Launch-animation contract (DESIGN.md §5). Owned by the brand-motion sprint.
 *
 * The overlay (`<LaunchAnimation/>`, mounted once in AppProviders) plays:
 *  - on every cold start of the app/PWA: the pre-paint script in the root layout sets
 *    `<html data-launch>` and a sessionStorage marker (`LAUNCH_SESSION_KEY`), so it plays once per
 *    app launch (a new tab / PWA window has empty sessionStorage) and not on in-app reloads, and
 *  - whenever `playLaunch()` is called (login, signup → 'hello'; logout → 'goodbye').
 *
 * `playLaunch` resolves when the overlay is fully covering the screen, so callers can
 * navigate underneath it (`await playLaunch('goodbye'); router.replace('/')`).
 */
export type LaunchVariant = 'hello' | 'goodbye';

export const LAUNCH_EVENT = 'tincan:launch';

/** sessionStorage key marking "the launch already played in this app session". */
export const LAUNCH_SESSION_KEY = 'tincan:launch:session';

export interface LaunchRequest {
  variant: LaunchVariant;
  /** Called once the overlay is opaque. */
  covered: () => void;
}

export function playLaunch(variant: LaunchVariant = 'hello'): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  return new Promise<void>((resolve) => {
    let done = false;
    const covered = () => {
      if (done) return;
      done = true;
      resolve();
    };
    window.dispatchEvent(new CustomEvent<LaunchRequest>(LAUNCH_EVENT, { detail: { variant, covered } }));
    // Never block navigation if the overlay isn't mounted (it covers in ~280ms).
    setTimeout(covered, 900);
  });
}
