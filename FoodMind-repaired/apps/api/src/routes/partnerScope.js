const { normalizeId } = require('@foodmind/core/src/contracts');
const { authenticate, requireRole } = require('../middleware/auth');

// Shared by the partner menu and store routers: partner-only, and an optional restaurant id for partners with
// several restaurants (?restaurantId= or in the body; with a single restaurant it can be left out).
const guard = [authenticate, requireRole('partner')];

const restaurantIdOf = ({ query, body }) => {
  const raw = query?.restaurantId ?? body?.restaurantId;
  return raw === undefined || raw === '' ? undefined : normalizeId(raw, 'restaurant id');
};

module.exports = { guard, restaurantIdOf };
