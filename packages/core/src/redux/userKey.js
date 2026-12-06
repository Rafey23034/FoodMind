const { userKey } = require('../domain/userKey.js');

const selectUserKey = state => userKey(state.auth.user);

module.exports = { userKey, selectUserKey };