// Not a Jest test (needs the Firestore emulator and JDK 21+). Runs the realtime named queries against firestore.rules:
//   npx firebase emulators:exec --only firestore --project demo-foodmind-p6 "node apps/mobile/tests/realtime-rules.emulator.js"
// The emulator does not enforce composite indexes, so this checks rule compatibility only.
const { createRequire } = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const repo = path.resolve(__dirname, '../../..');
const req = createRequire(path.join(repo, 'package.json'));
const { initializeTestEnvironment, assertSucceeds, assertFails } = req('@firebase/rules-unit-testing');
const sdk = req('firebase/firestore');
const { realtimeQueries } = req('@foodmind/core/src/services/realtime/queries');

const [HOST, PORT] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');

function buildQuery(db, spec) {
  const base = spec.group ? sdk.collectionGroup(db, spec.path) : sdk.collection(db, spec.path);
  const parts = [
    ...(spec.where || []).map(({ field, op, value }) => sdk.where(field === '__name__' ? sdk.documentId() : field, op, value)),
    ...(spec.orderBy || []).map(({ field, direction }) => sdk.orderBy(field, direction || 'asc')),
    ...(spec.limit ? [sdk.limit(spec.limit)] : []),
  ];
  return parts.length ? sdk.query(base, ...parts) : base;
}

const users = {
  customer: { id: 'cust-1', role: 'customer' },
  partner: { id: 'partner-1', role: 'partner' },
  rider: { id: 'rider-1', role: 'rider' },
};

(async () => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-foodmind-p6',
    firestore: { host: HOST, port: Number(PORT), rules: fs.readFileSync(path.join(repo, 'firestore.rules'), 'utf8') },
  });
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const order = (id, extra = {}) => sdk.setDoc(sdk.doc(db, `orders/${id}`), { customerId: 'cust-1', partnerId: 'partner-1', riderId: null, restaurantId: 'rest-1', status: 'placed', createdAt: new Date(), updatedAt: new Date(), ...extra });
    await order('o1');
    await order('o2', { riderId: 'rider-1', status: 'picked_up' });
    await order('o3', { customerId: 'cust-2' });
    await sdk.setDoc(sdk.doc(db, 'deliveryLocations/o2'), { orderId: 'o2', customerId: 'cust-1', partnerId: 'partner-1', riderId: 'rider-1', lat: 31.5, lng: 74.3, updatedAt: new Date() });
    await sdk.setDoc(sdk.doc(db, 'deliveryOffers/o1_rider-1'), { orderId: 'o1', riderId: 'rider-1', status: 'pending', expiresAt: new Date(Date.now() + 60000) });
    await sdk.setDoc(sdk.doc(db, 'deliveryOffers/o9_rider-2'), { orderId: 'o9', riderId: 'rider-2', status: 'pending', expiresAt: new Date(Date.now() + 60000) });
    await sdk.setDoc(sdk.doc(db, 'restaurants/rest-1'), { name: 'A', ownerId: 'partner-1', status: 'active' });
    await sdk.setDoc(sdk.doc(db, 'restaurants/rest-hidden'), { name: 'H', ownerId: 'partner-1', status: 'paused' });
    await sdk.setDoc(sdk.doc(db, 'restaurants/rest-1/menuItems/d1'), { name: 'D', ownerId: 'partner-1', restaurantId: 'rest-1', status: 'active' });
    await sdk.setDoc(sdk.doc(db, 'restaurants/rest-1/menuItems/d2'), { name: 'Old', ownerId: 'partner-1', restaurantId: 'rest-1', status: 'archived' });
  });

  const as = u => env.authenticatedContext(u.id, { role: u.role }).firestore();
  const run = async (label, db, descriptor, expectIds) => {
    const snap = await assertSucceeds(sdk.getDocs(buildQuery(db, descriptor.spec)));
    const ids = snap.docs.map(doc => doc.id).sort();
    const ok = !expectIds || JSON.stringify(ids) === JSON.stringify([...expectIds].sort());
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} -> [${ids.join(', ')}]`);
    if (!ok) process.exitCode = 1;
  };
  const denied = async (label, db, target) => {
    await assertFails(sdk.getDocs(buildQuery(db, target.spec || target)));
    console.log(`OK   denied: ${label}`);
  };

  // `select` descriptors (order / deliveryLocation) list the participant's own documents and pick one on the client.
  const runSelected = async (label, db, descriptor, expectIds) => {
    const snap = await assertSucceeds(sdk.getDocs(buildQuery(db, descriptor.spec)));
    const ids = descriptor.select(descriptor.map(snap.docs.map(doc => ({ id: doc.id, data: doc.data() })))).map(item => item.id || item.orderId).sort();
    const ok = JSON.stringify(ids) === JSON.stringify([...expectIds].sort());
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} -> [${ids.join(', ')}]`);
    if (!ok) process.exitCode = 1;
  };

  const customer = as(users.customer);
  await run('customerOrders', customer, realtimeQueries.customerOrders(users.customer), ['o1', 'o2']);
  await runSelected('customer order(existing)', customer, realtimeQueries.order(users.customer, 'o1'), ['o1']);
  await runSelected('customer order(missing)', customer, realtimeQueries.order(users.customer, 'nope'), []);
  await runSelected('customer order(foreign o3)', customer, realtimeQueries.order(users.customer, 'o3'), []);
  await run('customer deliveryLocations list', customer, realtimeQueries.deliveryLocations(users.customer), ['o2']);
  await runSelected('customer deliveryLocation(present o2)', customer, realtimeQueries.deliveryLocation(users.customer, 'o2'), ['o2']);
  await runSelected('customer deliveryLocation(missing o1)', customer, realtimeQueries.deliveryLocation(users.customer, 'o1'), []);

  const partner = as(users.partner);
  await run('partnerOrders', partner, realtimeQueries.partnerOrders(users.partner), ['o1', 'o2', 'o3']);
  await run('partnerRestaurants (incl. paused)', partner, realtimeQueries.partnerRestaurants(users.partner), ['rest-1', 'rest-hidden']);
  await run('partnerMenu (incl. archived)', partner, realtimeQueries.partnerMenu(users.partner, 'rest-1'), ['d1', 'd2']);
  await runSelected('partner order(existing o2)', partner, realtimeQueries.order(users.partner, 'o2'), ['o2']);
  await runSelected('partner order(missing)', partner, realtimeQueries.order(users.partner, 'nope'), []);
  await runSelected('partner deliveryLocation(present o2)', partner, realtimeQueries.deliveryLocation(users.partner, 'o2'), ['o2']);
  await runSelected('partner deliveryLocation(missing o1)', partner, realtimeQueries.deliveryLocation(users.partner, 'o1'), []);

  const rider = as(users.rider);
  await run('riderOrders', rider, realtimeQueries.riderOrders(users.rider), ['o2']);
  await run('riderActiveOrders', rider, realtimeQueries.riderActiveOrders(users.rider), ['o2']);
  await run('riderOffers', rider, realtimeQueries.riderOffers(users.rider), ['o1_rider-1']);
  await runSelected('rider order(existing o2)', rider, realtimeQueries.order(users.rider, 'o2'), ['o2']);
  await runSelected('rider order(unassigned o1)', rider, realtimeQueries.order(users.rider, 'o1'), []);
  await runSelected('rider order(missing)', rider, realtimeQueries.order(users.rider, 'nope'), []);
  await runSelected('rider deliveryLocation(present o2)', rider, realtimeQueries.deliveryLocation(users.rider, 'o2'), ['o2']);
  await runSelected('rider deliveryLocation(missing o1)', rider, realtimeQueries.deliveryLocation(users.rider, 'o1'), []);

  // Non-participants: their own scoped lists succeed but are empty for someone else's order; filters for someone else are denied.
  const otherCustomer = { id: 'cust-2', role: 'customer' };
  const otherRider = { id: 'rider-2', role: 'rider' };
  const otherPartner = { id: 'partner-2', role: 'partner' };
  await runSelected('other customer order(o2)', as(otherCustomer), realtimeQueries.order(otherCustomer, 'o2'), []);
  await runSelected('other customer deliveryLocation(o2)', as(otherCustomer), realtimeQueries.deliveryLocation(otherCustomer, 'o2'), []);
  await runSelected('other rider order(o2)', as(otherRider), realtimeQueries.order(otherRider, 'o2'), []);
  await runSelected('other rider deliveryLocation(o2)', as(otherRider), realtimeQueries.deliveryLocation(otherRider, 'o2'), []);
  await runSelected('other partner order(o2)', as(otherPartner), realtimeQueries.order(otherPartner, 'o2'), []);
  await runSelected('other partner deliveryLocation(o2)', as(otherPartner), realtimeQueries.deliveryLocation(otherPartner, 'o2'), []);
  await denied('other customer listing cust-1 deliveryLocations', as(otherCustomer), realtimeQueries.deliveryLocations(users.customer));
  await denied('other rider listing rider-1 deliveryLocations', as(otherRider), realtimeQueries.deliveryLocations(users.rider));
  await denied('customer listing deliveryLocations by partnerId', customer, { path: 'deliveryLocations', where: [{ field: 'partnerId', op: '==', value: 'partner-1' }] });
  await denied('signed-out deliveryLocations', env.unauthenticatedContext().firestore(), realtimeQueries.deliveryLocations(users.customer));
  await denied('unfiltered deliveryLocations', customer, { path: 'deliveryLocations' });
  for (const who of [env.unauthenticatedContext().firestore(), customer]) {
    await run('activeRestaurants', who, realtimeQueries.activeRestaurants(), ['rest-1']);
    await run('restaurantMenu', who, realtimeQueries.restaurantMenu('rest-1'), ['d1']);
  }

  // Cross-role / cross-user attempts must be rejected by the rules.
  await denied('customer reading riderOffers', customer, realtimeQueries.riderOffers(users.rider));
  await denied('customer querying partner orders', customer, realtimeQueries.partnerOrders(users.partner));
  await denied('customer listing another uid', customer, realtimeQueries.customerOrders({ id: 'cust-2', role: 'customer' }));
  await denied('rider using customer filter', rider, realtimeQueries.customerOrders(users.customer));
  await denied('signed-out orders', env.unauthenticatedContext().firestore(), realtimeQueries.customerOrders(users.customer).spec);
  await denied('customer reading every restaurant', customer, { path: 'restaurants' });

  await env.cleanup();
})().catch(error => { console.error('FAILED', error); process.exit(1); });
