const maps = require('../services/maps');
const config = require('../config');
const { HttpError } = require('../errors');

// Mapbox is the only geocoder. Without a token callers must supply coordinates (a map pin or the phone's GPS).
const NO_TOKEN = 'Address search is not set up on this server (no Mapbox token). Choose a point on the map or send latitude and longitude.';

const hasMapbox = () => Boolean(config.mapbox.accessToken);

async function locate(text) {
  if (!hasMapbox()) throw new HttpError(400, NO_TOKEN, undefined, 'LOCATION_REQUIRED');
  const found = await maps.geocode(text);
  if (!found) throw new HttpError(400, 'We could not find that address. Check it or choose a point on the map.', undefined, 'ADDRESS_NOT_FOUND');
  return found;
}

module.exports = { NO_TOKEN, hasMapbox, locate };
