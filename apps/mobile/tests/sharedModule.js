const fs = require('fs');
const path = require('path');

const sharedSrc = path.join(__dirname, '..', '..', '..', 'packages', 'ui', 'src');

// Screens the web also uses live in packages/ui; mobile-only ones stay in this app. Returns the module path to require.
exports.sharedOrMobile = relative => (fs.existsSync(path.join(sharedSrc, `${relative}.js`)) ? `@foodmind/ui/src/${relative}` : `../src/${relative}`);
