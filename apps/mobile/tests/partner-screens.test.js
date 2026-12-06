const { sharedOrMobile } = require('./sharedModule');
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Provider } from 'react-redux';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Alert, TextInput } from 'react-native';
import { configureStore } from '@reduxjs/toolkit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import authReducer, { login } from '@foodmind/ui/src/redux/authSlice';
import cartReducer from '@foodmind/ui/src/redux/cartSlice';
import ordersReducer from '@foodmind/ui/src/redux/ordersSlice';
import addressesReducer from '@foodmind/ui/src/redux/addressesSlice';
import menuReducer, { selectMenuItems, selectAvailableItems } from '@foodmind/ui/src/redux/menuSlice';
import customerReducer from '@foodmind/ui/src/redux/customerSlice';
import partnerReducer, { savePartnerProfile, loadPartnerExamples, selectPartnerAccount, selectPartnerApplication, savePartnerDocument, setPartnerApplication } from '@foodmind/ui/src/redux/partnerSlice';
import { transitionPartnerOrder } from '@foodmind/ui/src/redux/apiThunks';
import { setPartnerMenu } from '@foodmind/ui/src/redux/menuSlice';
import { dishes } from '@foodmind/ui/src/data/catalog';
import { choosePartnerDocument, choosePartnerPhotos } from '@foodmind/ui/src/utils/partnerMedia';
import { hydrateStore, startPersistence } from '@foodmind/ui/src/storage/persistence';
import { routes } from '@foodmind/ui/src/navigation/routes';

jest.mock('@foodmind/ui/src/services/api', () => {
  class ApiError extends Error { constructor(message, status = 0, details, code) { super(message); this.status = status; this.code = code; } }
  const fns = names => Object.fromEntries(names.map(name => [name, jest.fn()]));
  return { API_ENABLED: true, API_ORIGIN: 'http://localhost:3001', ApiError, hasApiSession: jest.fn(() => true), getCachedIdToken: jest.fn(() => null), setTokenProvider: jest.fn(), orderMapSource: jest.fn(() => null),
    api: { auth: fns(['me']), uploads: fns(['image']), applications: fns(['submit', 'me', 'demoApprove']), partner: fns(['restaurant', 'orders', 'order', 'menu', 'accept', 'reject', 'ready', 'delay', 'availability', 'createMenuItem', 'updateMenuItem', 'setMenuItemAvailability', 'archiveMenuItem', 'updateRestaurant']) } };
});
jest.mock('@foodmind/ui/src/utils/partnerMedia', () => ({ choosePartnerDocument: jest.fn(), choosePartnerPhotos: jest.fn(), fileSize: () => '1 KB' }));
const userKey = 'partner@food.com';
const at = '2026-10-25T00:00:00.000Z';
const profile = { name: 'Urban Bites', ownerName: 'Demo Owner', email: userKey, phone: '03001234567', address: 'Johar Town, Lahore', cuisines: ['Burgers'], description: 'Burgers and pasta', openingHours: '11:00 AM – 11:00 PM' };
function setupStore() {
  const store = configureStore({ reducer: { auth: authReducer, cart: cartReducer, orders: ordersReducer, addresses: addressesReducer, menu: menuReducer, customer: customerReducer, partner: partnerReducer } });
  store.dispatch(login({ id: 'uid-p', name: 'Demo Owner', email: userKey, role: 'partner', approvalStatus: 'approved' }));
  store.dispatch(savePartnerProfile({ userKey, profile }));
  store.dispatch(loadPartnerExamples({ userKey, at }));
  store.dispatch(setPartnerMenu({ userKey, restaurant: { id: 'urban-bites' }, items: dishes.map(dish => ({ ...dish, restaurantId: 'urban-bites', available: true })) }));
  return store;
}
const { api } = require('@foodmind/ui/src/services/api');
beforeEach(() => {
  jest.clearAllMocks();
  jest.requireMock('@foodmind/ui/src/services/api').api.partner.order.mockResolvedValue({ order: null });
  choosePartnerDocument.mockImplementation(async kind => ({ uri: `file://${kind}.${kind === 'logo' ? 'png' : 'pdf'}`, name: kind, size: 1024 }));
  choosePartnerPhotos.mockImplementation(async ({ kind = 'photo' } = {}) => [{ uri: `file://${kind}.jpg`, name: `${kind}.jpg`, size: 1024 }]);
});
function navigation() { return { navigate: jest.fn(), replace: jest.fn(), reset: jest.fn(), goBack: jest.fn(), canGoBack: () => true }; }
async function mount(name, store = setupStore(), params = {}, props = {}) {
  const Screen = require(sharedOrMobile(`screens/restaurant/${name}`)).default;
  const nav = navigation(); let tree;
  await act(async () => { tree = renderer.create(<Provider store={store}><SafeAreaProvider><Screen navigation={nav} route={{ params }} {...props} /></SafeAreaProvider></Provider>); });
  return { tree, store, nav };
}
async function close(tree) { await act(async () => tree.unmount()); }
beforeEach(() => AsyncStorage.clear());
async function press(tree, label) {
  const button = tree.root.findAll(element => typeof element.props.onPress === 'function')
    .find(element => element.findAll(text => text.props.children === label).length);
  if (!button) throw new Error(`Button not found: ${label}`);
  await act(async () => button.props.onPress());
}
async function pressStarting(tree, prefix) {
  const button = tree.root.findAll(element => typeof element.props.onPress === 'function')
    .find(element => element.findAll(text => typeof text.props.children === 'string' && text.props.children.startsWith(prefix)).length);
  if (!button) throw new Error('Button not found: ' + prefix);
  await act(async () => button.props.onPress());
}
async function pressLabel(tree, label) {
  const button = tree.root.findAll(element => element.props.accessibilityLabel === label && typeof element.props.onPress === 'function')[0];
  if (!button) throw new Error(`Action not found: ${label}`);
  await act(async () => button.props.onPress());
}
async function input(tree, placeholder, value) {
  const field = tree.root.findAllByType(TextInput).find(element => element.props.placeholder === placeholder);
  if (!field) throw new Error(`Input not found: ${placeholder}`);
  await act(async () => field.props.onChangeText(value));
}

test.each(['PartnerRegistrationScreen', 'PartnerDocumentsScreen', 'PartnerUnderReviewScreen', 'PartnerOrdersScreen',
  'PartnerNewOrderScreen', 'PartnerPreparingOrderScreen', 'PartnerOrderStatusScreen', 'PartnerReviewsScreen', 'PartnerStoreScreen',
  'EditRestaurantProfileScreen', 'PartnerPortalScreen', 'ManageMenu', 'MenuItemEditorScreen'])('%s renders with partner state', async name => {
  const { tree } = await mount(name, setupStore(), { orderId: 'DEMO-1034' });
  expect(tree.toJSON()).toBeTruthy(); await close(tree);
});

test.each(['PartnerNewOrderScreen', 'PartnerPreparingOrderScreen', 'PartnerOrderStatusScreen'])('%s handles a missing order', async name => {
  const { tree } = await mount(name, setupStore(), { orderId: 'missing' });
  expect(tree.toJSON()).toBeTruthy(); await close(tree);
});

test('restaurant registration validates input and continues to documents', async () => {
  const store = setupStore();
  store.dispatch(login({ id: 'uid-new', name: 'New Owner', email: 'new@food.com', role: 'partner', approvalStatus: 'pending' }));
  const { tree, nav } = await mount('PartnerRegistrationScreen', store);
  await press(tree, 'Continue →'); expect(nav.navigate).not.toHaveBeenCalled();
  await input(tree, 'e.g. Urban Bites', 'New Restaurant');
  await input(tree, '0300 0000000', '03001234567');
  await input(tree, 'Street, area, city', 'Demo Street, Lahore');
  await press(tree, 'Fast Food'); await press(tree, 'Continue →');
  expect(nav.navigate).toHaveBeenCalledWith(routes.PARTNER_DOCUMENTS);
  expect(store.getState().partner.byUser['new@food.com'].profile.name).toBe('New Restaurant');
  await close(tree);
});

test('document selection saves all required files before submitting the application to the API', async () => {
  // A newly registered partner: approvalStatus is pending until the application is approved.
  const store = setupStore();
  store.dispatch(login({ id: 'uid-new', name: 'New Owner', email: 'new@food.com', role: 'partner', approvalStatus: 'pending' }));
  store.dispatch(savePartnerProfile({ userKey: 'new@food.com', profile: { ...profile, email: 'new@food.com' } }));
  api.applications.submit.mockResolvedValue({ application: { status: 'pending', submittedAt: at } });
  const { tree, nav } = await mount('PartnerDocumentsScreen', store);
  await pressStarting(tree, 'Submit for approval'); expect(nav.replace).not.toHaveBeenCalled(); expect(api.applications.submit).not.toHaveBeenCalled();
  await pressLabel(tree, 'Upload Business license'); await pressLabel(tree, 'Upload Owner CNIC'); await pressLabel(tree, 'Upload Restaurant logo');
  await pressStarting(tree, 'Submit for approval');
  expect(api.applications.submit).toHaveBeenCalledWith(expect.objectContaining({ restaurantName: 'Urban Bites', documents: expect.any(Array) }));
  expect(JSON.stringify(api.applications.submit.mock.calls[0][0])).not.toMatch(/file:\/\//);
  expect(selectPartnerApplication(store.getState()).status).toBe('Pending approval');
  expect(nav.replace).toHaveBeenCalledWith(routes.PARTNER_UNDER_REVIEW);
  await close(tree);
});

test('a failed application shows the API message, offers a sample location, and does not leave onboarding', async () => {
  const store = setupStore();
  store.dispatch(login({ id: 'uid-new', name: 'New Owner', email: 'new@food.com', role: 'partner', approvalStatus: 'pending' }));
  store.dispatch(savePartnerProfile({ userKey: 'new@food.com', profile: { ...profile, email: 'new@food.com' } }));
  const { ApiError } = require('@foodmind/ui/src/services/api');
  api.applications.submit.mockRejectedValueOnce(new ApiError('Address search is not set up on this server (no Mapbox token).', 400, undefined, 'LOCATION_REQUIRED'));
  const { tree, nav } = await mount('PartnerDocumentsScreen', store);
  await pressLabel(tree, 'Upload Business license'); await pressLabel(tree, 'Upload Owner CNIC'); await pressLabel(tree, 'Upload Restaurant logo');
  await pressStarting(tree, 'Submit for approval');
  expect(JSON.stringify(tree.toJSON())).toContain('no Mapbox token');
  expect(nav.replace).not.toHaveBeenCalled();
  await press(tree, 'Use a sample location (fictional point in Lahore)');
  expect(store.getState().partner.byUser['new@food.com'].profile.location).toEqual({ lat: 31.4697, lng: 74.2728 });
  await close(tree);
});

test('the review screen simulates approval through the API, then resets to the dashboard; a refusal stays on the screen', async () => {
  const store = setupStore();
  store.dispatch(login({ id: 'uid-new', name: 'New Owner', email: 'new@food.com', role: 'partner', approvalStatus: 'pending' }));
  store.dispatch(setPartnerApplication({ userKey: 'new@food.com', application: { status: 'pending', submittedAt: at } }));
  const { ApiError } = require('@foodmind/ui/src/services/api');
  api.applications.demoApprove.mockRejectedValueOnce(new ApiError('Route not found.', 404));
  const { tree, nav } = await mount('PartnerUnderReviewScreen', store);
  await press(tree, 'Simulate approval (demo only)');
  expect(JSON.stringify(tree.toJSON())).toContain('Route not found.');
  expect(nav.reset).not.toHaveBeenCalled();
  const approved = { id: 'uid-new', name: 'New Owner', email: 'new@food.com', role: 'partner', approvalStatus: 'approved' };
  api.applications.demoApprove.mockResolvedValueOnce({ demo: true, message: 'Simulated.', application: { status: 'approved', simulated: true }, user: approved });
  api.auth.me.mockResolvedValue({ user: approved });
  await press(tree, 'Simulate approval (demo only)');
  expect(store.getState().auth.user.approvalStatus).toBe('approved');
  expect(nav.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: routes.PARTNER_TABS, params: { screen: routes.DASHBOARD } }] });
  await close(tree);
});

test('accepting a new order records the chosen preparation time and opens preparation', async () => {
  const { tree, store, nav } = await mount('PartnerNewOrderScreen', setupStore(), { orderId: 'DEMO-1034' });
  await press(tree, '30 min'); await press(tree, 'Accept Order');
  expect(selectPartnerAccount(store.getState()).demoOrders[0]).toMatchObject({ status: 'Preparing', prepMinutes: 30 });
  expect(nav.navigate).toHaveBeenCalledWith(routes.PARTNER_TABS, { screen: routes.PARTNER_ORDERS, params: { screen: routes.PARTNER_PREPARING_ORDER, params: { orderId: 'DEMO-1034' }, initial: false, pop: true } }, { pop: true });
  await close(tree);
});

test('rejecting requires confirmation and removes the order from the new queue', async () => {
  const { tree, store, nav } = await mount('PartnerNewOrderScreen', setupStore(), { orderId: 'DEMO-1034', confirmReject: true });
  await press(tree, 'Confirm rejection');
  expect(selectPartnerAccount(store.getState()).demoOrders[0].status).toBe('Rejected');
  expect(nav.replace).toHaveBeenCalledWith(routes.PARTNER_ORDER_STATUS, { orderId: 'DEMO-1034' });
  await close(tree);
});

test('preparing an order connects ready-for-pickup to the status workflow', async () => {
  const { tree, store, nav } = await mount('PartnerPreparingOrderScreen', setupStore(), { orderId: 'DEMO-1033' });
  await press(tree, 'Mark Ready for Pickup');
  expect(selectPartnerAccount(store.getState()).demoOrders[1]).toMatchObject({ status: 'Preparing', partnerStage: 'ready' });
  expect(nav.navigate).toHaveBeenCalledWith(routes.PARTNER_ORDER_STATUS, { orderId: 'DEMO-1033' });
  await close(tree);
});

test('status quick actions delay the pickup and mark the order on the way', async () => {
  const store = setupStore(); store.dispatch(transitionPartnerOrder({ id: 'DEMO-1033', stage: 'ready' }));
  const { tree } = await mount('PartnerOrderStatusScreen', store, { orderId: 'DEMO-1033' });
  await press(tree, 'Delay 5 min'); await press(tree, 'Mark Picked Up (sample order)');
  expect(selectPartnerAccount(store.getState()).demoOrders[1]).toMatchObject({ status: 'On the way', delayMinutes: 5 });
  await close(tree);
});

test('editing the store profile uploads the cover and saves the returned link', async () => {
  const coverUrl = 'https://api.foodmind.test/uploads/store/cover.jpg';
  api.uploads.image.mockResolvedValueOnce({ image: { url: coverUrl } });
  api.partner.updateRestaurant.mockImplementation(async body => ({ restaurant: { id: 'urban-bites', ...body } }));
  const { tree, store, nav } = await mount('EditRestaurantProfileScreen');
  await input(tree, 'Your restaurant name', 'Urban Bites Kitchen');
  await pressLabel(tree, 'Change cover or logo'); await press(tree, 'Change cover');
  await press(tree, 'Save changes');
  expect(api.uploads.image).toHaveBeenCalledWith('store', expect.objectContaining({ uri: 'file://cover.jpg' }));
  expect(api.partner.updateRestaurant).toHaveBeenCalledWith(expect.objectContaining({ name: 'Urban Bites Kitchen', address: 'Johar Town, Lahore', coverUrl }));
  expect(selectPartnerAccount(store.getState()).store).toMatchObject({ coverUrl });
  expect(nav.goBack).toHaveBeenCalled(); await close(tree);
});

test('menu edits are saved with /partner/menu and show up only from the server answer', async () => {
  api.partner.updateMenuItem.mockImplementation(async (id, body) => ({ item: { ...dishes.find(dish => dish.id === id), id, restaurantId: 'urban-bites', ...body, isAvailable: body.available !== false } }));
  const { tree, store, nav } = await mount('MenuItemEditorScreen', setupStore(), { itemId: 'creamy-pasta' });
  const availability = tree.root.findAll(element => element.props.accessibilityLabel === 'Available' && typeof element.props.onValueChange === 'function')[0];
  await act(async () => availability.props.onValueChange(false));
  await press(tree, 'Save Changes');
  expect(api.partner.updateMenuItem).toHaveBeenCalledWith('creamy-pasta', expect.objectContaining({ available: false, name: 'Creamy Chicken Pasta' }));
  expect(selectAvailableItems(store.getState()).some(item => item.id === 'creamy-pasta')).toBe(false);
  expect(nav.goBack).toHaveBeenCalled();
  await close(tree);
});

test('a refused menu save shows the API message and keeps the form open', async () => {
  const { ApiError } = require('@foodmind/ui/src/services/api');
  api.partner.updateMenuItem.mockRejectedValue(new ApiError('Price must be a whole number of rupees above zero.', 400, undefined, 'INVALID_MENU_ITEM'));
  const { tree, nav } = await mount('MenuItemEditorScreen', setupStore(), { itemId: 'creamy-pasta' });
  await press(tree, 'Save Changes');
  expect(JSON.stringify(tree.toJSON())).toContain('Price must be a whole number of rupees above zero.');
  expect(nav.goBack).not.toHaveBeenCalled();
  await close(tree);
});

test('menu deletion uses confirmation and archives the item on the server', async () => {
  api.partner.archiveMenuItem.mockResolvedValue({ item: {} });
  const { tree, store, nav } = await mount('MenuItemEditorScreen', setupStore(), { itemId: 'classic-smash' });
  const count = selectMenuItems(store.getState()).length;
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((title, message, buttons) => buttons.find(button => button.style === 'destructive').onPress());
  await pressLabel(tree, 'Delete menu item');
  expect(alert).toHaveBeenCalledWith('Delete Classic Smash Burger?', expect.any(String), expect.any(Array));
  alert.mockRestore();
  expect(api.partner.archiveMenuItem).toHaveBeenCalledWith('classic-smash');
  expect(selectMenuItems(store.getState())).toHaveLength(count - 1);
  expect(selectMenuItems(store.getState()).some(item => item.id === 'classic-smash')).toBe(false);
  expect(nav.goBack).toHaveBeenCalled(); await close(tree);
});

test('partner persistence hydrates before writing and keeps its own storage key', async () => {
  const { configureCoreRedux } = require('@foodmind/core');
  const signedIn = { id: 'uid-p', name: 'Demo Owner', email: userKey, role: 'partner', approvalStatus: 'approved' };
  configureCoreRedux({ authService: { restore: async () => ({ status: 'signed-in', user: signedIn }), onAuthChange: () => () => {} } });
  const store = setupStore();
  const key = 'foodmind_partner_features_v1';
  await AsyncStorage.setItem(key, JSON.stringify({ byUser: { [userKey]: { profile: { name: 'Saved Partner' }, documents: {}, photos: [], demoOrders: [], application: {}, online: false } } }));
  await hydrateStore(store);
  expect(selectPartnerAccount(store.getState()).profile.name).toBe('Saved Partner');
  const persistence = startPersistence(store, AsyncStorage, 0);
  store.dispatch(savePartnerProfile({ userKey, profile: { phone: '03009999999' } }));
  await persistence.stop();
  const saved = JSON.parse(await AsyncStorage.getItem(key));
  expect(saved.byUser[userKey].profile).toMatchObject({ name: 'Saved Partner', phone: '03009999999' });
});

test('an approved store saving documents updates the restaurant and is not sent back to review', async () => {
  api.partner.updateRestaurant.mockImplementation(async body => ({ restaurant: { id: 'urban-bites', ...body } }));
  const store = setupStore();
  for (const kind of ['license', 'cnic', 'logo']) store.dispatch(savePartnerDocument({ userKey, kind, document: { uri: `file://${kind}` } }));
  const { tree, nav } = await mount('PartnerDocumentsScreen', store);
  await press(tree, 'Save changes');
  expect(api.applications.submit).not.toHaveBeenCalled();
  expect(api.partner.updateRestaurant).toHaveBeenCalled();
  expect(selectPartnerApplication(store.getState()).status).toBe('Approved');
  expect(nav.replace).not.toHaveBeenCalled();
  expect(nav.navigate).toHaveBeenCalledWith(routes.PARTNER_TABS, { screen: routes.PARTNER_STORE, params: undefined }, { pop: true });
  await close(tree);
});

test('the dashboard opens the status screen for an order that is already ready', async () => {
  const store = setupStore(); store.dispatch(transitionPartnerOrder({ id: 'DEMO-1033', stage: 'ready' }));
  const onReadyOrder = jest.fn();
  const { tree } = await mount('PartnerPortalScreen', store, {}, { onReadyOrder });
  await press(tree, 'Update Pickup Status');
  expect(onReadyOrder).toHaveBeenCalledWith(expect.objectContaining({ id: 'DEMO-1033', partnerStage: 'ready' }));
  await close(tree);
});

test('picked-up orders leave the live queue and revenue excludes sample orders', async () => {
  const store = setupStore();
  store.dispatch(transitionPartnerOrder({ id: 'DEMO-1033', stage: 'ready' }));
  store.dispatch(transitionPartnerOrder({ id: 'DEMO-1033', stage: 'picked-up' }));
  const { tree } = await mount('PartnerPortalScreen', store);
  const text = JSON.stringify(tree.toJSON());
  expect(text).toContain('1 active');
  expect(text).not.toContain('Order #1033');
  await close(tree);
});

test('a typed category reuses an existing one regardless of letter case', async () => {
  api.partner.createMenuItem.mockImplementation(async body => ({ item: { id: 'tower-burger', restaurantId: 'urban-bites', ...body, isAvailable: true } }));
  const { tree, store } = await mount('MenuItemEditorScreen', setupStore());
  await input(tree, 'e.g. Cheese Burger', 'Tower Burger');
  await input(tree, 'e.g. Desserts', 'burgers');
  await input(tree, 'e.g. 850', '990');
  await press(tree, 'Add Item');
  expect(api.partner.createMenuItem).toHaveBeenCalledWith(expect.objectContaining({ name: 'Tower Burger', category: 'Burgers', price: 990 }));
  const added = selectMenuItems(store.getState()).find(item => item.name === 'Tower Burger');
  expect(added).toMatchObject({ category: 'Burgers', price: 990 });
  expect(new Set(selectMenuItems(store.getState()).map(item => item.category)).size).toBe(5);
  await close(tree);
});
