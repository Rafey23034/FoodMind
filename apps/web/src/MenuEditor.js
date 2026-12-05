import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import FoodThumbnail from '@foodmind/mobile/src/components/FoodThumbnail';
import { deleteMenuItem, saveMenuItem, selectMenuCategories, selectMenuItems, toggleMenuItem } from '@foodmind/mobile/src/redux/menuSlice';
import { FileDropzone } from './Onboarding';
import { Link, useBrowser } from './browser';
import { confirmAction } from './shared-adapters';

export default function MenuEditor({ route }) {
  const { go } = useBrowser(); const dispatch = useDispatch();
  const id = route.params.itemId;
  const existing = useSelector(state => selectMenuItems(state).find(item => item.id === id));
  const categories = useSelector(selectMenuCategories);
  const hidden = useSelector(state => state.menu.unavailable);
  const [photo, setPhoto] = useState(existing?.photoUri);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const back = '/partner/menu';
  if (id && !existing) return <p>Item not found. <Link to={back}>Back to Menu</Link></p>;
  function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = name => String(form.get(name) ?? '').trim();
    const typed = get('newCategory');
    const category = typed ? categories.find(value => value.toLowerCase() === typed.toLowerCase()) || typed : get('category');
    const price = Number(get('price'));
    if (!get('name') || !category || !Number.isInteger(price) || price <= 0) { setError('Enter an item name, a category, and a whole-rupee price above zero.'); return; }
    const item = {
      ...existing, id: existing?.id || `partner-${Date.now()}`,
      name: get('name'), category, price, description: get('description'), rating: existing?.rating ?? 0,
      tags: existing?.tags || [category.toLowerCase()], symbol: existing?.symbol || '🍽️', photoUri: photo || null,
      recommended: form.has('recommended'), bestseller: form.has('bestseller'), customizations: get('customizations').split(',').map(value => value.trim()).filter(Boolean),
    };
    dispatch(saveMenuItem(item));
    if (form.has('available') !== !hidden.includes(item.id)) dispatch(toggleMenuItem(item.id));
    go(back, true);
  }
  return <form className="fw-split fw-equal" onChange={() => setDirty(true)} onSubmit={save}>
    <section className="fw-panel fw-form"><h2>Item details</h2>
      <label>Item name<input required name="name" defaultValue={existing?.name} /></label>
      <label>Category<select name="category" defaultValue={existing?.category || categories[0] || 'Burgers'}>{(categories.length ? categories : ['Burgers']).map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Or add a new category<input name="newCategory" /></label>
      <label>Price (Rs.)<input type="number" name="price" required min="1" step="1" defaultValue={existing?.price} /></label>
      <label>Description<textarea name="description" defaultValue={existing?.description} /></label>
      <label>Customization choices (comma separated)<input name="customizations" defaultValue={existing?.customizations?.join(', ')} /></label>
    </section>
    <div><section className="fw-panel"><h2>Dish photo</h2>
      {photo ? <img className="fw-proof" src={photo} alt="Dish photo" /> : <FoodThumbnail dishId={id} symbol={existing?.symbol} size={112} />}
      <FileDropzone label="Change photo" imageOnly onFiles={([file]) => { setPhoto(file.uri); setDirty(true); }} />
    </section><section className="fw-panel"><h2>Menu display</h2>
      {[['available','Available', !hidden.includes(id)], ['bestseller','Bestseller', existing?.bestseller], ['recommended','Recommended', existing?.recommended]].map(([name, label, value]) => <label className="fw-toggle" key={name}><input type="checkbox" name={name} defaultChecked={Boolean(value)} />{label}</label>)}
    </section></div>
    <div className="fw-form-footer fw-wide">{error && <span role="alert" className="fw-error">{error}</span>}
      {existing && <button type="button" onClick={() => confirmAction({ title: `Delete ${existing.name}?`, message: 'Customers will no longer see this dish.', confirmLabel: 'Delete', onConfirm: () => { dispatch(deleteMenuItem(id)); go(back, true); } })}>Delete</button>}
      <button type="button" onClick={() => dirty ? confirmAction({ title: 'Discard changes?', confirmLabel: 'Discard', onConfirm: () => go(back, true) }) : go(back, true)}>Cancel</button>
      <button className="fw-primary">{existing ? 'Save Changes' : 'Add Item'}</button>
    </div>
  </form>;
}
