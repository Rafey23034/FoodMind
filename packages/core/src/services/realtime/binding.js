// Binds the subscription manager to the Redux store for ONE signed-in account at a time. Redux is only a cache:
// live documents are mapped to plain app orders and merged with the existing `mergeOrders` action, while
// unsubscribe functions and SDK objects stay inside the manager/adapter and never enter the store.
//
//   const binding = createRealtimeBinding({ manager, store });
//   binding.start(user)   // { id, role, email } -> role-scoped listeners (replaces the 10 s polling + WebSocket)
//   binding.stop()        // sign-out / account switch: user-scoped listeners are released and reset
//   attachRealtimeToStore(store, binding)   // does start/stop automatically from state.auth.user
//
// Role data that lives outside the shared orders list (rider offer, active delivery, delivery history) is passed
// to optional `sinks`, so this file does not depend on the rider slice or on the apps' thunk helpers:
//   sinks.orders(orders, ctx)       default for customer + partner: merge into state.orders
//   sinks.riderOrders(orders, ctx)  assigned orders of the rider (history)
//   sinks.riderActive(order|null, ctx)
//   sinks.riderOffers(offers, ctx)  live (unexpired) pending offers, newest first; re-delivered when one expires
// ctx = { user, state }.
const { realtimeQueries } = require('./queries');
const { withRiderLocation } = require('./mappers');
const { apiOrderToLocal } = require('../../domain/orderMap.js');

const KEEP_WHEN_MISSING = ['pickupCode', 'review'];
const identityOf = user => (user?.id && user?.role ? `${user.role}:${user.id}` : null);
const defaultTimers = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: handle => clearTimeout(handle) };

// A live document wins over what Redux holds, except for context only the API provides (pickup code, review text,
// route/ETA fetched by refreshOrderTracking, a rider position the list query does not carry).
function combineOrder(existing, incoming) {
  if (!existing) return incoming;
  const merged = { ...existing, ...incoming };
  for (const field of KEEP_WHEN_MISSING) if (incoming[field] == null && existing[field] != null) merged[field] = existing[field];
  if (incoming.rider && !incoming.rider.location && existing.rider?.location && existing.rider.id === incoming.rider.id) {
    merged.rider = { ...incoming.rider, location: existing.rider.location };
  }
  return merged;
}

// An older snapshot (typically from the local cache) must never overwrite a newer order already in Redux
// (for example the response of a cancel that completed through the API a moment earlier).
function freshOrders(incoming, existingItems) {
  const byId = new Map(existingItems.map(order => [String(order.id), order]));
  return incoming
    .filter(order => {
      const current = byId.get(String(order.id));
      return !(current?.updatedAt && order.updatedAt && String(current.updatedAt) > String(order.updatedAt));
    })
    .map(order => combineOrder(byId.get(String(order.id)), order));
}

const liveOffers = (offers, now) => offers.filter(offer => Date.parse(offer.expiresAt) > now);

function createRealtimeBinding({ manager, store, queries = realtimeQueries, sinks = {}, mergeOrders, mapOrder = apiOrderToLocal, now = () => Date.now(), timers = defaultTimers }) {
  if (!manager || !store) throw new TypeError('createRealtimeBinding needs a manager and a store.');
  const merge = mergeOrders || require('../../redux/ordersSlice').mergeOrders;
  let active = null; // { token, user, releases, timers }
  let sequence = 0;

  // Results are dropped once the session was replaced or Redux holds a different signed-in account.
  const isCurrent = session => {
    const signedIn = store.getState().auth?.user;
    return active === session && (!signedIn || signedIn.id === session.user.id);
  };

  function mergeIntoRedux(orders) {
    const fresh = freshOrders(orders.map(mapOrder), store.getState().orders?.items || []);
    if (fresh.length) store.dispatch(merge(fresh));
  }

  // Subscribes `descriptor` for the session and delivers each changed, server-confirmed result to `deliver`.
  function watch(session, descriptor, deliver) {
    let lastData;
    const handle = state => {
      if (!isCurrent(session) || (state.status !== 'ready' && state.status !== 'empty')) return;
      if (state.data === lastData) return; // metadata-only snapshot: nothing changed
      lastData = state.data;
      deliver(state.data, { user: session.user, state });
    };
    session.releases.push(manager.subscribe(descriptor, handle));
    handle(manager.getState(descriptor)); // another consumer may already have data for this key
  }

  function startOffers(session) {
    let timer = null;
    const deliver = (offers, ctx) => {
      timers.clearTimeout(timer);
      const live = liveOffers(offers, now());
      sinks.riderOffers?.(live, ctx);
      const next = Math.min(...live.map(offer => Date.parse(offer.expiresAt)));
      if (Number.isFinite(next)) {
        timer = timers.setTimeout(() => { if (isCurrent(session)) deliver(offers, ctx); }, Math.max(next - now(), 0) + 50);
      }
    };
    session.releases.push(() => timers.clearTimeout(timer));
    watch(session, queries.riderOffers(session.user), deliver);
  }

  function start(user) {
    const identity = identityOf(user);
    if (!identity) { stop(); return false; }
    if (active && identityOf(active.user) === identity) return true;
    stop();

    const profile = { id: user.id, role: user.role, email: user.email ?? null };
    const session = { token: ++sequence, user: profile, releases: [] };
    active = session;
    const ordersSink = sinks.orders || mergeIntoRedux;

    if (profile.role === 'customer') watch(session, queries.customerOrders(profile), ordersSink);
    else if (profile.role === 'partner') watch(session, queries.partnerOrders(profile), ordersSink);
    else if (profile.role === 'rider') {
      if (sinks.riderOrders) watch(session, queries.riderOrders(profile), sinks.riderOrders);
      if (sinks.riderActive) watch(session, queries.riderActiveOrders(profile), (orders, ctx) => sinks.riderActive(orders[0] || null, ctx));
      if (sinks.riderOffers) startOffers(session);
    }
    return true;
  }

  function stop() {
    const session = active;
    active = null;
    if (!session) return;
    for (const release of session.releases) release();
    // Everything keyed to a user goes; public catalogue listeners are independent of the session.
    manager.reset(descriptor => descriptor.scope !== 'public');
  }

  // Keeps one order live in Redux for a detail/tracking screen: the order document plus the rider's position
  // (deliveryLocations/{orderId}). Returns a release function.
  function trackOrder(orderId) {
    const session = active;
    if (!session) return () => {};
    const user = session.user;
    const releases = [];
    let order = null;
    let location = null;
    const push = () => {
      if (!isCurrent(session) || !order) return;
      mergeIntoRedux([withRiderLocation(order, location, user.role)]);
    };
    const listen = (descriptor, onData) => {
      let last;
      const handle = state => {
        if (!isCurrent(session) || (state.status !== 'ready' && state.status !== 'empty')) return;
        // The listener is a shared list; only this order's document matters here.
        const selected = descriptor.select(state.data)[0] || null;
        const fingerprint = JSON.stringify(selected);
        if (fingerprint === last) return;
        last = fingerprint;
        onData(selected);
        push();
      };
      releases.push(manager.subscribe(descriptor, handle));
      handle(manager.getState(descriptor));
    };
    listen(queries.order(user, orderId), value => { order = value; });
    listen(queries.deliveryLocation(user, orderId), value => { location = value; });
    return () => { for (const release of releases.splice(0)) release(); };
  }

  return { start, stop, trackOrder, get user() { return active?.user || null; } };
}

// Starts/stops the binding from the signed-in profile in Redux, so no session thunk needs to know about it.
function attachRealtimeToStore(store, binding) {
  let last;
  const sync = () => {
    const user = store.getState().auth?.user;
    const identity = identityOf(user);
    if (identity === last) return;
    last = identity;
    if (identity) binding.start(user);
    else binding.stop();
  };
  const unsubscribe = store.subscribe(sync);
  sync();
  return () => { unsubscribe(); last = undefined; binding.stop(); };
}

module.exports = { createRealtimeBinding, attachRealtimeToStore, freshOrders, combineOrder, liveOffers };
