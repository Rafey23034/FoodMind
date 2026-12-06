const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const maps = require('../src/services/maps');
const { EMULATORS_SKIP, startApi } = require('./helpers/emulator-api');

const home = { label: 'Home', street: '12 Main Road', area: 'Johar Town', city: 'Lahore', lat: 31.47, lng: 74.27 };

function withMapbox(t, token) {
  const previous = config.mapbox.accessToken;
  config.mapbox.accessToken = token;
  t.after(() => { config.mapbox.accessToken = previous; });
}

test('customer addresses live in users/{uid}/addresses and keep the app shape', { skip: EMULATORS_SKIP }, async t => {
  withMapbox(t, '');
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer');
  const dan = await signUp('customer');
  const partner = await signUp('partner');

  await t.test('is customer-only and needs a token', async () => {
    assert.equal((await call('/addresses')).status, 401);
    assert.equal((await call('/addresses', { token: partner.token })).status, 403);
  });

  let homeId;
  let workId;
  await t.test('the first address becomes the default and the shape matches older clients', async () => {
    const created = await call('/addresses', { method: 'POST', token: cara.token, body: home });
    assert.equal(created.status, 201);
    homeId = created.json.address.id;
    assert.deepEqual(created.json.address, {
      id: homeId, label: 'Home', street: '12 Main Road', area: 'Johar Town', city: 'Lahore', address: '12 Main Road, Johar Town, Lahore',
      instructions: '', isDefault: true, lat: 31.47, lng: 74.27, location: { lat: 31.47, lng: 74.27 },
    });
    const work = await call('/addresses', { method: 'POST', token: cara.token, body: { label: 'Work', address: 'Office Block 4, Gulberg', lat: 31.51, lng: 74.34, instructions: 'Reception' } });
    workId = work.json.address.id;
    assert.equal(work.json.address.isDefault, false);
    assert.equal(work.json.address.street, 'Office Block 4, Gulberg');
    assert.equal(work.json.address.instructions, 'Reception');
  });

  await t.test('lists default first, only the caller\'s own addresses', async () => {
    const list = await call('/addresses', { token: cara.token });
    assert.deepEqual(list.json.addresses.map(address => address.id), [homeId, workId]);
    assert.deepEqual((await call('/addresses', { token: dan.token })).json.addresses, []);
  });

  await t.test('default switching keeps exactly one default', async () => {
    assert.deepEqual((await call(`/addresses/${workId}/default`, { method: 'POST', token: cara.token })).json, { id: workId });
    const list = (await call('/addresses', { token: cara.token })).json.addresses;
    assert.deepEqual(list.map(address => [address.id, address.isDefault]), [[workId, true], [homeId, false]]);
  });

  await t.test('PATCH changes only the sent fields and rebuilds the full address text', async () => {
    const updated = await call(`/addresses/${homeId}`, { method: 'PATCH', token: cara.token, body: { label: 'Flat', city: 'Karachi' } });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.address.label, 'Flat');
    assert.equal(updated.json.address.city, 'Karachi');
    assert.equal(updated.json.address.address, '12 Main Road, Johar Town, Karachi');
    assert.deepEqual(updated.json.address.location, { lat: 31.47, lng: 74.27 });
    const moved = await call(`/addresses/${homeId}`, { method: 'PATCH', token: cara.token, body: { lat: 31.48, lng: 74.28, area: null } });
    assert.deepEqual(moved.json.address.location, { lat: 31.48, lng: 74.28 });
    assert.equal(moved.json.address.address, '12 Main Road, Karachi');
  });

  await t.test('other customers cannot read, change, default or delete them', async () => {
    assert.equal((await call(`/addresses/${homeId}`, { method: 'PATCH', token: dan.token, body: { label: 'Mine now' } })).status, 404);
    assert.equal((await call(`/addresses/${homeId}`, { method: 'DELETE', token: dan.token })).status, 404);
    assert.equal((await call(`/addresses/${homeId}/default`, { method: 'POST', token: dan.token })).status, 404);
    assert.equal((await call('/addresses/a%2Fb', { method: 'PATCH', token: dan.token, body: { label: 'x' } })).status, 400);
    const list = (await call('/addresses', { token: cara.token })).json.addresses;
    assert.equal(list.find(address => address.id === homeId).label, 'Flat');
  });

  await t.test('deleting the default promotes the remaining address', async () => {
    assert.deepEqual((await call(`/addresses/${workId}`, { method: 'DELETE', token: cara.token })).json, { id: workId });
    const list = (await call('/addresses', { token: cara.token })).json.addresses;
    assert.deepEqual(list.map(address => [address.id, address.isDefault]), [[homeId, true]]);
    assert.equal((await call(`/addresses/${workId}`, { method: 'DELETE', token: cara.token })).status, 404);
  });

  await t.test('validation rejects bad coordinates, missing text and half a position', async () => {
    const post = body => call('/addresses', { method: 'POST', token: cara.token, body });
    assert.equal((await post({ ...home, lat: 120 })).status, 400);
    assert.equal((await post({ ...home, lat: undefined })).status, 400);
    assert.equal((await post({ label: 'Nowhere', lat: 31, lng: 74 })).status, 400);
    assert.equal((await post({ ...home, label: '' })).status, 400);
    assert.equal((await call(`/addresses/${homeId}`, { method: 'PATCH', token: cara.token, body: {} })).status, 400);
  });
});

test('without a Mapbox token locating an address fails with a clear error instead of inventing coordinates', { skip: EMULATORS_SKIP }, async t => {
  withMapbox(t, '');
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer');
  const geocode = t.mock.method(maps, 'geocode', async () => { throw new Error('must not be called without a token'); });

  const create = await call('/addresses', { method: 'POST', token: cara.token, body: { label: 'Home', street: '12 Main Road', city: 'Lahore' } });
  assert.equal(create.status, 400);
  assert.equal(create.json.code, 'LOCATION_REQUIRED');
  assert.match(create.json.error, /Mapbox|map/i);
  assert.deepEqual((await call('/addresses', { token: cara.token })).json.addresses, []);

  const forward = await call('/addresses/geocode', { method: 'POST', token: cara.token, body: { address: '12 Main Road, Lahore' } });
  assert.equal(forward.status, 400);
  assert.equal(forward.json.code, 'GEOCODING_UNAVAILABLE');
  assert.match(forward.json.error, /Mapbox/);
  assert.equal((await call('/addresses/geocode', { method: 'POST', token: cara.token, body: {} })).status, 400);
  assert.equal(geocode.mock.callCount(), 0);

  // Reverse geocoding keeps working: the point the phone reported, with no street text.
  const reverse = await call('/addresses/reverse-geocode', { method: 'POST', token: cara.token, body: { lat: 31.47, lng: 74.27 } });
  assert.deepEqual(reverse.json, { location: { lat: 31.47, lng: 74.27, formattedAddress: null } });
  assert.equal((await call('/addresses/reverse-geocode', { method: 'POST', token: cara.token, body: { lat: 'x', lng: 1 } })).status, 400);
});

test('with a Mapbox token the helper geocodes new and edited addresses', { skip: EMULATORS_SKIP }, async t => {
  withMapbox(t, 'test-token');
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer');
  const geocode = t.mock.method(maps, 'geocode', async text => (text.includes('Nowhere') ? null : { lat: 31.5, lng: 74.3, formattedAddress: `Found: ${text}` }));
  t.mock.method(maps, 'reverseGeocode', async (lat, lng) => ({ lat, lng, formattedAddress: 'Main Road, Lahore' }));

  const created = await call('/addresses', { method: 'POST', token: cara.token, body: { label: 'Home', street: '12 Main Road', city: 'Lahore' } });
  assert.equal(created.status, 201);
  assert.deepEqual(created.json.address.location, { lat: 31.5, lng: 74.3 });
  assert.deepEqual(geocode.mock.calls[0].arguments, ['12 Main Road, Lahore']);

  const miss = await call('/addresses', { method: 'POST', token: cara.token, body: { label: 'X', street: 'Nowhere Street', city: 'Lahore' } });
  assert.equal(miss.status, 400);
  assert.equal(miss.json.code, 'ADDRESS_NOT_FOUND');

  const id = created.json.address.id;
  const label = await call(`/addresses/${id}`, { method: 'PATCH', token: cara.token, body: { label: 'Flat', isDefault: true } });
  assert.equal(geocode.mock.callCount(), 2, 'a label or default change does not geocode');
  assert.equal(label.json.address.label, 'Flat');

  const edited = await call(`/addresses/${id}`, { method: 'PATCH', token: cara.token, body: { city: 'Islamabad' } });
  assert.deepEqual(geocode.mock.calls[2].arguments, ['12 Main Road, Islamabad']);
  assert.equal(edited.json.address.address, '12 Main Road, Islamabad');

  const nowhere = await call(`/addresses/${id}`, { method: 'PATCH', token: cara.token, body: { street: 'Nowhere Lane' } });
  assert.equal(nowhere.status, 200);
  assert.deepEqual(nowhere.json.address.location, { lat: 31.5, lng: 74.3 }, 'no match keeps the saved coordinates');

  const forward = await call('/addresses/geocode', { method: 'POST', token: cara.token, body: { address: '1 Mall Road' } });
  assert.deepEqual(forward.json, { location: { lat: 31.5, lng: 74.3, formattedAddress: 'Found: 1 Mall Road' } });
  assert.equal((await call('/addresses/geocode', { method: 'POST', token: cara.token, body: { address: 'Nowhere' } })).status, 404);
  assert.equal((await call('/addresses/reverse-geocode', { method: 'POST', token: cara.token, body: { lat: 31.4, lng: 74.2 } })).json.location.formattedAddress, 'Main Road, Lahore');
});
