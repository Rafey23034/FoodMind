import { useEffect, useMemo, useState } from 'react';
import { realtimeQueries } from '@foodmind/core/src/services/realtime/queries';
import { liveOffers } from '@foodmind/core/src/services/realtime/binding';
import { withRiderLocation } from '@foodmind/core/src/services/realtime/mappers';
import { trackOrderRealtime } from '../services/firestoreRealtime';
import { useRealtimeQuery, useRealtimeUser } from './useRealtime';

const NONE = Object.freeze([]);
const ORDER_LIST_QUERY = { customer: 'customerOrders', partner: 'partnerOrders', rider: 'riderOrders' };
const LOCATION_STATUSES = ['preparing', 'ready', 'picked_up'];

// Live order list of the signed-in account. `role` must match the signed-in role, otherwise nothing is subscribed
// (idle), so one role can never read another role's list. orders are app-shaped (same as the API's).
export function useOrders(role) {
  const user = useRealtimeUser();
  const descriptor = useMemo(
    () => (user && user.role === role && ORDER_LIST_QUERY[role] ? realtimeQueries[ORDER_LIST_QUERY[role]](user) : null),
    [user, role],
  );
  const result = useRealtimeQuery(descriptor);
  return { ...result, orders: result.data || NONE };
}

// One order the signed-in account takes part in, with the rider's live position merged in while a rider is on it.
// `notFound` is true once the server confirmed there is no such order for this account.
export function useOrder(orderId) {
  const user = useRealtimeUser();
  const descriptor = useMemo(() => (user && orderId ? realtimeQueries.order(user, String(orderId)) : null), [user, orderId]);
  const result = useRealtimeQuery(descriptor);
  const base = useMemo(() => descriptor?.select(result.data)[0] || null, [descriptor, result.data]);
  // The listener is the account's order list; "not found" is only claimed once the server has answered it.
  const answered = !base && !result.error && !result.offline && (result.status === 'ready' || result.status === 'empty');
  const locationActive = Boolean(base?.rider) && LOCATION_STATUSES.includes(base.dbStatus);
  const location = useDeliveryLocation(locationActive ? orderId : null);
  const order = useMemo(() => withRiderLocation(base, location.location, user?.role), [base, location.location, user?.role]);
  return {
    ...result,
    kind: answered ? 'empty' : result.kind,
    empty: answered,
    loading: result.loading,
    order,
    notFound: answered,
    location: location.location,
  };
}

// The rider's last reported position for an order ({ lat, lng, simulated, updatedAt, accuracyM }) or null before the first ping.
export function useDeliveryLocation(orderId) {
  const user = useRealtimeUser();
  const descriptor = useMemo(() => (user && orderId ? realtimeQueries.deliveryLocation(user, String(orderId)) : null), [user, orderId]);
  const result = useRealtimeQuery(descriptor);
  const location = useMemo(() => descriptor?.select(result.data)[0] || null, [descriptor, result.data]);
  // Many documents arrive on one shared listener; "empty" here means no ping for THIS order yet.
  const noPing = !location && (result.status === 'ready' || result.status === 'empty');
  return { ...result, location, ...(noPing ? { kind: result.offline ? result.kind : 'empty', empty: !result.offline } : {}) };
}

// Live pending delivery offers for the signed-in rider. Expired offers disappear on time even though Firestore
// sends no snapshot at expiry. `offer` is the newest live one.
export function useRiderOffers(enabled = true) {
  const user = useRealtimeUser();
  const descriptor = useMemo(() => (enabled && user?.role === 'rider' ? realtimeQueries.riderOffers(user) : null), [enabled, user]);
  const result = useRealtimeQuery(descriptor);
  const [tick, setTick] = useState(0);
  const offers = useMemo(() => liveOffers(result.data || NONE, Date.now()), [result.data, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const next = Math.min(...offers.map(offer => Date.parse(offer.expiresAt)));
    if (!Number.isFinite(next)) return undefined;
    const timer = setTimeout(() => setTick(value => value + 1), Math.max(next - Date.now(), 0) + 50);
    return () => clearTimeout(timer);
  }, [offers]);

  return { ...result, offers, offer: offers[0] || null };
}

// Keeps one order and its rider position live inside Redux for screens that read orders from the store
// (tracking, order details). Call it from the screen; it releases its listeners on unmount.
export function useRealtimeOrderTracking(orderId) {
  const user = useRealtimeUser();
  useEffect(() => (user && orderId ? trackOrderRealtime(String(orderId)) : undefined), [user, orderId]);
}
