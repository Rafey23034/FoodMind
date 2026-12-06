const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const maps = require('../src/services/maps');
const { setAuthDeps } = require('../src/middleware/auth');
const { EMULATORS_SKIP, startApi } = require('./helpers/emulator-api');

const partnerForm = (over = {}) => ({
  restaurantName: 'Fictional Karahi House', cuisine: 'Desi • BBQ', address: '5 Demo Lane, Lahore', phone: '+92 300 0000000',
  description: 'Demo kitchen', lat: 31.5, lng: 74.35,
  documents: [{ kind: 'business', fixtureId: 'fixture-business-licence-1', fileName: 'licence.demo.pdf' }, { kind: 'identity', fixtureId: 'fixture-owner-id-1' }],
  ...over,
});
const riderForm = (over = {}) => ({ vehicle: 'Demo Bike', documents: [{ kind: 'license', fixtureId: 'fixture-rider-licence-1' }], ...over });

function withEnv(t, name, value) {
  const previous = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
}

test('partner onboarding: submit, resubmit, fixtures only, simulated approval creates the restaurant', { skip: EMULATORS_SKIP }, async t => {
  const previousToken = config.mapbox.accessToken;
  config.mapbox.accessToken = '';
  t.after(() => { config.mapbox.accessToken = previousToken; });
  const { call, signUp } = await startApi(t);
  const pat = await signUp('partner', 'Pat Partner');
  const customer = await signUp('customer');
  const post = (body, token = pat.token) => call('/applications', { method: 'POST', token, body });

  await t.test('only partners and riders apply', async () => {
    assert.equal((await call('/applications', { method: 'POST', body: partnerForm() })).status, 401);
    assert.equal((await post(partnerForm(), customer.token)).status, 403);
    assert.equal((await call('/applications/me', { token: customer.token })).status, 403);
    assert.deepEqual((await call('/applications/me', { token: pat.token })).json, { application: null });
  });

  await t.test('stores a pending application with fixture references', async () => {
    const created = await post(partnerForm());
    assert.equal(created.status, 201);
    const application = created.json.application;
    assert.equal(application.id, pat.uid);
    assert.equal(application.role, 'partner');
    assert.equal(application.status, 'pending');
    assert.equal(application.fixtureOnly, true);
    assert.equal(application.simulated, false);
    assert.deepEqual(application.details.location, { lat: 31.5, lng: 74.35 });
    assert.deepEqual(application.documents.map(document => document.fixtureId), ['fixture-business-licence-1', 'fixture-owner-id-1']);
    assert.deepEqual((await call('/applications/me', { token: pat.token })).json.application.status, 'pending');
    assert.equal((await call('/auth/me', { token: pat.token })).json.user.approvalStatus, 'pending');
  });

  await t.test('a pending application can be re-submitted', async () => {
    const again = await post(partnerForm({ restaurantName: 'Fictional Karahi House 2' }));
    assert.equal(again.status, 200);
    assert.equal(again.json.application.details.restaurantName, 'Fictional Karahi House 2');
    assert.equal(again.json.application.status, 'pending');
  });

  await t.test('real documents and invalid details are refused', async () => {
    const real = await post(partnerForm({ documents: [{ kind: 'identity', fixtureId: 'fixture-id-1', dataUrl: 'data:image/png;base64,AAAA' }] }));
    assert.equal(real.status, 400);
    assert.equal(real.json.code, 'REAL_DOCUMENT_NOT_ALLOWED');
    for (const bad of [
      { documents: [{ kind: 'identity', fixtureId: 'passport-scan.jpg' }] },
      { documents: [{ kind: 'passport', fixtureId: 'fixture-a' }] },
      { documents: [] },
      { documents: undefined },
      { restaurantName: 'X' },
      { cuisine: '' },
      { address: undefined, lat: 31.5, lng: 74.3 },
      { phone: 'abc' },
      { lat: 120 },
    ]) {
      const response = await post(partnerForm(bad));
      assert.equal(response.status, 400, JSON.stringify(bad));
    }
    assert.equal((await post(null)).status, 400);
  });

  await t.test('without coordinates and without Mapbox the address cannot be located', async () => {
    const response = await post(partnerForm({ lat: undefined, lng: undefined }));
    assert.equal(response.status, 400);
    assert.equal(response.json.code, 'LOCATION_REQUIRED');
  });

  await t.test('with Mapbox a missing position is looked up from the address', async t2 => {
    config.mapbox.accessToken = 'test-token';
    t2.after(() => { config.mapbox.accessToken = ''; });
    const geocode = t2.mock.method(maps, 'geocode', async () => ({ lat: 31.6, lng: 74.4, formattedAddress: 'x' }));
    const response = await post(partnerForm({ lat: undefined, lng: undefined }));
    assert.equal(response.status, 200);
    assert.deepEqual(response.json.application.details.location, { lat: 31.6, lng: 74.4 });
    assert.deepEqual(geocode.mock.calls[0].arguments, ['5 Demo Lane, Lahore']);
  });

  await t.test('demo approval is a labelled simulation and creates the restaurant the partner owns', async () => {
    const approved = await call('/applications/demo-approve', { method: 'POST', token: pat.token });
    assert.equal(approved.status, 200);
    assert.equal(approved.json.demo, true);
    assert.equal(approved.json.simulated, true);
    assert.match(approved.json.message, /simulated/i);
    const { application, user } = approved.json;
    assert.equal(application.status, 'approved');
    assert.equal(application.simulated, true);
    assert.match(application.restaurantId, /^fictional-karahi-house-[a-z0-9]{1,8}$/);
    assert.equal(user.approvalStatus, 'approved');
    assert.equal((await call('/auth/me', { token: pat.token })).json.user.approvalStatus, 'approved');

    const owned = await call('/partner/restaurants', { token: pat.token });
    assert.deepEqual(owned.json.restaurants.map(restaurant => restaurant.id), [application.restaurantId]);
    const restaurant = owned.json.restaurants[0];
    assert.equal(restaurant.name, 'Fictional Karahi House');
    assert.equal(restaurant.status, 'active');
    assert.equal(restaurant.isOpen, false, 'the partner opens the doors themselves');
    assert.deepEqual(restaurant.location, { lat: 31.6, lng: 74.4 });
    assert.equal(restaurant.cuisine, 'Desi • BBQ');

    // The new restaurant is a normal one: public listing and menu management work.
    assert.equal((await call(`/restaurants/${restaurant.id}`, { token: customer.token })).status, 200);
    const item = await call('/partner/menu', { method: 'POST', token: pat.token, body: { name: 'Chicken Karahi', category: 'Desi', price: 1800 } });
    assert.equal(item.status, 201);
    assert.equal((await call('/partner/restaurant', { method: 'PATCH', token: pat.token, body: { acceptingOrders: true } })).json.restaurant.isOpen, true);
  });

  await t.test('approval is idempotent and an approved account cannot apply again', async () => {
    const first = (await call('/applications/me', { token: pat.token })).json.application;
    const second = await call('/applications/demo-approve', { method: 'POST', token: pat.token });
    assert.equal(second.status, 200);
    assert.equal(second.json.application.restaurantId, first.restaurantId);
    assert.equal((await call('/partner/restaurants', { token: pat.token })).json.restaurants.length, 1);
    const resubmit = await post(partnerForm());
    assert.equal(resubmit.status, 409);
    assert.equal(resubmit.json.code, 'ALREADY_APPROVED');
  });
});

test('rider onboarding creates an approved rider profile only after the simulated approval', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const { adminDb } = require('../src/firebase');
  const rider = await signUp('rider', 'Rida Rider');
  const post = body => call('/applications', { method: 'POST', token: rider.token, body });

  assert.equal((await post(riderForm({ vehicle: '' }))).status, 400);
  assert.equal((await post({ vehicle: 'Bike' })).status, 400);
  const created = await post(riderForm());
  assert.equal(created.status, 201);
  assert.equal(created.json.application.role, 'rider');
  assert.deepEqual(created.json.application.details, { vehicle: 'Demo Bike' });
  assert.equal((await adminDb().doc(`riderProfiles/${rider.uid}`).get()).exists, false, 'no rider profile before approval');

  const approved = await call('/applications/demo-approve', { method: 'POST', token: rider.token });
  assert.equal(approved.status, 200);
  assert.equal(approved.json.application.restaurantId, null);
  const profile = (await adminDb().doc(`riderProfiles/${rider.uid}`).get()).data();
  assert.equal(profile.approved, true);
  assert.equal(profile.isOnline, false);
  assert.equal(profile.vehicle, 'Demo Bike');
  assert.equal(profile.isDemo, true);
  assert.equal((await call('/auth/me', { token: rider.token })).json.user.approvalStatus, 'approved');
  assert.equal((await post(riderForm())).status, 409);
});

test('an account approved some other way (seeded demo users) is not asked to apply', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const { adminDb } = require('../src/firebase');
  const rider = await signUp('rider');
  await adminDb().doc(`users/${rider.uid}`).update({ approvalStatus: 'approved' });
  const response = await call('/applications', { method: 'POST', token: rider.token, body: riderForm() });
  assert.equal(response.status, 409);
  assert.equal(response.json.code, 'ALREADY_APPROVED');
  assert.equal((await call('/applications/demo-approve', { method: 'POST', token: rider.token })).status, 404, 'nothing to approve without an application');
});

test('demo approval does not exist unless the emulator or ALLOW_DEMO_APPROVAL=1 enables it', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const { adminDb } = require('../src/firebase');
  const rider = await signUp('rider');
  assert.equal((await call('/applications', { method: 'POST', token: rider.token, body: riderForm() })).status, 201);

  // Identity is stubbed so the Auth emulator variable can be unset for the request.
  const restore = setAuthDeps({ verifyIdToken: async token => (token === 'stub' ? { uid: rider.uid, email: rider.email, role: 'rider' } : Promise.reject(Object.assign(new Error('bad'), { code: 'auth/argument-error' }))) });
  t.after(restore);
  const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  t.after(() => { process.env.FIREBASE_AUTH_EMULATOR_HOST = emulatorHost; });
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  withEnv(t, 'ALLOW_DEMO_APPROVAL', undefined);

  const blocked = await call('/applications/demo-approve', { method: 'POST', token: 'stub' });
  assert.equal(blocked.status, 404);
  assert.equal((await adminDb().doc(`applications/${rider.uid}`).get()).get('status'), 'pending');
  assert.equal((await adminDb().doc(`riderProfiles/${rider.uid}`).get()).exists, false);

  process.env.ALLOW_DEMO_APPROVAL = '1';
  const allowed = await call('/applications/demo-approve', { method: 'POST', token: 'stub' });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.json.simulated, true);
});
