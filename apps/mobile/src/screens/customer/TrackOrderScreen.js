import React, { useState } from 'react';
import { View } from 'react-native';
import ScreenLayout from '@foodmind/ui/src/components/customer/ScreenLayout';
import AppText from '@foodmind/ui/src/components/AppText';
import AppButton from '@foodmind/ui/src/components/AppButton';
import RouteMap from '@foodmind/ui/src/components/map/RouteMap';
import { routeMapPropsFromOrder } from '@foodmind/ui/src/components/map/trackingToRouteMap';
import { useLiveOrderResource } from '@foodmind/ui/src/hooks/useLiveOrderResource';
import OrderProgress from '../../components/customer/OrderProgress';
import { EmptyState, Notice, ui } from '@foodmind/ui/src/components/customer/ui';
import { isClosedOrder, orderStatusLabel, orderEtaText, riderLine } from '@foodmind/ui/src/data/orderHelpers';
import { partnerStage } from '@foodmind/ui/src/data/partnerOrders';
import { routes } from '@foodmind/ui/src/navigation/routes';
import { COLORS } from '@foodmind/ui/src/theme/colors';

const HEADLINE = { new: 'Your order is confirmed', preparing: 'Your order is being prepared', ready: 'Your food is ready for pickup', 'picked-up': 'Your rider is on the way' };

export default function TrackOrderScreen({ navigation, route }) {
  const resource = useLiveOrderResource(route.params?.orderId, { tracking: true });
  const order = resource.order;
  const map = routeMapPropsFromOrder(order, resource.tracking, resource.location || undefined);
  const [contact, setContact] = useState(false);
  const stage = partnerStage(order);
  const closed = isClosedOrder(order);


  return <ScreenLayout navigation={navigation} title="Track Order" subtitle={order ? `Order #${order.id.slice(-6)}` : ''} error={resource.error}>
    {!order ? <EmptyState title={resource.loading ? "Loading order…" : "Order not found"}>Choose an order from My Orders to track it.</EmptyState> : <>
      <RouteMap {...map} />
      
      <View style={ui.card}>
        <AppText variant="subheading">{HEADLINE[stage] || orderStatusLabel(order)}</AppText>
        {!closed ? <AppText variant="small" color={COLORS.textSecondary}>{orderEtaText({ ...order, estimatedDeliveryAt: resource.tracking?.estimatedDeliveryAt })}</AppText> : null}
        <OrderProgress status={order.status} />
        <View style={ui.line} />
        <View style={ui.row}><View style={ui.flex}>
          <AppText style={ui.bold}>{order.rider ? order.rider.name : 'Rider assignment pending'}</AppText>
          <AppText variant="small" color={COLORS.textSecondary}>{riderLine(order)}</AppText>
        </View></View>
        <AppButton title="Contact Rider" variant="outline" icon="phone" disabled={!order.rider || closed} onPress={() => setContact(!contact)} />
        {contact ? <Notice title="Rider contact">Calls and messages will be available when the delivery service is connected.</Notice> : null}
        <AppButton title="View Order Details" variant="outline" onPress={() => navigation.navigate(routes.ORDER_DETAILS, { orderId: order.id })} />
      </View>
      {order.status === 'Delivered' ? <AppButton title="Rate Your Order" onPress={() => navigation.navigate(routes.RATE_ORDER, { orderId: order.id })} /> : null}
      <AppButton title="Open Support" variant="text" onPress={() => navigation.navigate(routes.HELP_SUPPORT, { orderId: order.id })} />
    </>}
  </ScreenLayout>;
}
