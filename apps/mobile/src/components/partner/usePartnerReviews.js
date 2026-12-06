import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { restaurantReviews } from '../../data/partnerReviews';

export default function usePartnerReviews() {
  const orders = useSelector(state => state.orders.items);
  return useMemo(() => restaurantReviews(orders), [orders]);
}
