const { restaurant, apiMenuItemToLocal } = require('../../domain/catalog.js');
const { apiOrderToLocal } = require('../../domain/orderMap.js');
const { newCheckoutAttemptId } = require('../../contracts/checkoutAttempt.js');
const { setUserAddresses, deleteAddress, saveAddress, selectAddress, selectDeliveryAddress } = require('../addressesSlice');
const { updateUser } = require('../authSlice');
const { replaceOrder, mergeOrders } = require('../ordersSlice');
const { clearCart, clearCheckoutAttempt, replaceCartFromServer, setCartSynced, setCheckoutAttempt, setQuote, setVoucher, selectCartKey, selectCartLines, selectServerCart, selectVoucherId, checkoutItems } = require('../cartSlice');
const { setRestaurants, setRestaurantMenu } = require('../menuSlice');
const { selectIsFavorite, setCustomerSettings, setFavourites, setRewards, setVouchers } = require('../customerSlice');
const { userKey } = require('../userKey');
const { api, apiAddressToLocal, currentKey, currentUser, failure, hasApiSession, NOT_SIGNED_IN, sameAccount, settle, valueOf } = require('./common');

// ---------------------------------------------------------------- reads
// Public catalog: the restaurant list and every restaurant's menu. A failed read leaves the cache as it was.
function loadCatalog() {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const { restaurants } = await api().catalog.restaurants();
      if (!user || !sameAccount(getState, user)) return NOT_SIGNED_IN;
      dispatch(setRestaurants(restaurants));
      const menus = await Promise.all(restaurants.map(async venue => ({ venue, ...(await api().catalog.menu(venue.id)) })));
      if (!sameAccount(getState, user)) return NOT_SIGNED_IN;
      for (const { venue, items } of menus) dispatch(setRestaurantMenu({ restaurantId: venue.id, items: items.map(item => apiMenuItemToLocal({ ...item, restaurant: item.restaurant ?? venue.name })) }));
      return { ok: true };
    } catch (error) {
      return failure(error, 'Could not load the menu.');
    }
  };
}

function syncVouchers() {
  return async (dispatch, getState) => {
    const user = currentUser(getState);
    if (user?.role !== 'customer' || !hasApiSession()) return null;
    try {
      const { vouchers } = await api().account.vouchers();
      if (!sameAccount(getState, user)) return null;
      dispatch(setVouchers({ userKey: userKey(user), vouchers }));
      return vouchers;
    } catch {
      return null; // The checkout then simply offers no voucher.
    }
  };
}

// Reads the account's saved cart (carts/{uid}) and makes it this device's cart. A device that already holds a cart while the account has
// none uploads it. Saving to the server stays off until this succeeds, so a failed read can never overwrite a good saved cart.
function loadServerCart() {
  return async (dispatch, getState) => {
    const user = currentUser(getState);
    if (user?.role !== 'customer' || !hasApiSession()) return null;
    try {
      const { cart } = await api().cart.get();
      if (!sameAccount(getState, user)) return null;
      if (cart.items.length) dispatch(replaceCartFromServer(cart));
      else if (getState().cart.items.length) await api().cart.save(selectServerCart(getState()));
      if (!sameAccount(getState, user)) return null;
      dispatch(setCartSynced(true));
      return cart;
    } catch {
      return null;
    }
  };
}

function syncRewards() {
  return async (dispatch, getState) => {
    const user = currentUser(getState);
    if (user?.role !== 'customer' || !hasApiSession()) return null;
    try {
      const result = await api().account.rewards();
      if (!sameAccount(getState, user)) return null;
      dispatch(setRewards({ userKey: userKey(user), points: result.points, history: result.history }));
      return result;
    } catch {
      return null; // On a failed read, the screen labels its fallback estimate.
    }
  };
}

function syncCustomerData() {
  return async (dispatch, getState) => {
    const user = currentUser(getState);
    if (user?.role !== 'customer' || !hasApiSession()) return;

    const key = userKey(user);
    const results = await settle([() => api().addresses.list(), () => api().orders.list(), () => api().account.favourites(), () => api().account.settings(), () => dispatch(loadCatalog())]);
    if (!sameAccount(getState, user)) return;
    const [addressResult, orderResult, favouriteResult, settingsResult] = results.map(valueOf);

    if (addressResult) {
      const addresses = (addressResult.addresses || []).map(apiAddressToLocal);
      const previous = getState().addresses.selectedByUser[key];
      dispatch(setUserAddresses({ userKey: key, addresses, selectedId: addresses.some(address => address.id === previous) ? previous : addresses.find(address => address.isDefault)?.id }));
    }
    if (orderResult) dispatch(mergeOrders((orderResult.orders || []).map(apiOrderToLocal)));
    if (favouriteResult) dispatch(setFavourites({ userKey: key, restaurantIds: favouriteResult.restaurantIds, dishes: favouriteResult.dishes }));
    if (settingsResult) dispatch(setCustomerSettings({ userKey: key, settings: settingsResult.settings }));
    await dispatch(syncRewards());
    await dispatch(syncVouchers());
    await dispatch(loadServerCart());
  };
}

// Light refresh for polling screens: only the account's orders.
function syncCustomerOrders() {
  return async (dispatch, getState) => {
    const user = currentUser(getState);
    if (user?.role !== 'customer' || !hasApiSession()) return null;
    try {
      const { orders } = await api().orders.list();
      if (!sameAccount(getState, user)) return null;
      dispatch(mergeOrders((orders || []).map(apiOrderToLocal)));
      return orders;
    } catch {
      return null;
    }
  };
}

// ---------------------------------------------------------------- bill and checkout
// Asks the server what the current cart costs. The result is kept with the cart it was requested for, so an old answer is never shown for a changed cart.
function refreshQuote() {
  return async (dispatch, getState) => {
    const lines = selectCartLines(getState()).filter(line => line.available);
    if (!lines.length || !hasApiSession()) { dispatch(setQuote(null)); return null; }
    const key = selectCartKey(getState());
    const voucherId = selectVoucherId(getState());
    const user = currentUser(getState);
    dispatch(setQuote({ key, status: 'loading' }));
    try {
      const { quote } = await api().orders.quote({ restaurantId: String(lines[0].restaurantId || restaurant.id), items: checkoutItems(lines), ...(voucherId ? { voucherId } : {}) });
      if (!user || !sameAccount(getState, user) || selectCartKey(getState()) !== key) return null;
      dispatch(setQuote({ key, status: 'ready', subtotal: quote.subtotal, deliveryFee: quote.deliveryFee, platformFee: quote.platformFee, discount: quote.discount || 0, total: quote.total }));
      return quote;
    } catch (error) {
      if (user && sameAccount(getState, user) && selectCartKey(getState()) === key) {
        // A voucher the server refuses (used, expired, not yours) is dropped; the quote is then requested again without it.
        if (voucherId && String(error?.code || '').startsWith('VOUCHER_')) { dispatch(setVoucher(null)); dispatch(syncVouchers()); return null; }
        dispatch(setQuote({ key, status: 'error', error: error?.message || 'Could not price your cart.', code: error?.code || null }));
      }
      return null;
    }
  };
}

const checkoutInFlight = new WeakMap();

// Places the order on the server. The same attempt id is sent on every retry of the same cart and address (as the Idempotency-Key header and
// checkoutAttemptId), so a lost response can never create a second order. A failure keeps the cart and the attempt; nothing is created locally.
function placeApiOrder(dispatch, getState, { lines, note }) {
  const existing = checkoutInFlight.get(getState);
  const owner = currentUser(getState)?.id;
  if (existing && existing.owner === owner) return existing.promise;
  const promise = (async () => {
    const user = currentUser(getState);
    const key = userKey(user);
    if (!user?.id || !hasApiSession()) return NOT_SIGNED_IN;
    const address = selectDeliveryAddress(getState());
    if (!address?.apiId) return { ok: false, error: 'Please choose a delivery address.', code: 'ADDRESS_REQUIRED' };

    const payload = {
      restaurantId: String(lines[0].restaurantId || restaurant.id),
      addressId: String(address.apiId),
      items: checkoutItems(lines),
      paymentMethod: 'cash',
      ...(note ? { note } : {}),
      ...(selectVoucherId(getState()) ? { voucherId: selectVoucherId(getState()) } : {}),
    };
    const fingerprint = JSON.stringify(payload);
    const cartKey = selectCartKey(getState());
    let attempt = getState().cart.attempt;
    if (!attempt || attempt.owner !== key || attempt.fingerprint !== fingerprint) {
      attempt = { owner: key, id: newCheckoutAttemptId(), fingerprint };
      dispatch(setCheckoutAttempt(attempt));
    }

    try {
      const { order } = await api().orders.create({ ...payload, checkoutAttemptId: attempt.id });
      const local = apiOrderToLocal(order);
      if (!sameAccount(getState, user)) return { ok: false, error: 'Account changed during checkout. Check your orders after signing in again.', code: 'SESSION_CHANGED' };
      dispatch(mergeOrders([local]));
      if (getState().cart.attempt?.id === attempt.id && selectCartKey(getState()) === cartKey) {
        dispatch(clearCart());
        dispatch(clearCheckoutAttempt());
      }
      if (payload.voucherId) dispatch(syncVouchers());
      return { ok: true, orderId: local.id, order: local, total: local.total };
    } catch (error) {
      // A reused id with different contents (409) can never succeed: the next try starts a new attempt. Network errors keep the id.
      if (error?.code === 'CHECKOUT_ATTEMPT_MISMATCH' && sameAccount(getState, user) && getState().cart.attempt?.id === attempt.id) dispatch(clearCheckoutAttempt());
      return failure(error, 'Could not place your order. Please try again.');
    }
  })().finally(() => { if (checkoutInFlight.get(getState)?.promise === promise) checkoutInFlight.delete(getState); });
  checkoutInFlight.set(getState, { owner, promise });
  return promise;
}

// ---------------------------------------------------------------- addresses
function saveCustomerAddress({ userKey: key, address }) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    const text = [address.street, address.area, address.city].filter(Boolean).join(', ');
    const body = {
      label: address.label,
      street: address.street,
      area: address.area || undefined,
      city: address.city || undefined,
      address: text,
      ...(address.instructions ? { instructions: address.instructions } : {}),
      ...(address.location ? { lat: address.location.lat, lng: address.location.lng } : {}),
    };
    try {
      const result = address.apiId
        ? await api().addresses.update(address.apiId, body)
        : await api().addresses.create({ ...body, isDefault: Boolean(address.isDefault) });
      const saved = apiAddressToLocal(result.address);
      if (user && !sameAccount(getState, user)) return { ok: true, address: saved };
      dispatch(saveAddress({ userKey: key, address: saved }));
      dispatch(selectAddress({ userKey: key, id: saved.id }));
      return { ok: true, address: saved };
    } catch (error) {
      // LOCATION_REQUIRED / GEOCODING_UNAVAILABLE / ADDRESS_NOT_FOUND carry the API's own explanation for the form.
      return failure(error, 'Could not save this address.');
    }
  };
}

function deleteCustomerAddress({ userKey: key, address }) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      if (address.apiId) await api().addresses.remove(address.apiId);
    } catch (error) {
      if (error?.status !== 404) return failure(error, 'Could not remove this address.');
    }
    if (!user || sameAccount(getState, user)) dispatch(deleteAddress({ userKey: key, id: address.id }));
    return { ok: true };
  };
}

// ---------------------------------------------------------------- orders
// Creates the review, or edits it when the order already has one. The server awards the review points.
function saveApiReview(orderId, { restaurantRating, riderRating, comment }, { edit = false } = {}) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    const body = { restaurantRating, ...(riderRating ? { riderRating } : {}), ...(comment ? { comment } : {}) };
    try {
      const result = edit ? await api().orders.editReview(orderId, body) : await api().orders.review(orderId, body);
      if (!user || sameAccount(getState, user)) dispatch(replaceOrder(apiOrderToLocal(result.order)));
      return { ok: true, order: result.order };
    } catch (error) {
      return failure(error, 'Could not save your review.');
    }
  };
}

// Order plus route and ETA. Without a Mapbox route the server says why in `routeUnavailable`; the order keeps that so screens can say so.
function refreshOrderTracking(orderId) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return null;
    const user = currentUser(getState);
    try {
      const result = await api().orders.tracking(orderId);
      const order = { ...apiOrderToLocal(result.order), route: result.route || null, eta: result.eta || null, estimatedDeliveryAt: result.estimatedDeliveryAt || null, routeUnavailable: result.routeUnavailable || null };
      if (!user || sameAccount(getState, user)) dispatch(replaceOrder(order));
      return order;
    } catch {
      return null;
    }
  };
}

function cancelApiOrder(orderId) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const { order } = await api().orders.cancel(orderId);
      if (!user || sameAccount(getState, user)) dispatch(replaceOrder(apiOrderToLocal(order)));
      return { ok: true, order };
    } catch (error) {
      return failure(error, 'Could not cancel this order.');
    }
  };
}

// ---------------------------------------------------------------- account
// Favourite dishes live on the server; the heart changes only after the server confirms.
function toggleFavouriteDish(dishId, restaurantId = restaurant.id) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    const key = userKey(user);
    const favourite = selectIsFavorite(getState(), dishId, restaurantId);
    try {
      if (favourite) await api().account.removeFavouriteDish(restaurantId, dishId);
      else await api().account.addFavouriteDish(restaurantId, dishId);
    } catch (error) {
      return failure(error, 'Could not update your favourites.');
    }
    if (!sameAccount(getState, user)) return { ok: true, favourite: !favourite };
    const account = getState().customer.byUser[key]?.favourites || { restaurantIds: [], dishes: [] };
    const others = account.dishes.filter(item => !(item.menuItemId === String(dishId) && item.restaurantId === String(restaurantId)));
    dispatch(setFavourites({ userKey: key, restaurantIds: account.restaurantIds, dishes: favourite ? others : [...others, { restaurantId: String(restaurantId), menuItemId: String(dishId) }] }));
    return { ok: true, favourite: !favourite };
  };
}

// Name, phone and the uploaded avatar link are the editable account fields (any role). The server's answer becomes the profile in Redux.
function updateAccountProfile({ name, phone, avatarUrl }) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const { user: updated } = await api().account.updateProfile({
        ...(name !== undefined ? { name } : {}),
        ...(phone !== undefined ? { phone: phone || null } : {}),
        ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl || null } : {}),
      });
      if (sameAccount(getState, user)) dispatch(updateUser(updated));
      return { ok: true, user: updated };
    } catch (error) {
      return failure(error, 'Could not save your profile.');
    }
  };
}

function saveCustomerSettings(changes) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const { settings } = await api().account.updateSettings(changes);
      if (sameAccount(getState, user)) dispatch(setCustomerSettings({ userKey: userKey(user), settings }));
      return { ok: true, settings };
    } catch (error) {
      return failure(error, 'Could not save your settings.');
    }
  };
}

// Spends reward points on a voucher on the server; the new balance and voucher list are read back afterwards.
function redeemCustomerReward() {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const { voucher } = await api().account.redeemVoucher();
      if (sameAccount(getState, user)) await Promise.all([dispatch(syncRewards()), dispatch(syncVouchers())]);
      return { ok: true, voucher };
    } catch (error) {
      return failure(error, 'Could not redeem your points.');
    }
  };
}

module.exports = {
  loadCatalog,
  syncRewards,
  syncVouchers,
  loadServerCart,
  syncCustomerData,
  syncCustomerOrders,
  refreshQuote,
  placeApiOrder,
  saveCustomerAddress,
  deleteCustomerAddress,
  saveApiReview,
  refreshOrderTracking,
  cancelApiOrder,
  toggleFavouriteDish,
  updateAccountProfile,
  saveCustomerSettings,
  redeemCustomerReward,
};
