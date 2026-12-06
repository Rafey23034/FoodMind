import React from 'react';
import RouteMap from './RouteMap';
import { routeMapPropsFromOrder } from './trackingToRouteMap';
import { useLiveOrderResource } from '../../hooks/useLiveOrderResource';

// Shared native/web map integration. Location changes update only the marker, not the directions request.
export default function LiveOrderMap({ orderId, fallbackOrder }) {
  const resource = useLiveOrderResource(orderId, { tracking: true });
  const order = resource.order || fallbackOrder;
  const props = routeMapPropsFromOrder(order, resource.tracking, resource.location || undefined);
  return <RouteMap {...props} routeUnavailable={resource.error ? { message: resource.error } : props.routeUnavailable} />;
}
