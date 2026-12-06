const { createSelector, createSlice } = require('@reduxjs/toolkit');
const { samplePartnerOrders, updatedPartnerOrder, delayedOrder } = require('../domain/partnerOrders.js');
const { onboardingStatus } = require('../domain/approval.js');
const { resetUserData } = require('./authSlice');
const { selectCatalogRestaurant } = require('./menuSlice');
const { userKey } = require('./userKey');
// Per-partner data. `application` and `store` are caches of /applications/me and /partner/restaurant; `profile` is the form draft
// (what the partner typed), `documents` and `photos` are files picked on this device (only fixture references are ever sent),
// and `demoOrders` are the clearly labelled sample orders.
const newAccount = () => ({ profile: {}, documents: {}, photos: [], application: null, store: null, online: false, demoOrders: [] });
const EMPTY = Object.freeze(newAccount());
const partnerKey = userKey;
function accountFor(state, key) {
  if (!state.byUser[key]) state.byUser[key] = newAccount();
  return state.byUser[key];
}

const slice = createSlice({
  name: 'partner', initialState: { byUser: {} },
  reducers: {
    loadPartnerData(state, { payload }) {
      if (!payload?.byUser || typeof payload.byUser !== 'object' || Array.isArray(payload.byUser)) return;
      for (const [key, account] of Object.entries(payload.byUser)) {
        if (!account || typeof account !== 'object') continue;
        state.byUser[userKey(key)] = { ...EMPTY, ...account,
          profile: account.profile || {}, documents: account.documents || {}, photos: Array.isArray(account.photos) ? account.photos : [],
          application: account.application?.status ? account.application : null, store: account.store || null,
          demoOrders: Array.isArray(account.demoOrders) ? account.demoOrders : [] };
      }
    },
    savePartnerProfile(state, { payload: { userKey: key, profile } }) {
      Object.assign(accountFor(state, key).profile, profile);
    },
    setPartnerOnline(state, { payload: { userKey: key, online } }) { accountFor(state, key).online = Boolean(online); },
    // The restaurant document from GET /partner/restaurant: it is the profile the portal shows once the application is approved.
    setPartnerStore(state, { payload: { userKey: key, store } }) {
      const account = accountFor(state, key);
      account.store = store || null;
      if (store) account.online = Boolean(store.isOpen);
    },
    setPartnerApplication(state, { payload: { userKey: key, application } }) {
      accountFor(state, key).application = application || null;
    },
    savePartnerDocument(state, { payload: { userKey: key, kind, document } }) {
      if (['license', 'cnic', 'logo'].includes(kind)) accountFor(state, key).documents[kind] = document;
    },
    addPartnerPhotos(state, { payload: { userKey: key, photos } }) { accountFor(state, key).photos.push(...photos); },
    removePartnerPhoto(state, { payload: { userKey: key, uri } }) {
      const account = accountFor(state, key);
      account.photos = account.photos.filter(photo => photo.uri !== uri);
    },
    loadPartnerExamples(state, { payload: { userKey: key, at, reset = false } }) {
      const account = accountFor(state, key);
      if (!account.demoOrders.length || reset) account.demoOrders = samplePartnerOrders(at);
    },
    transitionPartnerExample(state, { payload: { userKey: key, id, stage, prepMinutes, at } }) {
      const account = accountFor(state, key);
      const index = account.demoOrders.findIndex(order => order.id === id);
      if (index >= 0) account.demoOrders[index] = updatedPartnerOrder(account.demoOrders[index], stage, { prepMinutes, at });
    },
    delayPartnerExample(state, { payload: { userKey: key, id } }) {
      const account = accountFor(state, key);
      const index = account.demoOrders.findIndex(order => order.id === id);
      if (index >= 0) account.demoOrders[index] = delayedOrder(account.demoOrders[index]);
    },
  },
  extraReducers: builder => {
    builder.addCase(resetUserData, state => { state.byUser = {}; });
  },
});
const { loadPartnerData, savePartnerProfile, setPartnerOnline, setPartnerStore, setPartnerApplication, savePartnerDocument, addPartnerPhotos, removePartnerPhoto, loadPartnerExamples, transitionPartnerExample, delayPartnerExample } = slice.actions;
const selectPartnerAccount = state => state.partner?.byUser[partnerKey(state.auth.user)] || EMPTY;
const selectPartnerOrders = createSelector(
  [state => state.orders.items, state => selectPartnerAccount(state).demoOrders],
  (orders, demoOrders) => [...orders, ...demoOrders].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))),
);
// Onboarding state for routing: approvalStatus (from /auth/me) wins, then the submitted application.
const selectPartnerApplication = createSelector(
  [state => state.auth.user?.approvalStatus, state => selectPartnerAccount(state).application],
  (approvalStatus, application) => ({ ...(application || {}), status: onboardingStatus('partner', approvalStatus, application) }),
);
// Customers can check out only while the restaurant they are shopping at is open (unknown until the catalog loads: the server decides).
const selectRestaurantOnline = state => selectCatalogRestaurant(state)?.isOpen ?? true;
function defaultPartnerProfile(user) {
  return { name: '', ownerName: user?.name || '', email: user?.email || '', phone: user?.phone || '', address: '', description: '',
    openingHours: '11:00 AM - 11:00 PM', cuisines: [], logoUri: null, coverUri: null };
}

module.exports = {
  reducer: slice.reducer,
  loadPartnerData,
  savePartnerProfile,
  setPartnerOnline,
  setPartnerStore,
  setPartnerApplication,
  savePartnerDocument,
  addPartnerPhotos,
  removePartnerPhoto,
  loadPartnerExamples,
  transitionPartnerExample,
  delayPartnerExample,
  partnerKey,
  selectPartnerAccount,
  selectPartnerApplication,
  selectPartnerOrders,
  selectRestaurantOnline,
  defaultPartnerProfile,
};
