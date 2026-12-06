const { createSlice } = require('@reduxjs/toolkit');
const { resetUserData } = require('./authSlice');
const { userKey } = require('./userKey');
// Saved addresses are a cache of the account's /addresses list, separated by account. Only addresses the server knows (apiId) are kept.
const EMPTY_ADDRESSES = [];
const addressesSlice = createSlice({
  name: 'addresses',
  initialState: { byUser: {}, selectedByUser: {} },
  reducers: {
    loadAddresses: (state, action) => {
      state.byUser = {};
      state.selectedByUser = {};
      for (const [key, list] of Object.entries(action.payload?.byUser || {})) {
        const known = (Array.isArray(list) ? list : []).filter(address => address?.apiId);
        if (!known.length) continue;
        state.byUser[key] = known;
        const selected = action.payload.selectedByUser?.[key];
        state.selectedByUser[key] = known.some(address => address.id === selected) ? selected : known[0].id;
      }
    },
    setUserAddresses: (state, action) => {
      const { userKey, addresses, selectedId } = action.payload;
      state.byUser[userKey] = Array.isArray(addresses) ? addresses : [];
      const selected = addresses?.some(address => address.id === selectedId)
        ? selectedId
        : addresses?.find(address => address.isDefault)?.id || addresses?.[0]?.id || null;
      state.selectedByUser[userKey] = selected;
    },
    saveAddress: (state, action) => {
      const { userKey, address } = action.payload;
      if (!state.byUser[userKey]) state.byUser[userKey] = [];
      const list = state.byUser[userKey];
      const index = list.findIndex(value => value.id === address.id);
      if (index >= 0) list[index] = address;
      else list.push(address);
      if (!state.selectedByUser[userKey]) state.selectedByUser[userKey] = address.id;
    },
    deleteAddress: (state, action) => {
      const { userKey, id } = action.payload;
      state.byUser[userKey] = (state.byUser[userKey] || []).filter(value => value.id !== id);
      if (state.selectedByUser[userKey] === id) {
        state.selectedByUser[userKey] = state.byUser[userKey][0]?.id || null;
      }
    },
    selectAddress: (state, action) => {
      const { userKey, id } = action.payload;
      if ((state.byUser[userKey] || []).some(value => value.id === id)) {
        state.selectedByUser[userKey] = id;
      }
    },
  },
  extraReducers: builder => {
    builder.addCase(resetUserData, state => { state.byUser = {}; state.selectedByUser = {}; });
  },
});
const { loadAddresses, setUserAddresses, saveAddress, deleteAddress, selectAddress } = addressesSlice.actions;
const addressUserKey = userKey;
const selectUserAddresses = state => state.addresses.byUser[addressUserKey(state.auth.user)] || EMPTY_ADDRESSES;
const selectDeliveryAddress = state => {
  const userKey = addressUserKey(state.auth.user);
  return (state.addresses.byUser[userKey] || []).find(
    value => value.id === state.addresses.selectedByUser[userKey]
  ) || null;
};

module.exports = {
  reducer: addressesSlice.reducer,
  loadAddresses,
  setUserAddresses,
  saveAddress,
  deleteAddress,
  selectAddress,
  addressUserKey,
  selectUserAddresses,
  selectDeliveryAddress,
};
