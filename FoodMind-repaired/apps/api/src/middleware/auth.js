const firebase = require('../firebase');
const authService = require('../services/auth');
const { unauthorized, forbidden, conflict, unavailable } = require('../errors');

// Replaceable in tests (setAuthDeps) so no emulator is needed.
// Tokens are verified without the revocation check: that check is a network call to Firebase Auth on every
// request. ID tokens live one hour, which is acceptable for this project; role/approval come from fresh data below.
const deps = {
  verifyIdToken: token => firebase.adminAuth().verifyIdToken(token),
  loadProfile: uid => authService.getProfile(uid),
};

function setAuthDeps(overrides) {
  const previous = { ...deps };
  Object.assign(deps, overrides);
  return () => Object.assign(deps, previous);
}

const validRole = role => (authService.ROLES.includes(role) ? role : null);

function verificationError(error) {
  const code = error?.code;
  if (code === 'auth/id-token-expired') return unauthorized('Your session has expired. Sign in again.');
  if (typeof code === 'string' && code.startsWith('auth/') && code !== 'auth/internal-error') {
    return unauthorized('Your sign-in token is not valid. Sign in again.');
  }
  return unavailable('Sign-in cannot be verified right now.');
}

// Verifies a Firebase ID token. Resolves { identity, profile, user }; `user` is null while the account has
// neither a role claim nor a profile (it must call POST /auth/profile first).
async function resolveUser(token) {
  if (!token) throw unauthorized();
  let decoded;
  try {
    decoded = await deps.verifyIdToken(token);
  } catch (error) {
    throw verificationError(error);
  }

  const identity = { uid: decoded.uid, email: decoded.email, name: decoded.name, role: validRole(decoded.role) };
  const profile = await deps.loadProfile(identity.uid);
  const role = identity.role || validRole(profile?.role);
  if (!role) return { identity, profile, user: null };

  const user = {
    id: identity.uid,
    role,
    email: identity.email ?? profile?.email,
    name: profile?.name ?? identity.name,
    approvalStatus: decoded.approvalStatus ?? profile?.approvalStatus ?? authService.defaultApproval(role),
  };
  return { identity, profile, user };
}

const bearerToken = req => {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
  return match ? match[1] : '';
};

// Verifies the token only; req.user is null when the account has no profile yet (used by /auth/me and /auth/profile).
async function authenticateIdentity(req, res, next) {
  try {
    const { identity, profile, user } = await resolveUser(bearerToken(req));
    req.identity = identity;
    req.profile = profile;
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

function authenticate(req, res, next) {
  return authenticateIdentity(req, res, error => {
    if (error) return next(error);
    if (!req.user) return next(forbidden('Finish creating your profile first.', 'PROFILE_REQUIRED'));
    return next();
  });
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    return next();
  };
}

module.exports = {
  setAuthDeps,
  resolveUser,
  authenticate,
  authenticateIdentity,
  requireRole,
};
