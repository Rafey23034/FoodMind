// Firestore documents (as returned by the repos, ids and ISO timestamps already applied) -> the JSON shapes
// the apps consume: restaurants, menu items, cuisines/tags, saved addresses.
const categorySymbols = { Burgers: '🍔', Pizza: '🍕', Pasta: '🍝', Sides: '🍟', Desi: '🍛', Desserts: '🍰' };

const finite = (value, fallback = 0) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback);

// avgPrepMinutes when stored, otherwise the middle of a label such as "25-35 min".
function prepMinutes(restaurant) {
  if (Number.isFinite(restaurant.avgPrepMinutes)) return restaurant.avgPrepMinutes;
  const numbers = String(restaurant.prepTimeLabel || '').match(/\d+/g)?.map(Number) || [];
  return numbers.length ? Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length) : 20;
}

const point = value => (Number.isFinite(value?.lat) && Number.isFinite(value?.lng) ? { lat: value.lat, lng: value.lng } : null);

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

// Customers only see add-ons that can currently be chosen; the owner sees all of them with their `available` flag.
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

// Saved address: `street`, `area`, `city` and `location` keep the shape older clients use; `address` is the full text.
function address(doc) {
  const location = point({ lat: doc.lat, lng: doc.lng });
  return {
    id: doc.id,
    label: doc.label,
    street: doc.street || doc.address || '',
    area: doc.area || '',
    city: doc.city || '',
    address: doc.address || '',
    instructions: doc.instructions || '',
    isDefault: Boolean(doc.isDefault),
    lat: location?.lat ?? null,
    lng: location?.lng ?? null,
    location,
  };
}

const application = doc => (doc ? {
  id: doc.id,
  role: doc.role,
  status: doc.status,
  details: doc.details,
  documents: doc.documents || [],
  fixtureOnly: doc.fixtureOnly !== false,
  simulated: Boolean(doc.simulated),
  restaurantId: doc.restaurantId ?? null,
  submittedAt: doc.submittedAt ?? null,
  approvedAt: doc.approvedAt ?? null,
} : null);

module.exports = { restaurant, menuItem, address, application };
