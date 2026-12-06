import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import useSupportTickets from '@foodmind/ui/src/hooks/useSupportTickets';
import { api } from '@foodmind/ui/src/services/api';

jest.mock('@foodmind/ui/src/services/api', () => ({
  api: { support: { tickets: jest.fn(), createTicket: jest.fn() } },
}));

function render(user) {
  const store = configureStore({ reducer: { auth: (state = { user }) => state } });
  const seen = {};
  function Probe() { Object.assign(seen, useSupportTickets()); return null; }
  let renderer;
  act(() => { renderer = TestRenderer.create(<Provider store={store}><Probe /></Provider>); });
  return { seen, renderer };
}
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => jest.resetAllMocks());

test('loads the user\'s tickets from the API and prepends a newly sent one', async () => {
  api.support.tickets.mockResolvedValue({ tickets: [{ id: 't1', reference: 'SUP-AAAAAA', subject: 'Old' }] });
  const { seen } = render({ id: 'uid-1' });
  await flush();
  expect(seen.tickets.map(ticket => ticket.id)).toEqual(['t1']);

  api.support.createTicket.mockResolvedValue({ ticket: { id: 't2', reference: 'SUP-BBBBBB', subject: 'New' } });
  let result;
  await act(async () => { result = await seen.submit({ subject: 'New', details: 'Something went wrong here.', orderId: 'o1' }); });
  expect(api.support.createTicket).toHaveBeenCalledWith({ subject: 'New', details: 'Something went wrong here.', orderId: 'o1' });
  expect(result).toMatchObject({ ok: true, ticket: { reference: 'SUP-BBBBBB' } });
  expect(seen.tickets.map(ticket => ticket.id)).toEqual(['t2', 't1']);
});

test('a failed send returns the server message and keeps the list', async () => {
  api.support.tickets.mockResolvedValue({ tickets: [] });
  const { seen } = render({ id: 'uid-1' });
  await flush();
  api.support.createTicket.mockRejectedValue(new Error('Please check the details and try again.'));
  let result;
  await act(async () => { result = await seen.submit({ subject: 'x', details: 'short' }); });
  expect(result).toEqual({ ok: false, error: 'Please check the details and try again.' });
  expect(api.support.createTicket).toHaveBeenCalledWith({ subject: 'x', details: 'short' });
  expect(seen.tickets).toEqual([]);
});

test('nothing is requested when nobody is signed in', async () => {
  render(null);
  await flush();
  expect(api.support.tickets).not.toHaveBeenCalled();
});
