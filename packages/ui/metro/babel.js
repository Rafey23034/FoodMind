// Babel setup shared by the mobile and web apps (each app's babel.config.js re-exports this).
module.exports = function (api) {
  api.cache(true);
  return { presets: ['babel-preset-expo'] };
};
