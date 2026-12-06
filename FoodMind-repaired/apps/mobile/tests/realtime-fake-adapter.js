// A fake Firestore adapter that behaves like onSnapshot for the realtime tests: each subscribe() opens a listener
// the test can feed with snapshots or errors, and unsubscribe() really detaches it.
function createFakeAdapter() {
  const listeners = [];
  const adapter = {
    listeners,
    subscribe: jest.fn((spec, handlers) => {
      const listener = { spec, handlers, active: true };
      listeners.push(listener);
      return jest.fn(() => { listener.active = false; });
    }),
    active: () => listeners.filter(listener => listener.active),
    // The newest still-attached listener (optionally of one collection path).
    latest: path => [...listeners].reverse().find(listener => listener.active && (!path || listener.spec.path === path)),
    emit(docs, meta = { fromCache: false }, path) {
      const listener = adapter.latest(path);
      if (!listener) throw new Error(`No active listener${path ? ` for ${path}` : ''}`);
      listener.handlers.onNext(docs, meta);
    },
    fail(error, path) {
      const listener = adapter.latest(path);
      if (!listener) throw new Error(`No active listener${path ? ` for ${path}` : ''}`);
      listener.handlers.onError(error);
    },
  };
  return adapter;
}

const orderDoc = (id, extra = {}) => ({
  id,
  data: {
    customerId: 'cust-1', partnerId: 'partner-1', riderId: null, restaurantId: 'rest-1', restaurantName: 'Urban Bites',
    restaurantLocation: { lat: 31.47, lng: 74.27 }, address: { id: 'a1', label: 'Home', address: '12 Lake Road', lat: 31.48, lng: 74.3, instructions: '' },
    items: [{ menuItemId: 'dish-1', name: 'Zinger', unitPrice: 500, optionsPrice: 50, quantity: 2, lineTotal: 1100, options: [{ id: 'o1', name: 'Extra Chicken', priceDelta: 50 }] }],
    subtotal: 1100, deliveryFee: 100, platformFee: 20, discount: 0, total: 1220, paymentMethod: 'cash', note: '',
    status: 'placed', createdAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:00:00.000Z',
    ...extra,
  },
});

const customer = { id: 'cust-1', role: 'customer', email: 'customer@demo.foodmind.test' };
const partner = { id: 'partner-1', role: 'partner', email: 'partner@demo.foodmind.test' };
const rider = { id: 'rider-1', role: 'rider', email: 'rider@demo.foodmind.test' };

module.exports = { createFakeAdapter, orderDoc, customer, partner, rider };
