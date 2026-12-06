// Barrel: the API-backed thunks, split by responsibility (common helpers, customer, partner, rider). Existing imports keep working.
const { apiOrderToLocal } = require('../domain/orderMap.js');
const { hasApiSession } = require('./thunks/common');

module.exports = {
  apiOrderToLocal,
  hasApiSession,
  ...require('./thunks/customer'),
  ...require('./thunks/partner'),
  ...require('./thunks/rider'),
  ...require('./thunks/uploads'),
};
