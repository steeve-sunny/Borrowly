const { createItemHandlers } = require('../services/itemService');

// Pass an Express Router and the shared PostgreSQL client/pool from the app setup.
function registerItemRoutes(router, db) {
  const handlers = createItemHandlers(db);
  router.post('/', handlers.create);
  router.get('/', handlers.list);
  router.get('/:id', handlers.getById);
  return router;
}

module.exports = registerItemRoutes;
