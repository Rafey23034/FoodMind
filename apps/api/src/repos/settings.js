const { FieldValue } = require('firebase-admin/firestore');
const { adminDb } = require('../firebase');
const { fail, isPlainObject, trimmed } = require('./common');

// users/{uid}/settings/preferences: non-privileged UI preferences only (same allow-list as the settings rule).
const ref = uid => adminDb().doc(`users/${uid}/settings/preferences`);
const DEFAULTS = { language: 'en', notificationsEnabled: true, dietaryTags: [] };
const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
const invalid = message => fail.badRequest('INVALID_SETTINGS', message);

const toSettings = data => ({
  language: data?.language ?? DEFAULTS.language,
  notificationsEnabled: data?.notificationsEnabled ?? DEFAULTS.notificationsEnabled,
  dietaryTags: data?.dietaryTags ?? DEFAULTS.dietaryTags,
});

async function getSettings(uid) {
  return toSettings((await ref(uid).get()).data());
}

function fields(input) {
  if (!isPlainObject(input)) throw invalid('The settings are missing.');
  const unknown = Object.keys(input).filter(key => !(key in DEFAULTS));
  if (unknown.length) throw invalid(`${unknown.join(', ')} is not a setting.`);
  const out = {};
  if (input.language !== undefined) {
    const language = trimmed(input.language);
    if (typeof language !== 'string' || language.length > 10 || !LANGUAGE.test(language)) throw invalid('Language must be a code such as en or ur.');
    out.language = language;
  }
  if (input.notificationsEnabled !== undefined) {
    if (typeof input.notificationsEnabled !== 'boolean') throw invalid('Notifications must be on or off.');
    out.notificationsEnabled = input.notificationsEnabled;
  }
  if (input.dietaryTags !== undefined) {
    if (!Array.isArray(input.dietaryTags) || input.dietaryTags.length > 20) throw invalid('Dietary tags must be a list of at most 20.');
    const tags = input.dietaryTags.map(tag => trimmed(tag));
    if (tags.some(tag => typeof tag !== 'string' || !tag || tag.length > 30)) throw invalid('Each dietary tag must be 1 to 30 characters.');
    out.dietaryTags = [...new Set(tags)];
  }
  if (!Object.keys(out).length) throw fail.badRequest('NOTHING_TO_UPDATE', 'Provide at least one setting.');
  return out;
}

async function updateSettings(uid, input) {
  const changes = fields(input);
  await ref(uid).set({ ...changes, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return getSettings(uid);
}

module.exports = { DEFAULTS, getSettings, updateSettings };
