import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Radio,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import StarIcon from '@mui/icons-material/Star';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import CheckIcon from '@mui/icons-material/Check';
import TwoWheelerIcon from '@mui/icons-material/TwoWheeler';
import HomeIcon from '@mui/icons-material/Home';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import StickyNote2OutlinedIcon from '@mui/icons-material/StickyNote2Outlined';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import {
  addItem,
  changeQuantity,
  checkout,
  clearCart,
  formatPrice,
  isClosedOrder,
  makeCartItem,
  orderEtaText,
  orderStatusLabel,
  partnerStage,
  ratingLabel,
  refreshQuote,
  removeItem,
  riderLine,
  selectAvailableItems,
  selectBill,
  selectCartKey,
  selectCartLines,
  selectCartNote,
  selectCatalogRestaurant,
  selectCatalogRestaurants,
  selectCheckoutTotals,
  selectDeliveryAddress,
  selectMenuCategories,
  selectMenuItems,
  selectMyOrder,
  selectQuote,
  selectRestaurantOnline,
  selectVoucherId,
  selectVouchers,
  setCartNote,
  setVoucher,
  syncVouchers,
  userKey,
} from '@foodmind/core';
import { CHAT_STARTERS, historyForServer, localChatReply } from '@foodmind/mobile/src/data/aiChat';
import { requestAIChat } from '@foodmind/mobile/src/services/aiRecommendations';
import { searchDishes } from '@foodmind/mobile/src/data/discovery';
import { getFoodPhoto } from '@foodmind/mobile/src/data/foodPhotos';
import { restaurantPhotos } from '@foodmind/mobile/src/data/restaurantPhotos';
import { Link, useBrowser } from '../browser';
import { useFilters } from '../DataTable';
import { confirmAction } from '../shared-adapters';
import {
  CardPanel,
  FM_COLORS,
  FoodPhotoBox,
  PageTitleHeader,
  StatusPill,
  StitchToast,
} from '../muiTheme';
import LiveOrderMap from '@foodmind/mobile/src/components/map/LiveOrderMap';

const esc = encodeURIComponent;
const chats = new Map();

function useBasePath() {
  return useBrowser().path.startsWith('/partner/preview') ? '/partner/preview' : '';
}

// The optional delivery instruction: kept in the cart and sent with the order, so there is nothing to save separately.
function useCartNote() {
  const dispatch = useDispatch();
  const note = useSelector(selectCartNote);
  return [note, value => dispatch(setCartNote(value))];
}

/* ============================================================================
 * 1. CUSTOMER HOME & SEARCH (/home, /search, /restaurants/:restaurantId)
 * ========================================================================== */
export function CustomerBrowse({ route }) {
  const base = useBasePath();
  const { params, change, go } = useFilters();
  const preview = base === '/partner/preview';
  const dispatch = useDispatch();

  const user = useSelector(state => state.auth.user);
  const allItems = useSelector(selectAvailableItems);
  const categories = useSelector(selectMenuCategories);
  const catalogRestaurants = useSelector(selectCatalogRestaurants);
  const address = useSelector(selectDeliveryAddress);

  const [craving, setCraving] = useState('');
  const [toast, setToast] = useState('');

  const home = route.name === 'HomeFeed';
  const venue = route.name === 'RestaurantDetail';
  const q = params.get('q') || '';
  const kind = params.get('kind') || '';
  const selected = params.get('category') || '';

  const allVenues = catalogRestaurants;
  const currentVenue = venue
    ? allVenues.find(v => String(v.id) === String(route.params?.restaurantId)) || allVenues[0]
    : allVenues[0];
  // A restaurant page lists only that restaurant's dishes; Home and Search cover every restaurant.
  const items = venue ? allItems.filter(dish => String(dish.restaurantId) === String(currentVenue.id)) : allItems;
  const online = venue ? currentVenue.isOpen !== false : allVenues.some(v => v.isOpen !== false);

  const matchingVenues = !venue && kind !== 'Dishes'
    ? allVenues.filter(v => {
        if (!q.trim()) return true;
        return `${v.name} ${v.cuisine || ''}`.toLowerCase().includes(q.trim().toLowerCase());
      })
    : [];

  const matches = (kind === 'Restaurants' ? [] : searchDishes(items, q)).filter(
    dish => (!selected || dish.category === selected) && (kind !== '4.5+' || dish.rating >= 4.5),
  );
  const recommended = matches.filter(dish => dish.recommended);
  const dishes = home && !selected && !q ? (recommended.length ? recommended : matches).slice(0, 4) : matches;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = (user?.name || 'Demo').split(/\s+/)[0];
  const deliveryZone = address ? `${address.label} · ${address.city}` : 'Home · Lahore';

  const handleAdd = dish => {
    dispatch(addItem(makeCartItem(dish)));
    setToast(`Added ${dish.name} to Cart`);
  };

  const handleAiSubmit = event => {
    event.preventDefault();
    go(`${base}/ai${craving.trim() ? `?prompt=${esc(craving.trim())}` : ''}`);
  };

  return (
    <Stack spacing={3.5}>
      {/* Page Title */}
      {home ? (
        <PageTitleHeader
          title={`${greeting}, ${firstName}`}
          subtitle={`Fresh local kitchens delivering to ${deliveryZone}`}
          sx={{ mb: 0 }}
        />
      ) : (
        <PageTitleHeader
          kicker={venue ? 'RESTAURANT' : 'DISCOVER'}
          title={venue ? currentVenue.name : 'Search Dishes & Kitchens'}
          subtitle={
            venue
              ? `${currentVenue.cuisine} · ${currentVenue.time} · ★ ${currentVenue.rating ?? 'New'}`
              : 'Find dishes by name, category, rating, or craving.'
          }
          actions={
            <Button
              component={Link}
              to={`${base}/ai${q ? `?prompt=${esc(q)}` : ''}`}
              variant="outlined"
              startIcon={<AutoAwesomeIcon sx={{ color: FM_COLORS.primary }} />}
            >
              Ask FoodMind AI
            </Button>
          }
          sx={{ mb: 0 }}
        />
      )}

      {!online ? (
        <Alert severity="warning" sx={{ borderRadius: '12px' }}>
          {venue ? currentVenue.name : 'All restaurants'} {venue ? 'is' : 'are'} offline right now. You can browse the menu; checkout opens when a kitchen resumes orders.
        </Alert>
      ) : null}

      {/* Compact Horizontal FoodMind AI Craving Assistant Card */}
      {home ? (
        <Paper sx={{ p: { xs: 2.25, md: 2.75 }, borderRadius: '16px' }}>
          <Stack
            direction={{ xs: 'column', lg: 'row' }} spacing={2.5} sx={{ justifyContent: "space-between", alignItems: { xs: 'stretch', lg: 'center' } }}
          >
            <Stack direction="row" spacing={2} sx={{ alignItems: "flex-start" }}>
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: '12px',
                  bgcolor: FM_COLORS.primaryLight,
                  border: `1px solid ${FM_COLORS.primaryBorder}`,
                  color: FM_COLORS.primary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <AutoAwesomeIcon />
              </Box>
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  FoodMind AI Craving Assistant
                </Typography>
                <Stack direction="row" sx={{ mt: 1, flexWrap: "wrap", gap: 1 }}>
                  {['High-protein under Rs. 900', 'Fast under 20 min', 'Spicy Halal BBQ'].map(chip => (
                    <Chip
                      key={chip}
                      label={chip}
                      size="small"
                      clickable
                      onClick={() => setCraving(chip)}
                      sx={{
                        bgcolor: FM_COLORS.inputBackground,
                        border: `1px solid ${FM_COLORS.border}`,
                        fontWeight: 500,
                        '&:hover': { bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, borderColor: FM_COLORS.primaryBorder },
                      }}
                    />
                  ))}
                </Stack>
              </Box>
            </Stack>

            <Box
              component="form"
              onSubmit={handleAiSubmit}
              sx={{ display: 'flex', gap: 1.25, flex: 1, maxWidth: { lg: 440 } }}
            >
              <TextField
                fullWidth
                size="small"
                value={craving}
                onChange={e => setCraving(e.target.value)}
                placeholder="Tell AI what you're craving..."
                slotProps={{ htmlInput: { 'aria-label': 'Describe your craving' } }}
              />
              <Button type="submit" variant="contained" sx={{ whiteSpace: 'nowrap', px: 2.75 }}>
                Ask AI
              </Button>
            </Box>
          </Stack>
        </Paper>
      ) : null}

      {/* Search / Category Toolbar */}
      <Stack spacing={2}>
        {!home && !venue ? (
          <Paper sx={{ p: 2 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
              <TextField
                size="small"
                placeholder="Filter dishes or restaurants..."
                value={q}
                onChange={e => change({ q: e.target.value })}
                sx={{ minWidth: { sm: 240 }, flex: 1 }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon sx={{ fontSize: 18, color: FM_COLORS.textSecondary }} />
                      </InputAdornment>
                    ),
                  },
                }}
              />
              <Select
                size="small"
                displayEmpty
                value={kind}
                onChange={e => change({ kind: e.target.value })}
                sx={{ minWidth: 160, borderRadius: '10px', bgcolor: FM_COLORS.inputBackground }}
              >
                <MenuItem value="">All Types</MenuItem>
                <MenuItem value="Dishes">Dishes Only</MenuItem>
                <MenuItem value="Restaurants">Restaurants Only</MenuItem>
                <MenuItem value="4.5+">Top Rated (4.5+)</MenuItem>
              </Select>
              {(q || selected || kind) ? (
                <Button variant="text" onClick={() => change({ q: '', category: '', kind: '' })}>
                  Reset Filters
                </Button>
              ) : null}
            </Stack>
          </Paper>
        ) : null}

        <Stack
          direction="row"
          spacing={1}
          aria-label="Cuisine categories"
          sx={{ overflowX: 'auto', pb: 0.5 }}
        >
          {['All', ...categories].map(category => {
            const active = (selected || 'All') === category;
            return (
              <Button
                key={category}
                size="small"
                variant={active ? 'contained' : 'outlined'}
                aria-pressed={active}
                onClick={() => change({ category: category === 'All' ? '' : category })}
                sx={{
                  borderRadius: '999px',
                  px: 2.25,
                  py: 0.75,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {category}
              </Button>
            );
          })}
        </Stack>
      </Stack>

      {/* Featured Restaurants (Balanced Grid adapting cleanly to actual count) */}
      {!venue && matchingVenues.length > 0 ? (
        <Box>
          <Stack direction="row" sx={{ mb: 2, justifyContent: "space-between", alignItems: "center" }}>
            <Typography variant="h6" sx={{ fontSize: "1.15rem" }}>Featured Restaurants</Typography>
            <Typography
              component={Link}
              to={`${base}/search?kind=Restaurants`}
              variant="body2"
              sx={{ color: FM_COLORS.primaryDark, fontWeight: 700, textDecoration: 'none' }}
            >
              View all
            </Typography>
          </Stack>

          <Grid container spacing={2.25}>
            {matchingVenues.slice(0, 4).map(v => {
              const colMd = matchingVenues.length === 1 ? 12 : matchingVenues.length === 2 ? 6 : matchingVenues.length === 3 ? 4 : 3;
              const isSingle = matchingVenues.length === 1;
              return (
                <Grid key={v.id || v.name} size={{ xs: 12, sm: isSingle ? 12 : 6, md: colMd }}>
                  <Paper
                    component={Link}
                    to={`${base}/restaurants/${esc(v.id)}`}
                    sx={{
                      display: 'flex',
                      flexDirection: isSingle ? { xs: 'column', md: 'row' } : 'column',
                      overflow: 'hidden',
                      textDecoration: 'none',
                      color: 'inherit',
                      transition: 'box-shadow 180ms ease',
                      '&:hover': { boxShadow: '0 6px 18px rgba(33,27,24,0.08)' },
                    }}
                  >
                    <Box sx={{ position: 'relative', width: isSingle ? { xs: '100%', md: 340 } : '100%', flexShrink: 0 }}>
                      <FoodPhotoBox
                        source={restaurantPhotos[v.image]}
                        symbol={v.symbol}
                        alt={v.name}
                        height={isSingle ? 190 : 164}
                      />
                      <StatusPill
                        label={v.isOpen !== false ? 'Open' : 'Closed'}
                        tone={v.isOpen !== false ? 'success' : 'neutral'}
                        sx={{ position: 'absolute', top: 12, left: 12 }}
                      />
                    </Box>
                    <Box sx={{ p: 2.25, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <Box>
                        <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                            {v.name}
                          </Typography>
                          <Chip
                            size="small"
                            icon={<StarIcon sx={{ fontSize: '14px !important', color: `${FM_COLORS.primary} !important` }} />}
                            label={v.rating ?? 'New'}
                            sx={{
                              height: 24,
                              bgcolor: FM_COLORS.inputBackground,
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                              borderRadius: '8px',
                            }}
                          />
                        </Stack>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, fontVariantNumeric: 'tabular-nums' }}>
                          {v.cuisine} · {v.time}
                        </Typography>
                        {isSingle ? (
                          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                            {v.description}
                          </Typography>
                        ) : null}
                      </Box>
                      {isSingle ? (
                        <Typography variant="caption" sx={{ color: FM_COLORS.primaryDark, fontWeight: 700, mt: 1.5, display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                          Explore full menu <ArrowForwardIcon sx={{ fontSize: 14 }} />
                        </Typography>
                      ) : null}
                    </Box>
                  </Paper>
                </Grid>
              );
            })}
          </Grid>
        </Box>
      ) : null}

      {/* Venue Description on /restaurants/:id */}
      {venue ? (
        <CardPanel sx={{ p: 2.5 }}>
          <Typography variant="body2" color="text.secondary">
            {currentVenue.description}
          </Typography>
        </CardPanel>
      ) : null}

      {/* Popular Dishes / Search Grid (Balanced 4 columns) */}
      <Box sx={{ pb: 2 }}>
        <Stack direction="row" sx={{ mb: 2, justifyContent: "space-between", alignItems: "center" }}>
          <Typography variant="h6" sx={{ fontSize: "1.15rem" }}>
            {venue ? 'Explore Menu' : home ? 'Popular Dishes Near You' : `Dishes (${dishes.length})`}
          </Typography>
          {home ? (
            <Typography
              component={Link}
              to={`${base}/search`}
              variant="body2"
              sx={{ color: FM_COLORS.primaryDark, fontWeight: 700, textDecoration: 'none' }}
            >
              See menu
            </Typography>
          ) : null}
        </Stack>

        {!dishes.length ? (
          <CardPanel sx={{ textAlign: 'center', py: 5 }}>
            <Typography variant="h6" gutterBottom>No matching dishes</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              Try another search term, clear filters, or ask FoodMind AI for smart alternatives.
            </Typography>
            <Stack direction="row" spacing={1.5} sx={{ justifyContent: "center" }}>
              <Button variant="outlined" onClick={() => change({ q: '', category: '', kind: '' })}>Clear Filters</Button>
              <Button component={Link} to={`${base}/ai?prompt=${esc(q)}`} variant="contained">
                Ask FoodMind AI
              </Button>
            </Stack>
          </CardPanel>
        ) : (
          <Grid container spacing={2.25}>
            {dishes.map(dish => (
              <Grid key={dish.id} size={{ xs: 12, sm: 6, lg: 3 }}>
                <Paper sx={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', overflow: 'hidden' }}>
                  <Box>
                    <Box
                      component={Link}
                      to={`${base}/dishes/${esc(dish.id)}`}
                      aria-label={`Open ${dish.name}`}
                      sx={{ position: 'relative', display: 'block', textDecoration: 'none' }}
                    >
                      <FoodPhotoBox source={getFoodPhoto(dish)} symbol={dish.symbol} alt={dish.name} height={176} />
                      <Chip
                        size="small"
                        label={dish.prepTime || `${dish.rating ? `★ ${dish.rating}` : 'Popular'}`}
                        sx={{
                          position: 'absolute',
                          bottom: 10,
                          left: 10,
                          bgcolor: 'rgba(255,255,255,0.95)',
                          color: FM_COLORS.text,
                          fontWeight: 700,
                          fontSize: '0.72rem',
                          height: 24,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      />
                    </Box>
                    <Box sx={{ p: 2 }}>
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                        {dish.restaurant} · {dish.category}
                      </Typography>
                      <Typography
                        component={Link}
                        to={`${base}/dishes/${esc(dish.id)}`}
                        variant="subtitle1"
                        sx={{
                          display: 'block',
                          fontWeight: 700,
                          color: FM_COLORS.text,
                          textDecoration: 'none',
                          mt: 0.4,
                          '&:hover': { color: FM_COLORS.primaryDark },
                        }}
                      >
                        {dish.name}
                      </Typography>
                      <Typography variant="subtitle1" sx={{ mt: 1, fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                        {formatPrice(dish.price)}
                      </Typography>
                    </Box>
                  </Box>

                  {!preview ? (
                    <Box sx={{ px: 2, pb: 2 }}>
                      <Button
                        fullWidth
                        variant="contained"
                        size="medium"
                        onClick={() => handleAdd(dish)}
                        sx={{ borderRadius: '10px' }}
                      >
                        + Add to Cart
                      </Button>
                    </Box>
                  ) : null}
                </Paper>
              </Grid>
            ))}
          </Grid>
        )}
      </Box>

      <StitchToast open={Boolean(toast)} message={toast} onClose={() => setToast('')} />
    </Stack>
  );
}

/* ============================================================================
 * 2. FOODMIND AI ASSISTANT & COMPARISON TRAY (/ai)
 * ========================================================================== */
export function CustomerAIPage({ route }) {
  const base = useBasePath();
  const dispatch = useDispatch();
  const user = useSelector(state => state.auth.user);
  const items = useSelector(selectAvailableItems);
  const cacheKey = `${userKey(user)}:${base}`;

  const [messages, setMessages] = useState(() => chats.get(cacheKey) || []);
  const [input, setInput] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [compareIds, setCompareIds] = useState([]);
  const [toast, setToast] = useState('');

  const generation = useRef(0);
  const pending = useRef(false);
  const auto = useRef(null);

  const last = messages.findLast(m => m.role === 'assistant');
  const update = next => {
    setMessages(next);
    chats.set(cacheKey, next);
  };

  async function send(raw) {
    const prompt = raw.trim();
    if (!prompt || pending.current) return;
    const run = generation.current;
    pending.current = true;
    setBusy(true);
    setInput('');
    const history = historyForServer(messages);
    const next = [...messages, { role: 'user', text: prompt }];
    update(next);
    let result;
    let offline = false;
    try {
      result = await requestAIChat({ prompt, history, menu: items });
    } catch {
      result = localChatReply(items, prompt, history);
      offline = true;
    }
    if (generation.current !== run) return;
    pending.current = false;
    setBusy(false);
    setExpanded(false);
    setChosen(null);
    update([...next, { ...result, role: 'assistant', status: 'done', offline }]);
  }

  const promptParam = route?.params?.prompt;
  useEffect(() => {
    if (promptParam && auto.current !== promptParam) {
      auto.current = promptParam;
      send(promptParam);
    }
  }, [promptParam]);

  const result = messages[chosen] || last;
  const picks = (result?.recommendations || [])
    .map(pick => ({ ...pick, dish: items.find(item => item.id === pick.dishId) }))
    .filter(pick => pick.dish);

  useEffect(() => {
    if (picks.length >= 2) setCompareIds([picks[0].dish.id, picks[1].dish.id]);
    else if (picks.length === 1) setCompareIds([picks[0].dish.id]);
    else setCompareIds([]);
  }, [result]);

  const comparedDishes = compareIds
    .map(id => items.find(i => i.id === id))
    .filter(Boolean)
    .slice(0, 2);

  const toggleCompare = dishId => {
    setCompareIds(prev => {
      if (prev.includes(dishId)) return prev.filter(id => id !== dishId);
      return [...prev.slice(-1), dishId];
    });
  };

  const quickPrompts = messages.length ? (last?.suggestions || []) : CHAT_STARTERS.map(s => s.text);

  return (
    <Box sx={{ pb: comparedDishes.length ? 14 : 2 }}>
      <PageTitleHeader
        title="FoodMind AI Assistant"
        subtitle="Describe your craving, budget in Rs., or dietary mood to compare tailored dishes."
        actions={
          <Button
            variant="outlined"
            startIcon={<AddIcon />}
            onClick={() => {
              generation.current++;
              pending.current = false;
              setBusy(false);
              setExpanded(false);
              setChosen(null);
              update([]);
              setInput('');
            }}
          >
            New Chat
          </Button>
        }
      />

      <Grid container spacing={3} sx={{ alignItems: "flex-start" }}>
        {/* Left: Conversation Panel (5 cols) */}
        <Grid size={{ xs: 12, lg: 5 }}>
          <Paper sx={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <Box sx={{ p: 2, bgcolor: FM_COLORS.inputBackground, borderBottom: `1px solid ${FM_COLORS.border}` }}>
              <Typography variant="caption" sx={{ color: FM_COLORS.textSecondary, fontWeight: 700, letterSpacing: '0.06em', display: 'block', mb: 1.25 }}>
                QUICK CRAVING PROMPTS
              </Typography>
              <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
                {quickPrompts.map((text, idx) => (
                  <Chip
                    key={text}
                    size="small"
                    clickable
                    label={text}
                    onClick={() => send(text)}
                    sx={
                      idx === 0 && !messages.length
                        ? { bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, border: `1px solid ${FM_COLORS.primaryBorder}` }
                        : { bgcolor: FM_COLORS.surface, border: `1px solid ${FM_COLORS.border}` }
                    }
                  />
                ))}
              </Stack>
            </Box>

            <Stack spacing={2} aria-live="polite" sx={{ p: 2.5, minHeight: 280, maxHeight: 420, overflowY: 'auto' }}>
              {!messages.length ? (
                <Box sx={{ my: 'auto', textAlign: 'center', py: 4 }}>
                  <AutoAwesomeIcon sx={{ fontSize: 32, color: FM_COLORS.primary, mb: 1 }} />
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Ask anything about the menu</Typography>
                  <Typography variant="body2" color="text.secondary">
                    Tap a starter prompt above or type your craving below.
                  </Typography>
                </Box>
              ) : null}

              {messages.map((message, index) => (
                <Box key={index} sx={{ display: 'flex', justifyContent: message.role === 'user' ? 'flex-end' : 'flex-start' }}>
                  {message.role === 'user' ? (
                    <Box
                      sx={{
                        maxWidth: '85%',
                        px: 2,
                        py: 1.25,
                        borderRadius: '14px 14px 4px 14px',
                        bgcolor: FM_COLORS.primary,
                        color: '#FFFFFF',
                        fontSize: '0.875rem',
                        fontWeight: 500,
                      }}
                    >
                      {message.text}
                    </Box>
                  ) : (
                    <Stack direction="row" spacing={1.25} sx={{ maxWidth: '92%', alignItems: "flex-start" }}>
                      <Box
                        sx={{
                          width: 28,
                          height: 28,
                          borderRadius: '8px',
                          bgcolor: FM_COLORS.primaryLight,
                          color: FM_COLORS.primary,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          mt: 0.25,
                        }}
                      >
                        <AutoAwesomeIcon sx={{ fontSize: 16 }} />
                      </Box>
                      <Paper
                        sx={{
                          p: 1.75,
                          bgcolor: FM_COLORS.inputBackground,
                          borderRadius: '4px 14px 14px 14px',
                          boxShadow: 'none',
                        }}
                      >
                        <Typography variant="body2" sx={{ lineHeight: 1.55 }}>
                          {message.text || message.reply}
                        </Typography>
                        {message.offline ? (
                          <Chip size="small" label="Local menu match" sx={{ mt: 1, height: 20, fontSize: '0.68rem' }} />
                        ) : null}
                        <Stack direction="row" spacing={1} sx={{ mt: 1.25, flexWrap: "wrap" }}>
                          {['up', 'down'].map(val => (
                            <Button
                              key={val}
                              size="small"
                              variant={message.feedback === val ? 'contained' : 'outlined'}
                              onClick={() =>
                                update(
                                  messages.map((entry, i) =>
                                    i === index ? { ...entry, feedback: entry.feedback === val ? null : val } : entry,
                                  ),
                                )
                              }
                              sx={{ py: 0.25, px: 1.25, fontSize: '0.72rem', borderRadius: '999px' }}
                            >
                              {val === 'up' ? 'Helpful' : 'Not helpful'}
                            </Button>
                          ))}
                          {message.recommendations?.length > 0 ? (
                            <Button
                              size="small"
                              variant={result === message ? 'contained' : 'outlined'}
                              onClick={() => { setChosen(index); setExpanded(false); }}
                              sx={{ py: 0.25, px: 1.25, fontSize: '0.72rem', borderRadius: '999px' }}
                            >
                              View picks
                            </Button>
                          ) : null}
                        </Stack>
                      </Paper>
                    </Stack>
                  )}
                </Box>
              ))}

              {busy ? (
                <Typography variant="body2" color="text.secondary" role="status">
                  Looking through the menu…
                </Typography>
              ) : null}
            </Stack>

            <Box sx={{ p: 2, borderTop: `1px solid ${FM_COLORS.border}` }}>
              <Box
                component="form"
                onSubmit={e => {
                  e.preventDefault();
                  send(input);
                }}
                sx={{ display: 'flex', gap: 1 }}
              >
                <TextField
                  fullWidth
                  size="small"
                  aria-label="Message FoodMind AI"
                  placeholder="Describe what you are craving..."
                  slotProps={{ htmlInput: { maxLength: 200 } }}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                />
                <Button type="submit" variant="contained" disabled={busy || !input.trim()} sx={{ px: 2.5 }}>
                  Send
                </Button>
              </Box>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'center', mt: 1 }}>
                FoodMind AI picks are matched from live partner menus.
              </Typography>
            </Box>
          </Paper>
        </Grid>

        {/* Right: Recommendations Panel (7 cols) */}
        <Grid size={{ xs: 12, lg: 7 }}>
          <CardPanel>
            <Stack direction="row" sx={{ mb: 2.5, justifyContent: "space-between", alignItems: "center" }}>
              <Box>
                <Typography variant="h6">Curated Recommendations</Typography>
                <Typography variant="caption" color="text.secondary">
                  Select dishes to compare side-by-side in the tray below
                </Typography>
              </Box>
              <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                {picks.length} match{picks.length === 1 ? '' : 'es'} found
              </Typography>
            </Stack>

            {!picks.length ? (
              <Box sx={{ py: 6, px: 3, textAlign: 'center', bgcolor: FM_COLORS.inputBackground, borderRadius: '14px', border: `1px dashed ${FM_COLORS.border}` }}>
                <AutoAwesomeIcon sx={{ fontSize: 34, color: FM_COLORS.primary, mb: 1 }} />
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  {result ? 'No matching dishes' : 'Ask FoodMind AI to find your next meal'}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  Recommended dishes will appear here with craving match scores, pricing, and 1-click Compare.
                </Typography>
              </Box>
            ) : (
              <>
                <Grid container spacing={2}>
                  {picks.slice(0, expanded ? picks.length : 3).map(({ dish, reason }, idx) => {
                    const checked = compareIds.includes(dish.id);
                    return (
                      <Grid key={dish.id} size={{ xs: 12, sm: 4 }}>
                        <Paper sx={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                          <FoodPhotoBox source={getFoodPhoto(dish)} symbol={dish.symbol} alt={dish.name} height={150} />
                          <Box sx={{ p: 2, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 1.5 }}>
                            <Box>
                              <StatusPill label={idx === 0 ? 'Top Match' : `${dish.category}`} tone="success" sx={{ mb: 1 }} />
                              <Typography
                                component={Link} to={`${base}/dishes/${esc(dish.id)}`} variant="subtitle2" sx={{ display: 'block', color: FM_COLORS.text, textDecoration: 'none', '&:hover': { color: FM_COLORS.primaryDark }, fontWeight: 700 }}
                              >
                                {dish.name}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, lineHeight: 1.4 }}>
                                {reason}
                              </Typography>
                            </Box>

                            <Box sx={{ pt: 1.5, borderTop: `1px solid ${FM_COLORS.border}` }}>
                              <Stack direction="row" sx={{ mb: 1.25, justifyContent: "space-between", alignItems: "center" }}>
                                <Typography variant="subtitle2" sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                                  {formatPrice(dish.price)}
                                </Typography>
                                <FormControlLabel
                                  sx={{ mr: 0 }}
                                  control={
                                    <Checkbox
                                      size="small"
                                      checked={checked}
                                      onChange={() => toggleCompare(dish.id)}
                                      sx={{ p: 0.5 }}
                                    />
                                  }
                                  label={<Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Compare</Typography>}
                                />
                              </Stack>

                              <Button
                                fullWidth
                                variant="contained"
                                size="small"
                                onClick={() => {
                                  dispatch(addItem(makeCartItem(dish)));
                                  setToast(`Added ${dish.name} to Cart`);
                                }}
                              >
                                + Add to Cart
                              </Button>
                            </Box>
                          </Box>
                        </Paper>
                      </Grid>
                    );
                  })}
                </Grid>

                {picks.length > 3 ? (
                  <Stack direction="row" sx={{ mt: 2, justifyContent: "flex-end" }}>
                    <Button size="small" variant="text" onClick={() => setExpanded(!expanded)}>
                      {expanded ? 'Show fewer picks' : `Show all ${picks.length} matches`}
                    </Button>
                  </Stack>
                ) : null}
              </>
            )}
          </CardPanel>
        </Grid>
      </Grid>

      {/* Bottom Docked Dish Comparison Tray */}
      {comparedDishes.length > 0 ? (
        <Paper
          sx={{
            position: 'fixed',
            bottom: 0,
            left: { xs: 0, md: 248 },
            right: 0,
            zIndex: 1100,
            borderRadius: 0,
            borderLeft: 'none',
            borderRight: 'none',
            borderBottom: 'none',
            px: { xs: 2, md: 4 },
            py: 1.75,
            boxShadow: '0 -6px 24px rgba(33, 27, 24, 0.08)',
          }}
        >
          <Stack
            direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ maxWidth: 1440, mx: 'auto', alignItems: { xs: 'stretch', md: 'center' }, justifyContent: "space-between" }}
          >
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
              <Box
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: '10px',
                  bgcolor: FM_COLORS.primaryLight,
                  color: FM_COLORS.primary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CompareArrowsIcon fontSize="small" />
              </Box>
              <Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Dish Comparison Tray</Typography>
                <Typography variant="caption" color="text.secondary">
                  Comparing {comparedDishes.length} selected dish{comparedDishes.length === 1 ? '' : 'es'}
                </Typography>
              </Box>
            </Stack>

            <Grid container spacing={1.5} sx={{ flex: 1, maxWidth: { md: 760 } }}>
              {comparedDishes.map(dish => (
                <Grid key={dish.id} size={{ xs: 12, sm: 6 }}>
                  <Paper sx={{ px: 2, py: 1, bgcolor: FM_COLORS.inputBackground, boxShadow: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="caption" noWrap sx={{ display: 'block', fontWeight: 700 }}>{dish.name}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {dish.category} · ★ {ratingLabel(dish)}
                      </Typography>
                    </Box>
                    <Typography variant="subtitle2" sx={{ color: FM_COLORS.primaryDark, fontVariantNumeric: 'tabular-nums', ml: 1.5, whiteSpace: 'nowrap', fontWeight: 800 }}>
                      {formatPrice(dish.price)}
                    </Typography>
                  </Paper>
                </Grid>
              ))}
            </Grid>

            <Stack direction="row" spacing={1}>
              {comparedDishes.length === 2 ? (
                <Button
                  component={Link}
                  to={`${base}/compare?left=${esc(comparedDishes[0].id)}&right=${esc(comparedDishes[1].id)}`}
                  variant="contained"
                  size="small"
                >
                  Full Comparison
                </Button>
              ) : null}
              <Button size="small" variant="text" onClick={() => setCompareIds([])}>
                Clear
              </Button>
            </Stack>
          </Stack>
        </Paper>
      ) : null}

      <StitchToast open={Boolean(toast)} message={toast} onClose={() => setToast('')} />
    </Box>
  );
}

/* ============================================================================
 * 3. LIVE ORDER TRACKING (/orders/:orderId/track)
 * ========================================================================== */
const STAGE_STEPS = [
  { key: 'confirmed', title: 'Confirmed', subtitle: 'Restaurant received your order' },
  { key: 'preparing', title: 'Preparing', subtitle: 'Kitchen is freshly preparing your meal' },
  { key: 'onway', title: 'On the way', subtitle: 'Rider picked up and heading to you' },
  { key: 'delivered', title: 'Delivered', subtitle: 'Arriving at delivery address' },
];

export function CustomerTrackOrderPage({ route }) {
  const base = useBasePath();
  const order = useSelector(state => selectMyOrder(state, route.params?.orderId));
  const [contactOpen, setContactOpen] = useState(false);

  const stage = partnerStage(order);
  const closed = isClosedOrder(order);

  if (!order) {
    return (
      <CardPanel sx={{ maxWidth: 520, mx: 'auto', textAlign: 'center', py: 5 }}>
        <Typography variant="h6" gutterBottom>Order not found</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
          Choose an order from My Orders to track it live.
        </Typography>
        <Button component={Link} to={`${base}/orders`} variant="contained">
          View My Orders
        </Button>
      </CardPanel>
    );
  }

  const activeIdx = stage === 'delivered' ? 3 : stage === 'picked-up' ? 2 : ['preparing', 'ready'].includes(stage) ? 1 : 0;
  const statusTone = stage === 'delivered' ? 'success' : stage === 'rejected' ? 'danger' : stage === 'picked-up' ? 'primary' : 'warning';

  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ mb: 1, fontSize: '0.78rem', color: FM_COLORS.textSecondary, alignItems: "center" }}>
        <Link to={`${base}/orders`} style={{ color: FM_COLORS.primaryDark, textDecoration: 'none', fontWeight: 600 }}>My Orders</Link>
        <span>/</span>
        <Typography variant="caption" color="text.primary" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
          Order #{order.id}
        </Typography>
      </Stack>

      <PageTitleHeader
        title={`Track Order #${order.id}`}
        badge={<StatusPill label={`${orderStatusLabel(order)} · ${orderEtaText(order)}`} tone={statusTone} />}
        actions={
          <>
            <Button
              component={Link}
              to={`${base}/orders/${esc(order.id)}`}
              variant="outlined"
              startIcon={<ReceiptLongOutlinedIcon fontSize="small" />}
            >
              View Receipt
            </Button>
            <Button
              component={Link}
              to={`${base}/orders/${esc(order.id)}/help`}
              variant="text"
              startIcon={<SupportAgentOutlinedIcon fontSize="small" />}
            >
              Get Order Support
            </Button>
          </>
        }
      />

      <Grid container spacing={3} sx={{ alignItems: "flex-start" }}>
        {/* Left Column (7 cols): Map + Order Summary */}
        <Grid size={{ xs: 12, lg: 7 }}>
          <Stack spacing={3}>
            <Paper sx={{ overflow: 'hidden' }}>
              <LiveOrderMap orderId={order.id} fallbackOrder={order} />
            </Paper>

            <CardPanel>
              <Stack direction="row" sx={{ mb: 2, justifyContent: "space-between", alignItems: "center" }}>
                <Typography variant="h6">Order Summary &amp; Instructions</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {order.items.length} item{order.items.length === 1 ? '' : 's'}
                </Typography>
              </Stack>

              <Divider />
              <Stack divider={<Divider />} sx={{ my: 1 }}>
                {order.items.map((item, idx) => (
                  <Stack key={`${item.id}-${idx}`} direction="row" sx={{ py: 1.5, justifyContent: "space-between", alignItems: "center" }}>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                      <Box
                        sx={{
                          px: 0.9,
                          py: 0.25,
                          borderRadius: '6px',
                          bgcolor: FM_COLORS.inputBackground,
                          border: `1px solid ${FM_COLORS.border}`,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {item.quantity}×
                      </Box>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{item.name}</Typography>
                    </Stack>
                    <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
                      {formatPrice(item.price * item.quantity)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>

              <Divider sx={{ mb: 2 }} />
              <Stack direction="row" sx={{ mb: 2.5, justifyContent: "space-between", alignItems: "center" }}>
                <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>Total</Typography>
                <Typography variant="h6" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                  {formatPrice(order.total)}
                </Typography>
              </Stack>

              <Paper sx={{ p: 2, bgcolor: FM_COLORS.inputBackground, boxShadow: 'none', display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
                <StickyNote2OutlinedIcon sx={{ color: FM_COLORS.primary, mt: 0.25, fontSize: 20 }} />
                <Box>
                  <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: '0.06em', display: 'block', fontWeight: 700 }}>
                    DELIVERY INSTRUCTIONS
                  </Typography>
                  <Typography variant="body2" sx={{ mt: 0.25, fontWeight: 500 }}>
                    {order.customerNote || 'Standard doorstep delivery (no extra instructions added).'}
                  </Typography>
                </Box>
              </Paper>
            </CardPanel>
          </Stack>
        </Grid>

        {/* Right Column (5 cols): Live Progress */}
        <Grid size={{ xs: 12, lg: 5 }}>
          <Stack spacing={3}>
            <CardPanel>
              <Stack direction="row" sx={{ mb: 2.5, justifyContent: "space-between", alignItems: "center" }}>
                <Typography variant="h6">Live Order Progress</Typography>
                <Typography variant="caption" color="text.secondary">
                  Synced live
                </Typography>
              </Stack>

              <Stack spacing={2.25} sx={{ mb: 3 }}>
                {STAGE_STEPS.map((step, index) => {
                  const done = index < activeIdx || stage === 'delivered';
                  const active = !done && index === activeIdx && stage !== 'rejected';
                  return (
                    <Stack key={step.key} direction="row" spacing={1.75} sx={{ opacity: !done && !active ? 0.55 : 1, alignItems: "flex-start" }}>
                      <Box
                        sx={{
                          width: 28,
                          height: 28,
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          mt: 0.25,
                          bgcolor: done ? FM_COLORS.successLight : active ? FM_COLORS.primaryLight : FM_COLORS.inputBackground,
                          color: done ? FM_COLORS.success : active ? FM_COLORS.primary : FM_COLORS.textSecondary,
                          border: `1px solid ${done ? FM_COLORS.successBorder : active ? FM_COLORS.primaryBorder : FM_COLORS.border}`,
                        }}
                      >
                        {done ? (
                          <CheckIcon sx={{ fontSize: 16 }} />
                        ) : active ? (
                          <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: FM_COLORS.primary }} />
                        ) : index === 2 ? (
                          <TwoWheelerIcon sx={{ fontSize: 15 }} />
                        ) : (
                          <HomeIcon sx={{ fontSize: 15 }} />
                        )}
                      </Box>
                      <Box>
                        <Typography
                          variant="body2" sx={{ color: active ? FM_COLORS.primary : FM_COLORS.text, fontWeight: done || active ? 700 : 600 }}
                        >
                          {step.title}{done ? ' ✓' : ''}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {step.subtitle}
                        </Typography>
                      </Box>
                    </Stack>
                  );
                })}
              </Stack>

              <Paper sx={{ p: 2, bgcolor: FM_COLORS.inputBackground, boxShadow: 'none', mb: 2.5, display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
                <InfoOutlinedIcon sx={{ color: FM_COLORS.textSecondary, fontSize: 20, mt: 0.25 }} />
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {order.rider ? order.rider.name : 'Rider Assignment Pending'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                    {riderLine(order)}
                  </Typography>
                </Box>
              </Paper>

              {contactOpen ? (
                <Alert severity="info" sx={{ mb: 2, borderRadius: '10px' }}>
                  Rider voice and chat support are active during live delivery handoffs.
                </Alert>
              ) : null}

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <Button component={Link} to={`${base}/orders/${esc(order.id)}`} variant="contained" fullWidth>
                  View Order Details
                </Button>
                <Button
                  variant="outlined"
                  fullWidth
                  disabled={!order.rider || closed}
                  startIcon={<PhoneOutlinedIcon fontSize="small" />}
                  onClick={() => setContactOpen(!contactOpen)}
                >
                  {order.rider ? 'Contact Rider' : 'Contact Rider (Pending)'}
                </Button>
              </Stack>
            </CardPanel>

            {order.status === 'Delivered' ? (
              <Button component={Link} to={`${base}/orders/${esc(order.id)}/review`} variant="contained" size="large" fullWidth>
                Rate Your Order
              </Button>
            ) : null}
          </Stack>
        </Grid>
      </Grid>

    </Box>
  );
}

/* ============================================================================
 * 4. CART & CHECKOUT (/cart, /checkout)
 * ========================================================================== */
function DeliveryAddressInstructionsCard({ address, base, fromCheckout, editableNote, note, setNote }) {
  const presets = ['Leave at doorstep', 'Call on arrival', 'Do not ring bell'];
  return (
    <CardPanel>
      <Typography variant="h6" sx={{ mb: 2 }}>
        Delivery Address &amp; Instructions
      </Typography>

      <Paper
        sx={{
          p: 2,
          mb: 2.5,
          bgcolor: FM_COLORS.inputBackground,
          boxShadow: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-start" }}>
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: '10px',
              bgcolor: FM_COLORS.primaryLight,
              color: FM_COLORS.primary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <HomeOutlinedIcon fontSize="small" />
          </Box>
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              {address ? `${address.label} · ${address.city}` : 'No delivery address selected'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {address?.street || 'Add a delivery address to place your order.'}
            </Typography>
          </Box>
        </Stack>

        <Button
          component={Link}
          to={`${base}/account/addresses${address ? '' : '/new'}${fromCheckout ? '?from=checkout' : ''}`}
          variant="outlined"
          size="small"
        >
          {address ? 'Change Address' : 'Add Address'}
        </Button>
      </Paper>

      <Box>
        <Stack direction="row" sx={{ mb: 1, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Delivery Instructions</Typography>
          <StatusPill label="Saved automatically to order" tone="success" />
        </Stack>
        {editableNote ? (
          <>
            <TextField
              fullWidth
              multiline
              minRows={2}
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="E.g. Ring gate bell twice, leave at porch if unanswered."
              slotProps={{ htmlInput: { maxLength: 300, 'aria-label': 'Delivery Instructions' } }}
            />
            <Stack direction="row" sx={{ mt: 1.25, flexWrap: "wrap", gap: 1 }}>
              {presets.map(label => (
                <Chip
                  key={label}
                  label={label}
                  size="small"
                  clickable
                  onClick={() => setNote(note === label ? '' : label)}
                  sx={
                    note === label
                      ? { bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, border: `1px solid ${FM_COLORS.primaryBorder}` }
                      : { bgcolor: FM_COLORS.inputBackground, border: `1px solid ${FM_COLORS.border}` }
                  }
                />
              ))}
            </Stack>
          </>
        ) : (
          <Paper sx={{ p: 1.75, bgcolor: FM_COLORS.inputBackground, boxShadow: 'none' }}>
            <Typography variant="body2" color={note ? 'text.primary' : 'text.secondary'}>
              {note || 'No extra delivery instructions added.'}{' '}
              <Link to={`${base}/cart`} style={{ color: FM_COLORS.primaryDark, fontWeight: 600 }}>
                Edit in Cart
              </Link>
            </Typography>
          </Paper>
        )}
      </Box>
    </CardPanel>
  );
}

export function CustomerCartPage() {
  const base = useBasePath();
  const dispatch = useDispatch();
  const { go } = useBrowser();
  const lines = useSelector(selectCartLines);
  const allMenuItems = useSelector(selectMenuItems);
  const online = useSelector(selectRestaurantOnline);
  const venue = useSelector(selectCatalogRestaurant);
  const bill = useSelector(selectBill);
  const address = useSelector(selectDeliveryAddress);
  const [instruction, setInstruction] = useCartNote();
  const [toast, setToast] = useState('');

  const remove = line =>
    confirmAction({
      title: `Remove ${line.name}?`,
      confirmLabel: 'Remove',
      onConfirm: () => {
        dispatch(removeItem(line.id));
        setToast(`Removed ${line.name}`);
      },
    });

  if (!lines.length) {
    return (
      <CardPanel sx={{ maxWidth: 540, mx: 'auto', textAlign: 'center', py: 6 }}>
        <Typography variant="h5" component="h1" gutterBottom>Your cart is empty</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          Browse restaurants or ask FoodMind AI to find dishes near you.
        </Typography>
        <Stack direction="row" spacing={1.5} sx={{ justifyContent: "center" }}>
          <Button component={Link} to={`${base}/home`} variant="contained">Browse Menu</Button>
          <Button component={Link} to={`${base}/ai`} variant="outlined">Ask FoodMind AI</Button>
        </Stack>
      </CardPanel>
    );
  }

  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ mb: 1, fontSize: '0.78rem', color: FM_COLORS.textSecondary, alignItems: "center" }}>
        <Link to={`${base}/home`} style={{ color: FM_COLORS.primaryDark, textDecoration: 'none', fontWeight: 600 }}>Home</Link>
        <span>/</span>
        <Link to={`${base}/restaurants/${esc(venue?.id)}`} style={{ color: FM_COLORS.primaryDark, textDecoration: 'none', fontWeight: 600 }}>
          {venue?.name}
        </Link>
        <span>/</span>
        <Typography variant="caption" color="text.primary" sx={{ fontWeight: 700 }}>Cart</Typography>
      </Stack>

      <PageTitleHeader
        title="Review Order & Cart"
        subtitle={`Ordered from ${venue?.name} · ${venue?.time}`}
        actions={
          <Button
            variant="outlined"
            color="error"
            onClick={() =>
              confirmAction({
                title: 'Clear your cart?',
                confirmLabel: 'Clear cart',
                onConfirm: () => dispatch(clearCart()),
              })
            }
          >
            Clear Cart
          </Button>
        }
      />

      <Grid container spacing={3} sx={{ alignItems: "flex-start" }}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Stack spacing={3}>
            <Paper sx={{ overflow: 'hidden' }}>
              <Stack direction="row" sx={{ px: 3, py: 2, borderBottom: `1px solid ${FM_COLORS.border}`, justifyContent: "space-between", alignItems: "center" }}>
                <Typography variant="h6">Cart Items ({lines.length})</Typography>
                <Typography variant="caption" color="text.secondary">{venue?.name}</Typography>
              </Stack>

              <Stack divider={<Divider />}>
                {lines.map(line => {
                  const dish = allMenuItems.find(d => d.id === (line.dishId || line.id));
                  return (
                  <Stack key={line.id} direction="row" spacing={2} sx={{ p: 2.5, alignItems: "center" }}>
                    <Paper sx={{ width: 64, height: 64, overflow: 'hidden', borderRadius: '10px', flexShrink: 0, boxShadow: 'none' }}>
                      <FoodPhotoBox
                        source={getFoodPhoto(dish || { id: line.dishId || line.id, image: line.image })}
                        symbol={line.symbol}
                        alt={line.name}
                        height={64}
                      />
                    </Paper>

                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                        <Box>
                          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{line.name}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {line.option || line.subtitle || 'Regular'}{line.rating ? ` · ★ ${line.rating}` : ''}
                          </Typography>
                        </Box>
                        <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                          <Typography variant="subtitle2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                            {line.available !== false ? formatPrice(line.quantity * line.price) : '—'}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                            {formatPrice(line.price)} each
                          </Typography>
                        </Box>
                      </Stack>

                      <Stack direction="row" sx={{ mt: 1.5, justifyContent: "space-between", alignItems: "center" }}>
                        {line.available !== false ? (
                          <Stack
                            direction="row" sx={{ border: `1px solid ${FM_COLORS.border}`, borderRadius: '8px', bgcolor: FM_COLORS.inputBackground, alignItems: "center" }}
                          >
                            <IconButton
                              size="small"
                              aria-label={`Decrease ${line.name}`}
                              onClick={() => (line.quantity <= 1 ? remove(line) : dispatch(changeQuantity({ id: line.id, amount: -1 })))}
                            >
                              <RemoveIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                            <Typography variant="caption" sx={{ px: 1.5, fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
                              {line.quantity}
                            </Typography>
                            <IconButton
                              size="small"
                              aria-label={`Increase ${line.name}`}
                              disabled={line.quantity >= 99}
                              onClick={() => dispatch(changeQuantity({ id: line.id, amount: 1 }))}
                            >
                              <AddIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Stack>
                        ) : (
                          <StatusPill label="Unavailable" tone="danger" />
                        )}

                        <IconButton size="small" aria-label={`Remove ${line.name}`} onClick={() => remove(line)} sx={{ color: FM_COLORS.textSecondary }}>
                          <DeleteOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    </Box>
                  </Stack>
                  );
                })}
              </Stack>

              <Box sx={{ px: 3, py: 1.75, bgcolor: FM_COLORS.inputBackground, borderTop: `1px solid ${FM_COLORS.border}` }}>
                <Typography
                  component={Link}
                  to={`${base}/home`}
                  variant="body2"
                  sx={{ color: FM_COLORS.primaryDark, fontWeight: 700, textDecoration: 'none' }}
                >
                  + Add more from {venue?.name}
                </Typography>
              </Box>
            </Paper>

            <DeliveryAddressInstructionsCard
              address={address}
              base={base}
              editableNote
              note={instruction}
              setNote={val => {
                setInstruction(val);
                dispatch(setCartNote(val));
              }}
            />
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <CardPanel sx={{ position: { lg: 'sticky' }, top: { lg: 88 } }}>
            <Typography variant="h6" sx={{ mb: 2.5 }}>Bill Summary</Typography>
            <Stack spacing={1.5} sx={{ mb: 2.5 }}>
              {[
                ['Subtotal', bill.subtotal],
                ['Delivery Fee', bill.deliveryFee],
                ['Platform Fee', bill.platformFee],
              ].map(([label, amount]) => (
                <Stack key={label} direction="row" sx={{ justifyContent: "space-between" }}>
                  <Typography variant="body2" color="text.secondary">{label}</Typography>
                  <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                    {formatPrice(amount)}
                  </Typography>
                </Stack>
              ))}
              <Divider />
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Estimated Total</Typography>
                <Typography variant="h5" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                  {formatPrice(bill.cartTotal)}
                </Typography>
              </Stack>
            </Stack>

            {!online ? (
              <Alert severity="info" sx={{ mb: 2 }}>
                Your cart is saved. Checkout unlocks when the restaurant is back online.
              </Alert>
            ) : null}

            <Button
              fullWidth
              variant="contained"
              size="large"
              disabled={!online || lines.some(line => line.available === false) || !bill.subtotal}
              onClick={() => go(`${base}/checkout`)}
              sx={{ py: 1.4, fontVariantNumeric: 'tabular-nums' }}
            >
              Proceed to Checkout · ~{formatPrice(bill.cartTotal)} →
            </Button>
          </CardPanel>
        </Grid>
      </Grid>

      <StitchToast open={Boolean(toast)} message={toast} onClose={() => setToast('')} />
    </Box>
  );
}

export function CustomerCheckoutPage() {
  const base = useBasePath();
  const dispatch = useDispatch();
  const { go } = useBrowser();
  const lines = useSelector(selectCartLines);
  const online = useSelector(selectRestaurantOnline);
  const venue = useSelector(selectCatalogRestaurant);
  // The server prices the order: until its quote arrives the totals are an estimate from the menu on this device.
  const bill = useSelector(selectCheckoutTotals);
  const quote = useSelector(selectQuote);
  const cartKey = useSelector(selectCartKey);
  const vouchers = useSelector(selectVouchers);
  const voucherId = useSelector(selectVoucherId);
  useEffect(() => { dispatch(refreshQuote()); }, [dispatch, cartKey]);
  useEffect(() => { dispatch(syncVouchers()); }, [dispatch]);
  const address = useSelector(selectDeliveryAddress);
  const [instruction, setInstruction] = useCartNote();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function placeOrder(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await dispatch(checkout());
      if (result.ok) {
        go(`${base}/orders/${esc(result.orderId)}/confirmation`, true);
      } else {
        setError(result.error);
      }
    } catch {
      setError('Could not place your order. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box component="form" onSubmit={placeOrder}>
      <Stack direction="row" spacing={1} sx={{ mb: 1, fontSize: '0.78rem', color: FM_COLORS.textSecondary, alignItems: "center" }}>
        <Link to={`${base}/home`} style={{ color: FM_COLORS.primaryDark, textDecoration: 'none', fontWeight: 600 }}>Home</Link>
        <span>/</span>
        <Link to={`${base}/cart`} style={{ color: FM_COLORS.primaryDark, textDecoration: 'none', fontWeight: 600 }}>Cart</Link>
        <span>/</span>
        <Typography variant="caption" color="text.primary" sx={{ fontWeight: 700 }}>Checkout</Typography>
      </Stack>

      <PageTitleHeader
        title="Confirm Order & Checkout"
        subtitle={`Ordered from ${venue?.name} · ${venue?.time}`}
      />

      <Grid container spacing={3} sx={{ alignItems: "flex-start" }}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Stack spacing={3}>
            <DeliveryAddressInstructionsCard
              address={address}
              base={base}
              fromCheckout
              editableNote={false}
              note={instruction}
            />

            <CardPanel>
              <Typography variant="h6" sx={{ mb: 2 }}>Payment Method</Typography>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Paper
                    sx={{
                      p: 2,
                      bgcolor: FM_COLORS.primaryLight,
                      border: `2px solid ${FM_COLORS.primary}`,
                      boxShadow: 'none',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 1.25,
                    }}
                  >
                    <Radio checked sx={{ p: 0, mt: 0.25 }} />
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Cash on Delivery (COD)</Typography>
                      <Typography variant="caption" color="text.secondary">Pay when your food arrives</Typography>
                    </Box>
                  </Paper>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Paper
                    sx={{
                      p: 2,
                      bgcolor: FM_COLORS.inputBackground,
                      opacity: 0.65,
                      boxShadow: 'none',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 1.25,
                    }}
                  >
                    <Radio disabled sx={{ p: 0, mt: 0.25 }} />
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Card / Mobile Wallet</Typography>
                      <Typography variant="caption" color="text.secondary">Coming soon</Typography>
                    </Box>
                  </Paper>
                </Grid>
              </Grid>
            </CardPanel>

            {vouchers.length ? (
              <CardPanel>
                <Typography variant="h6" sx={{ mb: 2 }}>Voucher</Typography>
                <Stack spacing={1.25}>
                  {vouchers.map(voucher => {
                    const applied = voucher.id === voucherId;
                    return (
                      <Stack key={voucher.id} direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{voucher.label}</Typography>
                        <Button
                          type="button"
                          size="small"
                          variant={applied ? 'contained' : 'outlined'}
                          aria-pressed={applied}
                          onClick={() => dispatch(setVoucher(applied ? null : voucher.id))}
                        >
                          {applied ? 'Remove' : 'Apply'}
                        </Button>
                      </Stack>
                    );
                  })}
                </Stack>
              </CardPanel>
            ) : null}
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <CardPanel sx={{ position: { lg: 'sticky' }, top: { lg: 88 } }}>
            <Typography variant="h6" sx={{ mb: 2 }}>Order Summary</Typography>

            <Stack spacing={1} sx={{ mb: 2 }}>
              {lines.map(line => (
                <Stack key={line.id} direction="row" sx={{ fontSize: '0.875rem', justifyContent: "space-between" }}>
                  <Typography variant="body2">{line.quantity} × {line.name}</Typography>
                  <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                    {formatPrice(line.quantity * line.price)}
                  </Typography>
                </Stack>
              ))}
            </Stack>

            <Divider sx={{ my: 2 }} />
            <Stack spacing={1.25} sx={{ mb: 2.5 }}>
              {[
                ['Subtotal', bill.subtotal],
                ['Delivery Fee', bill.deliveryFee],
                ['Platform Fee', bill.platformFee],
                ...(bill.discount > 0 ? [['Voucher', -bill.discount]] : []),
              ].map(([label, amount]) => (
                <Stack key={label} direction="row" sx={{ justifyContent: "space-between" }}>
                  <Typography variant="body2" color="text.secondary">{label}</Typography>
                  <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                    {amount < 0 ? `- ${formatPrice(-amount)}` : formatPrice(amount)}
                  </Typography>
                </Stack>
              ))}
              <Divider />
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  {bill.estimated ? 'Estimated Total' : 'Total Due'}
                </Typography>
                <Typography variant="h5" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                  {formatPrice(bill.cartTotal)}
                </Typography>
              </Stack>
            </Stack>

            {bill.estimated ? (
              <Typography variant="caption" color="text.secondary" role="status" sx={{ display: 'block', mb: 1.5 }}>
                {quote?.status === 'loading'
                  ? 'Confirming total with the restaurant…'
                  : 'Estimate only. Server quote confirms total when placed.'}
              </Typography>
            ) : null}

            {quote?.status === 'error' ? (
              <Alert severity="warning" role="alert" sx={{ mb: 1.5 }}>
                Could not confirm quote: {quote.error}
              </Alert>
            ) : null}

            {error ? (
              <Alert severity="error" role="alert" sx={{ mb: 1.5 }}>
                {error}
              </Alert>
            ) : null}

            <Button
              type="submit"
              fullWidth
              variant="contained"
              size="large"
              disabled={busy || !online || !lines.length}
              sx={{ py: 1.4, fontVariantNumeric: 'tabular-nums' }}
            >
              {busy ? 'Placing order…' : `Place Order · ${bill.estimated ? '~' : ''}${formatPrice(bill.cartTotal)} →`}
            </Button>

            <Stack direction="row" sx={{ mt: 2, justifyContent: "space-between", alignItems: "center" }}>
              <Link to={`${base}/cart`} style={{ fontSize: '0.82rem', fontWeight: 600, color: FM_COLORS.primaryDark }}>
                ← Back to Cart
              </Link>
              <Stack direction="row" spacing={0.5} sx={{ color: FM_COLORS.textSecondary, alignItems: "center" }}>
                <VerifiedUserOutlinedIcon sx={{ fontSize: 15, color: FM_COLORS.success }} />
                <Typography variant="caption">Server-verified COD total</Typography>
              </Stack>
            </Stack>
          </CardPanel>
        </Grid>
      </Grid>
    </Box>
  );
}
