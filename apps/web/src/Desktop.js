import React, { useEffect, useState } from 'react';
import { Provider, useDispatch, useSelector } from 'react-redux';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppStorage from '@foodmind/mobile/src/storage/AppStorage';
import { store } from '@foodmind/mobile/src/redux/store';
import { registerWithPassword, signInWithPassword } from '@foodmind/mobile/src/redux/session';
import { syncPartnerData } from '@foodmind/mobile/src/redux/apiThunks';
import { api } from '@foodmind/mobile/src/services/api';
import { apiOrderToLocal } from '@foodmind/mobile/src/redux/apiOrderMap';
import { mergeOrders } from '@foodmind/mobile/src/redux/ordersSlice';
import { routes as r } from '@foodmind/mobile/src/navigation/routes';
import useRider from '@foodmind/mobile/src/components/rider/useRider';
import usePartner from '@foodmind/mobile/src/components/partner/usePartner';
import useRiderRealtime, { RiderLiveContext } from '@foodmind/mobile/src/components/rider/useRiderRealtime';
import { CustomerPreviewContext } from '@foodmind/mobile/src/navigation/PreviewContext';
import { COLORS, RADIUS, TYPOGRAPHY } from '@foodmind/ui';
import { BrowserProvider, Link, useBrowser } from './browser';
import { matchPage, screenUrl } from './routes';
import { ConfirmationHost, DesktopFrame } from './shared-adapters';
import Shell from './Shell';
import { WorkspaceLayout, webPages } from './workspaces';
import './desktop.css';

const homeFor = { customer: '/home', partner: '/partner', rider: '/rider/jobs' };
const tokens = user => Boolean(user?.accessToken || user?.refreshToken);
const canOpen = (page, user) => page && (page.preview ? user.role === 'partner' : page.role === user.role);
const returnPath = search => {
  const path = new URLSearchParams(search).get('next');
  return path?.startsWith('/') && !path.startsWith('//') ? path : null;
};

function Recovery({ title, home = '/' }) {
  return <section className="fw-panel"><h2>{title}</h2><p>Try again or return to FoodMind.</p><div className="fw-row"><button onClick={() => window.location.reload()}>Try again</button><Link to={home}>Go to Home</Link></div></section>;
}

class PageBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <Recovery title="Something went wrong" home={this.props.home} /> : this.props.children; }
}

function RiderLive({ user, children }) {
  const live = useRiderRealtime(tokens(user));
  return <RiderLiveContext.Provider value={live}>{children}</RiderLiveContext.Provider>;
}

function Sync({ user }) {
  const dispatch = useDispatch();
  useEffect(() => {
    if (!tokens(user) || !['partner', 'customer'].includes(user.role)) return undefined;
    let active = true;
    const refresh = () => user.role === 'partner' ? dispatch(syncPartnerData()) : api.orders.list().then(({ orders }) => {
      if (active) dispatch(mergeOrders(orders.map(apiOrderToLocal)));
    }).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [dispatch, user?.email, user?.role, Boolean(tokens(user))]);
  return null;
}

function ResourcePage({ page, user, children }) {
  const dispatch = useDispatch();
  const id = page.params.orderId;
  const remote = Boolean(id && /^\d+$/.test(id) && tokens(user) && !page.preview);
  const key = `${user.email}:${id}`;
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if (!remote) return undefined;
    let active = true;
    (user.role === 'partner' ? api.partner.order(id) : api.orders.get(id))
      .then(({ order }) => { if (active) { dispatch(mergeOrders([apiOrderToLocal(order)])); setLoaded({ key }); } })
      .catch(error => { if (active) setLoaded({ key, error: error.status === 403 || error.status === 404 ? 'Order not found' : 'Could not load this order' }); });
    return () => { active = false; };
  }, [key, remote, dispatch, user.role, id]);
  if (id && /^\d+$/.test(id) && !remote) return <Recovery title="Order not available in preview" home={homeFor[user.role]} />;
  if (remote && loaded?.key !== key) return <div className="fw-skeleton" role="status">Loading order…</div>;
  if (remote && loaded.error) return <Recovery title={loaded.error} home={homeFor[user.role]} />;
  return children;
}

function PageRouter() {
  const router = useBrowser();
  const { path, search, url, go } = router;
  const dispatch = useDispatch();
  const user = useSelector(state => state.auth.user);
  const partner = usePartner();
  const rider = useRider();
  const page = matchPage(path, search);
  const roleHome = user?.role === 'rider' && rider.application.status !== 'Approved' ? (rider.application.status === 'Under review' ? '/rider/onboarding/status' : '/rider/onboarding')
    : user?.role === 'partner' && partner.application.status !== 'Approved' ? (partner.application.status === 'Pending approval' ? '/partner/onboarding/status' : '/partner/onboarding')
      : homeFor[user?.role];
  let redirect;
  if (!user && page && page.role !== 'public') redirect = `/sign-in?next=${encodeURIComponent(url)}`;
  if (user && page?.role === 'public') {
    const target = returnPath(search);
    const dest = target && new URL(target, window.location.origin);
    redirect = dest && dest.origin === window.location.origin && canOpen(matchPage(dest.pathname), user) ? target : roleHome;
  }
  if (user && page && page.role !== 'public' && !canOpen(page, user)) redirect = roleHome;
  if (user && page?.role === user.role && ['/partner/onboarding', '/partner/onboarding/status', '/rider/onboarding', '/rider/onboarding/status'].includes(roleHome)
    && !path.includes('/onboarding') && path !== '/partner/store/documents') redirect = roleHome;

  useEffect(() => { if (redirect) go(redirect, true); }, [redirect]);
  useEffect(() => {
    document.title = page?.title && page.title !== 'FoodMind' ? `${page.title} · FoodMind` : 'FoodMind';
    if (user) document.getElementById('fw-main')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [path, user?.email]);

  const navigateTo = (name, params, replace = false) => {
    let target = screenUrl(name, params, page?.preview);
    if (target && page?.role === 'public') {
      const next = returnPath(search);
      if (next && /^(\/sign-in|\/sign-up(?:\/|\?|$)|\/become-a-rider)/.test(target)) target += `${target.includes('?') ? '&' : '?'}next=${encodeURIComponent(next)}`;
    }
    if (target) go(target, replace === true);
  };
  const navigation = {
    navigate: navigateTo, replace: (name, params) => navigateTo(name, params, true),
    setParams: params => navigateTo(page.name, { ...page.params, ...params }, true),
    reset: ({ routes, index }) => { const target = routes[index ?? routes.length - 1]; navigateTo(target.name, target.params, true); },
    canGoBack: () => Boolean(window.history.state?.foodmind),
    goBack: () => window.history.state?.foodmind ? window.history.back() : go(roleHome || '/', true),
  };
  const props = { navigation, route: { name: page?.name, params: page?.params || {} },
    onLogin: (email, password) => dispatch(signInWithPassword(email, password)),
    onRegister: page?.name === r.RIDER_WELCOME ? () => navigateTo(r.REGISTER, { role: 'rider' }) : (account, role) => dispatch(registerWithPassword(account, role)),
    onSignIn: () => navigateTo(r.LOGIN), onGetStarted: () => navigateTo(r.REGISTER), onRiderRegister: () => navigateTo(r.RIDER_WELCOME),
    onPartnerRegister: () => navigateTo(r.REGISTER, { role: 'partner' }),
  };
  const Screen = webPages[page?.path] || page?.Screen;
  if (redirect) return <div className="fw-skeleton" role="status">Loading FoodMind…</div>;
  if (!user) return <div className="fw-public" onKeyDown={event => {
    if (event.key !== 'Enter' || event.isComposing || !event.target.matches?.('input')) return;
    const button = event.currentTarget.querySelector('[data-testid="login-button"], [data-testid="register-button"], [data-testid="partner-register-button"]');
    if (button && button.getAttribute('aria-disabled') !== 'true') { event.preventDefault(); button.click(); }
  }}><PageBoundary key={path}>{Screen ? <Screen {...props} /> : <Recovery title="Page not found" />}</PageBoundary></div>;
  const content = <>
    <Sync user={user} />
    <Shell user={user} page={page}>
      <PageBoundary key={`${user.email}:${path}`} home={roleHome}>
        {Screen ? <ResourcePage page={page} user={user}><CustomerPreviewContext.Provider value={Boolean(page.preview)}>
          <div className="fw-screen" data-page={page.name}><WorkspaceLayout page={page}><Screen {...props} /></WorkspaceLayout></div>
        </CustomerPreviewContext.Provider></ResourcePage> : <Recovery title="Page not found" home={roleHome} />}
      </PageBoundary>
    </Shell>
  </>;
  return user.role === 'rider' ? <RiderLive user={user}>{content}</RiderLive> : content;
}

const variables = {
  ...Object.fromEntries(Object.entries(COLORS).map(([name, value]) => [`--fm-${name}`, value])),
  ...Object.fromEntries(Object.entries(RADIUS).map(([name, value]) => [`--fm-radius-${name}`, `${value}px`])),
  ...Object.fromEntries(Object.entries(TYPOGRAPHY).flatMap(([name, value]) => [[`--fm-size-${name}`, `${value.fontSize}px`], [`--fm-line-${name}`, `${value.lineHeight}px`], [`--fm-weight-${name}`, value.fontWeight]])),
};

export default function Desktop() {
  return <div className="fw-root" style={variables}><Provider store={store}><SafeAreaProvider><AppStorage>
    <BrowserProvider><DesktopFrame.Provider value><PageRouter /><ConfirmationHost /></DesktopFrame.Provider></BrowserProvider>
  </AppStorage></SafeAreaProvider></Provider></div>;
}
