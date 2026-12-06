import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { apiOrderToLocal, mergeOrders } from '@foodmind/core';
import { api } from '../services/api';
import { useRealtimeOrderTracking, useDeliveryLocation } from './useRealtimeOrders';

// Detail reads also supply fields deliberately absent from the public Firestore document, e.g. pickup code.
// Run on order/stage/assignment changes, never on location updates. Older deep-linked orders use the REST read.
export function useLiveOrderResource(orderId, { tracking = false } = {}) {
  const dispatch = useDispatch();
  const user = useSelector(state => state.auth.user);
  const order = useSelector(state => state.orders?.items?.find(item => String(item.id) === String(orderId)));
  const [result, setResult] = useState(null);
  const active = Boolean(user?.id && orderId);
  const key = `${user?.id || ''}:${orderId || ''}`;
  const stage = order?.dbStatus;
  const assigned = order?.rider?.id;
  const reviewed = order?.reviewed;
  useRealtimeOrderTracking(active ? orderId : null);
  const location = useDeliveryLocation(active && assigned && ['preparing', 'ready', 'picked_up'].includes(stage) ? orderId : null);
  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    const request = tracking ? api.orders.tracking(orderId) : user.role === 'partner' ? api.partner.order(orderId) : user.role === 'rider' ? api.rider.order(orderId) : api.orders.get(orderId);
    request.then(body => {
      if (cancelled) return;
      if (body.order) dispatch(mergeOrders([apiOrderToLocal(body.order)]));
      setResult({ key, body });
    }).catch(error => { if (!cancelled) setResult({ key, error: error.message || 'Could not load order.' }); });
    return () => { cancelled = true; };
  }, [dispatch, key, active, user?.role, orderId, stage, assigned, reviewed, tracking]);
  return { order, tracking: result?.key === key ? result.body : null, location: location.location, loading: active && !order && result?.key !== key, error: result?.key === key ? result.error : null };
}
