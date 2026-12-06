// Dependency rule: the apps and the shared packages never import each other's internals.
//   apps/web      must not import @foodmind/mobile
//   apps/mobile   must not import @foodmind/web
//   packages/*    must not import either app
// Shared code lives in packages/core (logic, Redux, API client) and packages/ui (screens, components, hooks, services).
const fs = require('fs');
const path = require('path');

const repo = path.join(__dirname, '..');
const rules = [
  { folder: 'apps/web', forbidden: '(@foodmind/mobile|(\\.\\./)+mobile/)' },
  { folder: 'apps/mobile', forbidden: '(@foodmind/web|(\\.\\./)+web/)' },
  { folder: 'packages/core', forbidden: '(@foodmind/(mobile|web)|(\\.\\./)+(mobile|web)/)' },
  { folder: 'packages/ui', forbidden: '(@foodmind/(mobile|web)|(\\.\\./)+(mobile|web)/)' },
];

function filesIn(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    if (/^(node_modules|dist|\.expo|android|ios)$/.test(entry.name)) return [];
    const full = path.join(folder, entry.name);
    return entry.isDirectory() ? filesIn(full) : /\.(js|cjs)$/.test(entry.name) ? [full] : [];
  });
}

const violations = [];
let checked = 0;
for (const { folder, forbidden } of rules) {
  const pattern = new RegExp(`['"]${forbidden}`);
  for (const file of filesIn(path.join(repo, folder))) {
    checked += 1;
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, index) => {
      if (pattern.test(line)) violations.push(`${path.relative(repo, file).replace(/\\/g, '/')}:${index + 1}: ${line.trim()}`);
    });
  }
}
if (violations.length) {
  console.error(`Dependency boundary violations (${violations.length}):\n${violations.join('\n')}`);
  process.exit(1);
}
console.log(`OK: no app imports another app's internals (${checked} files checked).`);
