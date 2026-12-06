import { createContext, useContext, useEffect } from 'react';
import { AppState } from 'react-native';
import { useSelector } from 'react-redux';
import { useOrders, useRiderOffers } from '../../hooks/useRealtimeOrders';
import { selectRiderAccount } from '../../redux/riderSlice';
import { RIDER_DEMO_LOCATION } from '../../redux/apiThunks';
import { api } from '../../services/api';
import { createRiderGpsSource } from '../../services/location/riderLocation';
import { createSimulationSource } from '../../services/location/simulationSource';
import { createLocationTracker } from '../../services/location/tracker';

export const RiderLiveContext = createContext(false);
export const useRiderLive = () => useContext(RiderLiveContext);

// One rider session, no sockets and no ten-second order polling. The explicit demo availability choice
// activates simulated foreground reporting; EXPO_PUBLIC_RIDER_LOCATION=gps switches to real foreground GPS.
export default function useRiderRealtime(enabled) {
  const account = useSelector(selectRiderAccount);
  const uid = useSelector(state => state.auth?.user?.id);
  const orders = useOrders(enabled ? 'rider' : null);
  const offers = useRiderOffers(enabled);
  const active = account.activeDelivery;
  const pickup = active?.restaurantLocation;
  const dropoff = active?.destination?.location;
  const deliveryId = active?.id;
  const stage = active?.status;
  useEffect(() => {
    if (!enabled || !uid || !account.online || !account.locationMode) return undefined;
    let tracker;
    let timer;
    let generation = 0;
    const stop = () => { generation++; tracker?.stop(); tracker = null; if (timer) clearInterval(timer); timer = null; };
    const send = position => api.rider.location(position);
    const start = () => {
      stop();
      if (AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      const ticket = generation;
      if (account.locationMode === 'gps') {
        // Foreground GPS only: it stops with the app going to the background and when the rider goes offline.
        tracker = createLocationTracker({ source: createRiderGpsSource(), send });
        tracker.start().catch(() => {});
      } else if (deliveryId && pickup && dropoff && stage === 'to-customer') {
        tracker = createLocationTracker({ source: createSimulationSource({ path: [pickup, dropoff], speedMps: 35 }), send,
          onStatus: status => {
            // Keep a fresh stationary location at the end of the demo route until the rider completes delivery.
            if (status === 'completed' && ticket === generation) timer = setInterval(() => send({ ...dropoff, simulated: true }).catch(() => {}), 60000);
          } });
        tracker.start().catch(() => {});
      } else {
        const position = deliveryId && stage === 'arrived' && dropoff ? dropoff : deliveryId && pickup ? pickup : RIDER_DEMO_LOCATION;
        const ping = () => send({ lat: position.lat, lng: position.lng, simulated: true }).catch(() => {});
        ping(); timer = setInterval(ping, 60000);
      }
    };
    start();
    const subscription = AppState.addEventListener?.('change', state => { if (state === 'active') start(); else stop(); });
    return () => { stop(); subscription?.remove?.(); };
  }, [enabled, uid, account.online, account.locationMode, deliveryId, stage, pickup?.lat, pickup?.lng, dropoff?.lat, dropoff?.lng]);
  return Boolean(enabled && ['ready', 'empty'].includes(orders.kind) && ['ready', 'empty'].includes(offers.kind));
}
