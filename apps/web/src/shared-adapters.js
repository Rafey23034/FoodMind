import React, { createContext, useContext, useEffect, useState } from 'react';
import NativeFrame from '../../mobile/src/components/ScreenFrame.js';
import { Modal } from './browser';

export const DesktopFrame = createContext(false);

export function ScreenFrame(props) {
  const desktop = useContext(DesktopFrame);
  if (!desktop) return <NativeFrame {...props} />;
  const { subtitle, right, children, error, footer, onBack, backLabel } = props;
  return <div className="fw-shared-frame">
    {subtitle || right || typeof onBack === 'function' ? <div className="fw-row fw-between">{subtitle && <p>{subtitle}</p>}{typeof onBack === 'function' && <button onClick={onBack}>{backLabel || 'Back'}</button>}{right}</div> : null}
    <div className="fw-shared-content">{children}</div>
    {error && <p role="alert" className="fw-error">{error}</p>}
    {footer && <div className="fw-form-footer">{footer}</div>}
  </div>;
}

export function confirmAction(options) {
  const handled = !window.dispatchEvent(new CustomEvent('foodmind-confirm', { detail: options, cancelable: true }));
  if (!handled && window.confirm([options.title, options.message].filter(Boolean).join('\n\n'))) options.onConfirm?.();
}

export function confirmLogout(onConfirm) {
  confirmAction({ title: 'Log out?', message: 'You can sign back in with the same email at any time.', confirmLabel: 'Log Out', onConfirm });
}

export function ConfirmationHost() {
  const [pending, setPending] = useState(null);
  useEffect(() => {
    const show = event => { event.preventDefault(); setPending(event.detail); };
    window.addEventListener('foodmind-confirm', show);
    return () => window.removeEventListener('foodmind-confirm', show);
  }, []);
  if (!pending) return null;
  return <Modal title={pending.title} onClose={() => setPending(null)}>
    {pending.message && <p>{pending.message}</p>}
    <div className="fw-row"><button autoFocus onClick={() => setPending(null)}>Cancel</button><button className="fw-primary" onClick={() => { setPending(null); pending.onConfirm?.(); }}>{pending.confirmLabel || 'Confirm'}</button></div>
  </Modal>;
}
