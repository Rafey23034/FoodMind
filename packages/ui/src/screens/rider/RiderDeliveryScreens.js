import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDispatch } from 'react-redux';
import { FontAwesomeIcon } from '@fortawesome/react-native-fontawesome';
import { faLocationDot, faCheck, faBox, faMotorcycle } from '@fortawesome/free-solid-svg-icons';
import RiderLayout from '../../components/rider/RiderLayout';
import useRider from '../../components/rider/useRider';
import LiveOrderMap from '../../components/map/LiveOrderMap';
import AppText from '../../components/AppText';
import AppButton from '../../components/AppButton';
import AppInput from '../../components/AppInput';
import { EmptyState, Notice, ui } from '../../components/customer/ui';
import { advanceRiderDelivery, saveRiderProof } from '../../redux/riderSlice';
import { completeApiOrder, pickupApiOrder, uploadImage } from '../../redux/apiThunks';
import ProofImage from '../../components/rider/ProofImage';
import { chooseRiderProof } from '../../utils/riderMedia';
import { riderRequestById } from '../../data/riderRequests';
import { formatPrice } from '../../data/catalog';
import { routes } from '../../navigation/routes';
import Icon from '../../components/Icon';
import { COLORS } from '../../theme/colors';
import { openRiderTab } from '../../navigation/riderNavigation';
import useSupportTickets from '../../hooks/useSupportTickets';

// Where each delivery status continues, so resuming always opens the right step.
const STEP = { 'to-pickup': { number: 1, route: routes.RIDER_TO_PICKUP, action: 'Navigate to Restaurant' },
  'to-customer': { number: 2, route: routes.RIDER_TO_CUSTOMER, action: 'Continue to Customer' },
  arrived: { number: 3, route: routes.RIDER_PROOF, action: 'Complete Delivery' } };
function activeFor(rider, route) {
  if (route?.params?.deliveryId && rider.activeDelivery?.id !== route.params.deliveryId) return null;
  return rider.activeDelivery || null;
}

export function RiderActiveDeliveryScreen({ navigation, route }) {
  const rider = useRider();
  const active = activeFor(rider, route);
  const step = STEP[active?.status] || STEP['to-pickup'];
  return <RiderLayout navigation={navigation} title="Active Delivery" subtitle={active ? `Order #${active.orderId}` : 'Delivery details'} hasTabs>
    {!active ? <EmptyState title="No active delivery">Accept a delivery offer from Jobs to start a route.</EmptyState> : <>
      <View style={ui.between}><AppText variant="caption" color={COLORS.primary}>●  IN PROGRESS</AppText><AppText variant="caption" color={COLORS.textSecondary}>Stage {step.number} of 3</AppText></View>
      <View style={ui.card}><AppText variant="caption" color={COLORS.textSecondary}>YOUR NEXT STOP</AppText><AppText variant="subheading">{step.number === 1 ? active.restaurant : active.customer}</AppText><AppText variant="small" color={COLORS.textSecondary}>{step.number === 1 ? active.pickupAddress : active.customerAddress}</AppText><View style={ui.row}><FontAwesomeIcon icon={faLocationDot} color={COLORS.primary} size={15} /><AppText variant="small">{active.distanceKm != null ? `${active.distanceKm} km away` : 'Distance unavailable'}</AppText></View></View>
      <View style={ui.card}><AppText style={ui.bold}>{active.customer} · {active.customerAddress}</AppText><AppText variant="caption" color={COLORS.textSecondary}>{active.items.map(item => `${item.quantity} × ${item.name}`).join(', ')}</AppText><AppText variant="caption" color={COLORS.success}>Delivery fee · {formatPrice(active.earnings)}</AppText></View>
      <View style={ui.between}><AppButton title={step.action} style={ui.flex} onPress={() => navigation.navigate(step.route, { deliveryId: active.id })} /><AppButton title="Contact" variant="outline" style={ui.flex} onPress={() => navigation.navigate(routes.RIDER_SUPPORT)} /></View>
      <Notice title="Live delivery">Customer tracking updates as you complete pickup and delivery.</Notice>
    </>}
  </RiderLayout>;
}

export function RiderToPickupScreen({ navigation, route }) {
  const rider = useRider();
  const active = activeFor(rider, route);
  return <RiderLayout navigation={navigation} title="Navigate to Pickup" subtitle={active ? `${active.restaurant} · ${active.pickupAddress}` : ''} hasTabs
    footer={active ? <><AppButton title="I'm Arrived at Restaurant" onPress={() => navigation.navigate(routes.RIDER_CONFIRM_PICKUP, { deliveryId: active.id })} /><AppButton title="Contact Restaurant" variant="outline" onPress={() => navigation.navigate(routes.RIDER_SUPPORT)} /></> : null}>
    {!active ? <EmptyState title="Delivery not found">Return to Jobs to resume your current delivery.</EmptyState> : <>
      <LiveOrderMap orderId={active.orderId} />
      <View style={ui.card}><AppText variant="caption" color={COLORS.textSecondary}>PICKUP LOCATION</AppText><AppText variant="subheading">{active.restaurant}</AppText><AppText variant="small" color={COLORS.textSecondary}>{active.pickupAddress}</AppText><View style={ui.row}><FontAwesomeIcon icon={faLocationDot} size={15} color={COLORS.primary} /><AppText variant="small">{active.distanceKm != null ? `${active.distanceKm} km away` : 'Distance unavailable'}</AppText></View></View>
    </>}
  </RiderLayout>;
}

export function RiderConfirmPickupScreen({ navigation, route }) {
  const dispatch = useDispatch();
  const rider = useRider();
  const active = activeFor(rider, route);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function confirm() {
    if (!active || busy) return;
    if (active.status !== 'to-pickup') { navigation.navigate(STEP[active.status]?.route || routes.RIDER_ACTIVE_DELIVERY, { deliveryId: active.id }); return; }
    setBusy(true);
    const result = await dispatch(pickupApiOrder(active.id, code.trim()));
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    navigation.navigate(routes.RIDER_TO_CUSTOMER, { deliveryId: active.id });
  }
  return <RiderLayout navigation={navigation} title="Confirm Food Pickup" subtitle={active ? `Order #${active.orderId}` : ''} hasTabs error={error} footer={active ? <AppButton title={busy ? 'Confirming…' : '✓ Food Picked Up'} onPress={confirm} disabled={busy} /> : null}>
    {!active ? <EmptyState title="Delivery not found">Return to your active delivery.</EmptyState> : <>
      <View style={ui.card}><RequestRestaurant request={riderRequestById(active.requestId)} active={active} /><AppText variant="subheading">Check items before pickup</AppText>{active.items.map(item => <View key={item.name} style={ui.row}><FontAwesomeIcon icon={faCheck} color={COLORS.success} size={15} /><AppText variant="small">{item.quantity} × {item.name}</AppText></View>)}<Notice success title="Sealed food bag">Ask the restaurant to confirm the order is ready.</Notice></View>
      <View style={styles.pinCard}><AppText variant="caption" color={COLORS.textSecondary}>RESTAURANT PICKUP CODE</AppText><AppText variant="small" color={COLORS.textSecondary}>Ask the restaurant for the 4-digit code on the order.</AppText><AppInput label="ENTER PICKUP CODE" placeholder="4 digit code" value={code} onValueChange={value => { setCode(value.replace(/\D/g, '')); setError(''); }} keyboardType="number-pad" maxLength={4} /></View>
    </>}
  </RiderLayout>;
}

export function RiderToCustomerScreen({ navigation, route }) {
  const rider = useRider();
  const active = activeFor(rider, route);
  return <RiderLayout navigation={navigation} title="Navigate to Customer" subtitle={active ? `${active.customer} · ${active.customerAddress}` : ''} hasTabs footer={active ? <><AppButton title="Update Delivery Progress" onPress={() => navigation.navigate(routes.RIDER_UPDATE_STATUS, { deliveryId: active.id })} /><AppButton title="Contact Customer" variant="outline" onPress={() => navigation.navigate(routes.RIDER_SUPPORT)} /></> : null}>
    {!active ? <EmptyState title="Delivery not found">Return to Jobs to resume your delivery.</EmptyState> : <><LiveOrderMap orderId={active.orderId} />
      <View style={ui.card}><AppText variant="caption" color={COLORS.primary}>DROP-OFF LOCATION</AppText><AppText variant="subheading">{active.customer}</AppText><AppText variant="small" color={COLORS.textSecondary}>{active.customerAddress}</AppText><AppText variant="caption" color={COLORS.textSecondary}>Leave the order at the door if the customer asked for it.</AppText></View>
    </>}
  </RiderLayout>;
}

export function RiderUpdateStatusScreen({ navigation, route }) {
  const dispatch = useDispatch();
  const rider = useRider();
  const active = activeFor(rider, route);
  function markArrived() {
    if (active.status === 'to-customer') dispatch(advanceRiderDelivery({ userKey: rider.userKey, to: 'arrived' }));
    navigation.navigate(routes.RIDER_PROOF, { deliveryId: active.id });
  }
  return <RiderLayout navigation={navigation} title="Delivery in Progress" subtitle={active ? `Order #${active.orderId}` : ''} hasTabs>
    {!active ? <EmptyState title="Delivery not found">Return to your active delivery.</EmptyState> : <>
      <View style={[ui.card, ui.between]}><View style={ui.flex}><AppText style={ui.bold}>{active.customer}</AppText><AppText variant="caption" color={COLORS.textSecondary}>{active.customerAddress}</AppText></View><View style={styles.statusChip}><AppText variant="caption" color={COLORS.success}>On the way</AppText></View></View>
      <View style={ui.card}><AppText variant="subheading">Delivery progress</AppText><TimelineStep title="Picked up from restaurant" time="Confirmed · Food bag collected" done /><TimelineStep title="On the way to customer" time="Customer tracking is updated by the server" done /><TimelineStep title="Delivered to customer" time="Waiting for arrival" /></View>
      <View style={ui.card}><AppText style={ui.bold}>Delivery instructions</AppText><AppText variant="small" color={COLORS.textSecondary}>{active.customerNote || "No special delivery instructions."}</AppText></View>
      <Notice title="Customer update preview">Order status and reported location are shared with the customer.</Notice>
      <AppButton title="Call Customer" variant="outline" onPress={() => navigation.navigate(routes.RIDER_SUPPORT)} />
      <AppButton title="Mark Arrived at Customer" onPress={markArrived} />
    </>}
  </RiderLayout>;
}

export function RiderProofScreen({ navigation, route }) {
  const dispatch = useDispatch();
  const rider = useRider();
  const active = activeFor(rider, route);
  const [busy, setBusy] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState('');
  async function chooseProof() {
    if (!active || busy || completing) return;
    setBusy(true); setError('');
    try {
      const photo = await chooseRiderProof();
      if (!photo) return;
      const uploaded = await dispatch(uploadImage('proof', photo));
      if (!uploaded.ok) { setError(uploaded.error); return; }
      dispatch(saveRiderProof({ userKey: rider.userKey, deliveryId: active.id, url: uploaded.image.url }));
    } catch (problem) { setError('Could not upload that photo. Please try again.'); }
    finally { setBusy(false); }
  }
  async function complete() {
    if (!active || busy || completing) return;
    setCompleting(true);
    const result = await dispatch(completeApiOrder(active.id));
    setCompleting(false);
    if (!result.ok) { setError(result.error); return; }
    navigation.replace(routes.RIDER_COMPLETED, { deliveryId: active.id });
  }
  return <RiderLayout navigation={navigation} title="Complete Delivery" subtitle={active ? `Order #${active.orderId}` : ''} hasTabs={false} error={error} footer={active ? <><AppButton title={completing ? 'Completing…' : '✓ Confirm Order Delivered'} onPress={complete} disabled={busy || completing} /><AppText variant="caption" color={COLORS.textSecondary} style={ui.center}>You can deliver without adding a photo.</AppText></> : null}>
    {!active ? <EmptyState title="Delivery not found">Return to your active delivery.</EmptyState> : <>
      <View style={styles.completeIcon}><FontAwesomeIcon icon={faBox} size={28} color={COLORS.primary} /></View><AppText variant="title" style={ui.center}>Almost done!</AppText><AppText variant="small" color={COLORS.textSecondary} style={ui.center}>Confirm that the customer received the order.</AppText>
      <View style={ui.card}><AppText style={ui.bold}>Delivery method</AppText><View style={ui.between}><AppText variant="small">Handed to customer</AppText><Icon name="check" size={16} color={COLORS.success} /></View><AppText style={ui.bold}>Proof of delivery</AppText>
        <ProofImage url={active.proofUrl} style={styles.proofPreview} />
        <AppButton title={busy ? 'Uploading photo…' : 'Add delivery photo (optional)'} variant="outline" onPress={chooseProof} disabled={busy || completing} />
      </View>
      <Notice title="Proof privacy">Your delivery photo is uploaded privately and can only be viewed from your rider account.</Notice>
    </>}
  </RiderLayout>;
}

export function RiderCompletedScreen({ navigation, route }) {
  const rider = useRider();
  const delivery = rider.deliveries.find(item => item.id === route.params?.deliveryId);
  return <RiderLayout navigation={navigation} title="Delivery Completed" subtitle={delivery ? `Order #${delivery.orderId}` : ''} footer={delivery ? <><AppButton title="Find Another Delivery" onPress={() => openRiderTab(navigation, routes.RIDER_JOBS)} /><AppButton title="View Earnings" variant="outline" onPress={() => openRiderTab(navigation, routes.RIDER_EARNINGS)} /></> : null}>
    {!delivery ? <EmptyState title="Delivery not found">Completed deliveries are saved in your history.</EmptyState> : <>
      <View style={styles.completeIcon}><FontAwesomeIcon icon={faCheck} size={28} color={COLORS.success} /></View><AppText variant="title" style={ui.center}>Delivery completed!</AppText><AppText variant="small" style={ui.center} color={COLORS.textSecondary}>Well done — another order delivered.</AppText>
      <View style={ui.card}><AppText variant="caption" color={COLORS.textSecondary}>YOUR EARNINGS</AppText><AppText variant="title" color={COLORS.success}>{formatPrice(delivery.earnings)}</AppText><View style={ui.between}><AppText variant="caption" color={COLORS.textSecondary}>Delivered from</AppText><AppText variant="caption" style={ui.bold}>{delivery.restaurant}</AppText></View></View>
      <View style={[ui.card, ui.between]}><AppText variant="small" style={ui.bold}>Great job, {rider.profile.fullName?.split(' ')[0] || 'Rider'}!</AppText><AppText variant="caption" color={COLORS.textSecondary}>Rate customer</AppText></View>
      <AppButton title="Rate This Delivery" variant="outline" onPress={() => navigation.navigate(routes.RIDER_RATE, { deliveryId: delivery.id })} />
      <ProofImage url={delivery.proofUrl} style={styles.proofPreview} />
    </>}
  </RiderLayout>;
}

export function RiderSupportScreen({ navigation }) {
  const { submit } = useSupportTickets({ load: false });
  const [subject, setSubject] = useState('');
  const [details, setDetails] = useState('');
  const [status, setStatus] = useState(null);
  async function send() {
    if (!subject.trim() || details.trim().length < 10) { setStatus({ error: 'Enter a subject and at least 10 characters describing the problem.' }); return; }
    const result = await submit({ subject: subject.trim(), details: details.trim() });
    if (result.ok) { setStatus({ reference: result.ticket.reference }); setSubject(''); setDetails(''); } else setStatus({ error: result.error });
  }
  return <RiderLayout navigation={navigation} title="Rider Help & Support" footer={<AppButton title="Back to Delivery" onPress={() => navigation.goBack()} />}>
    <View style={ui.card}>
      <AppText variant="subheading">Report a problem</AppText>
      <AppInput label="Subject" value={subject} onValueChange={setSubject} placeholder="What happened?" maxLength={120} />
      <AppInput label="Details" value={details} onValueChange={setDetails} placeholder="Describe the issue..." multiline maxLength={2000} />
      {status?.error ? <Notice warning icon="info" title="Report not sent">{status.error}</Notice> : null}
      {status?.reference ? <Notice success icon="check" title="Report sent">Reference: {status.reference}</Notice> : null}
      <AppButton title="Send Report" onPress={send} />
    </View>
    {['How do I get delivery jobs?', 'What should I do at pickup?', 'How do I confirm delivery?', 'Where are my earnings saved?'].map((question, index) => <View key={question} style={ui.card}>
      <AppText variant="small" style={ui.bold}>{question}</AppText>
      <AppText variant="caption" color={COLORS.textSecondary}>{['Go online. FoodMind offers you nearby orders with a fixed delivery fee, and you accept or decline each one.', 'Check the order and confirm the four-digit pickup code with the restaurant.', 'Mark your arrival and optionally add a local proof photo before completing delivery.', 'Earning entries from completed demo deliveries appear in the Earnings tab.'][index]}</AppText>
    </View>)}
  </RiderLayout>;
}

function RequestRestaurant({ request, active }) {
  const venue = request || active;
  return <View style={[ui.between, styles.restaurantRow]}><View style={styles.restaurantIcon}><FontAwesomeIcon icon={faMotorcycle} size={17} color={COLORS.primary} /></View><View style={ui.flex}><AppText style={ui.bold}>{venue?.restaurant || 'Restaurant'}</AppText><AppText variant="caption" color={COLORS.textSecondary}>Order #{venue?.orderId}</AppText></View><AppText variant="caption" color={COLORS.success}>Pickup ready</AppText></View>;
}
function TimelineStep({ title, time, done = false }) {
  return <View style={ui.row}><View style={[styles.stepMark, done && styles.stepDone]}><AppText variant="caption" color={done ? COLORS.white : COLORS.textSecondary}>{done ? '✓' : '○'}</AppText></View><View style={ui.flex}><AppText variant="small" style={done ? ui.bold : undefined}>{title}</AppText><AppText variant="caption" color={COLORS.textSecondary}>{time}</AppText></View></View>;
}
const styles = StyleSheet.create({
  restaurantRow: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 12, gap: 10, marginBottom: 10 }, restaurantIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primaryLight },
  pinCard: { alignItems: 'center', gap: 9, borderRadius: 18, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border, padding: 17 },
  statusChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 15, backgroundColor: COLORS.successLight }, stepMark: { width: 25, height: 25, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' }, stepDone: { backgroundColor: COLORS.success, borderColor: COLORS.success },
  completeIcon: { alignSelf: 'center', width: 70, height: 70, borderRadius: 37, backgroundColor: COLORS.successLight, alignItems: 'center', justifyContent: 'center' }, proofPreview: { width: '100%', height: 160, borderRadius: 14, resizeMode: 'cover' },
});
