const { apiOrderToLocal, orderStatusLabel } = require('@foodmind/core');

test('maps API order to local shape with stable string IDs', () => {
  const local = apiOrderToLocal({
    id: 12,
    restaurant: 'Urban Bites',
    customerEmail: 'demo@food.com',
    items: [{ id: 1, menuItemId: 2, name: 'Fire Burger', price: 500, quantity: 2, options: [] }],
  });
  expect(local.id).toBe('12');
  expect(local.source).toBe('api');
  expect(local.items[0].quantity).toBe(2);
  expect(local.items[0].menuItemId).toBe('2');
});

test('formats known order status labels consistently', () => {
  expect(orderStatusLabel({ status: 'Ready for pickup' })).toMatch(/ready/i);
});
