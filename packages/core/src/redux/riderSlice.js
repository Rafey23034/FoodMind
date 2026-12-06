const { createSelector, createSlice } = require('@reduxjs/toolkit');
const { onboardingStatus } = require('../domain/approval.js');
const { resetUserData } = require('./authSlice');
const { userKey } = require('./userKey');
// Per-rider data. `application`, `online`, `apiOffer`, `activeDelivery`, `deliveries` and `earnings` are caches of /applications/me and /rider/*;
// `profile` is the form draft and `documents` are files picked on this device (only fixture references are ever sent).
const newAccount = () => ({ profile: {}, documents: {}, application: null, online: false, locationMode: null, apiOffer: null, activeDelivery: null, deliveries: [], earnings: null });
const EMPTY = Object.freeze(newAccount());
const keyFor = userKey;
const RIDER_DOCUMENTS = ['nationalId', 'drivingLicense', 'vehicleRegistration', 'profilePhoto'];
// Shared by the reducer and the screens so the UI can explain exactly what is missing.
function riderApplicationProblem(account) {
  const { fullName, phone, city, vehicle, vehicleRegistration } = account?.profile || {};
  if (!fullName?.trim() || !phone?.trim() || !city?.trim() || !vehicleRegistration?.trim()) return 'Complete your name, phone, city and vehicle registration first.';
  if (!vehicle) return 'Choose your delivery vehicle.';
  if (RIDER_DOCUMENTS.some(kind => !account?.documents?.[kind])) return 'Upload your national ID, driving licence, vehicle registration and profile photo first.';
  return '';
}
const accountFor = (state, userKey) => {
  const key = keyFor(userKey);
  if (!state.byUser[key]) state.byUser[key] = newAccount();
  return state.byUser[key];
};
const initialState = { byUser: {} };

const riderSlice = createSlice({
  name: 'rider', initialState,
  reducers: {
    loadRiderData(state, { payload }) {
      if (!payload?.byUser || typeof payload.byUser !== 'object' || Array.isArray(payload.byUser)) return;
      for (const [key, saved] of Object.entries(payload.byUser)) {
        if (!saved || typeof saved !== 'object') continue;
        state.byUser[keyFor(key)] = { ...EMPTY,
          profile: saved.profile || {}, documents: saved.documents || {},
          application: saved.application?.status && saved.application.status !== 'Draft' ? saved.application : null,
          online: Boolean(saved.online), apiOffer: saved.apiOffer || null, activeDelivery: saved.activeDelivery?.isApi ? saved.activeDelivery : null,
          deliveries: Array.isArray(saved.deliveries) ? saved.deliveries.filter(item => item?.isApi) : [], earnings: saved.earnings || null,
        };
      }
    },
    saveRiderProfile(state, { payload: { userKey, profile } }) {
      Object.assign(accountFor(state, userKey).profile, profile);
    },
    saveRiderDocument(state, { payload: { userKey, kind, document } }) {
      if (RIDER_DOCUMENTS.includes(kind)) accountFor(state, userKey).documents[kind] = document;
    },
    setRiderApplication(state, { payload: { userKey, application } }) { accountFor(state, userKey).application = application || null; },
    setRiderOnline(state, { payload: { userKey, online, locationMode } }) {
      const account = accountFor(state, userKey);
      account.online = Boolean(online);
      if (!online) account.locationMode = null;
      else if (locationMode !== undefined) account.locationMode = locationMode;
    },
    setRiderApiOffer(state, { payload: { userKey, offer } }) { accountFor(state, userKey).apiOffer = offer || null; },
    setRiderActiveDelivery(state, { payload: { userKey, delivery } }) { accountFor(state, userKey).activeDelivery = delivery || null; },
    setRiderEarnings(state, { payload: { userKey, earnings } }) { accountFor(state, userKey).earnings = earnings || null; },
    // Delivery history from the API replaces the list; ratings the rider gave on this phone are kept.
    setRiderDeliveries(state, { payload: { userKey, deliveries } }) {
      const account = accountFor(state, userKey);
      const ratings = new Map(account.deliveries.map(item => [item.id, item]));
      account.deliveries = deliveries.map(item => ({ ...item, rating: ratings.get(item.id)?.rating ?? item.rating ?? null, feedback: ratings.get(item.id)?.feedback }));
    },
    completeRiderDelivery(state, { payload: { userKey, at } }) {
      const account = accountFor(state, userKey);
      if (!account.activeDelivery) return;
      account.deliveries.unshift({ ...account.activeDelivery, status: 'Delivered', completedAt: at || new Date().toISOString(), rating: null });
      account.activeDelivery = null;
    },
    saveRiderProof(state, { payload }) {
      const active = accountFor(state, payload.userKey).activeDelivery;
      if (!active || (payload.deliveryId != null && active.id !== payload.deliveryId)) return;
      if ('uri' in payload) active.proofUri = payload.uri || null;
      if ('url' in payload) active.proofUrl = payload.url || null;
    },
    // 'to-pickup' -> 'to-customer' is confirmed by the server (pickup code); 'to-customer' -> 'arrived' is a screen step only.
    advanceRiderDelivery(state, { payload: { userKey, to } }) {
      const active = accountFor(state, userKey).activeDelivery;
      const next = { 'to-pickup': 'to-customer', 'to-customer': 'arrived' };
      if (active && next[active.status] === to) active.status = to;
    },
    rateRiderDelivery(state, { payload: { userKey, deliveryId, rating, comment } }) {
      const item = accountFor(state, userKey).deliveries.find(delivery => delivery.id === deliveryId);
      if (!item || !Number.isInteger(rating) || rating < 1 || rating > 5) return;
      item.rating = rating;
      item.feedback = String(comment || '').trim().slice(0, 300);
    },
  },
  extraReducers: builder => {
    builder.addCase(resetUserData, state => { state.byUser = {}; });
  },
});

const {
  loadRiderData, saveRiderProfile, saveRiderDocument, setRiderApplication, setRiderOnline, setRiderApiOffer, setRiderActiveDelivery,
  setRiderDeliveries, setRiderEarnings, completeRiderDelivery, saveRiderProof, advanceRiderDelivery, rateRiderDelivery,
} = riderSlice.actions;
const riderKey = keyFor;
const selectRiderAccount = state => state.rider?.byUser?.[keyFor(state.auth?.user)] || EMPTY;
// Onboarding state for routing: approvalStatus (from /auth/me) wins, then the submitted application.
const selectRiderApplication = createSelector(
  [state => state.auth?.user?.approvalStatus, state => selectRiderAccount(state).application],
  (approvalStatus, application) => ({ ...(application || {}), status: onboardingStatus('rider', approvalStatus, application) }),
);

module.exports = {
  reducer: riderSlice.reducer,
  loadRiderData,
  saveRiderProfile,
  saveRiderDocument,
  setRiderApplication,
  setRiderOnline,
  setRiderApiOffer,
  setRiderActiveDelivery,
  setRiderDeliveries,
  setRiderEarnings,
  completeRiderDelivery,
  saveRiderProof,
  advanceRiderDelivery,
  rateRiderDelivery,
  RIDER_DOCUMENTS,
  riderKey,
  selectRiderAccount,
  selectRiderApplication,
  riderApplicationProblem,
};
