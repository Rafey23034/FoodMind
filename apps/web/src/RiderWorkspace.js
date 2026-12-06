import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import useRider from '@foodmind/mobile/src/components/rider/useRider';
import { useRiderLive } from '@foodmind/mobile/src/components/rider/useRiderRealtime';
import { respondToRiderOffer, setRiderAvailability, syncRiderData } from '@foodmind/mobile/src/redux/apiThunks';
import { formatPrice, selectHasApiSession } from '@foodmind/core';
import { signOut } from '@foodmind/mobile/src/redux/session';
import { Link, useBrowser } from './browser';
import { confirmLogout } from './shared-adapters';
import LiveOrderMap from '@foodmind/mobile/src/components/map/LiveOrderMap';
import DataTable, { useFilters } from './DataTable';

export function RiderJobs({ route }) {
  const rider = useRider();
  const live = useRiderLive();
  const signedIn = useSelector(selectHasApiSession);
  const { go } = useBrowser();
  const dispatch = useDispatch();
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const offer = rider.apiOffer;
  const active = rider.activeDelivery;
  const id = route.params.requestId;
  const expiry = Date.parse(offer?.expiresAt);
  const remaining = Number.isFinite(expiry) ? Math.max(0, Math.ceil((expiry - now) / 1000)) : null;
  const current = offer && (!id || String(offer.id) === id);
  useEffect(() => {
    if (!offer) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [offer?.id, offer?.expiresAt]);
  async function respond(action) {
    if (busy || !current || remaining === 0 || !rider.online || active) return;
    setBusy(true); setError('');
    try {
      const result = await dispatch(respondToRiderOffer(offer.id, action));
      if (!result.ok) { setError(result.error); dispatch(syncRiderData()); }
      else go(result.delivery ? `/rider/deliveries/${encodeURIComponent(result.delivery.id)}` : '/rider/jobs', Boolean(id));
    } catch { setError('Could not respond to this offer.'); }
    finally { setBusy(false); }
  }
  return <>
    <header className="fw-page-head"><div><span className="fw-kicker">RIDER PORTAL</span><h1 className="fw-page-title">Delivery Jobs</h1><p className="fw-muted">Go online to receive delivery offers near you.</p></div></header>
    <section className={'fw-panel fw-rider-status' + (rider.online ? ' is-online' : '')}><div><span className="fw-kicker">AVAILABILITY</span><h2>{rider.online ? 'You are online' : 'You are offline'}</h2>
      <p className="fw-muted">{rider.online ? 'Offers are being matched to your route.' : 'Turn availability on to start receiving offers.'}</p>
      {signedIn && <span className="fw-badge">{live ? '● Live updates on' : 'Connecting to live updates…'}</span>}</div>
      <button className={rider.online ? 'fw-button' : 'fw-primary'} disabled={busy} onClick={async () => {
        setBusy(true); setError('');
        try { const result = await dispatch(setRiderAvailability(!rider.online)); if (!result.ok) setError(result.error); }
        finally { setBusy(false); }
      }}>{rider.online ? 'Go Offline' : 'Go Online (demo location)'}</button>
    </section>
    {error && <p role="alert" className="fw-error">{error}</p>}
    <div className="fw-split fw-seven-five fw-rider-work">
      <section className="fw-panel"><h2>{id ? 'Delivery Offer' : 'Delivery Jobs'}</h2>
        {active && <div className="fw-record"><span className="fw-badge">Active Delivery</span><p>{active.restaurant} → {active.customer}</p><Link className="fw-button fw-primary" to={`/rider/deliveries/${encodeURIComponent(active.id)}`}>Resume Delivery</Link></div>}
        {current ? <article className="fw-offer-card"><div className="fw-row fw-between"><span className="fw-kicker">NEW DELIVERY OFFER</span>{remaining !== null && <span className="fw-badge">{remaining === 0 ? 'Expired' : `${remaining}s left`}</span>}</div>
          <h2>{offer.restaurantName}</h2><p className="fw-muted">{offer.restaurantAddress || 'Pickup at the restaurant'}</p>
          <div className="fw-row fw-offer-meta"><span className="fw-pill">{offer.distanceKm} km</span>{offer.deliveryFee != null && <span className="fw-pill">{formatPrice(offer.deliveryFee)}</span>}</div>
          {remaining === 0 && <p role="status">This offer has expired.</p>}
          <div className="fw-row fw-offer-actions"><button className="fw-primary" disabled={busy || !rider.online || Boolean(active) || remaining === 0} onClick={() => respond('accept')}>Accept Offer</button><button disabled={busy || !rider.online || Boolean(active) || remaining === 0} onClick={() => respond('decline')}>Decline</button>{!id && <Link to={`/rider/offers/${encodeURIComponent(offer.id)}`}>View offer</Link>}</div>
        </article> : id ? <p>Offer unavailable or expired. <Link to="/rider/jobs">Return to Jobs</Link></p> : (!active && <p>{rider.online ? 'Waiting for an offer.' : 'Go online to receive delivery offers.'}</p>)}
      </section>
      <aside className="fw-panel"><h2>{current ? 'Offer Details' : 'Delivery Details'}</h2>{current ? <dl className="fw-bill"><div><dt>Pickup distance</dt><dd>{offer.distanceKm} km</dd></div><div><dt>Delivery fee</dt><dd>{offer.deliveryFee == null ? '—' : formatPrice(offer.deliveryFee)}</dd></div></dl> : <p>{active?.customerAddress || 'Delivery details appear after you receive or accept an offer.'}</p>}</aside>
    </div>
  </>;
}

export function RiderAccount({ children }) {
  const dispatch = useDispatch();
  const { go } = useBrowser();
  return <>{children}<div className="fw-panel fw-row fw-between"><span>Manage your FoodMind rider account</span><button type="button" onClick={() => confirmLogout(() => { dispatch(signOut()); go('/sign-in', true); })}>Log Out</button></div></>;
}

export function DeliverySummary({ active, page }) {
  const alreadyHasMap = ['RiderToPickup', 'RiderToCustomer'].includes(page.name);
  const status = active?.status;
  const current = status === 'arrived' ? 3 : status === 'to-customer' ? 2 : page.name === 'RiderConfirmPickup' ? 1 : 0;
  return <aside className="fw-panel fw-sticky"><h2>Delivery Details</h2>
    {active ? <>
      {!alreadyHasMap && <LiveOrderMap orderId={active.orderId} fallbackOrder={active} />}
      <dl className="fw-bill"><div><dt>Pickup</dt><dd>{active.restaurant}</dd></div><div><dt>Drop-off</dt><dd>{active.customerAddress}</dd></div><div><dt>Delivery fee</dt><dd>{formatPrice(active.earnings)}</dd></div></dl>
      <ol className="fw-delivery-steps" aria-label="Delivery progress">{['Pickup','Confirm pickup','Drop-off','Complete Delivery'].map((label, index) => <li key={label} aria-current={index === current ? 'step' : undefined}>{index < current ? '✓ ' : ''}{label}</li>)}</ol>
    </> : <p>No active delivery.</p>}
    <Link to="/rider/jobs">Back to Jobs</Link>
  </aside>;
}

export function RiderEarnings() {
  const { deliveries, earnings } = useRider();
  const { params, change } = useFilters();
  const last = params.get('period') === 'last';
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (last ? 13 : 6));
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (last ? 6 : -1));
  const rows = deliveries.filter(item => { const time = Date.parse(item.completedAt); return time >= start.getTime() && time < end.getTime(); });
  // The totals come from GET /rider/earnings (Asia/Karachi days); the table lists the delivered orders in the same period.
  const shown = last ? earnings?.previousWeek : earnings?.week;
  const columns = [
    { key: 'id', label: 'Order', value: row => row.orderId || row.id },
    { key: 'restaurant', label: 'Restaurant', value: row => row.restaurant },
    { key: 'date', label: 'Date', value: row => new Date(row.completedAt).toLocaleDateString(), sortValue: row => row.completedAt },
    { key: 'earnings', label: 'Earnings', value: row => formatPrice(row.earnings), sortValue: row => row.earnings },
  ];
  return <>
    <header className="fw-page-head"><div><span className="fw-kicker">RIDER PORTAL</span><h1 className="fw-page-title">Earnings</h1><p className="fw-muted">Track your completed deliveries and payouts.</p></div></header>
    <div className="fw-toolbar fw-row"><button aria-pressed={!last} onClick={() => change({ period: '' })}>This Week</button><button aria-pressed={last} onClick={() => change({ period: 'last' })}>Last Week</button><Link to="/rider/history">Delivery History</Link></div>
    <div className="fw-stat-grid">{[['Earnings', shown ? formatPrice(shown.earnings) : '—'], ['Completed deliveries', shown ? shown.deliveries : '—'], ['Today', earnings ? formatPrice(earnings.today.earnings) : '—']].map(([label, value]) => <section className="fw-panel" key={label}><h2>{label}</h2><strong>{value}</strong></section>)}</div>
    {!earnings && <p className="fw-notice" role="status">Earnings are loading or unavailable.</p>}
    <DataTable name="Earnings" columns={columns} rows={rows} initialOrder={{ key: 'date', dir: -1 }} empty="No deliveries in this period." />
  </>;
}
