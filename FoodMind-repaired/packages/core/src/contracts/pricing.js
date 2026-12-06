const { badRequest, conflict } = require('./errors.js');
const { normalizeRequestedItems } = require('./items.js');

// Mirrors apps/api/src/services/orders.js buildQuote: line = (unit price + option prices) * quantity,
// subtotal = sum of lines, one flat delivery fee, one flat platform fee, all whole rupees.
// The only addition is the voucher, which the database schema already models (discount <= subtotal).

function money(value, label, { min = 0 } = {}) {
  if (!Number.isSafeInteger(value) || value < min) throw badRequest('INVALID_MONEY', `${label} must be a whole number of rupees${min > 0 ? ' above zero' : ''}.`);
  return value;
}

const isOn = (value, fallback) => (value === undefined ? fallback : Boolean(value));
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

function indexMenu(menu) {
  const entries = menu instanceof Map ? [...menu.values()] : Array.isArray(menu) ? menu : [];
  return new Map(entries.map(dish => [String(dish.id), dish]));
}

function timeOf(value) {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function applyVoucher(voucher, { subtotal, customerId, now }) {
  if (!voucher) return { discount: 0, voucherId: null };
  const invalid = message => badRequest('VOUCHER_INVALID', message);
  if (!Number.isSafeInteger(voucher.value) || voucher.value < 1) throw invalid('This voucher is not valid.');
  if (voucher.ownerId != null && !sameId(voucher.ownerId, customerId)) throw invalid('This voucher belongs to another account.');
  if (voucher.redeemedAt || voucher.orderId) throw conflict('VOUCHER_USED', 'This voucher has already been used.');
  if (voucher.expiresAt != null) {
    const expires = timeOf(voucher.expiresAt);
    const current = timeOf(now);
    if (Number.isNaN(expires) || Number.isNaN(current)) throw invalid('This voucher is not valid.');
    if (expires <= current) throw badRequest('VOUCHER_EXPIRED', 'This voucher has expired.');
  }
  return { discount: Math.min(voucher.value, subtotal), voucherId: String(voucher.id) };
}

/**
 * Server-side quote. `menu` is the restaurant's current menu items
 * ({ id, name, price, available, deletedAt?, restaurantId?, options: [{ id, name, priceDelta, available }] }),
 * `restaurant` is { id, name?, deliveryFee, status, isAcceptingOrders } and `pricing` is { platformFee }.
 * Throws ContractError for anything the API answers with 400/409. Line snapshots are frozen copies.
 */
function computeQuote({ items, menu, restaurant, pricing, voucher = null, customerId = null, now = new Date() } = {}) {
  const requested = normalizeRequestedItems(items);

  if (!restaurant || restaurant.status !== 'active') throw badRequest('RESTAURANT_UNAVAILABLE', 'This restaurant is not available.');
  if (!isOn(restaurant.isAcceptingOrders, false)) throw conflict('RESTAURANT_CLOSED', 'This restaurant is not accepting orders right now.');
  const deliveryFee = money(restaurant.deliveryFee, 'Delivery fee');
  const platformFee = money(pricing?.platformFee, 'Platform fee');

  const dishes = indexMenu(menu);
  const lines = requested.map(item => {
    const dish = dishes.get(item.menuItemId);
    const usable = dish && !dish.deletedAt && isOn(dish.available ?? dish.isAvailable, false)
      && (dish.restaurantId == null || sameId(dish.restaurantId, restaurant.id));
    if (!usable) throw badRequest('ITEM_UNAVAILABLE', 'Some items are no longer available. Refresh your cart.');

    const dishOptions = new Map((dish.options || []).map(option => [String(option.id), option]));
    const chosen = item.optionIds.map(id => dishOptions.get(id));
    if (chosen.some(option => !option || !isOn(option.available ?? option.isAvailable, false))) {
      throw badRequest('OPTION_UNAVAILABLE', 'One or more add-ons are unavailable.');
    }

    const unitPrice = money(dish.price, `Price of ${dish.name}`, { min: 1 });
    const options = chosen.map(option => Object.freeze({ id: String(option.id), name: option.name, priceDelta: money(option.priceDelta, `Price of ${option.name}`) }));
    const optionsPrice = options.reduce((sum, option) => sum + option.priceDelta, 0);
    return Object.freeze({
      menuItemId: String(dish.id),
      name: dish.name,
      quantity: item.quantity,
      unitPrice,
      optionsPrice,
      lineTotal: money((unitPrice + optionsPrice) * item.quantity, 'Line total', { min: 1 }),
      options: Object.freeze(options),
    });
  });

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const { discount, voucherId } = applyVoucher(voucher, { subtotal, customerId, now });

  return {
    restaurantId: String(restaurant.id),
    restaurantName: restaurant.name ?? null,
    items: lines,
    subtotal,
    deliveryFee,
    platformFee,
    discount,
    discountAmount: discount, // field name used by the existing API/order serializer
    voucherId,
    total: money(subtotal + deliveryFee + platformFee - discount, 'Total'),
  };
}

module.exports = { computeQuote };
