// Minimal stand-ins for the browser DOM and Mapbox GL JS so map logic is tested without a browser or network.
export function fakeDom() {
  const make = tag => ({
    tag, style: {}, attrs: {}, setAttribute(name, value) { this.attrs[name] = value; }, remove: jest.fn(),
  });
  const head = { children: [], appendChild(child) { this.children.push(child); } };
  return { createElement: make, getElementById: id => head.children.find(child => child.id === id) || null, head };
}

export function fakeMapbox() {
  const state = { maps: [], markers: [], source: { setData: jest.fn() } };
  class Map {
    constructor(options) {
      this.options = options; this.listeners = {}; this.sources = {}; this.layers = [];
      this.addSource = jest.fn((id, spec) => { this.sources[id] = { ...state.source, spec }; });
      this.getSource = jest.fn(id => this.sources[id]);
      this.addLayer = jest.fn(layer => this.layers.push(layer));
      this.fitBounds = jest.fn();
      this.resize = jest.fn();
      this.remove = jest.fn();
      state.maps.push(this);
    }
    on(event, listener) { this.listeners[event] = listener; }
    load() { this.listeners.load(); }
  }
  class Marker {
    constructor(options) { this.options = options; this.setLngLat = jest.fn(lngLat => { this.lngLat = lngLat; return this; }); this.remove = jest.fn(); state.markers.push(this); }
    addTo(map) { this.map = map; return this; }
    getElement() { return this.options.element; }
  }
  return { Map, Marker, state };
}
