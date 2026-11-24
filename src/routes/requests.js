const express = require('express');
const { createLoanHandlers } = require('../services/loanService');

// Usage: app.use('/api', createRequestsRouter(db));
function createRequestsRouter(db) {
  const handlers = createLoanHandlers(db);
  const router = express.Router();

  router.post('/items/:id/requests', handlers.createRequest);
  router.get('/requests', handlers.listRequests);
  router.patch('/requests/:id/approve', handlers.approveRequest);
  router.patch('/requests/:id/reject', handlers.rejectRequest);

  return router;
}

module.exports = { createRequestsRouter };
