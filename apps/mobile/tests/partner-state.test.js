import { configureStore } from '@reduxjs/toolkit';
import authReducer, { login, updateUser } from '@foodmind/ui/src/redux/authSlice';
import ordersReducer, { mergeOrders } from '@foodmind/ui/src/redux/ordersSlice';
import partnerReducer, { selectPartnerAccount, selectPartnerApplication, selectPartnerOrders, partnerKey, savePartnerProfile, savePartnerDocument,
  setPartnerApplication, loadPartnerExamples, loadPartnerData, setPartnerOnline } from '@foodmind/ui/src/redux/partnerSlice';
import { transitionPartnerOrder, delayPartnerPickup } from '@foodmind/ui/src/redux/apiThunks';
import menuReducer, { loadMenu, selectMenuItems, selectAvailableItems, setRestaurantMenu } from '@foodmind/ui/src/redux/menuSlice';
import { dishes, makeCartItem, restaurant } from '@foodmind/ui/src/data/catalog';
import { partnerStage, validateRestaurant, orderDestination } from '@foodmind/ui/src/data/partnerOrders';
import { restaurantReviews, ratingSummary, samplePartnerReviews } from '@foodmind/ui/src/data/partnerReviews';
import { routes } from '@foodmind/ui/src/navigation/routes';

const at = '2026-10-25T00:00:00.000Z';
const userKey = 'partner@food.com';
const profile = { name: 'Urban Bites', ownerName: 'Demo Owner', email: userKey, phone: '03001234567', address: 'Johar Town, Lahore', cuisines: ['Burgers'] };
function makeStore() {
  const store = configureStore({ reducer: { auth: authReducer, orders: ordersReducer, partner: partnerReducer, menu: menuReducer } });
  store.dispatch(login({ id: 'uid-p', email: userKey, name: 'Demo Owner', role: 'partner', approvalStatus: 'pending' }));
  return store;
}
function realOrder(extra = {}) { return { id: 'FM123', source: 'api', restaurant: restaurant.name, status: 'Confirmed', items: [makeCartItem(dishes[0])], total: 1250, payment: 'cash', ...extra }; }

test('registration validates the details; approval comes from approvalStatus and the submitted application, not from local state', () => {
  const store = makeStore();
  expect(validateRestaurant({})).toBeTruthy();
  expect(validateRestaurant({ ...profile, phone: '--------' })).toBeTruthy();
  expect(validateRestaurant(profile)).toBe('');
  expect(selectPartnerApplication(store.getState()).status).toBe('Draft');
  store.dispatch(setPartnerApplication({ userKey, application: { status: 'pending', submittedAt: at } }));
  expect(selectPartnerApplication(store.getState())).toMatchObject({ status: 'Pending approval', submittedAt: at });
  store.dispatch(updateUser({ approvalStatus: 'approved' }));
  expect(selectPartnerApplication(store.getState()).status).toBe('Approved');
});
test('partner documents, profiles, and availability stay separated by account', () => {
  const store = makeStore();
  store.dispatch(savePartnerProfile({ userKey, profile }));
  store.dispatch(savePartnerDocument({ userKey, kind: 'license', document: { uri: 'file://one.pdf' } }));
  store.dispatch(savePartnerDocument({ userKey, kind: 'license', document: { uri: 'file://replacement.pdf' } }));
  store.dispatch(setPartnerOnline({ userKey, online: false }));
  store.dispatch(savePartnerProfile({ userKey: 'other@food.com', profile: { name: 'Other Store' } }));
  expect(Object.keys(selectPartnerAccount(store.getState()).documents)).toHaveLength(1);
  expect(selectPartnerAccount(store.getState()).documents.license.uri).toBe('file://replacement.pdf');
  expect(selectPartnerAccount(store.getState()).online).toBe(false);
  expect(store.getState().partner.byUser['other@food.com'].documents).toEqual({});
  expect(restaurant.name).toBe('Urban Bites');
});

test('sample orders can be reset without inserting or altering customer orders', async () => {
  const store = makeStore();
  store.dispatch(mergeOrders([realOrder()]));
  store.dispatch(loadPartnerExamples({ userKey, at }));
  await store.dispatch(transitionPartnerOrder({ id: 'DEMO-1034', stage: 'preparing', prepMinutes: 30 }));
  expect(store.getState().orders.items).toEqual([expect.objectContaining({ id: 'FM123', status: 'Confirmed' })]);
  expect(selectPartnerOrders(store.getState())).toHaveLength(3);
  store.dispatch(loadPartnerExamples({ userKey, at, reset: true }));
  expect(partnerStage(selectPartnerAccount(store.getState()).demoOrders[0])).toBe('new');
  expect(store.getState().orders.items).toHaveLength(1);
});

test('labelled sample orders move through the stages locally and cannot regress', async () => {
  const store = makeStore();
  store.dispatch(loadPartnerExamples({ userKey, at }));
  const demo = () => selectPartnerOrders(store.getState()).find(order => order.id === 'DEMO-1034');
  await expect(store.dispatch(transitionPartnerOrder({ id: 'DEMO-1034', stage: 'preparing', prepMinutes: 30 }))).resolves.toMatchObject({ ok: true });
  expect(demo()).toMatchObject({ status: 'Preparing', prepMinutes: 30 });
  const originalReadyAt = new Date(demo().readyAt).getTime();
  await store.dispatch(delayPartnerPickup('DEMO-1034'));
  expect(new Date(demo().readyAt).getTime()).toBe(originalReadyAt + 300000);
  await store.dispatch(transitionPartnerOrder({ id: 'DEMO-1034', stage: 'ready' }));
  expect(demo()).toMatchObject({ status: 'Preparing', partnerStage: 'ready' });
  await store.dispatch(transitionPartnerOrder({ id: 'DEMO-1034', stage: 'picked-up' }));
  expect(demo().status).toBe('On the way');
  await expect(store.dispatch(transitionPartnerOrder({ id: 'DEMO-1034', stage: 'preparing' }))).resolves.toMatchObject({ ok: false });
  expect(orderDestination({ status: 'Confirmed' })).toBe(routes.PARTNER_NEW_ORDER);
  expect(orderDestination({ status: 'Preparing' })).toBe(routes.PARTNER_PREPARING_ORDER);
});

test('a cancelled customer order cannot be accepted by the partner', async () => {
  const store = makeStore();
  store.dispatch(mergeOrders([realOrder({ status: 'Rejected', cancelledByCustomer: true })]));
  await expect(store.dispatch(transitionPartnerOrder({ id: 'FM123', stage: 'preparing' }))).resolves.toMatchObject({ ok: false });
  expect(store.getState().orders.items[0]).toMatchObject({ status: 'Rejected', cancelledByCustomer: true });
});

test('older menu storage still loads; customers see the starter menu until the API menu arrives, and server availability hides dishes', () => {
  const store = makeStore();
  store.dispatch(login({ id: 'uid-c', email: 'diner@food.com', name: 'Diner', role: 'customer', approvalStatus: 'approved' }));
  store.dispatch(loadMenu({ added: [], edited: {}, unavailable: [dishes[0].id] }));
  expect(selectAvailableItems(store.getState())).toHaveLength(dishes.length);
  store.dispatch(setRestaurantMenu({ restaurantId: restaurant.id, items: [{ ...dishes[0], available: false }, { ...dishes[1], price: dishes[1].price + 50 }] }));
  expect(selectMenuItems(store.getState())).toHaveLength(2);
  expect(selectAvailableItems(store.getState()).map(item => item.id)).toEqual([dishes[1].id]);
  expect(selectAvailableItems(store.getState())[0].price).toBe(dishes[1].price + 50);
});
test('partner state hydration restores selected files and normalizes optional arrays', () => {
  const store = makeStore();
  store.dispatch(loadPartnerData({ byUser: { [userKey]: { profile, documents: { logo: { uri: 'file://logo.png' } }, photos: null } } }));
  const account = selectPartnerAccount(store.getState());
  expect(account.profile.name).toBe('Urban Bites');
  expect(account.documents.logo.uri).toBe('file://logo.png');
  expect(account.photos).toEqual([]);
  expect(account.demoOrders).toEqual([]);
  expect(partnerKey({ email: ' PARTNER@FOOD.COM ' })).toBe(userKey);
});

test('review summaries use the reviews the API attached to orders and do not expose account emails', () => {
  const reviews = restaurantReviews([
    { id: 'FM123', dbStatus: 'delivered', customerEmail: 'private@example.com', items: [{ name: 'Pasta' }], review: { restaurantRating: 5, createdAt: at } },
    { id: 'FM124', dbStatus: 'preparing', items: [{ name: 'Fries' }], review: { restaurantRating: 3, createdAt: at } },
    { id: 'FM125', items: [] },
  ]);
  expect(reviews).toHaveLength(2);
  expect(reviews[0].author).toBe('FoodMind diner');
  expect(JSON.stringify(reviews)).not.toMatch(/private@example\.com/);
  expect(reviews.find(review => review.orderId === 'FM123').verified).toBe(true);
  expect(ratingSummary(reviews)).toMatchObject({ count: 2, average: 4 });
  expect(ratingSummary(samplePartnerReviews).count).toBe(3);
});