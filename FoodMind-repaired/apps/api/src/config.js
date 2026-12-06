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
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: number(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'foodmind',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'foodmind',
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
    timeoutS: number(process.env.OFFER_TIMEOUT_S, 30),
  },
};
