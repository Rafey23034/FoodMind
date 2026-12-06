const { selectServerCart } = require('./cartSlice');
const { api, hasApiSession } = require('./thunks/common');

// Keeps the signed-in customer's cart in Firestore (through PUT /cart) so it follows the account between devices and apps.
// Saving only starts after loadServerCart has read the saved cart (cart.synced), so a device that starts with an empty
// cart can never overwrite a good one. Changes are sent together after a short pause; flush() sends a pending one at once.
function attachCartSync(store, { delayMs = 800 } = {}) {
  let timer = null;
  let lastKey = null;
  let owner = null;

  const cancel = () => { clearTimeout(timer); timer = null; };

  async function save(userId) {
    timer = null;
    const state = store.getState();
    if (state.auth.user?.id !== userId || !state.cart.synced || !hasApiSession()) return;
    try {
      await api().cart.save(selectServerCart(state));
    } catch {
      // Not fatal: the next change sends the whole cart again.
    }
  }

  const unsubscribe = store.subscribe(() => {
    const state = store.getState();
    const user = state.auth.user;
    if (!user || user.role !== 'customer' || !state.cart.synced) { lastKey = null; owner = null; cancel(); return; }
    const key = JSON.stringify(selectServerCart(state));
    // The first state seen after a load is what the server already has.
    if (owner !== user.id || lastKey === null) { owner = user.id; lastKey = key; return; }
    if (key === lastKey) return;
    lastKey = key;
    cancel();
    timer = setTimeout(() => save(user.id), delayMs);
  });

  const detach = () => { unsubscribe(); cancel(); };
  detach.flush = async () => {
    if (!timer) return;
    cancel();
    await save(owner);
  };
  return detach;
}

module.exports = { attachCartSync };
