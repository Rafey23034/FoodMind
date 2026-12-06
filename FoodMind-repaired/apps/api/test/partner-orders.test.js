const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { EMULATOR_SKIP, startApi, signUp, seedVenue, seedApprovedRider, deliverOrder, checkoutBody } = require('./helpers/order-emulator');

// Restaurant partner routes against the Auth + Firestore emulators (skipped when they are not running):
//   npx firebase emulators:exec --only auth,firestore --project foodmind-d01fc "node --test apps/api/test/partner-orders.test.js"
describe('partner order routes (emulators)', { skip: EMULATOR_SKIP }, () => {
  async function setup(t) {
    const call = await startApi(t);
    const customer = await signUp(call, 'customer', 'Cara Customer');
    const partner = await signUp(call, 'partner', 'Pat Partner');
    const w = await seedVenue({ partner, customer });
    const place = async over => (await call('/orders', { method: 'POST', token: customer.token, body: checkoutBody(w, over) })).json.order;
    const act = (user, path, body) => call(path, { method: 'POST', token: user.token, body });
    return { call, customer, partner, w, place, act };
  }

  // Replaces require('../repos/dispatch') for one test, whether or not that module exists yet.
  function stubDispatch(t, stub) {
    const load = Module._load;
    Module._load = function stubbed(request, ...rest) {
      return request === '../repos/dispatch' ? stub : load.call(this, request, ...rest);
    };
    t.after(() => { Module._load = load; });
  }

  it('is for partners only', async t => {
    const { call, customer } = await setup(t);
    assert.equal((await call('/partner/dashboard')).status, 401);
    assert.equal((await call('/partner/dashboard', { token: customer.token })).status, 403);
    assert.equal((await call('/partner/orders', { token: customer.token })).status, 403);
  });

  it('shows the restaurant and live counts on the dashboard', async t => {
    const { call, customer, partner, place, w, act } = await setup(t);
    const rider = await seedApprovedRider(call);
    let dashboard = (await call('/partner/dashboard', { token: partner.token })).json;
    assert.equal(dashboard.restaurant.id, w.restaurantId);
    assert.equal(dashboard.restaurant.isAcceptingOrders, true);
    assert.equal(dashboard.restaurant.address_line, 'Fictional Plaza');
    assert.deepEqual(dashboard.stats, { newOrders: 0, activeOrders: 0, deliveredToday: 0, revenueToday: 0 });

    const first = await place();
    const second = await place();
    await act(customer, `/orders/${second.id}/cancel`);
    await place();
    dashboard = (await call('/partner/dashboard', { token: partner.token })).json;
    assert.deepEqual(dashboard.stats, { newOrders: 2, activeOrders: 2, deliveredToday: 0, revenueToday: 0 });

    const delivered = await deliverOrder(call, { partner, rider, orderId: first.id });
    dashboard = (await call('/partner/dashboard', { token: partner.token })).json;
    assert.deepEqual(dashboard.stats, { newOrders: 1, activeOrders: 1, deliveredToday: 1, revenueToday: delivered.total });

    const stranger = await signUp(call, 'partner', 'No Restaurant');
    assert.equal((await call('/partner/dashboard', { token: stranger.token })).status, 404);
  });

  it('lists only this partner\'s orders and refuses other partners', async t => {
    const { call, partner, place, act } = await setup(t);
    const other = await signUp(call, 'partner', 'Other Partner');
    const order = await place();
    const list = (await call('/partner/orders', { token: partner.token })).json.orders;
    assert.deepEqual(list.map(item => item.id), [order.id]);
    assert.equal(list[0].customerName, 'Cara Customer');
    assert.equal(list[0].customerEmail, null);
    assert.equal((await call('/partner/orders', { token: other.token })).json.orders.length, 0);
    assert.equal((await call(`/partner/orders/${order.id}`, { token: partner.token })).json.order.id, order.id);
    assert.equal((await call(`/partner/orders/${order.id}`, { token: other.token })).status, 403);
    assert.equal((await act(other, `/partner/orders/${order.id}/accept`, { prepMinutes: 20 })).status, 403);
    assert.equal((await call('/partner/orders/missing', { token: partner.token })).status, 404);
  });

  it('accepts with a preparation time, once', async t => {
    const { call, customer, partner, place, act } = await setup(t);
    const order = await place();
    const accepted = await act(partner, `/partner/orders/${order.id}/accept`, { prepMinutes: 25 });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.json.order.dbStatus, 'preparing');
    assert.equal(accepted.json.order.prepMinutes, 25);
    const minutesAway = (new Date(accepted.json.order.estimatedReadyAt).getTime() - Date.now()) / 60000;
    assert.ok(minutesAway > 24 && minutesAway <= 25, `estimatedReadyAt is ${minutesAway} minutes away`);
    assert.equal((await act(partner, `/partner/orders/${order.id}/accept`, { prepMinutes: 25 })).status, 409);
    assert.equal((await act(partner, `/partner/orders/${order.id}/reject`, {})).status, 409);
    assert.equal((await call(`/orders/${order.id}`, { token: customer.token })).json.order.status, 'Preparing');

    const defaulted = await act(partner, `/partner/orders/${(await place()).id}/accept`, {});
    assert.equal(defaulted.json.order.prepMinutes, 20);
    assert.equal((await act(partner, `/partner/orders/${(await place()).id}/accept`, { prepMinutes: 2 })).status, 400);
  });

  it('rejects with a reason the customer can read', async t => {
    const { call, customer, partner, place, act } = await setup(t);
    const order = await place();
    const rejected = await act(partner, `/partner/orders/${order.id}/reject`, { reason: 'Out of pasta' });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.json.order.dbStatus, 'rejected');
    assert.equal(rejected.json.order.partnerStage, 'rejected');
    const seen = (await call(`/orders/${order.id}`, { token: customer.token })).json.order;
    assert.equal(seen.status, 'Rejected');
    assert.equal(seen.rejectionReason, 'Out of pasta');
    assert.equal((await act(customer, `/orders/${order.id}/cancel`)).status, 409);
  });

  it('delays only a preparing or ready order and moves the estimate', async t => {
    const { partner, place, act } = await setup(t);
    const order = await place();
    assert.equal((await act(partner, `/partner/orders/${order.id}/delay`, { minutes: 10 })).status, 409);
    const accepted = (await act(partner, `/partner/orders/${order.id}/accept`, { prepMinutes: 20 })).json.order;
    const delayed = await act(partner, `/partner/orders/${order.id}/delay`, { minutes: 10 });
    assert.equal(delayed.status, 200);
    assert.equal(delayed.json.order.delayMinutes, 10);
    assert.equal(delayed.json.order.dbStatus, 'preparing');
    assert.equal(new Date(delayed.json.order.estimatedReadyAt).getTime() - new Date(accepted.estimatedReadyAt).getTime(), 600000);
    assert.equal((await act(partner, `/partner/orders/${order.id}/delay`, { minutes: 0 })).status, 400);
    assert.equal((await act(partner, `/partner/orders/${order.id}/delay`, { minutes: 500 })).status, 400);
  });

  it('marks ready only after accepting and offers the order to riders', async t => {
    const { partner, place, act } = await setup(t);
    const offered = [];
    stubDispatch(t, { offerToRiders: async order => { offered.push(order); } });
    const order = await place();
    assert.equal((await act(partner, `/partner/orders/${order.id}/ready`)).status, 409);
    assert.equal(offered.length, 0);
    await act(partner, `/partner/orders/${order.id}/accept`, { prepMinutes: 20 });
    const ready = await act(partner, `/partner/orders/${order.id}/ready`);
    assert.equal(ready.status, 200);
    assert.equal(ready.json.order.dbStatus, 'ready');
    assert.equal(ready.json.order.status, 'Preparing');
    assert.equal(ready.json.order.partnerStage, 'ready');
    assert.equal(offered.length, 1);
    assert.equal(offered[0].id, order.id);
    assert.equal(offered[0].status, 'ready');
    assert.equal((await act(partner, `/partner/orders/${order.id}/ready`)).status, 409);
    assert.equal(offered.length, 1);
  });

  it('still marks the order ready when dispatch fails or does not exist', async t => {
    const { partner, place, act } = await setup(t);
    t.mock.method(console, 'error', () => {});
    stubDispatch(t, { offerToRiders: async () => { throw new Error('dispatch down'); } });
    const failing = await place();
    await act(partner, `/partner/orders/${failing.id}/accept`, { prepMinutes: 20 });
    assert.equal((await act(partner, `/partner/orders/${failing.id}/ready`)).json.order.dbStatus, 'ready');

    stubDispatch(t, {});
    const noOffer = await place();
    await act(partner, `/partner/orders/${noOffer.id}/accept`, { prepMinutes: 20 });
    assert.equal((await act(partner, `/partner/orders/${noOffer.id}/ready`)).json.order.dbStatus, 'ready');
  });

  it('shows the pickup code to the owning partner only, once a rider is assigned', async t => {
    const { call, customer, partner, place, act } = await setup(t);
    const { acceptDelivery } = require('../src/repos/orders');
    const rider = await seedApprovedRider(call);
    const other = await signUp(call, 'partner', 'Other Partner');
    const order = await place();
    await act(partner, `/partner/orders/${order.id}/accept`, { prepMinutes: 20 });
    assert.equal((await call(`/partner/orders/${order.id}`, { token: partner.token })).json.order.pickupCode, null);

    await acceptDelivery({ orderId: order.id, riderId: rider.uid });
    const seen = (await call(`/partner/orders/${order.id}`, { token: partner.token })).json.order;
    assert.match(seen.pickupCode, /^\d{4}$/);
    assert.equal(seen.rider.id, rider.uid);
    assert.equal(seen.rider.name, 'Rider Test');
    const listed = (await call('/partner/orders', { token: partner.token })).json.orders.find(item => item.id === order.id);
    assert.equal(listed.pickupCode, seen.pickupCode);

    const asCustomer = (await call(`/orders/${order.id}`, { token: customer.token })).json.order;
    assert.equal(asCustomer.pickupCode, null);
    assert.equal(asCustomer.rider.id, rider.uid);
    assert.equal((await call(`/partner/orders/${order.id}`, { token: other.token })).status, 403);
  });

  it('turns the restaurant on and off for new orders', async t => {
    const { call, customer, partner, w, act } = await setup(t);
    const patch = isAccepting => call('/partner/restaurant/availability', { method: 'PATCH', token: partner.token, body: { isAccepting } });
    assert.equal((await patch('yes')).status, 400);
    assert.deepEqual((await patch(false)).json, { isAcceptingOrders: false });
    assert.equal((await call('/partner/dashboard', { token: partner.token })).json.restaurant.isAcceptingOrders, false);
    assert.equal((await act(customer, '/orders', checkoutBody(w))).status, 409);
    assert.deepEqual((await patch(true)).json, { isAcceptingOrders: true });
    assert.equal((await act(customer, '/orders', checkoutBody(w))).status, 201);
  });
});
