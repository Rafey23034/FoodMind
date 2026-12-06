const test = require('node:test');
const assert = require('node:assert/strict');
const { riderStatus, riderOffer, riderOrder } = require('../src/utils/serialize-rider');

const order = {
  id: 'o1', customerId: 'c1', partnerId: 'p1', riderId: 'r1', restaurantId: 'rest1', status: 'picked_up',
  restaurantName: 'Urban Bites', restaurantAddress: 'Fictional Plaza', restaurantPhone: '+92000', restaurantLocation: { lat: 31.52, lng: 74.35 },
  customerName: 'Customer One', customerPhone: '+92111',
  address: { id: 'a1', label: 'Home', address: 'House 0, Street', lat: 31.47, lng: 74.27, instructions: 'Ring' },
  rider: { id: 'r1', name: 'Rider One', phone: '+92222', vehicle: 'Bike' },
  items: [{ menuItemId: 'm1', name: 'Pasta', quantity: 2, unitPrice: 1000, optionsPrice: 200, lineTotal: 2400, options: [{ id: 'x', name: 'Chicken', priceDelta: 200 }] }],
  subtotal: 2400, deliveryFee: 150, platformFee: 50, discount: 0, total: 2600, paymentMethod: 'cash', note: 'Ring the bell',
  createdAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:30:00.000Z',
};

test('rider order keeps the shape the rider app reads and never carries the pickup code', () => {
  const shaped = riderOrder({ ...order, pickupCode: '1234' }, { riderLocation: { lat: 31.5, lng: 74.3, accuracyM: 5, simulated: true } });
  assert.equal(shaped.id, 'o1');
  assert.equal(shaped.status, 'On the way');
  assert.equal(shaped.dbStatus, 'picked_up');
  assert.equal(shaped.partnerStage, 'picked-up');
  assert.equal(shaped.restaurant, 'Urban Bites');
  assert.equal(shaped.address, 'House 0, Street');
  assert.equal(shaped.customerName, 'Customer One');
  assert.equal(shaped.customerNote, 'Ring the bell');
  assert.equal(shaped.pickupCode, null);
  assert.equal(JSON.stringify(shaped).includes('1234'), false);
  assert.deepEqual(shaped.rider.location, { lat: 31.5, lng: 74.3, simulated: true, updatedAt: null, accuracyM: 5 });
  assert.deepEqual(shaped.items[0], {
    id: '0', menuItemId: 'm1', dishId: 'm1', restaurantId: null, name: 'Pasta', unitPrice: 1000, optionsPrice: 200, price: 1200,
    quantity: 2, lineTotal: 2400, options: [{ id: 'x', name: 'Chicken', priceDelta: 200 }],
  });
  assert.equal(shaped.total, 2600);
  assert.ok(shaped.deliveryDistanceM > 5000 && shaped.deliveryDistanceM < 15000, 'straight-line distance between pickup and drop-off');
  assert.deepEqual(shaped.destination.location, { lat: 31.47, lng: 74.27 });
});

test('an unassigned or location-less order serializes without throwing', () => {
  const shaped = riderOrder({ ...order, riderId: null, rider: null, status: 'ready', restaurantLocation: null, items: undefined });
  assert.equal(shaped.rider, null);
  assert.equal(shaped.restaurantLocation, null);
  assert.equal(shaped.deliveryDistanceM, null);
  assert.deepEqual(shaped.items, []);
  assert.equal(shaped.isPaid, false);
});

test('rider status exposes the legacy keys plus approval and the simulation flag', () => {
  const shaped = riderStatus({
    id: 'r1', name: 'Rider One', phone: '+92222', vehicle: 'Bike', city: 'Lahore', vehicleRegistration: 'ABC-123', approved: true, isOnline: true,
    ratingAverage: 4.8, location: { lat: 31.5, lng: 74.3 }, locationSimulated: true, locationUpdatedAt: '2026-12-06T10:00:00.000Z',
  });
  assert.equal(shaped.status, 'active');
  assert.equal(shaped.vehicleType, 'Bike');
  assert.equal(shaped.city, 'Lahore');
  assert.equal(shaped.vehicleRegistration, 'ABC-123');
  assert.equal(shaped.isOnline, true);
  assert.equal(shaped.locationSimulated, true);
  assert.equal(riderStatus({ id: 'r2', approved: false, isOnline: false, vehicle: null, location: null }).status, 'pending');
});

test('offer shape carries pickup summary only', () => {
  const shaped = riderOffer({
    id: 'o1_r1', orderId: 'o1', riderId: 'r1', status: 'pending', distanceM: 320, deliveryFee: 150, restaurantId: 'rest1',
    restaurant: { name: 'Urban Bites', address: 'Fictional Plaza', location: { lat: 31.52, lng: 74.35 } },
    destination: { location: { lat: 31.47, lng: 74.27 } }, expiresAt: '2026-12-06T10:00:30.000Z',
  });
  assert.deepEqual(shaped, {
    id: 'o1_r1', orderId: 'o1', distanceM: 320, deliveryFee: 150, expiresAt: '2026-12-06T10:00:30.000Z',
    restaurant: { id: 'rest1', name: 'Urban Bites', address: 'Fictional Plaza', location: { lat: 31.52, lng: 74.35 } },
  });
});

test('assigned rider location retains simulation and freshness metadata', () => {
  const location = { lat: 31.5, lng: 74.3, simulated: true, updatedAt: '2026-12-06T12:00:00Z', accuracyM: 15 };
  const result = riderOrder({ id: 'order-1', riderId: 'rider-1', status: 'picked_up' }, { riderLocation: location });
  assert.deepEqual(result.rider.location, location);
  assert.equal(result.pickupCode, null);
});
