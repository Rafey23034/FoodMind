const { createSelector, createSlice } = require('@reduxjs/toolkit');
const { resetUserData } = require('./authSlice');
const { selectUserKey, userKey } = require('./userKey');
// Orders are a cache of what the API returned for the signed-in account. They are only ever added or changed from API responses
// (mergeOrders / replaceOrder); there is no local order creation or local status change.
const ordersSlice = createSlice({
  name: 'orders',
  initialState: { items: [] },
  reducers: {
    loadOrders: (state, action) => { state.items = Array.isArray(action.payload) ? action.payload : []; },
    mergeOrders: (state, action) => {
      const incoming = Array.isArray(action.payload) ? action.payload : [];
      const byId = new Map(state.items.map(order => [String(order.id), order]));
      for (const order of incoming) {
        const current = byId.get(String(order.id));
        if (current?.updatedAt && order.updatedAt && String(current.updatedAt) > String(order.updatedAt)) continue;
        byId.set(String(order.id), { ...current, ...order });
      }
      state.items = [...byId.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    },
    // Replaces the cached list for the account (an order that is no longer returned disappears).
    setOrders: (state, action) => {
      const incoming = Array.isArray(action.payload) ? action.payload : [];
      state.items = [...incoming].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    },
    replaceOrder: (state, action) => {
      const index = state.items.findIndex(order => String(order.id) === String(action.payload?.id));
      if (index >= 0) state.items[index] = { ...state.items[index], ...action.payload };
      else if (action.payload?.id != null) state.items.unshift(action.payload);
    },
  },
  extraReducers: builder => {
    builder.addCase(resetUserData, state => { state.items = []; });
  },
});

const { loadOrders, mergeOrders, setOrders, replaceOrder } = ordersSlice.actions;

const selectOrderItems = state => state.orders.items;
// Customers see only the orders they placed; the partner portal sees every order for the restaurant.
const selectMyOrders = createSelector([selectOrderItems, selectUserKey], (items, key) =>
  items.filter(order => order.customerEmail && userKey(order.customerEmail) === key));
const selectMyOrder = (state, id) => selectMyOrders(state).find(order => order.id === id);

module.exports = {
  reducer: ordersSlice.reducer,
  loadOrders,
  mergeOrders,
  setOrders,
  replaceOrder,
  selectMyOrders,
  selectMyOrder,
};
