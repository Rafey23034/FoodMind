import { useEffect, useRef, useState } from 'react';

// Re-renders every `intervalMs` so "updated 40 s ago" and the stale badge keep up with the clock. Cleans up on unmount.
export function useNow(intervalMs = 15000, enabled = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, enabled]);
  return now;
}

// Returns `value`, but changes at most once per `intervalMs` (the last value wins). Used so the native static map
// is not re-requested for every rider ping.
export function useThrottledValue(value, intervalMs = 5000) {
  const [throttled, setThrottled] = useState(value);
  const lastChange = useRef(Date.now());
  useEffect(() => {
    if (value === throttled) return undefined;
    const wait = Math.max(0, lastChange.current + intervalMs - Date.now());
    const timer = setTimeout(() => {
      lastChange.current = Date.now();
      setThrottled(value);
    }, wait);
    return () => clearTimeout(timer);
  }, [value, throttled, intervalMs]);
  return throttled;
}
