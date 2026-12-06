const { loadCart, cartForStorage } = require('../redux/cartSlice');
const { loadAddresses } = require('../redux/addressesSlice');
const { loadMenu } = require('../redux/menuSlice');
const { loadCustomerData } = require('../redux/customerSlice');
const { loadPartnerData } = require('../redux/partnerSlice');
const { loadRiderData } = require('../redux/riderSlice');
const { restoreSession } = require('../redux/session');
// Every persisted slice in one table. Keys are unchanged from earlier versions where possible,
// so existing addresses, orders, menu edits and role data keep loading.
// Removed in Phase 02: the old session copy and the plaintext local accounts. Identity now lives in Firebase Auth,
// so these keys are deleted on startup instead of being read. "orders" is removed too: orders are only a cache of the API for the signed-in
// account (and older builds saved locally-created orders under it), so they are fetched after sign-in instead of being restored.
const LEGACY_KEYS = ['foodmind_session_v1', 'foodmind_accounts_v1', 'orders'];
const RESTORE_TIMEOUT_MS = 8000;

const PERSISTED = [
  { key: 'foodmind_cart_v2', select: state => state.cart, serialize: cartForStorage, load: loadCart },
  { key: 'foodmind_addresses_by_user', select: state => state.addresses, load: loadAddresses },
  { key: 'foodmind_partner_menu', select: state => state.menu, load: loadMenu },
  { key: 'foodmind_customer_features_v1', select: state => state.customer, load: loadCustomerData },
  { key: 'foodmind_partner_features_v1', select: state => state.partner, load: loadPartnerData },
  { key: 'foodmind_rider_features_v1', select: state => state.rider, load: loadRiderData },
];

// Reads every key independently. A damaged value is copied to a backup key and skipped,
// so one bad entry can never stop the others from loading or get them overwritten with empty data.
// Storage is any AsyncStorage-compatible object. After the data loads, the Firebase session (if any) is restored
// through the API; startup waits for that at most RESTORE_TIMEOUT_MS, and a late result still applies.
async function hydrateStore(store, storage, { restoreTimeoutMs = RESTORE_TIMEOUT_MS } = {}) {
  await Promise.resolve(storage.multiRemove?.(LEGACY_KEYS)).catch(() => {});
  let pairs = [];
  try {
    pairs = await storage.multiGet(PERSISTED.map(entry => entry.key));
  } catch (error) {
    console.warn('Could not read saved FoodMind data', error);
  }
  const raw = Object.fromEntries(pairs);
  for (const entry of PERSISTED) {
    const text = raw[entry.key];
    if (text == null) continue;
    let value;
    try {
      value = JSON.parse(text);
    } catch (error) {
      console.warn(`Saved data for ${entry.key} was unreadable; a backup copy was kept`, error);
      await storage.setItem(`${entry.key}.corrupt-${Date.now()}`, text).catch(() => {});
      continue;
    }
    if (value !== null) store.dispatch(entry.load(value));
  }
  let timer = null;
  const restored = Promise.resolve(store.dispatch(restoreSession())).catch(error => console.warn('Could not restore the FoodMind session', error));
  await Promise.race([restored, new Promise(resolve => { timer = setTimeout(resolve, restoreTimeoutMs); })]);
  clearTimeout(timer);
}

// Writes only the slices that changed, batched so rapid taps (e.g. quantity buttons) cause one write.
function startPersistence(store, storage, delay = 300) {
  const last = new Map(PERSISTED.map(entry => [entry.key, entry.select(store.getState())]));
  const dirty = new Set();
  let timer = null;
  function flush() {
    timer = null;
    if (!dirty.size) return Promise.resolve();
    const state = store.getState();
    const writes = [...dirty].map(key => {
      const entry = PERSISTED.find(item => item.key === key);
      const value = entry.select(state);
      return [key, JSON.stringify(entry.serialize ? entry.serialize(value) : value)];
    });
    dirty.clear();
    return storage.multiSet(writes).catch(error => console.warn('Could not save FoodMind data', error));
  }
  const unsubscribe = store.subscribe(() => {
    const state = store.getState();
    for (const entry of PERSISTED) {
      const value = entry.select(state);
      if (value !== last.get(entry.key)) { last.set(entry.key, value); dirty.add(entry.key); }
    }
    if (dirty.size && !timer) timer = setTimeout(flush, delay);
  });
  return {
    flush: () => { if (timer) clearTimeout(timer); return flush(); },
    stop: () => { if (timer) clearTimeout(timer); unsubscribe(); return flush(); },
  };
}

module.exports = { LEGACY_KEYS, PERSISTED, hydrateStore, startPersistence };
