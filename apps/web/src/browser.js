import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

const Browser = createContext(null);
const current = () => window.location.pathname + window.location.search;

export function BrowserProvider({ children }) {
  const [url, setUrl] = useState(current);
  useEffect(() => {
    const update = () => setUrl(current());
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  function go(to, replace = false) {
    if (!to?.startsWith('/') || to.startsWith('//') || to === current()) return;
    if (new URL(to, window.location.origin).origin !== window.location.origin) return;
    window.history[replace ? 'replaceState' : 'pushState']({ foodmind: true }, '', to);
    setUrl(current());
  }
  const parsed = new URL(url, window.location.origin);
  return <Browser.Provider value={{ url, path: parsed.pathname, search: parsed.search, go }}>{children}</Browser.Provider>;
}

export const useBrowser = () => useContext(Browser);

export function Link({ to, children, onClick, ...props }) {
  const { go } = useBrowser();
  return <a href={to} {...props} onClick={event => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(to);
  }}>{children}</a>;
}

export function Modal({ title, children, onClose, drawer = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => { dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className={drawer ? 'fw-dialog fw-drawer' : 'fw-dialog'} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="fw-dialog-body"><div className="fw-row fw-between"><h2>{title}</h2><button type="button" aria-label="Close" onClick={onClose}>×</button></div>{children}</div>
  </dialog>;
}

export function useSaved(key, initial) {
  const storageKey = `foodmind.web.${key}`;
  const read = () => { try { return JSON.parse(localStorage.getItem(storageKey)) ?? initial; } catch { return initial; } };
  const [entry, setEntry] = useState(() => ({ key: storageKey, value: read() }));
  const value = entry.key === storageKey ? entry.value : read();
  function save(next) {
    setEntry({ key: storageKey, value: next });
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Storage may be disabled. */ }
  }
  return [value, save];
}
