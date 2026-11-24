const express = require('express');
const { createLoanHandlers } = require('../services/loanService');

// Usage: app.use('/api', createLoansRouter(db));
function createLoansRouter(db) {
  const handlers = createLoanHandlers(db);
  const router = express.Router();

  router.get('/loans', handlers.listLoans);
  // Step 1: the borrower reports the item is back. Step 2: the owner confirms it.
  router.patch('/loans/:id/return', handlers.requestReturn);
  router.patch('/loans/:id/confirm-return', handlers.confirmReturn);

  return router;
}

module.exports = { createLoansRouter };
