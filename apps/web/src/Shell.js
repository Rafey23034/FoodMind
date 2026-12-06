import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Icon } from '@foodmind/ui';
import { signOut } from '@foodmind/mobile/src/redux/session';
import { selectCartCount } from '@foodmind/mobile/src/redux/cartSlice';
import { selectMyOrders } from '@foodmind/mobile/src/redux/ordersSlice';
import { selectRiderAccount } from '@foodmind/mobile/src/redux/riderSlice';
import { selectPartnerAccount } from '@foodmind/mobile/src/redux/partnerSlice';
import { selectDeliveryAddress } from '@foodmind/mobile/src/redux/addressesSlice';
import { Link, Modal, useBrowser } from './browser';

export const destinations = {
  customer: [['Home','/home','home'], ['Search','/search','search'], ['FoodMind AI','/ai','ai'], ['Cart','/cart','bag'], ['My Orders','/orders','document'], ['Account','/account','user'], ['Help & Support','/help','help']],
  partner: [['Overview','/partner','store'], ['Orders','/partner/orders','document'], ['Manage Menu','/partner/menu','utensils'], ['Reviews','/partner/reviews','star'], ['Store','/partner/store','store']],
  rider: [['Jobs','/rider/jobs','rider'], ['Earnings','/rider/earnings','wallet'], ['Delivery History','/rider/history','clock'], ['Profile','/rider/profile','document'], ['Help & Support','/rider/support','help']],
};

function Palette({ commands, close }) {
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const shown = commands.filter(command => command.label.toLowerCase().includes(term.toLowerCase()));
  const list = useRef(null);
  const run = command => { if (command) { close(); command.run(); } };
  useEffect(() => { list.current?.children[active]?.scrollIntoView?.({ block: 'nearest' }); }, [active]);
  return <Modal title="Command palette" onClose={close}>
    <input autoFocus type="search" aria-label="Find a command" value={term} onChange={event => { setTerm(event.target.value); setActive(0); }} onKeyDown={event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); setActive(Math.max(0, Math.min(shown.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))));
      } else if (event.key === 'Enter') { event.preventDefault(); run(shown[active]); }
    }} />
    <div ref={list} className="fw-command-list">{shown.map(({ label, run: action }, i) => <button key={label} type="button" data-selected={i === active} onClick={() => run({ run: action })}>{label}</button>)}</div>
    {!shown.length && <p role="status">No matching commands.</p>}
  </Modal>;
}

export default function Shell({ user, page, children }) {
  const { path, search, go } = useBrowser();
  const dispatch = useDispatch();
  const [overlay, setOverlay] = useState('');
  const [query, setQuery] = useState('');
  const cartCount = useSelector(selectCartCount);
  const customerOrders = useSelector(selectMyOrders);
  const rider = useSelector(selectRiderAccount);
  const partner = useSelector(selectPartnerAccount);
  const address = useSelector(selectDeliveryAddress);
  const preview = page?.preview;
  const role = preview ? 'customer' : user.role;
  const base = preview ? '/partner/preview' : '';
  const links = destinations[role] || [];
  const close = () => setOverlay('');
  const home = base + (links[0]?.[1] || '/');
  const searchPath = role === 'customer' ? '/search' : role === 'partner' ? '/partner/orders' : '/rider/history';
  const queryInUrl = new URLSearchParams(search).get('q') || '';
  useEffect(() => setQuery(queryInUrl), [path, queryInUrl]);
  const active = links.filter(([, to]) => path === base + to || path.startsWith(`${base}${to}/`)).sort((a, b) => b[1].length - a[1].length)[0];
  const account = role === 'partner' ? '/partner/store' : role === 'rider' ? '/rider/profile' : '/account';
  const commands = [...links.map(([label, to]) => ({ label, run: () => go(base + to) })),
    { label: 'Keyboard shortcuts', run: () => setOverlay('shortcuts') }, { label: 'Notifications', run: () => setOverlay('notifications') }];
  useEffect(() => {
    const keydown = event => {
      if (!event.cancelable || event.defaultPrevented || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      if (event.target.closest?.('input, textarea, select, [contenteditable]') || !(event.target === document.body || event.target.closest?.('.fw-shell'))) return;
      event.preventDefault(); setOverlay(current => current === 'palette' ? '' : current || 'palette');
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, []);
  function nav() {
    return <nav aria-label="Main navigation" className="fw-nav">{links.map(([label, to, icon]) => <Link key={to} to={base + to} aria-current={active?.[1] === to ? 'page' : undefined} aria-label={label} title={label} onClick={close}>
      <Icon name={icon === 'user' ? 'document' : icon} /><span>{label}{to === '/cart' && cartCount ? ` (${cartCount})` : ''}</span>
    </Link>)}</nav>;
  }
  return <div className="fw-shell">
    <a className="fw-skip" href="#fw-main">Skip to content</a>
    <header className="fw-header">
      <button className="fw-nav-trigger" type="button" onClick={() => setOverlay('navigation')}>Menu</button>
      <Link className="fw-header-context" to={home}><span className="fw-header-desktop-label">{role === 'partner' ? 'Partner Portal' : role === 'rider' ? 'Rider Portal' : 'Home'}</span><span className="fw-header-mobile-brand">FoodMind</span></Link>
      <form role="search" onSubmit={event => { event.preventDefault(); go(`${base}${searchPath}${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`); }}>
        <input type="search" aria-label="Search FoodMind" placeholder="Search FoodMind" value={query} onChange={event => setQuery(event.target.value)} />
      </form>
      <div className="fw-header-actions"><button type="button" title="Open command palette (Ctrl/⌘+K)" aria-label="Command palette" onClick={() => setOverlay('palette')}>⌘ K</button>
      <button type="button" aria-label="Notifications" title="Notifications" onClick={() => setOverlay('notifications')}><Icon name="info" /></button>
      <button className="fw-account-trigger" type="button" aria-label="Account menu" aria-haspopup="dialog" title="Account menu" onClick={() => setOverlay('account')}><span className="fw-badge">{user.name?.trim()?.charAt(0) || 'FM'}</span><span>Account ▾</span></button></div>
    </header>
    <aside className="fw-sidebar"><div className="fw-sidebar-brand fw-row"><span className="fw-brand-mark"><Icon name={role === 'partner' ? 'store' : role === 'rider' ? 'rider' : 'utensils'} /></span><div><strong>{role === 'partner' ? partner.profile.name || 'FoodMind' : 'FoodMind'}</strong>{role !== 'customer' && <small>{role.toUpperCase()} PORTAL</small>}</div></div>{nav()}
      {role === 'customer' && <div className="fw-sidebar-delivery"><small>Delivering to</small><strong>{address ? `${address.label} · ${address.city}` : 'Choose an address'}</strong><Link to={`${base}/account/addresses`}>Change address</Link></div>}
    </aside>
    <main id="fw-main" className="fw-main" tabIndex={-1}>
      {preview && <div className="fw-notice">Customer preview · <Link to="/partner/store">Return to Partner Portal</Link></div>}
      <nav aria-label="Breadcrumb" className="fw-breadcrumb"><Link to={home}>{links[0]?.[0] || 'FoodMind'}</Link>
        {active && active[1] !== links[0]?.[1] && base + active[1] !== path ? <> / <Link to={base + active[1]}>{active[0]}</Link></> : null}
        {path !== home && <> / <span aria-current="page">{page?.title || 'Page not found'}</span></>}
      </nav>
      {children}
    </main>
    {overlay === 'palette' && <Palette commands={commands} close={close} />}
    {overlay === 'navigation' && <Modal title="Navigation" drawer onClose={close}>{nav()}</Modal>}
    {overlay === 'account' && <Modal title="Account" onClose={close}><p>{user.email}</p><div className="fw-row"><Link to={base + account} onClick={close}>Account settings</Link><button type="button" onClick={() => setOverlay('logout')}>Log Out</button></div></Modal>}
    {overlay === 'logout' && <Modal title="Log out?" onClose={close}><p>You can sign back in with the same email at any time.</p><div className="fw-row"><button onClick={close}>Cancel</button><button className="fw-primary" onClick={() => { close(); dispatch(signOut()); go('/sign-in', true); }}>Log Out</button></div></Modal>}
    {overlay === 'notifications' && <Modal title="Notifications" onClose={close}>
      {role === 'rider' && rider.apiOffer ? <Link to="/rider/jobs" onClick={close}>Delivery offer · {rider.apiOffer.restaurantName}</Link> : null}
      {role === 'rider' && rider.activeDelivery ? <p><Link to={`/rider/deliveries/${encodeURIComponent(rider.activeDelivery.id)}`} onClick={close}>Active delivery</Link></p> : null}
      {role === 'customer' && !preview && customerOrders.slice(0, 5).map(order => <p key={order.id}><Link to={`/orders/${encodeURIComponent(order.id)}`} onClick={close}>Order #{order.id} · {order.status}</Link></p>)}
      {role === 'partner' ? <p><Link to="/partner/orders" onClick={close}>Check the current order queue</Link></p> : null}
      {(role === 'customer' && (preview || !customerOrders.length) || role === 'rider' && !rider.apiOffer && !rider.activeDelivery) && <p>No order updates right now.</p>}
    </Modal>}
    {overlay === 'shortcuts' && <Modal title="Keyboard shortcuts" onClose={close}><dl><dt>Ctrl/⌘+K</dt><dd>Open the command palette from app controls. If reserved by your browser, use the header button.</dd><dt>Tab / Shift+Tab</dt><dd>Move between controls.</dd><dt>Arrow keys / Enter</dt><dd>Choose a command or activate a focused control.</dd><dt>Escape</dt><dd>Close the current dialog.</dd></dl></Modal>}
  </div>;
}
