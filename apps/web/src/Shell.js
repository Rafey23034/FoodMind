import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Switch,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import SearchIcon from '@mui/icons-material/Search';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ShoppingCartOutlinedIcon from '@mui/icons-material/ShoppingCartOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import LoyaltyOutlinedIcon from '@mui/icons-material/LoyaltyOutlined';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import HelpOutlinedIcon from '@mui/icons-material/HelpOutlined';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import RestaurantMenuIcon from '@mui/icons-material/RestaurantMenu';
import StarBorderOutlinedIcon from '@mui/icons-material/StarBorderOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import TwoWheelerOutlinedIcon from '@mui/icons-material/TwoWheelerOutlined';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import HistoryIcon from '@mui/icons-material/History';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import CloseIcon from '@mui/icons-material/Close';
import { signOut } from '@foodmind/mobile/src/redux/session';
import { setPartnerAvailability, setRiderAvailability } from '@foodmind/mobile/src/redux/apiThunks';
import {
  formatPrice,
  partnerStage,
  selectBill,
  selectCartCount,
  selectDeliveryAddress,
  selectMyOrders,
  selectPartnerAccount,
  selectPartnerOrders,
  selectRiderAccount,
} from '@foodmind/core';
import { Link, useBrowser } from './browser';
import { confirmLogout } from './shared-adapters';
import { FM_COLORS, FoodMindBrandMark } from './muiTheme';

const SIDEBAR_WIDTH = 248;

export const destinations = {
  customer: [
    ['Home', '/home', 'home'],
    ['Search', '/search', 'search'],
    ['FoodMind AI', '/ai', 'ai'],
    ['Cart', '/cart', 'bag'],
    ['My Orders', '/orders', 'orders'],
    ['Rewards', '/account/rewards', 'rewards'],
    ['Account', '/account', 'account'],
    ['Help & Support', '/help', 'help'],
  ],
  partner: [
    ['Overview', '/partner', 'dashboard'],
    ['Live Orders', '/partner/orders', 'orders'],
    ['Manage Menu', '/partner/menu', 'utensils'],
    ['Reviews', '/partner/reviews', 'star'],
    ['Store', '/partner/store', 'store'],
  ],
  rider: [
    ['Jobs & Active', '/rider/jobs', 'rider'],
    ['Earnings', '/rider/earnings', 'wallet'],
    ['Delivery History', '/rider/history', 'clock'],
    ['Profile', '/rider/profile', 'badge'],
    ['Help & Support', '/rider/support', 'help'],
  ],
};

function NavIcon({ name, active }) {
  const color = active ? FM_COLORS.primaryDark : FM_COLORS.textSecondary;
  const sx = { fontSize: 20, color };
  switch (name) {
    case 'home': return <HomeOutlinedIcon sx={sx} />;
    case 'search': return <SearchIcon sx={sx} />;
    case 'ai': return <AutoAwesomeOutlinedIcon sx={sx} />;
    case 'bag': return <ShoppingCartOutlinedIcon sx={sx} />;
    case 'orders': return <ReceiptLongOutlinedIcon sx={sx} />;
    case 'rewards': return <LoyaltyOutlinedIcon sx={sx} />;
    case 'account': return <PersonOutlinedIcon sx={sx} />;
    case 'dashboard': return <DashboardOutlinedIcon sx={sx} />;
    case 'utensils': return <RestaurantMenuIcon sx={sx} />;
    case 'star': return <StarBorderOutlinedIcon sx={sx} />;
    case 'store': return <StorefrontOutlinedIcon sx={sx} />;
    case 'rider': return <TwoWheelerOutlinedIcon sx={sx} />;
    case 'wallet': return <AccountBalanceWalletOutlinedIcon sx={sx} />;
    case 'clock': return <HistoryIcon sx={sx} />;
    case 'badge': return <BadgeOutlinedIcon sx={sx} />;
    default: return <HelpOutlinedIcon sx={sx} />;
  }
}

function PaletteDialog({ open, commands, close }) {
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const shown = commands.filter(c => c.label.toLowerCase().includes(term.toLowerCase()));
  const listRef = useRef(null);
  const run = cmd => { if (cmd) { close(); cmd.run(); } };

  useEffect(() => {
    if (open) { setTerm(''); setActive(0); }
  }, [open]);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  return (
    <Dialog open={open} onClose={close} maxWidth="xs" fullWidth aria-label="Command palette">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1 }}>
        <Typography variant="h6" sx={{ fontSize: "1rem" }}>Command palette</Typography>
        <IconButton size="small" aria-label="Close" onClick={close}><CloseIcon fontSize="small" /></IconButton>
      </DialogTitle>
      <DialogContent sx={{ pt: 1 }}>
        <TextField
          autoFocus
          fullWidth
          size="small"
          type="search"
          placeholder="Jump to a screen or action..."
          slotProps={{ htmlInput: { 'aria-label': 'Find a command' } }}
          value={term}
          onChange={e => { setTerm(e.target.value); setActive(0); }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setActive(Math.max(0, Math.min(shown.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1))));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(shown[active]);
            }
          }}
        />
        <List ref={listRef} dense sx={{ mt: 1.5, maxHeight: 280, overflowY: 'auto' }}>
          {shown.map(({ label, run: action }, i) => (
            <ListItemButton
              key={label}
              selected={i === active}
              onClick={() => run({ run: action })}
              sx={{
                borderRadius: '10px',
                mb: 0.5,
                '&.Mui-selected': { bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark },
              }}
            >
              <ListItemText primary={label} primaryTypographyProps={{ fontSize: '0.875rem', fontWeight: 600 }} />
            </ListItemButton>
          ))}
        </List>
        {!shown.length ? (
          <Typography variant="body2" color="text.secondary" role="status" sx={{ py: 2, textAlign: 'center' }}>
            No matching commands.
          </Typography>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export default function Shell({ user, page, children }) {
  const { path, search, go } = useBrowser();
  const dispatch = useDispatch();
  const [overlay, setOverlay] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const cartCount = useSelector(selectCartCount);
  const bill = useSelector(selectBill);
  const customerOrders = useSelector(selectMyOrders);
  const partnerOrders = useSelector(selectPartnerOrders);
  const rider = useSelector(selectRiderAccount);
  const partner = useSelector(selectPartnerAccount);
  const address = useSelector(selectDeliveryAddress);

  const preview = page?.preview;
  const role = preview ? 'customer' : user.role;
  const base = preview ? '/partner/preview' : '';
  const links = destinations[role] || [];
  const close = () => { setOverlay(''); setMobileOpen(false); };
  const home = base + (links[0]?.[1] || '/');
  const searchPath = role === 'customer' ? '/search' : role === 'partner' ? '/partner/orders' : '/rider/history';
  const queryInUrl = new URLSearchParams(search).get('q') || '';
  useEffect(() => setQuery(queryInUrl), [path, queryInUrl]);

  const active = links
    .filter(([, to]) => path === base + to || path.startsWith(`${base}${to}/`))
    .sort((a, b) => b[1].length - a[1].length)[0];
  const accountPath = role === 'partner' ? '/partner/store' : role === 'rider' ? '/rider/profile' : '/account';

  const partnerLiveCount = partnerOrders.filter(o => ['new', 'preparing', 'ready'].includes(partnerStage(o))).length;
  const riderJobBadge = (rider.apiOffer ? 1 : 0) + (rider.activeDelivery ? 1 : 0);

  const commands = [
    ...links.map(([label, to]) => ({ label, run: () => go(base + to) })),
    { label: 'Keyboard shortcuts', run: () => setOverlay('shortcuts') },
    { label: 'Notifications', run: () => setOverlay('notifications') },
  ];

  useEffect(() => {
    const keydown = event => {
      if (!event.cancelable || event.defaultPrevented || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      setOverlay(current => (current === 'palette' ? '' : current || 'palette'));
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, []);

  const searchPlaceholder =
    role === 'partner'
      ? 'Search orders & menu items...'
      : role === 'rider'
        ? 'Search offers, restaurants, or zones...'
        : 'Search dishes, restaurants, or cuisines...';

  const initials = (user.name || 'FM').trim().split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase();
  const hasAlert =
    (role === 'rider' && (rider.apiOffer || rider.activeDelivery)) ||
    (role === 'partner' && partnerLiveCount > 0) ||
    (role === 'customer' && customerOrders.some(o => o.status !== 'Delivered' && o.status !== 'Cancelled' && o.status !== 'Rejected'));

  const drawerContent = (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        p: 2,
        bgcolor: FM_COLORS.surface,
      }}
    >
      <Box>
        <Stack direction="row" spacing={1.5} sx={{ px: 1, py: 0.75, mb: 2.5, alignItems: "center" }}>
          <FoodMindBrandMark size={38} />
          <Box sx={{ minWidth: 0 }}>
            <Typography
              component={Link}
              to={home}
              sx={{
                fontFamily: '"Plus Jakarta Sans", sans-serif',
                fontWeight: 800,
                fontSize: '1.15rem',
                color: FM_COLORS.primaryDark,
                textDecoration: 'none',
                display: 'block',
                lineHeight: 1.1,
              }}
            >
              {role === 'partner' ? (partner.profile?.name || 'FoodMind') : 'FoodMind'}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, fontSize: '0.7rem' }}>
              {role === 'partner' ? 'PARTNER PORTAL' : role === 'rider' ? 'RIDER PORTAL' : 'Customer Portal'}
            </Typography>
          </Box>
        </Stack>

        <List component="nav" aria-label="Main navigation" disablePadding sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          {links.map(([label, to, icon]) => {
            const isActive = active?.[1] === to;
            const badgeCount =
              to === '/cart' && cartCount ? cartCount
                : to === '/partner/orders' && partnerLiveCount ? partnerLiveCount
                  : to === '/rider/jobs' && riderJobBadge ? riderJobBadge
                    : 0;
            return (
              <ListItemButton
                key={to}
                component={Link}
                to={base + to}
                onClick={() => setMobileOpen(false)}
                aria-current={isActive ? 'page' : undefined}
                sx={{
                  borderRadius: '10px',
                  px: 1.5,
                  py: 1,
                  bgcolor: isActive ? FM_COLORS.primaryLight : 'transparent',
                  border: isActive ? `1px solid ${FM_COLORS.primaryBorder}` : '1px solid transparent',
                  color: isActive ? FM_COLORS.primaryDark : FM_COLORS.textSecondary,
                  '&:hover': {
                    bgcolor: isActive ? FM_COLORS.primaryLight : FM_COLORS.inputBackground,
                    color: FM_COLORS.text,
                  },
                }}
              >
                <ListItemIcon sx={{ minWidth: 34 }}>
                  <NavIcon name={icon} active={isActive} />
                </ListItemIcon>
                <ListItemText
                  primary={label}
                  primaryTypographyProps={{
                    fontSize: '0.875rem',
                    fontWeight: isActive ? 700 : 500,
                    color: isActive ? FM_COLORS.primaryDark : FM_COLORS.text,
                  }}
                />
                {badgeCount > 0 ? (
                  <Box
                    sx={{
                      px: 1,
                      py: 0.25,
                      borderRadius: '999px',
                      bgcolor: FM_COLORS.primary,
                      color: '#FFFFFF',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {badgeCount}
                  </Box>
                ) : null}
              </ListItemButton>
            );
          })}
        </List>
      </Box>

      <Box sx={{ pt: 2, borderTop: `1px solid ${FM_COLORS.border}` }}>
        <ListItemButton
          component={Link}
          to={base + accountPath}
          onClick={() => setMobileOpen(false)}
          sx={{ borderRadius: '10px', px: 1.5, py: 0.9, mb: 0.5 }}
        >
          <ListItemIcon sx={{ minWidth: 34 }}>
            <Avatar sx={{ width: 24, height: 24, fontSize: '0.72rem', bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, fontWeight: 700 }}>
              {initials}
            </Avatar>
          </ListItemIcon>
          <ListItemText
            primary={user.name || 'FoodMind User'}
            secondary={role === 'partner' ? 'Partner Owner' : undefined}
            primaryTypographyProps={{ fontSize: '0.85rem', fontWeight: 600, noWrap: true }}
            secondaryTypographyProps={{ fontSize: '0.7rem', noWrap: true }}
          />
        </ListItemButton>

        {!preview ? (
          <ListItemButton
            onClick={() => confirmLogout(() => { dispatch(signOut()); go('/sign-in', true); })}
            sx={{
              borderRadius: '10px',
              px: 1.5,
              py: 0.9,
              color: FM_COLORS.textSecondary,
              '&:hover': { bgcolor: FM_COLORS.dangerLight, color: FM_COLORS.danger },
            }}
          >
            <ListItemIcon sx={{ minWidth: 34 }}>
              <LogoutIcon sx={{ fontSize: 19, color: 'inherit' }} />
            </ListItemIcon>
            <ListItemText primary="Sign Out" primaryTypographyProps={{ fontSize: '0.85rem', fontWeight: 500 }} />
          </ListItemButton>
        ) : null}
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: FM_COLORS.background }}>
      <a className="fw-skip" href="#fw-main">Skip to content</a>

      {/* Desktop Fixed Sidebar */}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', md: 'block' },
          width: SIDEBAR_WIDTH,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: SIDEBAR_WIDTH,
            boxSizing: 'border-box',
            borderRadius: 0,
            borderTop: 'none',
            borderLeft: 'none',
            borderBottom: 'none',
            borderRight: `1px solid ${FM_COLORS.border}`,
            boxShadow: 'none',
          },
        }}
        open
      >
        {drawerContent}
      </Drawer>

      {/* Mobile Drawer */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            width: SIDEBAR_WIDTH,
            borderRadius: 0,
          },
        }}
      >
        {drawerContent}
      </Drawer>

      {/* Right Main Area */}
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
        <AppBar
          position="sticky"
          color="inherit"
          elevation={0}
          sx={{
            height: 64,
            justifyContent: 'center',
            bgcolor: 'rgba(255,255,255,0.96)',
            backdropFilter: 'blur(8px)',
            borderBottom: `1px solid ${FM_COLORS.border}`,
            borderRadius: 0,
            boxShadow: 'none',
          }}
        >
          <Toolbar sx={{ px: { xs: 1.5, md: 3 }, gap: { xs: 1, sm: 2 }, justifyContent: 'space-between', minHeight: '64px !important' }}>
            <Stack direction="row" spacing={1} sx={{ flex: 1, minWidth: 0, maxWidth: 460, alignItems: "center" }}>
              <IconButton
                aria-label="Open navigation menu"
                onClick={() => setMobileOpen(true)}
                sx={{ display: { xs: 'inline-flex', md: 'none' }, color: FM_COLORS.text }}
              >
                <MenuIcon />
              </IconButton>

              <IconButton
                aria-label="Search commands"
                onClick={() => setOverlay('palette')}
                sx={{ display: { xs: 'inline-flex', sm: 'none' }, color: FM_COLORS.textSecondary }}
              >
                <SearchIcon />
              </IconButton>

              <Box
                component="form"
                role="search"
                onSubmit={e => {
                  e.preventDefault();
                  go(`${base}${searchPath}${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`);
                }}
                sx={{ flex: 1, minWidth: 0, display: { xs: 'none', sm: 'block' } }}
              >
                <TextField
                  fullWidth
                  size="small"
                  type="search"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  slotProps={{
                    htmlInput: { 'aria-label': 'Search FoodMind' },
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon sx={{ fontSize: 19, color: FM_COLORS.textSecondary }} />
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <InputAdornment position="end">
                          <Button
                            size="small"
                            type="button"
                            onClick={() => setOverlay('palette')}
                            aria-label="Command palette"
                            title="Open command palette (Ctrl/Cmd+K)"
                            sx={{
                              minWidth: 'auto',
                              px: 1,
                              py: 0.25,
                              fontSize: '0.7rem',
                              color: FM_COLORS.textSecondary,
                              bgcolor: FM_COLORS.surface,
                              border: `1px solid ${FM_COLORS.border}`,
                              borderRadius: '6px',
                              display: { xs: 'none', sm: 'inline-flex' },
                            }}
                          >
                            Cmd+K
                          </Button>
                        </InputAdornment>
                      ),
                      sx: {
                        borderRadius: '999px',
                        bgcolor: FM_COLORS.inputBackground,
                        fontSize: '0.875rem',
                      },
                    },
                  }}
                />
              </Box>
            </Stack>

            <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
              {role === 'customer' ? (
                <>
                  <Button
                    component={Link}
                    to={`${base}/account/addresses`}
                    variant="outlined"
                    size="small"
                    startIcon={<LocationOnIcon sx={{ color: FM_COLORS.primary, fontSize: 18 }} />}
                    endIcon={<EditOutlinedIcon sx={{ fontSize: 14, color: FM_COLORS.textSecondary }} />}
                    sx={{
                      display: { xs: 'none', sm: 'inline-flex' },
                      borderRadius: '999px',
                      bgcolor: FM_COLORS.inputBackground,
                      borderColor: FM_COLORS.border,
                      color: FM_COLORS.text,
                      maxWidth: 210,
                      '& .MuiButton-startIcon': { mr: 0.5 },
                    }}
                  >
                    <Typography noWrap variant="caption" sx={{ fontWeight: 600 }}>
                      {address ? `${address.label} · ${address.city}` : 'Choose address'}
                    </Typography>
                  </Button>

                  <Button
                    component={Link}
                    to={`${base}/cart`}
                    variant="contained"
                    size="small"
                    startIcon={<ShoppingBagOutlinedIcon sx={{ fontSize: 17 }} />}
                    sx={{
                      borderRadius: '999px',
                      px: 2,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {cartCount > 0 ? `${formatPrice(bill.subtotal)} · ${cartCount} item${cartCount === 1 ? '' : 's'}` : 'Cart (0)'}
                  </Button>
                </>
              ) : null}

              {role === 'partner' ? (
                <Button
                  type="button"
                  disabled={statusBusy}
                  onClick={async () => {
                    setStatusBusy(true);
                    try { await dispatch(setPartnerAvailability(!partner.online)); }
                    finally { setStatusBusy(false); }
                  }}
                  sx={{
                    borderRadius: '999px',
                    px: 1.75,
                    py: 0.5,
                    bgcolor: partner.online ? FM_COLORS.successLight : FM_COLORS.inputBackground,
                    border: `1px solid ${partner.online ? FM_COLORS.successBorder : FM_COLORS.border}`,
                    color: partner.online ? FM_COLORS.success : FM_COLORS.textSecondary,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    gap: 1,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: partner.online ? FM_COLORS.success : FM_COLORS.textSecondary }} />
                  <span>
                    <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Accepting Orders: </Box>
                    {partner.online ? 'Online' : 'Offline'}
                  </span>
                  <Switch
                    size="small"
                    checked={Boolean(partner.online)}
                    color="success"
                    tabIndex={-1}
                    slotProps={{ input: { 'aria-hidden': true } }}
                    sx={{ pointerEvents: 'none', ml: -0.5 }}
                  />
                </Button>
              ) : null}

              {role === 'rider' ? (
                <Button
                  type="button"
                  disabled={statusBusy}
                  onClick={async () => {
                    setStatusBusy(true);
                    try { await dispatch(setRiderAvailability(!rider.online)); }
                    finally { setStatusBusy(false); }
                  }}
                  sx={{
                    borderRadius: '999px',
                    px: 1.75,
                    py: 0.6,
                    bgcolor: rider.online ? FM_COLORS.successLight : FM_COLORS.inputBackground,
                    border: `1px solid ${rider.online ? FM_COLORS.successBorder : FM_COLORS.border}`,
                    color: rider.online ? FM_COLORS.success : FM_COLORS.textSecondary,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    gap: 1,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: rider.online ? FM_COLORS.success : FM_COLORS.textSecondary }} />
                  <span>
                    {rider.online ? (
                      <>
                        Online<Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}> · Receiving Offers</Box>
                      </>
                    ) : 'Offline'}
                  </span>
                </Button>
              ) : null}

              <IconButton
                aria-label="Notifications"
                title="Notifications"
                onClick={() => setOverlay('notifications')}
                sx={{ color: FM_COLORS.textSecondary, '&:hover': { bgcolor: FM_COLORS.inputBackground } }}
              >
                <Badge color="primary" variant="dot" invisible={!hasAlert}>
                  <NotificationsNoneIcon />
                </Badge>
              </IconButton>

              <IconButton
                aria-label="Account menu"
                title="Account menu"
                onClick={() => setOverlay('account')}
                sx={{ p: 0.5 }}
              >
                <Avatar
                  sx={{
                    width: 34,
                    height: 34,
                    bgcolor: FM_COLORS.primaryLight,
                    color: FM_COLORS.primaryDark,
                    border: `1px solid ${FM_COLORS.primaryBorder}`,
                    fontSize: '0.78rem',
                    fontWeight: 800,
                  }}
                >
                  {initials}
                </Avatar>
              </IconButton>
            </Stack>
          </Toolbar>
        </AppBar>

        <Box
          component="main"
          id="fw-main"
          tabIndex={-1}
          sx={{
            flex: 1,
            minWidth: 0,
            width: '100%',
            maxWidth: 1440,
            mx: 'auto',
            px: { xs: 2, sm: 3, lg: 4 },
            py: 3,
            outline: 'none',
          }}
        >
          {preview ? (
            <Paper sx={{ px: 2, py: 1.25, mb: 2, bgcolor: FM_COLORS.warningLight, borderColor: FM_COLORS.warning, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                Customer Preview Mode
              </Typography>
              <Button component={Link} to="/partner/store" size="small" variant="outlined">
                Return to Partner Portal
              </Button>
            </Paper>
          ) : null}

          {path !== home && page?.path !== '/orders/:orderId/track' && page?.path !== '/cart' && page?.path !== '/checkout' ? (
            <Stack
              component="nav" aria-label="Breadcrumb" direction="row" spacing={1} sx={{ mb: 2, fontSize: '0.78rem', color: FM_COLORS.textSecondary, alignItems: "center" }}
            >
              <Link to={home} style={{ color: FM_COLORS.primaryDark, textDecoration: 'none', fontWeight: 600 }}>
                {links[0]?.[0] || 'FoodMind'}
              </Link>
              {active && active[1] !== links[0]?.[1] && base + active[1] !== path ? (
                <>
                  <span>/</span>
                  <Link to={base + active[1]} style={{ color: FM_COLORS.primaryDark, textDecoration: 'none', fontWeight: 600 }}>
                    {active[0]}
                  </Link>
                </>
              ) : null}
              <span>/</span>
              <span aria-current="page" style={{ color: FM_COLORS.text, fontWeight: 600 }}>
                {page?.title || 'Page not found'}
              </span>
            </Stack>
          ) : null}

          {children}
        </Box>
      </Box>

      {/* Dialogs */}
      <PaletteDialog open={overlay === 'palette'} commands={commands} close={close} />

      <Dialog open={overlay === 'account'} onClose={close} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Account</span>
          <IconButton size="small" aria-label="Close" onClick={close}><CloseIcon fontSize="small" /></IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{user.name || 'FoodMind User'}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>{user.email}</Typography>
          <Stack direction="row" spacing={1.5}>
            <Button component={Link} to={base + accountPath} onClick={close} variant="outlined" fullWidth>
              Account settings
            </Button>
            <Button
              variant="contained"
              color="primary"
              fullWidth
              onClick={() => {
                close();
                confirmLogout(() => { dispatch(signOut()); go('/sign-in', true); });
              }}
            >
              Log Out
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={overlay === 'notifications'} onClose={close} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Notifications</span>
          <IconButton size="small" aria-label="Close" onClick={close}><CloseIcon fontSize="small" /></IconButton>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={1.25}>
            {role === 'rider' && rider.apiOffer ? (
              <Button component={Link} to="/rider/jobs" onClick={close} variant="outlined" sx={{ justifyContent: 'flex-start' }}>
                Delivery offer · {rider.apiOffer.restaurantName}
              </Button>
            ) : null}
            {role === 'rider' && rider.activeDelivery ? (
              <Button component={Link} to={`/rider/deliveries/${encodeURIComponent(rider.activeDelivery.id)}`} onClick={close} variant="outlined" sx={{ justifyContent: 'flex-start' }}>
                Active delivery #{rider.activeDelivery.orderId}
              </Button>
            ) : null}
            {role === 'customer' && !preview && customerOrders.slice(0, 5).map(order => (
              <Button
                key={order.id}
                component={Link}
                to={`/orders/${encodeURIComponent(order.id)}`}
                onClick={close}
                variant="outlined"
                sx={{ justifyContent: 'space-between' }}
              >
                <span>Order #{order.id}</span>
                <Chip size="small" label={order.status} />
              </Button>
            ))}
            {role === 'partner' ? (
              <Button component={Link} to="/partner/orders" onClick={close} variant="outlined" sx={{ justifyContent: 'space-between' }}>
                <span>Live Kitchen Queue</span>
                <Chip size="small" color="primary" label={`${partnerLiveCount} active`} />
              </Button>
            ) : null}
            {(role === 'customer' && (preview || !customerOrders.length) || (role === 'rider' && !rider.apiOffer && !rider.activeDelivery)) ? (
              <Typography variant="body2" color="text.secondary">
                No order updates right now.
              </Typography>
            ) : null}
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={overlay === 'shortcuts'} onClose={close} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Keyboard shortcuts</span>
          <IconButton size="small" aria-label="Close" onClick={close}><CloseIcon fontSize="small" /></IconButton>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={1.5}>
            {[
              ['Ctrl/Cmd+K', 'Open the command palette from anywhere'],
              ['Tab / Shift+Tab', 'Move between interactive controls'],
              ['Arrow keys / Enter', 'Choose a palette command'],
              ['Escape', 'Close the active dialog'],
            ].map(([keys, desc]) => (
              <Box key={keys}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{keys}</Typography>
                <Typography variant="body2" color="text.secondary">{desc}</Typography>
                <Divider sx={{ mt: 1 }} />
              </Box>
            ))}
          </Stack>
        </DialogContent>
      </Dialog>
    </Box>
  );
}
