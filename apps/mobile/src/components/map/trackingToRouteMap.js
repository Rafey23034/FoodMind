const ACTIVE_RIDER_STATUSES = ['preparing', 'ready', 'picked_up'];
const point = value => (Number.isFinite(value?.lat) && Number.isFinite(value?.lng) ? { lat: value.lat, lng: value.lng } : null);

/**
 * Maps API data to the RouteMap props.
 *   order    an order as serialised by the API (customer, partner or rider shape)
 *   tracking optional GET /orders/:id/tracking body: { route, eta, estimatedDeliveryAt, routeUnavailable }
 *   rider    optional live position { lat, lng, updatedAt, simulated } (e.g. from the deliveryLocations listener);
 *            defaults to order.rider.location
 * The rider pin only exists for an ASSIGNED rider on an active order with a real position (no placeholder pin).
 */
export function routeMapPropsFromOrder(order, tracking = null, rider = undefined) {
  if (!order) return { pickup: null, dropoff: null };
  const pickupPoint = point(order.restaurantLocation);
  const dropoffPoint = point(order.destination?.location);
  const livePoint = point(rider ?? order.rider?.location);
  const live = rider ?? order.rider?.location;
  const riderActive = Boolean(order.rider) && ACTIVE_RIDER_STATUSES.includes(order.dbStatus);

  const route = tracking?.route && Array.isArray(tracking.route.coordinates) && tracking.route.coordinates.length >= 2 ? {
    coordinates: tracking.route.coordinates.map(({ lat, lng }) => [lng, lat]),
    distanceM: tracking.route.distanceM,
    etaMinutes: Number.isFinite(tracking.eta?.durationS) ? Math.ceil(tracking.eta.durationS / 60) : null,
    estimatedDeliveryAt: tracking.estimatedDeliveryAt ?? tracking.eta?.estimatedDeliveryAt ?? null,
  } : null;

  return {
    pickup: pickupPoint && { ...pickupPoint, label: order.restaurant || 'Restaurant', address: order.restaurantAddress || null },
    dropoff: dropoffPoint && { ...dropoffPoint, label: order.destination?.label || order.addressLabel || 'Delivery address', address: order.destination?.address || order.address || null },
    rider: riderActive && livePoint ? { ...livePoint, updatedAt: live.updatedAt ?? null, simulated: live.simulated === true } : undefined,
    route,
    routeUnavailable: route ? null : tracking?.routeUnavailable || null,
  };
}
