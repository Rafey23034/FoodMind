const { randomInt } = require('node:crypto');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const {
  normalizeId, normalizeRequestedItems, normalizeCheckoutRequest, checkoutFingerprint, computeQuote,
  validateTransition, validateDelay, validateRiderAssignment, verifyPickupCode, PREP_MINUTES,
} = require('@foodmind/core/src/contracts');
const config = require('../config');
const { adminDb } = require('../firebase');
const { fail, assertOk, fromSnap } = require('./common');
const rewards = require('./rewards');

const ACTIVE_RIDER_STATUSES = ['preparing', 'ready', 'picked_up'];
const OPEN_DELIVERY_STATUSES = ['preparing', 'ready'];
const PARTICIPANT_FIELD = { customer: 'customerId', partner: 'partnerId', rider: 'riderId' };
const STATUS_STAMP = {
  preparing: 'acceptedAt', ready: 'readyAt', picked_up: 'pickedUpAt',
  delivered: 'deliveredAt', rejected: 'rejectedAt', cancelled: 'cancelledAt',
};

const orderRef = orderId => adminDb().doc(`orders/${normalizeId(orderId, 'order id')}`);
// Pickup secret lives outside the order document so no client listener can read it (orders/{id}/private/* is default-deny).
const pickupRef = orderId => adminDb().doc(`orders/${orderId}/private/pickup`);
const minutesFromNow = minutes => Timestamp.fromMillis(Date.now() + minutes * 60000);
const serverNow = () => FieldValue.serverTimestamp();

async function readOrder(orderId) {
  const order = fromSnap(await orderRef(orderId).get());
  if (!order) throw fail.notFound('Order not found.');
  return order;
}

function assertParticipant(order, actor) {
  const field = PARTICIPANT_FIELD[actor?.role];
  if (!field) throw fail.forbidden('FORBIDDEN', 'You cannot view this order.');
  if (!actor.id || order[field] !== actor.id) throw fail.forbidden('FORBIDDEN', 'You cannot view this order.');
}

// ------------------------------------------------------------------ checkout
function pricedMenu(itemSnaps) {
  return itemSnaps.filter(snap => snap.exists).map(snap => {
    const data = snap.data();
    return { id: snap.id, name: data.name, price: data.price, restaurantId: data.restaurantId, options: data.options || [], available: data.status === 'active' && data.available === true };
  });
}

function voucherFrom(snap) {
  if (!snap) return null;
  if (!snap.exists) throw fail.badRequest('VOUCHER_INVALID', 'This voucher is not valid.');
  const data = snap.data();
  return { id: snap.id, ...data, expiresAt: data.expiresAt?.toDate?.() ?? data.expiresAt ?? null };
}

function restaurantForQuote(snap) {
  const data = snap.data();
  return { id: snap.id, name: data.name, deliveryFee: data.deliveryFee, status: data.status, isAcceptingOrders: data.acceptingOrders };
}

/**
 * Prices a cart without writing anything: same computeQuote as checkout, from the current Firestore menu.
 * Client-sent prices are never read. Throws the same codes as checkout (RESTAURANT_UNAVAILABLE, ITEM_UNAVAILABLE...).
 */
async function quote({ customerId = null, restaurantId, items, voucherId = null }) {
  const id = normalizeId(restaurantId, 'restaurant id');
  const requested = normalizeRequestedItems(items);
  const db = adminDb();
  const itemDocs = [...new Set(requested.map(item => item.menuItemId))].map(itemId => db.doc(`restaurants/${id}/menuItems/${itemId}`));
  const voucherDoc = voucherId == null ? null : db.doc(`vouchers/${normalizeId(voucherId, 'voucher id')}`);
  const snaps = await db.getAll(db.doc(`restaurants/${id}`), ...itemDocs, ...(voucherDoc ? [voucherDoc] : []));
  const restaurantSnap = snaps[0];
  if (!restaurantSnap.exists) throw fail.notFound('Restaurant not found.');
  return computeQuote({
    items: requested,
    menu: pricedMenu(snaps.slice(1, 1 + itemDocs.length)),
    restaurant: restaurantForQuote(restaurantSnap),
    pricing: { platformFee: config.platformFee },
    voucher: voucherFrom(voucherDoc ? snaps[snaps.length - 1] : null),
    customerId,
  });
}

/**
 * Places an order in ONE transaction, idempotent on checkoutAttempts/{attemptId}.
 * `request` is the raw checkout body; prices, names and totals in it are ignored (computed from Firestore).
 * Same attempt + same payload returns the existing order; same attempt + different payload (or another
 * customer) is a 409 CHECKOUT_ATTEMPT_MISMATCH. Nothing is written when validation fails.
 */
async function createOrder({ customerId, checkoutAttemptId, request }) {
  if (!customerId || typeof customerId !== 'string') throw fail.badRequest('INVALID_CUSTOMER', 'A customer id is required.');
  const checkout = normalizeCheckoutRequest({ ...request, checkoutAttemptId: checkoutAttemptId ?? request?.checkoutAttemptId });
  const fingerprint = checkoutFingerprint(checkout);
  const db = adminDb();
  const attemptRef = db.doc(`checkoutAttempts/${checkout.checkoutAttemptId}`);
  const newOrderRef = db.collection('orders').doc();

  const orderId = await db.runTransaction(async tx => {
    const attemptSnap = await tx.get(attemptRef);
    if (attemptSnap.exists) {
      const attempt = attemptSnap.data();
      if (attempt.uid !== customerId || attempt.fingerprint !== fingerprint) {
        throw fail.conflict('CHECKOUT_ATTEMPT_MISMATCH', 'This checkout attempt was already used for a different order. Start a new checkout.');
      }
      return attempt.orderId;
    }

    const restaurantDoc = db.doc(`restaurants/${checkout.restaurantId}`);
    const addressDoc = db.doc(`users/${customerId}/addresses/${checkout.addressId}`);
    const userDoc = db.doc(`users/${customerId}`);
    const itemDocs = [...new Set(checkout.items.map(item => item.menuItemId))]
      .map(id => db.doc(`restaurants/${checkout.restaurantId}/menuItems/${id}`));
    const voucherDoc = checkout.voucherId ? db.doc(`vouchers/${checkout.voucherId}`) : null;
    const snaps = await tx.getAll(restaurantDoc, addressDoc, userDoc, ...itemDocs, ...(voucherDoc ? [voucherDoc] : []));
    const [restaurantSnap, addressSnap, userSnap] = snaps;
    const itemSnaps = snaps.slice(3, 3 + itemDocs.length);
    const voucherSnap = voucherDoc ? snaps[snaps.length - 1] : null;

    if (!restaurantSnap.exists) throw fail.notFound('Restaurant not found.');
    if (!addressSnap.exists) throw fail.badRequest('INVALID_ADDRESS', 'Choose a valid delivery address.');
    const restaurant = restaurantSnap.data();
    const address = addressSnap.data();
    const customer = userSnap.exists ? userSnap.data() : {};

    const quote = computeQuote({
      items: checkout.items,
      menu: pricedMenu(itemSnaps),
      restaurant: restaurantForQuote(restaurantSnap),
      pricing: { platformFee: config.platformFee },
      voucher: voucherFrom(voucherSnap),
      customerId,
    });

    tx.create(newOrderRef, {
      customerId,
      partnerId: restaurant.ownerId,
      restaurantId: restaurantSnap.id,
      riderId: null,
      rider: null,
      restaurantName: restaurant.name ?? null,
      restaurantAddress: restaurant.address ?? null,
      restaurantPhone: restaurant.phone ?? null,
      restaurantLocation: restaurant.location ?? null,
      customerName: customer.name ?? null,
      customerPhone: customer.phone ?? null,
      address: { id: addressSnap.id, label: address.label, address: address.address, lat: address.lat, lng: address.lng, instructions: address.instructions ?? '' },
      items: quote.items.map(line => ({ ...line, options: line.options.map(option => ({ ...option })) })),
      subtotal: quote.subtotal,
      deliveryFee: quote.deliveryFee,
      platformFee: quote.platformFee,
      discount: quote.discount,
      voucherId: quote.voucherId,
      total: quote.total,
      paymentMethod: checkout.paymentMethod,
      note: checkout.note,
      status: 'placed',
      prepMinutes: null,
      delayMinutes: 0,
      estimatedReadyAt: null,
      rejectionReason: null,
      proofPhotoUrl: null,
      checkoutAttemptId: checkout.checkoutAttemptId,
      createdAt: serverNow(),
      updatedAt: serverNow(),
    });
    tx.create(attemptRef, { uid: customerId, fingerprint, orderId: newOrderRef.id, createdAt: serverNow() });
    if (quote.voucherId) tx.update(voucherDoc, { redeemedAt: serverNow(), orderId: newOrderRef.id });
    return newOrderRef.id;
  });

  return readOrder(orderId);
}

// ------------------------------------------------------------------ status changes
function prepMinutesFrom(value) {
  const minutes = value ?? PREP_MINUTES.default;
  if (!Number.isInteger(minutes) || minutes < PREP_MINUTES.min || minutes > PREP_MINUTES.max) {
    throw fail.badRequest('INVALID_MINUTES', `Preparation time must be between ${PREP_MINUTES.min} and ${PREP_MINUTES.max} minutes.`);
  }
  return minutes;
}

function shortText(value, label, max) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > max) throw fail.badRequest('INVALID_TEXT', `${label} must be text of at most ${max} characters.`);
  return value.trim() || null;
}

/**
 * Moves an order to `to` as `actor` ({ role, id }) in one transaction, validated by core validateTransition.
 * Extras: partner->preparing `prepMinutes`; partner->rejected `reason`; rider->picked_up `pickupCode` (verified
 * against the secret); rider->delivered `proofPhotoUrl`. Returns the updated order.
 * Side effects in the same transaction: delivery awards the customer reward points exactly once
 * (rewardLedger/delivery_{orderId}); cancelled/rejected frees a voucher that the order had redeemed.
 */
async function transitionOrder({ orderId, actor, to, prepMinutes, reason, pickupCode, proofPhotoUrl }) {
  const ref = orderRef(orderId);
  await adminDb().runTransaction(async tx => {
    const [snap, secretSnap, rewardSnap] = await tx.getAll(ref, pickupRef(ref.id), rewards.ledgerRef('delivery', ref.id));
    if (!snap.exists) throw fail.notFound('Order not found.');
    const order = snap.data();
    assertOk(validateTransition({ order, actor, to }));

    // A voucher spent on an order that never happens goes back to the customer.
    const releasedVoucher = (to === 'cancelled' || to === 'rejected') && order.voucherId
      ? await tx.get(adminDb().doc(`vouchers/${order.voucherId}`))
      : null;

    const changes = { status: to, updatedAt: serverNow(), [STATUS_STAMP[to]]: serverNow() };
    if (to === 'preparing') {
      const minutes = prepMinutesFrom(prepMinutes);
      changes.prepMinutes = minutes;
      changes.estimatedReadyAt = minutesFromNow(minutes);
    } else if (to === 'rejected') {
      changes.rejectionReason = shortText(reason, 'The reason', 200);
    } else if (to === 'picked_up') {
      if (!verifyPickupCode(secretSnap.data()?.pickupCode, pickupCode)) throw fail.badRequest('PICKUP_CODE_INVALID', 'The pickup code is incorrect.');
    } else if (to === 'delivered') {
      changes.proofPhotoUrl = shortText(proofPhotoUrl, 'The proof photo', 500);
      rewards.awardInTransaction(tx, { ledgerSnap: rewardSnap, kind: 'delivery', userId: order.customerId, orderId: ref.id, now: serverNow() });
    }
    if (releasedVoucher?.exists && releasedVoucher.data().orderId === ref.id) {
      tx.update(releasedVoucher.ref, { redeemedAt: FieldValue.delete(), orderId: FieldValue.delete() });
    }
    tx.update(ref, changes);
  });
  return readOrder(ref.id);
}

// Partner adds minutes to a preparing/ready order; status does not change.
async function delayOrder({ orderId, actor, minutes }) {
  const ref = orderRef(orderId);
  await adminDb().runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw fail.notFound('Order not found.');
    const order = snap.data();
    assertOk(validateDelay({ order, actor, minutes }));
    const changes = { delayMinutes: FieldValue.increment(minutes), updatedAt: serverNow() };
    if (order.estimatedReadyAt) changes.estimatedReadyAt = Timestamp.fromMillis(order.estimatedReadyAt.toMillis() + minutes * 60000);
    tx.update(ref, changes);
  });
  return readOrder(ref.id);
}

/**
 * Atomic rider claim of a preparing/ready, unassigned order (core validateRiderAssignment). Only one of several
 * concurrent riders commits; the others get 409 NOT_WAITING_FOR_RIDER. The rider must be approved
 * (403 RIDER_NOT_APPROVED) and may hold one active order at a time (409 RIDER_BUSY). Generates the pickup secret.
 */
async function acceptDelivery({ orderId, riderId }) {
  const db = adminDb();
  const ref = orderRef(orderId);
  await db.runTransaction(async tx => {
    const [orderSnap, profileSnap, userSnap] = await tx.getAll(ref, db.doc(`riderProfiles/${riderId}`), db.doc(`users/${riderId}`));
    if (!orderSnap.exists) throw fail.notFound('Order not found.');
    const profile = profileSnap.data();
    if (!profile || profile.approved !== true) throw fail.forbidden('RIDER_NOT_APPROVED', 'Your rider account is still being activated.');
    assertOk(validateRiderAssignment({ order: orderSnap.data(), actor: { role: 'rider', id: riderId } }));

    const busy = await tx.get(db.collection('orders').where('riderId', '==', riderId).where('status', 'in', ACTIVE_RIDER_STATUSES).limit(1));
    if (!busy.empty) throw fail.conflict('RIDER_BUSY', 'Finish your current delivery before accepting another.');

    const user = userSnap.data() || {};
    tx.update(ref, {
      riderId,
      rider: { id: riderId, name: user.name ?? null, phone: user.phone ?? null, vehicle: profile.vehicle ?? null },
      assignedAt: serverNow(),
      updatedAt: serverNow(),
    });
    tx.set(pickupRef(ref.id), { orderId: ref.id, riderId, pickupCode: String(randomInt(0, 10000)).padStart(4, '0'), createdAt: serverNow() });
  }, { maxAttempts: 10 });
  return readOrder(ref.id);
}

// The restaurant shows the pickup code; the rider types it in. Unassigned orders have none yet (null).
async function getPickupCode({ orderId, actor }) {
  const order = await readOrder(orderId);
  if (actor?.role !== 'partner' || order.partnerId !== actor.id) throw fail.forbidden('FORBIDDEN', 'Only the restaurant can see the pickup code.');
  const secret = (await pickupRef(order.id).get()).data();
  return { pickupCode: secret?.pickupCode ?? null };
}

// ------------------------------------------------------------------ reads scoped to the actor
async function getOrder({ orderId, actor }) {
  const order = await readOrder(orderId);
  assertParticipant(order, actor);
  return order;
}

async function listOrders({ actor, limit = 50 }) {
  const field = PARTICIPANT_FIELD[actor?.role];
  if (!field || !actor.id) throw fail.forbidden('FORBIDDEN', 'You cannot list orders.');
  const snap = await adminDb().collection('orders').where(field, '==', actor.id).orderBy('createdAt', 'desc').limit(limit).get();
  return snap.docs.map(fromSnap);
}

async function getActiveOrderForRider(riderId) {
  const snap = await adminDb().collection('orders').where('riderId', '==', riderId).where('status', 'in', ACTIVE_RIDER_STATUSES).limit(10).get();
  const orders = snap.docs.map(fromSnap).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return orders[0] || null;
}

// Dashboard numbers for one restaurant owner. "Today" is the server's calendar day.
async function partnerStats({ partnerId, now = new Date() }) {
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const orders = adminDb().collection('orders');
  const [open, delivered] = await Promise.all([
    orders.where('partnerId', '==', partnerId).where('status', 'in', ['placed', 'preparing', 'ready', 'picked_up']).get(),
    orders.where('partnerId', '==', partnerId).where('status', '==', 'delivered').orderBy('createdAt', 'desc').limit(500).get(),
  ]);
  const today = delivered.docs.filter(doc => (doc.get('deliveredAt')?.toMillis() ?? 0) >= startOfDay.getTime());
  return {
    newOrders: open.docs.filter(doc => doc.get('status') === 'placed').length,
    activeOrders: open.size,
    deliveredToday: today.length,
    revenueToday: today.reduce((sum, doc) => sum + (doc.get('total') || 0), 0),
  };
}

// Last position the rider reported for this order (null before the first ping). Callers check order access first.
async function getDeliveryLocation(orderId) {
  return fromSnap(await adminDb().doc(`deliveryLocations/${normalizeId(orderId, 'order id')}`).get());
}

// What an unassigned rider may see: pickup/drop-off summary only, never customer name, phone or address text.
async function listOpenDeliveries({ limit = 20 } = {}) {
  const snap = await adminDb().collection('orders')
    .where('riderId', '==', null).where('status', 'in', OPEN_DELIVERY_STATUSES).orderBy('createdAt', 'desc').limit(limit).get();
  return snap.docs.map(fromSnap).map(order => ({
    id: order.id,
    status: order.status,
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    restaurantAddress: order.restaurantAddress,
    restaurantLocation: order.restaurantLocation,
    destination: { location: { lat: order.address.lat, lng: order.address.lng } },
    deliveryFee: order.deliveryFee,
    createdAt: order.createdAt,
  }));
}

module.exports = {
  quote, createOrder, transitionOrder, delayOrder, acceptDelivery, getPickupCode,
  getOrder, listOrders, getActiveOrderForRider, listOpenDeliveries, partnerStats, getDeliveryLocation,
};
