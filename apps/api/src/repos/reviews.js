const { FieldValue } = require('firebase-admin/firestore');
const { normalizeId } = require('@foodmind/core/src/contracts');
const { adminDb } = require('../firebase');
const { fail, fromSnap } = require('./common');
const rewards = require('./rewards');

// One review per delivered order; the document id is the order id, so a second review cannot exist.
// The restaurant (and rider) rating aggregates are updated in the same transaction. reviews/* is server-only;
// the author and the restaurant owner may read it (firestore.rules).
const reviewRef = orderId => adminDb().doc(`reviews/${orderId}`);
const roundRating = value => Math.round(value * 100) / 100;

function rating(value, label, { optional = false } = {}) {
  if ((value === undefined || value === null) && optional) return null;
  if (!Number.isInteger(value) || value < 1 || value > 5) throw fail.badRequest('INVALID_RATING', `${label} must be a whole number from 1 to 5.`);
  return value;
}

function commentFrom(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > 1000) throw fail.badRequest('INVALID_COMMENT', 'The comment must be text of at most 1000 characters.');
  return value.trim() || null;
}

// New aggregate for a rating added (previous = null) or changed. `ratingSum` is kept next to the average so
// repeated edits never drift through rounding; documents without it fall back to average * count.
function aggregate(doc, next, previous) {
  const count = Number.isInteger(doc.ratingCount) ? doc.ratingCount : 0;
  const sum = typeof doc.ratingSum === 'number' ? doc.ratingSum : (doc.ratingAverage || 0) * count;
  const newCount = previous == null ? count + 1 : count;
  const newSum = sum + next - (previous ?? 0);
  return { ratingCount: newCount, ratingSum: newSum, ratingAverage: roundRating(newSum / newCount) };
}

/**
 * Creates (mode 'create': 409 REVIEW_EXISTS if there is one) or edits (mode 'edit': 404 REVIEW_NOT_FOUND) the
 * customer's review of a delivered order. Returns the stored review. A rider rating is ignored when no rider
 * delivered the order. The first review also earns reward points, once.
 */
async function saveReview({ customerId, orderId, mode, restaurantRating, riderRating, comment }) {
  const id = normalizeId(orderId, 'order id');
  const stars = rating(restaurantRating, 'The restaurant rating');
  const riderStars = rating(riderRating, 'The rider rating', { optional: true });
  const text = commentFrom(comment);
  const db = adminDb();

  await db.runTransaction(async tx => {
    const orderSnap = await tx.get(db.doc(`orders/${id}`));
    if (!orderSnap.exists) throw fail.notFound('Order not found.');
    const order = orderSnap.data();
    if (order.customerId !== customerId) throw fail.forbidden('FORBIDDEN', 'You cannot review this order.');
    if (order.status !== 'delivered') throw fail.conflict('NOT_DELIVERED', 'You can review an order after delivery.');

    const riderDoc = order.riderId ? db.doc(`riderProfiles/${order.riderId}`) : null;
    const [existing, restaurantSnap, rewardSnap, ...riderSnaps] = await tx.getAll(
      reviewRef(id), db.doc(`restaurants/${order.restaurantId}`), rewards.ledgerRef('review', id), ...(riderDoc ? [riderDoc] : []),
    );
    if (mode === 'create' && existing.exists) throw fail.conflict('REVIEW_EXISTS', 'This order has already been reviewed.');
    if (mode === 'edit' && !existing.exists) throw fail.notFound('There is no review to edit.', 'REVIEW_NOT_FOUND');

    const before = existing.data() || {};
    const rated = order.riderId ? (riderStars ?? before.riderRating ?? null) : null;
    const now = FieldValue.serverTimestamp();
    tx.set(reviewRef(id), {
      orderId: id, customerId, partnerId: order.partnerId, restaurantId: order.restaurantId, riderId: order.riderId ?? null,
      rating: stars, restaurantRating: stars, riderRating: rated, comment: text,
      createdAt: before.createdAt ?? now, updatedAt: now,
    });
    // Not touching the order's updatedAt: it doubles as the delivery completion time in the rider history.
    if (!existing.exists) tx.update(orderSnap.ref, { reviewed: true, reviewedAt: now });

    if (restaurantSnap.exists) {
      tx.update(restaurantSnap.ref, { ...aggregate(restaurantSnap.data(), stars, before.restaurantRating), updatedAt: now });
    }
    const riderSnap = riderSnaps[0];
    if (rated != null && riderSnap?.exists) {
      tx.update(riderSnap.ref, aggregate(riderSnap.data(), rated, before.riderRating));
    }
    rewards.awardInTransaction(tx, { ledgerSnap: rewardSnap, kind: 'review', userId: customerId, orderId: id, now });
  });

  return getReview({ orderId: id, customerId });
}

// The author's review of an order, or null.
async function getReview({ orderId, customerId }) {
  const review = fromSnap(await reviewRef(normalizeId(orderId, 'order id')).get());
  return review && review.customerId === customerId ? review : null;
}

module.exports = { saveReview, getReview };
