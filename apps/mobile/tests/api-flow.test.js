import { configureStore } from '@reduxjs/toolkit';
import auth, { login, resetUserData } from '@foodmind/ui/src/redux/authSlice';
import cart, { addItem, changeQuantity, selectBill, selectCheckoutTotals, selectQuote, setCartNote, setVoucher } from '@foodmind/ui/src/redux/cartSlice';
import orders, { mergeOrders } from '@foodmind/ui/src/redux/ordersSlice';
import addresses, { saveAddress, selectDeliveryAddress } from '@foodmind/ui/src/redux/addressesSlice';
import menu, { selectCatalogRestaurant, selectCatalogRestaurants, selectMenuItems } from '@foodmind/ui/src/redux/menuSlice';
import customer, { selectIsFavorite, selectCustomer, selectPoints, selectVouchers } from '@foodmind/ui/src/redux/customerSlice';
import partner, { selectPartnerApplication, selectPartnerAccount } from '@foodmind/ui/src/redux/partnerSlice';
import rider, { rateRiderDelivery, selectRiderApplication } from '@foodmind/ui/src/redux/riderSlice';
import { checkout, cancelMyOrder } from '@foodmind/ui/src/redux/orderThunks';
import {
  apiOrderToLocal, hasApiSession, loadCatalog, refreshOrderTracking, refreshQuote, respondToRiderOffer, saveApiReview, saveCustomerAddress,
  redeemCustomerReward, syncVouchers, setPartnerAvailability, simulatePartnerApproval, simulateRiderApproval, submitPartnerApplication, submitRiderApplication, syncCustomerData, syncPartnerData,
  syncRiderData, toggleFavouriteDish, transitionPartnerOrder, savePartnerMenuItem, archivePartnerMenuItem, pickupApiOrder, completeApiOrder,
} from '@foodmind/ui/src/redux/apiThunks';
import { savePartnerProfile, savePartnerDocument } from '@foodmind/ui/src/redux/partnerSlice';
import { saveRiderProfile, saveRiderDocument } from '@foodmind/ui/src/redux/riderSlice';
import { dishes, makeCartItem } from '@foodmind/ui/src/data/catalog';

jest.mock('@foodmind/ui/src/services/api', () => {
  class ApiError extends Error {
    constructor(message, status = 0, details, code) { super(message); this.status = status; this.code = code; }
  }
  const fns = names => Object.fromEntries(names.map(name => [name, jest.fn()]));
  return {
    API_ENABLED: true,
    ApiError,
    hasApiSession: jest.fn(),
    setTokenProvider: jest.fn(),
    api: {
      auth: fns(['me']),
      catalog: fns(['restaurants', 'menu']),
      addresses: fns(['list', 'create', 'update', 'remove']),
      orders: fns(['list', 'quote', 'create', 'cancel', 'tracking', 'review', 'editReview']),
      account: fns(['favourites', 'settings', 'addFavouriteDish', 'removeFavouriteDish', 'updateProfile', 'updateSettings', 'rewards', 'vouchers', 'redeemVoucher']),
      applications: fns(['me', 'submit', 'demoApprove']),
      partner: fns(['restaurant', 'orders', 'menu', 'accept', 'reject', 'ready', 'delay', 'availability', 'createMenuItem', 'updateMenuItem', 'setMenuItemAvailability', 'archiveMenuItem', 'reorderMenu', 'updateRestaurant']),
      rider: fns(['status', 'setOnline', 'location', 'currentOffer', 'activeOrder', 'respondToOffer', 'pickup', 'delivered', 'orders', 'earnings']),
    },
  };
});

const { api, hasApiSession: apiHasSession, ApiError } = require('@foodmind/ui/src/services/api');
const reducer = { auth, cart, orders, addresses, menu, customer, partner, rider };
const makeStore = () => configureStore({ reducer });
const customerUser = { id: 'uid-c1', name: 'Demo Customer', email: 'demo@food.com', role: 'customer', approvalStatus: 'approved' };
const address = { id: 'demo-home', apiId: 'demo-home', label: 'Home', street: 'Demo Street', city: 'Lahore', location: { lat: 31.47, lng: 74.27 } };
const fail = (message, status, code) => new ApiError(message, status, undefined, code);

const serverOrder = (extra = {}) => ({
  id: 'ord-501', customerId: 'uid-c1', restaurantId: 'urban-bites', restaurant: 'Urban Bites', status: 'Confirmed', dbStatus: 'placed', partnerStage: 'new',
  customerEmail: customerUser.email, payment: 'cash', total: 1250, subtotal: 1050, deliveryFee: 150, platformFee: 50, createdAt: '2026-12-06T10:00:00.000Z',
  items: [{ id: '1', menuItemId: 'creamy-pasta', dishId: 'creamy-pasta', restaurantId: 'urban-bites', name: dishes[0].name, price: dishes[0].price, quantity: 1, options: [] }],
  ...extra,
});

function readyStore() {
  const store = makeStore();
  store.dispatch(login(customerUser));
  store.dispatch(saveAddress({ userKey: customerUser.email, address }));
  store.dispatch(addItem(makeCartItem(dishes[0])));
  return store;
}

beforeEach(() => {
  jest.resetAllMocks();
  apiHasSession.mockReturnValue(true);
  api.orders.create.mockResolvedValue({ order: serverOrder() });
});

describe('checkout', () => {
  test('places the order on the server with string ids, a stable attempt id and the Idempotency-Key payload', async () => {
    const store = readyStore();
    expect(hasApiSession()).toBe(true);

    const result = await store.dispatch(checkout());
    expect(result).toMatchObject({ ok: true, orderId: 'ord-501' });
    const body = api.orders.create.mock.calls[0][0];
    expect(body).toMatchObject({ restaurantId: 'urban-bites', addressId: 'demo-home', paymentMethod: 'cash', items: [{ menuItemId: 'creamy-pasta', quantity: 1 }] });
    expect(typeof body.checkoutAttemptId).toBe('string');
    expect(body.checkoutAttemptId.length).toBeGreaterThanOrEqual(16);
    expect(JSON.stringify(body)).not.toMatch(/"price"|"total"/);

    expect(store.getState().orders.items[0]).toMatchObject({ id: 'ord-501', source: 'api', partnerStage: 'new', customerEmail: customerUser.email });
    expect(store.getState().cart.items).toEqual([]);
    expect(store.getState().cart.attempt).toBeNull();
  });

  test('a chosen voucher is priced by the quote, sent with the order and refreshed afterwards', async () => {
    const store = readyStore();
    api.account.vouchers.mockResolvedValue({ vouchers: [{ id: 'v1', value: 100, label: 'Rs. 100 voucher' }] });
    await store.dispatch(syncVouchers());
    expect(selectVouchers(store.getState())).toHaveLength(1);
    store.dispatch(setVoucher('v1'));
    api.orders.quote.mockResolvedValue({ quote: { subtotal: 1050, deliveryFee: 150, platformFee: 50, discount: 100, total: 1150 } });
    await store.dispatch(refreshQuote());
    expect(api.orders.quote).toHaveBeenCalledWith(expect.objectContaining({ voucherId: 'v1' }));
    expect(selectCheckoutTotals(store.getState())).toMatchObject({ discount: 100, cartTotal: 1150, estimated: false });

    api.account.vouchers.mockResolvedValue({ vouchers: [] });
    await expect(store.dispatch(checkout())).resolves.toMatchObject({ ok: true });
    expect(api.orders.create.mock.calls[0][0]).toMatchObject({ voucherId: 'v1' });
    expect(store.getState().cart.voucherId).toBeNull();
    expect(selectVouchers(store.getState())).toEqual([]);
  });

  test('a voucher the server refuses is dropped instead of blocking the checkout', async () => {
    const store = readyStore();
    api.account.vouchers.mockResolvedValue({ vouchers: [] });
    store.dispatch(setVoucher('v1'));
    api.orders.quote.mockRejectedValueOnce(fail('This voucher has expired.', 400, 'VOUCHER_EXPIRED'));
    await store.dispatch(refreshQuote());
    expect(store.getState().cart.voucherId).toBeNull();
  });

  test('redeeming points asks the server, then reloads the balance and the vouchers', async () => {
    const store = readyStore();
    api.account.redeemVoucher.mockRejectedValueOnce(fail('You need 100 points to redeem a voucher.', 409, 'INSUFFICIENT_POINTS'));
    await expect(store.dispatch(redeemCustomerReward())).resolves.toMatchObject({ ok: false, error: 'You need 100 points to redeem a voucher.' });

    api.account.redeemVoucher.mockResolvedValueOnce({ voucher: { id: 'v2', value: 100, label: 'Rs. 100 voucher' } });
    api.account.rewards.mockResolvedValue({ points: 0, history: [{ id: 'redeem_v2', points: -100, label: 'Redeemed Rs. 100 voucher' }] });
    api.account.vouchers.mockResolvedValue({ vouchers: [{ id: 'v2', value: 100, label: 'Rs. 100 voucher' }] });
    await expect(store.dispatch(redeemCustomerReward())).resolves.toMatchObject({ ok: true });
    expect(selectPoints(store.getState())).toBe(0);
    expect(selectVouchers(store.getState()).map(voucher => voucher.id)).toEqual(['v2']);
  });

  test('a failed order keeps the cart, creates no local order, and shows the server message', async () => {
    const store = readyStore();
    api.orders.create.mockRejectedValueOnce(fail('Some items are no longer available. Refresh your cart.', 400, 'ITEM_UNAVAILABLE'));

    const result = await store.dispatch(checkout());
    expect(result).toMatchObject({ ok: false, error: 'Some items are no longer available. Refresh your cart.', code: 'ITEM_UNAVAILABLE' });
    expect(store.getState().orders.items).toEqual([]);
    expect(store.getState().cart.items).toHaveLength(1);
  });

  test('an unreachable API is an error, never a successful local demo order', async () => {
    const store = readyStore();
    api.orders.create.mockRejectedValueOnce(fail('Cannot reach FoodMind. Check that the API is running.', 0));

    const result = await store.dispatch(checkout());
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Cannot reach FoodMind/);
    expect(result.orderId).toBeUndefined();
    expect(store.getState().orders.items).toEqual([]);
    expect(store.getState().cart.items).toHaveLength(1);
  });

  test('the same attempt id is reused on every retry of the same cart, then reset after success', async () => {
    const store = readyStore();
    api.orders.create.mockRejectedValueOnce(fail('Cannot reach FoodMind.', 0)).mockRejectedValueOnce(fail('Try again later.', 503));

    await store.dispatch(checkout());
    await store.dispatch(checkout());
    await store.dispatch(checkout());
    const ids = api.orders.create.mock.calls.map(([body]) => body.checkoutAttemptId);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
    expect(store.getState().cart.attempt).toBeNull(); // third call succeeded

    store.dispatch(addItem(makeCartItem(dishes[0])));
    await store.dispatch(checkout());
    expect(api.orders.create.mock.calls[3][0].checkoutAttemptId).not.toBe(ids[0]);
  });

  test('changing the cart starts a new attempt id', async () => {
    const store = readyStore();
    api.orders.create.mockRejectedValue(fail('Cannot reach FoodMind.', 0));

    await store.dispatch(checkout());
    store.dispatch(changeQuantity({ id: store.getState().cart.items[0].id, amount: 1 }));
    await store.dispatch(checkout());
    const [first, second] = api.orders.create.mock.calls.map(([body]) => body);
    expect(second.checkoutAttemptId).not.toBe(first.checkoutAttemptId);
    expect(second.items[0].quantity).toBe(2);
  });

  test('the delivery instruction is sent as the order note and a different note starts a new attempt', async () => {
    const store = readyStore();
    api.orders.create.mockRejectedValue(fail('Cannot reach FoodMind.', 0));
    store.dispatch(setCartNote('Leave at doorstep'));
    await store.dispatch(checkout());
    store.dispatch(setCartNote('Call on arrival'));
    await store.dispatch(checkout());
    const [first, second] = api.orders.create.mock.calls.map(([body]) => body);
    expect(first.note).toBe('Leave at doorstep');
    expect(second.note).toBe('Call on arrival');
    expect(second.checkoutAttemptId).not.toBe(first.checkoutAttemptId);
  });

  test('a checkout that is already running is not sent twice', async () => {
    const store = readyStore();
    let release;
    api.orders.create.mockReturnValue(new Promise(resolve => { release = () => resolve({ order: serverOrder() }); }));
    const first = store.dispatch(checkout());
    const second = store.dispatch(checkout());
    release();
    await Promise.all([first, second]);
    expect(api.orders.create).toHaveBeenCalledTimes(1);
  });

  test('add-ons are sent as option ids, including for carts saved before add-ons had ids', async () => {
    const store = makeStore();
    store.dispatch(login(customerUser));
    store.dispatch(saveAddress({ userKey: customerUser.email, address }));
    const { optionIds, ...legacy } = makeCartItem(dishes[0], 2, true);
    store.dispatch(addItem(legacy));
    await store.dispatch(checkout());
    expect(api.orders.create.mock.calls[0][0].items).toEqual([{ menuItemId: 'creamy-pasta', quantity: 2, optionIds: ['extra-chicken'] }]);
  });

  test('without a delivery address no request is made', async () => {
    const store = makeStore();
    store.dispatch(login(customerUser));
    store.dispatch(addItem(makeCartItem(dishes[0])));
    await expect(store.dispatch(checkout())).resolves.toMatchObject({ ok: false, error: 'Please choose a delivery address.' });
    expect(api.orders.create).not.toHaveBeenCalled();
  });

  test('the bill comes from POST /orders/quote; until then the totals are an estimate', async () => {
    const store = readyStore();
    expect(selectCheckoutTotals(store.getState()).estimated).toBe(true);
    api.orders.quote.mockResolvedValue({ quote: { subtotal: 1050, deliveryFee: 175, platformFee: 60, discount: 0, total: 1285 } });

    await store.dispatch(refreshQuote());
    expect(api.orders.quote).toHaveBeenCalledWith({ restaurantId: 'urban-bites', items: [{ menuItemId: 'creamy-pasta', quantity: 1 }] });
    expect(selectCheckoutTotals(store.getState())).toMatchObject({ estimated: false, deliveryFee: 175, platformFee: 60, cartTotal: 1285 });

    store.dispatch(changeQuantity({ id: store.getState().cart.items[0].id, amount: 1 }));
    expect(selectQuote(store.getState())).toBeNull();
    expect(selectCheckoutTotals(store.getState()).estimated).toBe(true);
  });

  test('a quote error is kept for the screen', async () => {
    const store = readyStore();
    api.orders.quote.mockRejectedValue(fail('This restaurant is not accepting orders right now.', 409, 'RESTAURANT_CLOSED'));
    await store.dispatch(refreshQuote());
    expect(selectQuote(store.getState())).toMatchObject({ status: 'error', error: 'This restaurant is not accepting orders right now.', code: 'RESTAURANT_CLOSED' });
  });
});

describe('catalog, addresses and account', () => {
  test('the catalog loads from /restaurants and /restaurants/:id/menu with string ids', async () => {
    const store = readyStore();
    api.catalog.restaurants.mockResolvedValue({ restaurants: [{ id: 'urban-bites', name: 'Urban Bites', isOpen: false, deliveryFee: 175 }, { id: 'spice-route', name: 'Spice Route' }] });
    api.catalog.menu.mockImplementation(async id => (id === 'urban-bites'
      ? { items: [{ id: 'creamy-pasta', restaurantId: 'urban-bites', name: 'Creamy Chicken Pasta', price: 1100, category: 'Pasta', isAvailable: true, options: [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 250 }] }, { id: 'new-dish', restaurantId: 'urban-bites', name: 'New Dish', price: 500, category: 'Pasta', isAvailable: false }] }
      : { items: [{ id: 'seekh-kebab-roll', restaurantId: 'spice-route', name: 'Seekh Kebab Roll', price: 450, category: 'BBQ', isAvailable: true }] }));

    await expect(store.dispatch(loadCatalog())).resolves.toEqual({ ok: true });
    expect(api.catalog.menu).toHaveBeenCalledWith('urban-bites');
    expect(api.catalog.menu).toHaveBeenCalledWith('spice-route');
    const items = selectMenuItems(store.getState());
    expect(items.map(item => item.id)).toEqual(['creamy-pasta', 'new-dish', 'seekh-kebab-roll']);
    expect(items[0]).toMatchObject({ price: 1100, restaurantId: 'urban-bites', restaurant: 'Urban Bites', available: true });
    expect(items[1].available).toBe(false);
    expect(items[2]).toMatchObject({ restaurantId: 'spice-route', restaurant: 'Spice Route', price: 450 });
    expect(store.getState().menu.restaurants).toHaveLength(2);
    expect(selectCatalogRestaurants(store.getState()).map(venue => [venue.id, venue.isOpen])).toEqual([['urban-bites', false], ['spice-route', true]]);
  });

  test('a cart holds one restaurant: adding a dish from another restaurant starts a new cart and the cart restaurant drives the bill', async () => {
    const store = readyStore();
    api.catalog.restaurants.mockResolvedValue({ restaurants: [{ id: 'urban-bites', name: 'Urban Bites', deliveryFee: 175 }, { id: 'spice-route', name: 'Spice Route', deliveryFee: 90 }] });
    api.catalog.menu.mockImplementation(async id => ({ items: [{ id: id === 'urban-bites' ? 'creamy-pasta' : 'seekh-kebab-roll', restaurantId: id, name: 'Dish', price: 500, category: 'Menu', isAvailable: true }] }));
    await store.dispatch(loadCatalog());
    const [pasta, roll] = selectMenuItems(store.getState());
    store.dispatch(addItem(makeCartItem(pasta)));
    expect(selectCatalogRestaurant(store.getState()).id).toBe('urban-bites');
    store.dispatch(addItem(makeCartItem(roll)));
    expect(store.getState().cart.items.map(line => [line.dishId, line.restaurantId])).toEqual([['seekh-kebab-roll', 'spice-route']]);
    expect(selectCatalogRestaurant(store.getState()).id).toBe('spice-route');
    expect(selectBill(store.getState()).deliveryFee).toBe(90);
  });

  test('customer sync replaces addresses, orders, favourites and settings from the API', async () => {
    const store = makeStore();
    store.dispatch(login(customerUser));
    api.addresses.list.mockResolvedValue({ addresses: [{ id: 'a1', label: 'Home', street: 'S1', city: 'Lahore', isDefault: true, lat: 1, lng: 2 }] });
    api.orders.list.mockResolvedValue({ orders: [serverOrder()] });
    api.account.favourites.mockResolvedValue({ restaurantIds: ['urban-bites'], dishes: [{ restaurantId: 'urban-bites', menuItemId: 'creamy-pasta' }] });
    api.account.settings.mockResolvedValue({ settings: { language: 'en', notificationsEnabled: false, dietaryTags: [] } });
    api.catalog.restaurants.mockResolvedValue({ restaurants: [] });
    api.account.rewards.mockRejectedValue(fail('Route not found.', 404));

    await store.dispatch(syncCustomerData());
    expect(selectDeliveryAddress(store.getState())).toMatchObject({ id: 'a1', apiId: 'a1', location: { lat: 1, lng: 2 } });
    expect(store.getState().orders.items.map(order => order.id)).toEqual(['ord-501']);
    expect(selectIsFavorite(store.getState(), 'creamy-pasta')).toBe(true);
    expect(selectCustomer(store.getState()).settings.notificationsEnabled).toBe(false);
    expect(selectCustomer(store.getState()).rewards).toBeNull(); // no rewards read route: the screens estimate
  });

  test('saving an address sends coordinates when known and stores the server address', async () => {
    const store = makeStore();
    store.dispatch(login(customerUser));
    api.addresses.create.mockResolvedValue({ address: { id: 'a9', label: 'Office', street: 'Blk 4', city: 'Lahore', lat: 31.5, lng: 74.3, isDefault: true } });

    const result = await store.dispatch(saveCustomerAddress({ userKey: customerUser.email, address: { id: 'tmp', label: 'Office', street: 'Blk 4', city: 'Lahore', location: { lat: 31.5, lng: 74.3 } } }));
    expect(result.ok).toBe(true);
    expect(api.addresses.create).toHaveBeenCalledWith(expect.objectContaining({ label: 'Office', street: 'Blk 4', lat: 31.5, lng: 74.3 }));
    expect(selectDeliveryAddress(store.getState())).toMatchObject({ id: 'a9', apiId: 'a9' });
  });

  test('an address the server cannot place surfaces LOCATION_REQUIRED and is not stored', async () => {
    const store = makeStore();
    store.dispatch(login(customerUser));
    api.addresses.create.mockRejectedValue(fail('Address search is not set up on this server (no Mapbox token). Choose a point on the map or send latitude and longitude.', 400, 'LOCATION_REQUIRED'));

    const result = await store.dispatch(saveCustomerAddress({ userKey: customerUser.email, address: { id: 'tmp', label: 'Home', street: 'x', city: 'y' } }));
    expect(result).toMatchObject({ ok: false, code: 'LOCATION_REQUIRED' });
    expect(result.error).toMatch(/Mapbox/);
    expect(selectDeliveryAddress(store.getState())).toBeNull();
  });

  test('favourites change only after the server confirms', async () => {
    const store = makeStore();
    store.dispatch(login(customerUser));
    api.account.addFavouriteDish.mockRejectedValueOnce(fail('Dish not found.', 404));
    await expect(store.dispatch(toggleFavouriteDish('creamy-pasta', 'urban-bites'))).resolves.toMatchObject({ ok: false, error: 'Dish not found.' });
    expect(selectIsFavorite(store.getState(), 'creamy-pasta')).toBe(false);

    api.account.addFavouriteDish.mockResolvedValueOnce({ favourite: {} });
    await store.dispatch(toggleFavouriteDish('creamy-pasta', 'urban-bites'));
    expect(api.account.addFavouriteDish).toHaveBeenLastCalledWith('urban-bites', 'creamy-pasta');
    expect(selectIsFavorite(store.getState(), 'creamy-pasta')).toBe(true);

    api.account.removeFavouriteDish.mockResolvedValueOnce({});
    await store.dispatch(toggleFavouriteDish('creamy-pasta', 'urban-bites'));
    expect(selectIsFavorite(store.getState(), 'creamy-pasta')).toBe(false);
  });
});

describe('customer orders', () => {
  const placed = () => {
    const store = makeStore();
    store.dispatch(login(customerUser));
    store.dispatch(mergeOrders([apiOrderToLocal(serverOrder())]));
    return store;
  };

  test('cancel goes through the API and shows its error when the restaurant already accepted', async () => {
    const store = placed();
    api.orders.cancel.mockResolvedValueOnce({ order: serverOrder({ status: 'Cancelled', dbStatus: 'cancelled', partnerStage: 'rejected' }) });
    await expect(store.dispatch(cancelMyOrder('ord-501'))).resolves.toMatchObject({ ok: true });
    expect(api.orders.cancel).toHaveBeenCalledWith('ord-501');
    expect(store.getState().orders.items[0]).toMatchObject({ status: 'Cancelled' });

    const other = placed();
    api.orders.cancel.mockRejectedValueOnce(fail('The restaurant has already accepted this order.', 409, 'INVALID_TRANSITION'));
    await expect(other.dispatch(cancelMyOrder('ord-501'))).resolves.toMatchObject({ ok: false, error: 'The restaurant has already accepted this order.' });
    expect(other.getState().orders.items[0].status).toBe('Confirmed');
  });

  test('a review is created with POST, edited with PUT, and the order shows the saved review', async () => {
    const store = placed();
    const reviewed = serverOrder({ status: 'Delivered', dbStatus: 'delivered', reviewed: true, review: { restaurantRating: 5, riderRating: null, comment: 'Great' } });
    api.orders.review.mockResolvedValueOnce({ order: reviewed });
    await expect(store.dispatch(saveApiReview('ord-501', { restaurantRating: 5, comment: 'Great' }))).resolves.toMatchObject({ ok: true });
    expect(api.orders.review).toHaveBeenCalledWith('ord-501', { restaurantRating: 5, comment: 'Great' });
    expect(store.getState().orders.items[0]).toMatchObject({ reviewed: true, review: { comment: 'Great' } });

    api.orders.editReview.mockResolvedValueOnce({ order: { ...reviewed, review: { restaurantRating: 4, comment: 'Fine' } } });
    await store.dispatch(saveApiReview('ord-501', { restaurantRating: 4, comment: 'Fine' }, { edit: true }));
    expect(api.orders.editReview).toHaveBeenCalledWith('ord-501', { restaurantRating: 4, comment: 'Fine' });
    expect(store.getState().orders.items[0].review.comment).toBe('Fine');

    api.orders.review.mockRejectedValueOnce(fail('Only delivered orders can be reviewed.', 409));
    await expect(store.dispatch(saveApiReview('ord-501', { restaurantRating: 3 }))).resolves.toMatchObject({ ok: false, error: 'Only delivered orders can be reviewed.' });
  });

  test('tracking keeps the server\'s routeUnavailable reason and never invents an ETA', async () => {
    const store = placed();
    api.orders.tracking.mockResolvedValueOnce({ order: serverOrder({ status: 'On the way', dbStatus: 'picked_up' }), route: null, eta: null, estimatedDeliveryAt: null, routeUnavailable: { code: 'MAPBOX_NOT_CONFIGURED', message: 'Route and arrival time are unavailable: Mapbox is not configured on the server.' } });
    const tracked = await store.dispatch(refreshOrderTracking('ord-501'));
    expect(tracked).toMatchObject({ eta: null, estimatedDeliveryAt: null, route: null });
    expect(store.getState().orders.items[0].routeUnavailable.message).toMatch(/Mapbox is not configured/);
  });
});

describe('partner', () => {
  const partnerUser = { id: 'uid-p1', name: 'Urban Bites Partner', email: 'partner@demo.foodmind.test', role: 'partner', approvalStatus: 'approved' };
  const newOrder = () => apiOrderToLocal(serverOrder({ customerEmail: null }));

  test('the partner accepts an API order through the server', async () => {
    const store = makeStore();
    store.dispatch(login(partnerUser));
    store.dispatch(mergeOrders([newOrder()]));
    api.partner.accept.mockResolvedValueOnce({ order: serverOrder({ status: 'Preparing', dbStatus: 'preparing', partnerStage: 'preparing' }) });

    const result = await store.dispatch(transitionPartnerOrder({ id: 'ord-501', stage: 'preparing', prepMinutes: 15 }));
    expect(result).toMatchObject({ ok: true });
    expect(api.partner.accept).toHaveBeenCalledWith('ord-501', 15);
    expect(store.getState().orders.items[0]).toMatchObject({ id: 'ord-501', status: 'Preparing', partnerStage: 'preparing', source: 'api' });
  });

  test('a rejected transition leaves the order unchanged and returns the API message', async () => {
    const store = makeStore();
    store.dispatch(login(partnerUser));
    store.dispatch(mergeOrders([newOrder()]));
    api.partner.accept.mockRejectedValueOnce(fail('The customer cancelled this order.', 409, 'INVALID_TRANSITION'));

    await expect(store.dispatch(transitionPartnerOrder({ id: 'ord-501', stage: 'preparing' }))).resolves.toMatchObject({ ok: false, error: 'The customer cancelled this order.' });
    expect(store.getState().orders.items[0].status).toBe('Confirmed');
  });

  test('pickup and delivery are not partner actions for real orders', async () => {
    const store = makeStore();
    store.dispatch(login(partnerUser));
    store.dispatch(mergeOrders([{ ...newOrder(), status: 'Preparing', partnerStage: 'ready' }]));
    const result = await store.dispatch(transitionPartnerOrder({ id: 'ord-501', stage: 'picked-up' }));
    expect(result.ok).toBe(false);
    expect(api.partner.ready).not.toHaveBeenCalled();
  });

  test('availability changes only after the server answers', async () => {
    const store = makeStore();
    store.dispatch(login(partnerUser));
    api.partner.availability.mockRejectedValueOnce(fail('This restaurant is not active yet.', 409, 'RESTAURANT_INACTIVE'));
    await expect(store.dispatch(setPartnerAvailability(true))).resolves.toMatchObject({ ok: false, error: 'This restaurant is not active yet.' });
    expect(selectPartnerAccount(store.getState()).online).toBe(false);
    api.partner.availability.mockResolvedValueOnce({ isAcceptingOrders: true });
    await store.dispatch(setPartnerAvailability(true));
    expect(selectPartnerAccount(store.getState()).online).toBe(true);
  });

  test('menu changes are saved with /partner/menu and appear only from the server\'s answer', async () => {
    const store = makeStore();
    store.dispatch(login(partnerUser));
    api.partner.createMenuItem.mockResolvedValueOnce({ item: { id: 'dish-9', restaurantId: 'spice-route', name: 'Karahi', price: 1800, category: 'Desi', isAvailable: true, options: [] } });
    const created = await store.dispatch(savePartnerMenuItem({ name: 'Karahi', category: 'Desi', price: 1800.4, description: 'Hot', bestseller: true }));
    expect(created.ok).toBe(true);
    expect(api.partner.createMenuItem).toHaveBeenCalledWith({ name: 'Karahi', category: 'Desi', price: 1800, description: 'Hot' });
    expect(selectMenuItems(store.getState()).map(item => item.id)).toEqual(['dish-9']);

    api.partner.updateMenuItem.mockRejectedValueOnce(fail('Price must be a whole number of rupees above zero.', 400, 'INVALID_MENU_ITEM'));
    await expect(store.dispatch(savePartnerMenuItem({ id: 'dish-9', price: -1 }))).resolves.toMatchObject({ ok: false, error: 'Price must be a whole number of rupees above zero.' });
    expect(selectMenuItems(store.getState())[0].price).toBe(1800);

    api.partner.archiveMenuItem.mockResolvedValueOnce({ item: {} });
    await store.dispatch(archivePartnerMenuItem('dish-9'));
    expect(selectMenuItems(store.getState())).toEqual([]);
  });

  test('sync loads the restaurant, application, orders and menu into the partner account', async () => {
    const store = makeStore();
    store.dispatch(login({ ...partnerUser, approvalStatus: 'pending' }));
    api.auth.me.mockResolvedValue({ user: { ...partnerUser, approvalStatus: 'approved' } });
    api.applications.me.mockResolvedValue({ application: { status: 'approved', simulated: true } });
    api.partner.restaurant.mockResolvedValue({ restaurant: { id: 'urban-bites', name: 'Urban Bites', isOpen: true, address: 'Johar Town', phone: '+920000000102', cuisine: 'Burgers, Pasta' } });
    api.partner.orders.mockResolvedValue({ orders: [serverOrder({ customerEmail: null })] });
    api.partner.menu.mockResolvedValue({ restaurant: { id: 'urban-bites' }, items: [{ id: 'creamy-pasta', restaurantId: 'urban-bites', name: 'Creamy Chicken Pasta', price: 1050, category: 'Pasta', isAvailable: false }] });

    await store.dispatch(syncPartnerData());
    expect(store.getState().auth.user.approvalStatus).toBe('approved');
    expect(selectPartnerAccount(store.getState())).toMatchObject({ online: true, store: { name: 'Urban Bites' } });
    expect(selectMenuItems(store.getState())[0]).toMatchObject({ id: 'creamy-pasta', available: false });
    expect(store.getState().orders.items).toHaveLength(1);
  });
});

describe('approval routing and onboarding', () => {
  test('a seeded approved partner or rider lands in the portal, a new one in onboarding', () => {
    const approvedPartner = makeStore();
    approvedPartner.dispatch(login({ id: 'p', name: 'P', email: 'partner@demo.foodmind.test', role: 'partner', approvalStatus: 'approved' }));
    expect(selectPartnerApplication(approvedPartner.getState()).status).toBe('Approved');

    const approvedRider = makeStore();
    approvedRider.dispatch(login({ id: 'r', name: 'R', email: 'rider@demo.foodmind.test', role: 'rider', approvalStatus: 'approved' }));
    expect(selectRiderApplication(approvedRider.getState()).status).toBe('Approved');

    const fresh = makeStore();
    fresh.dispatch(login({ id: 'n', name: 'N', email: 'new@example.com', role: 'partner', approvalStatus: 'pending' }));
    expect(selectPartnerApplication(fresh.getState()).status).toBe('Draft');
  });

  const readyPartner = store => {
    store.dispatch(login({ id: 'n', name: 'Nadia', email: 'nadia@example.com', role: 'partner', approvalStatus: 'pending' }));
    store.dispatch(savePartnerProfile({ userKey: 'nadia@example.com', profile: { name: 'Nadia Kitchen', ownerName: 'Nadia', email: 'nadia@example.com', phone: '0300 1234567', address: 'Johar Town, Lahore', cuisines: ['Desi'], description: 'Home food' } }));
    for (const kind of ['license', 'cnic', 'logo']) store.dispatch(savePartnerDocument({ userKey: 'nadia@example.com', kind, document: { name: `${kind}.png`, uri: 'file://x' } }));
  };

  test('submitting sends fixture references only and moves the partner to pending approval', async () => {
    const store = makeStore();
    readyPartner(store);
    api.applications.submit.mockResolvedValue({ application: { status: 'pending', role: 'partner', submittedAt: '2026-12-06T10:00:00.000Z' } });

    await expect(store.dispatch(submitPartnerApplication())).resolves.toMatchObject({ ok: true });
    const body = api.applications.submit.mock.calls[0][0];
    expect(body).toMatchObject({ restaurantName: 'Nadia Kitchen', cuisine: 'Desi', address: 'Johar Town, Lahore' });
    expect(body.documents.every(document => /^fixture-[a-z0-9-]+$/.test(document.fixtureId) && !('uri' in document))).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/file:\/\/|\.png/);
    expect(selectPartnerApplication(store.getState()).status).toBe('Pending approval');
  });

  test('a server without a Mapbox token reports LOCATION_REQUIRED; a sample location lets the application through', async () => {
    const store = makeStore();
    readyPartner(store);
    api.applications.submit.mockRejectedValueOnce(fail('Address search is not set up on this server (no Mapbox token).', 400, 'LOCATION_REQUIRED'));
    await expect(store.dispatch(submitPartnerApplication())).resolves.toMatchObject({ ok: false, code: 'LOCATION_REQUIRED' });

    store.dispatch(savePartnerProfile({ userKey: 'nadia@example.com', profile: { location: { lat: 31.4697, lng: 74.2728 } } }));
    api.applications.submit.mockResolvedValueOnce({ application: { status: 'pending' } });
    await store.dispatch(submitPartnerApplication());
    expect(api.applications.submit.mock.calls[1][0]).toMatchObject({ lat: 31.4697, lng: 74.2728 });
  });

  test('simulated approval updates the account and loads the new portal data; failures show the API error', async () => {
    const store = makeStore();
    readyPartner(store);
    api.applications.demoApprove.mockRejectedValueOnce(fail('Route not found.', 404));
    const refused = await store.dispatch(simulatePartnerApproval());
    expect(refused.ok).toBe(false);
    expect(refused.error).toMatch(/Route not found\..*ALLOW_DEMO_APPROVAL/);
    expect(store.getState().auth.user.approvalStatus).toBe('pending');

    api.applications.demoApprove.mockResolvedValueOnce({ demo: true, message: 'Simulated approval for demos only.', application: { status: 'approved', simulated: true }, user: { id: 'n', name: 'Nadia', email: 'nadia@example.com', role: 'partner', approvalStatus: 'approved' } });
    api.auth.me.mockResolvedValue({ user: { id: 'n', name: 'Nadia', email: 'nadia@example.com', role: 'partner', approvalStatus: 'approved' } });
    await expect(store.dispatch(simulatePartnerApproval())).resolves.toMatchObject({ ok: true });
    expect(store.getState().auth.user.approvalStatus).toBe('approved');
    expect(selectPartnerApplication(store.getState())).toMatchObject({ status: 'Approved', simulated: true });
  });

  test('a rider applies with the vehicle and fixture references, and simulated approval opens the portal', async () => {
    const store = makeStore();
    store.dispatch(login({ id: 'r1', name: 'Rida', email: 'rida@example.com', role: 'rider', approvalStatus: 'pending' }));
    store.dispatch(saveRiderProfile({ userKey: 'rida@example.com', profile: { fullName: 'Rida', phone: '0300 1234567', city: 'Lahore', vehicle: 'Motorbike', vehicleRegistration: 'LEB-1' } }));
    for (const kind of ['nationalId', 'drivingLicense', 'vehicleRegistration', 'profilePhoto']) store.dispatch(saveRiderDocument({ userKey: 'rida@example.com', kind, document: { name: `${kind}.jpg`, uri: 'blob:x' } }));
    api.applications.submit.mockResolvedValue({ application: { status: 'pending' } });

    await store.dispatch(submitRiderApplication());
    expect(api.applications.submit).toHaveBeenCalledWith({ vehicle: 'Motorbike', documents: [
      { kind: 'identity', fixtureId: 'fixture-rider-identity-demo' }, { kind: 'license', fixtureId: 'fixture-rider-license-demo' }, { kind: 'vehicle', fixtureId: 'fixture-rider-vehicle-demo' },
    ] });
    expect(selectRiderApplication(store.getState()).status).toBe('Under review');

    api.applications.demoApprove.mockResolvedValue({ application: { status: 'approved' }, user: { id: 'r1', name: 'Rida', email: 'rida@example.com', role: 'rider', approvalStatus: 'approved' } });
    await store.dispatch(simulateRiderApproval());
    expect(selectRiderApplication(store.getState()).status).toBe('Approved');
  });
});

describe('rider', () => {
  const riderUser = { id: 'uid-r1', name: 'Tariq Mehmood', email: 'rider@demo.foodmind.test', role: 'rider', approvalStatus: 'approved' };
  const assigned = () => ({
    id: 'ord-700', restaurant: 'Urban Bites', restaurantId: 'urban-bites', status: 'Preparing', dbStatus: 'ready', partnerStage: 'ready', customerName: 'FoodMind Customer', address: 'Demo Street, Lahore',
    deliveryFee: 150, deliveryDistanceM: 2400, pickupCode: null, items: [{ id: '0', menuItemId: 'creamy-pasta', restaurantId: 'urban-bites', name: dishes[0].name, price: 1050, quantity: 1 }],
  });

  test('a rider accepts a direct API offer; the pickup code is never in the payload', async () => {
    const store = makeStore();
    store.dispatch(login(riderUser));
    api.rider.respondToOffer.mockResolvedValueOnce({ orderId: 'ord-700', order: assigned() });

    const result = await store.dispatch(respondToRiderOffer('offer-9', 'accept'));
    expect(result.ok).toBe(true);
    expect(api.rider.respondToOffer).toHaveBeenCalledWith('offer-9', 'accept');
    expect(store.getState().rider.byUser[riderUser.email].activeDelivery).toMatchObject({ id: 'ord-700', status: 'to-pickup', pickupCode: null, isApi: true });
  });

  test('offer errors are returned with the API message', async () => {
    const store = makeStore();
    store.dispatch(login(riderUser));
    api.rider.respondToOffer.mockRejectedValueOnce(fail('This offer has expired.', 409, 'OFFER_EXPIRED'));
    await expect(store.dispatch(respondToRiderOffer('offer-9', 'accept'))).resolves.toMatchObject({ ok: false, error: 'This offer has expired.' });
  });

  test('the rider enters the pickup code, then delivers with proof metadata only', async () => {
    const store = makeStore();
    store.dispatch(login(riderUser));
    api.rider.respondToOffer.mockResolvedValueOnce({ orderId: 'ord-700', order: assigned() });
    await store.dispatch(respondToRiderOffer('offer-9', 'accept'));
    api.rider.pickup.mockRejectedValueOnce(fail('That pickup code is not correct.', 400, 'INVALID_PICKUP_CODE'));
    await expect(store.dispatch(pickupApiOrder('ord-700', '0000'))).resolves.toMatchObject({ ok: false, error: 'That pickup code is not correct.' });
    expect(store.getState().rider.byUser[riderUser.email].activeDelivery.status).toBe('to-pickup');

    api.rider.pickup.mockResolvedValueOnce({ order: assigned() });
    await store.dispatch(pickupApiOrder('ord-700', '4821'));
    expect(api.rider.pickup).toHaveBeenLastCalledWith('ord-700', '4821');
    expect(store.getState().rider.byUser[riderUser.email].activeDelivery.status).toBe('to-customer');

    api.rider.delivered.mockResolvedValueOnce({ order: assigned() });
    api.rider.status.mockResolvedValue({ rider: { isOnline: true, locationUpdatedAt: new Date().toISOString() } });
    api.rider.orders.mockResolvedValue({ orders: [{ ...assigned(), dbStatus: 'delivered', status: 'Delivered' }] });
    await store.dispatch(completeApiOrder('ord-700'));
    expect(api.rider.delivered).toHaveBeenCalledWith('ord-700', undefined);
    expect(store.getState().rider.byUser[riderUser.email].activeDelivery).toBeNull();
  });

  test('availability changes only after the server confirms', async () => {
    const store = makeStore();
    store.dispatch(login(riderUser));
    const { setRiderAvailability } = require('@foodmind/ui/src/redux/apiThunks');
    api.rider.setOnline.mockRejectedValueOnce(fail('Your rider account is not approved yet.', 403));
    await expect(store.dispatch(setRiderAvailability(true))).resolves.toMatchObject({ ok: false, error: 'Your rider account is not approved yet.' });
    expect(store.getState().rider.byUser[riderUser.email]).toBeUndefined();

    api.rider.setOnline.mockResolvedValueOnce({ rider: { isOnline: true } });
    api.rider.location.mockResolvedValue({});
    await store.dispatch(setRiderAvailability(true));
    expect(store.getState().rider.byUser[riderUser.email].online).toBe(true);
    expect(api.rider.location).toHaveBeenCalledWith(expect.objectContaining({ simulated: true }));
  });

  test('GPS mode asks for location permission first, refuses to go online without it and never sends the demo position', async () => {
    const { configureCoreRedux } = require('@foodmind/core/src/redux/deps');
    const { riderLocationConfig } = require('@foodmind/ui/src/services/location/riderLocation');
    const ensurePermission = jest.fn().mockResolvedValueOnce({ ok: false, error: 'Location permission is needed to go online.' }).mockResolvedValue({ ok: true });
    configureCoreRedux({ riderLocation: { mode: 'gps', ensurePermission } });
    try {
      const store = makeStore();
      store.dispatch(login(riderUser));
      const { setRiderAvailability } = require('@foodmind/ui/src/redux/apiThunks');
      await expect(store.dispatch(setRiderAvailability(true))).resolves.toEqual({ ok: false, error: 'Location permission is needed to go online.' });
      expect(api.rider.setOnline).not.toHaveBeenCalled();

      api.rider.setOnline.mockResolvedValueOnce({ rider: { isOnline: true } });
      await expect(store.dispatch(setRiderAvailability(true))).resolves.toMatchObject({ ok: true, online: true });
      expect(store.getState().rider.byUser[riderUser.email]).toMatchObject({ online: true, locationMode: 'gps' });
      expect(api.rider.location).not.toHaveBeenCalled();
    } finally {
      configureCoreRedux({ riderLocation: riderLocationConfig });
    }
  });

  test('rider sync loads the offer, history and earnings from the API, keeping local ratings', async () => {
    const store = makeStore();
    store.dispatch(login(riderUser));
    api.auth.me.mockResolvedValue({ user: riderUser });
    api.applications.me.mockResolvedValue({ application: null });
    api.rider.status.mockResolvedValue({ rider: { isOnline: true, locationUpdatedAt: new Date().toISOString() } });
    api.rider.currentOffer.mockResolvedValue({ offer: { id: 'o4', orderId: 'ord-12', distanceM: 1500, deliveryFee: 180, restaurant: { name: 'Urban Bites', address: 'Main Blvd' } } });
    api.rider.activeOrder.mockResolvedValue({ order: null });
    api.rider.orders.mockResolvedValue({ orders: [
      { id: 'ord-11', dbStatus: 'delivered', restaurant: 'Urban Bites', customerName: 'Ayesha', address: 'Model Town', deliveryFee: 150, deliveryDistanceM: 3200, deliveredAt: '2026-12-05T10:00:00Z', items: [] },
      { id: 'ord-12', dbStatus: 'preparing', restaurant: 'Urban Bites', deliveryFee: 180, items: [] },
    ] });
    api.rider.earnings.mockResolvedValue({ today: { deliveries: 1, earnings: 150 }, week: { deliveries: 1, earnings: 150 }, previousWeek: { deliveries: 0, earnings: 0 }, daily: [] });
    await store.dispatch(syncRiderData());
    const account = () => store.getState().rider.byUser[riderUser.email];
    expect(account()).toMatchObject({ online: true, locationMode: 'simulation' }); // a rider still online after a reload keeps reporting a position
    expect(account().apiOffer).toMatchObject({ id: 'o4', deliveryFee: 180, distanceKm: '1.5', restaurantName: 'Urban Bites' });
    expect(account().deliveries).toEqual([expect.objectContaining({ id: 'ord-11', earnings: 150, distanceKm: '3.2', status: 'Delivered', isApi: true, completedAt: '2026-12-05T10:00:00Z' })]);
    expect(account().earnings.week.earnings).toBe(150);
    store.dispatch(rateRiderDelivery({ userKey: riderUser.email, deliveryId: 'ord-11', rating: 5 }));
    await store.dispatch(syncRiderData());
    expect(account().deliveries[0].rating).toBe(5);
  });
});

describe('per-user caches', () => {
  test('switching accounts clears addresses, favourites, orders, partner and rider data and the cart attempt', async () => {
    const store = readyStore();
    api.orders.create.mockRejectedValueOnce(fail('Cannot reach FoodMind.', 0));
    await store.dispatch(checkout());
    expect(store.getState().cart.attempt).not.toBeNull();
    store.dispatch(mergeOrders([apiOrderToLocal(serverOrder())]));
    api.account.addFavouriteDish.mockResolvedValue({});
    await store.dispatch(toggleFavouriteDish('creamy-pasta', 'urban-bites'));
    store.dispatch(savePartnerProfile({ userKey: customerUser.email, profile: { name: 'x' } }));
    store.dispatch(saveRiderProfile({ userKey: customerUser.email, profile: { city: 'Lahore' } }));

    store.dispatch(resetUserData());
    const state = store.getState();
    expect(state.orders.items).toEqual([]);
    expect(state.addresses.byUser).toEqual({});
    expect(state.customer.byUser).toEqual({});
    expect(state.partner.byUser).toEqual({});
    expect(state.rider.byUser).toEqual({});
    expect(state.menu.partnerByUser).toEqual({});
    expect(state.cart.attempt).toBeNull();
    expect(state.cart.quote).toBeNull();
  });
});

test('API order items map to string ids and local dish details', () => {
  const order = apiOrderToLocal({
    id: 'ord-9', restaurantId: 'urban-bites', restaurant: 'Urban Bites', status: 'Preparing', partnerStage: 'preparing',
    items: [{ id: '1', menuItemId: 'creamy-pasta', restaurantId: 'urban-bites', name: dishes[0].name, price: 1250, quantity: 2, options: [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200 }] }],
  });
  expect(order.id).toBe('ord-9');
  expect(order.items[0]).toMatchObject({ dishId: dishes[0].id, menuItemId: 'creamy-pasta', restaurantId: 'urban-bites', name: dishes[0].name, symbol: dishes[0].symbol, price: 1250, option: 'Extra Chicken', optionIds: ['extra-chicken'] });
});
