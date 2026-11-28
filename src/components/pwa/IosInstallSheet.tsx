"use client";

import { m } from "motion/react";
import { CanBuddy } from "@/components/brand/CanBuddy";
import { useCalm } from "@/components/providers/useCalm";
import { Reveal } from "@/components/shell/Reveal";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { isIPad } from "@/lib/pwa";

export interface IosInstallSheetProps {
  open: boolean;
  onClose: () => void;
  /** Mention that installing is needed for notifications. */
  mentionPush?: boolean;
}

/** "Add to Home Screen" guide for iOS Safari (PLAN §8.6). */
export function IosInstallSheet({
  open,
  onClose,
  mentionPush,
}: IosInstallSheetProps) {
  const reduce = useCalm();
  const ipad = typeof navigator !== "undefined" && isIPad();
  const steps = [
    {
      n: 1,
      text: (
        <>
          tap the <b className="font-medium">Share</b> icon{" "}
          <span className="inline-flex translate-y-[3px] text-them-ink">
            <Icon name="share" size={19} />
          </span>{" "}
          {ipad ? "at the top of Safari" : "in the bar at the bottom"}
        </>
      ),
    },
    {
      n: 2,
      text: (
        <>
          scroll a little and choose{" "}
          <b className="font-medium">Add to Home Screen</b>
        </>
      ),
    },
    {
      n: 3,
      text: (
        <>
          tap <b className="font-medium">Add</b>. tincan will open like an app.
        </>
      ),
    },
  ];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="keep tincan on your home screen"
      description="three taps, and your can lives next to your other apps."
    >
      <ol className="relative mt-3 flex flex-col gap-3">
        {/* the string that ties the steps together */}
        <span
          aria-hidden
          className="absolute bottom-6 left-[29px] top-6 w-px bg-[linear-gradient(to_bottom,var(--latte),transparent)] opacity-40"
        />
        {steps.map((s, i) => (
          <Reveal
            as="li"
            key={s.n}
            index={i + 1}
            kind="unfurl"
            className="rounded-2xl"
          >
            <div className="flex items-start gap-3 rounded-2xl bg-surface-2 px-4 py-3">
              <span className="relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-you-soft font-display font-soft text-[15px] text-you-ink ring-1 ring-you/30">
                {s.n}
              </span>
              <span className="text-[15px] leading-relaxed text-ink">
                {s.text}
              </span>
            </div>
          </Reveal>
        ))}
      </ol>
      {mentionPush && (
        <p className="mt-3 text-[13px] text-muted">
          installing is also what lets tincan send you race alerts.
        </p>
      )}
      <div className="mt-5 flex flex-col items-center gap-3">
        <div className="flex items-end gap-3">
          <CanBuddy who="you" size={52} mood="love" label="your can, waiting" />
          <m.div
            aria-hidden
            className="text-you"
            animate={
              reduce
                ? undefined
                : { y: ipad ? [0, -6, 0, -6, 0] : [0, 6, 0, 6, 0] }
            }
            transition={{ duration: 1.6, delay: 0.4, ease: "easeInOut" }}
            style={{ rotate: ipad ? 180 : 0 }}
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 4v15" />
              <path d="m6.5 13.5 5.5 5.5 5.5-5.5" />
            </svg>
          </m.div>
        </div>
        <Button variant="primary" block size="lg" onClick={onClose}>
          got it
        </Button>
      </div>
    </Sheet>
  );
}
