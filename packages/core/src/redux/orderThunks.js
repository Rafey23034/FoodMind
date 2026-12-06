const { selectCatalogRestaurant } = require('./menuSlice');
const { partnerStage } = require('../domain/partnerOrders.js');
const { selectCartLines, selectCartNote, syncCart } = require('./cartSlice');
const { selectDeliveryAddress } = require('./addressesSlice');
const { selectRestaurantOnline } = require('./partnerSlice');
const { selectMyOrders } = require('./ordersSlice');
const { cancelApiOrder, placeApiOrder } = require('./thunks/customer');
const { NOT_SIGNED_IN, hasApiSession } = require('./thunks/common');
// Order creation lives here rather than in a screen: it checks the cart against the current menu, the restaurant's availability and the
// delivery address, then asks the API to place the order. Resolves { ok: true, orderId, order } or { ok: false, error, code }.
// A failure never creates an order or empties the cart; the server's message is returned as is.
function checkout({ note } = {}) {
  return async (dispatch, getState) => {
    const state = getState();
    const instruction = (note ?? selectCartNote(state)).trim();
    const lines = selectCartLines(state);
    if (!lines.length) return { ok: false, error: 'Add items to your cart first.' };
    if (!selectRestaurantOnline(state)) return { ok: false, error: `${selectCatalogRestaurant(state)?.name || 'This restaurant'} is not accepting orders right now.` };
    const unavailable = lines.filter(line => !line.available);
    const repriced = lines.filter(line => line.available && line.priceChanged);
    if (unavailable.length || repriced.length) {
      dispatch(syncCart(lines.filter(line => line.available).map(({ available, priceChanged, previousPrice, ...item }) => item)));
      const parts = [];
      if (unavailable.length) parts.push(`${unavailable.map(line => line.name).join(', ')} ${unavailable.length === 1 ? 'is' : 'are'} no longer available and ${unavailable.length === 1 ? 'was' : 'were'} removed`);
      if (repriced.length) parts.push('some prices changed');
      return { ok: false, error: `Your cart was updated: ${parts.join(' and ')}. Please review it before ordering.` };
    }
    if (!selectDeliveryAddress(state)) return { ok: false, error: 'Please choose a delivery address.' };
    if (!hasApiSession()) return NOT_SIGNED_IN;
    return placeApiOrder(dispatch, getState, { lines, note: instruction });
  };
}

// Customers may cancel until the restaurant accepts; the server decides and its answer (or error) is returned.
function cancelMyOrder(orderId) {
  return async (dispatch, getState) => {
    const order = selectMyOrders(getState()).find(item => item.id === orderId);
    if (!order) return { ok: false, error: 'Order not found.', code: 'NOT_FOUND' };
    if (partnerStage(order) !== 'new') return { ok: false, error: 'This order can no longer be cancelled because the restaurant has accepted it.', code: 'INVALID_TRANSITION' };
    return dispatch(cancelApiOrder(orderId));
  };
}

module.exports = {
  checkout,
  cancelMyOrder,
};
