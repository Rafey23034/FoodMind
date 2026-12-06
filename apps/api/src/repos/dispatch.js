const { randomUUID } = require('node:crypto');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const config = require('../config');
const { adminDb } = require('../firebase');
const { distanceMeters } = require('../utils/geo');
const { fail, plain } = require('./common');
const orders = require('./orders');

// Offers live in deliveryOffers/{orderId}_{riderId}. One live offer per order at a time: the nearest eligible rider
// gets it; a decline, expiry or going offline moves on to the next rider. A rider who declined is never asked again for
// that order. One whose offer only ran out of time is asked again after a short cooldown, but only after every rider who has
// not seen the offer yet, so a missed offer cannot leave the order without any rider. Accepting delegates to
// orders.acceptDelivery (one transaction, exactly one winner). Expired offers are swept lazily (on every offer read
// and by sweepExpiredOffers); an optional timer in services/dispatch.js also calls it.

const OPEN_STATUSES = ['preparing', 'ready'];
const ACTIVE_STATUSES = ['preparing', 'ready', 'picked_up'];
const LOCATION_FRESH_MS = 2 * 60 * 1000;
const MAX_RECENT_RIDERS = 300;

const offersCol = () => adminDb().collection('deliveryOffers');
const offerIdFor = (orderId, riderId) => `${orderId}_${riderId}`;
const serverNow = () => FieldValue.serverTimestamp();
const millis = value => (typeof value?.toMillis === 'function' ? value.toMillis() : Date.parse(value));
const isLive = (offer, now) => offer.status === 'pending' && millis(offer.expiresAt) > now;
const isWaiting = order => Boolean(order) && OPEN_STATUSES.includes(order.status) && order.riderId == null;
const point = value => (Number.isFinite(value?.lat) && Number.isFinite(value?.lng) ? { lat: value.lat, lng: value.lng } : null);
const offerFrom = snap => ({ id: snap.id, ...plain(snap.data()) });

async function restaurantLocationFor(restaurantId) {
  if (!restaurantId) return null;
  const snap = await adminDb().doc(`restaurants/${restaurantId}`).get();
  return snap.exists ? point(snap.data().location) : null;
}

// Online, approved riders with a fresh foreground position inside the offer radius, nearest first. The query is a
// range on lastLocationAt alone (automatic index, only riders seen recently), so no composite index is needed.
async function nearbyRiders(origin, excluded) {
  const now = Date.now();
  const snap = await adminDb().collection('riderProfiles')
    .where('lastLocationAt', '>=', Timestamp.fromMillis(now - LOCATION_FRESH_MS)).limit(MAX_RECENT_RIDERS).get();
  return snap.docs
    .filter(doc => !excluded.has(doc.id) && doc.get('isOnline') === true && doc.get('approved') === true)
    .map(doc => ({ id: doc.id, location: point(doc.get('lastLocation')) }))
    .filter(rider => rider.location)
    .map(rider => ({ ...rider, distanceM: distanceMeters(origin, rider.location) }))
    .filter(rider => rider.distanceM <= config.offer.radiusM)
    .sort((a, b) => a.distanceM - b.distanceM);
}

const summary = (offer, id) => ({
  id, orderId: offer.orderId, riderId: offer.riderId, restaurantId: offer.restaurantId ?? null,
  distanceM: offer.distanceM, expiresAt: new Date(millis(offer.expiresAt)).toISOString(),
});

// Creates the offer for one rider unless anything changed since the candidate list was read. Returns the offer or null.
// 	oken marks our own write: the SDK may re-run the callback after a commit whose reply was lost, and that retry must
// report the offer it already created instead of mistaking it for somebody else's.
async function createOffer({ orderId, rider }) {
  const db = adminDb();
  const token = randomUUID();
  const orderRef = db.doc(`orders/${orderId}`);
  const ref = offersCol().doc(offerIdFor(orderId, rider.id));
  return db.runTransaction(async tx => {
    const [orderSnap, profileSnap, ownSnap] = await tx.getAll(orderRef, db.doc(`riderProfiles/${rider.id}`), ref);
    const forOrder = await tx.get(offersCol().where('orderId', '==', orderId));
    const riderPending = await tx.get(offersCol().where('riderId', '==', rider.id).where('status', '==', 'pending'));
    const busy = await tx.get(db.collection('orders').where('riderId', '==', rider.id).where('status', 'in', ACTIVE_STATUSES).limit(1));

    const order = orderSnap.data();
    const profile = profileSnap.data();
    const now = Date.now();
    if (ownSnap.exists && ownSnap.get('token') === token) return summary(ownSnap.data(), ref.id);
    // The id is orderId_riderId, so a new offer to a rider whose earlier offer expired replaces that expired document.
    const reoffer = ownSnap.exists && ownSnap.get('status') === 'expired';
    if ((ownSnap.exists && !reoffer) || !isWaiting(order) || !profile || profile.isOnline !== true || profile.approved !== true) return null;
    if (forOrder.docs.some(doc => isLive(doc.data(), now))) return null;
    if (riderPending.docs.some(doc => isLive(doc.data(), now)) || !busy.empty) return null;

    for (const doc of forOrder.docs) {
      if (doc.get('status') === 'pending') tx.update(doc.ref, { status: 'expired', respondedAt: serverNow(), updatedAt: serverNow() });
    }
    const expiresAt = Timestamp.fromMillis(now + config.offer.timeoutS * 1000);
    const offer = {
      orderId,
      riderId: rider.id,
      status: 'pending',
      token,
      distanceM: rider.distanceM,
      deliveryFee: order.deliveryFee ?? 0,
      restaurantId: order.restaurantId ?? null,
      restaurant: {
        name: order.restaurantName ?? null,
        address: order.restaurantAddress ?? null,
        location: point(order.restaurantLocation),
      },
      destination: { location: point(order.address) },
      expiresAt,
      offeredAt: serverNow(),
      respondedAt: null,
      createdAt: serverNow(),
      updatedAt: serverNow(),
    };
    if (reoffer) tx.set(ref, offer);
    else tx.create(ref, offer);
    return summary({ ...offer, expiresAt }, ref.id);
  });
}

/**
 * Offers a preparing/ready, unassigned order to the nearest eligible rider who has not already been offered it.
 * `order` only needs `id`; the order is re-read, so a stale object cannot cause a wrong offer. Resolves the new
 * offer { id, orderId, riderId, distanceM, expiresAt } or null (order not waiting, an offer is already live, or no
 * eligible rider right now: riders who come online later are offered waiting orders by the lazy dispatch).
 */
async function offerToRiders(order) {
  const orderId = order?.id == null ? '' : String(order.id);
  if (!orderId || orderId.includes('/')) throw fail.badRequest('INVALID_ID', 'A valid order id is required.');
  const orderSnap = await adminDb().doc(`orders/${orderId}`).get();
  if (!orderSnap.exists || !isWaiting(orderSnap.data())) return null;

  const data = orderSnap.data();
  const origin = point(data.restaurantLocation) || await restaurantLocationFor(data.restaurantId);
  if (!origin) return null;

  const prior = await offersCol().where('orderId', '==', orderId).get();
  const now = Date.now();
  if (prior.docs.some(doc => isLive(doc.data(), now))) return null;
  const tried = new Set(prior.docs.map(doc => doc.get('riderId')));
  const cooldownMs = config.offer.reofferAfterS * 1000;
  const blocked = new Set(prior.docs
    .filter(doc => doc.get('status') !== 'expired' || now - millis(doc.get('expiresAt')) < cooldownMs)
    .map(doc => doc.get('riderId')));
  const candidates = await nearbyRiders(origin, blocked);
  const inOrder = [...candidates.filter(rider => !tried.has(rider.id)), ...candidates.filter(rider => tried.has(rider.id))];

  for (const rider of inOrder) {
    const offer = await createOffer({ orderId, rider });
    if (offer) {
      return offer;
    }
  }
  return null;
}

// Offers ready, unassigned orders that have no live offer (orders that became ready before a rider was online).
// With `near` ({ lat, lng }, a rider's position) only orders whose restaurant is inside the offer radius of that point
// are considered, so one rider's poll does not dispatch orders on the other side of the country.
async function dispatchOpenOrders({ limit = 30, near = null } = {}) {
  const snap = await adminDb().collection('orders')
    .where('riderId', '==', null).where('status', '==', 'ready').orderBy('createdAt', 'desc').limit(limit).get();
  const created = [];
  for (const doc of snap.docs) {
    const pickup = point(doc.get('restaurantLocation'));
    if (near && (!pickup || distanceMeters(near, pickup) > config.offer.radiusM)) continue;
    const offer = await offerToRiders({ id: doc.id }).catch(() => null);
    if (offer) created.push(offer);
  }
  return created;
}

// Moves a pending offer to `status`. False when it was no longer pending (someone else answered or it expired first).
function settleOffer(ref, status, { onlyIfExpired = false } = {}) {
  const token = randomUUID();
  return adminDb().runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.get('settledBy') === token) return true;
    if (!snap.exists || snap.get('status') !== 'pending') return false;
    if (onlyIfExpired && millis(snap.get('expiresAt')) > Date.now()) return false;
    tx.update(ref, { status, settledBy: token, respondedAt: serverNow(), updatedAt: serverNow() });
    return true;
  });
}

async function reoffer(orderIds) {
  for (const orderId of new Set(orderIds)) await offerToRiders({ id: orderId }).catch(() => null);
}

/** Expires every pending offer past its deadline, then offers those orders to the next rider. Resolves the count. */
async function sweepExpiredOffers() {
  const snap = await offersCol().where('status', '==', 'pending').get();
  const now = Date.now();
  const expired = [];
  for (const doc of snap.docs) {
    if (millis(doc.get('expiresAt')) > now) continue;
    if (await settleOffer(doc.ref, 'expired', { onlyIfExpired: true })) {
      expired.push({ id: doc.id, orderId: doc.get('orderId'), riderId: doc.get('riderId') });
    }
  }
  await reoffer(expired.map(offer => offer.orderId));
  return expired.length;
}

// The rider's newest live offer whose order still waits for a rider (stale ones are closed on the way).
async function findLiveOffer(riderId) {
  const snap = await offersCol().where('riderId', '==', riderId).where('status', '==', 'pending').get();
  const now = Date.now();
  const live = snap.docs.filter(doc => isLive(doc.data(), now)).sort((a, b) => millis(b.get('offeredAt')) - millis(a.get('offeredAt')));
  for (const doc of live) {
    const orderSnap = await adminDb().doc(`orders/${doc.get('orderId')}`).get();
    if (isWaiting(orderSnap.data())) return offerFrom(doc);
    await settleOffer(doc.ref, 'cancelled');
  }
  return null;
}

/**
 * The rider's current offer or null. Sweeps expired offers first; an online approved rider with no offer is
 * considered for any ready order still waiting (lazy dispatch), so no background worker is needed.
 */
async function getCurrentOffer(riderId) {
  await sweepExpiredOffers().catch(() => 0);
  const offer = await findLiveOffer(riderId);
  if (offer) return offer;
  const profile = (await adminDb().doc(`riderProfiles/${riderId}`).get()).data();
  if (!profile || profile.isOnline !== true || profile.approved !== true) return null;
  const near = point(profile.lastLocation);
  if (near) await dispatchOpenOrders({ near }).catch(() => []);
  return findLiveOffer(riderId);
}

/**
 * accept: claims the offer, then orders.acceptDelivery assigns the order atomically (the pickup code is generated
 * there). Resolves { orderId, order }. decline: resolves { orderId, declined: true } and offers the order to the next
 * rider. 403 for another rider's offer, 404 unknown, 409 OFFER_ANSWERED / OFFER_EXPIRED (or the acceptDelivery conflicts).
 */
async function respondToOffer({ riderId, offerId, action }) {
  if (!['accept', 'decline'].includes(action)) throw fail.badRequest('INVALID_ACTION', 'Choose accept or decline.');
  if (typeof offerId !== 'string' || !offerId || offerId.includes('/')) throw fail.notFound('Offer not found.', 'OFFER_NOT_FOUND');
  const ref = offersCol().doc(offerId);
  const snap = await ref.get();
  if (!snap.exists) throw fail.notFound('Offer not found.', 'OFFER_NOT_FOUND');
  const offer = snap.data();
  if (offer.riderId !== riderId) throw fail.forbidden('FORBIDDEN', 'This offer is for another rider.');
  if (offer.status !== 'pending') throw fail.conflict('OFFER_ANSWERED', 'This offer has already been answered.');
  if (millis(offer.expiresAt) <= Date.now()) {
    await settleOffer(ref, 'expired', { onlyIfExpired: true });
    await reoffer([offer.orderId]);
    throw fail.conflict('OFFER_EXPIRED', 'This offer has expired.');
  }

  if (action === 'decline') {
    if (!(await settleOffer(ref, 'declined'))) throw fail.conflict('OFFER_ANSWERED', 'This offer has already been answered.');
    await reoffer([offer.orderId]);
    return { orderId: offer.orderId, declined: true };
  }

  if (!(await settleOffer(ref, 'accepted'))) throw fail.conflict('OFFER_ANSWERED', 'This offer has already been answered.');
  try {
    const order = await orders.acceptDelivery({ orderId: offer.orderId, riderId });
    return { orderId: offer.orderId, order };
  } catch (error) {
    await ref.update({ status: 'cancelled', updatedAt: serverNow() }).catch(() => {});
    if (error.code !== 'NOT_WAITING_FOR_RIDER') await reoffer([offer.orderId]);
    throw error;
  }
}

/** Declines every pending offer of a rider (going offline) and offers those orders to the next riders. */
async function declinePendingOffers(riderId) {
  const snap = await offersCol().where('riderId', '==', riderId).where('status', '==', 'pending').get();
  const declined = [];
  for (const doc of snap.docs) {
    if (await settleOffer(doc.ref, 'declined')) declined.push({ id: doc.id, orderId: doc.get('orderId') });
  }
  await reoffer(declined.map(offer => offer.orderId));
  return declined;
}

module.exports = { offerToRiders, dispatchOpenOrders, sweepExpiredOffers, getCurrentOffer, respondToOffer, declinePendingOffers };
