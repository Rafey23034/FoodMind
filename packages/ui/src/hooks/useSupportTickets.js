import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { api } from '../services/api';

// The signed-in user's support tickets from the API (newest first) and a way to send a new one.
// submit({ subject, details, orderId? }) resolves { ok: true, ticket } or { ok: false, error }.
export default function useSupportTickets({ load = true } = {}) {
  const userId = useSelector(state => state.auth.user?.id);
  const [tickets, setTickets] = useState([]);

  useEffect(() => {
    setTickets([]);
    if (!load || !userId) return undefined;
    let cancelled = false;
    api.support.tickets().then(result => { if (!cancelled) setTickets(result.tickets || []); }).catch(() => {});
    return () => { cancelled = true; };
  }, [load, userId]);

  const submit = useCallback(async ({ subject, details, orderId }) => {
    try {
      const { ticket } = await api.support.createTicket({ subject, details, ...(orderId ? { orderId } : {}) });
      setTickets(previous => [ticket, ...previous]);
      return { ok: true, ticket };
    } catch (error) {
      return { ok: false, error: error?.message || 'Could not send your report. Please try again.' };
    }
  }, []);

  return { tickets, submit };
}
