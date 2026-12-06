const { apiMenuItemToLocal } = require('../../domain/catalog.js');
const { apiOrderToLocal } = require('../../domain/orderMap.js');
const { canTransitionOrder, validateRestaurant } = require('../../domain/partnerOrders.js');
const { updateUser } = require('../authSlice');
const { removePartnerMenuItem, setPartnerMenu, upsertPartnerMenuItem } = require('../menuSlice');
const { replaceOrder, mergeOrders } = require('../ordersSlice');
const { delayPartnerExample, selectPartnerAccount, selectPartnerOrders, setPartnerApplication, setPartnerOnline, setPartnerStore, transitionPartnerExample } = require('../partnerSlice');
const { userKey } = require('../userKey');
const { api, currentUser, failure, hasApiSession, NOT_SIGNED_IN, sameAccount, settle, valueOf } = require('./common');

const APPROVAL_HINT = 'Simulated approval only works against the emulator, or an API started with ALLOW_DEMO_APPROVAL=1.';

function syncPartnerData() {
  return async (dispatch, getState) => {
    const user = currentUser(getState);
    if (user?.role !== 'partner' || !hasApiSession()) return;

    const key = userKey(user);
    const results = await settle([() => api().auth.me(), () => api().applications.me(), () => api().partner.restaurant(), () => api().partner.orders(), () => api().partner.menu()]);
    if (!sameAccount(getState, user)) return;
    const [me, application, store, orders, menu] = results.map(valueOf);

    if (me?.user) dispatch(updateUser(me.user));
    if (application) dispatch(setPartnerApplication({ userKey: key, application: application.application }));
    if (store?.restaurant) dispatch(setPartnerStore({ userKey: key, store: store.restaurant }));
    if (orders) dispatch(mergeOrders((orders.orders || []).map(apiOrderToLocal)));
    if (menu) dispatch(setPartnerMenu({ userKey: key, restaurant: menu.restaurant, items: (menu.items || []).map(apiMenuItemToLocal) }));
  };
}

// Light refresh for polling screens: only the restaurant's orders.
function syncPartnerOrders() {
  return async (dispatch, getState) => {
    const user = currentUser(getState);
    if (user?.role !== 'partner' || !hasApiSession()) return null;
    try {
      const { orders } = await api().partner.orders();
      if (!sameAccount(getState, user)) return null;
      dispatch(mergeOrders((orders || []).map(apiOrderToLocal)));
      return orders;
    } catch {
      return null;
    }
  };
}

// The "accepting orders" switch changes only after the server confirms it.
function setPartnerAvailability(online) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const result = await api().partner.availability(Boolean(online));
      if (sameAccount(getState, user)) dispatch(setPartnerOnline({ userKey: userKey(user), online: result.isAcceptingOrders }));
      return { ok: true, online: result.isAcceptingOrders };
    } catch (error) {
      return failure(error, 'Could not update availability.');
    }
  };
}

const apiTransition = (order, stage, prepMinutes, reason) => {
  if (stage === 'preparing') return api().partner.accept(order.id, prepMinutes);
  if (stage === 'ready') return api().partner.ready(order.id);
  if (stage === 'rejected') return api().partner.reject(order.id, reason);
  return null; // pickup and delivery belong to the rider (pickup code, then delivered)
};

// Accept / reject / ready go through the API for real orders. Labelled sample orders (isDemo) change locally and say so.
function transitionPartnerOrder({ id, stage, prepMinutes = 20, reason }) {
  return async (dispatch, getState) => {
    const state = getState();
    const user = currentUser(getState);
    const order = selectPartnerOrders(state).find(value => value.id === id);
    if (!order || !canTransitionOrder(order, stage)) return { ok: false, error: 'This order cannot move to that step.', code: 'INVALID_TRANSITION' };
    if (order.isDemo) {
      dispatch(transitionPartnerExample({ userKey: userKey(user), id, stage, prepMinutes, at: new Date().toISOString() }));
      return { ok: true };
    }
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const request = order.source === 'api' ? apiTransition(order, stage, prepMinutes, reason) : null;
    if (!request) return { ok: false, error: 'The rider completes pickup and delivery with the pickup code.', code: 'INVALID_TRANSITION' };
    try {
      const { order: updated } = await request;
      if (sameAccount(getState, user)) dispatch(replaceOrder(apiOrderToLocal(updated)));
      return { ok: true, order: updated };
    } catch (error) {
      return failure(error, 'Could not update this order.');
    }
  };
}

function delayPartnerPickup(id, minutes = 5) {
  return async (dispatch, getState) => {
    const state = getState();
    const user = currentUser(getState);
    const order = selectPartnerOrders(state).find(value => value.id === id);
    if (!order) return { ok: false, error: 'Order not found.', code: 'NOT_FOUND' };
    if (order.isDemo) { dispatch(delayPartnerExample({ userKey: userKey(user), id })); return { ok: true }; }
    if (!hasApiSession()) return NOT_SIGNED_IN;
    try {
      const { order: updated } = await api().partner.delay(order.id, minutes);
      if (sameAccount(getState, user)) dispatch(replaceOrder(apiOrderToLocal(updated)));
      return { ok: true, order: updated };
    } catch (error) {
      return failure(error, 'Could not delay this order.');
    }
  };
}

// ---------------------------------------------------------------- menu (/partner/menu*)
// Only the fields the API accepts are sent; the server owns ids, ownership and status.
const MENU_FIELDS = ['name', 'category', 'price', 'description', 'tags', 'options', 'available', 'recommended', 'sortOrder', 'imageRef', 'imageUrl', 'symbol'];
const menuBody = item => Object.fromEntries(MENU_FIELDS.filter(field => item[field] !== undefined).map(field => [field, field === 'price' ? Math.round(Number(item.price)) : item[field]]));

function savePartnerMenuItem(item) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const body = menuBody(item);
      const result = item.id ? await api().partner.updateMenuItem(item.id, body) : await api().partner.createMenuItem(body);
      const saved = apiMenuItemToLocal(result.item);
      if (sameAccount(getState, user)) dispatch(upsertPartnerMenuItem({ userKey: userKey(user), item: saved }));
      return { ok: true, item: saved };
    } catch (error) {
      return failure(error, 'Could not save this menu item.');
    }
  };
}

function setPartnerMenuItemAvailability(id, available) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const result = await api().partner.setMenuItemAvailability(id, Boolean(available));
      const saved = apiMenuItemToLocal(result.item);
      if (sameAccount(getState, user)) dispatch(upsertPartnerMenuItem({ userKey: userKey(user), item: saved }));
      return { ok: true, item: saved };
    } catch (error) {
      return failure(error, 'Could not change availability.');
    }
  };
}

// Saves the order of the whole menu (first to last) and takes the server's resulting order.
function reorderPartnerMenu(itemIds) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const result = await api().partner.reorderMenu(itemIds);
      const items = (result.items || []).map(apiMenuItemToLocal);
      if (sameAccount(getState, user)) dispatch(setPartnerMenu({ userKey: userKey(user), restaurant: getState().menu.partnerByUser[userKey(user)]?.restaurant || null, items }));
      return { ok: true, items };
    } catch (error) {
      return failure(error, 'Could not reorder the menu.');
    }
  };
}

// Delete archives the item on the server: it leaves the customer menu, past orders keep their snapshot.
function archivePartnerMenuItem(id) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      await api().partner.archiveMenuItem(id);
      if (sameAccount(getState, user)) dispatch(removePartnerMenuItem({ userKey: userKey(user), id }));
      return { ok: true };
    } catch (error) {
      return failure(error, 'Could not delete this menu item.');
    }
  };
}

// ---------------------------------------------------------------- store profile (/partner/restaurant)
function savePartnerStoreProfile(profile) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    const body = {
      name: profile.name?.trim(),
      description: profile.description?.trim() ?? '',
      address: profile.address?.trim(),
      phone: profile.phone?.trim() || null,
      ...(profile.cuisines?.length ? { cuisine: profile.cuisines.join(', ') } : {}),
      ...(profile.location ? { location: profile.location } : {}),
      ...(profile.logoUrl ? { logoUrl: profile.logoUrl } : {}),
      ...(profile.coverUrl ? { coverUrl: profile.coverUrl } : {}),
    };
    try {
      const { restaurant: store } = await api().partner.updateRestaurant(body);
      if (sameAccount(getState, user)) dispatch(setPartnerStore({ userKey: userKey(user), store }));
      return { ok: true, store };
    } catch (error) {
      return failure(error, 'Could not save the restaurant profile.');
    }
  };
}

// ---------------------------------------------------------------- onboarding (/applications)
// The picked files stay on the device. The API accepts fixture references only, so each picked document is sent as a fixture id.
const PARTNER_DOCUMENT_KINDS = { license: 'business', cnic: 'identity' };
const fixtureOf = (role, kind) => ({ kind, fixtureId: `fixture-${role}-${kind}-demo` });

function submitPartnerApplication() {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    const key = userKey(user);
    const account = selectPartnerAccount(getState());
    const profileProblem = validateRestaurant(account.profile);
    if (profileProblem) return { ok: false, error: profileProblem, code: 'INVALID_APPLICATION' };
    if (!account.documents.license || !account.documents.cnic || !account.documents.logo) return { ok: false, error: 'Add the business licence, owner ID and logo first (demo files only).', code: 'INVALID_APPLICATION' };
    const { profile } = account;
    const body = {
      restaurantName: profile.name.trim(),
      cuisine: profile.cuisines.join(', '),
      address: profile.address.trim(),
      description: profile.description?.trim() || '',
      phone: profile.phone?.trim() || undefined,
      ...(profile.location ? { lat: profile.location.lat, lng: profile.location.lng } : {}),
      documents: Object.entries(PARTNER_DOCUMENT_KINDS).filter(([kind]) => account.documents[kind]).map(([kind, apiKind]) => fixtureOf('partner', apiKind)),
    };
    try {
      const { application } = await api().applications.submit(body);
      if (sameAccount(getState, user)) dispatch(setPartnerApplication({ userKey: key, application }));
      return { ok: true, application };
    } catch (error) {
      // LOCATION_REQUIRED means the server has no Mapbox token and the form sent no coordinates: its message says what to do.
      return failure(error, 'Could not submit your application.');
    }
  };
}

function simulatePartnerApproval() {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const result = await api().applications.demoApprove();
      if (!sameAccount(getState, user)) return { ok: true, message: result.message };
      dispatch(setPartnerApplication({ userKey: userKey(user), application: result.application }));
      if (result.user) dispatch(updateUser(result.user));
      await dispatch(syncPartnerData());
      return { ok: true, message: result.message };
    } catch (error) {
      const base = failure(error, 'Could not simulate approval.');
      return { ...base, error: error?.status === 404 || error?.status === 0 ? `${base.error} ${APPROVAL_HINT}` : base.error };
    }
  };
}

module.exports = {
  syncPartnerData,
  syncPartnerOrders,
  setPartnerAvailability,
  transitionPartnerOrder,
  delayPartnerPickup,
  savePartnerMenuItem,
  setPartnerMenuItemAvailability,
  reorderPartnerMenu,
  archivePartnerMenuItem,
  savePartnerStoreProfile,
  submitPartnerApplication,
  simulatePartnerApproval,
  APPROVAL_HINT,
};
