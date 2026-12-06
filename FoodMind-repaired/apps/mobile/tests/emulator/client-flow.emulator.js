// Client data layer against the REAL API on the Auth + Firestore emulators (not part of Jest; uses the same core thunks the apps use).
// Run: firebase emulators:exec --only auth,firestore --project foodmind-d01fc "node apps/mobile/tests/emulator/client-flow.emulator.js" (JDK 21 required).
// Walks customer, partner and rider flows end to end and prints PASS/FAIL lines; the exit code is 1 if anything failed.
const path = require('path');
const root = path.resolve(__dirname, '../../../..');
const { startApi, seedRestaurant, seedItem } = require(root + '/apps/api/test/helpers/emulator-api.js');
const core = require(root + '/packages/core');
const { configureStore } = require(root + '/node_modules/@reduxjs/toolkit');
const slice = name => require(`${root}/packages/core/src/redux/${name}`).reducer;
const cleanup = [];
const t = { after: fn => cleanup.push(fn) };
const ok = (cond, label) => { console.log((cond ? 'PASS ' : 'FAIL ') + label); if (!cond) process.exitCode = 1; };
(async () => {
  const { base, signUp, call } = await startApi(t);
  const store = configureStore({ reducer: { auth: slice('authSlice'), cart: slice('cartSlice'), orders: slice('ordersSlice'), addresses: slice('addressesSlice'), menu: slice('menuSlice'), customer: slice('customerSlice'), partner: slice('partnerSlice'), rider: slice('riderSlice') }, middleware: gdm => gdm({ serializableCheck: true, immutableCheck: false }) });
  let token = null;
  const client = core.createApiClient({ baseUrl: base, getIdToken: async () => token });
  core.configureCoreRedux({ api: client.api, ApiError: client.ApiError, hasApiSession: () => Boolean(token), authService: {} });
  const as = async (user, extra = {}) => { token = user.token; const { user: profile } = await client.api.auth.me(); store.dispatch(core.resetUserData()); store.dispatch(core.login(profile)); return profile; };

  const partner = await signUp('partner'); const rider = await signUp('rider'); const customer = await signUp('customer');
  await seedRestaurant(partner.uid, { id: 'urban-bites', name: 'Urban Bites', location: { lat: 31.4697, lng: 74.2728 } });
  await seedItem('urban-bites', partner.uid, { id: 'creamy-pasta', name: 'Creamy Chicken Pasta', category: 'Pasta', price: 1050, options: [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200, available: true }] });

  // customer
  await as(customer);
  await store.dispatch(core.syncCustomerData());
  ok(store.getState().menu.restaurants.some(r => r.id === 'urban-bites'), 'catalog restaurants loaded');
  ok(core.selectMenuItems(store.getState()).length === 1 && core.selectMenuItems(store.getState())[0].price === 1050, 'menu from API (1 item, 1050)');
  const noLoc = await store.dispatch(core.saveCustomerAddress({ userKey: customer.email, address: { id: 'tmp', label: 'Home', street: 'Fictional Street 1', city: 'Lahore' } }));
  ok(!noLoc.ok && noLoc.code === 'LOCATION_REQUIRED', 'address without coordinates -> LOCATION_REQUIRED: ' + noLoc.error);
  const saved = await store.dispatch(core.saveCustomerAddress({ userKey: customer.email, address: { id: 'tmp', label: 'Home', street: 'Fictional Street 1', city: 'Lahore', isDefault: true, location: { lat: 31.47, lng: 74.28 } } }));
  ok(saved.ok && core.selectDeliveryAddress(store.getState())?.apiId === saved.address.apiId, 'address saved with coordinates');
  store.dispatch(core.addItem(core.makeCartItem(core.dishes.find(d => d.id === 'creamy-pasta'), 2, true)));
  await store.dispatch(core.refreshQuote());
  const totals = core.selectCheckoutTotals(store.getState());
  console.log('totals', JSON.stringify(totals));
  ok(totals.estimated === false && totals.subtotal === 2 * 1250, 'server quote: subtotal 2 x (1050+200)');
  const order = await store.dispatch(core.checkout({}));
  ok(order.ok && typeof order.orderId === 'string', 'checkout placed: ' + (order.orderId || order.error));
  ok(store.getState().orders.items[0]?.items[0]?.optionIds?.[0] === 'extra-chicken' && store.getState().cart.items.length === 0, 'order has add-on id, cart cleared');
  const orderId = order.orderId;

  // rider online first (so ready dispatches an offer)
  await as(rider);
  for (const kind of ['nationalId', 'drivingLicense', 'vehicleRegistration', 'profilePhoto']) store.dispatch(core.saveRiderDocument({ userKey: rider.email, kind, document: { name: kind, uri: 'blob:x' } }));
  store.dispatch(core.saveRiderProfile({ userKey: rider.email, profile: { fullName: 'Rida', phone: '03001234567', city: 'Lahore', vehicle: 'Motorbike', vehicleRegistration: 'LEB-1' } }));
  const applied = await store.dispatch(core.submitRiderApplication());
  ok(applied.ok && core.selectRiderApplication(store.getState()).status === 'Under review', 'rider application submitted');
  const approved = await store.dispatch(core.simulateRiderApproval());
  ok(approved.ok && core.selectRiderApplication(store.getState()).status === 'Approved' && store.getState().auth.user.approvalStatus === 'approved', 'rider simulated approval -> Approved');
  const online = await store.dispatch(core.setRiderAvailability(true));
  ok(online.ok && store.getState().rider.byUser[rider.email].online === true, 'rider online');

  // partner
  await as(partner);
  await store.dispatch(core.syncPartnerData());
  ok(store.getState().orders.items.some(o => o.id === orderId), 'partner sees the order');
  ok(core.selectPartnerAccount(store.getState()).store?.name === 'Urban Bites', 'partner restaurant loaded');
  ok(core.selectMenuItems(store.getState()).length === 1, 'partner menu loaded');
  const accepted = await store.dispatch(core.transitionPartnerOrder({ id: orderId, stage: 'preparing', prepMinutes: 15 }));
  ok(accepted.ok, 'partner accepts');
  const ready = await store.dispatch(core.transitionPartnerOrder({ id: orderId, stage: 'ready' }));
  ok(ready.ok, 'partner ready');
  const created = await store.dispatch(core.savePartnerMenuItem({ name: 'Karahi', category: 'Desi', price: 1800, description: 'Hot' }));
  ok(created.ok && core.selectMenuItems(store.getState()).length === 2, 'partner menu create');
  const fav = await store.dispatch(core.setPartnerAvailability(false));
  ok(fav.ok && core.selectPartnerAccount(store.getState()).online === false, 'partner availability');
  await store.dispatch(core.setPartnerAvailability(true));

  // customer tracking
  await as(customer);
  await store.dispatch(core.syncCustomerData());
  const tracked = await store.dispatch(core.refreshOrderTracking(orderId));
  ok(tracked && tracked.eta === null && tracked.routeUnavailable?.message, 'tracking: routeUnavailable ' + (tracked?.routeUnavailable?.message || ''));
  const noRevYet = await store.dispatch(core.saveApiReview(orderId, { restaurantRating: 5 }));
  ok(!noRevYet.ok, 'review before delivery refused: ' + noRevYet.error);

  // rider flow
  await as(rider);
  await store.dispatch(core.syncRiderData());
  const offer = store.getState().rider.byUser[rider.email].apiOffer;
  ok(offer && offer.deliveryFee != null, 'rider got an offer: ' + JSON.stringify(offer)?.slice(0, 120));
  const acceptedOffer = await store.dispatch(core.respondToRiderOffer(offer.id, 'accept'));
  ok(acceptedOffer.ok && acceptedOffer.delivery?.id === orderId, 'rider accepted offer');
  const wrong = await store.dispatch(core.pickupApiOrder(orderId, '0000'));
  ok(!wrong.ok, 'wrong pickup code refused: ' + wrong.error);
  await as(partner); await store.dispatch(core.syncPartnerData());
  const code = store.getState().orders.items.find(o => o.id === orderId)?.pickupCode;
  ok(/^\d{4}$/.test(code || ''), 'partner sees pickup code ' + code);
  await as(rider); await store.dispatch(core.syncRiderData());
  const picked = await store.dispatch(core.pickupApiOrder(orderId, code));
  ok(picked.ok && store.getState().rider.byUser[rider.email].activeDelivery.status === 'to-customer', 'pickup with code');
  const delivered = await store.dispatch(core.completeApiOrder(orderId));
  ok(delivered.ok, 'delivered');
  await store.dispatch(core.syncRiderData());
  ok(store.getState().rider.byUser[rider.email].deliveries.length === 1 && store.getState().rider.byUser[rider.email].earnings?.today?.deliveries === 1, 'rider history + earnings');

  // customer review + cancel rules
  await as(customer); await store.dispatch(core.syncCustomerData());
  const rev = await store.dispatch(core.saveApiReview(orderId, { restaurantRating: 5, comment: 'Great' }));
  ok(rev.ok && store.getState().orders.items.find(o => o.id === orderId).review.comment === 'Great', 'review created');
  const rev2 = await store.dispatch(core.saveApiReview(orderId, { restaurantRating: 4, comment: 'Fine' }, { edit: true }));
  ok(rev2.ok && store.getState().orders.items.find(o => o.id === orderId).review.restaurantRating === 4, 'review edited');
  const rewards = core.selectRewards(store.getState());
  console.log('rewards', JSON.stringify(rewards));
  const fav2 = await store.dispatch(core.toggleFavouriteDish('creamy-pasta', 'urban-bites'));
  ok(fav2.ok && core.selectIsFavorite(store.getState(), 'creamy-pasta'), 'favourite added');
  const prof = await store.dispatch(core.updateAccountProfile({ name: 'Renamed Customer', phone: '03001234567' }));
  ok(prof.ok && store.getState().auth.user.name === 'Renamed Customer', 'profile updated');
  const set = await store.dispatch(core.saveCustomerSettings({ notificationsEnabled: false }));
  ok(set.ok, 'settings saved');
  // second order, cancel
  store.dispatch(core.addItem(core.makeCartItem(core.dishes.find(d => d.id === 'creamy-pasta'), 1)));
  const second = await store.dispatch(core.checkout({ note: 'Leave at doorstep' }));
  ok(second.ok, 'second order');
  const cancelled = await store.dispatch(core.cancelMyOrder(second.orderId));
  ok(cancelled.ok && store.getState().orders.items.find(o => o.id === second.orderId).status === 'Cancelled', 'cancel');
  // approval for new partner
  const nadia = await signUp('partner', 'Nadia');
  await as(nadia);
  store.dispatch(core.savePartnerProfile({ userKey: nadia.email, profile: { name: 'Nadia Kitchen', ownerName: 'Nadia', email: nadia.email, phone: '0300 1234567', address: 'Johar Town, Lahore', cuisines: ['Desi'], description: 'Home food' } }));
  for (const kind of ['license', 'cnic', 'logo']) store.dispatch(core.savePartnerDocument({ userKey: nadia.email, kind, document: { name: kind, uri: 'blob:x' } }));
  const noLocation = await store.dispatch(core.submitPartnerApplication());
  ok(!noLocation.ok && noLocation.code === 'LOCATION_REQUIRED', 'partner application w/o location -> LOCATION_REQUIRED');
  store.dispatch(core.savePartnerProfile({ userKey: nadia.email, profile: { location: { lat: 31.4697, lng: 74.2728 } } }));
  const submitted = await store.dispatch(core.submitPartnerApplication());
  ok(submitted.ok && core.selectPartnerApplication(store.getState()).status === 'Pending approval', 'partner application submitted');
  const sim = await store.dispatch(core.simulatePartnerApproval());
  ok(sim.ok && core.selectPartnerApplication(store.getState()).status === 'Approved' && core.selectPartnerAccount(store.getState()).store?.name === 'Nadia Kitchen', 'partner simulated approval -> portal data');
  ok(JSON.stringify(store.getState()).length > 0, 'state serializable');
  for (const fn of cleanup) await fn();
})().catch(error => { console.error('SCRIPT ERROR', error); process.exitCode = 1; });
