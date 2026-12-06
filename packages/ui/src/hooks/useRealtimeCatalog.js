import { useMemo } from 'react';
import { realtimeQueries } from '@foodmind/core/src/services/realtime/queries';
import { useRealtimeQuery } from '@foodmind/ui/src/hooks/useRealtime';

const NONE = Object.freeze([]);

// Public, active restaurants (works signed out), best rated first. Availability changes arrive live.
export function useActiveRestaurants() {
  const descriptor = useMemo(() => realtimeQueries.activeRestaurants(), []);
  const result = useRealtimeQuery(descriptor);
  return { ...result, restaurants: result.data || NONE };
}

// Active menu items of one restaurant, in menu order. `isAvailable` tracks sold-out changes live.
export function useRestaurantMenu(restaurantId, { restaurantName = null } = {}) {
  const descriptor = useMemo(
    () => (restaurantId ? realtimeQueries.restaurantMenu(String(restaurantId), { restaurantName }) : null),
    [restaurantId, restaurantName],
  );
  const result = useRealtimeQuery(descriptor);
  return { ...result, items: result.data || NONE };
}
