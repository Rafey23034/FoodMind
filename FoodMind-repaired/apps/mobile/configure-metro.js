const { getDefaultConfig } = require('expo/metro-config');

module.exports = function configureMetro(root) {
  const config = getDefaultConfig(root);
  config.transformer.babelTransformerPath = require.resolve('./metro.transformer');
  config.resolver.assetExts = config.resolver.assetExts.filter(ext => ext !== 'svg');
  config.resolver.sourceExts.push('svg');
  return config;
};
