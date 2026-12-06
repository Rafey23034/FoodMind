const { apiOrderToLocal } = require('../../domain/orderMap.js');
const { riderApplicationProblem, advanceRiderDelivery, completeRiderDelivery, selectRiderAccount, setRiderActiveDelivery, setRiderApiOffer, setRiderApplication, setRiderDeliveries, setRiderEarnings, setRiderOnline, saveRiderProfile } = require('../riderSlice');
const { updateUser } = require('../authSlice');
const { userKey } = require('../userKey');
const { APPROVAL_HINT } = require('./partner');
const { api, currentUser, failure, hasApiSession, NOT_SIGNED_IN, sameAccount, settle, valueOf } = require('./common');

const { optionalCoreDep } = require('../deps');

// The app decides how an online rider reports a position: 'gps' (foreground, permission based) or a labelled simulation.
const riderLocation = () => optionalCoreDep('riderLocation', { mode: 'simulation' });
const RIDER_DEMO_LOCATION = { lat: 31.4697, lng: 74.2728, accuracyM: 80, simulated: true };

function riderDeliveryFromOrder(order) {
  const local = apiOrderToLocal(order);
  return {
    id: local.id,
    orderId: local.id,
    requestId: null,
    restaurant: local.restaurant,
    pickupAddress: order.restaurantAddress || `Pick up from ${local.restaurant}`,
    customer: local.customerName || 'FoodMind customer',
    customerAddress: local.address,
    items: local.items,
    earnings: Number(local.deliveryFee) || 0,
    distanceKm: local.deliveryDistanceM != null ? (local.deliveryDistanceM / 1000).toFixed(1) : null,
    pickupCode: null, // the restaurant shows the code, the rider types it in: the API never sends it to the rider
    status: local.dbStatus === 'picked_up' ? 'to-customer' : 'to-pickup',
    proofUri: null,
    proofUrl: order.proofPhotoUrl ?? null,
    isApi: true,
    restaurantLocation: order.restaurantLocation ?? null,
    destination: order.destination ?? null,
    rider: order.rider ?? null,
    dbStatus: local.dbStatus,
    customerNote: order.customerNote || "",
    // Changes whenever the order or the rider's position changes, so the Mapbox map image reloads.
    mapVersion: [order.dbStatus, order.updatedAt, order.rider?.location?.lat, order.rider?.location?.lng].join('|'),
  };
}

// A delivered API order as a row in the rider's Earnings and History screens.
function riderHistoryFromOrder(order) {
  return {
    id: String(order.id),
    orderId: String(order.id),
    requestId: String(order.id),
    restaurant: order.restaurant,
    customer: order.customerName || 'FoodMind customer',
    customerAddress: order.address,
    distanceKm: order.deliveryDistanceM != null ? (order.deliveryDistanceM / 1000).toFixed(1) : null,
    earnings: Number(order.deliveryFee) || 0,
    completedAt: order.deliveredAt || order.updatedAt || order.createdAt,
    status: 'Delivered',
    rating: null,
    proofUrl: order.proofPhotoUrl ?? null,
    isApi: true,
  };
}

function riderOfferFromApi(offer) {
  return {
    ...offer,
    id: String(offer.id),
    orderId: String(offer.orderId),
    restaurantName: offer.restaurant?.name,
    restaurantAddress: offer.restaurant?.address,
    distanceKm: offer.distanceM != null ? (Number(offer.distanceM) / 1000).toFixed(1) : null,
  };
}

const pingLocation = () => api().rider.location(RIDER_DEMO_LOCATION);

function syncRiderData() {
  return async (dispatch, getState) => {
    const user = currentUser(getState);
    if (user?.role !== 'rider' || !hasApiSession()) return;

    const key = userKey(user);
    const results = await settle([
      () => api().auth.me(), () => api().applications.me(), () => api().rider.status(), () => api().rider.currentOffer(),
      () => api().rider.activeOrder(), () => api().rider.orders(), () => api().rider.earnings(),
    ]);
    if (!sameAccount(getState, user)) return;
    const [me, application, status, offer, active, orders, earnings] = results.map(valueOf);

    if (me?.user) dispatch(updateUser(me.user));
    if (application) dispatch(setRiderApplication({ userKey: key, application: application.application }));

    if (status) {
      const profile = status.rider;
      dispatch(setRiderOnline({ userKey: key, online: profile.isOnline, locationMode: profile.isOnline ? riderLocation().mode : null }));
      dispatch(saveRiderProfile({
        userKey: key,
        profile: { fullName: user.name, email: user.email, phone: user.phone || profile.phone || '', city: profile.city || '', vehicle: profile.vehicleType || '', vehicleRegistration: profile.vehicleRegistration || '' },
      }));
    }

    if (offer) dispatch(setRiderApiOffer({ userKey: key, offer: offer.offer ? riderOfferFromApi(offer.offer) : null }));

    if (active) {
      const current = getState().rider.byUser[key]?.activeDelivery;
      if (active.order) {
        const delivery = riderDeliveryFromOrder(active.order);
        if (current?.id === delivery.id) {
          delivery.proofUri = current.proofUri;
          delivery.proofUrl = current.proofUrl || delivery.proofUrl;
          if (current.status === 'arrived') delivery.status = 'arrived';
        }
        dispatch(setRiderActiveDelivery({ userKey: key, delivery }));
      } else if (current?.isApi) dispatch(setRiderActiveDelivery({ userKey: key, delivery: null }));
    }

    if (orders) dispatch(setRiderDeliveries({ userKey: key, deliveries: (orders.orders || []).filter(order => order.dbStatus === 'delivered').map(riderHistoryFromOrder) }));
    if (earnings) dispatch(setRiderEarnings({ userKey: key, earnings }));
  };
}

// The online switch changes only after the server confirms it.
function setRiderAvailability(online) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    const key = userKey(user);
    const location = riderLocation();
    try {
      if (online && location.mode === 'gps') {
        const permission = await location.ensurePermission();
        if (!permission.ok) return { ok: false, error: permission.error };
      }
      const result = await api().rider.setOnline(Boolean(online));
      if (!sameAccount(getState, user)) return { ok: true, online: result.rider.isOnline };
      dispatch(setRiderOnline({ userKey: key, online: result.rider.isOnline, locationMode: result.rider.isOnline ? location.mode : null }));
      if (!result.rider.isOnline) dispatch(setRiderApiOffer({ userKey: key, offer: null }));
      else if (location.mode === 'simulation') {
        try { await pingLocation(); } catch (error) { return failure(error, "Availability updated, but demo location could not be sent. Go offline and online to retry."); }
      }
      return { ok: true, online: result.rider.isOnline };
    } catch (error) {
      return failure(error, 'Could not change your availability.');
    }
  };
}

function respondToRiderOffer(offerId, action) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    const key = userKey(user);
    try {
      const result = await api().rider.respondToOffer(offerId, action);
      if (!sameAccount(getState, user)) return { ok: true, delivery: null };
      dispatch(setRiderApiOffer({ userKey: key, offer: null }));
      const delivery = result.order ? riderDeliveryFromOrder(result.order) : null;
      if (delivery) dispatch(setRiderActiveDelivery({ userKey: key, delivery }));
      return { ok: true, delivery, declined: Boolean(result.declined) };
    } catch (error) {
      return failure(error, 'Could not answer this delivery offer.');
    }
  };
}

// The rider types the code the restaurant shows; the server checks it.
function pickupApiOrder(orderId, code) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      await api().rider.pickup(orderId, code);
      if (sameAccount(getState, user)) dispatch(advanceRiderDelivery({ userKey: userKey(user), to: 'to-customer' }));
      return { ok: true };
    } catch (error) {
      return failure(error, 'That pickup code did not match.');
    }
  };
}

// Completion carries the private proof link the rider uploaded (if any); it is never a made-up local reference.
function completeApiOrder(orderId) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    const active = selectRiderAccount(getState()).activeDelivery;
    try {
      await api().rider.delivered(orderId, active?.id === String(orderId) ? active.proofUrl || undefined : undefined);
      if (sameAccount(getState, user)) {
        dispatch(completeRiderDelivery({ userKey: userKey(user), at: new Date().toISOString() }));
        dispatch(syncRiderData());
      }
      return { ok: true };
    } catch (error) {
      return failure(error, 'Could not complete this delivery.');
    }
  };
}

// ---------------------------------------------------------------- onboarding (/applications)
const RIDER_DOCUMENT_KINDS = { nationalId: 'identity', drivingLicense: 'license', vehicleRegistration: 'vehicle' };

function submitRiderApplication() {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    const account = selectRiderAccount(getState());
    const problem = riderApplicationProblem(account);
    if (problem) return { ok: false, error: problem, code: 'INVALID_APPLICATION' };
    const body = {
      vehicle: account.profile.vehicle,
      documents: Object.entries(RIDER_DOCUMENT_KINDS).filter(([kind]) => account.documents[kind]).map(([, apiKind]) => ({ kind: apiKind, fixtureId: `fixture-rider-${apiKind}-demo` })),
    };
    try {
      const { application } = await api().applications.submit(body);
      if (sameAccount(getState, user)) dispatch(setRiderApplication({ userKey: userKey(user), application }));
      return { ok: true, application };
    } catch (error) {
      return failure(error, 'Could not submit your application.');
    }
  };
}

function simulateRiderApproval() {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const result = await api().applications.demoApprove();
      if (!sameAccount(getState, user)) return { ok: true, message: result.message };
      dispatch(setRiderApplication({ userKey: userKey(user), application: result.application }));
      if (result.user) dispatch(updateUser(result.user));
      await dispatch(syncRiderData());
      return { ok: true, message: result.message };
    } catch (error) {
      const base = failure(error, 'Could not simulate approval.');
      return { ...base, error: error?.status === 404 || error?.status === 0 ? `${base.error} ${APPROVAL_HINT}` : base.error };
    }
  };
}

module.exports = {
  RIDER_DEMO_LOCATION,
  riderOfferFromApi,
  riderDeliveryFromOrder,
  riderHistoryFromOrder,
  syncRiderData,
  setRiderAvailability,
  respondToRiderOffer,
  pickupApiOrder,
  completeApiOrder,
  submitRiderApplication,
  simulateRiderApproval,
};
