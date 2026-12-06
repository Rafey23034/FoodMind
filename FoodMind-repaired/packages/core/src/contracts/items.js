const { badRequest } = require('./errors.js');

const MAX_QUANTITY = 99;
const MAX_CART_LINES = 50;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

// Stable IDs are strings. Positive integers (legacy SQL ids) are accepted and stringified; slashes are
// refused so an ID can never reach into another Firestore path.
function normalizeId(value, label = 'id') {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value === 'string' && ID_PATTERN.test(value.trim())) return value.trim();
  throw badRequest('INVALID_ID', `A valid ${label} is required.`);
}

// Same bounds as the API route schema (integer 1..99, default 1). The service layer used to clamp instead.
function normalizeQuantity(value) {
  if (value === undefined) return 1;
  const parsed = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_QUANTITY) {
    throw badRequest('INVALID_QUANTITY', `Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`);
  }
  return parsed;
}

function normalizeOptionIds(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw badRequest('INVALID_OPTION', 'Add-ons must be a list.');
  const ids = value.map(id => normalizeId(id, 'add-on id'));
  if (new Set(ids).size !== ids.length) throw badRequest('INVALID_OPTION', 'An add-on can only be chosen once per item.');
  return ids;
}

// Only identity, quantity and chosen option IDs survive; any client-sent price or name is dropped.
function normalizeRequestedItems(items) {
  if (!Array.isArray(items) || !items.length) throw badRequest('EMPTY_CART', 'Your cart is empty.');
  if (items.length > MAX_CART_LINES) throw badRequest('TOO_MANY_ITEMS', `A cart can hold at most ${MAX_CART_LINES} lines.`);
  return items.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw badRequest('INVALID_ITEM', 'Every cart item must be an object.');
    return {
      menuItemId: normalizeId(item.menuItemId ?? item.dishId ?? item.id, 'menu item id'),
      quantity: normalizeQuantity(item.quantity),
      optionIds: normalizeOptionIds(item.optionIds),
    };
  });
}

module.exports = { MAX_QUANTITY, MAX_CART_LINES, normalizeId, normalizeQuantity, normalizeOptionIds, normalizeRequestedItems };
