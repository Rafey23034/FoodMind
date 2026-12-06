const test = require('node:test');
const assert = require('node:assert/strict');
const { EMULATORS_SKIP, suffix, startApi, seedRestaurant, seedItem } = require('./helpers/emulator-api');

test('profile: name, phone and avatar can change, the role is immutable', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer', 'Cara Diner');

  assert.equal((await call('/account/profile', { method: 'PATCH', body: { name: 'No Token' } })).status, 401);

  const avatarUrl = 'https://fixtures.foodmind.test/uploads/avatar/profile.png';
  const updated = await call('/account/profile', { method: 'PATCH', token: cara.token, body: { name: '  Cara Khan ', phone: '+92 300 1234567', avatarUrl } });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.json.user, {
    id: cara.uid, name: 'Cara Khan', email: cara.email, role: 'customer', phone: '+92 300 1234567', avatarUrl, approvalStatus: 'approved',
  });
  assert.deepEqual((await call('/auth/me', { token: cara.token })).json.user, updated.json.user);

  const cleared = await call('/account/profile', { method: 'PATCH', token: cara.token, body: { phone: null, avatarUrl: null } });
  assert.equal(cleared.json.user.phone, null);
  assert.equal(cleared.json.user.avatarUrl, null);
  assert.equal(cleared.json.user.name, 'Cara Khan');

  for (const body of [{ role: 'rider' }, { name: 'Cara', role: 'partner' }, { approvalStatus: 'approved' }, { email: 'x@y.co' }]) {
    const rejected = await call('/account/profile', { method: 'PATCH', token: cara.token, body });
    assert.equal(rejected.status, 400, JSON.stringify(body));
    assert.equal(rejected.json.code, 'PROFILE_FIELD_NOT_EDITABLE');
  }
  for (const body of [{}, { name: '' }, { name: 'x'.repeat(81) }, { phone: 'call me' }, { name: 5 }, { avatarUrl: 'file:///photo.jpg' }]) {
    assert.equal((await call('/account/profile', { method: 'PATCH', token: cara.token, body })).status, 400, JSON.stringify(body));
  }
  const me = (await call('/auth/me', { token: cara.token })).json.user;
  assert.equal(me.role, 'customer');
  assert.equal(me.name, 'Cara Khan');

  const partner = await signUp('partner', 'Pat Partner');
  const renamed = await call('/account/profile', { method: 'PATCH', token: partner.token, body: { name: 'Pat Owner' } });
  assert.equal(renamed.json.user.role, 'partner');
  assert.equal(renamed.json.user.approvalStatus, 'pending');
});

test('settings default sensibly, validate, merge and stay per user', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer');
  const dan = await signUp('customer');
  const defaults = { language: 'en', notificationsEnabled: true, dietaryTags: [] };

  assert.equal((await call('/account/settings')).status, 401);
  assert.deepEqual((await call('/account/settings', { token: cara.token })).json, { settings: defaults });

  const saved = await call('/account/settings', { method: 'PATCH', token: cara.token, body: { language: 'ur', dietaryTags: ['halal', 'halal', 'no-nuts'] } });
  assert.deepEqual(saved.json.settings, { language: 'ur', notificationsEnabled: true, dietaryTags: ['halal', 'no-nuts'] });
  const merged = await call('/account/settings', { method: 'PATCH', token: cara.token, body: { notificationsEnabled: false } });
  assert.deepEqual(merged.json.settings, { language: 'ur', notificationsEnabled: false, dietaryTags: ['halal', 'no-nuts'] });
  assert.deepEqual((await call('/account/settings', { token: cara.token })).json.settings, merged.json.settings);
  assert.deepEqual((await call('/account/settings', { token: dan.token })).json.settings, defaults);

  for (const body of [{}, { theme: 'dark' }, { language: 'not a language' }, { notificationsEnabled: 'yes' }, { dietaryTags: 'halal' }, { dietaryTags: [''] }, { dietaryTags: Array(21).fill('x') }]) {
    assert.equal((await call('/account/settings', { method: 'PATCH', token: cara.token, body })).status, 400, JSON.stringify(body));
  }
  assert.deepEqual((await call('/account/settings', { token: cara.token })).json.settings, merged.json.settings);
});

test('favourites hold restaurants and dishes per customer, idempotently', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer');
  const dan = await signUp('customer');
  const partner = await signUp('partner');
  const p = suffix();
  const first = await seedRestaurant(partner.uid, { id: `fav-a-${p}` });
  const second = await seedRestaurant(partner.uid, { id: `fav-b-${p}` });
  const paused = await seedRestaurant(partner.uid, { id: `fav-p-${p}`, status: 'paused' });
  await seedItem(first, partner.uid, { id: 'burger', name: 'Burger' });
  await seedItem(second, partner.uid, { id: 'burger', name: 'Burger' });
  await seedItem(first, partner.uid, { id: 'gone', status: 'archived' });

  const put = (path, token) => call(`/account/favourites/${path}`, { method: 'PUT', token });
  const del = (path, token) => call(`/account/favourites/${path}`, { method: 'DELETE', token });

  assert.equal((await call('/account/favourites')).status, 401);
  assert.equal((await call('/account/favourites', { token: partner.token })).status, 403);
  assert.deepEqual((await call('/account/favourites', { token: cara.token })).json.favourites, []);

  const added = await put(`restaurants/${first}`, cara.token);
  assert.equal(added.status, 201);
  assert.equal(added.json.favourite.restaurantId, first);
  assert.equal(added.json.favourite.menuItemId, null);
  assert.equal((await put(`restaurants/${first}`, cara.token)).status, 200);
  assert.equal((await put(`dishes/${first}/burger`, cara.token)).status, 201);
  assert.equal((await put(`dishes/${second}/burger`, cara.token)).status, 201);
  assert.equal((await put(`dishes/${second}/burger`, cara.token)).status, 200);

  const list = (await call('/account/favourites', { token: cara.token })).json;
  assert.equal(list.favourites.length, 3);
  assert.deepEqual(list.restaurantIds, [first]);
  assert.deepEqual(list.dishes.map(dish => `${dish.restaurantId}/${dish.menuItemId}`).sort(), [`${first}/burger`, `${second}/burger`].sort());
  assert.deepEqual((await call('/account/favourites', { token: dan.token })).json.favourites, []);

  assert.equal((await put(`restaurants/${paused}`, cara.token)).status, 404);
  assert.equal((await put(`restaurants/missing-${p}`, cara.token)).status, 404);
  assert.equal((await put(`dishes/${first}/gone`, cara.token)).status, 404);
  assert.equal((await put(`dishes/${first}/nope`, cara.token)).status, 404);
  assert.equal((await put('restaurants/a%2Fb', cara.token)).status, 400);

  await del(`dishes/${first}/burger`, cara.token);
  await del(`restaurants/${first}`, cara.token);
  assert.equal((await del(`restaurants/${first}`, cara.token)).status, 200);
  const after = (await call('/account/favourites', { token: cara.token })).json;
  assert.deepEqual(after.dishes, [{ restaurantId: second, menuItemId: 'burger' }]);
  assert.deepEqual(after.restaurantIds, []);
});


test('reward balance is authenticated, customer-only and scoped to its owner', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const customer = await signUp('customer');
  const other = await signUp('customer');
  const partner = await signUp('partner');
  const { adminDb } = require('../src/firebase');
  await adminDb().collection('rewardLedger').doc(`reward-test-${suffix()}`).set({ userId: customer.uid, points: 20, label: 'Completed order', createdAt: new Date().toISOString() });
  assert.equal((await call('/account/rewards')).status, 401);
  assert.equal((await call('/account/rewards', { token: partner.token })).status, 403);
  assert.equal((await call('/account/rewards', { token: customer.token })).json.points, 20);
  assert.deepEqual((await call('/account/rewards', { token: other.token })).json, { points: 0, history: [] });
});
