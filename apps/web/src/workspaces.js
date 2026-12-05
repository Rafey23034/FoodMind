import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import FoodThumbnail from '@foodmind/mobile/src/components/FoodThumbnail';
import { restaurant, formatPrice, makeCartItem } from '@foodmind/mobile/src/data/catalog';
import { searchDishes } from '@foodmind/mobile/src/data/discovery';
import { isClosedOrder, orderStatusLabel } from '@foodmind/mobile/src/data/orderHelpers';
import { orderDestination, partnerStage, PARTNER_STAGE_LABELS } from '@foodmind/mobile/src/data/partnerOrders';
import { changeQuantity, clearCart, removeItem, selectBill, selectCartLines, addItem } from '@foodmind/mobile/src/redux/cartSlice';
import { cancelMyOrder, checkout } from '@foodmind/mobile/src/redux/orderThunks';
import { selectDeliveryAddress, selectUserAddresses, selectAddress } from '@foodmind/mobile/src/redux/addressesSlice';
import { completeApiOrder, deleteCustomerAddress, saveCustomerAddress, setPartnerAvailability } from '@foodmind/mobile/src/redux/apiThunks';
import { selectMyOrders } from '@foodmind/mobile/src/redux/ordersSlice';
import { selectPartnerOrders, selectRestaurantOnline, loadPartnerExamples, selectPartnerAccount } from '@foodmind/mobile/src/redux/partnerSlice';
import { selectAvailableItems, selectMenuItems, selectMenuCategories, loadMenu, saveMenuItem, toggleMenuItem, deleteMenuItem } from '@foodmind/mobile/src/redux/menuSlice';
import { userKey } from '@foodmind/mobile/src/redux/userKey';
import useRider from '@foodmind/mobile/src/components/rider/useRider';
import usePartnerReviews from '@foodmind/mobile/src/components/partner/usePartnerReviews';
import { ratingSummary, samplePartnerReviews } from '@foodmind/mobile/src/data/partnerReviews';
import { selectCustomer, selectPoints } from '@foodmind/mobile/src/redux/customerSlice';
import { advanceRiderDelivery, saveRiderProof } from '@foodmind/mobile/src/redux/riderSlice';
import { api } from '@foodmind/mobile/src/services/api';
import { signOut } from '@foodmind/mobile/src/redux/session';
import { Link, Modal, useBrowser, useSaved } from './browser';
import { confirmAction, confirmLogout } from './shared-adapters';
import DataTable, { FilterPanel, useFilters } from './DataTable';
import { screenUrl } from './routes';
import Onboarding, { FileDropzone } from './Onboarding';
import { ChatPage, DishPage, ComparePage } from './DiscoveryDetails';
import MenuEditor from './MenuEditor';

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

function Browse({ route }) {
  const { path } = useBrowser();
  const { params } = useFilters();
  const preview = path.startsWith('/partner/preview');
  const base = preview ? '/partner/preview' : '';
  const items = useSelector(selectAvailableItems);
  const categories = useSelector(selectMenuCategories);
  const address = useSelector(selectDeliveryAddress);
  const online = useSelector(selectRestaurantOnline);
  const dispatch = useDispatch();
  const [message, announce] = useState('');
  const q = params.get('q') || '';
  const kind = params.get('kind');
  const selected = params.get('category');
  const showVenue = route.name !== 'RestaurantDetail' && kind !== 'Dishes' && contains(q, restaurant.name, restaurant.cuisine);
  const dishes = (kind === 'Restaurants' ? [] : searchDishes(items, q)).filter(dish => (!selected || dish.category === selected) && (kind !== '4.5+' || dish.rating >= 4.5));
  return <>
    <div className="fw-panel fw-row fw-between">
      <span>Deliver to <strong>{address ? `${address.label} · ${address.city}` : 'Choose an address'}</strong></span>
      <div className="fw-row"><Link to={`${base}/account/addresses`}>Change delivery address</Link><Link to={`${base}/ai${q ? `?prompt=${safeId(q)}` : ''}`}>Ask FoodMind AI</Link></div>
    </div>
    {!online && <p className="fw-notice">{restaurant.name} is closed right now. You can browse the menu; ordering opens when the restaurant is back online.</p>}
    {route.name === 'RestaurantDetail' && <section className="fw-panel"><h2>{restaurant.name}</h2><p>{restaurant.cuisine} · {restaurant.time} · ★ {restaurant.rating}</p><p>{restaurant.description}</p></section>}
    <div className="fw-filter-layout">
      <FilterPanel fields={[searchField, { key: 'category', label: 'Category', options: categories }, ...(route.name === 'RestaurantDetail' ? [] : [{ key: 'kind', label: 'Show', options: ['Dishes', 'Restaurants', '4.5+'] }])]} />
      <div>
        {showVenue && <div className="fw-panel fw-row fw-between"><div><strong>{restaurant.name}</strong><br />{restaurant.cuisine} · ★ {restaurant.rating} · {restaurant.time}</div><Link to={`${base}/restaurants/${safeId(restaurant.id)}`}>Open restaurant</Link></div>}
        <h2>{route.name === 'RestaurantDetail' ? 'Explore Menu' : 'Dishes'}</h2>
        <div className="fw-card-grid">{dishes.map(dish => <article key={dish.id} className="fw-panel fw-dish">
          <Link aria-label={`Open ${dish.name}`} to={`${base}/dishes/${safeId(dish.id)}`}><FoodThumbnail dishId={dish.id} symbol={dish.symbol} size={112} /></Link>
          <Link to={`${base}/dishes/${safeId(dish.id)}`}>{dish.name}</Link><div className="fw-row fw-between"><span>{money(dish.price)}</span><span>{dish.rating ? `★ ${dish.rating}` : 'New'}</span></div>
          {!preview && <button className="fw-secondary-action" onClick={() => { dispatch(addItem(makeCartItem(dish))); announce(`${dish.name} added to cart`); }}>Add to cart</button>}
        </article>)}</div>
        {!showVenue && !dishes.length && <div className="fw-panel"><h3>No matching dishes</h3><p>Try another search or category.</p><Link to={`${base}/ai?prompt=${safeId(q)}`}>Ask FoodMind AI</Link></div>}
        <p role="status">{message && <>{message} · <Link to={`${base}/cart`}>View cart</Link></>}</p>
      </div>
    </div>
  </>;
}

function Bill({ bill }) {
  return <dl className="fw-bill">{[['Subtotal', bill.subtotal], ['Delivery fee', bill.deliveryFee], ['Platform fee', bill.platformFee], ['Total', bill.cartTotal]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}</dl>;
}

function CartPage() {
  const lines = useSelector(selectCartLines);
  const online = useSelector(selectRestaurantOnline);
  const bill = useSelector(selectBill);
  const dispatch = useDispatch();
  const { go, path } = useBrowser();
  const base = path.startsWith('/partner/preview') ? '/partner/preview' : '';
  const remove = line => confirmAction({ title: `Remove ${line.name}?`, confirmLabel: 'Remove', onConfirm: () => dispatch(removeItem(line.id)) });
  return !lines.length ? <section className="fw-panel"><h2>Your cart is empty</h2><Link to={`${base}/home`}>Browse menu</Link></section> : <div className="fw-split">
    <section className="fw-panel"><div className="fw-row fw-between"><h2>{restaurant.name}</h2><button onClick={() => confirmAction({ title: 'Clear your cart?', confirmLabel: 'Clear cart', onConfirm: () => dispatch(clearCart()) })}>Clear cart</button></div>
      {lines.map(line => <div className="fw-row fw-between fw-record" key={line.id}>
        <div><strong>{line.name}</strong><br />{line.option || line.subtitle} · {line.available ? money(line.price) : 'Unavailable'}</div>
        <div className="fw-row">{line.available && <><button aria-label={`Decrease ${line.name}`} onClick={() => line.quantity <= 1 ? remove(line) : dispatch(changeQuantity({ id: line.id, amount: -1 }))}>−</button><span>{line.quantity}</span><button aria-label={`Increase ${line.name}`} disabled={line.quantity >= 99} onClick={() => dispatch(changeQuantity({ id: line.id, amount: 1 }))}>+</button></>}<button onClick={() => remove(line)}>Remove</button></div>
      </div>)}<Link to={`${base}/home`}>+ Add more dishes</Link>
    </section><section className="fw-panel fw-sticky"><h2>Bill summary</h2><Bill bill={bill} />
      {!online && <p>Your cart is saved. You can check out when the restaurant is back online.</p>}
      <button className="fw-primary" disabled={!online || lines.some(line => !line.available) || !bill.subtotal} onClick={() => go(`${base}/checkout`)}>Checkout →</button>
    </section>
  </div>;
}

function CheckoutPage() {
  const lines = useSelector(selectCartLines);
  const online = useSelector(selectRestaurantOnline);
  const bill = useSelector(selectBill);
  const address = useSelector(selectDeliveryAddress);
  const dispatch = useDispatch();
  const { go, path } = useBrowser();
  const base = path.startsWith('/partner/preview') ? '/partner/preview' : '';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function place(event) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await dispatch(checkout());
      if (result.ok) go(`${base}/orders/${safeId(result.orderId)}/confirmation`, true);
      else setError(result.error);
    } catch { setError('Could not place your order. Please try again.'); }
    finally { setBusy(false); }
  }
  return <form onSubmit={place} className="fw-split">
    <div><section className="fw-panel"><h2>Delivering to</h2><p>{address ? `${address.label} · ${address.street}, ${address.city}` : 'No address selected'}</p><Link to={`${base}/account/addresses`}>{address ? 'Change' : 'Add address'}</Link></section>
      <section className="fw-panel"><h2>Payment</h2><p>Cash on Delivery</p><p>Pay when your food arrives.</p></section></div>
    <section className="fw-panel fw-sticky"><h2>Order summary</h2>
      {lines.map(line => <div key={line.id} className="fw-row fw-between"><span>{line.quantity} × {line.name}</span><span>{money(line.quantity * line.price)}</span></div>)}
      <Bill bill={bill} />{error && <p role="alert" className="fw-error">{error}</p>}
      <div className="fw-row"><Link to={`${base}/cart`}>Back to Cart</Link><button className="fw-primary" disabled={busy || !online || !lines.length}>{busy ? 'Placing order…' : 'Place Order'}</button></div>
    </section>
  </form>;
}

function OrdersPage({ partner = false, compact = false, overview = false }) {
  const user = useSelector(state => state.auth.user);
  const dispatch = useDispatch();
  const local = useSelector(partner ? selectPartnerOrders : selectMyOrders);
  const account = useSelector(selectPartnerAccount);
  const [allowed, setAllowed] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const apiPartner = partner && Boolean(user?.accessToken || user?.refreshToken);
  useEffect(() => {
    if (!apiPartner) return undefined;
    let active = true;
    const refresh = () => api.partner.orders().then(({ orders }) => {
      if (active) { setAllowed(new Set(orders.map(order => String(order.id)))); setError(''); }
    }).catch(() => { if (active) setError('Could not refresh orders.'); });
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [apiPartner, user?.email, attempt]);
  const source = apiPartner ? local.filter(order => order.isDemo || order.source === 'api' && allowed?.has(String(order.id))) : local;
  const visibleSource = overview ? source.filter(order => ['new', 'preparing', 'ready'].includes(partnerStage(order))) : source;
  const status = order => partner ? PARTNER_STAGE_LABELS[partnerStage(order)] : orderStatusLabel(order);
  const { params, path } = useFilters();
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
  return <>
    {overview && <div className="fw-stat-grid">{[['Orders', real.length], ['Revenue', money(completed.reduce((sum, order) => sum + Number(order.total || 0), 0))], ['Rating', `${restaurant.rating} ★`]].map(([label, value]) => <section key={label} className="fw-panel"><h3>{label}</h3><strong>{value}</strong></section>)}</div>}
    <div className="fw-filter-layout">
    <FilterPanel fields={[searchField, { key: 'status', label: 'Status', options: [...new Set(visibleSource.map(status))] }, ...dateFields]} />
    <div>{overview && <h2>Live Orders</h2>}{partner && <div className="fw-row fw-toolbar"><button onClick={() => dispatch(loadPartnerExamples({ userKey: userKey(user), at: new Date().toISOString(), reset: Boolean(account.demoOrders?.length) }))}>{account.demoOrders?.length ? 'Reset sample orders' : 'Load sample orders'}</button><Link to="/partner/orders">View All Orders</Link></div>}
      <p role="status">{notice}</p>
      <DataTable name="Orders" columns={columns} rows={rows} loading={apiPartner && !allowed && !error} error={error} onRetry={() => setAttempt(value => value + 1)} initialOrder={{ key: 'date', dir: -1 }} empty="No matching orders."
        bulkActions={partner || base ? undefined : (selection, clear) => {
          const eligible = selection.filter(row => partnerStage(row) === 'new');
          if (!eligible.length) return null;
          return <button disabled={busy} onClick={() => confirmAction({ title: `Cancel ${eligible.length} orders?`, message: 'Only orders not yet accepted can be cancelled.', confirmLabel: 'Cancel orders', onConfirm: async () => {
            setBusy(true); setNotice('Cancelling orders…');
            const results = await Promise.allSettled(eligible.map(row => Promise.resolve().then(() => dispatch(cancelMyOrder(row.id)))));
            const count = results.filter(result => result.status === 'fulfilled' && result.value).length;
            setNotice(`${count} cancelled${count < eligible.length ? ` · ${eligible.length - count} could not be cancelled` : ''}.`); clear(); setBusy(false);
          } })}>{busy ? 'Cancelling…' : `Cancel eligible (${eligible.length})`}</button>;
        }}
        actions={(row, close) => <><Link onClick={close} to={href(row)}>View Details</Link>{!partner && !isClosedOrder(row) && <Link onClick={close} to={`${href(row)}/track`}>Track Order</Link>}</>} />
    </div>
  </div></>;
}

function OverviewPage() {
  const account = useSelector(selectPartnerAccount);
  const dispatch = useDispatch();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  return <>
    <div className="fw-panel fw-row fw-between"><div><h2>{account.profile.name || restaurant.name}</h2><label className="fw-toggle"><input type="checkbox" checked={account.online} disabled={busy} onChange={async event => {
      const online = event.target.checked; setBusy(true); setNotice('');
      try { if (!await dispatch(setPartnerAvailability(online))) setNotice('Could not update availability.'); }
      finally { setBusy(false); }
    }} />{account.online ? 'Accepting orders' : 'Not accepting orders'}</label><p role="status">{notice}</p></div>
    <div className="fw-row"><Link to="/partner/menu/new">Add Item</Link><Link to="/partner/menu">Manage Menu</Link><Link to="/partner/store">Store</Link><Link to="/partner/preview/home">Customer Experience</Link></div></div>
    <OrdersPage partner overview />
  </>;
}

function PriceEditor({ row, onSave }) {
  const [price, setPrice] = useState(String(row.price));
  useEffect(() => setPrice(String(row.price)), [row.price]);
  return <form className="fw-row fw-inline-edit" onSubmit={event => {
    event.preventDefault(); const value = Number(price);
    if (Number.isFinite(value) && value > 0 && value !== row.price) onSave(value);
  }}><input type="number" aria-label={`Price for ${row.name}`} required min="0.01" step="0.01" value={price} onChange={event => setPrice(event.target.value)} />
    <button type="submit" disabled={Number(price) === row.price}>Save</button></form>;
}

function MenuPage() {
  const user = useSelector(state => state.auth.user);
  const items = useSelector(selectMenuItems);
  const categories = useSelector(selectMenuCategories);
  const hidden = useSelector(state => state.menu.unavailable);
  const store = useStore();
  const dispatch = useDispatch();
  const [order, setOrder] = useSaved(`menu-order:${user.email}`, []);
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [dragging, setDragging] = useState(null);
  const [message, announce] = useState('');
  const { params } = useFilters();
  const ordered = [...items].sort((a, b) => (order.includes(a.id) ? order.indexOf(a.id) : Infinity) - (order.includes(b.id) ? order.indexOf(b.id) : Infinity));
  const status = row => hidden.includes(row.id) ? 'Hidden' : 'Available';
  const snapshot = () => ({ menu: store.getState().menu, order });
  function edit(label, work) {
    setPast([...past.slice(-19), snapshot()]); setFuture([]); work(); announce(label);
  }
  function restore(redo) {
    const stack = redo ? future : past;
    if (!stack.length) return;
    const value = stack.at(-1);
    if (redo) { setPast([...past, snapshot()]); setFuture(future.slice(0, -1)); }
    else { setFuture([...future, snapshot()]); setPast(past.slice(0, -1)); }
    dispatch(loadMenu(value.menu)); setOrder(value.order); announce(redo ? 'Change redone' : 'Change undone');
  }
  function move(from, to) {
    const ids = ordered.map(item => item.id); const a = ids.indexOf(from); const b = ids.indexOf(to);
    if (a < 0 || b < 0 || a === b) return;
    ids.splice(a, 1); ids.splice(b, 0, from); edit('Menu order updated', () => setOrder(ids));
  }
  const rows = ordered.filter(row => contains(params.get('q'), row.name, row.category) && (!params.get('category') || row.category === params.get('category')) && (!params.get('availability') || status(row) === params.get('availability')));
  const editUrl = row => `/partner/menu/${safeId(row.id)}/edit`;
  const columns = [column('name', 'Item', row => row.name, row => <Link to={editUrl(row)}>{row.name}</Link>), column('category', 'Category', row => row.category),
    column('price', 'Price', row => money(row.price), row => <PriceEditor row={row} onSave={price => edit('Price saved', () => dispatch(saveMenuItem({ ...row, price })))} />, row => row.price),
    column('availability', 'Availability', status, row => <label className="fw-toggle"><input type="checkbox" checked={status(row) === 'Available'} aria-label={`${row.name} available`} onChange={() => edit('Availability updated', () => dispatch(toggleMenuItem(row.id)))} />{status(row)}</label>),
    column('position', 'Order', row => ordered.findIndex(item => item.id === row.id) + 1, row => {
      const i = ordered.findIndex(item => item.id === row.id);
      return <div className="fw-row" onDragOver={event => { if (dragging) event.preventDefault(); }} onDrop={event => { if (dragging) { event.preventDefault(); move(dragging, row.id); setDragging(null); } }}>
        <span draggable title="Drag to reorder" onDragStart={event => { event.dataTransfer.setData('text/plain', row.id); setDragging(row.id); }} onDragEnd={() => setDragging(null)}>⠿</span>
        <button aria-label={`Move ${row.name} up`} disabled={!i} onClick={() => move(row.id, ordered[i - 1]?.id)}>↑</button>
        <button aria-label={`Move ${row.name} down`} disabled={i === ordered.length - 1} onClick={() => move(row.id, ordered[i + 1]?.id)}>↓</button>
      </div>;
    })];
  const setAvailability = (selection, makeAvailable) => edit('Availability updated', () => {
    for (const row of selection) if (hidden.includes(row.id) === makeAvailable) dispatch(toggleMenuItem(row.id));
  });
  return <>
    <div className="fw-row fw-toolbar"><Link className="fw-button fw-primary" to="/partner/menu/new">+ Add New Item</Link><button onClick={() => restore(false)} disabled={!past.length}>Undo</button><button onClick={() => restore(true)} disabled={!future.length}>Redo</button><span role="status">{message}</span></div>
    <div className="fw-filter-layout"><FilterPanel fields={[searchField, { key: 'category', label: 'Category', options: categories }, { key: 'availability', label: 'Availability', options: ['Available', 'Hidden'] }]} />
      <DataTable name="Menu" rows={rows} columns={columns} actions={(row, close) => <><Link onClick={close} to={editUrl(row)}>Edit</Link><button onClick={() => { close(); setAvailability([row], status(row) === 'Hidden'); }}>{status(row) === 'Hidden' ? 'Make available' : 'Hide item'}</button></>}
        bulkActions={(selection, clear) => <><button onClick={() => setAvailability(selection, true)}>Make available</button><button onClick={() => setAvailability(selection, false)}>Hide</button>
          <button onClick={() => confirmAction({ title: `Delete ${selection.length} menu items?`, confirmLabel: 'Delete', onConfirm: () => { edit('Menu items deleted', () => selection.forEach(row => dispatch(deleteMenuItem(row.id)))); clear(); } })}>Delete selected</button></>} />
    </div>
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
  const { profile, reviews } = useSelector(selectCustomer);
  const orders = useSelector(selectMyOrders);
  const points = useSelector(selectPoints);
  const dispatch = useDispatch();
  const { path } = useBrowser();
  const base = path.startsWith('/partner/preview') ? '/partner/preview' : '';
  return <section className="fw-panel">{profile.photo && <img className="fw-avatar" src={profile.photo} alt="Profile photo" />}
    <h2>{user.name || 'FoodMind User'}</h2><p>Signed in as <strong>{user.email}</strong></p><p>Payment method: Cash on Delivery</p>
    <div className="fw-row"><Link to={`${base}/orders`}>{orders.length} Orders</Link><Link to={`${base}/account/reviews`}>{reviews.length} Reviews</Link><Link to={`${base}/account/rewards`}>{points} reward points</Link></div>
    {!path.startsWith('/partner/preview') && <button onClick={() => confirmLogout(() => dispatch(signOut()))}>Log Out</button>}
  </section>;
}

function AddressEditor({ address, back, user }) {
  const dispatch = useDispatch();
  const { go } = useBrowser();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <form className="fw-panel fw-form" onSubmit={async event => {
    event.preventDefault(); if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of Object.keys(fields)) fields[key] = fields[key].trim();
    if (!fields.label || !fields.street || !fields.city) { setError('Enter a label, street address, and city.'); return; }
    setBusy(true); setError('');
    try {
      const result = await dispatch(saveCustomerAddress({ userKey: userKey(user), address: { ...address, id: address?.id || String(Date.now()), ...fields } }));
      if (result.ok) go(back, true); else setError(result.error);
    } catch { setError('Could not save this address.'); }
    finally { setBusy(false); }
  }}>
    <h2>{address ? 'Edit address' : 'New address'}</h2>
    <label>Label<input autoFocus required name="label" maxLength={40} defaultValue={address?.label} /></label>
    <label>Street / House / Block<input required name="street" minLength={3} maxLength={255} defaultValue={address?.street} /></label>
    <label>City<input required name="city" minLength={2} maxLength={60} defaultValue={address?.city} /></label>
    {error && <p role="alert" className="fw-error">{error}</p>}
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
  const id = route.params.addressId;
  const open = path !== base;
  const editing = addresses.find(entry => String(entry.id) === String(id));
  const [error, setError] = useState('');
  return <div className={open ? 'fw-split' : ''}>
    <section className="fw-panel"><div className="fw-row fw-between"><h2>Delivery address</h2><Link to={`${base}/new`}>+ Add address</Link></div>
      {addresses.map(address => <div className="fw-record" key={address.id}>
        <label className="fw-toggle"><input type="radio" name="delivery-address" checked={selected?.id === address.id} onChange={() => dispatch(selectAddress({ userKey: userKey(user), id: address.id }))} />{address.label} · {address.street}, {address.city}</label>
        <div className="fw-row"><Link to={`${base}/${safeId(address.id)}/edit`}>Edit</Link><button onClick={() => confirmAction({ title: `Remove ${address.label}?`, confirmLabel: 'Remove', onConfirm: async () => {
          const result = await dispatch(deleteCustomerAddress({ userKey: userKey(user), address })); setError(result.ok ? '' : result.error);
        } })}>Remove</button></div>
      </div>)}
      {!addresses.length && <p>No saved addresses yet.</p>}{error && <p role="alert" className="fw-error">{error}</p>}
    </section>
    {open && (!id || editing ? <AddressEditor key={id || 'new'} address={editing} back={base} user={user} /> : <section className="fw-panel"><p>Address not found.</p><Link to={base}>Saved Addresses</Link></section>)}
  </div>;
}

function History() {
  const rider = useRider();
  const { params } = useFilters();
  const rows = rider.deliveries.filter(row => contains(params.get('q'), row.id, row.orderId, row.restaurant, row.customer) && hasDate(params, row.completedAt));
  const href = row => `/rider/deliveries/${safeId(row.id)}/rate`;
  const columns = [column('id', 'Order', row => `#${row.orderId || row.id}`, row => <Link to={href(row)}>#{row.orderId || row.id}</Link>), column('restaurant', 'Restaurant', row => row.restaurant),
    column('status', 'Status', row => row.status), column('date', 'Date', row => date(row.completedAt), null, row => row.completedAt), column('earnings', 'Earnings', row => money(row.earnings), null, row => row.earnings)];
  return <div className="fw-filter-layout"><FilterPanel fields={[searchField, ...dateFields]} />
    <DataTable name="Delivery History" columns={columns} rows={rows} initialOrder={{ key: 'date', dir: -1 }} actions={(row, close) => <Link onClick={close} to={href(row)}>Rate This Delivery</Link>} empty="No delivery history." /></div>;
}

function ReviewTable({ partner = false }) {
  const actual = usePartnerReviews();
  const { reviews } = useSelector(selectCustomer);
  const { params, path } = useFilters();
  const base = path.startsWith('/partner/preview') ? '/partner/preview' : '';
  const source = partner ? (actual.length ? actual : samplePartnerReviews) : reviews;
  const summary = ratingSummary(source);
  const rows = source.filter(review => contains(params.get('q'), review.author, review.dishName, review.text, ...(review.tags || [])) &&
    (!params.get('rating') || (params.get('rating') === 'Low ratings' ? review.rating <= 3 : review.rating === Number(params.get('rating')[0]))));
  const columns = [column('dish', 'Dish', row => row.dishName),
    column('name', partner ? 'Customer' : 'Restaurant', row => partner ? row.author : row.restaurant),
    column('rating', 'Rating', row => `${row.rating} ★`, null, row => row.rating), column('date', 'Date', row => row.dateLabel || date(row.createdAt)),
    column('review', 'Review', row => row.text || 'The customer left a star rating.'), column('tags', 'Tags', row => row.tags?.join(' · ') || '')];
  return <>
    <section className="fw-panel"><strong>{summary.count} {partner && !actual.length ? 'sample reviews' : 'reviews'}</strong> · {summary.average.toFixed(1)} ★
      {partner && <div className="fw-row">{summary.distribution.map(item => <span key={item.rating}>{item.rating} ★ · {item.count}</span>)}</div>}
      {!partner && !source.length && <p>Your first food story awaits. <Link to={`${base}/orders`}>View My Orders</Link></p>}
    </section>
    <div className="fw-filter-layout"><FilterPanel fields={[searchField, { key: 'rating', label: 'Rating', options: ['5 ★','4 ★','Low ratings'] }]} />
      <DataTable name="Reviews" columns={columns} rows={rows} actions={partner ? undefined : (row, close) => <Link to={`${base}/orders/${safeId(row.orderId)}/review`} onClick={close}>Edit review</Link>} empty="No reviews for this filter." />
    </div>
  </>;
}

function ProofPage({ route }) {
  const rider = useRider();
  const active = rider.activeDelivery;
  const dispatch = useDispatch(); const { go } = useBrowser();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!active || String(active.id) !== route.params.deliveryId) return <p>Delivery not found. <Link to="/rider/jobs">Return to Jobs</Link></p>;
  return <div className="fw-split fw-equal"><section className="fw-panel"><h2>Proof of delivery</h2>
    <FileDropzone label="Add delivery photo (optional)" imageOnly disabled={busy} onFiles={([file]) => dispatch(saveRiderProof({ userKey: rider.userKey, uri: file.uri }))} />
    {active.proofUri && <img className="fw-proof" src={active.proofUri} alt="Proof of delivery" />}<p>Photos stay in this browser. They are not uploaded.</p>
  </section><section className="fw-panel"><h2>Delivery method</h2><p>Handed to customer</p><p>You can deliver without adding a photo.</p>{error && <p className="fw-error" role="alert">{error}</p>}
    <button className="fw-primary" disabled={busy || active.status === 'to-pickup'} onClick={async () => {
      setBusy(true); setError('');
      try {
        if (active.isApi) { const result = await dispatch(completeApiOrder(active.id)); if (!result.ok) { setError(result.error); return; } }
        else if (active.status === 'arrived') dispatch(advanceRiderDelivery({ userKey: rider.userKey, to: 'completed', at: new Date().toISOString() }));
        else { setError('Mark Arrived at Customer before completing delivery.'); return; }
        go(`/rider/deliveries/${safeId(active.id)}/completed`, true);
      } catch { setError('Could not complete this delivery.'); } finally { setBusy(false); }
    }}>{busy ? 'Completing…' : 'Confirm Order Delivered'}</button>
  </section></div>;
}

export function WorkspaceLayout({ page, children }) {
  const { path } = useBrowser();
  const rider = useRider();
  if (page.path.startsWith('/account')) return <AccountLayout>{children}</AccountLayout>;
  if (page.params.orderId && !['OrderPlaced','RateOrder','HelpSupport'].includes(page.name)) return <div className="fw-filter-layout fw-master-detail">
    <OrdersPage partner={page.role === 'partner'} compact /><div>{children}</div>
  </div>;
  if (page.role === 'partner' && page.path.startsWith('/partner/store') || page.role === 'rider' && page.path.startsWith('/rider/profile')) {
    const links = page.role === 'partner' ? [['Store','/partner/store'], ['Edit Restaurant Profile','/partner/store/edit'], ['Documents & Photos','/partner/store/documents'], ['Application Status','/partner/onboarding/status']]
      : [['Rider Profile','/rider/profile'], ['Personal Information','/rider/profile/edit'], ['Documents & Vehicle','/rider/profile/documents']];
    return <div className="fw-filter-layout"><nav className="fw-panel fw-nav" aria-label="Settings sections">{links.map(([label, to]) => <Link key={to} to={to} aria-current={to === path ? 'page' : undefined}>{label}</Link>)}</nav><div>{children}</div></div>;
  }
  if (page.role === 'rider' && (page.params.deliveryId || page.name === 'RiderJobs')) {
    const active = rider.activeDelivery;
    if (page.params.deliveryId && !['RiderCompleted','RiderRate'].includes(page.name) && active && String(active.id) !== page.params.deliveryId) {
      return <p>Delivery not found. <Link to="/rider/jobs">Return to Jobs</Link></p>;
    }
    const delivery = active ? `/rider/deliveries/${safeId(active.id)}` : null;
    return <div className="fw-split"><div>{children}</div><aside className="fw-panel"><h2>{active ? 'Active Delivery' : 'Delivery Jobs'}</h2>
      {active && <><p>{active.restaurant} → {active.customer}</p><p>{active.customerAddress}</p><Link to={delivery}>View Active Delivery</Link></>}
      {!active && <p>{rider.apiOffer ? 'An offer is waiting in Jobs.' : 'No active delivery.'}</p>}
      <div><Link to="/rider/jobs">Back to Jobs</Link></div></aside></div>;
  }
  return children;
}

export const webPages = {
  '/home': Browse, '/search': Browse, '/restaurants/:restaurantId': Browse, '/cart': CartPage, '/checkout': CheckoutPage,
  '/dishes/:dishId': DishPage, '/compare': ComparePage, '/ai': ChatPage,
  '/orders': OrdersPage, '/partner/orders': () => <OrdersPage partner />, '/partner/menu': MenuPage,
  '/partner': OverviewPage,
  '/partner/menu/new': MenuEditor, '/partner/menu/:itemId/edit': MenuEditor,
  '/account': AccountPage, '/account/settings': AccountPage, '/account/addresses': AddressesPage,
  '/account/addresses/new': AddressesPage, '/account/addresses/:addressId/edit': AddressesPage, '/rider/history': History,
  '/partner/onboarding': () => <Onboarding partnerMode />, '/partner/store/documents': () => <Onboarding partnerMode />,
  '/rider/onboarding': Onboarding, '/rider/onboarding/documents': Onboarding,
  '/account/reviews': ReviewTable, '/partner/reviews': () => <ReviewTable partner />,
  '/rider/deliveries/:deliveryId/proof': ProofPage,
};
