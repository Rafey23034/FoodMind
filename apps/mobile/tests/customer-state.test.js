import { configureStore } from '@reduxjs/toolkit';
import reducer, { loadCustomerData, setVouchers, selectPoints, selectCustomer, selectRewards, selectMyReviews, setRewards, setFavourites, selectIsFavorite, saveProfile } from '@foodmind/ui/src/redux/customerSlice';
import { resetUserData } from '@foodmind/ui/src/redux/authSlice';
import cartReducer, { addItem, selectBill } from '@foodmind/ui/src/redux/cartSlice';
import ordersReducer, { mergeOrders } from '@foodmind/ui/src/redux/ordersSlice';
import { makeCartItem, dishes, restaurant, pricing } from '@foodmind/ui/src/data/catalog';
import { matchDishes } from '@foodmind/ui/src/data/discovery';
import { orderBill, orderStatusLabel } from '@foodmind/ui/src/data/orderHelpers';

function makeStore() {
  return configureStore({ reducer: { customer: reducer, cart: cartReducer, orders: ordersReducer, auth: (state = { user: { email: 'a@food.com' } }) => state } });
}
const apiOrder = (id, extra = {}) => ({ id, source: 'api', customerEmail: 'a@food.com', restaurant: 'Urban Bites', status: 'Delivered', dbStatus: 'delivered', items: [], createdAt: '2026-10-25T00:00:00.000Z', ...extra });
test('rewards are estimated from the account\'s own orders with the server rule, until the API ledger answers', () => {
  const store = makeStore();
  store.dispatch(mergeOrders([
    apiOrder('o1', { reviewed: true, review: { restaurantRating: 4, comment: 'Good', createdAt: '2026-10-26T00:00:00.000Z' } }),
    apiOrder('o2'),
    apiOrder('o3', { status: 'Preparing', dbStatus: 'preparing' }),
    apiOrder('o4', { customerEmail: 'b@food.com' }),
  ]));
  expect(selectRewards(store.getState())).toMatchObject({ points: 60, estimated: true });
  expect(selectPoints(store.getState())).toBe(60);
  expect(selectMyReviews(store.getState())).toEqual([expect.objectContaining({ orderId: 'o1', rating: 4, comment: 'Good', restaurant: 'Urban Bites' })]);

  store.dispatch(setRewards({ userKey: 'a@food.com', points: 140, history: [{ id: 'delivery_o1', points: 20, label: 'Completed order #o1' }] }));
  expect(selectRewards(store.getState())).toMatchObject({ points: 140, estimated: false });
  expect(selectPoints(store.getState())).toBe(140);
  store.dispatch(saveProfile({ userKey: 'a@food.com', profile: { photo: 'x' } }));
  expect(store.getState().customer.byUser['a@food.com'].rewards.points).toBe(140);
});
test('vouchers are a per-account server cache and the points balance is the server balance', () => {
  const store = makeStore();
  store.dispatch(setRewards({ userKey: 'a@food.com', points: 40, history: [{ id: 'redeem_v1', points: -100, label: 'Redeemed Rs. 100 voucher' }] }));
  store.dispatch(setVouchers({ userKey: 'a@food.com', vouchers: [{ id: 'v1', value: 100, label: 'Rs. 100 voucher' }] }));
  expect(selectPoints(store.getState())).toBe(40);
  expect(selectCustomer(store.getState()).vouchers).toEqual([{ id: 'v1', value: 100, label: 'Rs. 100 voucher' }]);
  store.dispatch(resetUserData());
  expect(selectCustomer(store.getState()).vouchers).toEqual([]);
});
test('favourites are matched per restaurant and cleared when the account changes', () => {
  const store = makeStore();
  store.dispatch(setFavourites({ userKey: 'a@food.com', restaurantIds: ['urban-bites'], dishes: [{ restaurantId: 'urban-bites', menuItemId: 'creamy-pasta' }] }));
  expect(selectIsFavorite(store.getState(), 'creamy-pasta')).toBe(true);
  expect(selectIsFavorite(store.getState(), 'creamy-pasta', 'spice-route')).toBe(false);
  expect(selectIsFavorite(store.getState(), 'zinger-burger')).toBe(false);
  store.dispatch(resetUserData());
  expect(store.getState().customer.byUser).toEqual({});
  expect(selectIsFavorite(store.getState(), 'creamy-pasta')).toBe(false);
});test('accounts saved with old community deliveries load without them', () => {
  const store = makeStore();
  store.dispatch(loadCustomerData({ byUser: { 'a@food.com': { reviews: [], deliveries: [{ id: 'CD1' }] } } }));
  expect(selectCustomer(store.getState())).not.toHaveProperty('deliveries');
});
test('menu matching respects budget, dietary restrictions, ratings, and available delivery time', () => {
  const matches = matchDishes(dishes, 'Creamy chicken pasta under Rs. 1,200');
  expect(matches[0].id).toBe('creamy-pasta');
  expect(matches.every(dish => dish.price <= 1200)).toBe(true);
  expect(matchDishes(dishes, 'Vegan sushi under Rs. 300')).toEqual([]);
  expect(matchDishes(dishes, 'pasta', ['fast'])).toEqual([]);
  expect(matchDishes(dishes, 'pasta', ['budget', 'rating']).every(dish => dish.price <= 1000 && dish.rating >= 4.5)).toBe(true);
  expect(matchDishes(dishes, 'pasta under Rs. 1200', ['budget']).every(dish => dish.price <= 1000)).toBe(true);
});
test('existing cart billing is preserved and order details reconcile to checkout', () => {
  const store = makeStore();
  store.dispatch(addItem(makeCartItem(dishes[0], 2, true)));
  const bill = selectBill(store.getState());
  expect(bill.subtotal).toBe((dishes[0].price + pricing.extraChicken) * 2);
  expect(bill.cartTotal).toBe(bill.subtotal + restaurant.deliveryFee + pricing.platformFee);
  const order = { id: 'FM1', items: store.getState().cart.items, total: bill.cartTotal, deliveryFee: bill.deliveryFee, platformFee: bill.platformFee, status: 'Confirmed' };
  expect(orderBill(order).total).toBe(bill.cartTotal);
  expect(orderStatusLabel({ ...order, status: 'Rejected', cancelledByCustomer: true })).toBe('Cancelled');
});
