const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const { MySQLSessionStore } = require('./session-store');
const { createAuthRouter } = require('./routes/auth');
const { createComplaintRouter } = require('./routes/complaints');
const { createAdminRouter } = require('./routes/admin');

function createApp({ config, db }) {
  const app = express();
  const sessionStore = new MySQLSessionStore(db.pool);

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '20kb' }));
  app.use(session({
    name: 'college.sid',
    secret: config.sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.nodeEnv === 'production',
      maxAge: 1000 * 60 * 60 * 8
    }
  }));

  app.get('/api/health', async (req, res, next) => {
    try {
      await db.query('SELECT 1');
      res.json({ status: 'ok', database: 'connected' });
    } catch (error) {
      next(error);
    }
  });

  app.use('/api/auth', createAuthRouter({ db }));
  app.use('/api/complaints', createComplaintRouter({ db }));
  app.use('/api/admin', createAdminRouter({ db }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API endpoint not found.' });
    }
    return res.status(404).sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body must contain valid JSON.' });
    }
    console.error('Request failed:', error);
    return res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return { app, sessionStore };
}

module.exports = { createApp };
