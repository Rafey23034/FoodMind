import { createLocationThrottle, isInServiceArea } from '@foodmind/core/src/services/location/index.js';

const FATAL_STATUSES = [401, 403];

/**
 * Connects a position source (GPS or simulation) to the API: validates the service area, throttles, sends one
 * request at a time and cleans up on stop(). Call stop() when the delivery ends or the user logs out.
 *
 *   send({ lat, lng, accuracyM, simulated })  -> Promise  (POST /rider/location; { throttled } replies are fine)
 *   onPosition(position)                      every raw position, for the rider's own marker
 *   onStatus(status)  'idle' | 'starting' | 'tracking' | 'denied' | 'blocked' | 'unavailable' | 'completed' | 'stopped' | 'error'
 *   onError(error)    { code, message, status? }; a 401/403 from send stops tracking (not the active rider any more)
 *
 * The simulated flag always comes from the source, never from the position, so GPS can't be sent as simulated or back.
 */
export function createLocationTracker({ source, send, throttle = createLocationThrottle(), onPosition, onStatus, onError } = {}) {
  let status = 'idle';
  let active = false;
  let sending = false;

  const setStatus = next => {
    if (status === next) return;
    status = next;
    if (onStatus) onStatus(next);
  };
  const fail = error => { if (onError) onError(error); };

  async function forward(position) {
    sending = true;
    try {
      await send({ lat: position.lat, lng: position.lng, accuracyM: position.accuracyM ?? undefined, simulated: source.simulated });
    } catch (error) {
      throttle.reset();
      if (!active) return;
      fail({ code: error?.code || 'SEND_FAILED', message: error?.message || 'Could not send the location.', status: error?.status });
      if (FATAL_STATUSES.includes(error?.status)) tracker.stop();
    } finally {
      sending = false;
    }
  }

  function handlePosition(position) {
    if (!active) return;
    if (!isInServiceArea(position)) {
      fail({ code: 'OUT_OF_SERVICE_AREA', message: 'This location is outside the FoodMind delivery area.' });
      return;
    }
    if (onPosition) onPosition({ ...position, simulated: source.simulated });
    if (sending || !throttle.accept(position)) return;
    forward(position);
  }

  const tracker = {
    get status() { return status; },
    get simulated() { return source.simulated; },
    async start() {
      if (active) return { ok: true, status };
      active = true;
      throttle.reset();
      setStatus('starting');
      const result = await source.start({
        onPosition: handlePosition,
        onError: error => { if (active) { fail(error); if (error?.code === 'PERMISSION_DENIED') { tracker.stop(); setStatus('denied'); } } },
        onComplete: () => { if (active) { active = false; setStatus('completed'); } },
      });
      if (!active) return { ok: false, status };
      if (!result.ok) {
        active = false;
        const known = ['denied', 'blocked', 'unavailable'].includes(result.reason);
        setStatus(known ? result.reason : 'error');
        if (!known) fail({ code: 'START_FAILED', message: result.error?.message || 'Location tracking could not start.', reason: result.reason });
        return { ok: false, status };
      }
      setStatus('tracking');
      return { ok: true, status };
    },
    stop() {
      if (!active && status !== 'starting') return;
      active = false;
      source.stop();
      setStatus('stopped');
    },
  };
  return tracker;
}
