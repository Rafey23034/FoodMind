import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Image } from 'react-native';
import RouteMapGeneric from '@foodmind/ui/src/components/map/RouteMap';
import RouteMapNative from '@foodmind/ui/src/components/map/RouteMap.native';
import RouteMapWeb from '@foodmind/ui/src/components/map/RouteMap.web';
import RouteMapFallback from '@foodmind/ui/src/components/map/RouteMapFallback';
import { buildRouteMapModel } from '@foodmind/ui/src/components/map/routeMapModel';
import { fakeDom, fakeMapbox } from './mapFakes';

const pickup = { lat: 31.47, lng: 74.27, label: 'Karahi House', address: 'Gulberg, Lahore' };
const dropoff = { lat: 31.52, lng: 74.35, label: 'Home', address: 'DHA Phase 5, Lahore' };
const route = { coordinates: [[74.27, 31.47], [74.3, 31.5], [74.35, 31.52]], etaMinutes: 14, distanceM: 4200 };
const isoAgo = seconds => new Date(Date.now() - seconds * 1000).toISOString();
const rider = (extra = {}) => ({ lat: 31.49, lng: 74.29, updatedAt: isoAgo(1), simulated: false, ...extra });

const render = async (element, options) => {
  let tree;
  await act(async () => { tree = renderer.create(element, options); });
  return tree;
};
function trackIntervals() {
  const real = { set: global.setInterval, clear: global.clearInterval };
  const created = [];
  const cleared = new Set();
  global.setInterval = (...args) => { const id = real.set(...args); created.push(id); return id; };
  global.clearInterval = id => { cleared.add(id); return real.clear(id); };
  return {
    restore() { global.setInterval = real.set; global.clearInterval = real.clear; },
    expectAllCleared() {
      expect(created.length).toBeGreaterThan(0);
      expect(created.filter(id => !cleared.has(id))).toEqual([]);
    },
  };
}
const text = tree => JSON.stringify(tree.toJSON());
const byTestId = (tree, id) => tree.root.findAll(node => node.props.testID === id && typeof node.type === 'string');

describe('RouteMap without a Mapbox token (generic and native)', () => {
  test.each([['generic', RouteMapGeneric], ['native', RouteMapNative]])('%s: shows a truthful labelled card instead of a map', async (name, RouteMap) => {
    const tree = await render(<RouteMap pickup={pickup} dropoff={dropoff} token={null} route={null}
      routeUnavailable={{ message: 'Mapbox is not configured on the server.' }} />);
    const output = text(tree);
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    expect(output).toContain('no Mapbox token is configured');
    expect(output).toContain('Karahi House');
    expect(output).toContain('DHA Phase 5, Lahore');
    expect(output).toContain('Coordinates 31.4700, 74.2700');
    expect(output).toMatch(/About 9\.\d km apart in a straight line \(not a driving route\)/);
    expect(output).toContain('Route unavailable. Mapbox is not configured on the server.');
    expect(output).not.toMatch(/Estimated arrival|ETA|min by road/);
    await act(async () => tree.unmount());
  });

  test('with a real route the fallback shows the API distance and ETA, not the straight line', async () => {
    const tree = await render(<RouteMapNative pickup={pickup} dropoff={dropoff} route={route} token={null} />);
    const output = text(tree);
    expect(output).toContain('Route distance 4.2 km');
    expect(output).toContain('Estimated arrival in about 14 min by road');
    expect(output).not.toContain('straight line');
    await act(async () => tree.unmount());
  });

  test('nothing to show says so', async () => {
    const tree = await render(<RouteMapNative token="pk.test" />);
    expect(text(tree)).toContain('no locations to show');
    await act(async () => tree.unmount());
  });
});

describe('RouteMap native with a token', () => {
  test('shows the Mapbox picture with an accessible label and the real ETA', async () => {
    const tree = await render(<RouteMapNative pickup={pickup} dropoff={dropoff} route={route} rider={rider()} token="pk.test" />);
    const image = tree.root.findByType(Image);
    expect(image.props.source.uri).toContain('https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/');
    expect(image.props.source.uri).toContain('access_token=pk.test');
    expect(image.props.accessibilityLabel).toBe('Delivery map, pickup Karahi House, drop-off Home, rider');
    expect(text(tree)).toContain('Estimated arrival in about 14 min by road · 4.2 km');
    expect(byTestId(tree, 'route-map-fallback')).toHaveLength(0);
    await act(async () => tree.unmount());
  });

  test('a picture that fails to load is replaced by the card', async () => {
    const tree = await render(<RouteMapNative pickup={pickup} dropoff={dropoff} route={route} token="pk.test" />);
    await act(async () => tree.root.findByType(Image).props.onError());
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    expect(text(tree)).toContain('could not be loaded');
    await act(async () => tree.unmount());
  });

  test('rider pings do not refetch the route: the picture URL changes only in the rider pin, at most every 5 s', async () => {
    jest.useFakeTimers();
    const intervals = trackIntervals();
    try {
      const props = { pickup, dropoff, route, token: 'pk.test' };
      const tree = await render(<RouteMapNative {...props} rider={rider({ lat: 31.49 })} />);
      const urls = [];
      const current = () => decodeURIComponent(tree.root.findByType(Image).props.source.uri);
      urls.push(current());
      await act(async () => tree.update(<RouteMapNative {...props} rider={rider({ lat: 31.495 })} />));
      expect(current()).toBe(urls[0]);
      await act(async () => { jest.advanceTimersByTime(5000); });
      urls.push(current());
      expect(urls[1]).not.toBe(urls[0]);
      const geo = url => url.match(/geojson\(.*?\}\)/)[0];
      expect(geo(urls[1])).toBe(geo(urls[0]));
      expect(urls[1]).toContain('31.495');
      await act(async () => tree.unmount());
      intervals.expectAllCleared();
    } finally {
      intervals.restore();
      jest.useRealTimers();
    }
  });
});

describe('rider status under the map', () => {
  test('a fresh real rider shows only when it was updated', async () => {
    const tree = await render(<RouteMapNative pickup={pickup} dropoff={dropoff} rider={rider()} token="pk.test" />);
    expect(byTestId(tree, 'rider-freshness')).toHaveLength(1);
    expect(text(tree)).toContain('Rider · Updated just now');
    expect(byTestId(tree, 'rider-simulated')).toHaveLength(0);
    expect(byTestId(tree, 'route-unavailable')).toHaveLength(0);
    await act(async () => tree.unmount());
  });

  test('a rider not heard from for over a minute is badged as possibly out of date', async () => {
    const tree = await render(<RouteMapNative pickup={pickup} dropoff={dropoff} rider={rider({ updatedAt: isoAgo(130) })} token="pk.test" />);
    expect(text(tree)).toContain('Rider location may be out of date · Updated 2 min ago');
    expect(byTestId(tree, 'rider-freshness')[0].props.accessibilityRole).toBe('alert');
    await act(async () => tree.unmount());
  });

  test('a rider with no timestamp is also out of date, never silently fresh', async () => {
    const tree = await render(<RouteMapNative pickup={pickup} dropoff={dropoff} rider={{ lat: 31.49, lng: 74.29 }} token="pk.test" />);
    expect(text(tree)).toContain('Rider location may be out of date · Update time unknown');
    await act(async () => tree.unmount());
  });

  test('the stale badge appears as time passes, and the interval is cleaned up on unmount', async () => {
    jest.useFakeTimers();
    const intervals = trackIntervals();
    try {
      const tree = await render(<RouteMapNative pickup={pickup} dropoff={dropoff} rider={rider({ updatedAt: new Date(Date.now() - 50000).toISOString() })} token="pk.test" />);
      expect(text(tree)).not.toContain('out of date');
      await act(async () => { jest.advanceTimersByTime(30000); });
      expect(text(tree)).toContain('Rider location may be out of date');
      await act(async () => tree.unmount());
      intervals.expectAllCleared();
    } finally {
      intervals.restore();
      jest.useRealTimers();
    }
  });

  test('a simulated rider is labelled as a demo', async () => {
    const tree = await render(<RouteMapNative pickup={pickup} dropoff={dropoff} rider={rider({ simulated: true })} token="pk.test" />);
    expect(text(tree)).toContain('Simulated rider (demo): not a real location');
    await act(async () => tree.unmount());
  });

  test('without a rider there is no rider pin or badge', async () => {
    const tree = await render(<RouteMapNative pickup={pickup} dropoff={dropoff} token="pk.test" />);
    expect(byTestId(tree, 'rider-freshness')).toHaveLength(0);
    expect(decodeURIComponent(tree.root.findByType(Image).props.source.uri)).not.toContain('bicycle');
    await act(async () => tree.unmount());
  });
});

describe('RouteMapFallback', () => {
  test('lists the rider with its simulation label and age', async () => {
    const model = buildRouteMapModel({ pickup, dropoff, rider: rider({ simulated: true }) });
    const tree = await render(<RouteMapFallback model={model} reason="load-failed" />);
    const output = text(tree);
    expect(output).toContain('RIDER (SIMULATED)');
    expect(output).toContain('Coordinates 31.4900, 74.2900');
    await act(async () => tree.unmount());
  });
});

describe('RouteMap web', () => {
  const flushPromises = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
  const options = { createNodeMock: () => ({}) };
  beforeEach(() => { globalThis.document = fakeDom(); });
  afterEach(() => { delete globalThis.document; });

  async function mount(props) {
    const gl = fakeMapbox();
    const loadGl = jest.fn(() => Promise.resolve(gl));
    const element = extra => <RouteMapWeb pickup={pickup} dropoff={dropoff} route={route} token="pk.test" loadGl={loadGl} {...props} {...extra} />;
    const tree = await render(element(), options);
    await flushPromises();
    return { gl, loadGl, tree, element, map: gl.state.maps[0] };
  }

  test('creates one map, draws stops and the route once the style loads', async () => {
    const { gl, loadGl, tree, map } = await mount();
    expect(loadGl).toHaveBeenCalledTimes(1);
    expect(gl.state.maps).toHaveLength(1);
    expect(map.options.accessToken).toBe('pk.test');
    expect(gl.state.markers).toHaveLength(2);
    await act(async () => map.load());
    expect(map.sources['foodmind-route'].spec.data.geometry.coordinates).toHaveLength(3);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect(text(tree)).toContain('Estimated arrival in about 14 min by road');
    await act(async () => tree.unmount());
  });

  test('a rider move relocates one marker without touching the route or camera', async () => {
    const { gl, tree, element, map } = await mount({ rider: rider({ lat: 31.49 }) });
    await act(async () => map.load());
    const routeCalls = map.sources['foodmind-route'].setData.mock.calls.length;
    const fits = map.fitBounds.mock.calls.length;
    const sources = map.addSource.mock.calls.length;
    expect(gl.state.markers).toHaveLength(3);

    await act(async () => tree.update(element({ rider: rider({ lat: 31.495 }) })));
    await act(async () => tree.update(element({ rider: rider({ lat: 31.5 }) })));
    expect(gl.state.markers).toHaveLength(3);
    expect(gl.state.markers[2].lngLat).toEqual([74.29, 31.5]);
    expect(map.sources['foodmind-route'].setData.mock.calls.length).toBe(routeCalls);
    expect(map.addSource.mock.calls.length).toBe(sources);
    expect(map.fitBounds.mock.calls.length).toBe(fits);
    await act(async () => tree.unmount());
  });

  test('a new route replaces the line and re-frames; the map is not rebuilt', async () => {
    const { gl, tree, element, map } = await mount();
    await act(async () => map.load());
    const fits = map.fitBounds.mock.calls.length;
    const longer = { ...route, coordinates: [...route.coordinates, [74.36, 31.53]] };
    await act(async () => tree.update(element({ route: longer })));
    expect(gl.state.maps).toHaveLength(1);
    expect(map.sources['foodmind-route'].setData).toHaveBeenCalled();
    expect(map.fitBounds.mock.calls.length).toBe(fits + 1);
    await act(async () => tree.unmount());
  });

  test('unmounting destroys the map and its markers', async () => {
    const { gl, tree, map } = await mount({ rider: rider() });
    await act(async () => tree.unmount());
    expect(map.remove).toHaveBeenCalledTimes(1);
    gl.state.markers.forEach(marker => expect(marker.remove).toHaveBeenCalledTimes(1));
  });

  test('unmounting before the library has loaded never creates a map', async () => {
    let resolveGl;
    const gl = fakeMapbox();
    const loadGl = () => new Promise(resolve => { resolveGl = resolve; });
    const tree = await render(<RouteMapWeb pickup={pickup} dropoff={dropoff} token="pk.test" loadGl={loadGl} />, options);
    await act(async () => tree.unmount());
    await act(async () => { resolveGl(gl); await Promise.resolve(); });
    expect(gl.state.maps).toHaveLength(0);
  });

  test('a library that cannot load falls back to the labelled card', async () => {
    const loadGl = jest.fn(() => Promise.reject(new Error('offline')));
    const tree = await render(<RouteMapWeb pickup={pickup} dropoff={dropoff} token="pk.test" loadGl={loadGl} />, options);
    await flushPromises();
    expect(text(tree)).toContain('could not be loaded');
    expect(text(tree)).toContain('Karahi House');
    await act(async () => tree.unmount());
  });

  test('without a token the library is never requested', async () => {
    const loadGl = jest.fn();
    const tree = await render(<RouteMapWeb pickup={pickup} dropoff={dropoff} token={null} loadGl={loadGl} />, options);
    expect(loadGl).not.toHaveBeenCalled();
    expect(text(tree)).toContain('no Mapbox token is configured');
    await act(async () => tree.unmount());
  });
});
