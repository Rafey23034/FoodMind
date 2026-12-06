import { createSimulationSource, SIMULATION_LABEL } from '@foodmind/ui/src/services/location/simulationSource';

const PICKUP = { lat: 31.5, lng: 74.3 };
const DROPOFF = { lat: 31.509, lng: 74.3 };

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function run(options = {}) {
  const positions = [];
  const onComplete = jest.fn();
  const source = createSimulationSource({ path: [PICKUP, DROPOFF], speedMps: 100, tickMs: 1000, ...options });
  return { source, positions, onComplete, start: () => source.start({ onPosition: p => positions.push(p), onComplete }) };
}

test('is labelled and flagged as a simulation', () => {
  const { source } = run();
  expect(source.simulated).toBe(true);
  expect(source.kind).toBe('simulation');
  expect(SIMULATION_LABEL).toMatch(/simulated/i);
});

test('emits the pickup at once, then walks toward the drop-off every tick', async () => {
  const sim = run();
  expect(await sim.start()).toEqual({ ok: true });
  expect(sim.positions).toHaveLength(1);
  expect(sim.positions[0]).toMatchObject({ lat: PICKUP.lat, lng: PICKUP.lng, simulated: true, accuracyM: null });

  jest.advanceTimersByTime(3000);
  expect(sim.positions).toHaveLength(4);
  const lats = sim.positions.map(p => p.lat);
  expect(lats).toEqual([...lats].sort((a, b) => a - b));
  expect(lats[3]).toBeGreaterThan(lats[1]);
  expect(sim.positions.every(p => p.simulated === true)).toBe(true);
  expect(sim.onComplete).not.toHaveBeenCalled();
  sim.source.stop();
});

test('stops itself at the drop-off, reports completion once and leaves no timer behind', async () => {
  const sim = run();
  await sim.start();
  jest.advanceTimersByTime(30000);
  const last = sim.positions[sim.positions.length - 1];
  expect(last).toMatchObject({ lat: DROPOFF.lat, lng: DROPOFF.lng });
  expect(sim.onComplete).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
  const count = sim.positions.length;
  jest.advanceTimersByTime(10000);
  expect(sim.positions).toHaveLength(count);
});

test('speed is configurable', async () => {
  const slow = run({ speedMps: 5 });
  const fast = run({ speedMps: 200 });
  await slow.start();
  await fast.start();
  jest.advanceTimersByTime(4000);
  const travelled = sim => sim.positions[sim.positions.length - 1].lat - PICKUP.lat;
  expect(travelled(fast)).toBeGreaterThan(travelled(slow) * 10);
  slow.source.stop();
  fast.source.stop();
});

test('stop() halts movement and clears the timer', async () => {
  const sim = run();
  await sim.start();
  jest.advanceTimersByTime(2000);
  sim.source.stop();
  const count = sim.positions.length;
  expect(jest.getTimerCount()).toBe(0);
  jest.advanceTimersByTime(10000);
  expect(sim.positions).toHaveLength(count);
  sim.source.stop();
});

test('starting twice never runs two walkers', async () => {
  const sim = run();
  await sim.start();
  await sim.start();
  expect(jest.getTimerCount()).toBe(1);
  sim.source.stop();
});

test('follows a route polyline rather than a straight line', async () => {
  const route = [PICKUP, { lat: 31.5, lng: 74.31 }, DROPOFF];
  const positions = [];
  const source = createSimulationSource({ path: route, speedMps: 200, tickMs: 1000 });
  await source.start({ onPosition: p => positions.push(p) });
  jest.advanceTimersByTime(3000);
  expect(positions[positions.length - 1].lng).toBeGreaterThan(74.3);
  source.stop();
});

test('refuses a path that is too short or outside the delivery area', async () => {
  const onPosition = jest.fn();
  for (const path of [[PICKUP], null, [PICKUP, { lat: 37.77, lng: -122.42 }]]) {
    const source = createSimulationSource({ path });
    expect(await source.start({ onPosition })).toEqual({ ok: false, reason: 'invalid-path' });
  }
  expect(onPosition).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
});
