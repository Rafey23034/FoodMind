const { setAuthDeps } = require('../../src/middleware/auth');

// Stands in for Firebase ID tokens in tests of the legacy (MySQL numeric id) routes.
// tokenFor({ id, role, email }) returns a token the stubbed verifier accepts; `id` is the legacy numeric id
// that the TEMPORARY legacy lookup resolves from the e-mail (removed in Phases 04-05).
function installFakeAuth(t) {
  const users = new Map();
  const restore = setAuthDeps({
    verifyIdToken: async token => {
      const user = users.get(token);
      if (!user) throw Object.assign(new Error('invalid token'), { code: 'auth/argument-error' });
      return { uid: `uid-${user.id}`, email: user.email, role: user.role };
    },
    loadProfile: async () => ({ name: 'Test user', approvalStatus: 'approved' }),
    legacyIdForEmail: async email => [...users.values()].find(user => user.email === email)?.id ?? null,
  });
  t.after(restore);
  return function tokenFor(user) {
    const full = { email: `${user.role}${user.id}@food.test`, ...user };
    const token = `fake-token-${full.role}-${full.id}`;
    users.set(token, full);
    return token;
  };
}

module.exports = { installFakeAuth };
