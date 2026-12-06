'use strict';
// Idempotent, non-destructive seed of FICTIONAL demo data (every document has isDemo: true).
//
//   emulator (default):  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node firebase/seed/seed.js
//   cloud (needs approval): FOODMIND_ALLOW_CLOUD_SEED=1 FOODMIND_DEMO_PASSWORD=<choose one> GOOGLE_APPLICATION_CREDENTIALS=<key file> node firebase/seed/seed.js --cloud
//
// Existing documents are never overwritten or deleted: documents are created with create()
// and ALREADY_EXISTS is skipped. Demo Auth users are created with the same UID as their Firestore
// profile plus a role claim; an existing Auth user is kept (password untouched) and an email that
// already belongs to another account is skipped with a warning. The emulator password is fixed;
// the cloud password must be supplied through FOODMIND_DEMO_PASSWORD (never committed).
const path = require('node:path');

const PROJECT_ID = 'foodmind-d01fc';
const DEMO_PASSWORD = 'DemoPass123!'; // emulator-only fictional password

const users = require('./users.json');
const restaurants = require('./restaurants.json');

function buildSeedDocs() {
  const docs = [];
  for (const user of users) {
    docs.push({ path: `users/${user.uid}`, data: { ...user.profile, email: user.email } });
    for (const address of user.addresses || []) {
      const { id, ...data } = address;
      docs.push({ path: `users/${user.uid}/addresses/${id}`, data: { ...data, isDemo: true } });
    }
    if (user.riderProfile) docs.push({ path: `riderProfiles/${user.uid}`, data: user.riderProfile });
  }
  for (const { menuItems, ...restaurant } of restaurants) {
    docs.push({ path: `restaurants/${restaurant.id}`, data: restaurant });
    for (const item of menuItems) docs.push({ path: `restaurants/${restaurant.id}/menuItems/${item.id}`, data: item });
  }
  return docs;
}

async function ensureAuthUsers(auth, password) {
  if (!password || password.length < 8) throw new Error('Demo password must be at least 8 characters.');
  const result = { created: 0, kept: 0, skipped: 0 };
  for (const user of users) {
    try {
      await auth.getUser(user.uid);
      result.kept += 1;
    } catch (error) {
      if (error.code !== 'auth/user-not-found') throw error;
      try {
        await auth.createUser({ uid: user.uid, email: user.email, password, displayName: user.profile.name });
        result.created += 1;
      } catch (createError) {
        if (createError.code !== 'auth/email-already-exists') throw createError;
        console.warn(`Skipped ${user.email}: that email already belongs to another Auth account.`);
        result.skipped += 1;
        continue;
      }
    }
    await auth.setCustomUserClaims(user.uid, { role: user.profile.role });
  }
  return result;
}

async function main() {
  const useCloud = process.argv.includes('--cloud');
  const demoPassword = useCloud ? process.env.FOODMIND_DEMO_PASSWORD : DEMO_PASSWORD;
  if (useCloud) {
    if (process.env.FOODMIND_ALLOW_CLOUD_SEED !== '1') throw new Error('Cloud seeding requires FOODMIND_ALLOW_CLOUD_SEED=1 and explicit approval.');
    if (!demoPassword) throw new Error('Cloud seeding needs FOODMIND_DEMO_PASSWORD (at least 8 characters) for the fictional demo accounts.');
  } else if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('FIRESTORE_EMULATOR_HOST is not set. Start the emulator, or pass --cloud with approval.');
  }

  const { initializeApp } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  const { getAuth } = require('firebase-admin/auth');
  initializeApp({ projectId: PROJECT_ID });
  const firestore = getFirestore();

  const authResult = await ensureAuthUsers(getAuth(), demoPassword);

  let created = 0;
  let skipped = 0;
  for (const { path: docPath, data } of buildSeedDocs()) {
    try {
      await firestore.doc(docPath).create({ ...data, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      created += 1;
    } catch (error) {
      if (error.code !== 6) throw error; // 6 = ALREADY_EXISTS
      skipped += 1;
    }
  }
  console.log(`Seed complete (${path.basename(__filename)}): Auth users created ${authResult.created}, kept ${authResult.kept}, skipped ${authResult.skipped}; documents created ${created}, already present ${skipped}.`);
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exit(1); });

module.exports = { buildSeedDocs, ensureAuthUsers, DEMO_PASSWORD, PROJECT_ID };
