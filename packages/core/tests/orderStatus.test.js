const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ORDER_STATUS, ORDER_STATUSES, TERMINAL_STATUSES, ACTORS, TRANSITIONS,
  isTerminal, allowedNext, validateTransition, validateDelay, validateRiderAssignment,
  canonicalStatusOf, verifyPickupCode, DELAY_MINUTES, PREP_MINUTES,
} = require('../src/contracts/orderStatus.js');

const order = (status, patch = {}) => ({ id: 'o1', status, customerId: 'c1', partnerId: 'p1', riderId: null, ...patch });
const actors = { customer: { role: 'customer', id: 'c1' }, partner: { role: 'partner', id: 'p1' }, rider: { role: 'rider', id: 'r1' }, system: { role: 'system' } };
const assigned = status => order(status, { riderId: 'r1' });

test('canonical enum matches the schema ENUM and the API dbStatus values', () => {
  assert.deepEqual([...ORDER_STATUSES], ['placed', 'preparing', 'ready', 'picked_up', 'delivered', 'rejected', 'cancelled']);
  assert.deepEqual([...TERMINAL_STATUSES].sort(), ['cancelled', 'delivered', 'rejected']);
  assert.deepEqual(Object.values(ORDER_STATUS).sort(), [...ORDER_STATUSES].sort());
  assert.ok(Object.isFrozen(ORDER_STATUSES) && Object.isFrozen(TRANSITIONS));
});

test('allowed edges per actor mirror the API services and the DB trigger', () => {
  const ok = (actor, status, to, o = order(status)) => validateTransition({ order: o, actor: actors[actor], to });
  assert.equal(ok('customer', 'placed', 'cancelled').ok, true);
  assert.equal(ok('partner', 'placed', 'preparing').ok, true);
  assert.equal(ok('partner', 'placed', 'rejected').ok, true);
  assert.equal(ok('partner', 'preparing', 'ready').ok, true);
  assert.equal(ok('rider', 'ready', 'picked_up', assigned('ready')).ok, true);
  assert.equal(ok('rider', 'picked_up', 'delivered', assigned('picked_up')).ok, true);
  assert.equal(ok('system', 'placed', 'cancelled').ok, true);
  assert.equal(ok('system', 'placed', 'rejected').ok, true);
});

test('every (actor, from, to) outside the allowed table is denied', () => {
  const allowed = new Set();
  for (const [role, edges] of Object.entries(TRANSITIONS)) for (const [from, tos] of Object.entries(edges)) for (const to of tos) allowed.add(`${role}:${from}:${to}`);
  let denied = 0;
  for (const role of ACTORS) for (const from of ORDER_STATUSES) for (const to of ORDER_STATUSES) {
    const result = validateTransition({ order: assigned(from), actor: actors[role], to });
    const expected = allowed.has(`${role}:${from}:${to}`);
    assert.equal(result.ok, expected, `${role} ${from}->${to}`);
    if (!expected) { denied += 1; assert.ok(result.error.code && result.error.message && result.error.status, `${role} ${from}->${to} error shape`); }
  }
  assert.ok(denied > 100);
});

test('terminal states have no exits for anyone', () => {
  for (const status of TERMINAL_STATUSES) {
    assert.equal(isTerminal(status), true);
    for (const role of ACTORS) {
      assert.deepEqual(allowedNext(role, status), [], `${role} ${status}`);
      for (const to of ORDER_STATUSES) assert.equal(validateTransition({ order: assigned(status), actor: actors[role], to }).ok, false);
    }
  }
  for (const status of ['placed', 'preparing', 'ready', 'picked_up']) assert.equal(isTerminal(status), false);
});

test('no actor can skip steps or move backwards', () => {
  assert.equal(validateTransition({ order: order('placed'), actor: actors.partner, to: 'ready' }).ok, false);
  assert.equal(validateTransition({ order: assigned('ready'), actor: actors.rider, to: 'delivered' }).ok, false);
  assert.equal(validateTransition({ order: assigned('picked_up'), actor: actors.rider, to: 'ready' }).ok, false);
  assert.equal(validateTransition({ order: order('preparing'), actor: actors.customer, to: 'cancelled' }).ok, false);
});

test('error classes: wrong order state is 409, wrong person/role is 403, unknown status is 400', () => {
  const stale = validateTransition({ order: order('preparing'), actor: actors.partner, to: 'preparing' });
  assert.equal(stale.error.status, 409);
  const closed = validateTransition({ order: order('delivered'), actor: actors.customer, to: 'cancelled' });
  assert.equal(closed.error.status, 409);
  assert.equal(closed.error.code, 'ORDER_CLOSED');
  const role = validateTransition({ order: order('placed'), actor: actors.customer, to: 'preparing' });
  assert.equal(role.error.status, 403);
  const unknown = validateTransition({ order: order('placed'), actor: actors.partner, to: 'teleported' });
  assert.equal(unknown.error.status, 400);
  const badOrder = validateTransition({ order: order('mystery'), actor: actors.partner, to: 'preparing' });
  assert.equal(badOrder.error.status, 400);
  const noActor = validateTransition({ order: order('placed'), actor: { role: 'admin', id: 'x' }, to: 'cancelled' });
  assert.equal(noActor.error.status, 403);
  assert.equal(validateTransition({ order: order('placed'), actor: undefined, to: 'cancelled' }).ok, false);
  assert.equal(validateTransition({ order: undefined, actor: actors.customer, to: 'cancelled' }).ok, false);
});

test('ownership: only the order customer, the restaurant partner and the assigned rider may act', () => {
  assert.equal(validateTransition({ order: order('placed'), actor: { role: 'customer', id: 'c2' }, to: 'cancelled' }).error.status, 403);
  assert.equal(validateTransition({ order: order('placed'), actor: { role: 'partner', id: 'p2' }, to: 'preparing' }).error.status, 403);
  assert.equal(validateTransition({ order: assigned('ready'), actor: { role: 'rider', id: 'r2' }, to: 'picked_up' }).error.status, 403);
  assert.equal(validateTransition({ order: order('ready'), actor: actors.rider, to: 'picked_up' }).error.status, 403, 'unassigned rider');
  assert.equal(validateTransition({ order: order('placed', { customerId: undefined }), actor: { role: 'customer', id: undefined }, to: 'cancelled' }).ok, false);
  // ids compare as strings so numeric legacy ids still work
  assert.equal(validateTransition({ order: order('placed', { customerId: 5 }), actor: { role: 'customer', id: '5' }, to: 'cancelled' }).ok, true);
});

test('ownership is checked before state so strangers learn nothing about the order status', () => {
  const result = validateTransition({ order: order('delivered'), actor: { role: 'partner', id: 'p2' }, to: 'preparing' });
  assert.equal(result.error.code, 'FORBIDDEN');
});

test('delay: owning partner, preparing or ready only, 1..120 whole minutes', () => {
  assert.equal(validateDelay({ order: order('preparing'), actor: actors.partner, minutes: 5 }).ok, true);
  assert.equal(validateDelay({ order: order('ready'), actor: actors.partner, minutes: 120 }).ok, true);
  assert.equal(validateDelay({ order: order('placed'), actor: actors.partner, minutes: 5 }).error.status, 409);
  assert.equal(validateDelay({ order: order('picked_up'), actor: actors.partner, minutes: 5 }).error.status, 409);
  assert.equal(validateDelay({ order: order('preparing'), actor: actors.rider, minutes: 5 }).error.status, 403);
  assert.equal(validateDelay({ order: order('preparing'), actor: { role: 'partner', id: 'p2' }, minutes: 5 }).error.status, 403);
  for (const minutes of [0, 121, 1.5, '5', NaN, undefined]) assert.equal(validateDelay({ order: order('preparing'), actor: actors.partner, minutes }).error.status, 400, String(minutes));
  assert.deepEqual(DELAY_MINUTES, { min: 1, max: 120 });
  assert.deepEqual(PREP_MINUTES, { min: 5, max: 180, default: 20 });
});

test('rider assignment: only an unassigned preparing or ready order can take a rider', () => {
  assert.equal(validateRiderAssignment({ order: order('preparing'), actor: actors.rider }).ok, true);
  assert.equal(validateRiderAssignment({ order: order('ready'), actor: actors.rider }).ok, true);
  assert.equal(validateRiderAssignment({ order: order('placed'), actor: actors.rider }).error.status, 409);
  assert.equal(validateRiderAssignment({ order: order('picked_up', { riderId: null }), actor: actors.rider }).error.status, 409);
  assert.equal(validateRiderAssignment({ order: order('ready', { riderId: 'r9' }), actor: actors.rider }).error.status, 409);
  assert.equal(validateRiderAssignment({ order: order('ready'), actor: actors.customer }).error.status, 403);
});

test('canonicalStatusOf maps database, legacy customer and partner-stage values', () => {
  assert.equal(canonicalStatusOf({ dbStatus: 'picked_up', status: 'On the way' }), 'picked_up');
  assert.equal(canonicalStatusOf({ status: 'ready' }), 'ready');
  assert.equal(canonicalStatusOf({ status: 'Confirmed' }), 'placed');
  assert.equal(canonicalStatusOf({ status: 'Preparing', partnerStage: 'preparing' }), 'preparing');
  assert.equal(canonicalStatusOf({ status: 'Preparing', partnerStage: 'ready' }), 'ready');
  assert.equal(canonicalStatusOf({ status: 'On the way' }), 'picked_up');
  assert.equal(canonicalStatusOf({ status: 'Delivered' }), 'delivered');
  assert.equal(canonicalStatusOf({ status: 'Rejected' }), 'rejected');
  assert.equal(canonicalStatusOf({ status: 'Cancelled' }), 'cancelled');
  assert.equal(canonicalStatusOf({ status: 'picked-up' }), 'picked_up');
  assert.equal(canonicalStatusOf({ status: 'whatever' }), null);
  assert.equal(canonicalStatusOf(null), null);
});

test('verifyPickupCode trims, compares as strings and never accepts an empty secret', () => {
  assert.equal(verifyPickupCode('0420', ' 0420 '), true);
  assert.equal(verifyPickupCode(420, '420'), true);
  assert.equal(verifyPickupCode('0420', '0421'), false);
  assert.equal(verifyPickupCode(null, ''), false);
  assert.equal(verifyPickupCode('', ''), false);
  assert.equal(verifyPickupCode('0420', undefined), false);
});
