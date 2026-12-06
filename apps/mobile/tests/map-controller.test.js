import { createMapController } from '@foodmind/ui/src/components/map/mapboxController';
import { loadMapboxGl, resetMapboxGlLoader } from '@foodmind/ui/src/components/map/mapboxGlLoader';
import { fakeDom, fakeMapbox } from './mapFakes';

const point = (lat, lng, extra) => ({ lat, lng, label: 'x', ...extra });
const freshRider = (lat, lng, extra = {}) => ({ lat, lng, simulated: false, freshness: { stale: false }, ...extra });
const line = [{ lat: 31.47, lng: 74.27 }, { lat: 31.52, lng: 74.35 }];

function create(options = {}) {
  const gl = fakeMapbox();
  const doc = fakeDom();
  const controller = createMapController(gl, { container: {}, token: 'pk.test', doc, ...options });
  return { gl, doc, controller, map: gl.state.maps[0] };
}

describe('map controller', () => {
  test('creates the map with the public token and the Streets style', () => {
    const { map } = create();
    expect(map.options).toMatchObject({ accessToken: 'pk.test', style: 'mapbox://styles/mapbox/streets-v12' });
  });

  test('draws the route after the style loads, with a glow and a line layer', () => {
    const { controller, map } = create();
    controller.setRoute(line);
    expect(map.addSource).not.toHaveBeenCalled();
    map.load();
    expect(map.addSource).toHaveBeenCalledWith('foodmind-route', expect.objectContaining({ type: 'geojson' }));
    expect(map.sources['foodmind-route'].spec.data.geometry.coordinates).toEqual([[74.27, 31.47], [74.35, 31.52]]);
    expect(map.layers.map(layer => layer.id)).toEqual(['foodmind-route-glow', 'foodmind-route-line']);
    expect(map.resize).toHaveBeenCalled();
  });

  test('a new route updates the existing source instead of adding another', () => {
    const { controller, map } = create();
    map.load();
    controller.setRoute(line);
    controller.setRoute([...line, { lat: 31.53, lng: 74.36 }]);
    expect(map.addSource).toHaveBeenCalledTimes(1);
    expect(map.sources['foodmind-route'].setData).toHaveBeenCalledTimes(2);
    controller.setRoute(null);
    expect(map.sources['foodmind-route'].setData.mock.calls[2][0].geometry.coordinates).toEqual([]);
  });

  test('moving the rider touches neither the route nor the camera', () => {
    const { controller, map, gl } = create();
    map.load();
    controller.setRoute(line);
    controller.setStops({ pickup: point(31.47, 74.27), dropoff: point(31.52, 74.35) });
    controller.fit({ sw: [74.27, 31.47], ne: [74.35, 31.52] });
    controller.setRider(freshRider(31.48, 74.28));
    const rider = gl.state.markers[2];
    expect(rider.lngLat).toEqual([74.28, 31.48]);

    const sourceCalls = map.sources['foodmind-route'].setData.mock.calls.length;
    const addSourceCalls = map.addSource.mock.calls.length;
    controller.setRider(freshRider(31.49, 74.29));
    controller.setRider(freshRider(31.5, 74.3));
    expect(gl.state.markers).toHaveLength(3);
    expect(rider.lngLat).toEqual([74.3, 31.5]);
    expect(rider.setLngLat).toHaveBeenCalledTimes(3);
    expect(map.sources['foodmind-route'].setData.mock.calls.length).toBe(sourceCalls);
    expect(map.addSource.mock.calls.length).toBe(addSourceCalls);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
  });

  test('the rider marker is recoloured and relabelled when simulated or stale, and removed when there is no rider', () => {
    const { controller, map, gl } = create();
    map.load();
    controller.setRider(freshRider(31.48, 74.28, { simulated: true }));
    const element = gl.state.markers[0].options.element;
    expect(element.attrs['aria-label']).toBe('Simulated rider');
    controller.setRider(freshRider(31.48, 74.28, { simulated: true, freshness: { stale: true } }));
    expect(element.attrs['aria-label']).toBe('Rider (location out of date) (simulated)');
    controller.setRider(null);
    expect(gl.state.markers[0].remove).toHaveBeenCalled();
    controller.setRider(freshRider(31.5, 74.3));
    expect(gl.state.markers).toHaveLength(2);
  });

  test('stop markers carry accessible names', () => {
    const { controller, gl } = create();
    controller.setStops({ pickup: point(31.47, 74.27, { label: 'Karahi House' }), dropoff: point(31.52, 74.35, { label: 'Home' }) });
    expect(gl.state.markers.map(marker => marker.options.element.attrs['aria-label'])).toEqual(['Restaurant pickup: Karahi House', 'Delivery address: Home']);
  });

  test('fit waits for the style, then animates unless reduced motion is on', () => {
    const bounds = { sw: [74.27, 31.47], ne: [74.35, 31.52] };
    const normal = create();
    normal.controller.fit(bounds);
    expect(normal.map.fitBounds).not.toHaveBeenCalled();
    normal.map.load();
    expect(normal.map.fitBounds).toHaveBeenCalledWith([bounds.sw, bounds.ne], expect.objectContaining({ animate: true, duration: 600 }));

    const reduced = create({ reducedMotion: true });
    reduced.map.load();
    reduced.controller.fit(bounds);
    expect(reduced.map.fitBounds).toHaveBeenCalledWith([bounds.sw, bounds.ne], expect.objectContaining({ animate: false, duration: 0 }));
  });

  test('destroy removes markers and the map once, and later calls do nothing', () => {
    const { controller, map, gl } = create();
    map.load();
    controller.setStops({ pickup: point(31.47, 74.27), dropoff: point(31.52, 74.35) });
    controller.setRider(freshRider(31.48, 74.28));
    controller.destroy();
    controller.destroy();
    expect(map.remove).toHaveBeenCalledTimes(1);
    gl.state.markers.forEach(marker => expect(marker.remove).toHaveBeenCalledTimes(1));
    controller.setRoute(line);
    controller.setRider(freshRider(1, 1));
    controller.fit({ sw: [1, 1], ne: [2, 2] });
    expect(gl.state.markers).toHaveLength(3);
    expect(map.fitBounds).not.toHaveBeenCalled();
  });
});

describe('Mapbox GL JS loader', () => {
  beforeEach(resetMapboxGlLoader);

  test('uses an already loaded library without touching the page', async () => {
    const mapboxgl = {};
    const doc = fakeDom();
    expect(await loadMapboxGl({ doc, win: { mapboxgl } })).toBe(mapboxgl);
    expect(doc.head.children).toHaveLength(0);
  });

  test('adds the pinned CDN stylesheet and script once and shares the promise', async () => {
    const doc = fakeDom();
    const win = {};
    const first = loadMapboxGl({ doc, win, version: '3.1.0' });
    const second = loadMapboxGl({ doc, win, version: '3.1.0' });
    expect(doc.head.children.map(child => child.href || child.src)).toEqual([
      'https://api.mapbox.com/mapbox-gl-js/v3.1.0/mapbox-gl.css',
      'https://api.mapbox.com/mapbox-gl-js/v3.1.0/mapbox-gl.js',
    ]);
    win.mapboxgl = { loaded: true };
    doc.head.children[1].onload();
    expect(await first).toBe(win.mapboxgl);
    expect(await second).toBe(win.mapboxgl);
  });

  test('a failed download rejects, removes the script and can be retried', async () => {
    const doc = fakeDom();
    const win = {};
    const failing = loadMapboxGl({ doc, win });
    const script = doc.head.children[1];
    script.onerror();
    await expect(failing).rejects.toThrow('could not be loaded');
    expect(script.remove).toHaveBeenCalled();
    const retry = loadMapboxGl({ doc, win });
    expect(doc.head.children).toHaveLength(3);
    win.mapboxgl = {};
    doc.head.children[2].onload();
    await expect(retry).resolves.toBe(win.mapboxgl);
  });

  test('fails fast outside a browser and when the script loads without the library', async () => {
    await expect(loadMapboxGl({ doc: undefined, win: {} })).rejects.toThrow('browser');
    const doc = fakeDom();
    const broken = loadMapboxGl({ doc, win: {} });
    doc.head.children[1].onload();
    await expect(broken).rejects.toThrow('did not initialise');
  });
});
