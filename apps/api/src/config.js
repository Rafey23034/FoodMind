const path = require('node:path');

const number = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const DEFAULT_CORS_ORIGINS = [8081, 8082, 19006].flatMap(port => [`http://localhost:${port}`, `http://127.0.0.1:${port}`]);

const list = (value, fallback) => {
  const items = String(value || '').split(',').map(item => item.trim()).filter(Boolean);
  return items.length ? items : fallback;
};

module.exports = {
  port: number(process.env.PORT, 3001),
  cors: {
    origins: list(process.env.CORS_ORIGINS, DEFAULT_CORS_ORIGINS),
  },
  // Image uploads (POST /api/v1/uploads/images) are kept on this machine's disk and served from /uploads.
  uploads: {
    dir: path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads')),
    maxBytes: number(process.env.UPLOAD_MAX_BYTES, 2 * 1024 * 1024),
    // Public origin used in the returned image URLs; empty = taken from the request (set it behind a proxy).
    publicUrl: (process.env.UPLOAD_PUBLIC_URL || '').replace(/\/+$/, ''),
  },
  mapbox: {
    accessToken: process.env.MAPBOX_ACCESS_TOKEN || '',
    language: process.env.MAPBOX_LANGUAGE || 'en',
    // Permanent geocoding (results may be stored) is a separately entitled Mapbox product; a standard token gets 429.
    permanentGeocoding: process.env.MAPBOX_PERMANENT_GEOCODING === '1',
    country: process.env.MAPBOX_COUNTRY || 'pk',
    defaultLat: number(process.env.DEFAULT_GEO_LAT, 31.5204),
    defaultLng: number(process.env.DEFAULT_GEO_LNG, 74.3587),
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
  },
  platformFee: number(process.env.PLATFORM_FEE, 50),
  offer: {
    radiusM: number(process.env.OFFER_RADIUS_M, 5000),
    // A rider whose offer expired (not declined) can be offered the same order again after this many seconds.
    reofferAfterS: number(process.env.OFFER_REOFFER_AFTER_S, 60),
    timeoutS: number(process.env.OFFER_TIMEOUT_S, 30),
  },
};
