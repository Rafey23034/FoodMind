// Ratchet: apps/web may only import the mobile internals listed below (temporary compat until Phases 09-10).
// Pure domain, selectors and slices must come from @foodmind/core.
const fs = require('fs');
const path = require('path');

const ALLOWED = [
  /^screens\//, /^components\//, /^navigation\//, /^storage\/AppStorage$/,
  /^services\/(api|aiRecommendations)$/, /^redux\/(session|apiThunks|orderThunks|store)$/,
  /^hooks\/useRealtimeOrders$/,
  /^data\/(foodPhotos|restaurantPhotos|partnerReviews|discovery|aiChat)$/,
];

const root = path.join(__dirname, '..', 'apps', 'web', 'src');
const bad = [];
let allowed = 0;
for (const file of fs.readdirSync(root).filter(name => name.endsWith('.js'))) {
  const lines = fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    const match = line.match(/@foodmind\/mobile\/src\/([^'"]+)['"]/);
    if (!match) return;
    if (ALLOWED.some(rule => rule.test(match[1]))) allowed += 1;
    else bad.push(`apps/web/src/${file}:${index + 1}: ${line.trim()}`);
  });
}
if (bad.length) {
  console.error(`Web boundary violations (${bad.length}):\n${bad.join('\n')}`);
  process.exit(1);
}
console.log(`OK: apps/web uses only allow-listed mobile compat imports (${allowed} remaining; removal tracked for Phases 09-10).`);
