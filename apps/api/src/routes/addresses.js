const express = require('express');
const { z } = require('zod');
const addresses = require('../repos/addresses');
const maps = require('../services/maps');
const serialize = require('../utils/serialize-catalog');
const { NO_TOKEN, hasMapbox, locate } = require('../utils/locate');
const { normalizeId } = require('@foodmind/core/src/contracts');
const { HttpError, notFound } = require('../errors');
const { validate } = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate, requireRole('customer'));

const optionalText = max => z.string().trim().max(max).optional().nullable();
const shape = z.object({
  label: z.string().trim().min(1).max(40),
  address: optionalText(240),
  street: optionalText(100),
  area: optionalText(100),
  city: optionalText(100),
  instructions: optionalText(200),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  isDefault: z.boolean().optional(),
});

const createSchema = shape
  .refine(value => value.address || value.street, 'Provide an address.')
  .refine(value => (value.lat === undefined) === (value.lng === undefined), 'Provide both latitude and longitude.');
const updateSchema = shape.partial()
  .refine(value => Object.keys(value).length > 0, 'Provide at least one field.')
  .refine(value => (value.lat === undefined) === (value.lng === undefined), 'Provide both latitude and longitude.');

const addressId = req => normalizeId(req.params.id, 'address id');
const textOf = parts => [parts.street, parts.area, parts.city].filter(Boolean).join(', ');

router.get('/', async (req, res) => {
  res.json({ addresses: (await addresses.listAddresses(req.user.id)).map(serialize.address) });
});

router.post('/geocode', async (req, res) => {
  const text = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
  if (!text) throw new HttpError(400, 'Enter an address to look up.', undefined, 'ADDRESS_REQUIRED');
  if (!hasMapbox()) throw new HttpError(400, NO_TOKEN, undefined, 'GEOCODING_UNAVAILABLE');
  const location = await maps.geocode(text);
  if (!location) throw notFound('We could not find that address.', 'ADDRESS_NOT_FOUND');
  res.json({ location });
});

router.post('/reverse-geocode', async (req, res) => {
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
    throw new HttpError(400, 'Send a valid latitude and longitude.', undefined, 'INVALID_LOCATION');
  }
  // Without a token this still answers with the coordinates and no street text (formattedAddress: null).
  res.json({ location: await maps.reverseGeocode(lat, lng) });
});

router.post('/', validate(createSchema), async (req, res) => {
  const input = { ...req.body };
  if (input.lat === undefined) {
    const { lat, lng } = await locate(input.address || textOf(input));
    Object.assign(input, { lat, lng });
  }
  res.status(201).json({ address: serialize.address(await addresses.createAddress(req.user.id, input)) });
});

router.patch('/:id', validate(updateSchema), async (req, res) => {
  const input = { ...req.body };
  const current = await addresses.getAddress(req.user.id, addressId(req));
  if (!current) throw notFound('Address not found.');
  const edited = input.address !== undefined || ['street', 'area', 'city'].some(key => input[key] !== undefined);
  if (edited && input.lat === undefined && hasMapbox()) {
    const merged = input.address ?? textOf({ street: input.street ?? current.street ?? current.address, area: input.area ?? current.area, city: input.city ?? current.city });
    // No match keeps the saved coordinates: the customer can still correct a typo without moving the pin.
    const found = await maps.geocode(merged);
    if (found) Object.assign(input, { lat: found.lat, lng: found.lng });
  }
  res.json({ address: serialize.address(await addresses.updateAddress(req.user.id, addressId(req), input)) });
});

router.delete('/:id', async (req, res) => {
  res.json(await addresses.deleteAddress(req.user.id, addressId(req)));
});

router.post('/:id/default', async (req, res) => {
  res.json(await addresses.makeDefault(req.user.id, addressId(req)));
});

module.exports = router;
