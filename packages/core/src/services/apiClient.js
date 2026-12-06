class ApiError extends Error { constructor(message, status = 0, details, code) { super(message); this.name = 'ApiError'; this.status = status; this.details = details; this.code = code; } }
// getIdToken(forceRefresh) resolves the signed-in user's current Firebase ID token (or null). getCachedIdToken() is its synchronous
// last-known value, used where a header must be built without waiting (map images).
function createApiClient({ baseUrl, getIdToken = async () => null, getCachedIdToken = () => null, fetchImpl = fetch } = {}) {
  function urlFor(path) { const root = String(baseUrl || '').replace(/\/+$/, ''); return path.startsWith('http') ? path : root + (path.startsWith('/') ? path : '/' + path); }
  const isFormBody = body => typeof FormData !== 'undefined' && body instanceof FormData;
  async function send(path, { method = 'GET', body, headers = {}, token } = {}) {
    const requestHeaders = { ...headers };
    let payload;
    if (body !== undefined) {
      // Multipart bodies carry their own boundary; never overwrite the Content-Type.
      if (isFormBody(body)) payload = body;
      else { requestHeaders['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    }
    if (token) requestHeaders.Authorization = 'Bearer ' + token;
    let response;
    try { response = await fetchImpl(urlFor(path), { method, headers: requestHeaders, body: payload }); }
    catch (error) { throw new ApiError('Cannot reach FoodMind. Check that the API is running.', 0, error); }
    const payloadJson = await response.json().catch(() => ({}));
    return { response, payload: payloadJson };
  }
  // Builds the multipart body for an image picked in the app. React Native passes { uri, name, mimeType }; the
  // browser passes a File/Blob or a blob:/data: uri that is read into a real Blob (never sent as a data URL).
  async function imageForm(asset) {
    const form = new FormData();
    if (!asset) return form;
    const name = asset.name || asset.fileName || 'image.jpg';
    const type = asset.mimeType || asset.type || 'image/jpeg';
    const blob = typeof Blob !== 'undefined' && (asset instanceof Blob || asset.file instanceof Blob) ? (asset.file instanceof Blob ? asset.file : asset) : null;
    if (blob) { form.append('image', blob, name); return form; }
    const uri = asset.uri;
    if (typeof window !== 'undefined' && typeof uri === 'string' && /^(blob:|data:)/.test(uri)) {
      const fetched = await (await fetchImpl(uri)).blob();
      form.append('image', fetched, name);
      return form;
    }
    form.append('image', { uri, name, type });
    return form;
  }
  async function tokenFor(forceRefresh) {
    try { return (await getIdToken(forceRefresh)) || null; }
    catch (error) {
      if (error?.code === 'auth/network-request-failed') throw new ApiError('Cannot reach FoodMind. Check your connection.', 0, error);
      throw new ApiError('Your session has expired. Sign in again.', 401, error, 'UNAUTHENTICATED');
    }
  }
  async function apiRequest(path, { method = 'GET', body, headers, authenticated = true, retry = true } = {}) {
    const token = authenticated ? await tokenFor(false) : null;
    let result = await send(path, { method, body, headers, token });
    // An expired or revoked token gets one forced refresh; the Firebase SDK owns refresh tokens.
    if (result.response.status === 401 && retry && authenticated && token) {
      const fresh = await tokenFor(true);
      if (fresh) result = await send(path, { method, body, headers, token: fresh });
    }
    if (!result.response.ok) throw new ApiError(result.payload.error || 'FoodMind could not complete that request.', result.response.status, result.payload.details, result.payload.code);
    return result.payload;
  }
  function orderMapSource(orderId, version = '', { width = 600, height = 320 } = {}) {
    const token = getCachedIdToken();
    if (!token || !orderId) return null;
    const query = 'width=' + width + '&height=' + height + (version ? '&v=' + encodeURIComponent(version) : '');
    return { uri: String(baseUrl || '').replace(/\/+$/, '') + '/maps/orders/' + encodeURIComponent(orderId) + '?' + query, headers: { Authorization: 'Bearer ' + token } };
  }
  // Private delivery proof: native Image can send the header itself; the browser fetches an object URL.
  function proofReadUrl(url) {
    const match = /^(?:https?:\/\/[^/?#]+)?\/api\/v1\/uploads\/proof\/([0-9a-f]{32}\.(?:jpg|png|webp))$/.exec(url || '');
    // Stored links are metadata, not trusted destinations for Firebase credentials.
    return match ? urlFor('/uploads/proof/' + match[1]) : null;
  }
  function proofSource(url) {
    const uri = proofReadUrl(url);
    const token = getCachedIdToken();
    return token && uri ? { uri, headers: { Authorization: 'Bearer ' + token } } : null;
  }
  async function proofObjectUrl(url) {
    const uri = proofReadUrl(url);
    if (!uri) return null;
    const token = await tokenFor(false);
    if (!token) return null;
    const load = token => fetchImpl(uri, { redirect: 'error', headers: { Authorization: 'Bearer ' + token } });
    let response = await load(token);
    if (response.status === 401) {
      const fresh = await tokenFor(true);
      if (fresh) response = await load(fresh);
    }
    if (!response.ok) return null;
    return URL.createObjectURL(await response.blob());
  }
  const api = {
    auth: { me: () => apiRequest('/auth/me'), createProfile: body => apiRequest('/auth/profile', { method: 'POST', body }) },
    uploads: { image: async (kind, asset) => apiRequest('/uploads/images?kind=' + encodeURIComponent(kind), { method: 'POST', body: await imageForm(asset) }) },
    catalog: { restaurants: () => apiRequest('/restaurants'), restaurant: id => apiRequest('/restaurants/' + encodeURIComponent(id)), menu: id => apiRequest('/restaurants/' + encodeURIComponent(id) + '/menu'), menuItem: (restaurantId, id) => apiRequest('/restaurants/' + encodeURIComponent(restaurantId) + '/menu-items/' + encodeURIComponent(id)) },
    addresses: { list: () => apiRequest('/addresses'), create: body => apiRequest('/addresses', { method: 'POST', body }), update: (id, body) => apiRequest('/addresses/' + encodeURIComponent(id), { method: 'PATCH', body }), remove: id => apiRequest('/addresses/' + encodeURIComponent(id), { method: 'DELETE' }), makeDefault: id => apiRequest('/addresses/' + encodeURIComponent(id) + '/default', { method: 'POST' }), geocode: address => apiRequest('/addresses/geocode', { method: 'POST', body: { address } }), reverseGeocode: (lat, lng) => apiRequest('/addresses/reverse-geocode', { method: 'POST', body: { lat, lng } }) },
    orders: { list: () => apiRequest('/orders'), get: id => apiRequest('/orders/' + encodeURIComponent(id)), quote: body => apiRequest('/orders/quote', { method: 'POST', body }), create: body => apiRequest('/orders', { method: 'POST', body, headers: body?.checkoutAttemptId ? { 'Idempotency-Key': body.checkoutAttemptId } : undefined }), tracking: id => apiRequest('/orders/' + encodeURIComponent(id) + '/tracking'), cancel: id => apiRequest('/orders/' + encodeURIComponent(id) + '/cancel', { method: 'POST' }), review: (id, body) => apiRequest('/orders/' + encodeURIComponent(id) + '/review', { method: 'POST', body }), editReview: (id, body) => apiRequest('/orders/' + encodeURIComponent(id) + '/review', { method: 'PUT', body }) },
    account: {
      updateProfile: body => apiRequest('/account/profile', { method: 'PATCH', body }),
      settings: () => apiRequest('/account/settings'),
      updateSettings: body => apiRequest('/account/settings', { method: 'PATCH', body }),
      favourites: () => apiRequest('/account/favourites'),
      addFavouriteRestaurant: restaurantId => apiRequest('/account/favourites/restaurants/' + encodeURIComponent(restaurantId), { method: 'PUT' }),
      removeFavouriteRestaurant: restaurantId => apiRequest('/account/favourites/restaurants/' + encodeURIComponent(restaurantId), { method: 'DELETE' }),
      addFavouriteDish: (restaurantId, menuItemId) => apiRequest('/account/favourites/dishes/' + encodeURIComponent(restaurantId) + '/' + encodeURIComponent(menuItemId), { method: 'PUT' }),
      removeFavouriteDish: (restaurantId, menuItemId) => apiRequest('/account/favourites/dishes/' + encodeURIComponent(restaurantId) + '/' + encodeURIComponent(menuItemId), { method: 'DELETE' }),
      // Customer-only ledger summary.
      rewards: () => apiRequest('/account/rewards'),
  vouchers: () => apiRequest('/account/vouchers'),
  redeemVoucher: () => apiRequest('/account/vouchers', { method: 'POST' }),
    },
    cart: { get: () => apiRequest('/cart'), save: body => apiRequest('/cart', { method: 'PUT', body }), clear: () => apiRequest('/cart', { method: 'DELETE' }) },
  support: { tickets: () => apiRequest('/support/tickets'), createTicket: body => apiRequest('/support/tickets', { method: 'POST', body }) },
  applications: { submit: body => apiRequest('/applications', { method: 'POST', body }), me: () => apiRequest('/applications/me'), demoApprove: () => apiRequest('/applications/demo-approve', { method: 'POST' }) },
    partner: { restaurants: () => apiRequest('/partner/restaurants'), restaurant: () => apiRequest('/partner/restaurant'), updateRestaurant: body => apiRequest('/partner/restaurant', { method: 'PATCH', body }), menu: () => apiRequest('/partner/menu'), createMenuItem: body => apiRequest('/partner/menu', { method: 'POST', body }), updateMenuItem: (id, body) => apiRequest('/partner/menu/' + encodeURIComponent(id), { method: 'PATCH', body }), setMenuItemAvailability: (id, available) => apiRequest('/partner/menu/' + encodeURIComponent(id) + '/availability', { method: 'PATCH', body: { available } }), archiveMenuItem: id => apiRequest('/partner/menu/' + encodeURIComponent(id), { method: 'DELETE' }), reorderMenu: itemIds => apiRequest('/partner/menu/order', { method: 'PUT', body: { itemIds } }), dashboard: () => apiRequest('/partner/dashboard'), orders: () => apiRequest('/partner/orders'), order: id => apiRequest('/partner/orders/' + encodeURIComponent(id)), accept: (id, prepMinutes) => apiRequest('/partner/orders/' + encodeURIComponent(id) + '/accept', { method: 'POST', body: { prepMinutes } }), reject: (id, reason) => apiRequest('/partner/orders/' + encodeURIComponent(id) + '/reject', { method: 'POST', body: { reason } }), ready: id => apiRequest('/partner/orders/' + encodeURIComponent(id) + '/ready', { method: 'POST' }), delay: (id, minutes) => apiRequest('/partner/orders/' + encodeURIComponent(id) + '/delay', { method: 'POST', body: { minutes } }), availability: isAccepting => apiRequest('/partner/restaurant/availability', { method: 'PATCH', body: { isAccepting } }) },
    rider: { status: () => apiRequest('/rider/status'), setOnline: isOnline => apiRequest('/rider/online', { method: 'PATCH', body: { isOnline } }), location: body => apiRequest('/rider/location', { method: 'POST', body }), currentOffer: () => apiRequest('/rider/offers/current'), respondToOffer: (id, action) => apiRequest('/rider/offers/' + encodeURIComponent(id) + '/respond', { method: 'POST', body: { action } }), orders: () => apiRequest('/rider/orders'), activeOrder: () => apiRequest('/rider/orders/active'), order: id => apiRequest('/rider/orders/' + encodeURIComponent(id)), pickup: (id, code) => apiRequest('/rider/orders/' + encodeURIComponent(id) + '/pickup', { method: 'POST', body: { code } }), delivered: (id, proofPhotoUrl) => apiRequest('/rider/orders/' + encodeURIComponent(id) + '/delivered', { method: 'POST', body: { proofPhotoUrl } }), earnings: () => apiRequest('/rider/earnings') },
  };
  return { ApiError, apiRequest, api, orderMapSource, proofSource, proofObjectUrl };
}
module.exports = { createApiClient, ApiError };
