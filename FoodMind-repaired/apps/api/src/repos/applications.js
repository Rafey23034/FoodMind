const { FieldValue } = require('firebase-admin/firestore');
const { adminDb } = require('../firebase');
const { fail, fromSnap, isPlainObject, trimmed } = require('./common');

// applications/{uid}: partner/rider onboarding. Fictional document fixtures and metadata only, never real files.
// Approval is simulated (demoApprove) and is labelled as such on every document it touches.
const applicationRef = uid => adminDb().doc(`applications/${uid}`);
const userRef = uid => adminDb().doc(`users/${uid}`);
const APPLICANT_ROLES = ['partner', 'rider'];
const DOCUMENT_KINDS = ['identity', 'license', 'vehicle', 'business'];
const FIXTURE_ID = /^fixture-[a-z0-9-]{1,60}$/;
const PHONE = /^[+0-9 ()-]{7,20}$/;
const invalid = message => fail.badRequest('INVALID_APPLICATION', message);

function text(value, label, max, { required = true, min = 1 } = {}) {
  const clean = trimmed(value);
  if (clean === undefined || clean === null || clean === '') {
    if (required) throw invalid(`${label} is required.`);
    return '';
  }
  if (typeof clean !== 'string' || clean.length > max || clean.length < min) throw invalid(`${label} must be ${min} to ${max} characters.`);
  return clean;
}

function documentList(value) {
  if (!Array.isArray(value) || !value.length || value.length > 5) throw invalid('Attach 1 to 5 fictional document fixtures.');
  return value.map(entry => {
    const unknown = isPlainObject(entry) ? Object.keys(entry).filter(key => !['kind', 'fixtureId', 'fileName'].includes(key)) : ['?'];
    if (unknown.length) throw fail.badRequest('REAL_DOCUMENT_NOT_ALLOWED', 'Only fixture references are accepted: kind, fixtureId and an optional fileName. Do not upload real documents.');
    if (!DOCUMENT_KINDS.includes(entry.kind)) throw invalid(`Document kind must be one of ${DOCUMENT_KINDS.join(', ')}.`);
    if (typeof entry.fixtureId !== 'string' || !FIXTURE_ID.test(entry.fixtureId)) throw invalid('fixtureId must look like fixture-demo-id-1 (fictional fixtures only).');
    return { kind: entry.kind, fixtureId: entry.fixtureId, ...(entry.fileName ? { fileName: text(entry.fileName, 'File name', 80) } : {}) };
  });
}

function coordinate(value, label, limit) {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) throw fail.badRequest('LOCATION_REQUIRED', `${label} must be a number between -${limit} and ${limit}.`);
  return value;
}

function details(role, input) {
  if (role === 'rider') {
    return { vehicle: text(input.vehicle, 'Vehicle', 60, { min: 2 }) };
  }
  const phone = input.phone ? text(input.phone, 'Phone', 20) : '';
  if (phone && !PHONE.test(phone)) throw invalid('Enter a valid phone number.');
  return {
    restaurantName: text(input.restaurantName, 'Restaurant name', 80, { min: 2 }),
    cuisine: text(input.cuisine, 'Cuisine', 120),
    address: text(input.address, 'Address', 240, { min: 3 }),
    description: text(input.description, 'Description', 500, { required: false }),
    phone: phone || null,
    location: { lat: coordinate(input.lat, 'Latitude', 90), lng: coordinate(input.lng, 'Longitude', 180) },
  };
}

async function getApplication(uid) {
  return fromSnap(await applicationRef(uid).get());
}

// A pending or rejected application can be re-submitted; an approved one cannot.
async function submitApplication({ user, input }) {
  if (!APPLICANT_ROLES.includes(user.role)) throw fail.forbidden('FORBIDDEN', 'Only partners and riders apply.');
  if (!isPlainObject(input)) throw invalid('The application is missing.');
  const data = { role: user.role, details: details(user.role, input), documents: documentList(input.documents) };

  const result = await adminDb().runTransaction(async tx => {
    const [existing, profile] = await Promise.all([tx.get(applicationRef(user.id)), tx.get(userRef(user.id))]);
    const approved = existing.get('status') === 'approved' || (!existing.exists && profile.get('approvalStatus') === 'approved');
    if (approved) throw fail.conflict('ALREADY_APPROVED', 'This account is already approved.');
    tx.set(applicationRef(user.id), {
      applicantId: user.id,
      ...data,
      status: 'pending',
      fixtureOnly: true,
      submittedAt: FieldValue.serverTimestamp(),
      createdAt: existing.exists ? existing.get('createdAt') : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { created: !existing.exists };
  });
  return { ...result, application: await getApplication(user.id) };
}

const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'restaurant';

// SIMULATED admin approval for demos and emulator tests: there is no admin console. Idempotent.
async function demoApprove(uid) {
  await adminDb().runTransaction(async tx => {
    const [applicationSnap, profile] = await Promise.all([tx.get(applicationRef(uid)), tx.get(userRef(uid))]);
    if (!applicationSnap.exists) throw fail.notFound('Submit an application first.', 'APPLICATION_NOT_FOUND');
    if (applicationSnap.get('status') === 'approved') return;
    const application = applicationSnap.data();
    const stamp = { createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };
    const extra = {};

    if (application.role === 'partner') {
      const info = application.details;
      const restaurantId = `${slug(info.restaurantName)}-${uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)}`;
      const restaurantRef = adminDb().doc(`restaurants/${restaurantId}`);
      const taken = await tx.get(restaurantRef);
      if (taken.exists && taken.get('ownerId') !== uid) throw fail.conflict('RESTAURANT_ID_TAKEN', 'Try submitting the application again.');
      if (!taken.exists) {
        tx.create(restaurantRef, {
          ownerId: uid, name: info.restaurantName, cuisine: info.cuisine, description: info.description || '',
          address: info.address, phone: info.phone, location: info.location,
          deliveryFee: 150, prepTimeLabel: '25-35 min', avgPrepMinutes: 30, ratingAverage: 0, ratingCount: 0,
          status: 'active', acceptingOrders: false, isDemo: true, ...stamp,
        });
      }
      extra.restaurantId = restaurantId;
    } else {
      tx.set(adminDb().doc(`riderProfiles/${uid}`), {
        vehicle: application.details.vehicle, approved: true, isOnline: false, ratingAverage: 0, isDemo: true, ...stamp,
      }, { merge: true });
    }

    if (profile.exists) tx.update(userRef(uid), { approvalStatus: 'approved', updatedAt: FieldValue.serverTimestamp() });
    tx.update(applicationRef(uid), {
      status: 'approved', simulated: true, approvedBy: 'demo-simulation', approvedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(), ...extra,
    });
  });
  return getApplication(uid);
}

module.exports = { submitApplication, getApplication, demoApprove };
