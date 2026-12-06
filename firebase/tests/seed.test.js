'use strict';
// Pure checks of the fictional seed data; no emulator or firebase packages needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildSeedDocs } = require('../seed/seed.js');

const docs = buildSeedDocs();
const byPath = new Map(docs.map(entry => [entry.path, entry.data]));

test('seed document paths are unique and every document is labelled fictional', () => {
  assert.equal(byPath.size, docs.length);
  for (const { path, data } of docs) assert.equal(data.isDemo, true, `${path} must have isDemo: true`);
});

test('seed has a customer, partners and a rider with valid roles and no secrets', () => {
  const roles = docs.filter(entry => /^users\/[^/]+$/.test(entry.path)).map(entry => entry.data.role).sort();
  assert.deepEqual(roles, ['customer', 'partner', 'partner', 'rider']);
  for (const { path, data } of docs) {
    assert.ok(!('password' in data), `${path} must not store passwords`);
    if (typeof data.email === 'string') assert.match(data.email, /@demo\.foodmind\.test$/);
  }
});

test('seed has at least two active restaurants with owned, active menu items', () => {
  const restaurants = docs.filter(entry => /^restaurants\/[^/]+$/.test(entry.path));
  assert.ok(restaurants.length >= 2);
  for (const { path, data } of restaurants) {
    assert.equal(data.status, 'active');
    assert.equal(byPath.get(`users/${data.ownerId}`)?.role, 'partner', `${path} owner must be a seeded partner`);
    const items = docs.filter(entry => entry.path.startsWith(`${path}/menuItems/`));
    assert.ok(items.length >= 5, `${path} needs menu items`);
    for (const item of items) {
      assert.equal(item.data.restaurantId, data.id);
      assert.equal(item.data.ownerId, data.ownerId);
      assert.equal(item.data.status, 'active');
      assert.ok(Number.isInteger(item.data.price) && item.data.price > 0);
    }
  }
});

test('urban-bites reuses the shared core catalog', () => {
  const catalog = require('../../packages/core/src/domain/foodmind.json').restaurant;
  const seeded = docs.filter(entry => entry.path.startsWith('restaurants/urban-bites/menuItems/')).map(entry => entry.data.id).sort();
  assert.deepEqual(seeded, catalog.items.map(item => item.id).sort());
});

const { ensureAuthUsers } = require('../seed/seed.js');

function fakeAuth({ existing = [], emailTaken = [] } = {}) {
  const calls = { created: [], claims: [] };
  return {
    calls,
    getUser: async uid => { if (existing.includes(uid)) return { uid }; throw Object.assign(new Error('missing'), { code: 'auth/user-not-found' }); },
    createUser: async user => {
      if (emailTaken.includes(user.email)) throw Object.assign(new Error('taken'), { code: 'auth/email-already-exists' });
      calls.created.push(user);
    },
    setCustomUserClaims: async (uid, claims) => { calls.claims.push([uid, claims]); },
  };
}

test('ensureAuthUsers creates demo users with matching UID and role claim, and keeps existing ones untouched', async () => {
  const auth = fakeAuth({ existing: ['demo-rider-1'] });
  const result = await ensureAuthUsers(auth, 'Some-Password-1');
  assert.deepEqual(result, { created: 3, kept: 1, skipped: 0 });
  assert.ok(!auth.calls.created.some(user => user.uid === 'demo-rider-1'), 'existing user is not recreated or given a new password');
  const customer = auth.calls.created.find(user => user.uid === 'demo-customer-1');
  assert.equal(customer.email, 'customer@demo.foodmind.test');
  assert.equal(customer.password, 'Some-Password-1');
  assert.deepEqual(auth.calls.claims.find(([uid]) => uid === 'demo-partner-urban-bites')[1], { role: 'partner' });
  assert.equal(auth.calls.claims.length, 4);
});

test('ensureAuthUsers skips an email owned by another account and rejects a short password', async () => {
  const auth = fakeAuth({ emailTaken: ['rider@demo.foodmind.test'] });
  const result = await ensureAuthUsers(auth, 'Some-Password-1');
  assert.deepEqual(result, { created: 3, kept: 0, skipped: 1 });
  assert.ok(!auth.calls.claims.some(([uid]) => uid === 'demo-rider-1'), 'no claim set on a skipped user');
  await assert.rejects(ensureAuthUsers(fakeAuth(), 'short'), /at least 8/);
});
