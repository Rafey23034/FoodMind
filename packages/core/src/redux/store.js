const { configureStore } = require('@reduxjs/toolkit');
const { reducer: authReducer } = require('./authSlice');
const { reducer: cartReducer } = require('./cartSlice');
const { reducer: ordersReducer } = require('./ordersSlice');
const { reducer: addressesReducer } = require('./addressesSlice');
const { reducer: menuReducer } = require('./menuSlice');
const { reducer: customerReducer } = require('./customerSlice');
const { reducer: partnerReducer } = require('./partnerSlice');
const { reducer: riderReducer } = require('./riderSlice');

// Each slice handles one type of shared app data.
const store = configureStore({
  reducer: {
    auth: authReducer,
    cart: cartReducer,
    orders: ordersReducer,
    addresses: addressesReducer,
    menu: menuReducer,
    customer: customerReducer,
    partner: partnerReducer,
    rider: riderReducer,
  },
});

module.exports = { store };