// Named, role-scoped realtime queries. Each factory returns a descriptor { name, key, scope, spec, map } for
// createSubscriptionManager. `spec` is a plain, adapter-neutral query description:
//   { path, group?, where: [{ field, op, value }], orderBy: [{ field, direction }], limit }
// ('__name__' as a field means the document id). Every list query carries the ownership constraint that
// firestore.rules requires (rules are not filters), so a query for another role or user is rejected server-side too.
const mappers = require('./mappers');

const PARTICIPANT_FIELD = { customer: 'customerId', partner: 'partnerId', rider: 'riderId' };
const ACTIVE_RIDER_STATUSES = ['preparing', 'ready', 'picked_up'];

const eq = (field, value) => ({ field, op: '==', value });
const byNewest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

function assertUser(user, roles) {
  if (!user?.id || typeof user.id !== 'string' || !roles.includes(user.role)) {
    throw new TypeError(`This realtime query needs a signed-in ${roles.join(' or ')} (got ${user?.role || 'nobody'}).`);
  }
}

function assertId(value, label) {
  if (typeof value !== 'string' || !value || value.includes('/')) throw new TypeError(`A valid ${label} is required.`);
  return value;
}

// role + uid + query name (+ argument): two accounts, or two roles of one device, can never share a subscription.
const keyFor = (scope, name, arg) => [scope, name, arg].filter(part => part != null && part !== '').join('|');
const userScope = user => `${user.role}:${user.id}`;

function descriptor({ name, scope, arg, spec, map, throttleMs }) {
  return { name, scope, key: keyFor(scope, name, arg), spec, map, ...(throttleMs != null ? { throttleMs } : {}) };
}

const docs = (list, convert) => list.map(doc => convert(mappers.fromDoc(doc)));

// How this viewer sees an order document.
function orderMapper(user) {
  if (user.role === 'rider') return doc => mappers.riderOrder(doc);
  return doc => mappers.serializeOrder(doc, { viewer: user });
}

// Default list sizes; order(id) uses the same so it shares the list listener.
const ORDER_LIST_LIMIT = { customer: 50, partner: 100, rider: 50 };

function participantOrders(user, name, { limit, where = [], orderBy = [{ field: 'createdAt', direction: 'desc' }], sort = false } = {}) {
  const convert = orderMapper(user);
  return descriptor({
    name,
    scope: userScope(user),
    arg: name === 'orders' && limit && limit !== ORDER_LIST_LIMIT[user.role] ? `limit${limit}` : undefined, // a custom size is a different query
    spec: { path: 'orders', where: [eq(PARTICIPANT_FIELD[user.role], user.id), ...where], orderBy, ...(limit ? { limit } : {}) },
    map: list => {
      const orders = docs(list, convert);
      return sort ? orders.sort(byNewest) : orders;
    },
  });
}

const realtimeQueries = {
  // ---- customer
  customerOrders(user, { limit = 50 } = {}) {
    assertUser(user, ['customer']);
    return participantOrders(user, 'orders', { limit });
  },

  // ---- partner (restaurant owner)
  partnerOrders(user, { limit = 100 } = {}) {
    assertUser(user, ['partner']);
    return participantOrders(user, 'orders', { limit });
  },

  partnerRestaurants(user) {
    assertUser(user, ['partner']);
    return descriptor({
      name: 'restaurants', scope: userScope(user),
      spec: { path: 'restaurants', where: [eq('ownerId', user.id)] },
      map: list => docs(list, mappers.restaurant),
    });
  },

  // The owner's whole menu of one restaurant, including archived items and unavailable add-ons.
  partnerMenu(user, restaurantId) {
    assertUser(user, ['partner']);
    const id = assertId(restaurantId, 'restaurant id');
    return descriptor({
      name: 'menu', scope: userScope(user), arg: id,
      spec: { path: `restaurants/${id}/menuItems`, where: [eq('ownerId', user.id)] },
      map: list => docs(list, doc => mappers.menuItem(doc, { forOwner: true })).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    });
  },

  // ---- rider
  // Delivered/active history of the signed-in rider (assigned orders only).
  riderOrders(user, { limit = 50 } = {}) {
    assertUser(user, ['rider']);
    return participantOrders(user, 'orders', { limit });
  },

  // The order the rider is delivering right now (preparing/ready/picked_up). Newest first; `[0]` is the current one.
  riderActiveOrders(user) {
    assertUser(user, ['rider']);
    return participantOrders(user, 'activeOrders', {
      limit: 10, orderBy: [], sort: true, where: [{ field: 'status', op: 'in', value: ACTIVE_RIDER_STATUSES }],
    });
  },

  // Pending offers addressed to this rider; consumers drop expired ones (expiresAt) because no snapshot arrives at expiry.
  riderOffers(user) {
    assertUser(user, ['rider']);
    return descriptor({
      name: 'offers', scope: userScope(user),
      spec: { path: 'deliveryOffers', where: [eq('riderId', user.id), eq('status', 'pending')], limit: 10 },
      map: list => docs(list, mappers.riderOffer).sort((a, b) => String(b.expiresAt || '').localeCompare(String(a.expiresAt || ''))),
    });
  },

  // ---- one order (any participant). Rules reject list queries that filter on documentId() when the document is
  // missing (evaluation error), so this is NOT a per-id query: it is the participant's own order list (the same
  // descriptor and key as customerOrders / partnerOrders / riderOrders, so the listener is shared) plus a client
  // selector. `select(listData)` returns [order] or [] (a missing/foreign order is simply empty). Orders older than
  // the list limit are not found; the screen can fall back to the API for those.
  order(user, orderId) {
    assertUser(user, ['customer', 'partner', 'rider']);
    const id = assertId(orderId, 'order id');
    const list = participantOrders(user, 'orders', { limit: ORDER_LIST_LIMIT[user.role] });
    return { ...list, orderId: id, select: data => (data || []).filter(order => order.id === id) };
  },

  // Every rider position document the participant may read (deliveryLocations carries customerId, partnerId and
  // riderId, one document per order, created at the first ping). Same query-not-get reasoning as order().
  deliveryLocations(user) {
    assertUser(user, ['customer', 'partner', 'rider']);
    return descriptor({
      name: 'locations', scope: userScope(user),
      spec: { path: 'deliveryLocations', where: [eq(PARTICIPANT_FIELD[user.role], user.id)] },
      map: list => docs(list, mappers.deliveryLocation).filter(Boolean),
    });
  },

  // One order's rider position: the shared `deliveryLocations` listener plus a selector ([location] or []).
  deliveryLocation(user, orderId) {
    const id = assertId(orderId, 'order id');
    return { ...realtimeQueries.deliveryLocations(user), orderId: id, select: data => (data || []).filter(location => location.orderId === id) };
  },
  // ---- public catalogue (anyone, even signed out; status must be 'active' to satisfy the rules)
  activeRestaurants() {
    return descriptor({
      name: 'activeRestaurants', scope: 'public',
      spec: { path: 'restaurants', where: [eq('status', 'active')] },
      map: list => docs(list, mappers.restaurant).sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name)),
    });
  },

  restaurantMenu(restaurantId, { restaurantName = null } = {}) {
    const id = assertId(restaurantId, 'restaurant id');
    return descriptor({
      name: 'menu', scope: 'public', arg: id,
      spec: { path: `restaurants/${id}/menuItems`, where: [eq('status', 'active')] },
      map: list => docs(list, doc => mappers.menuItem(doc, { restaurantName })).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    });
  },
};

module.exports = { realtimeQueries, PARTICIPANT_FIELD, ACTIVE_RIDER_STATUSES, ORDER_LIST_LIMIT, keyFor };
