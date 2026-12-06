jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const SLICES = ['addressesSlice', 'authSlice', 'cartSlice', 'customerSlice', 'menuSlice', 'ordersSlice', 'partnerSlice', 'riderSlice'];
const MODULES = [...SLICES, 'orderThunks', 'apiThunks', 'session', 'userKey'];

const namesOf = mod => Object.keys(mod).filter(name => name !== 'default' && name !== 'reducer' && name !== '__esModule').sort();

describe('core redux modules match the mobile compatibility paths', () => {
  test.each(MODULES)('%s exports the same names', name => {
    const core = require(`@foodmind/core/src/redux/${name}`);
    const mobile = require(`@foodmind/ui/src/redux/${name}`);
    expect(namesOf(core).length).toBeGreaterThan(0);
    expect(namesOf(mobile)).toEqual(namesOf(core));
    for (const key of namesOf(core)) expect(mobile[key]).toBe(core[key]);
  });

  test.each(SLICES)('%s default reducer is the core reducer', name => {
    const core = require(`@foodmind/core/src/redux/${name}`);
    const mobile = require(`@foodmind/ui/src/redux/${name}`);
    expect(typeof core.reducer).toBe('function');
    expect(mobile.default).toBe(core.reducer);
  });

  test('core store builds the same reducer keys and stays serializable', () => {
    const core = require('@foodmind/core/src/redux/store');
    const mobile = require('@foodmind/ui/src/redux/store');
    expect(mobile.store).toBe(core.store);
    expect(Object.keys(core.store.getState()).sort()).toEqual(
      ['addresses', 'auth', 'cart', 'customer', 'menu', 'orders', 'partner', 'rider']);
    expect(JSON.parse(JSON.stringify(core.store.getState()))).toEqual(core.store.getState());
  });

  test('core redux index exports every module surface', () => {
    const index = require('@foodmind/core/src/redux');
    for (const name of MODULES) {
      const core = require(`@foodmind/core/src/redux/${name}`);
      for (const key of namesOf(core)) expect(index[key]).toBe(core[key]);
    }
    expect(typeof index.configureCoreRedux).toBe('function');
    expect(typeof index.store).toBe('object');
  });

  test('persistence table is shared with the mobile storage path', () => {
    const core = require('@foodmind/core/src/storage/persistence');
    const mobile = require('@foodmind/ui/src/storage/persistence');
    expect(mobile.LEGACY_KEYS).toBe(core.LEGACY_KEYS);
    expect(mobile.PERSISTED).toBe(core.PERSISTED);
    expect(mobile.PERSISTED.map(entry => entry.key)).toEqual([
      'foodmind_cart_v2', 'foodmind_addresses_by_user', 'foodmind_partner_menu',
      'foodmind_customer_features_v1', 'foodmind_partner_features_v1', 'foodmind_rider_features_v1',
    ]);
    // Identity is Firebase Auth's job: no session copy or account list is persisted any more.
    expect(mobile.PERSISTED.map(entry => entry.key)).not.toContain('foodmind_session_v1');
  });

  test('core reducers keep the same behaviour as before the move', () => {
    const cart = require('@foodmind/core/src/redux/cartSlice');
    const { dishes, makeCartItem } = require('@foodmind/core');
    const state = cart.reducer(undefined, cart.addItem(makeCartItem(dishes[0], 2)));
    expect(state.items).toHaveLength(1);
    expect(state.items[0].quantity).toBe(2);
    const { login } = require('@foodmind/ui/src/redux/authSlice');
    expect(login).toBe(require('@foodmind/core/src/redux/authSlice').login);
  });
});
