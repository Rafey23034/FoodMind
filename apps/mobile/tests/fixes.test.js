const { sharedOrMobile } = require('./sharedModule');
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import auth, { login, logout, updateUser } from '@foodmind/ui/src/redux/authSlice';
import cart, { addItem, selectBill, selectCartLines } from '@foodmind/ui/src/redux/cartSlice';
import orders, { mergeOrders, selectMyOrders } from '@foodmind/ui/src/redux/ordersSlice';
import addresses, { saveAddress } from '@foodmind/ui/src/redux/addressesSlice';
import menu, { selectAvailableItems } from '@foodmind/ui/src/redux/menuSlice';
import customer from '@foodmind/ui/src/redux/customerSlice';
import partner, { loadPartnerExamples } from '@foodmind/ui/src/redux/partnerSlice';
import rider, { saveRiderProfile, saveRiderDocument, riderApplicationProblem, selectRiderAccount, setRiderActiveDelivery, setRiderApiOffer, setRiderDeliveries, setRiderOnline, rateRiderDelivery } from '@foodmind/ui/src/redux/riderSlice';
import { startSession } from '@foodmind/ui/src/redux/session';
import { configureCoreRedux } from '@foodmind/core';
import { hydrateStore, startPersistence } from '@foodmind/ui/src/storage/persistence';
import { dishes, makeCartItem, formatPrice } from '@foodmind/ui/src/data/catalog';
import { searchDishes, matchDishes, restaurantMeetsTime } from '@foodmind/ui/src/data/discovery';
import { plural } from '@foodmind/ui/src/utils/format';
import { CHAT_STARTERS, LOCAL_SUGGESTIONS, contextualPrompt, historyForServer, localChatReply } from '@foodmind/ui/src/data/aiChat';

jest.mock('@foodmind/ui/src/utils/partnerMedia', () => ({ choosePartnerDocument: jest.fn(), choosePartnerPhotos: jest.fn(), fileSize: () => '1 KB' }));
jest.mock('@foodmind/ui/src/utils/riderMedia', () => ({ chooseRiderDocument: jest.fn(), chooseRiderProof: jest.fn() }));

const reducer = { auth, cart, orders, addresses, menu, customer, partner, rider };
const makeStore = () => configureStore({ reducer });
const A = { name: 'Customer A', email: 'a@food.com', role: 'customer' };
const B = { name: 'Customer B', email: 'b@food.com', role: 'customer' };
const home = { id: 'home', apiId: 'home', label: 'Home', street: 'Demo Street', city: 'Lahore' };
const apiOrder = (id, email, extra = {}) => ({ id, source: 'api', customerEmail: email, restaurant: 'Urban Bites', status: 'Confirmed', dbStatus: 'placed', partnerStage: 'new', items: [makeCartItem(dishes[0])], total: 1250, createdAt: '2026-11-01T00:00:00.000Z', ...extra });
function readyToOrder(store, user = A) {
  store.dispatch(login(user));
  store.dispatch(saveAddress({ userKey: user.email, address: home }));
  store.dispatch(addItem(makeCartItem(dishes[0])));
}
beforeEach(() => {
  configureCoreRedux({ authService: { restore: async () => ({ status: 'signed-out' }), onAuthChange: () => () => {} } });
  return AsyncStorage.clear();
});

describe('account isolation', () => {
  test('each account keeps its own cart across sign-out and sign-in', () => {
    const store = makeStore();
    store.dispatch(login(A));
    store.dispatch(addItem(makeCartItem(dishes[0], 2)));
    store.dispatch(logout());
    expect(store.getState().cart.items).toEqual([]);
    store.dispatch(login(B));
    expect(store.getState().cart.items).toEqual([]);
    store.dispatch(addItem(makeCartItem(dishes[1])));
    store.dispatch(logout());
    store.dispatch(login(A));
    expect(store.getState().cart.items).toHaveLength(1);
    expect(store.getState().cart.items[0]).toMatchObject({ dishId: dishes[0].id, quantity: 2 });
  });

  test('customers only see the orders the API returned for them', () => {
    const store = makeStore();
    store.dispatch(login(A));
    store.dispatch(mergeOrders([apiOrder('o1', 'a@food.com', { customerName: 'Customer A' }), apiOrder('o2', 'b@food.com')]));
    expect(selectMyOrders(store.getState())).toHaveLength(1);
    store.dispatch(logout());
    store.dispatch(login(B));
    expect(selectMyOrders(store.getState()).map(order => order.id)).toEqual(['o2']);
    expect(selectMyOrders(store.getState())[0]).toMatchObject({ customerEmail: 'b@food.com', partnerStage: 'new', source: 'api' });
  });

  test('profile edits update the session without replacing email or role', () => {
    const store = makeStore();
    store.dispatch(login(A));
    store.dispatch(updateUser({ name: 'Renamed', email: 'other@food.com', role: 'partner' }));
    expect(store.getState().auth.user).toEqual({ ...A, name: 'Renamed' });
  });
});

describe('checkout validation', () => {
  test('selectors are memoized so screens do not re-render on unrelated changes', () => {
    const store = makeStore();
    readyToOrder(store);
    const bill = selectBill(store.getState());
    const items = selectAvailableItems(store.getState());
    store.dispatch(saveAddress({ userKey: A.email, address: { ...home, id: 'work', label: 'Work' } }));
    expect(selectBill(store.getState())).toBe(bill);
    expect(selectAvailableItems(store.getState())).toBe(items);
  });

});

describe('saved data', () => {
  test('one unreadable entry is backed up and does not erase the others', async () => {
    await AsyncStorage.setItem('foodmind_addresses_by_user', JSON.stringify({ byUser: { 'a@food.com': [home] }, selectedByUser: { 'a@food.com': 'home' } }));
    await AsyncStorage.setItem('foodmind_partner_menu', '{not json');
    const store = makeStore();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    configureCoreRedux({ authService: { restore: async () => ({ status: 'signed-in', user: { ...A, id: 'uid-a', approvalStatus: 'approved' } }), onAuthChange: () => () => {} } });
    await hydrateStore(store);
    warn.mockRestore();
    expect(store.getState().addresses.byUser['a@food.com']).toEqual([home]);
    const keys = await AsyncStorage.getAllKeys();
    expect(keys.some(key => key.startsWith('foodmind_partner_menu.corrupt-'))).toBe(true);
    const persistence = startPersistence(store, AsyncStorage, 0);
    await persistence.stop();
    expect(JSON.parse(await AsyncStorage.getItem('foodmind_addresses_by_user')).byUser['a@food.com']).toEqual([home]);
  });

  test('saved addresses that the server never confirmed are dropped when they load', async () => {
    await AsyncStorage.setItem('foodmind_addresses_by_user', JSON.stringify({ byUser: { 'a@food.com': [{ id: 'local', label: 'Home', street: 'x', city: 'y' }, home] }, selectedByUser: { 'a@food.com': 'local' } }));
    const store = makeStore();
    configureCoreRedux({ authService: { restore: async () => ({ status: 'signed-in', user: { ...A, id: 'uid-a', approvalStatus: 'approved' } }), onAuthChange: () => () => {} } });
    await hydrateStore(store);
    expect(store.getState().addresses.byUser['a@food.com']).toEqual([home]);
    expect(store.getState().addresses.selectedByUser['a@food.com']).toBe('home');
  });

  test('orders are never restored from storage: they are fetched after sign-in, and the old local copy is deleted', async () => {
    await AsyncStorage.setItem('orders', JSON.stringify([apiOrder('FM-local', 'a@food.com', { source: undefined })]));
    const store = makeStore();
    await hydrateStore(store);
    expect(store.getState().orders.items).toEqual([]);
    expect(await AsyncStorage.getItem('orders')).toBeNull();
  });

  test('each account\'s cart survives a restart, but no session, token or password is stored and nothing is cached for a signed-out device', async () => {
    const first = makeStore();
    const persistence = startPersistence(first, AsyncStorage, 0);
    readyToOrder(first, A);
    await persistence.stop();
    const everything = JSON.stringify(await AsyncStorage.multiGet(await AsyncStorage.getAllKeys()));
    expect(await AsyncStorage.getItem('foodmind_session_v1')).toBeNull();
    expect(everything).not.toMatch(/accessToken|refreshToken|idToken|password/i);
    const second = makeStore();
    await hydrateStore(second);
    // Identity comes back from Firebase Auth + GET /auth/me, never from storage.
    expect(second.getState().auth.user).toBeNull();
    second.dispatch(login(A));
    expect(second.getState().cart.items).toHaveLength(1);
    // Signed out at startup: cached per-user data (addresses, orders...) is cleared, not shown to the next person.
    expect(second.getState().addresses.byUser).toEqual({});
  });

  test('plaintext accounts and the old session copy from earlier versions are deleted on startup', async () => {
    await AsyncStorage.setItem('foodmind_accounts_v1', JSON.stringify([{ email: 'x@food.com', password: 'secret1', role: 'rider' }]));
    await AsyncStorage.setItem('foodmind_session_v1', JSON.stringify({ user: { email: 'x@food.com', role: 'rider', accessToken: 't' } }));
    const store = makeStore();
    await hydrateStore(store);
    expect(await AsyncStorage.getItem('foodmind_accounts_v1')).toBeNull();
    expect(await AsyncStorage.getItem('foodmind_session_v1')).toBeNull();
    expect(store.getState().auth.user).toBeNull();
  });
});

describe('rider fixes', () => {
  const R = { id: 'uid-rider', name: 'New Rider', email: 'newrider@food.com', role: 'rider', approvalStatus: 'pending' };
  test('an application without a vehicle is explained instead of silently ignored', () => {
    const store = makeStore();
    store.dispatch(startSession(R));
    store.dispatch(saveRiderProfile({ userKey: R.email, profile: { fullName: 'New Rider', phone: '03001234567', city: 'Lahore', vehicleRegistration: 'LEB-1', email: R.email } }));
    for (const kind of ['nationalId', 'drivingLicense', 'vehicleRegistration', 'profilePhoto']) store.dispatch(saveRiderDocument({ userKey: R.email, kind, document: { uri: `file://${kind}` } }));
    expect(riderApplicationProblem(selectRiderAccount(store.getState()))).toBe('Choose your delivery vehicle.');
    store.dispatch(saveRiderProfile({ userKey: R.email, profile: { vehicle: 'Motorbike' } }));
    expect(riderApplicationProblem(selectRiderAccount(store.getState()))).toBe('');
  });

  test('no rider data is invented at sign-in, and a completed delivery can be rated while another delivery is active', () => {
    const store = makeStore();
    store.dispatch(startSession(R));
    const key = R.email;
    expect(selectRiderAccount(store.getState())).toMatchObject({ deliveries: [], activeDelivery: null, earnings: null, online: false });
    store.dispatch(setRiderDeliveries({ userKey: key, deliveries: [{ id: 'D1', orderId: 'D1', restaurant: 'Urban Bites', earnings: 150, completedAt: '2026-12-05T10:00:00.000Z', status: 'Delivered', isApi: true }] }));
    store.dispatch(setRiderActiveDelivery({ userKey: key, delivery: { id: 'D2', orderId: 'D2', status: 'to-pickup', isApi: true } }));
    store.dispatch(rateRiderDelivery({ userKey: key, deliveryId: 'D1', rating: 4, comment: 'Smooth pickup' }));
    expect(selectRiderAccount(store.getState()).deliveries[0]).toMatchObject({ id: 'D1', rating: 4 });
    expect(selectRiderAccount(store.getState()).activeDelivery.id).toBe('D2');
    expect(selectRiderAccount(store.getState())).not.toHaveProperty('declinedRequests');
  });
});

test('search, AI suggestions and formatting helpers', () => {
  expect(searchDishes(dishes, 'pasta').every(dish => dish.category === 'Pasta' || dish.tags.includes('pasta'))).toBe(true);
  expect(searchDishes(dishes, 'burger under 800').map(dish => dish.id)).toEqual(['zinger-burger']);
  // Every suggested craving on the AI screen returns at least one dish.
  for (const prompt of ['Creamy chicken pasta under Rs. 1,200', 'Spicy midnight comfort food', 'Spicy chicken under Rs. 900', 'Authentic biryani nearby']) {
    expect(matchDishes(dishes, prompt).length).toBeGreaterThan(0);
  }
  // "under 30 mins" is a time filter, not a Rs. 30 budget.
  expect(matchDishes(dishes, 'pasta under 30 mins')).toEqual([]);
  expect(restaurantMeetsTime('25-35 min', 30)).toBe(false);
  expect(restaurantMeetsTime('15-25 min', 30)).toBe(true);
  expect(formatPrice(1250)).toBe('Rs. 1,250');
  expect(formatPrice(1234567)).toBe('Rs. 1,234,567');
  expect(plural(1, 'item')).toBe('1 item');
  expect(plural(3, 'item')).toBe('3 items');
});

test('offline AI chat: starters and suggestions return dishes, and follow-ups keep context', () => {
  for (const { text } of CHAT_STARTERS) expect(localChatReply(dishes, text).recommendations.length).toBeGreaterThan(0);
  for (const text of LOCAL_SUGGESTIONS.filter(value => value !== 'Cheaper options')) {
    expect(localChatReply(dishes, text).recommendations.length).toBeGreaterThan(0);
  }
  const history = [{ role: 'user', text: 'creamy pasta' }, { role: 'assistant', text: 'Here.', dishIds: ['creamy-pasta', 'chicken-alfredo', 'white-sauce-pasta'] }];
  expect(contextualPrompt('under 1000', history)).toBe('pasta under 1000');
  expect(contextualPrompt('Cheaper options', history, dishes)).toBe('pasta under 1099');
  expect(localChatReply(dishes, 'Cheaper options', history).recommendations.map(item => item.dishId)).toEqual(['creamy-pasta', 'white-sauce-pasta']);
  expect(contextualPrompt('burgers', history)).toBe('burgers');
  expect(localChatReply(dishes, 'hello').recommendations).toEqual([]);
  expect(localChatReply(dishes, 'pasta under 30 mins').reply).toContain('under 30 minutes');
  expect(localChatReply(dishes, 'pasta').suggestions[0]).toBe('Cheaper options');
  expect(historyForServer([
    { role: 'user', text: 'pasta' },
    { role: 'assistant', status: 'done', reply: 'Here.', recommendations: [{ dishId: 'creamy-pasta' }] },
    { role: 'assistant', status: 'loading' },
  ])).toEqual([{ role: 'user', text: 'pasta' }, { role: 'assistant', text: 'Here.', dishIds: ['creamy-pasta'] }]);
});

// ---- Every screen renders without stray "\n" / "/n" text ----

function collectText(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') { out.push(node); return out; }
  if (Array.isArray(node)) { node.forEach(child => collectText(child, out)); return out; }
  if (node.type === 'TextInput') return out; // typed values are not UI copy
  collectText(node.children, out);
  return out;
}
function screenStore(user) {
  const store = makeStore();
  store.dispatch(startSession(user));
  if (user.role === 'customer') {
    store.dispatch(saveAddress({ userKey: user.email, address: home }));
    store.dispatch(addItem(makeCartItem(dishes[0])));
    store.dispatch(mergeOrders([{ id: 'FM123', source: 'api', customerEmail: user.email, restaurant: 'Urban Bites', status: 'Delivered', dbStatus: 'delivered', partnerStage: 'delivered', items: [makeCartItem(dishes[0]), makeCartItem(dishes[1])], total: 2000, payment: 'cash', address: 'Demo Street, Lahore', createdAt: '2026-10-25T00:00:00.000Z' }]));
  }
  if (user.role === 'partner') store.dispatch(loadPartnerExamples({ userKey: user.email, at: '2026-10-25T00:00:00.000Z' }));
  return store;
}
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), reset: jest.fn(), setParams: jest.fn(), canGoBack: () => true });
const CUSTOMER = ['HomeScreen', 'SearchScreen', 'CartScreen', 'CheckoutScreen', 'DishDetailScreen', 'RestaurantScreen', 'MenuScreen', 'OrdersScreen',
  'OrderDetailsScreen', 'TrackOrderScreen', 'OrderPlacedScreen', 'RateOrderScreen', 'AIScreen', 'CompareDishesScreen',
  'NoMatchScreen', 'SettingsScreen', 'EditProfileScreen', 'RewardsScreen',
  'MyReviewsScreen', 'HelpSupportScreen', 'AddressBookScreen'].map(name => ['customer', name, () => require(sharedOrMobile(`screens/customer/${name}`)).default]);
const PARTNER = ['PartnerPortalScreen', 'ManageMenu', 'MenuItemEditorScreen', 'PartnerOrdersScreen', 'PartnerNewOrderScreen', 'PartnerPreparingOrderScreen',
  'PartnerOrderStatusScreen', 'PartnerReviewsScreen', 'PartnerStoreScreen', 'EditRestaurantProfileScreen', 'PartnerRegistrationScreen',
  'PartnerDocumentsScreen', 'PartnerUnderReviewScreen'].map(name => ['partner', name, () => require(sharedOrMobile(`screens/restaurant/${name}`)).default]);
const RIDER = [['RiderWorkScreens', ['RiderJobsScreen', 'RiderRequestDetailsScreen', 'RiderEarningsScreen', 'RiderHistoryScreen', 'RiderRateScreen', 'RiderProfileScreen']],
  ['RiderDeliveryScreens', ['RiderActiveDeliveryScreen', 'RiderToPickupScreen', 'RiderConfirmPickupScreen', 'RiderToCustomerScreen', 'RiderUpdateStatusScreen', 'RiderProofScreen', 'RiderCompletedScreen', 'RiderSupportScreen']],
  ['RiderRegistrationScreens', ['RiderRegistrationScreen', 'RiderDocumentsScreen', 'RiderUnderReviewScreen', 'RiderEditProfileScreen', 'RiderDocumentsVehicleScreen']]]
  .flatMap(([file, names]) => names.map(name => ['rider', name, () => require(sharedOrMobile(`screens/rider/${file}`))[name]]));
const AUTH = [['customer', 'LoginScreen', () => require('@foodmind/ui/src/screens/auth/LoginScreen').default],
  ['customer', 'RegisterScreen', () => require('@foodmind/ui/src/screens/auth/RegisterScreen').default],
  ['customer', 'SplashScreen', () => require('@foodmind/ui/src/screens/auth/SplashScreen').default],
  ['customer', 'RiderWelcomeScreen', () => require('@foodmind/ui/src/screens/rider/RiderWelcomeScreen').default]];
const USERS = { customer: { id: 'uid-c', name: 'Demo Customer', email: 'demo@food.com', role: 'customer', approvalStatus: 'approved' }, partner: { id: 'uid-p', name: 'Demo Owner', email: 'partner@food.com', role: 'partner', approvalStatus: 'approved' }, rider: { id: 'uid-r', name: 'Tariq Mehmood', email: 'rider@food.com', role: 'rider', approvalStatus: 'approved' } };

test.each([...CUSTOMER, ...PARTNER, ...RIDER, ...AUTH])('%s %s shows no stray "\\n" or "/n" text', async (role, name, load) => {
  const Screen = load();
  const store = screenStore(USERS[role]);
  const params = { orderId: role === 'partner' ? 'DEMO-1034' : 'FM123', dishId: dishes[0].id, requestId: 'RDR-1042', deliveryId: 'DEMO-DEL-240', prompt: 'Creamy chicken pasta under Rs. 1,200' };
  let tree;
  await act(async () => { tree = renderer.create(<Provider store={store}><SafeAreaProvider><Screen navigation={nav()} route={{ params }} /></SafeAreaProvider></Provider>); });
  const text = collectText(tree.toJSON()).join(' ');
  expect(text.length).toBeGreaterThan(0);
  expect(text).not.toMatch(/\\n|(^|[^a-z])\/n\b|\n/i);
  await act(async () => tree.unmount());
});

// ---- Rider jobs: fixed-fee offers, no bidding ----

async function renderRider(Screen, user, params = {}) {
  const store = makeStore();
  store.dispatch(startSession(user));
  const navigation = nav();
  let tree;
  await act(async () => { tree = renderer.create(<Provider store={store}><SafeAreaProvider><Screen navigation={navigation} route={{ params }} /></SafeAreaProvider></Provider>); });
  return { tree, store, navigation, text: () => collectText(tree.toJSON()).join(' ') };
}

test('the rider jobs screen has no sample offers: it waits for the offer the server dispatches', async () => {
  const { RiderJobsScreen } = require('@foodmind/ui/src/screens/rider/RiderWorkScreens');
  const jobs = await renderRider(RiderJobsScreen, USERS.rider);
  expect(jobs.text()).toContain('You are offline');
  expect(jobs.text()).not.toContain('Delivery offers near you');
  await act(async () => jobs.tree.unmount());

  const store = makeStore();
  store.dispatch(startSession(USERS.rider));
  store.dispatch(setRiderOnline({ userKey: USERS.rider.email, online: true }));
  let tree;
  const { RiderJobsScreen: Jobs } = require('@foodmind/ui/src/screens/rider/RiderWorkScreens');
  await act(async () => { tree = renderer.create(<Provider store={store}><SafeAreaProvider><Jobs navigation={nav()} route={{ params: {} }} /></SafeAreaProvider></Provider>); });
  expect(collectText(tree.toJSON()).join(' ')).toContain('Waiting for an offer');
  await act(async () => tree.unmount());
});

test('a dispatched offer shows its fixed fee and no bidding, and an expired offer is not shown', async () => {
  const { RiderRequestDetailsScreen } = require('@foodmind/ui/src/screens/rider/RiderWorkScreens');
  const store = makeStore();
  store.dispatch(startSession(USERS.rider));
  store.dispatch(setRiderApiOffer({ userKey: USERS.rider.email, offer: { id: 'offer-1', orderId: 'ord-1234567', restaurantName: 'Urban Bites', restaurantAddress: 'Main Blvd', distanceKm: '1.5', deliveryFee: 330 } }));
  let tree;
  const navigation = nav();
  await act(async () => { tree = renderer.create(<Provider store={store}><SafeAreaProvider><RiderRequestDetailsScreen navigation={navigation} route={{ params: { requestId: 'offer-1' } }} /></SafeAreaProvider></Provider>); });
  const text = collectText(tree.toJSON()).join(' ');
  expect(text).toContain('Accept Delivery');
  expect(text).toContain('Rs. 330');
  expect(text).not.toMatch(/bid/i);
  await act(async () => tree.unmount());

  const missing = await renderRider(RiderRequestDetailsScreen, USERS.rider, { requestId: 'offer-9' });
  expect(missing.text()).toContain('Offer not available');
  await act(async () => missing.tree.unmount());
});
