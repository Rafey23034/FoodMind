// Firestore documents -> the JSON shapes the apps already consume. These are pure ports of
// apps/api/src/utils/serialize-orders.js, serialize-rider.js and serialize-catalog.js so a live listener and an
// API response produce the SAME order, so Redux and screens do not care where an order came from.
//
// TODO(coordinator): the API serializers should later import from here (single source) instead of keeping copies.
// tests/realtime-mappers.test.js pins both sides to the same expectations in the meantime.

// Firestore Timestamps (duck-typed: anything with toDate()) become ISO strings so documents are plain and serialisable.
function plain(value) {
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, plain(inner)]));
  return value;
}

const fromDoc = ({ id, data }) => ({ id, ...plain(data || {}) });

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
const finite = (value, fallback = 0) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback);

const EARTH_RADIUS_M = 6371000;
const radians = value => (value * Math.PI) / 180;
function distanceMeters(a, b) {
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h)));
}

// ------------------------------------------------------------------ orders (customer / partner view)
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

function serializeAssignedRider(order, riderLocation) {
  if (!order.riderId) return null;
  return {
    id: String(order.riderId),
    name: order.rider?.name ?? null,
    phone: order.rider?.phone ?? null,
    vehicle: order.rider?.vehicle ?? null,
    location: point(riderLocation) && { ...point(riderLocation), simulated: Boolean(riderLocation.simulated), updatedAt: riderLocation.updatedAt ?? null },
  };
}

/**
 * `order` is a plain order document with its id. `viewer` is the signed-in { role, id, email }.
 * The pickup code is never in the order document (it lives in a private, client-unreadable document), so it is
 * null here; the partner screen still fetches it through the API. `review` is not synchronised live either.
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
    rider: serializeAssignedRider(order, riderLocation),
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
    review: review && {
      restaurantRating: review.restaurantRating,
      riderRating: review.riderRating ?? null,
      comment: review.comment ?? null,
      createdAt: review.createdAt ?? null,
      updatedAt: review.updatedAt ?? null,
    },
    createdAt: order.createdAt ?? null,
    updatedAt: order.updatedAt ?? null,
  };
}

// ------------------------------------------------------------------ orders (assigned rider's view) and offers
const riderItem = (item, index) => {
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
};

/** An order as its ASSIGNED rider sees it (never contains the pickup code). */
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
    items: (order.items || []).map(riderItem),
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

// deliveryLocations/{orderId} -> the rider position the apps show; null while there is no usable fix.
function deliveryLocation(doc) {
  const location = point(doc);
  return location && {
    orderId: String(doc.orderId ?? doc.id),
    riderId: doc.riderId ?? null,
    ...location,
    accuracyM: doc.accuracyM ?? null,
    simulated: Boolean(doc.simulated),
    updatedAt: doc.updatedAt ?? null,
  };
}

/**
 * Adds a deliveryLocations position to an already mapped order, producing `rider.location` exactly as the API does
 * (customer/partner shape includes simulated/updatedAt; the rider's own shape is just { lat, lng }).
 */
function withRiderLocation(order, location, role) {
  if (!order || !order.rider) return order;
  const fix = point(location);
  const rider = { ...order.rider, location: fix && (role === 'rider' ? fix : { ...fix, simulated: Boolean(location.simulated), updatedAt: location.updatedAt ?? null }) };
  return { ...order, rider };
}

// ------------------------------------------------------------------ catalog
const categorySymbols = { Burgers: '🍔', Pizza: '🍕', Pasta: '🍝', Sides: '🍟', Desi: '🍛', Desserts: '🍰' };

function prepMinutes(restaurantDoc) {
  if (Number.isFinite(restaurantDoc.avgPrepMinutes)) return restaurantDoc.avgPrepMinutes;
  const numbers = String(restaurantDoc.prepTimeLabel || '').match(/\d+/g)?.map(Number) || [];
  return numbers.length ? Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length) : 20;
}

function restaurant(doc) {
  return {
    id: doc.id,
    name: doc.name,
    description: doc.description || '',
    phone: doc.phone ?? null,
    email: doc.email ?? null,
    address: doc.address ?? '',
    city: doc.city ?? '',
    cuisine: doc.cuisine || 'Food',
    rating: finite(doc.ratingAverage),
    reviewCount: finite(doc.ratingCount),
    deliveryFee: finite(doc.deliveryFee),
    avgPrepMinutes: prepMinutes(doc),
    prepTimeLabel: doc.prepTimeLabel ?? null,
    isOpen: Boolean(doc.acceptingOrders),
    status: doc.status ?? 'active',
    location: point(doc.location),
    hours: Array.isArray(doc.hours) ? doc.hours : [],
    logoUrl: doc.logoUrl ?? null,
    coverUrl: doc.coverUrl ?? null,
    imageRef: doc.imageRef ?? null,
    symbol: doc.symbol || '🍽️',
  };
}

function menuItem(doc, { restaurantName, forOwner = false } = {}) {
  const options = (Array.isArray(doc.options) ? doc.options : [])
    .filter(option => forOwner || option.available !== false)
    .map(option => ({ id: String(option.id), name: option.name, priceDelta: finite(option.priceDelta), available: option.available !== false }));
  return {
    id: doc.id,
    dishId: doc.id,
    restaurantId: doc.restaurantId,
    restaurant: restaurantName ?? null,
    name: doc.name,
    description: doc.description || '',
    price: finite(doc.price),
    category: doc.category || 'Menu',
    tags: Array.isArray(doc.tags) ? doc.tags : [],
    rating: doc.rating == null ? null : finite(doc.rating),
    ratingCount: finite(doc.ratingCount),
    isAvailable: doc.available !== false && doc.status !== 'archived',
    isBestseller: Boolean(doc.bestseller),
    isRecommended: Boolean(doc.recommended),
    imageUrl: doc.imageUrl ?? null,
    imageRef: doc.imageRef ?? null,
    symbol: doc.symbol || categorySymbols[doc.category] || '🍽️',
    sortOrder: finite(doc.sortOrder),
    status: doc.status ?? 'active',
    options,
  };
}

module.exports = {
  plain, fromDoc, point, distanceMeters,
  CUSTOMER_STATUS, PARTNER_STAGE,
  serializeOrder, riderOrder, riderOffer, deliveryLocation, withRiderLocation,
  restaurant, menuItem,
};
