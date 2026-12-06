import React, { useState } from 'react';
import { Image } from 'react-native';
import { Icon } from '@foodmind/ui';
import { Link } from './browser';
import { restaurant } from '@foodmind/core';
import { restaurantPhotos } from '@foodmind/mobile/src/data/restaurantPhotos';
import { routes } from '@foodmind/mobile/src/navigation/routes';

export function Brand() {
  return <Link className="fw-brand" to="/"><span className="fw-brand-mark"><Icon name="utensils" /></span>FoodMind</Link>;
}

export function Landing() {
  return <div className="fw-landing">
    <header className="fw-public-header fw-row fw-between"><Brand /><nav className="fw-row" aria-label="FoodMind"><a href="#how-it-works">How it works</a><Link to="/sign-in">Sign In</Link><Link className="fw-button fw-primary" to="/sign-up">Get Started</Link></nav></header>
    <div className="fw-landing-content"><section className="fw-split fw-equal fw-hero">
      <div><span className="fw-kicker">DISCOVER · COMPARE · ORDER</span><h1>Culinary intelligence for your every craving.</h1><p>Discover food tailored to your taste, cravings and preferences.</p><div className="fw-row fw-hero-actions"><Link className="fw-button fw-primary" to="/sign-up">Get Started</Link><Link className="fw-button" to="/sign-in">Sign In</Link></div>
        <div className="fw-row fw-hero-pills"><span className="fw-pill">AI-curated picks</span><span className="fw-pill">Live order tracking</span><span className="fw-pill">Partner &amp; rider portals</span></div></div>
      <Image source={restaurantPhotos[restaurant.image]} accessibilityLabel={restaurant.name} style={{ width: '100%', height: 360, borderRadius: 16 }} />
    </section><section id="how-it-works" className="fw-pipeline">
      {[['For Diners','Discover dishes, compare choices and track your order.','/sign-up','Create Account','bag'],['For Restaurant Partners','Manage your menu and keep orders moving through the kitchen.','/sign-up/partner','Become a Partner','store'],['For Riders','Receive delivery offers and manage pickups and drop-offs.','/become-a-rider','Become a Rider','rider']].map(([title, text, url, label, icon], index) => <article key={title} className="fw-panel fw-how-card"><span className="fw-kicker">STEP 0{index + 1}</span><Icon name={icon} size={24} /><h2>{title}</h2><p>{text}</p><Link to={url}>{label}</Link></article>)}
    </section></div>
  </div>;
}

export function Welcome({ route, navigation, onLogin, onRegister }) {
  const rider = route.name === routes.RIDER_WELCOME;
  const signup = route.name === routes.REGISTER;
  const role = ['partner','rider'].includes(route.params.role) ? route.params.role : 'customer';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);
  const next = route.params.next ? `?next=${encodeURIComponent(route.params.next)}` : '';
  const signupUrl = value => `/sign-up${value === 'customer' ? '' : `/${value}`}${next}`;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const email = data.get('email').trim().toLowerCase();
    const password = data.get('password');
    if (signup && password !== data.get('confirmation')) { setError('Passwords do not match.'); return; }
    if (signup && !data.get('name').trim()) { setError('Please enter your name.'); return; }
    setBusy(true); setError('');
    try {
      if (signup) {
        const result = await onRegister({ name: data.get('name').trim(), email, password }, role);
        // A new account is already signed in; the router then opens that role's workspace.
        if (result.success) { if (!result.signedIn) navigation.replace(routes.LOGIN, { registered: true, email: result.email || email }); }
        else if (result.kind !== 'cancelled') setError(result.message || 'Could not create your account.');
      } else {
        // Wrong credentials, no connection and a server problem each carry their own message (result.kind).
        const result = await onLogin(email, password);
        if (!result.success && result.kind !== 'cancelled') setError(result.message || 'Could not sign you in. Please try again.');
      }
    } catch { setError('Could not complete the request. Please try again.'); }
    finally { setBusy(false); }
  }
  return <div className="fw-welcome">
    <section className="fw-welcome-intro"><Brand /><div><span className="fw-kicker">{rider ? 'RIDER PORTAL' : 'DISCOVER · COMPARE · ORDER'}</span><h1>{rider ? 'Deliver with FoodMind' : 'Culinary intelligence for your every craving.'}</h1><p>{rider ? 'Receive delivery offers, pick up orders, and deliver them to customers.' : 'Sign in or create an account to enter your FoodMind workspace.'}</p></div></section>
    <section className="fw-welcome-action"><div className="fw-auth-card">
      {rider ? <><h2>Become a Rider</h2><div className="fw-row"><Link className="fw-button fw-primary" to={signupUrl('rider')}>Become a Rider</Link><Link to={`/sign-in${next}`}>Sign In</Link></div></> : <>
        <nav className="fw-auth-tabs fw-auth-switch" aria-label="Authentication"><Link aria-current={!signup ? 'page' : undefined} to={`/sign-in${next}`}>Sign In</Link><Link aria-current={signup ? 'page' : undefined} to={signupUrl(role)}>Sign Up</Link></nav>
        <h2>{signup ? 'Create an account' : 'Sign in to FoodMind'}</h2>
        {signup && <nav className="fw-row fw-auth-tabs" aria-label="Account type">{[['customer','Customer'],['partner','Partner'],['rider','Rider']].map(([value,label]) => <Link aria-current={role === value ? 'page' : undefined} key={value} to={signupUrl(value)}>{label}</Link>)}</nav>}
        {!signup && route.params.registered === 'true' && <p role="status">Account created! Enter your password to sign in.</p>}
        <form className="fw-auth-fields" onSubmit={submit}>
          {signup && <label>Full name<input name="name" autoComplete="name" required minLength={2} /></label>}
          <label>Email address<input type="email" required name="email" autoComplete="username" defaultValue={route.params.email} data-testid="login-email" /></label>
          <label htmlFor="fw-auth-password">Password</label><div className="fw-password"><input id="fw-auth-password" name="password" type={show ? 'text' : 'password'} required minLength={6} autoComplete={signup ? 'new-password' : 'current-password'} data-testid="login-password" /><button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button></div>
          {signup && <label>Confirm password<input name="confirmation" type={show ? 'text' : 'password'} required autoComplete="new-password" /></label>}
          {error && <p className="fw-error" role="alert">{error}</p>}
          <button type="submit" className="fw-primary" disabled={busy} data-testid="login-button">{busy ? (signup ? 'Creating account…' : 'Signing in…') : signup ? 'Create Account' : 'Sign In to Workspace'}</button>
        </form>
      </>}
    </div></section>
  </div>;
}
