import { useOrders } from '@foodmind/ui/src/hooks/useRealtimeOrders';
import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { formatPrice } from '@foodmind/core';
import { isClosedOrder, orderStatusLabel, orderEtaText } from '@foodmind/core';
import { orderDestination, partnerStage, PARTNER_STAGE_LABELS } from '@foodmind/core';
import { cancelMyOrder } from '@foodmind/ui/src/redux/orderThunks';
import { selectDeliveryAddress, selectUserAddresses, selectAddress } from '@foodmind/core';
import { deleteCustomerAddress, saveCustomerAddress, setPartnerAvailability } from '@foodmind/ui/src/redux/apiThunks';
import { selectMyOrders } from '@foodmind/core';
import { selectPartnerOrders, loadPartnerExamples, selectPartnerAccount, transitionPartnerOrder } from '@foodmind/core';
import { userKey, selectHasApiSession } from '@foodmind/core';
import useRider from '@foodmind/ui/src/components/rider/useRider';
import usePartnerReviews from '@foodmind/ui/src/components/partner/usePartnerReviews';
import usePartner from '@foodmind/ui/src/components/partner/usePartner';
import { ratingSummary, samplePartnerReviews } from '@foodmind/ui/src/data/partnerReviews';
import { selectCustomer, selectMyReviews, selectPoints } from '@foodmind/core';
import { signOut } from '@foodmind/ui/src/redux/session';
import { Link, useBrowser } from './browser';
import { confirmAction, confirmLogout } from './shared-adapters';
import DataTable, { FilterPanel, useFilters } from './DataTable';
import { screenUrl } from './routes';
import Onboarding from './Onboarding';
import { DishPage, ComparePage } from './DiscoveryDetails';
import MenuEditor from './MenuEditor';
import { RiderAccount } from './RiderWorkspace';
import {
  CustomerBrowse,
  CustomerAIPage,
  CustomerCartPage,
  CustomerCheckoutPage,
  CustomerTrackOrderPage,
} from './mui/CustomerScreens';
import { PartnerLiveOrdersWorkspace, PartnerMenuManagement } from './mui/PartnerScreens';
import { RiderDispatchWorkspace, RiderEarningsDashboard } from './mui/RiderScreens';

const safeId = value => encodeURIComponent(value);
const money = value => formatPrice(Number(value) || 0);
const date = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString() : '—';
const day = value => {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  const time = new Date(value);
  return `${time.getFullYear()}-${String(time.getMonth() + 1).padStart(2, '0')}-${String(time.getDate()).padStart(2, '0')}`;
};
const searchField = { key: 'q', label: 'Search' };
const dateFields = [{ key: 'from', label: 'From', type: 'date' }, { key: 'to', label: 'To', type: 'date' }];
const hasDate = (params, value) => (!params.get('from') || day(value) >= params.get('from')) && (!params.get('to') || day(value) <= params.get('to'));
const contains = (query, ...values) => !query?.trim() || values.join(' ').toLowerCase().includes(query.trim().toLowerCase());
const column = (key, label, value, render, sortValue) => ({ key, label, value, render, sortValue });

// estimated bills are computed on this device; the server's quote (or the placed order) is the amount that counts.
function OrdersPage({ partner = false, compact = false, overview = false }) {
  const user = useSelector(state => state.auth.user);
  const dispatch = useDispatch();
  const local = useSelector(partner ? selectPartnerOrders : selectMyOrders);
  const account = useSelector(selectPartnerAccount);
  const realtime = useOrders(partner ? 'partner' : 'customer');
  const allowed = realtime.kind === 'ready' || realtime.kind === 'empty' || realtime.stale;
  const error = realtime.error ? realtime.message : '';
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const apiPartner = partner && Boolean(user?.id);
  const { params, path, change } = useFilters();
  const source = local;
  const visibleSource = overview ? source.filter(order => ['new', 'preparing', 'ready'].includes(partnerStage(order))) : source;
  const status = order => partner ? PARTNER_STAGE_LABELS[partnerStage(order)] : orderStatusLabel(order);
  const base = path.startsWith('/partner/preview') ? '/partner/preview' : '';
  const rows = visibleSource.filter(order => contains(params.get('q'), order.id, order.restaurant, order.customerName, ...order.items.map(item => item.name)) &&
    (!params.get('status') || status(order) === params.get('status')) && hasDate(params, order.createdAt));
  const href = order => partner ? screenUrl(orderDestination(order), { orderId: order.id }) : `${base}/orders/${safeId(order.id)}`;
  if (compact) return <section className="fw-panel fw-order-index"><h2>{partner ? 'Orders' : 'My Orders'}</h2>
    <Link to={partner ? '/partner/orders' : `${base}/orders`}>View all orders</Link>
    {source.slice(0, 8).map(order => <div key={order.id} className="fw-record"><Link to={href(order)} aria-current={path.includes(`/orders/${safeId(order.id)}/`) || path.endsWith(`/orders/${safeId(order.id)}`) ? 'page' : undefined}>#{order.id}</Link> · {status(order)}</div>)}
  </section>;
  const columns = [column('id', 'Order', row => `#${row.id}`, row => <Link to={href(row)}>#{row.id}</Link>),
    column('party', partner ? 'Customer' : 'Restaurant', row => partner ? row.customerName || 'FoodMind diner' : row.restaurant), column('status', 'Status', status, row => <span className="fw-badge">{status(row)}</span>),
    column('date', 'Date', row => date(row.createdAt), null, row => row.createdAt), column('total', 'Total', row => money(row.total), null, row => row.total)];
  const real = source.filter(order => !order.isDemo);
  const completed = real.filter(order => ['picked-up','delivered'].includes(partnerStage(order)));
  const currentOrder = !partner && source.find(order => !isClosedOrder(order));
  const pipeline = partner && !overview && params.get('view') !== 'table';
  const filterFields = [searchField, { key: 'status', label: 'Status', options: [...new Set(visibleSource.map(status))] }, ...dateFields];
  const filterCount = filterFields.filter(field => params.get(field.key)).length;
  return <>
    {partner && !overview && !compact && <header className="fw-page-head"><div><span className="fw-kicker">KITCHEN OPERATIONS</span><h1 className="fw-page-title">Live Orders</h1><p className="fw-muted">Accept, prepare, and hand off orders in real time.</p></div></header>}
    {!partner && !overview && !compact && <header className="fw-page-head"><div><span className="fw-kicker">MY ORDERS</span><h1 className="fw-page-title">My Orders</h1><p className="fw-muted">Track live orders and revisit your past favourites.</p></div></header>}
    {currentOrder && <section className="fw-panel fw-live-order"><div className="fw-row fw-between fw-live-head"><div><span className="fw-kicker">LIVE ORDER #{currentOrder.id}</span><h2>{currentOrder.restaurant} · {status(currentOrder)}</h2><p>{orderEtaText(currentOrder)}</p></div><Link className="fw-button fw-primary" to={`${href(currentOrder)}/track`}>Track Live Order</Link></div>
      <div className="fw-order-progress">{['Confirmed', 'Preparing', 'On the way', 'Delivered'].map((label, index) => {
        const at = { new: 0, preparing: 1, ready: 1, 'picked-up': 2, delivered: 3, rejected: 0 }[partnerStage(currentOrder)] ?? 0;
        return <div key={label} className={'fw-progress-step' + (index <= at ? ' is-done' : '')}><span className="fw-progress-bar" /><small>{label}</small></div>;
      })}</div>
      {currentOrder.rider && <div className="fw-live-rider"><strong>{currentOrder.rider.name}</strong><span>{currentOrder.rider.vehicle} • ★ {currentOrder.rider.rating}</span></div>}
    </section>}
    {overview && <div className="fw-stat-grid">{[['Orders', real.length], ['Revenue', money(completed.reduce((sum, order) => sum + Number(order.total || 0), 0))], ['Rating', `${account.store?.rating ?? 'New'} ★`]].map(([label, value]) => <section key={label} className="fw-panel"><h3>{label}</h3><strong>{value}</strong></section>)}</div>}
    <div className={pipeline ? 'fw-order-pipeline' : 'fw-filter-layout'}>
    {!pipeline && <FilterPanel fields={filterFields} />}
    <div>{overview && <h2>Live Orders</h2>}{partner && (overview || params.get('view') === 'table') && <div className="fw-row fw-toolbar"><button onClick={() => dispatch(loadPartnerExamples({ userKey: userKey(user), at: new Date().toISOString(), reset: Boolean(account.demoOrders?.length) }))}>{account.demoOrders?.length ? 'Reset sample orders' : 'Load sample orders'}</button>{overview && <Link to="/partner/orders">View All Orders</Link>}</div>}
      {notice && <p role="status">{notice}</p>}
      {partner && !overview && <div className="fw-row fw-toolbar"><button aria-pressed={params.get('view') !== 'table'} onClick={() => change({view:''})}>Live Orders Pipeline</button><button aria-pressed={params.get('view') === 'table'} onClick={() => change({view:'table'})}>All orders table</button></div>}
      {pipeline ? <>
        <details className="fw-queue-filters"><summary>Filters{filterCount ? ` (${filterCount} active)` : ''}</summary><FilterPanel fields={filterFields} /></details>
        {error && <p role="alert">{error} <button onClick={() => realtime.retry()}>Retry</button></p>}
        {apiPartner && !allowed && !error ? <p role="status">Loading orders…</p> : <div className="fw-pipeline">{[['new','Incoming'], ['preparing','Preparing'], ['ready','Monitor Pickup']].map(([stage,label], index) => {
          const lane = rows.filter(order => partnerStage(order) === stage);
          return <section key={stage} className="fw-lane" aria-label={label}><div className="fw-row fw-between"><h3>{index + 1}. {label}</h3><span className="fw-badge">{lane.length}</span></div>
            {lane.map(order => <article className="fw-panel" key={order.id}><div className="fw-row fw-between"><Link to={href(order)}>Order #{order.id}</Link><span className="fw-badge">{status(order)}</span></div><p>{order.items.map(item => `${item.name} ×${item.quantity}`).join(', ')}</p><p><strong>{money(order.total)}</strong> · {order.isPaid ? 'Paid' : 'Cash on Delivery'}</p>
              {order.pickupCode && stage === 'ready' && <p>Rider pickup code <strong>{order.pickupCode}</strong></p>}
              <div className="fw-row fw-lane-actions">{stage === 'new' ? <><Link className="fw-button" to={`${href(order)}?confirmReject=true`}>Reject</Link><Link className="fw-button fw-primary" to={href(order)}>Review &amp; Accept</Link></> : stage === 'preparing' ? <button className="fw-primary" disabled={busy} onClick={async () => {
                setBusy(true); try { const result = await dispatch(transitionPartnerOrder({id:order.id,stage:'ready'})); setNotice(result.ok ? 'Order marked ready.' : result.error); } finally { setBusy(false); }
              }}>Mark Ready for Pickup</button> : <Link to={href(order)}>Update Pickup Status</Link>}</div>
            </article>)}{!lane.length && <p>No orders in this stage.</p>}</section>;
        })}</div>}
      </> :
      <DataTable name="Orders" columns={columns} rows={rows} loading={Boolean(user?.id && realtime.kind !== 'idle' && !allowed && !error)} error={error} onRetry={() => realtime.retry()} initialOrder={{ key: 'date', dir: -1 }} empty="No matching orders."
        bulkActions={partner || base ? undefined : (selection, clear) => {
          const eligible = selection.filter(row => partnerStage(row) === 'new');
          if (!eligible.length) return null;
          return <button disabled={busy} onClick={() => confirmAction({ title: `Cancel ${eligible.length} orders?`, message: 'Only orders not yet accepted can be cancelled.', confirmLabel: 'Cancel orders', onConfirm: async () => {
            setBusy(true); setNotice('Cancelling orders…');
            const results = await Promise.allSettled(eligible.map(row => Promise.resolve().then(() => dispatch(cancelMyOrder(row.id)))));
            const count = results.filter(result => result.status === 'fulfilled' && result.value?.ok).length;
            setNotice(`${count} cancelled${count < eligible.length ? ` · ${eligible.length - count} could not be cancelled` : ''}.`); clear(); setBusy(false);
          } })}>{busy ? 'Cancelling…' : `Cancel eligible (${eligible.length})`}</button>;
        }}
        actions={(row, close) => <><Link onClick={close} to={href(row)}>View Details</Link>{!partner && !isClosedOrder(row) && <Link onClick={close} to={`${href(row)}/track`}>Track Order</Link>}</>} />}
    </div>
  </div></>;
}

function StoreAvailability() {
  const account = useSelector(selectPartnerAccount);
  const dispatch = useDispatch();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  return <section className="fw-panel fw-row fw-between"><div><h2>Accepting Orders</h2><p>Pause incoming customer orders when your kitchen is busy.</p></div><div><label className="fw-toggle"><input type="checkbox" checked={account.online} disabled={busy} onChange={async event => {
      const online = event.target.checked; setBusy(true); setNotice('');
      try { const result = await dispatch(setPartnerAvailability(online)); if (!result.ok) setNotice(result.error); }
      finally { setBusy(false); }
    }} />{account.online ? 'Online' : 'Offline'}</label>{notice && <p role="status">{notice}</p>}</div></section>;
}

function OverviewPage() {
  const account = useSelector(selectPartnerAccount);
  const { profile } = usePartner();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  return <>
    <header className="fw-page-head"><div><span className="fw-kicker">PARTNER PORTAL</span><h1 className="fw-page-title">Good {greeting}, {profile.name || 'Your restaurant'}</h1><p className="fw-muted">Here is what is happening in your kitchen today.</p></div>
      <div className="fw-row fw-page-actions"><Link className="fw-button fw-primary" to="/partner/orders">Open Live Orders</Link><Link to="/partner/menu/new">Add Item</Link><Link to="/partner/menu">Manage Menu</Link><Link to="/partner/store">Store</Link><Link to="/partner/preview/home">Customer Experience</Link></div></header>
    <OrdersPage partner overview /><StoreAvailability />
  </>;
}

function AccountNav() {
  const { path } = useBrowser();
  const base = path.startsWith('/partner/preview') ? '/partner/preview' : '';
  return <nav className="fw-panel fw-nav" aria-label="Account sections">{[['Account',''], ['Edit Profile','/profile'], ['Saved Addresses','/addresses'], ['Settings','/settings'], ['My Reviews','/reviews'], ['Points & Rewards','/rewards']].map(([label, suffix]) => {
    const to = `${base}/account${suffix}`;
    return <Link to={to} key={to} aria-current={path === to || suffix && path.startsWith(`${to}/`) ? 'page' : undefined}>{label}</Link>;
  })}</nav>;
}

export function AccountLayout({ children }) {
  return <div className="fw-filter-layout"><AccountNav /><div>{children}</div></div>;
}

function AccountPage() {
  const user = useSelector(state => state.auth.user);
  const { profile } = useSelector(selectCustomer);
  const reviews = useSelector(selectMyReviews);
  const orders = useSelector(selectMyOrders);
  const points = useSelector(selectPoints);
  const dispatch = useDispatch();
  const { path } = useBrowser();
  const base = path.startsWith('/partner/preview') ? '/partner/preview' : '';
  const initials = (user.name || 'FM').split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase();
  return <div className="fw-split fw-account-split">
    <section className="fw-panel fw-account-card">
      <div className="fw-account-head">{user.avatarUrl || profile.photo ? <img className="fw-avatar" src={user.avatarUrl || profile.photo} alt="Profile photo" /> : <span className="fw-avatar fw-avatar-fallback" aria-hidden="true">{initials}</span>}
        <div><span className="fw-badge">FoodMind Member</span><h2>{user.name || 'FoodMind User'}</h2><p className="fw-muted">{user.email}</p></div>
      </div>
      <div className="fw-account-links"><Link to={`${base}/orders`}><strong>{orders.length}</strong> Orders</Link><Link to={`${base}/account/reviews`}><strong>{reviews.length}</strong> Reviews</Link><Link to={`${base}/account/rewards`}><strong>{points}</strong> Points</Link></div>
      <p className="fw-muted">Payment method: Cash on Delivery</p>
      <div className="fw-row fw-between"><Link to={`${base}/account/addresses`}>Manage addresses</Link>{!path.startsWith('/partner/preview') && <button onClick={() => confirmLogout(() => dispatch(signOut()))}>Log Out</button>}</div>
    </section>
    <section className="fw-panel">
      <h2>Help & Customer Care</h2>
      <p className="fw-muted">Need help with an active order, refund, or payment method? Our support team is one tap away.</p>
      <div className="fw-help-links"><Link to={`${base}/orders`}>Where is my active order?</Link><Link to={`${base}/account/addresses`}>Update my delivery address</Link><Link to={`${base}/account/rewards`}>How do reward points work?</Link><Link to={`${base}/help`}>Contact customer support</Link></div>
      <Link className="fw-button fw-primary fw-block" to={`${base}/help`}>Start Live Support Chat</Link>
    </section>
  </div>;
}

function AddressEditor({ address, back, savedPath, user }) {
  const dispatch = useDispatch();
  const { go } = useBrowser();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Addresses need coordinates. With no Mapbox token the API answers LOCATION_REQUIRED and the form offers a labelled fictional point.
  const [location, setLocation] = useState(null);
  const [needsLocation, setNeedsLocation] = useState(false);
  return <form className="fw-panel fw-form" onSubmit={async event => {
    event.preventDefault(); if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of Object.keys(fields)) fields[key] = fields[key].trim();
    if (!fields.label || !fields.street || !fields.city) { setError('Enter a label, street address, and city.'); return; }
    setBusy(true); setError('');
    try {
      const result = await dispatch(saveCustomerAddress({ userKey: userKey(user), address: { ...address, id: address?.id || String(Date.now()), ...fields, ...(location ? { location } : {}) } }));
      if (result.ok) go(savedPath, true); else { setError(result.error); setNeedsLocation(['LOCATION_REQUIRED', 'GEOCODING_UNAVAILABLE'].includes(result.code)); }
    } catch { setError('Could not save this address.'); }
    finally { setBusy(false); }
  }}>
    <h2>{address ? 'Edit address' : 'New address'}</h2>
    <label>Label<input autoFocus required name="label" maxLength={40} defaultValue={address?.label} /></label>
    <label>Street / House / Block<input required name="street" minLength={3} maxLength={255} defaultValue={address?.street} /></label>
    <label>City<input required name="city" minLength={2} maxLength={60} defaultValue={address?.city} /></label>
    {error && <p role="alert" className="fw-error">{error}</p>}
    {(needsLocation || location) && <p><button type="button" className="fw-secondary" disabled={Boolean(location)} onClick={() => { setLocation({ lat: 31.4697, lng: 74.2728 }); setError(''); }}>{location ? 'Sample location selected (fictional point in Lahore)' : 'Use a sample location (fictional point in Lahore)'}</button></p>}
    <div className="fw-row fw-form-footer"><Link to={back}>Cancel</Link><button className="fw-primary" disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button></div>
  </form>;
}

function AddressesPage({ route }) {
  const addresses = useSelector(selectUserAddresses);
  const selected = useSelector(selectDeliveryAddress);
  const user = useSelector(state => state.auth.user);
  const dispatch = useDispatch();
  const { path } = useBrowser();
  const base = `${path.startsWith('/partner/preview') ? '/partner/preview' : ''}/account/addresses`;
  const checkoutPath = path.startsWith('/partner/preview') ? '/partner/preview/checkout' : '/checkout';
  const fromCheckout = route.params.from === 'checkout';
  const suffix = fromCheckout ? '?from=checkout' : '';
  const id = route.params.addressId;
  const open = path !== base;
  const editing = addresses.find(entry => String(entry.id) === String(id));
  const [error, setError] = useState('');
  return <div className={open ? 'fw-split' : ''}>
    <section className="fw-panel"><div className="fw-row fw-between"><h2>Delivery address</h2><Link to={`${base}/new${suffix}`}>+ Add address</Link></div>
      {addresses.map(address => <div className="fw-record" key={address.id}>
        <label className="fw-toggle"><input type="radio" name="delivery-address" checked={selected?.id === address.id} onChange={() => dispatch(selectAddress({ userKey: userKey(user), id: address.id }))} />{address.label} · {address.street}, {address.city}</label>
        <div className="fw-row"><Link to={`${base}/${safeId(address.id)}/edit${suffix}`}>Edit</Link><button onClick={() => confirmAction({ title: `Remove ${address.label}?`, confirmLabel: 'Remove', onConfirm: async () => {
          const result = await dispatch(deleteCustomerAddress({ userKey: userKey(user), address })); setError(result.ok ? '' : result.error);
        } })}>Remove</button></div>
      </div>)}
      {!addresses.length && <p>No saved addresses yet.</p>}{error && <p role="alert" className="fw-error">{error}</p>}
      {fromCheckout && <Link className="fw-button fw-primary" to={checkoutPath}>Return to Checkout</Link>}
    </section>
    {open && (!id || editing ? <AddressEditor key={id || 'new'} address={editing} back={`${base}${suffix}`} savedPath={fromCheckout ? checkoutPath : base} user={user} /> : <section className="fw-panel"><p>Address not found.</p><Link to={`${base}${suffix}`}>Saved Addresses</Link></section>)}
  </div>;
}

function History() {
  const rider = useRider();
  const { params } = useFilters();
  const rows = rider.deliveries.filter(row => contains(params.get('q'), row.id, row.orderId, row.restaurant, row.customer) && hasDate(params, row.completedAt));
  const href = row => `/rider/deliveries/${safeId(row.id)}/rate`;
  const columns = [column('id', 'Order', row => `#${row.orderId || row.id}`, row => <Link to={href(row)}>#{row.orderId || row.id}</Link>), column('restaurant', 'Restaurant', row => row.restaurant),
    column('status', 'Status', row => row.status), column('date', 'Date', row => date(row.completedAt), null, row => row.completedAt), column('earnings', 'Earnings', row => money(row.earnings), null, row => row.earnings)];
  return <><header className="fw-page-head"><div><span className="fw-kicker">RIDER PORTAL</span><h1 className="fw-page-title">Delivery History</h1><p className="fw-muted">Every completed delivery and its earnings.</p></div></header>
    <div className="fw-filter-layout"><FilterPanel fields={[searchField, ...dateFields]} />
    <DataTable name="Delivery History" columns={columns} rows={rows} initialOrder={{ key: 'date', dir: -1 }} actions={(row, close) => <Link onClick={close} to={href(row)}>Rate This Delivery</Link>} empty="No delivery history." /></div></>;
}

function ReviewTable({ partner = false }) {
  const actual = usePartnerReviews();
  const reviews = useSelector(selectMyReviews);
  const { params, path } = useFilters();
  const base = path.startsWith('/partner/preview') ? '/partner/preview' : '';
  const source = partner ? (actual.length ? actual : samplePartnerReviews) : reviews;
  const summary = ratingSummary(source);
  const rows = source.filter(review => contains(params.get('q'), review.author, review.dishName, review.text, review.comment, ...(review.tags || [])) &&
    (!params.get('rating') || (params.get('rating') === 'Low ratings' ? review.rating <= 3 : review.rating === Number(params.get('rating')[0]))));
  const columns = [column('dish', 'Dish', row => row.dishName),
    column('name', partner ? 'Customer' : 'Restaurant', row => partner ? row.author : row.restaurant),
    column('rating', 'Rating', row => `${row.rating} ★`, null, row => row.rating), column('date', 'Date', row => row.dateLabel || date(row.createdAt)),
    column('review', 'Review', row => row.text || row.comment || 'The customer left a star rating.'), column('tags', 'Tags', row => row.tags?.join(' · ') || '')];
  return <>
    {partner ? <section className="fw-panel fw-review-summary">
      <div className="fw-review-head"><div><span className="fw-kicker">CUSTOMER FEEDBACK</span><h1 className="fw-page-title">Reviews</h1></div>
        <div className="fw-review-score"><strong>{summary.average.toFixed(1)}</strong><span>★ · {summary.count} {actual.length ? 'reviews' : 'sample reviews'}</span></div>
      </div>
      <div className="fw-rating-pills">{summary.distribution.map(item => <span key={item.rating} className="fw-pill">{item.rating} ★ · {item.count}</span>)}</div>
    </section> : <section className="fw-panel"><strong>{summary.count} reviews</strong> · {summary.average.toFixed(1)} ★
      {!source.length && <p>Your first food story awaits. <Link to={`${base}/orders`}>View My Orders</Link></p>}
    </section>}
    <div className="fw-filter-layout"><FilterPanel fields={[searchField, { key: 'rating', label: 'Rating', options: ['5 ★','4 ★','Low ratings'] }]} />
      <DataTable name="Reviews" columns={columns} rows={rows} actions={partner ? undefined : (row, close) => <Link to={`${base}/orders/${safeId(row.orderId)}/review`} onClick={close}>Edit review</Link>} empty="No reviews for this filter." />
    </div>
  </>;
}

export function WorkspaceLayout({ page, children }) {
  const { path, go } = useBrowser();
  const rider = useRider();
  const signedIn = useSelector(selectHasApiSession);
  const dispatch = useDispatch();
  const logout = () => confirmLogout(() => { dispatch(signOut()); go('/sign-in', true); });
  if (page.path.startsWith('/account')) return <AccountLayout>{children}</AccountLayout>;
  if (page.name === 'OrderPlaced' || page.name === 'RateOrder') return <div className={page.name === 'OrderPlaced' ? 'fw-success-card' : 'fw-panel'}>{children}</div>;
  if (page.params.orderId && !['OrderPlaced', 'RateOrder', 'HelpSupport', 'TrackOrder'].includes(page.name) && page.role !== 'partner') {
    return <div className="fw-filter-layout fw-master-detail">
      <OrdersPage partner={page.role === 'partner'} compact /><div>{children}</div>
    </div>;
  }
  if (page.role === 'partner' && page.path.startsWith('/partner/store') || page.role === 'rider' && page.path.startsWith('/rider/profile')) {
    const links = page.role === 'partner' ? [['Store','/partner/store'], ['Edit Restaurant Profile','/partner/store/edit'], ['Documents & Photos','/partner/store/documents'], ['Application Status','/partner/onboarding/status']]
      : [['Rider Profile','/rider/profile'], ['Personal Information','/rider/profile/edit'], ['Documents & Vehicle','/rider/profile/documents']];
    return <div className="fw-filter-layout"><nav className="fw-panel fw-nav" aria-label="Settings sections">{links.map(([label, to]) => <Link key={to} to={to} aria-current={to === path ? 'page' : undefined}>{label}</Link>)}{page.role === 'partner' && <button onClick={logout}>Log Out</button>}</nav><div>{page.name === 'PartnerStore' && <StoreAvailability />}{page.role === 'rider' && page.name !== 'RiderProfile' ? <RiderAccount>{children}</RiderAccount> : children}</div></div>;
  }
  if (page.name === 'RiderRequestDetails' && signedIn) return <RiderDispatchWorkspace route={{ params: page.params }} />;
  return children;
}

export const webPages = {
  '/home': CustomerBrowse,
  '/search': CustomerBrowse,
  '/restaurants/:restaurantId': CustomerBrowse,
  '/cart': CustomerCartPage,
  '/checkout': CustomerCheckoutPage,
  '/orders/:orderId/track': CustomerTrackOrderPage,
  '/dishes/:dishId': DishPage,
  '/compare': ComparePage,
  '/ai': CustomerAIPage,
  '/orders': OrdersPage,
  '/partner/orders': PartnerLiveOrdersWorkspace,
  '/partner/orders/:orderId': PartnerLiveOrdersWorkspace,
  '/partner/orders/:orderId/new': PartnerLiveOrdersWorkspace,
  '/partner/orders/:orderId/preparing': PartnerLiveOrdersWorkspace,
  '/partner/orders/:orderId/pickup': PartnerLiveOrdersWorkspace,
  '/partner/menu': PartnerMenuManagement,
  '/partner': OverviewPage,
  '/partner/menu/new': MenuEditor,
  '/partner/menu/:itemId/edit': MenuEditor,
  '/account': AccountPage,
  '/account/settings': AccountPage,
  '/account/addresses': AddressesPage,
  '/account/addresses/new': AddressesPage,
  '/account/addresses/:addressId/edit': AddressesPage,
  '/rider/history': History,
  '/partner/onboarding': () => <Onboarding partnerMode />,
  '/partner/store/documents': () => <Onboarding partnerMode />,
  '/rider/onboarding': Onboarding,
  '/rider/onboarding/documents': Onboarding,
  '/account/reviews': ReviewTable,
  '/partner/reviews': () => <ReviewTable partner />,
  '/rider/jobs': RiderDispatchWorkspace,
  '/rider/offers/:requestId': RiderDispatchWorkspace,
  '/rider/deliveries/:deliveryId': RiderDispatchWorkspace,
  '/rider/deliveries/:deliveryId/pickup': RiderDispatchWorkspace,
  '/rider/deliveries/:deliveryId/confirm-pickup': RiderDispatchWorkspace,
  '/rider/deliveries/:deliveryId/drop-off': RiderDispatchWorkspace,
  '/rider/deliveries/:deliveryId/progress': RiderDispatchWorkspace,
  '/rider/deliveries/:deliveryId/proof': RiderDispatchWorkspace,
  '/rider/deliveries/:deliveryId/completed': RiderDispatchWorkspace,
  '/rider/earnings': RiderEarningsDashboard,
};
