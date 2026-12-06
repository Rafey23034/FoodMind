const path = require('node:path');
// Same build setup as the mobile app (also handles .svg files); it lives in the shared package.
const config = require('@foodmind/ui/metro/configure')(__dirname);
const resolve = config.resolver.resolveRequest;
const ui = path.join(__dirname, '../../packages/ui/src');
// The few shared screens the web still reuses import these two helpers. On the web build they get the desktop versions in
// apps/web/src instead (a dialog and a page heading that suit a wide screen). shared-adapters.js is excluded so it can still reach the originals.
const overrides = {
  [path.join(ui, 'components/ScreenFrame.js')]: 'ScreenFrame.js',
  [path.join(ui, 'utils/confirm.js')]: 'confirm.js',
};
config.resolver.resolveRequest = (context, name, platform) => {
  const result = (resolve || context.resolveRequest)(context, name, platform);
  const replacement = result.type === 'sourceFile' && overrides[path.normalize(result.filePath)];
  return platform === 'web' && replacement && !context.originModulePath.endsWith(`${path.sep}shared-adapters.js`)
    ? { type: 'sourceFile', filePath: path.join(__dirname, 'src', replacement) } : result;
};
module.exports = config;
