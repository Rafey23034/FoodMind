const repos = { orders: require('../repos/orders'), reviews: require('../repos/reviews') };
const maps = require('./maps');
const { serializeOrder } = require('../utils/serialize-orders');

// What the routes need on top of repos/orders: JSON for one viewer, tracking and the order map.
// `viewer` is req.user ({ id, role, email }); the repo checks that the viewer is a participant of the order.
const actorOf = viewer => ({ role: viewer.role, id: viewer.id });
const FINISHED = ['delivered', 'cancelled', 'rejected'];
const RIDER_ON_THE_MOVE = ['preparing', 'ready', 'picked_up'];
const coords = value => (Number.isFinite(value?.lat) && Number.isFinite(value?.lng) ? { lat: value.lat, lng: value.lng } : null);

// Serializes already-authorised orders with the private context this viewer may see: the pickup code for the
// owning partner, the live rider position, and the customer's own review.
async function present(viewer, orders) {
  return Promise.all(orders.map(async order => {
    const riderActive = Boolean(order.riderId) && RIDER_ON_THE_MOVE.includes(order.status);
    const [pickup, riderLocation, review] = await Promise.all([
      viewer.role === 'partner' && riderActive && order.status !== 'picked_up'
        ? repos.orders.getPickupCode({ orderId: order.id, actor: actorOf(viewer) })
        : null,
      riderActive ? repos.orders.getDeliveryLocation(order.id) : null,
      viewer.role === 'customer' && order.reviewed ? repos.reviews.getReview({ orderId: order.id, customerId: viewer.id }) : null,
    ]);
    return serializeOrder(order, { viewer, pickupCode: pickup?.pickupCode ?? null, riderLocation, review });
  }));
}

async function listFor(viewer) {
  return present(viewer, await repos.orders.listOrders({ actor: actorOf(viewer) }));
}

async function getFor(viewer, orderId) {
  const [presented] = await present(viewer, [await repos.orders.getOrder({ orderId, actor: actorOf(viewer) })]);
  return presented;
}

// Presents an order the repo has just changed (the transition already enforced ownership).
async function presentOne(viewer, order) {
  return (await present(viewer, [order]))[0];
}

const unavailable = () => (maps.isConfigured()
  ? { code: 'ROUTE_UNAVAILABLE', message: 'A route could not be calculated right now.' }
  : { code: 'MAPBOX_NOT_CONFIGURED', message: 'Route and arrival time are unavailable: Mapbox is not configured on the server.' });

/**
 * Order plus route and ETA. The ETA is real or absent: without a Mapbox route, `route`, `eta` and
 * `estimatedDeliveryAt` are null and `routeUnavailable` says why (the app must not invent a time).
 * While the rider is carrying the food the route starts at their last reported position.
 */
async function trackOrder(viewer, orderId) {
  const order = await repos.orders.getOrder({ orderId, actor: actorOf(viewer) });
  const presented = await presentOne(viewer, order);
  if (FINISHED.includes(order.status)) {
    return { order: presented, route: null, eta: null, estimatedDeliveryAt: order.status === 'delivered' ? order.deliveredAt ?? order.updatedAt : null, routeUnavailable: null };
  }

  const riderPoint = coords(presented.rider?.location);
  const origin = order.status === 'picked_up' && riderPoint ? riderPoint : coords(order.restaurantLocation);
  const route = await maps.computeRoute(origin, coords(order.address));
  if (!route) return { order: presented, route: null, eta: null, estimatedDeliveryAt: null, routeUnavailable: unavailable() };

  const now = Date.now();
  const readyAt = order.status !== 'picked_up' && order.estimatedReadyAt ? new Date(order.estimatedReadyAt).getTime() : now;
  const estimatedDeliveryAt = new Date(Math.max(now, readyAt) + route.durationS * 1000).toISOString();
  return { order: presented, route, eta: { durationS: route.durationS, estimatedDeliveryAt }, estimatedDeliveryAt, routeUnavailable: null };
}

// One map for everyone on the order: restaurant, customer and, while delivering, the rider. PNG bytes or null.
async function mapImage(viewer, orderId, size) {
  const order = await repos.orders.getOrder({ orderId, actor: actorOf(viewer) });
  const restaurantPoint = coords(order.restaurantLocation);
  const destination = coords(order.address);
  const active = !FINISHED.includes(order.status);
  const riderPoint = active && order.riderId ? coords(await repos.orders.getDeliveryLocation(order.id)) : null;
  const route = active ? await maps.computeRoute(restaurantPoint, destination) : null;
  const markers = [
    restaurantPoint && { ...restaurantPoint, icon: 'restaurant', color: 'fa542b' },
    destination && { ...destination, icon: 'home', color: '211b18' },
    riderPoint && { ...riderPoint, icon: 'bicycle', color: '239b66' },
  ].filter(Boolean);
  return maps.staticMap({ line: route?.coordinates || [], markers, ...size });
}

module.exports = { present, presentOne, listFor, getFor, trackOrder, mapImage };
