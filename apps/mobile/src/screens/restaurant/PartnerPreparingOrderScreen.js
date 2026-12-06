import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDispatch } from 'react-redux';
import PartnerLayout from '@foodmind/ui/src/components/partner/PartnerLayout';
import { usePartnerOrder, PartnerOrderSummary, OrderStageBadge } from '../../components/partner/PartnerOrder';
import AppText from '@foodmind/ui/src/components/AppText';
import AppButton from '@foodmind/ui/src/components/AppButton';
import { EmptyState, ui } from '@foodmind/ui/src/components/customer/ui';
import { transitionPartnerOrder } from '@foodmind/ui/src/redux/apiThunks';
import { orderNumber, partnerStage } from '@foodmind/ui/src/data/partnerOrders';
import { routes } from '@foodmind/ui/src/navigation/routes';
import Icon from '@foodmind/ui/src/components/Icon';
import { COLORS } from '@foodmind/ui/src/theme/colors';

export default function PartnerPreparingOrderScreen({ navigation, route, hasPartnerTabs }) {
  const dispatch = useDispatch();
  const order = usePartnerOrder(route.params?.orderId);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const stage = partnerStage(order);
  const remaining = order?.readyAt ? Math.max(0, Math.ceil((new Date(order.readyAt).getTime() - now) / 60000)) : order?.prepMinutes || 20;
  const total = (order?.prepMinutes || 20) + (order?.delayMinutes || 0);
  const progress = Math.max(0, Math.min(1, 1 - remaining / total));
  async function ready() {
    setError('');
    const result = await dispatch(transitionPartnerOrder({ id: order.id, stage: 'ready' }));
    if (result.ok) navigation.navigate(routes.PARTNER_ORDER_STATUS, { orderId: order.id }); else setError(result.error);
  }
  return <PartnerLayout navigation={navigation} title={order ? `Order #${orderNumber(order)}` : 'Preparing Order'} hasTabs={hasPartnerTabs} error={error}
    footer={order ? <AppButton title={stage === 'preparing' ? 'Mark Ready for Pickup' : 'View Current Status'} icon={stage === 'preparing' ? 'clock' : undefined} variant={stage === 'preparing' ? 'secondary' : 'outline'}
      onPress={stage === 'preparing' ? ready : () => navigation.navigate(routes.PARTNER_ORDER_STATUS, { orderId: order.id })} /> : null}>
    {!order ? <EmptyState title="Order not found">Choose an active order from the Orders tab.</EmptyState> : <>
      <OrderStageBadge order={order} /><PartnerOrderSummary order={order} />
      <View style={ui.card}><View style={ui.row}><Icon name="clock" size={15} /><AppText style={ui.bold}>{stage === 'preparing' ? `Preparing · ${remaining > 0 ? `${remaining} min left` : 'Prep estimate reached'}` : 'Order has moved to its next stage'}</AppText></View>
        <View style={styles.track}><View style={[styles.fill, { width: `${progress * 100}%` }]} /></View>
        {order.delayMinutes ? <AppText variant="caption" color={COLORS.warning}>Pickup estimate extended by {order.delayMinutes} minutes.</AppText> : null}
      </View>
      <View style={[ui.card, ui.row]}><View style={styles.avatar}><Icon name="rider" size={15} /></View><View style={ui.flex}>
        <AppText style={ui.bold}>{order.rider?.name || 'Rider assignment pending'}</AppText>
        <AppText variant="caption" color={COLORS.textSecondary}>{order.rider ? [order.rider.vehicle || 'Delivery rider', order.rider.isDemo ? 'Sample rider' : null].filter(Boolean).join(' · ') : 'A rider is assigned when the food is ready.'}</AppText>
      </View></View>
    </>}
  </PartnerLayout>;
}
const styles = StyleSheet.create({ track: { height: 5, backgroundColor: COLORS.border, borderRadius: 3, overflow: 'hidden' }, fill: { height: 5, backgroundColor: COLORS.warning }, avatar: { width: 35, height: 35, borderRadius: 18, backgroundColor: COLORS.primaryLight, justifyContent: 'center', alignItems: 'center' } });
