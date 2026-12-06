const { badRequest, forbidden, conflict, toResult } = require('./errors.js');

// Canonical statuses = the database ENUM / API `dbStatus` values. Customer labels and partner stages
// in the older client code map onto these (see canonicalStatusOf).
const ORDER_STATUS = Object.freeze({
  PLACED: 'placed',
  PREPARING: 'preparing',
  READY: 'ready',
  PICKED_UP: 'picked_up',
  DELIVERED: 'delivered',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
});
const ORDER_STATUSES = Object.freeze(Object.values(ORDER_STATUS));
const TERMINAL_STATUSES = Object.freeze([ORDER_STATUS.DELIVERED, ORDER_STATUS.REJECTED, ORDER_STATUS.CANCELLED]);
const ACTORS = Object.freeze(['customer', 'partner', 'rider', 'system']);

const freezeDeep = value => {
  Object.values(value).forEach(inner => { if (inner && typeof inner === 'object') freezeDeep(inner); });
  return Object.freeze(value);
};

// actor -> from -> allowed next statuses. Customer/partner/rider rows are the API services and the
// trg_orders_before_update trigger. `system` (e.g. a timeout sweeper) is new: it may only close an order
// nobody has accepted yet.
const TRANSITIONS = freezeDeep({
  customer: { placed: ['cancelled'] },
  partner: { placed: ['preparing', 'rejected'], preparing: ['ready'] },
  rider: { ready: ['picked_up'], picked_up: ['delivered'] },
  system: { placed: ['cancelled', 'rejected'] },
});

const DELAY_MINUTES = Object.freeze({ min: 1, max: 120 });
const PREP_MINUTES = Object.freeze({ min: 5, max: 180, default: 20 });
const DELAYABLE_STATUSES = Object.freeze([ORDER_STATUS.PREPARING, ORDER_STATUS.READY]);

const isStatus = value => ORDER_STATUSES.includes(value);
const isTerminal = status => TERMINAL_STATUSES.includes(status);
const allowedNext = (role, status) => [...(TRANSITIONS[role]?.[status] || [])];
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

const CUSTOMER_LABEL_TO_STATUS = { Confirmed: 'placed', Preparing: 'preparing', 'On the way': 'picked_up', Delivered: 'delivered', Rejected: 'rejected', Cancelled: 'cancelled' };

function canonicalStatusOf(order) {
  if (!order || typeof order !== 'object') return null;
  if (isStatus(order.dbStatus)) return order.dbStatus;
  const status = typeof order.status === 'string' ? order.status.trim() : order.status;
  if (isStatus(status)) return status;
  if (status === 'picked-up') return ORDER_STATUS.PICKED_UP;
  if (status === 'Preparing' && order.partnerStage === 'ready') return ORDER_STATUS.READY;
  return CUSTOMER_LABEL_TO_STATUS[status] ?? null;
}

// Does this actor own the order? Strangers are forbidden regardless of the order's state.
function isParticipant(order, actor) {
  if (actor.role === 'customer') return sameId(order.customerId, actor.id);
  if (actor.role === 'partner') return sameId(order.partnerId, actor.id);
  if (actor.role === 'rider') return sameId(order.riderId, actor.id);
  return actor.role === 'system';
}

function readContext(order, actor) {
  if (!order || typeof order !== 'object') throw badRequest('INVALID_ORDER', 'Order not found.');
  const status = canonicalStatusOf(order);
  if (!status) throw badRequest('INVALID_STATUS', 'This order has an unknown status.');
  if (!actor || !ACTORS.includes(actor.role)) throw forbidden();
  return status;
}

/**
 * Pure check that `actor` ({ role, id }) may move `order` ({ status|dbStatus, customerId, partnerId, riderId })
 * to `to`. Checks run in this order so a stranger never learns the order's state: unknown status (400),
 * role can never reach `to` (403), not a participant (403), terminal (409), edge not allowed from here (409).
 * The caller must still apply the change atomically (compare-and-set on the current status).
 */
function validateTransition({ order, actor, to } = {}) {
  try {
    const from = readContext(order, actor);
    if (!isStatus(to)) throw badRequest('INVALID_STATUS', 'Unknown order status.');
    const reachable = Object.values(TRANSITIONS[actor.role]).some(targets => targets.includes(to));
    if (!reachable) throw forbidden(`A ${actor.role} cannot move an order to ${to}.`);
    if (!isParticipant(order, actor)) throw forbidden('You cannot change this order.');
    if (isTerminal(from)) throw conflict('ORDER_CLOSED', 'This order is already closed.');
    if (!allowedNext(actor.role, from).includes(to)) throw conflict('INVALID_TRANSITION', `This order cannot go from ${from} to ${to}.`);
    return { ok: true, from, to };
  } catch (error) {
    if (error.code) return toResult(error);
    throw error;
  }
}

// Delay does not change status; mirrors apps/api/src/services/partners.js delay.
function validateDelay({ order, actor, minutes } = {}) {
  try {
    const from = readContext(order, actor);
    if (actor.role !== 'partner' || !isParticipant(order, actor)) throw forbidden('This order belongs to another restaurant.');
    if (!DELAYABLE_STATUSES.includes(from)) throw conflict('INVALID_TRANSITION', 'Only a preparing or ready order can be delayed.');
    if (!Number.isInteger(minutes) || minutes < DELAY_MINUTES.min || minutes > DELAY_MINUTES.max) {
      throw badRequest('INVALID_MINUTES', `Delay must be between ${DELAY_MINUTES.min} and ${DELAY_MINUTES.max} minutes.`);
    }
    return { ok: true };
  } catch (error) {
    if (error.code) return toResult(error);
    throw error;
  }
}

// Accepting an offer assigns a rider without changing status: same rule as the DB trigger
// (rider_id IS NULL AND status IN ('preparing','ready')). The write itself must be atomic.
function validateRiderAssignment({ order, actor } = {}) {
  try {
    const from = readContext(order, actor);
    if (actor.role !== 'rider') throw forbidden('Only riders can accept deliveries.');
    if (!DELAYABLE_STATUSES.includes(from) || order.riderId != null) {
      throw conflict('NOT_WAITING_FOR_RIDER', 'This order is no longer waiting for a rider.');
    }
    return { ok: true };
  } catch (error) {
    if (error.code) return toResult(error);
    throw error;
  }
}

// Pickup code is a secret compared on the server only; an empty stored code never matches.
function verifyPickupCode(expected, given) {
  if (expected == null || given == null) return false;
  const secret = String(expected).trim();
  return secret !== '' && secret === String(given).trim();
}

module.exports = {
  ORDER_STATUS, ORDER_STATUSES, TERMINAL_STATUSES, ACTORS, TRANSITIONS, DELAY_MINUTES, PREP_MINUTES,
  isTerminal, allowedNext, canonicalStatusOf, validateTransition, validateDelay, validateRiderAssignment, verifyPickupCode,
};
