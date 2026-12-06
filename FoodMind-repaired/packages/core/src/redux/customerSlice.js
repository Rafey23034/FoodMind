const { createSelector, createSlice } = require('@reduxjs/toolkit');
const { resetUserData } = require('./authSlice');
const { selectMyOrders } = require('./ordersSlice');
const { userKey } = require('./userKey');
// Per-account customer data. `favourites`, `settings`, `rewards` and `vouchers` are caches of /account/* responses; `profile` (photo, saved
// location) is device-local. Support reports go to the API (/support/tickets) and are not cached here.
const newAccount = () => ({ vouchers: [], profile: {}, favourites: { restaurantIds: [], dishes: [] }, settings: null, rewards: null });
const EMPTY_ACCOUNT = Object.freeze(newAccount());
const REWARD_COST = 100;
const POINTS_PER_EVENT = 20; // mirrors the server's ledger rule (apps/api/src/repos/rewards.js) for the estimate below
const customerKey = userKey;
function accountFor(state, key) {
  if (!state.byUser[key]) state.byUser[key] = newAccount();
  return state.byUser[key];
}
function normalizeAccount(account) {
  const base = newAccount();
  if (!account || typeof account !== 'object') return base;
  const result = { ...base, profile: account.profile && typeof account.profile === 'object' ? account.profile : {} };
  if (account.settings && typeof account.settings === 'object') result.settings = account.settings;
  return result;
}

const customerSlice = createSlice({
  name: 'customer', initialState: { byUser: {} },
  reducers: {
    loadCustomerData(state, { payload }) {
      if (!payload?.byUser || typeof payload.byUser !== 'object' || Array.isArray(payload.byUser)) return;
      for (const [key, account] of Object.entries(payload.byUser)) state.byUser[userKey(key)] = normalizeAccount(account);
    },
    saveProfile(state, { payload: { userKey: key, profile } }) {
      accountFor(state, key).profile = profile;
    },
    setFavourites(state, { payload: { userKey: key, restaurantIds, dishes } }) {
      accountFor(state, key).favourites = { restaurantIds: restaurantIds || [], dishes: dishes || [] };
    },
    setCustomerSettings(state, { payload: { userKey: key, settings } }) {
      accountFor(state, key).settings = settings || null;
    },
    setRewards(state, { payload: { userKey: key, points, history } }) {
      accountFor(state, key).rewards = { points: Number(points) || 0, history: Array.isArray(history) ? history : [] };
    },
    setVouchers(state, { payload: { userKey: key, vouchers } }) {
      accountFor(state, key).vouchers = Array.isArray(vouchers) ? vouchers : [];
    },
  },
  extraReducers: builder => {
    builder.addCase(resetUserData, state => { state.byUser = {}; });
  },
});

const { loadCustomerData, saveProfile, setFavourites, setCustomerSettings, setRewards, setVouchers } = customerSlice.actions;
const selectCustomer = state => state.customer.byUser[customerKey(state.auth.user)] || EMPTY_ACCOUNT;
const selectIsFavorite = (state, dishId, restaurantId) => selectCustomer(state).favourites.dishes
  .some(item => item.menuItemId === String(dishId) && (restaurantId == null || item.restaurantId === String(restaurantId)));

// Rewards come from the API ledger when it answers. Until the server has a read route for it, the balance is ESTIMATED from the
// account's own orders with the same rule the server applies (20 points per delivered order and per review) and flagged `estimated`.
const selectRewards = createSelector([selectCustomer, selectMyOrders], (account, orders) => {
  if (account.rewards) return { ...account.rewards, estimated: false };
  const history = [];
  for (const order of orders) {
    if (order.dbStatus === 'delivered') history.push({ id: `delivery-${order.id}`, points: POINTS_PER_EVENT, label: `Completed order #${String(order.id).slice(-6)}`, createdAt: order.deliveredAt || order.updatedAt || order.createdAt });
    if (order.reviewed) history.push({ id: `review-${order.id}`, points: POINTS_PER_EVENT, label: `Order review #${String(order.id).slice(-6)}`, createdAt: order.review?.createdAt || order.updatedAt || order.createdAt });
  }
  history.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return { points: history.reduce((sum, event) => sum + event.points, 0), history, estimated: true };
});
// The server ledger already includes the points spent on vouchers.
const selectPoints = createSelector([selectRewards], rewards => rewards.points);
const selectVouchers = state => selectCustomer(state).vouchers;
// The customer's own reviews, read from their orders (the server keeps the review on the order).
const selectMyReviews = createSelector([selectMyOrders], orders => orders.filter(order => order.review).map(order => ({
  id: `review-${order.id}`, orderId: order.id, dishName: order.items?.[0]?.name || order.restaurant, restaurant: order.restaurant,
  rating: order.review.restaurantRating, riderRating: order.review.riderRating, comment: order.review.comment || '',
  createdAt: order.review.createdAt, updatedAt: order.review.updatedAt,
})));

module.exports = {
  reducer: customerSlice.reducer,
  loadCustomerData,
  saveProfile,
  setFavourites,
  setCustomerSettings,
  setRewards,
  setVouchers,
  selectVouchers,
  REWARD_COST,
  customerKey,
  selectCustomer,
  selectRewards,
  selectPoints,
  selectMyReviews,
  selectIsFavorite,
};
