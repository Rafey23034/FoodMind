const test = require('node:test');
const assert = require('node:assert/strict');
const { EMULATORS_SKIP, suffix, startApi, seedRestaurant, seedItem } = require('./helpers/emulator-api');

test('partner menu CRUD is owner-only, keeps stable ids and shows add-ons to customers', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const pat = await signUp('partner');
  const other = await signUp('partner');
  const customer = await signUp('customer');
  const p = suffix();
  const urban = await seedRestaurant(pat.uid, { id: `urban-${p}`, name: `Urban ${p}` });
  const spice = await seedRestaurant(pat.uid, { id: `spice-${p}`, name: `Spice ${p}` });
  const foreign = await seedRestaurant(other.uid, { id: `foreign-${p}`, name: `Foreign ${p}` });
  const foreignItem = await seedItem(foreign, other.uid, { id: 'secret-dish' });

  const menu = (path = '', options = {}) => call(`/partner/menu${path}`, { token: pat.token, ...options });
  const publicMenu = async id => (await call(`/restaurants/${id}/menu`, { token: customer.token })).json.items;
  let pasta;
  const imageUrl = 'https://fixtures.foodmind.test/uploads/menu/pasta.png';

  await t.test('needs a partner token', async () => {
    assert.equal((await call('/partner/menu')).status, 401);
    assert.equal((await call('/partner/menu', { token: customer.token })).status, 403);
    assert.equal((await call('/partner/menu', { method: 'POST', token: customer.token, body: {} })).status, 403);
  });

  await t.test('creates an item with real add-ons such as Extra Chicken', async () => {
    const created = await menu(`?restaurantId=${urban}`, {
      method: 'POST',
      body: {
        name: 'Creamy Pasta', category: 'Pasta', price: 1050, description: 'White sauce', tags: ['pasta', 'creamy'], imageUrl,
        options: [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200 }, { name: 'Cheese', priceDelta: 100, available: false }],
        ownerId: 'someone-else', status: 'archived', restaurantId: urban,
      },
    });
    assert.equal(created.status, 201);
    pasta = created.json.item.id;
    assert.match(pasta, /^[A-Za-z0-9]{20}$/);
    assert.equal(created.json.item.restaurantId, urban);
    assert.equal(created.json.item.status, 'active');
    assert.equal(created.json.item.isAvailable, true);
    assert.deepEqual(created.json.item.options, [
      { id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200, available: true },
      { id: 'opt-2', name: 'Cheese', priceDelta: 100, available: false },
    ]);

    const visible = (await publicMenu(urban)).find(item => item.id === pasta);
    assert.equal(visible.name, 'Creamy Pasta');
    assert.equal(visible.imageUrl, imageUrl);
    assert.deepEqual(visible.options, [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200, available: true }]);
  });

  await t.test('duplicate dish names are allowed and get their own ids; the same name can exist in another restaurant', async () => {
    const dupe = await menu(`?restaurantId=${urban}`, { method: 'POST', body: { name: 'Creamy Pasta', category: 'Pasta', price: 900 } });
    assert.equal(dupe.status, 201);
    assert.notEqual(dupe.json.item.id, pasta);
    const elsewhere = await menu(`?restaurantId=${spice}`, { method: 'POST', body: { name: 'Creamy Pasta', category: 'Pasta', price: 800 } });
    assert.equal(elsewhere.json.item.restaurantId, spice);
    assert.equal((await publicMenu(spice)).filter(item => item.name === 'Creamy Pasta').length, 1);
  });

  await t.test('validation rejects bad prices, names and add-ons', async () => {
    const post = body => menu(`?restaurantId=${urban}`, { method: 'POST', body });
    const base = { name: 'Ok', category: 'Mains', price: 100 };
    for (const bad of [{ price: 0 }, { price: 10.5 }, { price: '100' }, { name: '' }, { category: undefined }, { options: 'extra' }, { options: [{ name: '', priceDelta: 1 }] }, { options: [{ name: 'A', priceDelta: -5 }] }, { options: [{ id: 'x', name: 'A' }, { id: 'x', name: 'B' }] }]) {
      const response = await post({ ...base, ...bad });
      assert.equal(response.status, 400, JSON.stringify(bad));
    }
  });

  await t.test('lists the owner menu with every add-on, incl. unavailable ones', async () => {
    const owner = await menu(`?restaurantId=${urban}`);
    assert.equal(owner.status, 200);
    assert.equal(owner.json.restaurant.id, urban);
    assert.equal(owner.json.items.find(item => item.id === pasta).options.length, 2);
  });

  await t.test('update keeps the id and changes only the sent fields', async () => {
    const updatedImage = 'https://fixtures.foodmind.test/uploads/menu/new-pasta.png';
    const updated = await menu(`/${pasta}?restaurantId=${urban}`, { method: 'PATCH', body: { price: 1100, imageUrl: updatedImage, options: [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 250 }] } });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.item.id, pasta);
    assert.equal(updated.json.item.price, 1100);
    assert.equal(updated.json.item.name, 'Creamy Pasta');
    assert.equal(updated.json.item.options[0].priceDelta, 250);
    assert.equal((await publicMenu(urban)).find(item => item.id === pasta).price, 1100);
    assert.equal((await publicMenu(urban)).find(item => item.id === pasta).imageUrl, updatedImage);
    assert.equal((await menu(`/${pasta}?restaurantId=${urban}`, { method: 'PATCH', body: { price: -1 } })).status, 400);
  });

  await t.test('availability toggles sold out for customers without hiding the item', async () => {
    const off = await menu(`/${pasta}/availability?restaurantId=${urban}`, { method: 'PATCH', body: { available: false } });
    assert.equal(off.json.item.isAvailable, false);
    assert.equal((await publicMenu(urban)).find(item => item.id === pasta).isAvailable, false);
    const on = await menu(`/${pasta}/availability?restaurantId=${urban}`, { method: 'PATCH', body: { available: true } });
    assert.equal(on.json.item.isAvailable, true);
    assert.equal((await menu(`/${pasta}/availability?restaurantId=${urban}`, { method: 'PATCH', body: { available: 'no' } })).status, 400);
  });

  await t.test('reorders the menu and keeps unlisted items after the listed ones', async () => {
    const before = (await menu(`?restaurantId=${urban}`)).json.items.map(item => item.id);
    assert.equal(before.length, 2);
    const reversed = [...before].reverse();
    const response = await menu(`/order?restaurantId=${urban}`, { method: 'PUT', body: { itemIds: reversed } });
    assert.equal(response.status, 200);
    assert.deepEqual(response.json.items.map(item => item.id), reversed);
    assert.deepEqual((await publicMenu(urban)).map(item => item.id), reversed);
    const partial = await menu(`/order?restaurantId=${urban}`, { method: 'PUT', body: { itemIds: [before[0]] } });
    assert.deepEqual(partial.json.items.map(item => item.id), [before[0], before[1]]);
    for (const itemIds of [[], 'abc', [before[0], before[0]], [`nope-${p}`]]) {
      const bad = await menu(`/order?restaurantId=${urban}`, { method: 'PUT', body: { itemIds } });
      assert.ok([400, 404].includes(bad.status), JSON.stringify(itemIds));
    }
    assert.equal((await menu(`/order?restaurantId=${urban}`, { method: 'PUT', body: { itemIds: ['secret-dish'] } })).status, 404);
  });

  await t.test('another partner cannot read or change this restaurant or its items; unknown ids are 404', async () => {
    const theirs = (path, options) => call(`/partner/menu${path}`, { token: other.token, ...options });
    assert.equal((await theirs(`?restaurantId=${urban}`)).status, 403);
    assert.equal((await theirs(`?restaurantId=${urban}`, { method: 'POST', body: { name: 'Hack', category: 'x', price: 1 } })).status, 403);
    assert.equal((await theirs(`/${pasta}?restaurantId=${urban}`, { method: 'PATCH', body: { price: 1 } })).status, 403);
    assert.equal((await theirs(`/${pasta}?restaurantId=${urban}`, { method: 'DELETE' })).status, 403);
    assert.equal((await theirs(`/${pasta}/availability?restaurantId=${urban}`, { method: 'PATCH', body: { available: false } })).status, 403);
    assert.equal((await theirs(`/order?restaurantId=${urban}`, { method: 'PUT', body: { itemIds: [pasta] } })).status, 403);
    // The item exists, but in the other partner's restaurant: pat's own restaurant has no such id.
    assert.equal((await menu(`/${foreignItem}?restaurantId=${urban}`, { method: 'PATCH', body: { price: 1 } })).status, 404);
    assert.equal((await menu(`/${foreignItem}?restaurantId=${foreign}`, { method: 'PATCH', body: { price: 1 } })).status, 403);
    assert.equal((await menu(`?restaurantId=missing-${p}`)).status, 404);
    assert.equal((await menu('?restaurantId=a%2Fb')).status, 400);
    const untouched = (await publicMenu(urban)).find(item => item.id === pasta);
    assert.equal(untouched.price, 1100);
  });

  await t.test('delete archives: hidden from customers and from the owner list, and no longer editable', async () => {
    const archived = await menu(`/${pasta}?restaurantId=${urban}`, { method: 'DELETE' });
    assert.equal(archived.status, 200);
    assert.equal(archived.json.item.status, 'archived');
    assert.equal(archived.json.item.isAvailable, false);
    assert.ok(!(await publicMenu(urban)).some(item => item.id === pasta));
    assert.ok(!(await menu(`?restaurantId=${urban}`)).json.items.some(item => item.id === pasta));
    assert.ok((await menu(`?restaurantId=${urban}&includeArchived=1`)).json.items.some(item => item.id === pasta));
    const again = await menu(`/${pasta}?restaurantId=${urban}`, { method: 'PATCH', body: { price: 5 } });
    assert.equal(again.status, 409);
    assert.equal(again.json.code, 'ITEM_ARCHIVED');
    assert.equal((await call(`/menu-items/${pasta}?restaurantId=${urban}`, { token: customer.token })).status, 404);
  });
});

test('partner store profile: several restaurants per owner, owner-only edits, open/closed', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const pat = await signUp('partner');
  const other = await signUp('partner');
  const customer = await signUp('customer');
  const p = suffix();
  const urban = await seedRestaurant(pat.uid, { id: `urban-${p}`, name: `Urban ${p}` });
  const spice = await seedRestaurant(pat.uid, { id: `spice-${p}`, name: `Spice ${p}` });
  const paused = await seedRestaurant(pat.uid, { id: `paused-${p}`, name: `Paused ${p}`, status: 'paused', acceptingOrders: false });
  const foreign = await seedRestaurant(other.uid, { id: `foreign-${p}` });
  const store = (path, options = {}) => call(path, { token: pat.token, ...options });

  assert.equal((await call('/partner/restaurants')).status, 401);
  assert.equal((await call('/partner/restaurant', { token: customer.token })).status, 403);

  const mine = await store('/partner/restaurants');
  assert.deepEqual(mine.json.restaurants.map(restaurant => restaurant.id).sort(), [paused, spice, urban].sort());
  assert.equal(mine.json.restaurants.find(restaurant => restaurant.id === paused).status, 'paused');
  assert.equal((await store(`/partner/restaurant?restaurantId=${spice}`)).json.restaurant.name, `Spice ${p}`);

  const edited = await store(`/partner/restaurant?restaurantId=${urban}`, {
    method: 'PATCH',
    body: {
      name: `Urban Bites ${p}`, description: 'New description', phone: '+92 300 1111111', address: '1 Mall Road', city: 'Lahore',
      cuisine: 'Burgers • Pizza', deliveryFee: 120, avgPrepMinutes: 25, acceptingOrders: false,
      location: { lat: 31.55, lng: 74.33 }, logoUrl: 'https://fixtures.foodmind.test/logo.png', coverUrl: 'https://fixtures.foodmind.test/cover.png',
      hours: [{ day: 1, open: '11:00', close: '23:00' }, { day: 0, closed: true }],
      ownerId: 'someone-else', status: 'paused', ratingAverage: 5,
    },
  });
  assert.equal(edited.status, 200);
  const restaurant = edited.json.restaurant;
  assert.equal(restaurant.name, `Urban Bites ${p}`);
  assert.equal(restaurant.phone, '+92 300 1111111');
  assert.equal(restaurant.deliveryFee, 120);
  assert.equal(restaurant.avgPrepMinutes, 25);
  assert.equal(restaurant.isOpen, false);
  assert.equal(restaurant.status, 'active', 'status is not partner-editable');
  assert.equal(restaurant.rating, 4.5, 'ratings are not partner-editable');
  assert.deepEqual(restaurant.location, { lat: 31.55, lng: 74.33 });
  assert.deepEqual(restaurant.hours, [{ day: 0, closed: true }, { day: 1, open: '11:00', close: '23:00', closed: false }]);

  const publicView = (await call(`/restaurants/${urban}`, { token: customer.token })).json.restaurant;
  assert.equal(publicView.logoUrl, 'https://fixtures.foodmind.test/logo.png');
  assert.equal(publicView.coverUrl, 'https://fixtures.foodmind.test/cover.png');
  assert.equal(publicView.name, `Urban Bites ${p}`);
  assert.equal(publicView.isOpen, false);
  assert.equal((await call(`/restaurants/${spice}`, { token: customer.token })).json.restaurant.isOpen, true, 'the other restaurant is untouched');

  const reopened = await store('/partner/restaurant', { method: 'PATCH', body: { restaurantId: urban, isAccepting: true } });
  assert.equal(reopened.json.restaurant.isOpen, true);

  const inactive = await store(`/partner/restaurant?restaurantId=${paused}`, { method: 'PATCH', body: { acceptingOrders: true } });
  assert.equal(inactive.status, 409);
  assert.equal(inactive.json.code, 'RESTAURANT_INACTIVE');

  assert.equal((await call(`/partner/restaurant?restaurantId=${urban}`, { method: 'PATCH', token: other.token, body: { name: 'Hijacked' } })).status, 403);
  assert.equal((await store(`/partner/restaurant?restaurantId=${foreign}`, { method: 'PATCH', body: { name: 'Hijacked' } })).status, 403);
  assert.equal((await store(`/partner/restaurant?restaurantId=missing-${p}`)).status, 404);
  for (const body of [{}, { name: '' }, { phone: 'abc' }, { deliveryFee: -1 }, { deliveryFee: 1.5 }, { avgPrepMinutes: 1 }, { location: { lat: 100, lng: 0 } }, { hours: [{ day: 9, open: '10:00', close: '11:00' }] }, { hours: [{ day: 1, open: '25:00', close: '11:00' }] }, { status: 'paused' }]) {
    assert.equal((await store(`/partner/restaurant?restaurantId=${urban}`, { method: 'PATCH', body })).status, 400, JSON.stringify(body));
  }
  assert.equal((await call(`/restaurants/${urban}`, { token: customer.token })).json.restaurant.name, `Urban Bites ${p}`);
});
