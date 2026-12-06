const test = require('node:test');
const assert = require('node:assert/strict');
const { computeQuote } = require('../src/contracts/pricing.js');
const { ContractError } = require('../src/contracts/errors.js');
const { menu, venue, pricing, catalogPricing, catalogRestaurant } = require('./fixtures.js');

const quote = (items, extra = {}) => computeQuote({ items, menu, restaurant: venue, pricing, ...extra });
const codeOf = fn => { try { fn(); } catch (error) { return error; } return null; };

test('matches the API formula: (unit + options) * qty, flat delivery, flat platform fee', () => {
  // Same bill as the DEMO-1034 sample order: 2 x Classic Smash + Loaded Fries = 2200 + 150 + 50.
  const result = quote([{ menuItemId: 'classic-smash', quantity: 2 }, { menuItemId: 'loaded-fries', quantity: 1 }]);
  assert.equal(result.subtotal, 2200);
  assert.equal(result.deliveryFee, 150);
  assert.equal(result.platformFee, 50);
  assert.equal(result.discount, 0);
  assert.equal(result.discountAmount, 0);
  assert.equal(result.total, 2400);
  assert.equal(result.restaurantId, 'urban-bites');
});

test('matches the DEMO-1033 sample order total', () => {
  const result = quote([{ menuItemId: 'fire-burger' }, { menuItemId: 'loaded-fries' }]);
  assert.equal(result.total, 1440);
});

test('option prices are added per unit before multiplying by quantity', () => {
  const result = quote([{ menuItemId: 'zinger-burger', quantity: 2, optionIds: ['extra-chicken'] }]);
  const [line] = result.items;
  assert.deepEqual(line, {
    menuItemId: 'zinger-burger',
    name: 'Zinger Burger',
    quantity: 2,
    unitPrice: 790,
    optionsPrice: 200,
    lineTotal: 1980,
    options: [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200 }],
  });
  assert.equal(result.subtotal, 1980);
  assert.equal(result.total, 1980 + 150 + 50);
});

test('equals the mobile selectBill formula for an available cart', () => {
  const cart = [{ id: 'creamy-pasta-extra', dishId: 'creamy-pasta', quantity: 2 }, { id: 'loaded-fries', dishId: 'loaded-fries', quantity: 3 }];
  const mobileSubtotal = (1050 + catalogPricing.extraChicken) * 2 + 420 * 3;
  const mobileTotal = mobileSubtotal + catalogRestaurant.deliveryFee + catalogPricing.platformFee;
  const result = quote([
    { dishId: cart[0].dishId, quantity: 2, optionIds: ['extra-chicken'] },
    { dishId: cart[1].dishId, quantity: 3 },
  ]);
  assert.equal(result.subtotal, mobileSubtotal);
  assert.equal(result.total, mobileTotal);
});

test('item ids accept menuItemId, dishId or id (in that order) and numbers become strings', () => {
  const numericMenu = [{ id: 7, name: 'Soup', price: 300, available: true, options: [] }];
  const result = computeQuote({ items: [{ id: 7, quantity: 1 }], menu: numericMenu, restaurant: venue, pricing });
  assert.equal(result.items[0].menuItemId, '7');
  const aliased = quote([{ menuItemId: 'fire-burger', dishId: 'loaded-fries', id: 'zinger-burger' }]);
  assert.equal(aliased.items[0].menuItemId, 'fire-burger');
});

test('line order is preserved and repeated dishes stay separate lines', () => {
  const result = quote([{ menuItemId: 'fire-burger' }, { menuItemId: 'loaded-fries' }, { menuItemId: 'fire-burger', quantity: 2 }]);
  assert.deepEqual(result.items.map(line => [line.menuItemId, line.quantity]), [['fire-burger', 1], ['loaded-fries', 1], ['fire-burger', 2]]);
  assert.equal(result.subtotal, 820 + 420 + 1640);
});

test('quantity defaults to 1 and is bounded to 1..99 integers', () => {
  assert.equal(quote([{ menuItemId: 'fire-burger' }]).items[0].quantity, 1);
  assert.equal(quote([{ menuItemId: 'fire-burger', quantity: 99 }]).items[0].quantity, 99);
  for (const quantity of [0, -1, 100, 1.5, 'abc', NaN, null]) {
    assert.equal(codeOf(() => quote([{ menuItemId: 'fire-burger', quantity }]))?.code, 'INVALID_QUANTITY', String(quantity));
  }
});

test('empty or malformed carts are rejected', () => {
  assert.equal(codeOf(() => quote([]))?.code, 'EMPTY_CART');
  assert.equal(codeOf(() => quote(undefined))?.code, 'EMPTY_CART');
  assert.equal(codeOf(() => quote([{ quantity: 1 }]))?.code, 'INVALID_ID');
  assert.equal(codeOf(() => quote([{ menuItemId: 'a/b' }]))?.code, 'INVALID_ID');
  assert.equal(codeOf(() => quote([null]))?.code, 'INVALID_ITEM');
});

test('unknown, unavailable, deleted or other-restaurant dishes are rejected, never skipped', () => {
  const dishes = (patch) => menu.map(dish => (dish.id === 'fire-burger' ? { ...dish, ...patch } : dish));
  const run = list => computeQuote({ items: [{ menuItemId: 'fire-burger' }], menu: list, restaurant: venue, pricing });
  assert.equal(codeOf(() => quote([{ menuItemId: 'nope' }]))?.code, 'ITEM_UNAVAILABLE');
  assert.equal(codeOf(() => run(dishes({ available: false })))?.code, 'ITEM_UNAVAILABLE');
  assert.equal(codeOf(() => run(dishes({ deletedAt: '2026-01-01T00:00:00Z' })))?.code, 'ITEM_UNAVAILABLE');
  assert.equal(codeOf(() => run(dishes({ restaurantId: 'someone-else' })))?.code, 'ITEM_UNAVAILABLE');
});

test('unavailable, foreign or duplicated options are rejected', () => {
  assert.equal(codeOf(() => quote([{ menuItemId: 'loaded-fries', optionIds: ['extra-chicken'] }]))?.code, 'OPTION_UNAVAILABLE');
  assert.equal(codeOf(() => quote([{ menuItemId: 'zinger-burger', optionIds: ['missing'] }]))?.code, 'OPTION_UNAVAILABLE');
  assert.equal(codeOf(() => quote([{ menuItemId: 'zinger-burger', optionIds: ['extra-chicken', 'extra-chicken'] }]))?.code, 'INVALID_OPTION');
  const off = menu.map(dish => (dish.id === 'zinger-burger' ? { ...dish, options: [{ ...dish.options[0], available: false }] } : dish));
  assert.equal(codeOf(() => computeQuote({ items: [{ menuItemId: 'zinger-burger', optionIds: ['extra-chicken'] }], menu: off, restaurant: venue, pricing }))?.code, 'OPTION_UNAVAILABLE');
});

test('restaurant must be active (400) and accepting orders (409)', () => {
  const inactive = codeOf(() => quote([{ menuItemId: 'fire-burger' }], { restaurant: { ...venue, status: 'pending' } }));
  assert.equal(inactive.code, 'RESTAURANT_UNAVAILABLE');
  assert.equal(inactive.status, 400);
  const closed = codeOf(() => quote([{ menuItemId: 'fire-burger' }], { restaurant: { ...venue, isAcceptingOrders: false } }));
  assert.equal(closed.code, 'RESTAURANT_CLOSED');
  assert.equal(closed.status, 409);
  assert.ok(closed instanceof ContractError);
});

test('money must be whole, non-negative rupees', () => {
  const bad = patch => menu.map(dish => (dish.id === 'fire-burger' ? { ...dish, ...patch } : dish));
  assert.equal(codeOf(() => computeQuote({ items: [{ menuItemId: 'fire-burger' }], menu: bad({ price: 820.5 }), restaurant: venue, pricing }))?.code, 'INVALID_MONEY');
  assert.equal(codeOf(() => computeQuote({ items: [{ menuItemId: 'fire-burger' }], menu: bad({ price: 0 }), restaurant: venue, pricing }))?.code, 'INVALID_MONEY');
  assert.equal(codeOf(() => quote([{ menuItemId: 'fire-burger' }], { restaurant: { ...venue, deliveryFee: -1 } }))?.code, 'INVALID_MONEY');
  assert.equal(codeOf(() => quote([{ menuItemId: 'fire-burger' }], { pricing: { platformFee: 12.5 } }))?.code, 'INVALID_MONEY');
  assert.equal(codeOf(() => quote([{ menuItemId: 'fire-burger' }], { pricing: undefined }))?.code, 'INVALID_MONEY');
});

test('voucher takes rupees off, capped at the subtotal, and total = subtotal + fees - discount', () => {
  const items = [{ menuItemId: 'classic-smash', quantity: 2 }, { menuItemId: 'loaded-fries' }];
  const small = quote(items, { voucher: { id: 'v1', value: 300 } });
  assert.equal(small.discount, 300);
  assert.equal(small.total, 2200 + 150 + 50 - 300);
  const huge = quote([{ menuItemId: 'loaded-fries' }], { voucher: { id: 'v2', value: 5000 } });
  assert.equal(huge.discount, 420);
  assert.equal(huge.total, 150 + 50);
  assert.equal(small.voucherId, 'v1');
  assert.equal(quote(items).voucherId, null);
});

test('voucher must be unexpired, unredeemed, unattached and owned by the customer', () => {
  const items = [{ menuItemId: 'loaded-fries' }];
  const now = '2026-12-06T10:00:00Z';
  const run = (voucher, extra = {}) => codeOf(() => quote(items, { voucher, now, customerId: 'u1', ...extra }));
  assert.equal(run({ id: 'v', value: 100, ownerId: 'u1', expiresAt: '2026-12-07T00:00:00Z' }), null);
  assert.equal(run({ id: 'v', value: 100, expiresAt: '2026-12-06T09:00:00Z' })?.code, 'VOUCHER_EXPIRED');
  assert.equal(run({ id: 'v', value: 100, expiresAt: 'garbage' })?.code, 'VOUCHER_INVALID');
  assert.equal(run({ id: 'v', value: 100, redeemedAt: '2026-12-01T00:00:00Z' })?.code, 'VOUCHER_USED');
  assert.equal(run({ id: 'v', value: 100, orderId: 'o9' })?.code, 'VOUCHER_USED');
  assert.equal(run({ id: 'v', value: 100, ownerId: 'u2' })?.code, 'VOUCHER_INVALID');
  assert.equal(run({ id: 'v', value: 100, ownerId: 'u1' }, { customerId: undefined })?.code, 'VOUCHER_INVALID');
  assert.equal(run({ id: 'v', value: 0 })?.code, 'VOUCHER_INVALID');
  assert.equal(run({ id: 'v', value: 10.5 })?.code, 'VOUCHER_INVALID');
});

test('snapshots are detached copies: later menu edits cannot change a returned quote', () => {
  const copy = menu.map(dish => ({ ...dish, options: dish.options.map(option => ({ ...option })) }));
  const result = computeQuote({ items: [{ menuItemId: 'zinger-burger', optionIds: ['extra-chicken'] }], menu: copy, restaurant: venue, pricing });
  copy.find(dish => dish.id === 'zinger-burger').price = 1;
  copy.find(dish => dish.id === 'zinger-burger').options[0].priceDelta = 1;
  assert.equal(result.items[0].unitPrice, 790);
  assert.equal(result.items[0].options[0].priceDelta, 200);
  assert.ok(Object.isFrozen(result.items[0]));
});

test('menu may be passed as a Map keyed by id', () => {
  const asMap = new Map(menu.map(dish => [dish.id, dish]));
  const result = computeQuote({ items: [{ menuItemId: 'fire-burger' }], menu: asMap, restaurant: venue, pricing });
  assert.equal(result.total, 820 + 150 + 50);
});
