const { test } = require('node:test');
const assert = require('node:assert/strict');
const { apiOrderToLocal } = require('../src/domain/orderMap');
const { dishes } = require('../src/domain/catalog');

test('historic order keeps the server menu id even if a different bundled dish has the same name', () => {
  const order = apiOrderToLocal({ id: 'order', restaurantId: 'urban-bites', items: [{ id: '1', menuItemId: 'new-menu-id', name: dishes[0].name, price: 100, quantity: 1 }] });
  assert.equal(order.items[0].dishId, 'new-menu-id');
  assert.equal(order.items[0].menuItemId, 'new-menu-id');
});
