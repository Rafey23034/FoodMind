import { ApiError, api, apiRequest, hasApiSession, orderMapSource, setTokenProvider } from '@foodmind/ui/src/services/api';

const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => {
  setTokenProvider({});
  global.fetch = jest.fn();
});

test('requests carry the current Firebase ID token', async () => {
  const getIdToken = jest.fn(async () => 'id-token-1');
  setTokenProvider({ getIdToken });
  global.fetch.mockResolvedValueOnce(reply(200, { user: { email: 'demo@food.com' } }));

  await expect(api.auth.me()).resolves.toEqual({ user: { email: 'demo@food.com' } });
  const [url, options] = global.fetch.mock.calls[0];
  expect(url).toContain('/api/v1/auth/me');
  expect(options.headers.Authorization).toBe('Bearer id-token-1');
  expect(getIdToken).toHaveBeenCalledWith(false);
});

test('profile creation posts the chosen role with the token', async () => {
  setTokenProvider({ getIdToken: async () => 'new-user-token' });
  global.fetch.mockResolvedValueOnce(reply(201, { user: { id: 'uid-1', role: 'rider' } }));

  await api.auth.createProfile({ name: 'Rida', role: 'rider' });
  const [url, options] = global.fetch.mock.calls[0];
  expect(url).toContain('/api/v1/auth/profile');
  expect(options.method).toBe('POST');
  expect(options.headers.Authorization).toBe('Bearer new-user-token');
  expect(JSON.parse(options.body)).toEqual({ name: 'Rida', role: 'rider' });
});

test('a 401 forces one token refresh and retries once', async () => {
  const getIdToken = jest.fn(async force => (force ? 'fresh' : 'stale'));
  setTokenProvider({ getIdToken });
  global.fetch
    .mockResolvedValueOnce(reply(401, { error: 'expired', code: 'UNAUTHENTICATED' }))
    .mockResolvedValueOnce(reply(200, { orders: [] }));

  await expect(api.orders.list()).resolves.toEqual({ orders: [] });
  expect(getIdToken.mock.calls).toEqual([[false], [true]]);
  expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer stale');
  expect(global.fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer fresh');
});

test('a second 401 is surfaced with its code instead of looping', async () => {
  setTokenProvider({ getIdToken: async () => 'token' });
  global.fetch.mockResolvedValue(reply(401, { error: 'bad token', code: 'UNAUTHENTICATED' }));

  const error = await api.orders.list().catch(value => value);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

test('a missing profile reports PROFILE_REQUIRED', async () => {
  setTokenProvider({ getIdToken: async () => 'token' });
  global.fetch.mockResolvedValueOnce(reply(404, { error: 'Profile required', code: 'PROFILE_REQUIRED' }));
  await expect(api.auth.me()).rejects.toMatchObject({ status: 404, code: 'PROFILE_REQUIRED' });
});

test('a network failure has status 0 so callers can tell it from a rejection', async () => {
  global.fetch.mockRejectedValueOnce(new Error('offline'));
  const error = await apiRequest('/orders').catch(value => value);
  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(0);
});

test('order maps load from the API with the latest ID token, and not without a session', () => {
  expect(orderMapSource('42')).toBeNull();
  setTokenProvider({ getCachedIdToken: () => 'id-token-9', hasUser: () => true });
  const source = orderMapSource('42', 'picked_up', { width: 400, height: 200 });
  expect(source.uri).toMatch(/\/api\/v1\/maps\/orders\/42\?width=400&height=200&v=picked_up$/);
  expect(source.headers).toEqual({ Authorization: 'Bearer id-token-9' });
  expect(orderMapSource(null)).toBeNull();
  expect(hasApiSession()).toBe(true);
});

test('the API client has no custom login, register or refresh endpoints', () => {
  expect(Object.keys(api.auth).sort()).toEqual(['createProfile', 'me']);
});
