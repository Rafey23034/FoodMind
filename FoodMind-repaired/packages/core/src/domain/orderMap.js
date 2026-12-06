const { dishes, findDish, restaurant } = require('./catalog.js');
const clean = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dishByName = new Map(dishes.map(dish => [clean(dish.name), dish]));
// Order ids and menu item ids are strings (Firestore document ids). The bundled dish list only supplies photos and symbols.
function apiOrderToLocal(order) {
  const items = (order?.items || []).map(item => {
    const sameRestaurant = item.restaurantId == null || String(item.restaurantId) === restaurant.id;
    const dish = sameRestaurant ? findDish(String(item.menuItemId)) || dishByName.get(clean(item.name)) : null;
    const options = item.options?.map(option => option.name).join(', ');
    return { id: String(item.id), dishId: String(item.menuItemId ?? item.dishId), menuItemId: String(item.menuItemId), restaurantId: String(item.restaurantId ?? order.restaurantId ?? ''), restaurant: order.restaurant, name: item.name, subtitle: options || dish?.category || 'Menu', option: options || 'Regular', optionIds: (item.options || []).map(option => String(option.id)), price: Number(item.price), rating: dish?.rating ?? null, symbol: dish?.symbol || 'dish', quantity: Number(item.quantity), options: item.options || [] };
  });
  return { ...order, id: String(order.id), customerEmail: order.customerEmail || null, items, payment: order.payment || 'cash', source: 'api' };
}
module.exports = { clean, apiOrderToLocal };
