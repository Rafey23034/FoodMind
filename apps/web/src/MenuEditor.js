import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import FoodThumbnail from '@foodmind/ui/src/components/FoodThumbnail';
import { archivePartnerMenuItem, savePartnerMenuItem, selectMenuCategories, selectMenuItems, uploadImage } from '@foodmind/core';
import { Link, useBrowser } from './browser';
import { confirmAction } from './shared-adapters';

// Add or edit a dish. The menu lives on the server (/partner/menu): the form closes only after the API accepted the change.
export default function MenuEditor({ route }) {
  const { go } = useBrowser(); const dispatch = useDispatch();
  const id = route.params.itemId;
  const existing = useSelector(state => selectMenuItems(state).find(item => item.id === id));
  const categories = useSelector(selectMenuCategories);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState(existing?.imageUrl || null);
  const [uploading, setUploading] = useState(false);
  const back = '/partner/menu';
  if (id && !existing) return <p>Item not found. <Link to={back}>Back to Menu</Link></p>;
  async function choosePhoto(event) {
    const file = event.target.files?.[0];
    if (!file || busy || uploading) return;
    setUploading(true); setError('');
    try {
      const result = await dispatch(uploadImage('menu', file));
      if (!result.ok) { setError(result.error); return; }
      setPhoto(result.image.url); setDirty(true);
    } finally { setUploading(false); }
  }
  async function save(event) {
    event.preventDefault();
    if (busy || uploading) return;
    const form = new FormData(event.currentTarget);
    const get = name => String(form.get(name) ?? '').trim();
    const typed = get('newCategory');
    const category = typed ? categories.find(value => value.toLowerCase() === typed.toLowerCase()) || typed : get('category');
    const price = Number(get('price'));
    if (!get('name') || !category || !Number.isInteger(price) || price <= 0) { setError('Enter an item name, a category, and a whole-rupee price above zero.'); return; }
    setBusy(true); setError('');
    try {
      const result = await dispatch(savePartnerMenuItem({
        id: existing?.id, name: get('name'), category, price, description: get('description'),
        recommended: form.has('recommended'), available: form.has('available'),
        ...(photo && /^https?:\/\//.test(photo) ? { imageUrl: photo } : {}),
      }));
      if (!result.ok) { setError(result.error); return; }
      go(back, true);
    } finally { setBusy(false); }
  }
  async function remove() {
    const result = await dispatch(archivePartnerMenuItem(id));
    if (result.ok) go(back, true); else setError(result.error);
  }
  return <form className="fw-split fw-equal" onChange={() => setDirty(true)} onSubmit={save}>
    <section className="fw-panel fw-form"><h2>Item details</h2>
      <label>Item name<input required name="name" defaultValue={existing?.name} /></label>
      <label>Category<select name="category" defaultValue={existing?.category || categories[0] || 'Burgers'}>{(categories.length ? categories : ['Burgers']).map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Or add a new category<input name="newCategory" /></label>
      <label>Price (Rs.)<input type="number" name="price" required min="1" step="1" defaultValue={existing?.price} /></label>
      <label>Description<textarea name="description" defaultValue={existing?.description} /></label>
    </section>
    <div><section className="fw-panel"><h2>Dish photo</h2>
      {photo ? <img src={photo} alt="Dish photo" width="112" height="112" style={{ objectFit: 'cover', borderRadius: 12 }} /> : <FoodThumbnail dishId={id} symbol={existing?.symbol} size={112} />}
      <label>Choose a photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} disabled={busy || uploading} /></label>
      {uploading && <p className="fw-muted">Uploading photo…</p>}
    </section><section className="fw-panel"><h2>Menu display</h2>
      {[['available', 'Available', existing ? existing.available !== false : true], ['recommended', 'Recommended', existing?.recommended]].map(([name, label, value]) => <label className="fw-toggle" key={name}><input type="checkbox" name={name} defaultChecked={Boolean(value)} />{label}</label>)}
    </section></div>
    <div className="fw-form-footer fw-wide">{error && <span role="alert" className="fw-error">{error}</span>}
      {existing && <button type="button" onClick={() => confirmAction({ title: `Delete ${existing.name}?`, message: 'Customers will no longer see this dish. Past orders keep their details.', confirmLabel: 'Delete', onConfirm: remove })}>Delete</button>}
      <button type="button" onClick={() => dirty ? confirmAction({ title: 'Discard changes?', confirmLabel: 'Discard', onConfirm: () => go(back, true) }) : go(back, true)}>Cancel</button>
      <button className="fw-primary" disabled={busy || uploading}>{busy ? 'Saving…' : existing ? 'Save Changes' : 'Add Item'}</button>
    </div>
  </form>;
}
