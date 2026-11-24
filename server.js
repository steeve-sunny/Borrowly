const path = require('node:path');
const express = require('express');
const { Pool } = require('pg');
const registerItemRoutes = require('./src/routes/items');
const { createLoansRouter } = require('./src/routes/loans');
const { createRequestsRouter } = require('./src/routes/requests');

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const port = Number(process.env.PORT) || 3000;

app.use(express.json());
const healthCheck = async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (_error) {
    res.status(503).json({ status: 'unavailable' });
  }
};
app.get(['/health', '/api/health'], healthCheck);
app.get('/api/users', async (_req, res) => {
  try {
    const result = await pool.query('SELECT id, name FROM users ORDER BY id');
    res.json(result.rows);
  } catch (error) {
    console.error('Could not list users', error);
    res.status(500).json({ error: 'Could not list users' });
  }
});

const itemsRouter = express.Router();
registerItemRoutes(itemsRouter, pool);
app.use('/api/items', itemsRouter);
app.use('/api', createRequestsRouter(pool));
app.use('/api', createLoansRouter(pool));

const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));
app.get('*', (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));

const server = app.listen(port, () => console.log(`Borrowly listening on port ${port}`));

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

module.exports = { app, pool };
