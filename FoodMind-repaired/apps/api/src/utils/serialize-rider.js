const { distanceMeters } = require('./geo');

// JSON shapes the rider app reads (same keys the MySQL API used), built from Firestore documents whose
// timestamps are already ISO strings (repos/common.plain).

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
const vehicleType = vehicle => (typeof vehicle === 'string' ? vehicle : vehicle?.type ?? null);

function riderStatus(profile) {
  return {
    id: profile.id,
    name: profile.name,
    phone: profile.phone,
    city: profile.city ?? null,
    vehicleType: vehicleType(profile.vehicle),
    vehicleRegistration: profile.vehicleRegistration ?? null,
    vehicle: profile.vehicle,
    status: profile.approved ? 'active' : 'pending',
    approved: profile.approved,
    isOnline: profile.isOnline,
    ratingAverage: profile.ratingAverage,
    location: profile.location,
    locationSimulated: profile.locationSimulated === true,
    locationUpdatedAt: profile.locationUpdatedAt,
  };
}

function riderOffer(offer) {
  return {
    id: offer.id,
    orderId: offer.orderId,
    distanceM: offer.distanceM ?? null,
    deliveryFee: offer.deliveryFee ?? 0,
    expiresAt: offer.expiresAt,
    restaurant: {
      id: offer.restaurantId ?? null,
      name: offer.restaurant?.name ?? null,
      address: offer.restaurant?.address ?? null,
      location: point(offer.restaurant?.location),
    },
  };
}

function orderItem(item, index) {
  const unitPrice = Number(item.unitPrice) || 0;
  const optionsPrice = Number(item.optionsPrice) || 0;
  return {
    id: String(index),
    menuItemId: String(item.menuItemId),
    dishId: String(item.menuItemId),
    restaurantId: item.restaurantId == null ? null : String(item.restaurantId),
    name: item.name,
    unitPrice,
    optionsPrice,
    price: unitPrice + optionsPrice,
    quantity: Number(item.quantity) || 0,
    lineTotal: Number(item.lineTotal) || (unitPrice + optionsPrice) * (Number(item.quantity) || 0),
    options: (item.options || []).map(option => ({ id: String(option.id), name: option.name, priceDelta: Number(option.priceDelta) || 0 })),
  };
}

/**
 * An order as its ASSIGNED rider sees it. The pickup code is a secret the restaurant shows and the rider types in,
 * so it is never part of this shape. `riderLocation` is the last position written to deliveryLocations/{orderId}.
 */
function riderOrder(order, { riderLocation = null } = {}) {
  const restaurantLocation = point(order.restaurantLocation);
  const destination = point(order.address);
  const distanceM = order.deliveryDistanceM ?? (restaurantLocation && destination ? distanceMeters(restaurantLocation, destination) : null);
  return {
    id: String(order.id),
    customerId: order.customerId,
    customerName: order.customerName ?? null,
    customerEmail: null,
    customerPhone: order.customerPhone ?? null,
    restaurantId: order.restaurantId,
    restaurant: order.restaurantName ?? null,
    restaurantAddress: order.restaurantAddress ?? null,
    restaurantPhone: order.restaurantPhone ?? null,
    restaurantLocation,
    status: CUSTOMER_STATUS[order.status] || order.status,
    dbStatus: order.status,
    partnerStage: PARTNER_STAGE[order.status] || 'new',
    rider: order.riderId ? {
      id: order.riderId,
      name: order.rider?.name ?? null,
      phone: order.rider?.phone ?? null,
      vehicle: order.rider?.vehicle ?? null,
      location: point(riderLocation) && { ...point(riderLocation), simulated: riderLocation.simulated === true, updatedAt: riderLocation.updatedAt ?? null, accuracyM: riderLocation.accuracyM ?? null },
    } : null,
    items: (order.items || []).map(orderItem),
    address: order.address?.address ?? null,
    addressLabel: order.address?.label ?? null,
    destination: {
      label: order.address?.label ?? null,
      address: order.address?.address ?? null,
      instructions: order.address?.instructions ?? '',
      location: destination,
    },
    deliveryDistanceM: distanceM,
    subtotal: Number(order.subtotal) || 0,
    deliveryFee: Number(order.deliveryFee) || 0,
    platformFee: Number(order.platformFee) || 0,
    discountAmount: Number(order.discount) || 0,
    total: Number(order.total) || 0,
    payment: order.paymentMethod ?? 'cash',
    isPaid: order.status === 'delivered' && (order.paymentMethod ?? 'cash') === 'cash',
    customerNote: order.note || '',
    prepMinutes: order.prepMinutes ?? null,
    delayMinutes: Number(order.delayMinutes) || 0,
    estimatedReadyAt: order.estimatedReadyAt ?? null,
    pickupCode: null,
    proofPhotoUrl: order.proofPhotoUrl ?? null,
    rejectionReason: order.rejectionReason ?? null,
    assignedAt: order.assignedAt ?? null,
    pickedUpAt: order.pickedUpAt ?? null,
    deliveredAt: order.deliveredAt ?? null,
    createdAt: order.createdAt ?? null,
    updatedAt: order.updatedAt ?? null,
  };
}

module.exports = { riderStatus, riderOffer, riderOrder };
