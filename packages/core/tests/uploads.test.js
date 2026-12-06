const test = require('node:test');
const assert = require('node:assert/strict');
const { createApiClient } = require('../src/services/apiClient');

test('web image uploads send a multipart File body with authorization and no manual boundary', async () => {
  const file = new Blob(['image bytes'], { type: 'image/png' });
  const { api } = createApiClient({
    baseUrl: 'https://api.foodmind.test/api/v1', getIdToken: async () => 'rider-token',
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.foodmind.test/api/v1/uploads/images?kind=proof');
      assert.equal(options.method, 'POST');
      assert.deepEqual(options.headers, { Authorization: 'Bearer rider-token' });
      const image = options.body.get('image');
      assert.equal(image.type, 'image/png');
      assert.equal(await image.text(), 'image bytes');
      return Response.json({ image: { url: 'saved' } }, { status: 201 });
    },
  });
  assert.deepEqual(await api.uploads.image('proof', file), { image: { url: 'saved' } });
});

test('proof viewers only send Firebase credentials to the configured API', async () => {
  const calls = [];
  const { proofObjectUrl, proofSource } = createApiClient({
    baseUrl: 'https://api.foodmind.test/api/v1', getCachedIdToken: () => 'token',
    getIdToken: async force => force ? 'fresh' : 'token',
    fetchImpl: async (url, options) => {
      calls.push([url, options.headers.Authorization, options.redirect]);
      return options.headers.Authorization === 'Bearer fresh'
        ? new Response(new Blob(['proof'], { type: 'image/png' })) : new Response(null, { status: 401 });
    },
  });
  assert.equal(proofSource('https://external.test/proof.png'), null);
  assert.equal(await proofObjectUrl('https://external.test/proof.png'), null);
  assert.deepEqual(calls, []);
  const path = `/api/v1/uploads/proof/${'a'.repeat(32)}.png`;
  const expected = `https://api.foodmind.test${path}`;
  const stored = `https://other.test${path}`;
  assert.equal(proofSource(stored).uri, expected);
  const objectUrl = await proofObjectUrl(stored);
  try {
    assert.equal(await (await fetch(objectUrl)).text(), 'proof');
    assert.deepEqual(calls, [[expected, 'Bearer token', 'error'], [expected, 'Bearer fresh', 'error']]);
  } finally { URL.revokeObjectURL(objectUrl); }
});
