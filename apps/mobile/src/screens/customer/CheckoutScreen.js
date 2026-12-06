import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import ScreenFrame from '@foodmind/ui/src/components/ScreenFrame';
import AppButton from '@foodmind/ui/src/components/AppButton';
import AppText from '@foodmind/ui/src/components/AppText';
import { BillRow, Notice, ui } from '@foodmind/ui/src/components/customer/ui';
import { selectCartKey, selectCartLines, selectCheckoutTotals, selectQuote } from '@foodmind/ui/src/redux/cartSlice';
import { refreshQuote, syncVouchers } from '@foodmind/ui/src/redux/apiThunks';
import { setVoucher, selectVoucherId } from '@foodmind/ui/src/redux/cartSlice';
import { selectVouchers } from '@foodmind/ui/src/redux/customerSlice';
import { selectCatalogRestaurant } from '@foodmind/ui/src/redux/menuSlice';
import { selectDeliveryAddress } from '@foodmind/ui/src/redux/addressesSlice';
import { selectRestaurantOnline } from '@foodmind/ui/src/redux/partnerSlice';
import { checkout } from '@foodmind/ui/src/redux/orderThunks';
import { formatPrice } from '@foodmind/ui/src/data/catalog';
import { routes } from '@foodmind/ui/src/navigation/routes';
import { plural } from '@foodmind/ui/src/utils/format';
import { COLORS } from '@foodmind/ui/src/theme/colors';

// Checkout has one delivery fee, one payment method, and no optional charges.
// Validation (address, availability, current prices, restaurant open) lives in the checkout thunk.
export default function CheckoutScreen({ navigation }) {
  const dispatch = useDispatch();
  const lines = useSelector(selectCartLines);
  const address = useSelector(selectDeliveryAddress);
  const online = useSelector(selectRestaurantOnline);
  const venue = useSelector(selectCatalogRestaurant);
  // The server prices the order: until its quote arrives these are an estimate from the menu on this device.
  const { subtotal, deliveryFee, platformFee, discount, cartTotal, estimated } = useSelector(selectCheckoutTotals);
  const vouchers = useSelector(selectVouchers);
  const voucherId = useSelector(selectVoucherId);
  const quote = useSelector(selectQuote);
  const cartKey = useSelector(selectCartKey);
  const [error, setError] = useState('');
  const [placing, setPlacing] = useState(false);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);

  useEffect(() => { dispatch(refreshQuote()); }, [dispatch, cartKey]);
  useEffect(() => { dispatch(syncVouchers()); }, [dispatch]);

  async function handlePlaceOrder() {
    if (placing) return;
    setPlacing(true);
    try {
      const result = await dispatch(checkout());
      if (!result.ok) { setError(result.error); return; }
      setError('');
      navigation.reset({ index: 1, routes: [{ name: routes.CART_ROOT }, { name: routes.ORDER_PLACED, params: { orderId: result.orderId } }] });
    } finally {
      setPlacing(false);
    }
  }

  return (
    <ScreenFrame navigation={navigation} title="Checkout" error={error}
      footer={<AppButton title={placing ? 'Placing order…' : `Place Order  |  ${estimated ? '~' : ''}${formatPrice(cartTotal)}`} onPress={handlePlaceOrder} disabled={placing || lines.length === 0 || !online} />}>
      {!online ? <Notice warning icon="clock" title={`${venue?.name} is not accepting orders right now`}>Please try again when the restaurant is back online.</Notice> : null}
      {quote?.status === 'error' ? <Notice warning icon="warning" title="We could not confirm your total">{quote.error}</Notice> : null}
      <View style={ui.card}>
        <View style={ui.between}>
          <View style={ui.flex}>
            <AppText variant="caption" color={COLORS.textSecondary}>DELIVERING TO</AppText>
            <AppText style={ui.bold}>{address?.label || 'No address selected'}</AppText>
          </View>
          <Pressable onPress={() => { setError(''); navigation.navigate(routes.ADDRESSES); }} accessibilityRole="button" hitSlop={10}>
            <AppText color={COLORS.primary} style={ui.bold}>{address ? 'Change' : 'Add'}</AppText>
          </Pressable>
        </View>
        <View style={ui.line} />
        <AppText variant="small" color={address ? COLORS.text : COLORS.danger}>{address ? `${address.street}, ${address.city}` : 'Choose an address before ordering.'}</AppText>
      </View>
      <View style={ui.card}>
        <AppText variant="subheading">Delivery</AppText>
        <AppText>{venue?.time} typical preparation time</AppText>
        <AppText variant="small" color={COLORS.textSecondary}>Standard delivery from {venue?.name}</AppText>
      </View>
      {vouchers.length ? <View style={ui.card}>
        <AppText variant="subheading">Voucher</AppText>
        {vouchers.map(voucher => {
          const applied = voucher.id === voucherId;
          return <Pressable key={voucher.id} onPress={() => dispatch(setVoucher(applied ? null : voucher.id))} accessibilityRole="button" accessibilityState={{ selected: applied }}
            accessibilityLabel={`${applied ? 'Remove' : 'Apply'} ${voucher.label}`} style={ui.between}>
            <AppText>{voucher.label}</AppText>
            <AppText color={COLORS.primary} style={ui.bold}>{applied ? 'Remove' : 'Apply'}</AppText>
          </Pressable>;
        })}
      </View> : null}
      <View style={ui.card}>
        <AppText variant="subheading">Payment</AppText>
        <AppText>Cash on Delivery</AppText>
        <AppText variant="small" color={COLORS.textSecondary}>Pay when your food arrives.</AppText>
      </View>
      <View style={ui.card}>
        <AppText variant="subheading">Order summary · {plural(count, 'item')}</AppText>
        {lines.map(line => <BillRow key={line.id} label={`${line.quantity} × ${line.name}`} value={formatPrice(line.price * line.quantity)} />)}
        <View style={ui.line} />
        <BillRow label="Subtotal" value={formatPrice(subtotal)} />
        <BillRow label="Delivery fee" value={formatPrice(deliveryFee)} />
        <BillRow label="Platform fee" value={formatPrice(platformFee)} />
        {discount > 0 ? <BillRow label="Voucher" value={`- ${formatPrice(discount)}`} /> : null}
        <View style={ui.line} />
        <BillRow label={estimated ? 'Estimated total' : 'Total'} value={formatPrice(cartTotal)} bold />
        {estimated ? <AppText variant="caption" color={COLORS.textSecondary}>{quote?.status === 'loading' ? 'Confirming the total with the restaurant…' : 'Estimate only. The confirmed total comes from the server when you place the order.'}</AppText> : null}
      </View>
    </ScreenFrame>
  );
}
