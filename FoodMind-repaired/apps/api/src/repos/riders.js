const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { adminDb } = require('../firebase');
const { fail, fromSnap, plain } = require('./common');
const orders = require('./orders');
const dispatch = require('./dispatch');

const profileRef = riderId => adminDb().doc(`riderProfiles/${riderId}`);

// Rough bounding box around Pakistan: anything outside is a broken device or a spoofed coordinate, not a delivery.
const SERVICE_AREA = { lat: [23, 38], lng: [60, 78] };
const DAY_MS = 86400000;
const PKT_OFFSET_MS = 5 * 3600000;

function toProfile(riderId, profile, user) {
  const { lastLocation, lastLocationAt, ...rest } = profile;
  return {
    id: riderId,
    name: user?.name ?? null,
    phone: user?.phone ?? null,
    vehicle: rest.vehicle ?? null,
    city: rest.city ?? null,
    vehicleRegistration: rest.vehicleRegistration ?? null,
    approved: rest.approved === true,
    isOnline: rest.isOnline === true,
    ratingAverage: rest.ratingAverage ?? null,
    location: lastLocation ? { lat: lastLocation.lat, lng: lastLocation.lng } : null,
    locationSimulated: lastLocation?.simulated === true,
    locationUpdatedAt: lastLocationAt ?? null,
  };
}

async function getRiderProfile(riderId) {
  const [profileSnap, userSnap] = await adminDb().getAll(profileRef(riderId), adminDb().doc(`users/${riderId}`));
  return profileSnap.exists ? toProfile(riderId, plain(profileSnap.data()), userSnap.data()) : null;
}

async function requireProfile(riderId) {
  const profile = await getRiderProfile(riderId);
  if (!profile) throw fail.notFound('Rider profile not found.', 'RIDER_PROFILE_NOT_FOUND');
  return profile;
}

async function setOnline({ riderId, isOnline }) {
  const profile = await requireProfile(riderId);
  if (isOnline && !profile.approved) throw fail.conflict('RIDER_NOT_APPROVED', 'Your rider account is still being activated.');
  await profileRef(riderId).update({ isOnline: Boolean(isOnline), updatedAt: FieldValue.serverTimestamp() });
  if (!isOnline) await dispatch.declinePendingOffers(riderId);
  return getRiderProfile(riderId);
}

function coordinate(value, label, limit) {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) {
    throw fail.badRequest('INVALID_LOCATION', `${label} must be a number between -${limit} and ${limit}.`);
  }
  return value;
}

/**
 * Foreground location ping (or labelled simulation). Always updates the rider's own last-known position; when
 * the rider has an active order it also writes deliveryLocations/{orderId} for that order's participants.
 * Coordinates must be valid and inside the service area (400 LOCATION_OUT_OF_SERVICE_AREA). With `minIntervalMs`,
 * a ping arriving sooner than that after the previous one is not stored: { throttled: true, orderId: null, profile }.
 * Returns { orderId | null, profile }.
 */
async function recordLocation({ riderId, lat, lng, accuracyM = null, simulated = false, minIntervalMs = 0 }) {
  coordinate(lat, 'Latitude', 90);
  coordinate(lng, 'Longitude', 180);
  if (accuracyM !== null && (typeof accuracyM !== 'number' || !(accuracyM >= 0) || accuracyM > 65535)) {
    throw fail.badRequest('INVALID_LOCATION', 'Accuracy must be a number of metres.');
  }
  if (lat < SERVICE_AREA.lat[0] || lat > SERVICE_AREA.lat[1] || lng < SERVICE_AREA.lng[0] || lng > SERVICE_AREA.lng[1]) {
    throw fail.badRequest('LOCATION_OUT_OF_SERVICE_AREA', 'This location is outside the FoodMind delivery area.');
  }
  const profile = await requireProfile(riderId);
  if (!profile.approved) throw fail.conflict('RIDER_NOT_APPROVED', 'Your rider account is still being activated.');
  if (minIntervalMs > 0 && profile.locationUpdatedAt && Date.now() - Date.parse(profile.locationUpdatedAt) < minIntervalMs) {
    return { orderId: null, profile, throttled: true };
  }

  const active = await orders.getActiveOrderForRider(riderId);
  const batch = adminDb().batch();
  batch.update(profileRef(riderId), {
    lastLocation: { lat, lng, accuracyM, simulated: Boolean(simulated) },
    lastLocationAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (active) {
    batch.set(adminDb().doc(`deliveryLocations/${active.id}`), {
      orderId: active.id, customerId: active.customerId, partnerId: active.partnerId, riderId,
      lat, lng, accuracyM, simulated: Boolean(simulated), updatedAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();
  return { orderId: active ? active.id : null, profile: await getRiderProfile(riderId) };
}

// Live rider position for one order; same access rule as getOrder (participants only). Null until the first ping.
async function getOrderLocation({ orderId, actor }) {
  const order = await orders.getOrder({ orderId, actor });
  return fromSnap(await adminDb().doc(`deliveryLocations/${order.id}`).get());
}

// Same meaning as the MySQL view: deliveries completed today and the sum of their delivery fees.
async function getEarnings({ riderId }) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const snap = await adminDb().collection('orders')
    .where('riderId', '==', riderId).where('status', '==', 'delivered')
    .where('deliveredAt', '>=', Timestamp.fromDate(startOfDay)).get();
  return { today: { deliveries: snap.size, earnings: snap.docs.reduce((sum, doc) => sum + (doc.get('deliveryFee') || 0), 0) } };
}

const bucket = () => ({ deliveries: 0, earnings: 0 });

/**
 * Earnings from delivered orders (delivery fees), bucketed by Pakistan calendar day (UTC+5, no DST):
 * today, the last 7 days (`week`), the 7 days before (`previousWeek`) and `daily`, the last 7 days oldest first.
 */
async function getEarningsSummary({ riderId, now = Date.now() }) {
  const todayStart = Math.floor((now + PKT_OFFSET_MS) / DAY_MS) * DAY_MS - PKT_OFFSET_MS;
  const from = todayStart - 13 * DAY_MS;
  const snap = await adminDb().collection('orders')
    .where('riderId', '==', riderId).where('status', '==', 'delivered')
    .where('deliveredAt', '>=', Timestamp.fromMillis(from)).limit(1000).get();

  const days = Array.from({ length: 14 }, (_, index) => ({ start: from + index * DAY_MS, ...bucket() }));
  for (const doc of snap.docs) {
    const at = doc.get('deliveredAt')?.toMillis();
    const day = at == null ? null : days[Math.floor((at - from) / DAY_MS)];
    if (!day) continue;
    day.deliveries += 1;
    day.earnings += doc.get('deliveryFee') || 0;
  }
  const sum = list => list.reduce((total, day) => ({ deliveries: total.deliveries + day.deliveries, earnings: total.earnings + day.earnings }), bucket());
  const last7 = days.slice(7);
  const { deliveries, earnings } = days[13];
  return {
    today: { deliveries, earnings },
    week: sum(last7),
    previousWeek: sum(days.slice(0, 7)),
    daily: last7.map(day => ({ date: new Date(day.start + PKT_OFFSET_MS).toISOString().slice(0, 10), deliveries: day.deliveries, earnings: day.earnings })),
    timezone: 'Asia/Karachi',
  };
}

// Orders this rider may see: assigned to them only (orders repo enforces riderId == rider).
const asRider = riderId => ({ role: 'rider', id: riderId });
const listAssignedOrders = riderId => orders.listOrders({ actor: asRider(riderId) });
const getAssignedOrder = (riderId, orderId) => orders.getOrder({ orderId, actor: asRider(riderId) });
const getActiveOrder = riderId => orders.getActiveOrderForRider(riderId);

module.exports = {
  getRiderProfile, requireProfile, setOnline, recordLocation, getOrderLocation, getEarnings, getEarningsSummary,
  listAssignedOrders, getAssignedOrder, getActiveOrder,
};
