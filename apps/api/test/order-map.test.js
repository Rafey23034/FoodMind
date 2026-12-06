const { test, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const maps = require('../src/services/maps');
const { EMULATOR_SKIP, startApi, signUp, seedVenue, checkoutBody } = require('./helpers/order-emulator');

const restaurant = { lat: 31.47, lng: 74.27 };
const home = { lat: 31.52, lng: 74.35 };

function withToken(t, token = 'test-token') {
  const previous = config.mapbox.accessToken;
  config.mapbox.accessToken = token;
  t.after(() => { config.mapbox.accessToken = previous; });
}

test('the static map URL draws the route and pins and fits them automatically', t => {
  withToken(t);
  const line = Array.from({ length: 200 }, (_, index) => ({ lat: 31.47 + index / 4000, lng: 74.27 + index / 2500 }));
  const url = maps.staticMapUrl({ line, markers: [{ ...restaurant, icon: 'restaurant', color: 'fa542b' }, { ...home, icon: 'home', color: '211b18' }], width: 600, height: 300 });
  const request = new URL(url);
  assert.match(request.pathname, /^\/styles\/v1\/mapbox\/streets-v12\/static\/geojson\(/);
  assert.match(request.pathname, /\/auto\/600x300@2x$/);
  assert.match(url, /pin-s-restaurant\+fa542b\(74\.27,31\.47\),pin-s-home\+211b18\(74\.35,31\.52\)/);
  assert.equal(request.searchParams.get('access_token'), 'test-token');
  assert.equal(request.searchParams.get('padding'), '40');
  // The colour's "#" must be encoded, and a long route is thinned to keep the URL short.
  assert.match(url, /%23FA542B/);
  const geojson = JSON.parse(decodeURIComponent(url.match(/geojson\(([^)]*)\)/)[1]));
  assert.ok(geojson.geometry.coordinates.length <= 61);
  assert.deepEqual(geojson.geometry.coordinates.at(-1), [line.at(-1).lng, line.at(-1).lat].map(value => Number(value.toFixed(5))));
  assert.ok(url.length < 8192);
});

test('staticMap returns PNG bytes, skips Mapbox without a token and reports failures as 502', async t => {
  withToken(t);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const stub = t.mock.method(global, 'fetch', async () => ({ ok: true, arrayBuffer: async () => png }));
  const markers = [{ ...home, icon: 'home', color: '211b18' }];
  assert.deepEqual(await maps.staticMap({ markers }), png);
  assert.equal(stub.mock.callCount(), 1);
  assert.equal(await maps.staticMap({ markers: [] }), null);
  stub.mock.mockImplementation(async () => ({ ok: false, status: 401 }));
  await assert.rejects(maps.staticMap({ markers }), error => error.status === 502);
  config.mapbox.accessToken = '';
  assert.equal(await maps.staticMap({ markers }), null);
  assert.equal(stub.mock.callCount(), 2);
});

// Route tests need the Auth + Firestore emulators:
//   npx firebase emulators:exec --only auth,firestore --project foodmind-d01fc "node --test apps/api/test/order-map.test.js"
describe('GET /api/v1/maps/orders/:id (emulators)', { skip: EMULATOR_SKIP }, () => {
  async function setup(t) {
    const call = await startApi(t);
    const customer = await signUp(call, 'customer', 'Cara Customer');
    const partner = await signUp(call, 'partner', 'Pat Partner');
    const w = await seedVenue({ partner, customer });
    const { order } = (await call('/orders', { method: 'POST', token: customer.token, body: checkoutBody(w) })).json;
    return { call, customer, partner, order };
  }

  it('needs a signed-in participant and a valid size', async t => {
    const { call, customer, partner, order } = await setup(t);
    const rider = await signUp(call, 'rider', 'Not on this order');
    const other = await signUp(call, 'customer', 'Other');
    t.mock.method(maps, 'staticMap', async () => Buffer.from('png'));
    assert.equal((await call(`/maps/orders/${order.id}`)).status, 401);
    assert.equal((await call(`/maps/orders/${order.id}`, { token: other.token })).status, 403);
    assert.equal((await call(`/maps/orders/${order.id}`, { token: rider.token })).status, 403);
    assert.equal((await call(`/maps/orders/${order.id}?width=5000`, { token: partner.token })).status, 400);
    assert.equal((await call('/maps/orders/missing', { token: customer.token })).status, 404);
  });

  it('returns a PNG to the customer and the partner, drawing restaurant and home', async t => {
    const { call, customer, partner, order } = await setup(t);
    withToken(t, 'test-token');
    const route = t.mock.method(maps, 'computeRoute', async () => ({ coordinates: [restaurant, home] }));
    const draw = t.mock.method(maps, 'staticMap', async () => Buffer.from('png'));
    for (const user of [customer, partner]) {
      const response = await call(`/maps/orders/${order.id}?width=400&height=200`, { token: user.token });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'image/png');
      assert.equal(response.body.toString(), 'png');
    }
    const sent = draw.mock.calls[0].arguments[0];
    assert.deepEqual(sent.markers.map(marker => marker.icon), ['restaurant', 'home']);
    assert.deepEqual(sent.markers.map(({ lat, lng }) => ({ lat, lng })), [restaurant, home]);
    assert.deepEqual(sent.line, [restaurant, home]);
    assert.equal(sent.width, 400);
    assert.deepEqual(route.mock.calls[0].arguments, [restaurant, home]);
  });

  it('shows the rider only while the order is on its way', async t => {
    const { call, customer, order } = await setup(t);
    const { adminDb } = require('../src/firebase');
    t.mock.method(maps, 'computeRoute', async () => null);
    const draw = t.mock.method(maps, 'staticMap', async () => Buffer.from('png'));
    await adminDb().doc(`orders/${order.id}`).update({ status: 'picked_up', riderId: 'rider-x' });
    await adminDb().doc(`deliveryLocations/${order.id}`).set({ orderId: order.id, customerId: customer.uid, riderId: 'rider-x', lat: 31.5, lng: 74.3, updatedAt: new Date() });
    await call(`/maps/orders/${order.id}`, { token: customer.token });
    assert.deepEqual(draw.mock.calls[0].arguments[0].markers.map(marker => marker.icon), ['restaurant', 'home', 'bicycle']);
    assert.deepEqual(draw.mock.calls[0].arguments[0].line, []);

    await adminDb().doc(`orders/${order.id}`).update({ status: 'delivered' });
    await call(`/maps/orders/${order.id}`, { token: customer.token });
    assert.deepEqual(draw.mock.calls[1].arguments[0].markers.map(marker => marker.icon), ['restaurant', 'home']);
  });

  it('answers 404 MAP_UNAVAILABLE when Mapbox is not configured', async t => {
    const { call, customer, order } = await setup(t);
    withToken(t, '');
    const missing = await call(`/maps/orders/${order.id}`, { token: customer.token });
    assert.equal(missing.status, 404);
    assert.equal(missing.json.code, 'MAP_UNAVAILABLE');
  });
});