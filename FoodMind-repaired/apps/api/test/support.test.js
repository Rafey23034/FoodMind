const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { EMULATOR_SKIP, startApi, signUp, seedVenue, checkoutBody } = require('./helpers/order-emulator');

// Support tickets against the Auth + Firestore emulators.
describe('support tickets (emulators)', { skip: EMULATOR_SKIP }, () => {
  const post = (call, user, body) => call('/support/tickets', { method: 'POST', token: user.token, body });

  it('needs a signed-in user and validates the report', async t => {
    const call = await startApi(t);
    const customer = await signUp(call, 'customer', 'Sam Support');
    assert.equal((await call('/support/tickets')).status, 401);
    assert.equal((await call('/support/tickets', { method: 'POST', body: {} })).status, 401);
    for (const body of [{}, { subject: '', details: 'long enough details' }, { subject: 'Late', details: 'short' }, { subject: 'x'.repeat(121), details: 'long enough details' }]) {
      assert.equal((await post(call, customer, body)).status, 400, JSON.stringify(body));
    }
  });

  it('stores a ticket for its author only and lists it back newest first', async t => {
    const call = await startApi(t);
    const customer = await signUp(call, 'customer', 'Sam Support');
    const rider = await signUp(call, 'rider', 'Rita Rider');
    const first = await post(call, customer, { subject: 'Cold food', details: 'The food arrived cold and late.' });
    assert.equal(first.status, 201);
    assert.equal(first.json.ticket.status, 'open');
    assert.match(first.json.ticket.reference, /^SUP-[A-Z0-9]{6}$/);
    assert.equal(first.json.ticket.orderId, null);
    await post(call, customer, { subject: 'Wrong item', details: 'I received a different dish from what I ordered.' });

    const mine = (await call('/support/tickets', { token: customer.token })).json.tickets;
    assert.deepEqual(mine.map(ticket => ticket.subject), ['Wrong item', 'Cold food']);
    assert.deepEqual((await call('/support/tickets', { token: rider.token })).json.tickets, [], 'another account sees none of them');

    const riderTicket = await post(call, rider, { subject: 'App issue', details: 'The map did not load for my delivery.' });
    assert.equal(riderTicket.status, 201, 'riders can report too');
  });

  it('links a ticket to an order only for a participant of that order', async t => {
    const call = await startApi(t);
    const customer = await signUp(call, 'customer', 'Sam Support');
    const partner = await signUp(call, 'partner', 'Pat Partner');
    const stranger = await signUp(call, 'customer', 'Stan Stranger');
    const w = await seedVenue({ partner, customer });
    const order = (await call('/orders', { method: 'POST', token: customer.token, body: checkoutBody(w) })).json.order;

    const linked = await post(call, customer, { subject: 'Order problem', details: 'Something is wrong with this order.', orderId: order.id });
    assert.equal(linked.status, 201);
    assert.equal(linked.json.ticket.orderId, order.id);
    assert.equal((await post(call, stranger, { subject: 'Not mine', details: 'Trying to attach to another order.', orderId: order.id })).status, 403);
    assert.equal((await post(call, customer, { subject: 'Missing', details: 'This order does not exist at all.', orderId: 'nope' })).status, 404);
  });
});
