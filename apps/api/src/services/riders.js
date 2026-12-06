const repos = require('../repos');
const dispatch = require('../repos/dispatch');
const uploads = require('./uploads');
const { HttpError } = require('../errors');

// Rider actions. The customer's and restaurant's screens follow along through their Firestore listeners (orders, deliveryLocations, offers).

const PICKUP_ATTEMPTS = { max: 5, windowMs: 10 * 60 * 1000 };
const attempts = new Map();

// A pickup code is four digits and a secret: after repeated wrong guesses the rider is locked out for a while.
function assertPickupAllowed(key) {
  const entry = attempts.get(key);
  if (!entry) return;
  if (Date.now() - entry.firstAt > PICKUP_ATTEMPTS.windowMs) attempts.delete(key);
  else if (entry.count >= PICKUP_ATTEMPTS.max) {
    throw new HttpError(429, 'Too many wrong pickup codes. Ask the restaurant for the code and try again in a few minutes.', undefined, 'PICKUP_LOCKED');
  }
}

function recordPickupFailure(key) {
  const entry = attempts.get(key);
  if (entry && Date.now() - entry.firstAt <= PICKUP_ATTEMPTS.windowMs) entry.count += 1;
  else attempts.set(key, { count: 1, firstAt: Date.now() });
}

async function setOnline(riderId, isOnline) {
  return repos.riders.setOnline({ riderId, isOnline });
}

// Foreground ping (or labelled simulation), throttled. The position is written to deliveryLocations/{orderId} for the order's participants.
async function ping(riderId, { lat, lng, accuracyM, simulated, minIntervalMs = Number(process.env.RIDER_LOCATION_MIN_INTERVAL_MS ?? 5000) }) {
  return repos.riders.recordLocation({ riderId, lat, lng, accuracyM, simulated, minIntervalMs });
}

async function respond(riderId, offerId, action) {
  return dispatch.respondToOffer({ riderId, offerId, action });
}

async function pickup(riderId, orderId, code) {
  const key = `${riderId}:${orderId}`;
  assertPickupAllowed(key);
  let order;
  try {
    order = await repos.orders.transitionOrder({ orderId, actor: { role: 'rider', id: riderId }, to: 'picked_up', pickupCode: code });
  } catch (error) {
    if (error.code === 'PICKUP_CODE_INVALID') recordPickupFailure(key);
    throw error;
  }
  attempts.delete(key);
  return order;
}

async function delivered(riderId, orderId, proofPhotoUrl) {
  // A private proof link must point at a file this rider uploaded; other http(s) links stay metadata only.
  const proof = await uploads.assertOwnedProof(riderId, proofPhotoUrl);
  return repos.orders.transitionOrder({ orderId, actor: { role: 'rider', id: riderId }, to: 'delivered', proofPhotoUrl: proof });
}

module.exports = { setOnline, ping, respond, pickup, delivered };
