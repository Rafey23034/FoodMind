const { sharedOrMobile } = require('./sharedModule');
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { TextInput } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import authReducer, { login } from '@foodmind/ui/src/redux/authSlice';
import cartReducer, { addItem } from '@foodmind/ui/src/redux/cartSlice';
import ordersReducer, { mergeOrders } from '@foodmind/ui/src/redux/ordersSlice';
import addressesReducer, { saveAddress } from '@foodmind/ui/src/redux/addressesSlice';
import menuReducer from '@foodmind/ui/src/redux/menuSlice';
import customerReducer from '@foodmind/ui/src/redux/customerSlice';
import { dishes, makeCartItem } from '@foodmind/ui/src/data/catalog';
import { routes } from '@foodmind/ui/src/navigation/routes';
import AIScreen from '../src/screens/customer/AIScreen';
import * as apiConfig from '@foodmind/ui/src/services/api';

jest.mock('@foodmind/ui/src/services/api', () => {
  const actual = jest.requireActual('@foodmind/ui/src/services/api');
  const fns = names => Object.fromEntries(names.map(name => [name, jest.fn()]));
  return { ...actual, __esModule: true, hasApiSession: jest.fn(() => false), api: { ...actual.api, orders: { ...actual.api.orders, ...fns(['quote', 'create', 'review', 'editReview']) } } };
});
import CheckoutScreen from '../src/screens/customer/CheckoutScreen';
import RateOrderScreen from '@foodmind/ui/src/screens/customer/RateOrderScreen';

afterEach(() => {
  jest.restoreAllMocks();
  apiConfig.hasApiSession.mockReturnValue(false);
  for (const name of ['quote', 'create', 'review', 'editReview']) apiConfig.api.orders[name].mockReset();
});

const order = { id: 'FM123', source: 'api', dbStatus: 'delivered', customerEmail: 'demo@food.com', restaurant: 'Urban Bites', status: 'Delivered', items: [makeCartItem(dishes[0])], total: 1250, payment: 'cash', address: 'Demo Street, Lahore', createdAt: '2026-10-25T00:00:00.000Z' };
function setupStore() {
  const store = configureStore({ reducer: { auth: authReducer, cart: cartReducer, orders: ordersReducer, addresses: addressesReducer, menu: menuReducer, customer: customerReducer } });
  store.dispatch(login({ id: 'uid-demo', name: 'Demo Customer', email: 'demo@food.com', role: 'customer', approvalStatus: 'approved' }));
  store.dispatch(mergeOrders([order]));
  return store;
}
function nav() { return { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), reset: jest.fn() }; }
async function mount(Screen, store = setupStore(), params = {}) {
  const navigation = nav();
  let tree;
  await act(async () => { tree = renderer.create(<Provider store={store}><SafeAreaProvider><Screen navigation={navigation} route={{ params }} /></SafeAreaProvider></Provider>); });
  return { tree, navigation, store };
}
function press(tree, label) {
  const button = tree.root.findAll(element => typeof element.props.onPress === 'function')
    .find(element => element.findAll(text => text.props.children === label).length > 0);
  if (!button) throw new Error(`Button not found: ${label}. Rendered: ${JSON.stringify(tree.toJSON()).slice(0, 500)}`);
  return act(async () => { button.props.onPress(); });
}
async function cleanup(tree) { await act(async () => tree.unmount()); }

test.each([
  'NoMatchScreen', 'AIScreen', 'CompareDishesScreen', 'OrderPlacedScreen', 'TrackOrderScreen',
  'OrderDetailsScreen', 'RateOrderScreen', 'RewardsScreen', 'EditProfileScreen', 'MyReviewsScreen', 'HelpSupportScreen',
])('%s renders with saved frontend data', async name => {
  const Screen = require(sharedOrMobile(`screens/customer/${name}`)).default;
  const { tree } = await mount(Screen, setupStore(), { orderId: order.id });
  expect(tree.toJSON()).toBeTruthy();
  await cleanup(tree);
});

test.each(['OrderPlacedScreen', 'TrackOrderScreen', 'OrderDetailsScreen', 'RateOrderScreen'])('%s handles missing route data safely', async name => {
  const Screen = require(sharedOrMobile(`screens/customer/${name}`)).default;
  const { tree } = await mount(Screen);
  expect(tree.toJSON()).toBeTruthy();
  await cleanup(tree);
});

// ---- FoodMind AI chat ----

const allText = tree => JSON.stringify(tree.toJSON());
const chatInput = tree => tree.root.findAllByType(TextInput).find(element => element.props.accessibilityLabel === 'Message FoodMind AI');
const pressLabel = (tree, label) => act(async () => tree.root.findAll(element => element.props.accessibilityLabel === label && typeof element.props.onPress === 'function')[0].props.onPress());
async function say(tree, text) {
  await act(async () => chatInput(tree).props.onChangeText(text));
  await pressLabel(tree, 'Send message');
}
const aiReply = body => ({ ok: true, json: async () => body });

test('the AI chat stays on one screen and shows results in the conversation', async () => {
  jest.replaceProperty(apiConfig, 'API_ENABLED', true);
  global.fetch.mockResolvedValueOnce(aiReply({ reply: 'Pasta under Rs. 1,100 gives you a few choices.', title: 'Pasta under Rs. 1,100',
    recommendations: [{ dishId: 'creamy-pasta', reason: 'Creamy' }, { dishId: 'white-sauce-pasta', reason: 'Cheaper' }, { dishId: 'not-on-menu', reason: 'x' }],
    suggestions: ['Something spicier'] }));
  const { tree, navigation } = await mount(AIScreen);
  await say(tree, 'pasta under 1100');
  expect(navigation.navigate).not.toHaveBeenCalled();
  const text = allText(tree);
  expect(text).toContain('pasta under 1100');
  expect(text).toContain('Pasta under Rs. 1,100');
  expect(text).toContain('Creamy Chicken Pasta');
  expect(text).toContain('White Sauce Pasta');
  expect(text).toContain('Something spicier');
  expect(chatInput(tree).props.value).toBe('');

  // The follow-up carries the earlier turns, and both answers stay on screen.
  global.fetch.mockResolvedValueOnce(aiReply({ reply: 'The White Sauce Pasta is the cheaper one.', title: 'Cheaper pasta', recommendations: [{ dishId: 'white-sauce-pasta', reason: 'Rs. 950' }] }));
  await say(tree, 'cheaper ones');
  const body = JSON.parse(global.fetch.mock.calls[1][1].body);
  expect(body.prompt).toBe('cheaper ones');
  expect(body.history).toEqual([
    { role: 'user', text: 'pasta under 1100' },
    { role: 'assistant', text: 'Pasta under Rs. 1,100 gives you a few choices.', dishIds: ['creamy-pasta', 'white-sauce-pasta', 'not-on-menu'] },
  ]);
  expect(allText(tree)).toContain('Pasta under Rs. 1,100 gives you a few choices.');
  expect(allText(tree)).toContain('The White Sauce Pasta is the cheaper one.');
  await cleanup(tree);
});

test('results open the dish and compare screens, and a new chat clears the conversation', async () => {
  const { tree, navigation } = await mount(AIScreen);
  await say(tree, 'creamy pasta');
  const card = tree.root.findAll(element => element.props.accessibilityLabel === 'Creamy Chicken Pasta, Rs. 1,050' && typeof element.props.onPress === 'function')[0];
  await act(async () => card.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith(routes.DISH_DETAIL, { dishId: 'creamy-pasta' });
  await press(tree, 'Compare');
  expect(navigation.navigate).toHaveBeenCalledWith(routes.COMPARE_DISHES, { dishIds: expect.arrayContaining(['creamy-pasta']) });
  await pressLabel(tree, 'Start a new chat');
  expect(allText(tree)).toContain('Let dinner find you');
  expect(allText(tree)).not.toContain('creamy pasta');
  await cleanup(tree);
});

test('without the AI service the chat uses the menu and remembers what was asked', async () => {
  const { tree } = await mount(AIScreen);
  await say(tree, 'pasta');
  expect(allText(tree)).toContain('FoodMind AI is offline');
  expect(allText(tree)).toContain('Chicken Alfredo');
  await say(tree, 'under 1000');
  // "under 1000" builds on "pasta": the second answer lists only White Sauce Pasta (Rs. 950).
  const cards = name => tree.root.findAll(element => element.props.accessibilityLabel?.startsWith?.(`${name},`) && typeof element.props.onPress === 'function').length;
  expect(cards('White Sauce Pasta')).toBe(2);
  expect(cards('Chicken Alfredo')).toBe(1);
  expect(allText(tree)).toContain('I found 1 dish on the menu for that');
  await cleanup(tree);
});

test('Ask AI from search sends its request into the chat once', async () => {
  jest.replaceProperty(apiConfig, 'API_ENABLED', true);
  const { tree } = await mount(AIScreen, setupStore(), { prompt: 'Vegan sushi under Rs. 300' });
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(allText(tree)).toContain('Vegan sushi under Rs. 300');
  expect(allText(tree)).toContain("I couldn't find anything on the menu");
  await cleanup(tree);
});

const serverOrder = { id: 'ord-501', source: 'api', customerEmail: 'demo@food.com', restaurant: 'Urban Bites', restaurantId: 'urban-bites', status: 'Confirmed', dbStatus: 'placed', partnerStage: 'new', total: 1250, payment: 'cash', items: [{ id: '1', menuItemId: 'creamy-pasta', restaurantId: 'urban-bites', name: dishes[0].name, price: dishes[0].price, quantity: 1 }], createdAt: '2026-12-06T10:00:00.000Z' };
const placeButton = tree => tree.root.findAll(element => typeof element.props.onPress === 'function').find(element => element.findAll(text => typeof text.props.children === 'string' && text.props.children.startsWith('Place Order')).length > 0);

test('checkout validates its address, shows the estimate until the server quote arrives, and routes the server order to confirmation', async () => {
  apiConfig.hasApiSession.mockReturnValue(true);
  apiConfig.api.orders.quote.mockResolvedValue({ quote: { subtotal: 1050, deliveryFee: 175, platformFee: 60, discount: 0, total: 1285 } });
  apiConfig.api.orders.create.mockResolvedValue({ order: serverOrder });
  const store = setupStore();
  store.dispatch(addItem(makeCartItem(dishes[0])));
  const { tree, navigation } = await mount(CheckoutScreen, store);
  expect(allText(tree)).toContain('Rs. 1,285');
  expect(allText(tree)).toContain('Total');
  await act(async () => placeButton(tree).props.onPress());
  expect(navigation.reset).not.toHaveBeenCalled();
  expect(apiConfig.api.orders.create).not.toHaveBeenCalled();
  await act(async () => store.dispatch(saveAddress({ userKey: 'demo@food.com', address: { id: 'home', apiId: 'home', label: 'Home', street: 'Demo Street', city: 'Lahore' } })));
  await act(async () => placeButton(tree).props.onPress());
  expect(apiConfig.api.orders.create).toHaveBeenCalledWith(expect.objectContaining({ restaurantId: 'urban-bites', addressId: 'home', checkoutAttemptId: expect.any(String) }));
  expect(store.getState().cart.items).toHaveLength(0);
  expect(navigation.reset).toHaveBeenCalledWith({ index: 1, routes: [{ name: routes.CART_ROOT }, { name: routes.ORDER_PLACED, params: { orderId: 'ord-501' } }] });
  await cleanup(tree);
});

test('a failed checkout shows the server message, keeps the cart and never creates a local order', async () => {
  apiConfig.hasApiSession.mockReturnValue(true);
  apiConfig.api.orders.quote.mockResolvedValue({ quote: { subtotal: 1050, deliveryFee: 175, platformFee: 60, discount: 0, total: 1285 } });
  apiConfig.api.orders.create.mockRejectedValue(new apiConfig.ApiError('Cannot reach FoodMind. Check that the API is running.', 0));
  const store = setupStore();
  store.dispatch(saveAddress({ userKey: 'demo@food.com', address: { id: 'home', apiId: 'home', label: 'Home', street: 'Demo Street', city: 'Lahore' } }));
  store.dispatch(addItem(makeCartItem(dishes[0])));
  const { tree, navigation } = await mount(CheckoutScreen, store);
  await act(async () => placeButton(tree).props.onPress());
  expect(allText(tree)).toContain('Cannot reach FoodMind');
  expect(navigation.reset).not.toHaveBeenCalled();
  expect(store.getState().cart.items).toHaveLength(1);
  expect(store.getState().orders.items.map(item => item.id)).toEqual(['FM123']);
  await act(async () => placeButton(tree).props.onPress());
  const ids = apiConfig.api.orders.create.mock.calls.map(([body]) => body.checkoutAttemptId);
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  await cleanup(tree);
});

test('rating submission saves the review on the server and goes to My Reviews', async () => {
  apiConfig.hasApiSession.mockReturnValue(true);
  apiConfig.api.orders.review.mockResolvedValue({ order: { ...order, reviewed: true, review: { restaurantRating: 5, comment: '' } } });
  const { tree, store, navigation } = await mount(RateOrderScreen, setupStore(), { orderId: order.id });
  const star = tree.root.find(element => element.props.accessibilityLabel === 'Restaurant rating: 5 stars' && typeof element.props.onPress === 'function');
  await act(async () => star.props.onPress());
  const submit = tree.root.findAll(element => typeof element.props.onPress === 'function').find(element => element.findAll(text => typeof text.props.children === 'string' && text.props.children.startsWith('Submit Review')).length > 0);
  await act(async () => submit.props.onPress());
  expect(apiConfig.api.orders.review).toHaveBeenCalledWith('FM123', { restaurantRating: 5 });
  expect(store.getState().orders.items[0].review.restaurantRating).toBe(5);
  expect(navigation.replace).toHaveBeenCalledWith(routes.MY_REVIEWS);
  await cleanup(tree);
});

test('an existing review is edited with PUT and a server refusal stays on the screen', async () => {
  apiConfig.hasApiSession.mockReturnValue(true);
  const store = setupStore();
  store.dispatch(mergeOrders([{ ...order, reviewed: true, review: { restaurantRating: 4, comment: 'Fine' } }]));
  apiConfig.api.orders.editReview.mockRejectedValue(new apiConfig.ApiError('Reviews can no longer be edited.', 409));
  const { tree, navigation } = await mount(RateOrderScreen, store, { orderId: order.id });
  const save = tree.root.findAll(element => typeof element.props.onPress === 'function').find(element => element.findAll(text => text.props.children === 'Save Review Changes').length > 0);
  await act(async () => save.props.onPress());
  expect(apiConfig.api.orders.editReview).toHaveBeenCalledWith('FM123', { restaurantRating: 4, comment: 'Fine' });
  expect(allText(tree)).toContain('Reviews can no longer be edited.');
  expect(navigation.replace).not.toHaveBeenCalled();
  await cleanup(tree);
});
