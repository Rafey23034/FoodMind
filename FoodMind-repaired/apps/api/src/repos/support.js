const { FieldValue } = require('firebase-admin/firestore');
const { adminDb } = require('../firebase');
const { fromSnap } = require('./common');
const orders = require('./orders');

// A support ticket is written only here (supportTickets is read-only for its owner in firestore.rules). There is no staff
// console in this project: tickets are stored and listed back to their author as a record of the report.
const reference = id => `SUP-${String(id).slice(-6).toUpperCase()}`;
const shape = ticket => ({
  id: ticket.id, reference: reference(ticket.id), subject: ticket.subject, details: ticket.details,
  orderId: ticket.orderId ?? null, status: ticket.status, createdAt: ticket.createdAt ?? null,
});

// `orderId` is optional; when given, the reporter must be allowed to read that order (404/403 from getOrder otherwise).
async function createTicket({ user, subject, details, orderId = null }) {
  if (orderId) await orders.getOrder({ orderId, actor: { role: user.role, id: user.id } });
  const ref = adminDb().collection('supportTickets').doc();
  await ref.create({ userId: user.id, role: user.role, subject, details, orderId, status: 'open', createdAt: FieldValue.serverTimestamp() });
  return shape(fromSnap(await ref.get()));
}

async function listTickets({ userId, limit = 50 }) {
  const snap = await adminDb().collection('supportTickets').where('userId', '==', userId).get();
  return snap.docs.map(fromSnap).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, limit).map(shape);
}

module.exports = { createTicket, listTickets };
