require('dotenv').config();
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const logger = require('morgan');
const cors = require('cors');
const pool = require('./db/pool');

// Routers
const indexRouter = require('./routes/index');
const apiRouter   = require('./routes/api');
const authRouter  = require('./routes/auth');
const aiRouter    = require('./routes/ai');

const app = express();

// Middlewares base
app.use(logger('dev'));
app.use(cors({ origin: process.env.CORS_ORIGIN || '*', credentials: false }));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

// Archivos estáticos (frontend)
app.use(express.static(path.join(__dirname, 'public')));

// Healthcheck + versión
app.get('/health', async (_req, res) => {
  try { 
    await pool.query('SELECT 1'); 
    res.json({ ok: true }); 
  } catch (err) { 
    res.status(500).json({ ok: false, error: err.message }); 
  }
});

app.get('/version', (_req, res) => {
  res.json({
    name: 'bienestar-api',
    env: process.env.NODE_ENV || 'local',
    version: process.env.npm_package_version || '0.0.0'
  });
});

// Rutas
app.use('/', indexRouter);
app.use('/api', apiRouter);
app.use('/api/auth', authRouter);
app.use('/api/ai', aiRouter);

// 404
app.use((req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  res.status(404).sendFile(
    path.join(__dirname, 'public', '404.html'),
    err => { if (err) res.status(404).send('404 - Not Found'); }
  );
});

// Handler de errores
app.use((err, req, res, _next) => {
  const status = err.status || 500;
  const payload = { error: err.message || 'SERVER_ERROR' };
  if (req.path && req.path.startsWith('/api')) return res.status(status).json(payload);
  res.status(status).send(payload.error);
});

module.exports = app;