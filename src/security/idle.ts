// security/idle.ts — "has the customer touched the screen lately?" for the UI.
//
// SessionGuard already sees every touch (its capture-phase responder) for the 5-minute auto-logout; it
// reports them here too, so screens can react to idleness without their own listeners. First use: the
// Home wallet tile shows the balance and masks it after 5 minutes without a touch (Moe, 2026-10-05:
// "show the balance; if the customer doesn't touch the screen for 5 min then mask the amount").

import { useEffect, useState } from 'react';

let lastTouch = Date.now();

/** called by SessionGuard on every touch / keyboard event */
export function touch(): void {
  lastTouch = Date.now();
}

export function idleFor(): number {
  return Date.now() - lastTouch;
}

/** true once nothing has been touched for `ms`; back to false on the next touch (checked every 5 s) */
export function useIdle(ms: number): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setIdle(Date.now() - lastTouch >= ms), 5000);
    return () => clearInterval(t);
  }, [ms]);
  return idle;
}
