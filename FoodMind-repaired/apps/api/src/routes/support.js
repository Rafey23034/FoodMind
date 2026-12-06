const express = require('express');
const { z } = require('zod');
const support = require('../repos/support');
const { validate } = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

const ticketSchema = z.object({
  subject: z.string().trim().min(1).max(120),
  details: z.string().trim().min(10).max(2000),
  orderId: z.string().trim().min(1).max(128).optional().nullable(),
});

router.get('/tickets', async (req, res) => {
  res.json({ tickets: await support.listTickets({ userId: req.user.id }) });
});

router.post('/tickets', validate(ticketSchema), async (req, res) => {
  const { subject, details, orderId } = req.body;
  res.status(201).json({ ticket: await support.createTicket({ user: req.user, subject, details, orderId: orderId || null }) });
});

module.exports = router;
