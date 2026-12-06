const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { adminDb } = require('../firebase');
const { fail, fromSnap } = require('./common');

// One ledger document per (kind, order) with a deterministic id, so a retry or a second code path can never
// award the same event twice. The balance is the sum of the user's ledger (rewardLedger is readable by its
// owner and writable only here; see firestore.rules).
const POINTS = Object.freeze({ delivery: 20, review: 20 });
const LABELS = Object.freeze({ delivery: 'Completed order', review: 'Order review' });
const VOUCHER_COST = 100;
const VOUCHER_VALUE = 100;
const VOUCHER_DAYS = 30;

const ledgerRef = (kind, orderId) => adminDb().doc(`rewardLedger/${kind}_${orderId}`);

/**
 * Call inside a transaction AFTER all reads. `ledgerSnap` is the snapshot of ledgerRef(kind, orderId), read
 * earlier in the same transaction. Returns true when points were added, false when already awarded.
 */
function awardInTransaction(tx, { ledgerSnap, kind, userId, orderId, now }) {
  if (ledgerSnap.exists) return false;
  tx.create(ledgerSnap.ref, {
    userId,
    orderId,
    kind,
    points: POINTS[kind],
    label: `${LABELS[kind]} #${String(orderId).slice(-6)}`,
    createdAt: now,
  });
  return true;
}

async function getSummary({ userId, limit = 50 }) {
  const snap = await adminDb().collection('rewardLedger').where('userId', '==', userId).orderBy('createdAt', 'desc').limit(500).get();
  const entries = snap.docs.map(fromSnap);
  return { points: entries.reduce((sum, entry) => sum + (entry.points || 0), 0), history: entries.slice(0, limit) };
}

// Spends VOUCHER_COST points on a Rs. VOUCHER_VALUE voucher in one transaction: the balance is read from the ledger, so two
// simultaneous requests cannot spend the same points. The ledger entry id is tied to the voucher, never reused.
async function redeemVoucher({ userId, now = new Date() }) {
  const db = adminDb();
  const voucherRef = db.collection('vouchers').doc();
  return db.runTransaction(async tx => {
    const ledger = await tx.get(db.collection('rewardLedger').where('userId', '==', userId));
    const balance = ledger.docs.reduce((sum, entry) => sum + (entry.get('points') || 0), 0);
    if (balance < VOUCHER_COST) throw fail.conflict('INSUFFICIENT_POINTS', `You need ${VOUCHER_COST} points to redeem a voucher.`);
    const expiresAt = new Date(now.getTime() + VOUCHER_DAYS * 24 * 60 * 60 * 1000);
    const label = `Rs. ${VOUCHER_VALUE} voucher`;
    tx.create(voucherRef, { ownerId: userId, value: VOUCHER_VALUE, label, createdAt: FieldValue.serverTimestamp(), expiresAt: Timestamp.fromDate(expiresAt) });
    tx.create(db.doc(`rewardLedger/redeem_${voucherRef.id}`), { userId, orderId: null, kind: 'redeem', points: -VOUCHER_COST, label: `Redeemed ${label}`, createdAt: FieldValue.serverTimestamp() });
    return { id: voucherRef.id, value: VOUCHER_VALUE, label, expiresAt: expiresAt.toISOString() };
  });
}

// The customer's vouchers that can still be used: not spent on an order and not expired.
async function listVouchers({ userId, now = new Date() }) {
  const snap = await adminDb().collection('vouchers').where('ownerId', '==', userId).get();
  return snap.docs.map(fromSnap)
    .filter(voucher => !voucher.redeemedAt && !voucher.orderId && (!voucher.expiresAt || Date.parse(voucher.expiresAt) > now.getTime()))
    .map(({ id, value, label, expiresAt }) => ({ id, value, label, expiresAt: expiresAt ?? null }))
    .sort((a, b) => String(a.expiresAt).localeCompare(String(b.expiresAt)));
}

module.exports = { POINTS, VOUCHER_COST, VOUCHER_VALUE, ledgerRef, awardInTransaction, getSummary, redeemVoucher, listVouchers };
