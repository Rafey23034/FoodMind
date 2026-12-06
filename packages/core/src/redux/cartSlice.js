const { createSelector, createSlice } = require('@reduxjs/toolkit');
const { restaurant, normalizeCart, pricing } = require('../domain/catalog.js');
const { selectAvailableItems, selectCatalogRestaurant } = require('./menuSlice');
const { login, logout, resetUserData } = require('./authSlice');
const { userKey } = require('./userKey');
// `items` is always the signed-in user's cart. Other accounts' carts wait in `byUser`
// and are swapped in on sign-in, so one person never sees another person's cart.
// `attempt` is { owner, id, fingerprint }: the stable checkout attempt id for the current cart, reused on retry and dropped
// on success or when the cart changes. `quote` is the server's bill for the cart it was requested for.
// `voucherId` is the reward voucher chosen at checkout (the server checks and applies it). `synced` is true once this account's saved
// cart (carts/{uid}, see cartSync.js) has been read; the cart is only saved to the server after that.
const initialState = { items: [], owner: null, byUser: {}, attempt: null, quote: null, note: '', voucherId: null, synced: false };

function stash(state) {
  if (!state.owner) return;
  if (state.items.length) state.byUser[state.owner] = state.items;
  else delete state.byUser[state.owner];
}

const cartSlice = createSlice({
  name: 'cart',
  initialState,
  reducers: {
    loadCart: (state, action) => {
      const saved = action.payload;
      if (saved && typeof saved === 'object' && saved.attempt?.id && saved.attempt?.owner) state.attempt = saved.attempt;
      if (Array.isArray(saved)) { state.items = normalizeCart(saved); return; }
      if (!saved || typeof saved !== 'object' || !saved.byUser || typeof saved.byUser !== 'object') return;
      state.byUser = {};
      for (const [key, items] of Object.entries(saved.byUser)) {
        const normalized = normalizeCart(items);
        if (normalized.length) state.byUser[key] = normalized;
      }
      if (state.owner && state.byUser[state.owner]) {
        state.items = state.byUser[state.owner];
        delete state.byUser[state.owner];
      }
    },
    setCheckoutAttempt: (state, action) => { state.attempt = action.payload; },
    clearCheckoutAttempt: state => { state.attempt = null; },
    setQuote: (state, action) => { state.quote = action.payload; },
    setVoucher: (state, action) => { state.voucherId = action.payload || null; state.quote = null; state.attempt = null; },
    setCartSynced: (state, action) => { state.synced = Boolean(action.payload); },
    // The account's saved cart from the server replaces the one on this device.
    replaceCartFromServer: (state, { payload }) => {
      state.items = normalizeCart(payload.items);
      state.note = String(payload.note || '').slice(0, 300);
      state.voucherId = payload.voucherId || null;
      state.quote = null;
      state.attempt = null;
    },
    // Optional delivery instruction for the order (sent as the order note, max 300 characters).
    setCartNote: (state, action) => { state.note = String(action.payload || '').slice(0, 300); },
    addItem: (state, action) => {
      const item = normalizeCart([action.payload])[0];
      if (!item) return; // Ignore malformed cart entries.
      // An order is for one restaurant: adding from another restaurant starts a new cart.
      if (state.items.length && String(state.items[0].restaurantId || restaurant.id) !== String(item.restaurantId || restaurant.id)) {
        state.items = [];
        state.quote = null;
        state.note = '';
      }
      const existing = state.items.find(value => value.id === item.id);
      if (existing) existing.quantity = Math.min(99, existing.quantity + item.quantity);
      else state.items.push(item);
    },
    changeQuantity: (state, action) => {
      const item = state.items.find(value => value.id === action.payload.id);
      if (item) item.quantity = Math.min(99, Math.max(1, item.quantity + action.payload.amount));
    },
    removeItem: (state, action) => {
      state.items = state.items.filter(value => value.id !== action.payload);
    },
    clearCart: state => { state.items = []; state.quote = null; state.note = ''; state.voucherId = null; },
    reorder: (state, action) => { state.items = normalizeCart(action.payload); },
    // Replaces stored price snapshots with current menu prices and drops unavailable dishes.
    syncCart: (state, action) => { state.items = normalizeCart(action.payload); },
  },
  extraReducers: builder => {
    builder.addCase(login, (state, action) => {
      const key = userKey(action.payload);
      if (state.owner === key) return;
      stash(state);
      state.items = state.byUser[key] || [];
      delete state.byUser[key];
      state.owner = key;
      if (state.attempt?.owner !== key) state.attempt = null;
      state.quote = null;
      state.note = '';
      state.voucherId = null;
      state.synced = false;
    });
    builder.addCase(resetUserData, state => {
      state.attempt = null;
      state.quote = null;
      state.voucherId = null;
      state.synced = false;
    });
    builder.addCase(logout, state => {
      stash(state);
      state.items = [];
      state.owner = null;
      state.attempt = null;
      state.quote = null;
      state.note = '';
      state.voucherId = null;
      state.synced = false;
    });
  },
});

const { loadCart, addItem, changeQuantity, removeItem, clearCart, reorder, syncCart, setCheckoutAttempt, clearCheckoutAttempt, setQuote, setVoucher, setCartSynced, replaceCartFromServer, setCartNote } = cartSlice.actions;
const cartMutations = new Set([addItem.type, changeQuantity.type, removeItem.type, clearCart.type, reorder.type, syncCart.type, setCartNote.type]);
function reducer(state, action) {
  const next = cartSlice.reducer(state, action);
  if (state && cartMutations.has(action.type) && (state.note !== next.note || cartRequestKey(state.items) !== cartRequestKey(next.items))) {
    return { ...next, attempt: null, quote: null };
  }
  return next;
}

// Persisted form: every account's cart, including the one currently in use.
function cartForStorage(cart) {
  return {
    byUser: { ...cart.byUser, ...(cart.owner && cart.items.length ? { [cart.owner]: cart.items } : {}) },
    ...(cart.attempt ? { attempt: cart.attempt } : {}),
  };
}

const selectCartItems = state => state.cart.items;
const selectCartNote = state => state.cart.note || '';
const baseDishId = item => item.dishId || String(item.id).replace(/-extra$/, '');

// Each cart line priced against today's menu. Unavailable or deleted dishes are flagged, not charged.
const selectCartLines = createSelector([selectCartItems, selectAvailableItems], (items, menu) => items.map(item => {
  const dish = menu.find(value => value.id === baseDishId(item));
  if (!dish) return { ...item, available: false };
  const extra = String(item.id).endsWith('-extra');
  const extraOption = (dish.options || []).find(option => option.id === 'extra-chicken');
  const price = dish.price + (extra ? extraOption?.priceDelta ?? pricing.extraChicken : 0);
  return { ...item, name: dish.name, price, available: true, priceChanged: price !== item.price, previousPrice: item.price };
}));

const selectCartCount = createSelector([selectCartItems], items => items.reduce((total, item) => total + item.quantity, 0));

// An instant ESTIMATE for the cart and checkout screens: the server's quote (selectCheckoutTotals) is the bill that counts.
const selectBill = createSelector([selectCartLines, selectCatalogRestaurant], (lines, venue) => {
  const subtotal = lines.filter(line => line.available).reduce((sum, item) => sum + item.price * item.quantity, 0);
  // All items belong to the same restaurant, so charge delivery once.
  const deliveryFee = subtotal > 0 ? venue?.deliveryFee ?? restaurant.deliveryFee : 0;
  const platformFee = subtotal > 0 ? pricing.platformFee : 0;
  return { subtotal, deliveryFee, platformFee, cartTotal: subtotal + deliveryFee + platformFee };
});

// What the server prices: restaurant, item ids, quantities and add-on ids (never prices).
// Carts saved before add-ons had ids only carry the -extra id suffix, so it still means Extra Chicken.
const optionIdsOf = item => (item.optionIds?.length ? item.optionIds : String(item.id).endsWith('-extra') ? ['extra-chicken'] : []);
const checkoutItems = lines => lines.map(line => ({ menuItemId: String(line.dishId || baseDishId(line)), quantity: line.quantity, ...(optionIdsOf(line).length ? { optionIds: optionIdsOf(line) } : {}) }));
const cartRequestKey = items => JSON.stringify(items.map(item => [String(item.restaurantId || restaurant.id), String(item.dishId || baseDishId(item)), item.quantity, optionIdsOf(item)]));
const selectVoucherId = state => state.cart.voucherId || null;
// Identifies what the server prices: the items and the chosen voucher.
const selectCartKey = createSelector([selectCartItems, selectVoucherId], (items, voucherId) => cartRequestKey(items) + (voucherId ? `|${voucherId}` : ''));

// What is saved to the server (PUT /cart): display fields only, trimmed to the API's limits. Prices are snapshots; checkout re-prices.
const text = (value, max) => (value ? String(value).slice(0, max) : null);
const toServerLine = item => ({
  id: String(item.id).slice(0, 128),
  dishId: String(item.dishId || baseDishId(item)).slice(0, 128),
  restaurantId: String(item.restaurantId || restaurant.id).slice(0, 128),
  restaurant: text(item.restaurant, 120),
  name: String(item.name).slice(0, 120),
  subtitle: text(item.subtitle, 160),
  option: text(item.option, 120),
  optionIds: optionIdsOf(item).slice(0, 10).map(id => String(id).slice(0, 64)),
  price: Math.round(Number(item.price) || 0),
  rating: Number.isFinite(item.rating) ? item.rating : null,
  symbol: text(item.symbol, 16),
  quantity: Math.min(99, Math.max(1, Math.round(Number(item.quantity) || 1))),
});
const selectServerCart = state => ({ items: state.cart.items.map(toServerLine), note: state.cart.note || '', voucherId: state.cart.voucherId || null });
// The server's bill for the current cart ({ status: 'ready', subtotal, deliveryFee, platformFee, discount, total }), a pending/failed request, or null.
const selectQuote = state => (state.cart.quote && state.cart.quote.key === selectCartKey(state) ? state.cart.quote : null);
// Totals to show at checkout: the server quote when it is ready, otherwise the estimate (estimated: true).
const selectCheckoutTotals = createSelector([selectBill, selectQuote], (bill, quote) => (quote?.status === 'ready'
  ? { subtotal: quote.subtotal, deliveryFee: quote.deliveryFee, platformFee: quote.platformFee, discount: quote.discount || 0, cartTotal: quote.total, estimated: false }
  : { ...bill, discount: 0, estimated: true }));

const selectCartProblems = createSelector([selectCartLines], lines => ({
  unavailable: lines.filter(line => !line.available),
  repriced: lines.filter(line => line.available && line.priceChanged),
}));

module.exports = {
  reducer,
  loadCart,
  addItem,
  setVoucher,
  setCartSynced,
  replaceCartFromServer,
  selectVoucherId,
  selectServerCart,
  changeQuantity,
  removeItem,
  clearCart,
  reorder,
  syncCart,
  selectCartLines,
  selectCartCount,
  selectBill,
  selectCartKey,
  selectQuote,
  selectCheckoutTotals,
  checkoutItems,
  cartRequestKey,
  setCheckoutAttempt,
  clearCheckoutAttempt,
  setQuote,
  setCartNote,
  selectCartNote,
  selectCartProblems,
  cartForStorage,
};
