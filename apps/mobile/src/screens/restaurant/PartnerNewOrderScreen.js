import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDispatch } from 'react-redux';
import PartnerLayout from '@foodmind/ui/src/components/partner/PartnerLayout';
import { usePartnerOrder, PartnerOrderSummary, OrderStageBadge } from '../../components/partner/PartnerOrder';
import AppText from '@foodmind/ui/src/components/AppText';
import AppButton from '@foodmind/ui/src/components/AppButton';
import { Chip, EmptyState, Notice, ui } from '@foodmind/ui/src/components/customer/ui';
import { transitionPartnerOrder } from '@foodmind/ui/src/redux/apiThunks';
import { orderNumber, partnerStage } from '@foodmind/ui/src/data/partnerOrders';
import { routes } from '@foodmind/ui/src/navigation/routes';
import { openPartnerPreparation } from '@foodmind/ui/src/navigation/partnerNavigation';
import { COLORS } from '@foodmind/ui/src/theme/colors';

export default function PartnerNewOrderScreen({ navigation, route, hasPartnerTabs }) {
  const dispatch = useDispatch();
  const order = usePartnerOrder(route.params?.orderId);
  const [minutes, setMinutes] = useState(20);
  const [rejecting, setRejecting] = useState(Boolean(route.params?.confirmReject));
  const [error, setError] = useState('');
  const canAccept = partnerStage(order) === 'new';
  // The screen moves on only after the server has accepted the change; otherwise the API's message is shown.
  async function move(request, then) {
    setError('');
    const result = await dispatch(request);
    if (result.ok) then(); else setError(result.error);
  }
  const accept = () => move(transitionPartnerOrder({ id: order.id, stage: 'preparing', prepMinutes: minutes }), () => openPartnerPreparation(navigation, order.id));
  return <PartnerLayout navigation={navigation} title={order ? `Order #${orderNumber(order)}` : 'New Order'} hasTabs={hasPartnerTabs} error={error}
    footer={order && canAccept ? <View style={ui.row}><AppButton title="Reject" variant="outline" style={ui.flex} onPress={() => setRejecting(!rejecting)} /><AppButton title="Accept Order" icon="check" style={styles.accept} onPress={accept} /></View> : null}>
    {!order ? <EmptyState title="Order not found">Choose an order from the partner Orders tab.</EmptyState> : <>
      {canAccept && rejecting ? <View style={[ui.card, styles.reject]}><AppText style={ui.bold}>Reject this order?</AppText>
        <AppText variant="small" color={COLORS.textSecondary}>The customer is told it could not be accepted, and it leaves the active queue.</AppText>
        <AppButton title="Confirm rejection" variant="danger" onPress={() => move(transitionPartnerOrder({ id: order.id, stage: 'rejected' }), () => navigation.replace(routes.PARTNER_ORDER_STATUS, { orderId: order.id }))} /><AppButton title="Keep order" variant="text" onPress={() => setRejecting(false)} /></View> : null}
      <OrderStageBadge order={order} /><PartnerOrderSummary order={order} />
      {canAccept ? <>
        <AppText variant="caption" color={COLORS.textSecondary} style={ui.bold}>ESTIMATED PREP TIME</AppText>
        <View style={ui.wrap}>{[15, 20, 30, 45].map(value => <Chip key={value} label={`${value} min`} selected={minutes === value} onPress={() => setMinutes(value)} />)}</View>
      </> : <><Notice title="This order has already been updated">Open its current workflow to continue.</Notice><AppButton title="View Current Status" onPress={() => navigation.replace(routes.PARTNER_ORDER_STATUS, { orderId: order.id })} /></>}
    </>}
  </PartnerLayout>;
}
const styles = StyleSheet.create({ accept: { flex: 2 }, reject: { borderColor: COLORS.danger } });
