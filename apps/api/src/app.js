const express = require('express');
const cors = require('cors');
const path = require('node:path');
const config = require('./config');
const { adminDb } = require('./firebase');
const authRoutes = require('./routes/auth');
const catalogRoutes = require('./routes/catalog');
const addressRoutes = require('./routes/addresses');
const accountRoutes = require('./routes/account');
const applicationRoutes = require('./routes/applications');
const partnerMenuRoutes = require('./routes/partnerMenu');
const partnerStoreRoutes = require('./routes/partnerStore');
const orderRoutes = require('./routes/orders');
const partnerRoutes = require('./routes/partner');
const riderRoutes = require('./routes/rider');
const aiRoutes = require('./routes/ai');
const mapRoutes = require('./routes/maps');
const supportRoutes = require('./routes/support');
const uploadRoutes = require('./routes/uploads');
const cartRoutes = require('./routes/cart');
const { notFound, errorHandler } = require('./middleware/errors');

const app = express();

app.use(cors({
  // Requests without an Origin header (curl, servers, native apps) are not CORS requests and pass through.
  origin: (origin, callback) => callback(null, !origin || config.cors.origins.includes(origin)),
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
}));
app.use(express.json({ limit: '1mb' }));

// Mount only the public directories, never the parent containing private proof files.
for (const kind of ['menu', 'store', 'avatar']) app.use(`/uploads/${kind}`, express.static(path.join(config.uploads.dir, kind), {
  index: false,
  dotfiles: 'deny',
  maxAge: '7d',
  immutable: true,
  setHeaders: res => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  },
}));

app.get('/', (req, res) => {
  res.json({ message: 'FoodMind API is running.', version: 'v1', model: config.gemini.model });
});

app.get(['/api/v1/health', '/health'], async (req, res) => {
  let database = 'unavailable';
  try {
    await adminDb().collection('restaurants').limit(1).get();
    database = 'connected';
  } catch (error) {
    console.error('Health check: Firestore unavailable:', error.code || error.message);
  }
  res.json({ status: database === 'connected' ? 'ok' : 'degraded', database, time: new Date().toISOString() });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1', catalogRoutes);
app.use('/api/v1/addresses', addressRoutes);
app.use('/api/v1/account', accountRoutes);
app.use('/api/v1/applications', applicationRoutes);
// Menu and store routes share the /partner prefix with the order routes and must be mounted before them.
app.use('/api/v1/partner', partnerMenuRoutes);
app.use('/api/v1/partner', partnerStoreRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/partner', partnerRoutes);
app.use('/api/v1/rider', riderRoutes);
app.use('/api/v1/maps', mapRoutes);
app.use('/api/v1/support', supportRoutes);
app.use('/api/v1/uploads', uploadRoutes);
app.use('/api/v1/cart', cartRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/ai', aiRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
