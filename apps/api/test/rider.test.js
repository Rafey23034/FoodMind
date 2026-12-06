const { after, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SKIP, uniqueSpot, near, startApi, signUp, newRider, worldAt, placeOrder } = require('./rider-helpers');

process.env.RIDER_LOCATION_MIN_INTERVAL_MS = '0';
if (!SKIP) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foodmind-rider-proof-'));
  process.env.UPLOAD_DIR = dir;
  after(() => fs.rmSync(dir, { recursive: true, force: true }));
}

describe('rider routes (Auth + Firestore emulators)', { skip: SKIP }, () => {
  const { adminDb } = require('../src/firebase');
  const orders = require('../src/repos/orders');
  const dispatch = require('../src/repos/dispatch');

  async function setup(t, { spot = uniqueSpot() } = {}) {
    const { base, call } = await startApi(t);
    const { w, partner } = await worldAt(spot);
    return { base, call, spot, w, partner };
  }
  const as = user => ({ token: user.token });
  const ping = (call, rider, point, extra = {}) => call('/rider/location', { method: 'POST', token: rider.token, body: { lat: point.lat, lng: point.lng, ...extra } });
  const goOnline = async (call, rider, point) => {
    assert.equal((await call('/rider/online', { method: 'PATCH', token: rider.token, body: { isOnline: true } })).status, 200);
    assert.equal((await ping(call, rider, point)).status, 200);
  };

  describe('access control', () => {
    it('needs a signed-in rider', async t => {
      const { call } = await setup(t);
      assert.equal((await call('/rider/status')).status, 401);
      const customer = await signUp(call, 'customer', 'Cust');
      assert.equal((await call('/rider/status', as(customer))).status, 403);
      assert.equal((await call('/rider/orders', as(customer))).status, 403);
      const partner = await signUp(call, 'partner', 'Part');
      assert.equal((await call('/rider/offers/current', as(partner))).status, 403);
    });

    it('a rider without a profile document gets 404', async t => {
      const { call } = await setup(t);
      const rider = await signUp(call, 'rider', 'Fresh Rider');
      const response = await call('/rider/status', as(rider));
      assert.equal(response.status, 404);
      assert.equal(response.json.code, 'RIDER_PROFILE_NOT_FOUND');
    });
  });

  describe('status, online and location', () => {
    it('reads the profile and only approved riders go online', async t => {
      const { call, spot } = await setup(t);
      const rider = await newRider(call, { spot: null });
      const status = await call('/rider/status', as(rider));
      assert.equal(status.status, 200);
      assert.equal(status.json.rider.id, rider.uid);
      assert.equal(status.json.rider.status, 'active');
      assert.equal(status.json.rider.approved, true);
      assert.equal(status.json.rider.isOnline, false);
      assert.equal(status.json.rider.vehicleType, 'Demo Bike');
      assert.equal(status.json.rider.name, 'Test Rider');
      assert.deepEqual((await call('/rider/profile', as(rider))).json, status.json);

      const online = await call('/rider/online', { method: 'PATCH', token: rider.token, body: { isOnline: true } });
      assert.equal(online.json.rider.isOnline, true);
      assert.equal((await call('/rider/online', { method: 'PATCH', token: rider.token, body: { isOnline: 'yes' } })).status, 400);
      assert.equal((await call('/rider/online', { method: 'PATCH', token: rider.token, body: { isOnline: false } })).json.rider.isOnline, false);

      const pending = await newRider(call, { approved: false });
      const refused = await call('/rider/online', { method: 'PATCH', token: pending.token, body: { isOnline: true } });
      assert.equal(refused.status, 409);
      assert.equal(refused.json.code, 'RIDER_NOT_APPROVED');
      assert.equal((await call('/rider/status', as(pending))).json.rider.status, 'pending');
      assert.equal((await ping(call, pending, spot)).status, 409);
    });

    it('stores a foreground ping, flags a simulation and rejects invalid or out-of-area coordinates', async t => {
      const { call, spot } = await setup(t);
      const rider = await newRider(call);
      const first = await ping(call, rider, spot, { accuracyM: 15 });
      assert.equal(first.status, 200);
      assert.equal(first.json.throttled, false);
      assert.equal(first.json.orderId, null);
      assert.equal(first.json.rider.location.lat, spot.lat);
      assert.equal(first.json.rider.locationSimulated, false);
      await call('/rider/online', { method: 'PATCH', token: rider.token, body: { isOnline: false } });
      assert.equal(typeof first.json.rider.locationUpdatedAt, 'string');

      const simulated = await ping(call, rider, near(spot, 200), { simulated: true });
      assert.equal(simulated.json.rider.locationSimulated, true);
      assert.equal(simulated.json.rider.isOnline, false, 'a delayed location must not put the rider back online');
      const raw = (await adminDb().doc(`riderProfiles/${rider.uid}`).get()).get('lastLocation');
      assert.equal(raw.simulated, true);

      for (const body of [{ lat: 95, lng: 70 }, { lat: 31, lng: 200 }, { lat: 'x', lng: 70 }, { lat: 31 }, { lat: 31, lng: 70, accuracyM: -1 }, { lat: 31, lng: 70, simulated: 'yes' }]) {
        assert.equal((await call('/rider/location', { method: 'POST', token: rider.token, body })).status, 400, JSON.stringify(body));
      }
      for (const point of [{ lat: 0, lng: 0 }, { lat: 51.5, lng: -0.12 }, { lat: 40.7, lng: -74 }]) {
        const response = await ping(call, rider, point);
        assert.equal(response.status, 400);
        assert.equal(response.json.code, 'LOCATION_OUT_OF_SERVICE_AREA');
      }
      assert.equal((await call('/rider/status', as(rider))).json.rider.location.lat, near(spot, 200).lat, 'rejected pings never overwrite the position');
    });

    it('throttles pings server-side', async t => {
      const { call, spot } = await setup(t);
      const rider = await newRider(call);
      const previous = process.env.RIDER_LOCATION_MIN_INTERVAL_MS;
      process.env.RIDER_LOCATION_MIN_INTERVAL_MS = '60000';
      t.after(() => { process.env.RIDER_LOCATION_MIN_INTERVAL_MS = previous; });
      assert.equal((await ping(call, rider, spot)).json.throttled, false);
      const second = await ping(call, rider, near(spot, 500));
      assert.equal(second.status, 200);
      assert.equal(second.json.throttled, true);
      assert.equal(second.json.rider.location.lat, spot.lat, 'throttled ping is not stored');
    });
  });

  describe('offers', () => {
    it('shows the current offer, and decline passes the order to the next rider', async t => {
      const { call, spot, w, partner } = await setup(t);
      const first = await newRider(call, { name: 'First Rider' });
      const second = await newRider(call, { name: 'Second Rider' });
      await goOnline(call, first, near(spot, 200));
      await goOnline(call, second, near(spot, 900));
      assert.deepEqual((await call('/rider/offers/current', as(first))).json, { offer: null });

      const order = await placeOrder(w, partner, 'ready');
      await dispatch.offerToRiders(order);
      const current = await call('/rider/offers/current', as(first));
      assert.equal(current.status, 200);
      const offer = current.json.offer;
      assert.equal(offer.orderId, order.id);
      assert.equal(offer.id, `${order.id}_${first.uid}`);
      assert.equal(offer.deliveryFee, 150);
      assert.equal(offer.restaurant.name, order.restaurantName);
      assert.equal(offer.restaurant.address, 'Fictional Plaza');
      assert.deepEqual(offer.restaurant.location, { lat: spot.lat, lng: spot.lng });
      assert.ok(offer.distanceM >= 150 && offer.distanceM <= 250);
      assert.ok(Date.parse(offer.expiresAt) > Date.now());
      assert.equal(JSON.stringify(offer).includes('Customer One'), false, 'no customer details in an offer');
      assert.deepEqual((await call('/rider/offers/current', as(second))).json, { offer: null });

      assert.equal((await call(`/rider/offers/${offer.id}/respond`, { method: 'POST', token: second.token, body: { action: 'accept' } })).status, 403);
      assert.equal((await call(`/rider/offers/${offer.id}/respond`, { method: 'POST', token: first.token, body: { action: 'later' } })).status, 400);

      const declined = await call(`/rider/offers/${offer.id}/respond`, { method: 'POST', token: first.token, body: { action: 'decline' } });
      assert.deepEqual(declined.json, { orderId: order.id, declined: true });
      assert.equal((await call(`/rider/offers/${offer.id}/respond`, { method: 'POST', token: first.token, body: { action: 'decline' } })).json.code, 'OFFER_ANSWERED');
      assert.deepEqual((await call('/rider/offers/current', as(first))).json, { offer: null });
      assert.equal((await call('/rider/offers/current', as(second))).json.offer.orderId, order.id);
    });

    it('going offline declines the pending offer', async t => {
      const { call, spot, w, partner } = await setup(t);
      const rider = await newRider(call);
      await goOnline(call, rider, near(spot, 100));
      const order = await placeOrder(w, partner, 'ready');
      await dispatch.offerToRiders(order);
      assert.ok((await call('/rider/offers/current', as(rider))).json.offer);
      await call('/rider/online', { method: 'PATCH', token: rider.token, body: { isOnline: false } });
      assert.deepEqual((await call('/rider/offers/current', as(rider))).json, { offer: null });
      const status = (await adminDb().doc(`deliveryOffers/${order.id}_${rider.uid}`).get()).get('status');
      assert.equal(status, 'declined');
    });
  });

  describe('delivery lifecycle', () => {
    it('accept, pickup with the code, live location, delivered with private proof, earnings', async t => {
      const { base, call, spot, w, partner } = await setup(t);
      const rider = await newRider(call);
      const other = await newRider(call, { name: 'Other Rider' });
      await goOnline(call, rider, near(spot, 150));
      const order = await placeOrder(w, partner, 'ready');

      assert.equal((await call(`/rider/orders/${order.id}`, as(rider))).status, 403, 'unassigned orders are not readable');
      assert.deepEqual((await call('/rider/orders', as(rider))).json, { orders: [] });
      assert.deepEqual((await call('/rider/orders/active', as(rider))).json, { order: null });

      // The offer arrives lazily: no explicit dispatch call and no background worker.
      const offer = (await call('/rider/offers/current', as(rider))).json.offer;
      assert.equal(offer.orderId, order.id);

      const accepted = await call(`/rider/offers/${offer.id}/respond`, { method: 'POST', token: rider.token, body: { action: 'accept' } });
      assert.equal(accepted.status, 200);
      assert.equal(accepted.json.orderId, order.id);
      const assigned = accepted.json.order;
      assert.equal(assigned.id, order.id);
      assert.equal(assigned.dbStatus, 'ready');
      assert.equal(assigned.rider.id, rider.uid);
      assert.equal(assigned.restaurant, order.restaurantName);
      assert.equal(assigned.restaurantAddress, 'Fictional Plaza');
      assert.equal(assigned.customerName, 'Customer One');
      assert.equal(assigned.address, 'House 0, Fictional Street');
      assert.equal(assigned.customerNote, 'Ring the bell');
      assert.equal(assigned.deliveryFee, 150);
      assert.equal(assigned.total, order.total);
      assert.equal(assigned.items[0].name, 'Creamy Pasta');
      assert.equal(assigned.items[0].quantity, 2);
      assert.equal(assigned.items[0].options[0].name, 'Extra Chicken');
      assert.equal(assigned.pickupCode, null, 'the rider never receives the pickup code');
      assert.equal(typeof assigned.deliveryDistanceM, 'number');

      assert.equal((await call(`/rider/orders/${order.id}`, as(other))).status, 403);
      assert.equal((await call(`/rider/orders/${order.id}/pickup`, { method: 'POST', token: other.token, body: { code: '0000' } })).status, 403);
      assert.equal((await call('/rider/orders/active', as(rider))).json.order.id, order.id);
      assert.equal((await call(`/rider/orders/${order.id}`, as(rider))).json.order.id, order.id);

      const { pickupCode } = await orders.getPickupCode({ orderId: order.id, actor: partner });
      const wrong = pickupCode === '0000' ? '1111' : '0000';
      const bad = await call(`/rider/orders/${order.id}/pickup`, { method: 'POST', token: rider.token, body: { code: wrong } });
      assert.equal(bad.status, 400);
      assert.equal(bad.json.code, 'PICKUP_CODE_INVALID');
      assert.equal((await call(`/rider/orders/${order.id}/delivered`, { method: 'POST', token: rider.token, body: {} })).status, 409, 'not picked up yet');
      const picked = await call(`/rider/orders/${order.id}/pickup`, { method: 'POST', token: rider.token, body: { code: pickupCode } });
      assert.equal(picked.status, 200);
      assert.equal(picked.json.order.dbStatus, 'picked_up');
      assert.equal(picked.json.order.status, 'On the way');
      assert.equal((await call(`/rider/orders/${order.id}/pickup`, { method: 'POST', token: rider.token, body: { code: pickupCode } })).status, 409);

      const live = await ping(call, rider, near(spot, 400), { simulated: true });
      assert.equal(live.json.orderId, order.id);
      const doc = (await adminDb().doc(`deliveryLocations/${order.id}`).get()).data();
      assert.equal(doc.riderId, rider.uid);
      assert.equal(doc.customerId, w.customerId);
      assert.equal(doc.simulated, true);
      assert.equal((await call(`/rider/orders/${order.id}`, as(rider))).json.order.rider.location.lat, near(spot, 400).lat);

      for (const proofPhotoUrl of ['javascript:alert(1)', 'C:\\photos\\x.jpg', `https://example.test/${'a'.repeat(600)}`]) {
        assert.equal((await call(`/rider/orders/${order.id}/delivered`, { method: 'POST', token: rider.token, body: { proofPhotoUrl } })).status, 400, proofPhotoUrl.slice(0, 20));
      }
      async function uploadProof(token) {
        const form = new FormData();
        const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
        form.append('image', new Blob([png], { type: 'image/png' }), 'proof.png');
        const response = await fetch(`${base}/uploads/images?kind=proof`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
        assert.equal(response.status, 201);
        return (await response.json()).image.url;
      }
      const foreignProof = await uploadProof(other.token);
      const refused = await call(`/rider/orders/${order.id}/delivered`, { method: 'POST', token: rider.token, body: { proofPhotoUrl: foreignProof } });
      assert.equal(refused.status, 400);
      assert.equal(refused.json.code, 'INVALID_PROOF');
      const proofPhotoUrl = await uploadProof(rider.token);
      const delivered = await call(`/rider/orders/${order.id}/delivered`, { method: 'POST', token: rider.token, body: { proofPhotoUrl } });
      assert.equal(delivered.status, 200);
      assert.equal(delivered.json.order.dbStatus, 'delivered');
      assert.equal(delivered.json.order.proofPhotoUrl, proofPhotoUrl);
      assert.equal(delivered.json.order.isPaid, true);
      assert.equal((await call(`/rider/orders/${order.id}/delivered`, { method: 'POST', token: rider.token, body: {} })).status, 409);

      assert.deepEqual((await call('/rider/orders/active', as(rider))).json, { order: null });
      const list = (await call('/rider/orders', as(rider))).json.orders;
      assert.equal(list[0].proofPhotoUrl, proofPhotoUrl);
      assert.deepEqual(list.map(item => [item.id, item.dbStatus]), [[order.id, 'delivered']]);
      assert.deepEqual((await call('/rider/orders', as(other))).json, { orders: [] });

      const earnings = await call('/rider/earnings', as(rider));
      assert.equal(earnings.status, 200);
      assert.deepEqual(earnings.json.today, { deliveries: 1, earnings: 150 });
      assert.deepEqual(earnings.json.week, { deliveries: 1, earnings: 150 });
      assert.deepEqual(earnings.json.previousWeek, { deliveries: 0, earnings: 0 });
      assert.equal(earnings.json.daily.length, 7);
      assert.deepEqual(earnings.json.daily.at(-1), { date: earnings.json.daily.at(-1).date, deliveries: 1, earnings: 150 });
      assert.equal(earnings.json.daily.slice(0, 6).every(day => day.deliveries === 0), true);
      assert.deepEqual((await call('/rider/earnings', as(other))).json.today, { deliveries: 0, earnings: 0 });
    });

    it('locks pickup attempts after repeated wrong codes', async t => {
      const { call, spot, w, partner } = await setup(t);
      const rider = await newRider(call);
      await goOnline(call, rider, spot);
      const order = await placeOrder(w, partner, 'ready');
      await dispatch.offerToRiders(order);
      const offer = (await call('/rider/offers/current', as(rider))).json.offer;
      await call(`/rider/offers/${offer.id}/respond`, { method: 'POST', token: rider.token, body: { action: 'accept' } });
      const { pickupCode } = await orders.getPickupCode({ orderId: order.id, actor: partner });
      const wrong = pickupCode === '0000' ? '1111' : '0000';
      for (let attempt = 0; attempt < 5; attempt += 1) {
        assert.equal((await call(`/rider/orders/${order.id}/pickup`, { method: 'POST', token: rider.token, body: { code: wrong } })).status, 400);
      }
      const locked = await call(`/rider/orders/${order.id}/pickup`, { method: 'POST', token: rider.token, body: { code: pickupCode } });
      assert.equal(locked.status, 429);
      assert.equal(locked.json.code, 'PICKUP_LOCKED');
    });

    it('two riders racing over HTTP for the same order: one assignment', async t => {
      const { call, spot, w, partner } = await setup(t);
      const a = await newRider(call, { name: 'Racer A' });
      const b = await newRider(call, { name: 'Racer B' });
      await goOnline(call, a, near(spot, 100));
      await goOnline(call, b, near(spot, 200));
      const order = await placeOrder(w, partner, 'ready');
      const { Timestamp } = require('firebase-admin/firestore');
      const base = { orderId: order.id, status: 'pending', expiresAt: Timestamp.fromMillis(Date.now() + 60000), offeredAt: Timestamp.now() };
      await adminDb().doc(`deliveryOffers/${order.id}_${a.uid}`).set({ ...base, riderId: a.uid });
      await adminDb().doc(`deliveryOffers/${order.id}_${b.uid}`).set({ ...base, riderId: b.uid });

      const results = await Promise.all([a, b].map(rider => call(`/rider/offers/${order.id}_${rider.uid}/respond`, { method: 'POST', token: rider.token, body: { action: 'accept' } })));
      assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
      const loser = results.find(result => result.status === 409);
      assert.equal(loser.json.code, 'NOT_WAITING_FOR_RIDER');
      const final = await orders.getOrder({ orderId: order.id, actor: partner });
      assert.ok([a.uid, b.uid].includes(final.riderId));
    });
  });
});
