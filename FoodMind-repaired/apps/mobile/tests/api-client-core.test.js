const { createApiClient } = require('@foodmind/core');

test('core createApiClient builds requests with injected base URL and ID token', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  const client = createApiClient({
    baseUrl: 'http://example.test/api/v1',
    getIdToken: async () => 'token-1',
    fetchImpl,
  });
  await client.api.orders.list();
  expect(calls[0].url).toBe('http://example.test/api/v1/orders');
  expect(calls[0].options.headers.Authorization).toBe('Bearer token-1');
});

test('a token failure from the SDK is reported as network (status 0) or an expired session (401)', async () => {
  const fetchImpl = jest.fn();
  const offline = createApiClient({ baseUrl: 'http://x/api', fetchImpl, getIdToken: async () => { throw Object.assign(new Error('x'), { code: 'auth/network-request-failed' }); } });
  await expect(offline.api.orders.list()).rejects.toMatchObject({ name: 'ApiError', status: 0 });
  const expired = createApiClient({ baseUrl: 'http://x/api', fetchImpl, getIdToken: async () => { throw new Error('revoked'); } });
  await expect(expired.api.orders.list()).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
  expect(fetchImpl).not.toHaveBeenCalled();
});

test('checkout sends the attempt id as the Idempotency-Key header and in the body; reviews are edited with PUT', async () => {
  const calls = [];
  const client = createApiClient({ baseUrl: 'http://x/api/v1', getIdToken: async () => 't', fetchImpl: async (url, options) => { calls.push({ url, options }); return { ok: true, status: 200, json: async () => ({}) }; } });
  await client.api.orders.create({ restaurantId: 'urban-bites', addressId: 'a1', items: [], checkoutAttemptId: 'attempt-0123456789abcdef' });
  expect(calls[0].options.headers['Idempotency-Key']).toBe('attempt-0123456789abcdef');
  expect(JSON.parse(calls[0].options.body).checkoutAttemptId).toBe('attempt-0123456789abcdef');
  await client.api.orders.editReview('ord 1', { restaurantRating: 4 });
  expect(calls[1]).toMatchObject({ url: 'http://x/api/v1/orders/ord%201/review', options: { method: 'PUT' } });
  await client.api.orders.quote({ restaurantId: 'urban-bites', items: [] });
  expect(calls[2].url).toBe('http://x/api/v1/orders/quote');
});

test('catalog, account, application and partner menu calls use the Firestore API paths with string ids', async () => {
  const calls = [];
  const client = createApiClient({ baseUrl: 'http://x/api/v1', getIdToken: async () => 't', fetchImpl: async (url, options) => { calls.push([options.method, url.replace('http://x/api/v1', ''), options.body && JSON.parse(options.body)]); return { ok: true, status: 200, json: async () => ({}) }; } });
  const { api } = client;
  await api.catalog.restaurants(); await api.catalog.menu('urban-bites');
  await api.account.addFavouriteDish('urban-bites', 'creamy-pasta'); await api.account.removeFavouriteDish('urban-bites', 'creamy-pasta');
  await api.account.updateProfile({ name: 'N' }); await api.account.updateSettings({ notificationsEnabled: false });
  await api.applications.submit({ vehicle: 'Motorbike' }); await api.applications.me(); await api.applications.demoApprove();
  await api.partner.menu(); await api.partner.createMenuItem({ name: 'x' }); await api.partner.setMenuItemAvailability('d1', false); await api.partner.archiveMenuItem('d1'); await api.partner.reorderMenu(['d2', 'd1']); await api.partner.updateRestaurant({ name: 'S' });
  expect(calls).toEqual([
    ['GET', '/restaurants', undefined], ['GET', '/restaurants/urban-bites/menu', undefined],
    ['PUT', '/account/favourites/dishes/urban-bites/creamy-pasta', undefined], ['DELETE', '/account/favourites/dishes/urban-bites/creamy-pasta', undefined],
    ['PATCH', '/account/profile', { name: 'N' }], ['PATCH', '/account/settings', { notificationsEnabled: false }],
    ['POST', '/applications', { vehicle: 'Motorbike' }], ['GET', '/applications/me', undefined], ['POST', '/applications/demo-approve', undefined],
    ['GET', '/partner/menu', undefined], ['POST', '/partner/menu', { name: 'x' }], ['PATCH', '/partner/menu/d1/availability', { available: false }], ['DELETE', '/partner/menu/d1', undefined],
    ['PUT', '/partner/menu/order', { itemIds: ['d2', 'd1'] }], ['PATCH', '/partner/restaurant', { name: 'S' }],
  ]);
});