import { MAPBOX_GL_VERSION } from './mapConfig';

let pending = null;

// Loads Mapbox GL JS from Mapbox's CDN once per page (no npm dependency). Rejects outside a browser or on a
// network/CSP failure so the caller can show the non-map fallback; a failed load is retried on the next call.
export function loadMapboxGl({ version = MAPBOX_GL_VERSION, doc = globalThis.document, win = globalThis.window } = {}) {
  if (win?.mapboxgl) return Promise.resolve(win.mapboxgl);
  if (!doc) return Promise.reject(new Error('Maps need a browser.'));
  if (pending) return pending;

  const base = `https://api.mapbox.com/mapbox-gl-js/v${version}`;
  pending = new Promise((resolve, reject) => {
    if (!doc.getElementById('foodmind-mapbox-gl-css')) {
      const link = doc.createElement('link');
      link.id = 'foodmind-mapbox-gl-css';
      link.rel = 'stylesheet';
      link.href = `${base}/mapbox-gl.css`;
      doc.head.appendChild(link);
    }
    const script = doc.createElement('script');
    script.src = `${base}/mapbox-gl.js`;
    script.async = true;
    script.onload = () => (win?.mapboxgl ? resolve(win.mapboxgl) : reject(new Error('Mapbox GL JS did not initialise.')));
    script.onerror = () => { script.remove?.(); reject(new Error('Mapbox GL JS could not be loaded.')); };
    doc.head.appendChild(script);
  }).catch(error => {
    pending = null;
    throw error;
  });
  return pending;
}

export const resetMapboxGlLoader = () => { pending = null; };
