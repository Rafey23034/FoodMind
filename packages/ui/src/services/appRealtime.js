import { attachRealtime, configureRealtimeSinks, getRealtimeManager, isRealtimeAvailable } from './firestoreRealtime';
import { realtimeQueries, apiMenuItemToLocal, setRestaurants, setRestaurantMenu, setPartnerStore, setPartnerMenu, setRiderApiOffer, setRiderActiveDelivery, setRiderDeliveries, selectRiderAccount, riderOfferFromApi, riderDeliveryFromOrder, riderHistoryFromOrder, mergeOrders, apiOrderToLocal, userKey, syncRewards } from '@foodmind/core';
import { api } from './api';
import { setRiderEarnings } from '../redux/riderSlice';

// Shared by native and web via AppStorage. No subscriptions or tokens are stored in Redux.
export function attachAppRealtime(store) {
  if (!isRealtimeAvailable()) return () => {};
  let lastHistory = null;
  const current = user => store.getState().auth.user?.id === user.id;
  configureRealtimeSinks({
    riderOffers(offers, { user }) {
      if (current(user)) store.dispatch(setRiderApiOffer({ userKey: userKey(user), offer: offers[0] ? riderOfferFromApi(offers[0]) : null }));
    },
    riderActive(order, { user }) {
      if (!current(user)) return;
      const old = selectRiderAccount(store.getState()).activeDelivery;
      const delivery = order ? riderDeliveryFromOrder(order) : null;
      if (delivery && old?.id === delivery.id) {
        delivery.proofUri = old.proofUri ?? null;
        delivery.proofUrl = old.proofUrl ?? delivery.proofUrl;
        if (old.status === 'arrived' && delivery.status === 'to-customer') delivery.status = 'arrived';
      }
      store.dispatch(setRiderActiveDelivery({ userKey: userKey(user), delivery }));
    },
    riderOrders(orders, { user }) {
      if (!current(user)) return;
      const delivered = orders.filter(order => order.dbStatus === 'delivered');
      store.dispatch(mergeOrders(orders.map(apiOrderToLocal)));
      store.dispatch(setRiderDeliveries({ userKey: userKey(user), deliveries: delivered.map(riderHistoryFromOrder) }));
      const fingerprint = JSON.stringify([user.id, delivered.map(order => [order.id, order.updatedAt])]);
      if (lastHistory === fingerprint) return;
      lastHistory = fingerprint;
      api.rider.earnings().then(earnings => {
        if (current(user) && lastHistory === fingerprint) store.dispatch(setRiderEarnings({ userKey: userKey(user), earnings }));
      }).catch(() => {});
    },
  });
  const detachOrders = attachRealtime(store);
  const manager = getRealtimeManager();
  let releases = [];
  let partnerMenuRelease = null;
  let identity = null;
  let catalogGeneration = 0;
  let partnerRestaurantId = null;
  const release = () => {
    catalogGeneration++;
    releases.forEach(stop => stop());
    releases = [];
    partnerMenuRelease?.(); partnerMenuRelease = null;
    partnerRestaurantId = null;
  };
  function syncCatalog() {
    const user = store.getState().auth.user;
    const next = user ? `${user.id}:${user.role}:${user.approvalStatus}` : null;
    if (identity === next) return;
    identity = next; release();
    if (!user) return;
    const generation = catalogGeneration;
    const live = (descriptor, consume) => {
      let last;
      const handle = state => {
        if (generation !== catalogGeneration || !current(user) || state.fromCache || !['ready', 'empty'].includes(state.status) || state.data === last) return;
        last = state.data;
        consume(state.data || []);
      };
      const stop = manager.subscribe(descriptor, handle);
      handle(manager.getState(descriptor));
      return stop;
    };
    if (user.role === 'customer') {
      const menuIds = new Set();
      releases.push(live(realtimeQueries.activeRestaurants(), venues => {
        store.dispatch(setRestaurants(venues));
        // One menu listener per active restaurant, added as restaurants appear and released with the rest on logout.
        for (const venue of venues) {
          if (menuIds.has(venue.id)) continue;
          menuIds.add(venue.id);
          releases.push(live(realtimeQueries.restaurantMenu(venue.id, { restaurantName: venue.name }), items => store.dispatch(setRestaurantMenu({ restaurantId: venue.id, items: items.map(apiMenuItemToLocal) }))));
        }
      }));
    } else if (user.role === 'partner' && user.approvalStatus === 'approved') {
      releases.push(live(realtimeQueries.partnerRestaurants(user), values => {
        const venue = values[0];
        if (!venue) return;
        store.dispatch(setPartnerStore({ userKey: userKey(user), store: { ...venue, isAcceptingOrders: venue.isOpen } }));
        if (partnerRestaurantId === venue.id) return;
        partnerMenuRelease?.();
        partnerRestaurantId = venue.id;
        partnerMenuRelease = live(realtimeQueries.partnerMenu(user, venue.id), items => store.dispatch(setPartnerMenu({ userKey: userKey(user), restaurant: venue, items: items.map(apiMenuItemToLocal) })));
      }));
    }
  }
  let rewardFingerprint = null;
  const sync = () => {
    syncCatalog();
    const state = store.getState();
    const user = state.auth.user;
    if (user?.role !== 'customer') { rewardFingerprint = null; return; }
    const fingerprint = JSON.stringify([user.id, (state.orders.items || []).filter(order => order.dbStatus === 'delivered').map(order => [order.id, order.reviewed]).sort()]);
    if (rewardFingerprint === fingerprint) return;
    const previous = rewardFingerprint;
    rewardFingerprint = fingerprint;
    if (previous !== null) store.dispatch(syncRewards());
  };
  const unsubscribe = store.subscribe(sync);
  sync();
  return () => { unsubscribe(); release(); detachOrders(); lastHistory = null; };
}
