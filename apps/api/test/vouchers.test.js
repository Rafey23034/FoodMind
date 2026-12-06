const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { EMULATOR_SKIP, startApi, signUp, seedVenue, checkoutBody } = require('./helpers/order-emulator');

// Reward vouchers against the Auth + Firestore emulators: redeem points, list, apply at quote/checkout, release on cancel.
describe('reward vouchers (emulators)', { skip: EMULATOR_SKIP }, () => {
  async function setup(t) {
    const call = await startApi(t);
    const customer = await signUp(call, 'customer', 'Vera Voucher');
    const partner = await signUp(call, 'partner', 'Pat Partner');
    const w = await seedVenue({ partner, customer });
    const { adminDb } = require('../src/firebase');
    const give = points => adminDb().doc(`rewardLedger/test_${customer.uid}_${points}`).set({ userId: customer.uid, orderId: null, kind: 'delivery', points, label: 'Test points', createdAt: new Date() });
    return { call, customer, partner, w, give };
  }
  const post = (call, user, path, body) => call(path, { method: 'POST', token: user.token, body });

  it('is for signed-in customers only and refuses to redeem without enough points', async t => {
    const { call, customer, partner } = await setup(t);
    assert.equal((await call('/account/vouchers')).status, 401);
    assert.equal((await call('/account/vouchers', { token: partner.token })).status, 403);
    const refused = await post(call, customer, '/account/vouchers');
    assert.equal(refused.status, 409);
    assert.equal(refused.json.code, 'INSUFFICIENT_POINTS');
    assert.deepEqual((await call('/account/vouchers', { token: customer.token })).json.vouchers, []);
  });

  it('spends 100 points once per voucher, lists it, discounts the quote and the order, and a cancel gives it back', async t => {
    const { call, customer, w, give } = await setup(t);
    await give(100);
    const redeemed = await post(call, customer, '/account/vouchers');
    assert.equal(redeemed.status, 201);
    assert.equal(redeemed.json.voucher.value, 100);
    assert.equal((await call('/account/rewards', { token: customer.token })).json.points, 0);
    assert.equal((await post(call, customer, '/account/vouchers')).json.code, 'INSUFFICIENT_POINTS', 'the points were spent');

    const listed = (await call('/account/vouchers', { token: customer.token })).json.vouchers;
    assert.deepEqual(listed.map(voucher => voucher.id), [redeemed.json.voucher.id]);
    const voucherId = redeemed.json.voucher.id;

    const base = (await post(call, customer, '/orders/quote', { restaurantId: w.restaurantId, items: [{ menuItemId: w.pasta, quantity: 1 }] })).json.quote;
    const discounted = (await post(call, customer, '/orders/quote', { restaurantId: w.restaurantId, items: [{ menuItemId: w.pasta, quantity: 1 }], voucherId })).json.quote;
    assert.equal(discounted.discount, 100);
    assert.equal(discounted.total, base.total - 100);

    const order = (await post(call, customer, '/orders', { ...checkoutBody(w), voucherId })).json.order;
    assert.equal(order.voucherId, voucherId);
    assert.equal(order.discountAmount, 100);
    assert.deepEqual((await call('/account/vouchers', { token: customer.token })).json.vouchers, [], 'a spent voucher is no longer offered');
    const reused = await post(call, customer, '/orders/quote', { restaurantId: w.restaurantId, items: [{ menuItemId: w.pasta }], voucherId });
    assert.equal(reused.status, 409);
    assert.equal(reused.json.code, 'VOUCHER_USED');

    assert.equal((await post(call, customer, `/orders/${order.id}/cancel`)).status, 200);
    assert.deepEqual((await call('/account/vouchers', { token: customer.token })).json.vouchers.map(voucher => voucher.id), [voucherId]);
  });

  it('never applies another customer\'s voucher', async t => {
    const { call, customer, w, give } = await setup(t);
    await give(100);
    const { voucher } = (await post(call, customer, '/account/vouchers')).json;
    const other = await signUp(call, 'customer', 'Olga Other');
    const rejected = await post(call, other, '/orders/quote', { restaurantId: w.restaurantId, items: [{ menuItemId: w.pasta }], voucherId: voucher.id });
    assert.equal(rejected.status, 400);
    assert.equal(rejected.json.code, 'VOUCHER_INVALID');
    assert.deepEqual((await call('/account/vouchers', { token: other.token })).json.vouchers, []);
  });
});
