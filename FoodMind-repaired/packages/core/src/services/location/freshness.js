// How old a rider position is. Anything older than a minute (or without a timestamp) is shown as stale.
const STALE_AFTER_MS = 60 * 1000;

// ISO string, epoch ms, Date, or a Firestore Timestamp (seconds / _seconds / toMillis) -> epoch ms or null.
function toMillis(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value.toMillis === 'function') return toMillis(value.toMillis());
  const seconds = value.seconds ?? value._seconds;
  if (typeof seconds === 'number') return seconds * 1000 + Math.floor((value.nanoseconds ?? value._nanoseconds ?? 0) / 1e6);
  return null;
}

function describeAge(ageMs) {
  const seconds = Math.max(0, Math.round(ageMs / 1000));
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ago`;
}

/**
 * { stale, ageMs, label }. A missing or unreadable timestamp cannot be shown as fresh, so it counts as stale
 * (ageMs null). A timestamp slightly in the future (clock skew) is treated as just now.
 */
function locationFreshness(updatedAt, now = Date.now(), staleAfterMs = STALE_AFTER_MS) {
  const at = toMillis(updatedAt);
  if (at == null) return { stale: true, ageMs: null, label: 'Update time unknown' };
  const ageMs = Math.max(0, now - at);
  return { stale: ageMs > staleAfterMs, ageMs, label: `Updated ${describeAge(ageMs)}` };
}

const isStale = (updatedAt, now = Date.now(), staleAfterMs = STALE_AFTER_MS) => locationFreshness(updatedAt, now, staleAfterMs).stale;

module.exports = { STALE_AFTER_MS, toMillis, locationFreshness, isStale };
