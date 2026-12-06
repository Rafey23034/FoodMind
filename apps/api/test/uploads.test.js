const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

// The upload folder and size limit are read when the app is loaded, so set them first.
const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'foodmind-uploads-'));
process.env.UPLOAD_DIR = uploadDir;
process.env.UPLOAD_MAX_BYTES = String(4096);

const app = require('../src/app');
const { installFakeAuth } = require('./helpers/fake-auth');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(24, 2)]);

let server;
let base;
let tokenFor;
const tokens = {};

before(async t => {
  tokenFor = installFakeAuth(t);
  tokens.customer = tokenFor({ id: 1, role: 'customer' });
  tokens.partner = tokenFor({ id: 2, role: 'partner' });
  tokens.rider = tokenFor({ id: 3, role: 'rider' });
  tokens.otherRider = tokenFor({ id: 4, role: 'rider' });
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(uploadDir, { recursive: true, force: true });
});

const filesOnDisk = () => fs.readdirSync(uploadDir, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());

async function upload({ token, kind = 'menu', parts = [{ field: 'image', data: PNG, type: 'image/png', name: 'dish.png' }], query } = {}) {
  const form = new FormData();
  for (const part of parts) form.append(part.field, new Blob([part.data], { type: part.type }), part.name);
  const search = query ?? (kind ? `?kind=${kind}` : '');
  const response = await fetch(`${base}/api/v1/uploads/images${search}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  let json = null;
  try { json = await response.json(); } catch { /* not JSON */ }
  return { status: response.status, json };
}

test('an upload needs a signed-in user', async () => {
  assert.equal((await upload({})).status, 401);
  assert.equal(filesOnDisk().length, 0);
});

test('each kind is limited to the roles that need it, checked before any bytes are stored', async () => {
  assert.equal((await upload({ token: tokens.customer, kind: 'proof' })).status, 403);
  assert.equal((await upload({ token: tokens.customer, kind: 'menu' })).status, 403);
  assert.equal((await upload({ token: tokens.partner, kind: 'proof' })).status, 403);
  assert.equal((await upload({ token: tokens.rider, kind: 'menu' })).status, 403);
  for (const query of ['', '?kind=', '?kind=documents', '?kind=../etc']) {
    const result = await upload({ token: tokens.partner, query });
    assert.equal(result.status, 400, query);
    assert.equal(result.json.code, 'INVALID_UPLOAD_KIND', query);
  }
  assert.equal(filesOnDisk().length, 0);
});

test('stores an image under a random name and serves it back unchanged', async () => {
  const result = await upload({ token: tokens.partner, kind: 'menu' });
  assert.equal(result.status, 201);
  const { image } = result.json;
  assert.equal(image.kind, 'menu');
  assert.equal(image.contentType, 'image/png');
  assert.equal(image.size, PNG.length);
  assert.match(image.path, /^\/uploads\/menu\/[0-9a-f]{32}\.png$/);
  assert.equal(image.url, `${base}${image.path}`);
  assert.equal(filesOnDisk().length, 1);

  const served = await fetch(image.url);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), PNG);
});

test('riders can upload delivery proof and every role can upload an avatar', async () => {
  const proof = await upload({ token: tokens.rider, kind: 'proof', parts: [{ field: 'image', data: JPEG, type: 'image/jpeg', name: 'proof.jpeg' }] });
  assert.equal(proof.status, 201);
  assert.match(proof.json.image.path, /^\/api\/v1\/uploads\/proof\/[0-9a-f]{32}\.jpg$/);
  for (const role of ['customer', 'partner', 'rider']) {
    const avatar = await upload({ token: tokens[role], kind: 'avatar', parts: [{ field: 'image', data: WEBP, type: 'image/webp', name: 'me.webp' }] });
    assert.equal(avatar.status, 201, role);
    assert.match(avatar.json.image.path, /^\/uploads\/avatar\/[0-9a-f]{32}\.webp$/);
  }
});

test('delivery proof is private to the rider who uploaded it', async () => {
  const proof = await upload({ token: tokens.rider, kind: 'proof', parts: [{ field: 'image', data: PNG, type: 'image/png', name: 'proof.png' }] });
  assert.equal(proof.status, 201);
  const { image } = proof.json;
  assert.match(image.path, /^\/api\/v1\/uploads\/proof\/[0-9a-f]{32}\.png$/);
  const file = path.basename(image.path);

  const publicLink = await fetch(`${base}/uploads/proof/${file}`);
  assert.equal(publicLink.status, 404, 'the public uploads folder never exposes proof');

  const anonymous = await fetch(image.url);
  assert.equal(anonymous.status, 401);

  const customer = await fetch(image.url, { headers: { Authorization: `Bearer ${tokens.customer}` } });
  assert.equal(customer.status, 403);

  const otherRider = await fetch(image.url, { headers: { Authorization: `Bearer ${tokens.otherRider}` } });
  assert.equal(otherRider.status, 404, 'another rider cannot read this proof');

  const rider = await fetch(image.url, { headers: { Authorization: `Bearer ${tokens.rider}` } });
  assert.equal(rider.status, 200);
  assert.equal(rider.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(rider.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await rider.arrayBuffer()), PNG);
});

test('a rider can only attach proof they uploaded themselves', async () => {
  const uploads = require('../src/services/uploads');
  const proof = await upload({ token: tokens.rider, kind: 'proof', parts: [{ field: 'image', data: JPEG, type: 'image/jpeg', name: 'owned.jpg' }] });
  assert.equal(proof.status, 201);
  assert.equal(await uploads.assertOwnedProof('uid-3', proof.json.image.url), proof.json.image.url);
  await assert.rejects(() => uploads.assertOwnedProof('uid-4', proof.json.image.url), error => error.status === 400 && error.code === 'INVALID_PROOF');
  assert.equal(await uploads.assertOwnedProof('uid-4', 'https://fixtures.foodmind.test/proof.jpg'), 'https://fixtures.foodmind.test/proof.jpg');
});

test('the file extension comes from the image content, never from the client file name', async () => {
  const result = await upload({ token: tokens.partner, parts: [{ field: 'image', data: PNG, type: 'image/png', name: 'evil.html' }] });
  assert.equal(result.status, 201);
  assert.match(result.json.image.path, /\.png$/);
  assert.ok(!result.json.image.path.includes('evil'));
});

test('rejects files that are not really images, and types that are not allowed', async () => {
  const before = filesOnDisk().length;
  const fake = await upload({ token: tokens.partner, parts: [{ field: 'image', data: Buffer.from('<script>alert(1)</script>'), type: 'image/png', name: 'x.png' }] });
  assert.equal(fake.status, 400);
  assert.equal(fake.json.code, 'INVALID_IMAGE');

  const mismatch = await upload({ token: tokens.partner, parts: [{ field: 'image', data: PNG, type: 'image/jpeg', name: 'x.jpg' }] });
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.json.code, 'INVALID_IMAGE');

  const gif = await upload({ token: tokens.partner, parts: [{ field: 'image', data: Buffer.from('GIF89a......'), type: 'image/gif', name: 'x.gif' }] });
  assert.equal(gif.status, 415);
  assert.equal(gif.json.code, 'UNSUPPORTED_IMAGE_TYPE');

  const svg = await upload({ token: tokens.partner, parts: [{ field: 'image', data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), type: 'image/svg+xml', name: 'x.svg' }] });
  assert.equal(svg.status, 415);
  assert.equal(filesOnDisk().length, before, 'nothing was stored for any rejected file');
});

test('rejects files over the size limit with 413 and stores nothing', async () => {
  const before = filesOnDisk().length;
  const big = Buffer.concat([PNG, Buffer.alloc(8192)]);
  const result = await upload({ token: tokens.partner, parts: [{ field: 'image', data: big, type: 'image/png', name: 'big.png' }] });
  assert.equal(result.status, 413);
  assert.equal(result.json.code, 'IMAGE_TOO_LARGE');
  assert.equal(filesOnDisk().length, before);
});

test('needs exactly one file in the "image" field', async () => {
  const before = filesOnDisk().length;
  const none = await upload({ token: tokens.partner, parts: [] });
  assert.equal(none.status, 400);
  assert.equal(none.json.code, 'NO_FILE');

  const wrongField = await upload({ token: tokens.partner, parts: [{ field: 'photo', data: PNG, type: 'image/png', name: 'x.png' }] });
  assert.equal(wrongField.status, 400);
  assert.equal(wrongField.json.code, 'UNEXPECTED_FILE');

  const two = await upload({ token: tokens.partner, parts: [{ field: 'image', data: PNG, type: 'image/png', name: 'a.png' }, { field: 'image', data: PNG, type: 'image/png', name: 'b.png' }] });
  assert.equal(two.status, 400);
  assert.equal(filesOnDisk().length, before);
});

test('the static route only serves files from the upload folder', async () => {
  const outside = path.join(path.dirname(uploadDir), 'foodmind-outside.txt');
  fs.writeFileSync(outside, 'secret');
  try {
    for (const target of ['/uploads/../foodmind-outside.txt', '/uploads/menu/..%2f..%2ffoodmind-outside.txt', '/uploads/%2e%2e/foodmind-outside.txt', '/uploads/', '/uploads/menu/', '/uploads/proof/']) {
      const response = await new Promise((resolve, reject) => {
        http.get({ host: '127.0.0.1', port: server.address().port, path: target }, res => { res.resume(); resolve(res); }).on('error', reject);
      });
      assert.ok([301, 400, 403, 404].includes(response.statusCode), `${target} -> ${response.statusCode}`);
    }
  } finally {
    fs.rmSync(outside, { force: true });
  }
});
