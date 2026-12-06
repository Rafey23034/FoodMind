const modules = [
  require('./deps'),
  require('./userKey'),
  require('./addressesSlice'),
  require('./authSlice'),
  require('./cartSlice'),
  require('./cartSync'),
  require('./customerSlice'),
  require('./menuSlice'),
  require('./ordersSlice'),
  require('./partnerSlice'),
  require('./riderSlice'),
  require('./apiThunks'),
  require('./orderThunks'),
  require('./session'),
  require('./store'),
];

// Each slice module also exposes its `reducer`; the index leaves it out because the names would collide.
module.exports = Object.assign({}, ...modules.map(({ reducer, ...rest }) => rest));