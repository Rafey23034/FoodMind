import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import ScreenLayout from '../../components/customer/ScreenLayout';
import AppText from '../../components/AppText';
import AppButton from '../../components/AppButton';
import AppInput from '../../components/AppInput';
import FoodThumbnail from '../../components/FoodThumbnail';
import { EmptyState, Notice, Stars, ui } from '../../components/customer/ui';
import { COLORS } from '../../theme/colors';
import { routes } from '../../navigation/routes';
import { selectMyOrder } from '../../redux/ordersSlice';
import { saveApiReview } from '../../redux/apiThunks';

// The review belongs to the order and lives on the server: it is created once and can be edited afterwards (PUT).
export default function RateOrderScreen({ navigation, route }) {
  const dispatch = useDispatch();
  const order = useSelector(state => selectMyOrder(state, route.params?.orderId));
  const existing = order?.review || null;
  const [restaurantRating, setRestaurantRating] = useState(existing?.restaurantRating || 0);
  const [riderRating, setRiderRating] = useState(existing?.riderRating || 0);
  const [text, setText] = useState(existing?.comment || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const eligible = order?.status === 'Delivered';
  const item = order?.items?.[0];
  async function submit() {
    if (!eligible || saving) return;
    if (!restaurantRating) { setError('Choose a rating before submitting.'); return; }
    setSaving(true);
    setError('');
    try {
      const result = await dispatch(saveApiReview(order.id, { restaurantRating, riderRating, comment: text.trim() }, { edit: Boolean(existing) }));
      if (!result.ok) { setError(result.error); return; }
      navigation.replace(routes.MY_REVIEWS);
    } finally {
      setSaving(false);
    }
  }
  return <ScreenLayout navigation={navigation} title="Rate Your Order" subtitle={order ? `${order.restaurant} · Order #${order.id.slice(-6)}` : ''}
    error={error} footer={<AppButton disabled={!eligible || saving} title={saving ? 'Saving…' : existing ? 'Save Review Changes' : 'Submit Review · +20 Points'} onPress={submit} />}>
    {!eligible ? <EmptyState title="Rate a delivered order">Reviews become available once your delivery is complete.</EmptyState> : <>
      <Notice title={existing ? 'Update your review' : 'Enjoyed your meal? Share your experience'}>
        {existing ? 'Your original reward stays the same when you edit.' : 'Earn +20 reward points for your first review of this order. Points are added by the server.'}
      </Notice>
      <View style={ui.card}>
        <View style={ui.row}><FoodThumbnail dishId={item?.dishId || item?.id} symbol={item?.symbol} size={70} />
          <View style={ui.flex}><AppText style={ui.bold}>{order.restaurant}</AppText><AppText variant="small" color={COLORS.textSecondary}>{order.items.map(value => value.name).join(', ')}</AppText></View>
        </View>
        <AppText style={[ui.bold, ui.center]}>How was your order?</AppText>
        <View style={styles.center}><Stars value={restaurantRating} onChange={setRestaurantRating} label="Restaurant rating" /></View>
        <AppText variant="small" color={COLORS.primary} style={ui.center}>{['Tap a star to rate', 'Could be better', 'It was okay', 'Good meal', 'Really enjoyed it', 'Excellent! Loved it'][restaurantRating]}</AppText>
      </View>
      <AppInput label="WRITE YOUR REVIEW" value={text} onValueChange={setText} placeholder="Tell others about your meal..." multiline maxLength={1000} />
      {order.rider ? <View style={ui.between}><AppText variant="small">Rider</AppText><Stars small value={riderRating} onChange={setRiderRating} label="Rider rating" /></View> : null}
    </>}
  </ScreenLayout>;
}
const styles = StyleSheet.create({ center: { alignItems: 'center' } });
