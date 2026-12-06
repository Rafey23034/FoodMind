const foodData = require('./foodmind.json');
const { formatNumber } = require('./format.js');
const restaurant = foodData.restaurant;
const pricing = foodData.pricing;
const aiPreview = foodData.aiPreview;
const dishes = restaurant.items;
function findDish(id, items = dishes) { return items.find(item => item.id === id); }
function formatPrice(value) { return 'Rs. ' + formatNumber(value); }
function makeCartItem(dish, quantity = 1, extraChicken = false) {
  const extra = extraChicken && dish.tags.includes('chicken');
  return { id: dish.id + (extra ? '-extra' : ''), dishId: dish.id, restaurantId: dish.restaurantId ?? restaurant.id, restaurant: dish.restaurant ?? restaurant.name, name: dish.name, subtitle: extra ? 'Extra Chicken' : dish.category, option: extra ? 'Extra Chicken' : 'Regular', price: dish.price + (extra ? pricing.extraChicken : 0), rating: dish.rating, symbol: dish.symbol, optionIds: extra ? ['extra-chicken'] : [], quantity: Math.max(1, Number(quantity) || 1) };
}
function normalizeCart(items) {
  if (!Array.isArray(items)) return [];
  const result = [];
  for (const item of items) {
    if (!item || !item.id) continue;
    if (item.name && typeof item.price === 'number') result.push({ ...item, quantity: Math.max(1, Number(item.quantity) || 1) });
    else { const id = item.dishId || String(item.id).replace(/-extra$/, ''); const dish = findDish(id); if (dish) result.push(makeCartItem(dish, item.quantity, String(item.id).endsWith('-extra'))); }
  }
  return result;
}
// A menu item from GET /restaurants/:id/menu (or /partner/menu) in the shape the screens use. Photos and symbols that ship with the app
// are kept when the dish id matches; everything that matters for ordering (name, price, availability, add-ons) comes from the server.
function apiMenuItemToLocal(item) {
  const base = (item.restaurantId == null || String(item.restaurantId) === restaurant.id ? findDish(String(item.id)) : null) || {};
  const imageUrl = item.imageUrl || null;
  return { ...base, id: String(item.id), restaurantId: String(item.restaurantId ?? restaurant.id), restaurant: item.restaurant ?? base.restaurant ?? restaurant.name, name: item.name, category: item.category || base.category || 'Menu', price: Number(item.price), description: item.description ?? base.description ?? '', tags: item.tags?.length ? item.tags : base.tags || [], rating: item.rating ?? base.rating ?? null, symbol: base.symbol || item.symbol, recommended: Boolean(item.isRecommended ?? base.recommended), available: item.isAvailable !== false, options: item.options || [], sortOrder: item.sortOrder, imageUrl, photoUri: imageUrl || base.photoUri || null };
}
// A restaurant document from GET /restaurants (or the realtime listener) in the shape the screens use. The bundled Urban Bites
// record supplies its photo and any display field the server does not store; other restaurants use only what the server sent.
function apiRestaurantToLocal(doc) {
  const base = String(doc.id) === restaurant.id ? restaurant : {};
  const { items, ...bundled } = base;
  return {
    ...bundled,
    id: String(doc.id),
    name: doc.name,
    cuisine: doc.cuisine || bundled.cuisine || 'Food',
    description: doc.description || bundled.description || '',
    rating: doc.rating ?? bundled.rating ?? null,
    time: doc.prepTimeLabel || (doc.avgPrepMinutes ? `${doc.avgPrepMinutes} min` : bundled.time || ''),
    deliveryFee: doc.deliveryFee ?? bundled.deliveryFee ?? 0,
    symbol: doc.symbol && doc.symbol !== '???' ? doc.symbol : bundled.symbol || '???',
    address: doc.address || '',
    isOpen: doc.isOpen !== false,
    location: doc.location ?? null,
    logoUrl: doc.logoUrl ?? bundled.logoUrl ?? null,
    coverUrl: doc.coverUrl ?? bundled.coverUrl ?? null,
    imageRef: doc.imageRef ?? bundled.imageRef ?? null,
  };
}
function ratingLabel(dish) { return dish?.rating ? String(dish.rating) : 'New'; }
module.exports = { restaurant, pricing, aiPreview, dishes, findDish, formatPrice, makeCartItem, normalizeCart, ratingLabel, apiMenuItemToLocal, apiRestaurantToLocal };
