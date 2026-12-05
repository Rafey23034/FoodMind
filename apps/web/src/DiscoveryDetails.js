import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Image } from 'react-native';
import { restaurant, makeCartItem, formatPrice, pricing, ratingLabel } from '@foodmind/mobile/src/data/catalog';
import { getFoodPhoto } from '@foodmind/mobile/src/data/foodPhotos';
import { selectAvailableItems, selectMenuItems } from '@foodmind/mobile/src/redux/menuSlice';
import { addItem } from '@foodmind/mobile/src/redux/cartSlice';
import { selectIsFavorite, toggleFavorite } from '@foodmind/mobile/src/redux/customerSlice';
import { userKey } from '@foodmind/mobile/src/redux/userKey';
import { CHAT_STARTERS, historyForServer, localChatReply } from '@foodmind/mobile/src/data/aiChat';
import { requestAIChat } from '@foodmind/mobile/src/services/aiRecommendations';
import { Link, Modal, useBrowser } from './browser';
import { useFilters } from './DataTable';

const esc = encodeURIComponent;
const chats = new Map();
const useBase = () => useBrowser().path.startsWith('/partner/preview') ? '/partner/preview' : '';

export function DishPage({ route }) {
  const base = useBase();
  const dispatch = useDispatch();
  const user = useSelector(state => state.auth.user);
  const id = route.params.dishId;
  const dish = useSelector(state => selectMenuItems(state).find(item => item.id === id));
  const unavailable = useSelector(state => state.menu.unavailable.includes(id));
  const favorite = useSelector(state => selectIsFavorite(state, id));
  const [zoom, setZoom] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [extra, setExtra] = useState(false);
  const [message, setMessage] = useState('');
  if (!dish) return <section className="fw-panel"><h2>Dish not found</h2><Link to={`${base}/home`}>Browse menu</Link></section>;
  const photo = getFoodPhoto(dish);
  const picture = <Image accessibilityLabel={dish.name} resizeMode="contain" source={photo} style={{ width: '100%', height: 320 }} />;
  return <div className="fw-split fw-seven-five">
    <section className="fw-panel">{photo ? <button className="fw-zoom" aria-label={`Zoom ${dish.name} photo`} onClick={() => setZoom(true)}>{picture}</button> : <p>{dish.symbol}</p>}</section>
    <section className="fw-panel"><p>{dish.bestseller ? 'BESTSELLER' : dish.recommended ? 'FOODMIND PICK' : dish.category}</p><h2>{dish.name}</h2><p>{restaurant.name} · ★ {ratingLabel(dish)}</p><p>{dish.description}</p>
      <button aria-pressed={favorite} onClick={() => dispatch(toggleFavorite({ userKey: userKey(user), dishId: dish.id }))}>{favorite ? 'Remove from favourites' : 'Save to favourites'}</button>
      {unavailable ? <p>Currently unavailable</p> : <form className="fw-form" onSubmit={event => {
        event.preventDefault(); dispatch(addItem(makeCartItem(dish, Number(quantity), extra))); setMessage(`${quantity} × ${dish.name} added to cart`);
      }}><h3>Customize</h3>{dish.tags?.includes('chicken') ? <label className="fw-toggle"><input type="checkbox" checked={extra} onChange={event => setExtra(event.target.checked)} />Extra Chicken · + {formatPrice(pricing.extraChicken)}</label> : <p>No customizations available for this dish.</p>}
        <label>Quantity<input type="number" min="1" max="99" required value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
        <button className="fw-primary">Add to cart · {formatPrice((dish.price + (extra ? pricing.extraChicken : 0)) * Number(quantity))}</button>
      </form>}
      {message && <p role="status">{message} · <Link to={`${base}/cart`}>View cart</Link></p>}
    </section>
    {zoom && <Modal title={dish.name} onClose={() => setZoom(false)}>{picture}</Modal>}
  </div>;
}

export function ComparePage() {
  const base = useBase();
  const { go, params, change } = useFilters();
  const dispatch = useDispatch();
  const items = useSelector(selectAvailableItems);
  const keys = ['left', 'right'];
  const pair = keys.map((key, i) => items.find(item => item.id === params.get(key)) || items[i]);
  if (items.length < 2) return <p>Browse the menu for more dishes to compare.</p>;
  const best = [...pair].sort((a, b) => b.rating - a.rating || a.price - b.price)[0];
  return <section className="fw-panel"><p>Based on the current menu's price and rating.</p><div className="fw-table-scroll" tabIndex={0} aria-label="Dish comparison"><table>
    <thead><tr><th scope="col">Dish</th>{pair.map((dish, i) => <th scope="col" key={keys[i]}><select aria-label={i ? 'Second dish' : 'First dish'} value={dish.id} onChange={event => change({ [keys[i]]: event.target.value })}>
      {items.map(item => <option key={item.id} value={item.id} disabled={pair[1 - i]?.id === item.id}>{item.name}</option>)}
    </select></th>)}</tr></thead>
    <tbody>{[['Customer rating', dish => `${ratingLabel(dish)} ★`], ['Price', dish => formatPrice(dish.price)], ['Category', dish => dish.category]].map(([label, value]) => <tr key={label}><th scope="row">{label}</th>{pair.map((dish, i) => <td key={keys[i]}>{value(dish)}</td>)}</tr>)}</tbody>
  </table></div><p>Best match: <strong>{best.name}</strong></p><button className="fw-primary" onClick={() => { dispatch(addItem(makeCartItem(best))); go(`${base}/cart`); }}>Add {best.name} · {formatPrice(best.price)}</button></section>;
}

export function ChatPage({ route }) {
  const base = useBase();
  const user = useSelector(state => state.auth.user);
  const items = useSelector(selectAvailableItems);
  const cacheKey = `${userKey(user)}:${base}`;
  const [messages, setMessages] = useState(() => chats.get(cacheKey) || []);
  const [input, setInput] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const pending = useRef(false);
  const auto = useRef(null);
  const last = messages.findLast(message => message.role === 'assistant');
  function update(next) { setMessages(next); chats.set(cacheKey, next); }
  async function send(raw) {
    const prompt = raw.trim();
    if (!prompt || pending.current) return;
    const run = generation.current;
    pending.current = true; setBusy(true); setInput('');
    const history = historyForServer(messages);
    const next = [...messages, { role: 'user', text: prompt }]; update(next);
    let result; let offline = false;
    try { result = await requestAIChat({ prompt, history, menu: items }); }
    catch { result = localChatReply(items, prompt, history); offline = true; }
    if (generation.current !== run) return;
    pending.current = false; setBusy(false); setExpanded(false); setChosen(null);
    update([...next, { ...result, role: 'assistant', status: 'done', offline }]);
  }
  const prompt = route.params.prompt;
  useEffect(() => {
    if (prompt && auto.current !== prompt) { auto.current = prompt; send(prompt); }
  }, [prompt]);
  const result = messages[chosen] || last;
  const picks = (result?.recommendations || []).map(pick => ({ ...pick, dish: items.find(item => item.id === pick.dishId) })).filter(pick => pick.dish);
  return <div className="fw-split fw-five-seven">
    <section className="fw-panel"><div className="fw-row fw-between"><h2>Conversation</h2><button onClick={() => { generation.current++; pending.current = false; setBusy(false); setExpanded(false); setChosen(null); update([]); setInput(''); }}>New chat</button></div>
      <div className="fw-chat-log" aria-live="polite">{messages.map((message, index) => <div className="fw-record" key={index}><strong>{message.role === 'user' ? 'You' : 'FoodMind AI'}</strong><p>{message.text || message.reply}</p>{message.offline && <small>Local suggestions</small>}
        {message.role === 'assistant' && <div className="fw-row">{['up','down'].map(value => <button aria-pressed={message.feedback === value} key={value} onClick={() => update(messages.map((entry, i) => i === index ? { ...entry, feedback: entry.feedback === value ? null : value } : entry))}>{value === 'up' ? 'Helpful' : 'Not helpful'}</button>)}
          {message.recommendations?.length > 0 && <button aria-pressed={result === message} onClick={() => { setChosen(index); setExpanded(false); }}>View recommendations</button>}</div>}</div>)}{busy && <p role="status">Looking through the menu…</p>}</div>
      {!busy && <div className="fw-row">{(messages.length ? last?.suggestions || [] : CHAT_STARTERS.map(item => item.text)).map(text => <button key={text} onClick={() => send(text)}>{text}</button>)}</div>}
      <form className="fw-chat-compose" onSubmit={event => { event.preventDefault(); send(input); }}><input aria-label="Message FoodMind AI" placeholder="Describe what you're craving" maxLength={200} value={input} onChange={event => setInput(event.target.value)} /><button disabled={busy || !input.trim()} className="fw-primary">Send</button></form><small>FoodMind AI can make mistakes.</small>
    </section>
    <section className="fw-panel fw-ai-match"><span className="fw-kicker">FOODMIND AI</span><h2>{result?.title || 'Recommendations'}</h2>
      {!picks.length && <p>{result ? 'No matching dishes.' : 'Ask FoodMind AI to find your next meal.'}</p>}
      {picks.slice(0, expanded ? picks.length : 4).map(({ dish, reason }) => <div className="fw-record" key={dish.id}><Link to={`${base}/dishes/${esc(dish.id)}`}>{dish.name}</Link> · {formatPrice(dish.price)}<p>{reason}</p></div>)}
      <div className="fw-row">{picks.length > 4 && <button onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Show more'}</button>}{picks.length > 1 && <Link to={`${base}/compare?left=${esc(picks[0].dish.id)}&right=${esc(picks[1].dish.id)}`}>Compare Dishes</Link>}</div>
    </section>
  </div>;
}
