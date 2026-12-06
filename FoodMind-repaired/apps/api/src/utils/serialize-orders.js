// Firestore order documents (already plain: timestamps are ISO strings, see repos/common.js) -> the JSON the
// apps consume (apiOrderToLocal in packages/core/src/domain/orderMap.js). Ids are Firestore document ids.
const CUSTOMER_STATUS = {
  placed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Preparing',
  picked_up: 'On the way',
  delivered: 'Delivered',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

const PARTNER_STAGE = {
  placed: 'new',
  preparing: 'preparing',
  ready: 'ready',
  picked_up: 'picked-up',
  delivered: 'delivered',
  rejected: 'rejected',
  cancelled: 'rejected',
};

const point = value => (Number.isFinite(value?.lat) && Number.isFinite(value?.lng) ? { lat: value.lat, lng: value.lng } : null);
const textOrNull = value => (value === undefined || value === '' ? null : value);

function serializeItem(item, index, restaurantId) {
  const options = (item.options || []).map(option => ({ id: String(option.id), name: option.name, priceDelta: option.priceDelta }));
  return {
    id: String(index + 1),
    menuItemId: String(item.menuItemId),
    dishId: String(item.menuItemId),
    restaurantId: String(restaurantId),
    name: item.name,
    unitPrice: item.unitPrice,
    optionsPrice: item.optionsPrice,
    price: item.unitPrice + item.optionsPrice,
    quantity: item.quantity,
    lineTotal: item.lineTotal,
    options,
  };
}

function serializeRider(order, riderLocation) {
  if (!order.riderId) return null;
  return {
    id: String(order.riderId),
    name: order.rider?.name ?? null,
    phone: order.rider?.phone ?? null,
    vehicle: order.rider?.vehicle ?? null,
    location: point(riderLocation) && { ...point(riderLocation), simulated: Boolean(riderLocation.simulated), updatedAt: riderLocation.updatedAt ?? null },
  };
}

const serializeReview = review => review && {
  restaurantRating: review.restaurantRating,
  riderRating: review.riderRating ?? null,
  comment: review.comment ?? null,
  createdAt: review.createdAt ?? null,
  updatedAt: review.updatedAt ?? null,
};

/**
 * `viewer` is the signed-in { role, id, email } the JSON is for; the caller has already checked access.
 * Optional context: `pickupCode` (only ever passed for the owning partner), `riderLocation` (deliveryLocations
 * document) and `review` (the customer's own review).
 * The customer's e-mail comes from the viewer: the order document does not store it, and the app matches
 * "my orders" on it. Other participants get null.
 */
function serializeOrder(order, { viewer, pickupCode = null, riderLocation = null, review = null } = {}) {
  const address = order.address || {};
  return {
    id: String(order.id),
    customerId: String(order.customerId),
    customerName: order.customerName ?? null,
    customerEmail: viewer?.role === 'customer' ? viewer.email ?? null : null,
    customerPhone: order.customerPhone ?? null,
    restaurantId: String(order.restaurantId),
    restaurant: order.restaurantName ?? null,
    restaurantPhone: order.restaurantPhone ?? null,
    restaurantAddress: order.restaurantAddress ?? null,
    restaurantLocation: point(order.restaurantLocation),
    status: CUSTOMER_STATUS[order.status] || order.status,
    dbStatus: order.status,
    partnerStage: PARTNER_STAGE[order.status] || 'new',
    rider: serializeRider(order, riderLocation),
    items: (order.items || []).map((item, index) => serializeItem(item, index, order.restaurantId)),
    address: address.address ?? null,
    addressLabel: address.label ?? null,
    destination: { label: address.label ?? null, address: address.address ?? null, instructions: address.instructions ?? '', location: point(address) },
    deliveryDistanceM: order.deliveryDistanceM ?? null,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    platformFee: order.platformFee,
    discountAmount: order.discount ?? 0,
    voucherId: order.voucherId ?? null,
    total: order.total,
    payment: order.paymentMethod ?? 'cash',
    isPaid: order.status === 'delivered',
    customerNote: order.note ?? '',
    prepMinutes: order.prepMinutes ?? null,
    delayMinutes: order.delayMinutes ?? 0,
    estimatedReadyAt: order.estimatedReadyAt ?? null,
    pickupCode,
    proofPhotoUrl: textOrNull(order.proofPhotoUrl) ?? null,
    rejectionReason: textOrNull(order.rejectionReason) ?? null,
    reviewed: order.reviewed === true,
    review: serializeReview(review),
    createdAt: order.createdAt ?? null,
    updatedAt: order.updatedAt ?? null,
  };
}

module.exports = { serializeOrder, serializeReview, CUSTOMER_STATUS, PARTNER_STAGE };
