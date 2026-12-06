// Platform adapters (API client, Firebase auth service, API session check) are supplied by each app.
// Values may be getters so the app's own modules are read at call time, not at import time.
const deps = {};

function configureCoreRedux(partial) {
  Object.defineProperties(deps, Object.getOwnPropertyDescriptors(partial));
}

function coreDep(name) {
  const value = deps[name];
  if (value === undefined) throw new Error(`@foodmind/core redux is missing the "${name}" dependency. Call configureCoreRedux first.`);
  return value;
}

// For adapters that have a sensible default when an app does not provide them.
function optionalCoreDep(name, fallback) {
  return deps[name] === undefined ? fallback : deps[name];
}

module.exports = { configureCoreRedux, coreDep, optionalCoreDep };
