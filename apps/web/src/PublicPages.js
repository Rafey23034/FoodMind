import { useState } from 'react';
import {
  Alert,
  AppBar,
  Box,
  Button,
  Chip,
  Container,
  Grid,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import TwoWheelerOutlinedIcon from '@mui/icons-material/TwoWheelerOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import { Image } from 'react-native';
import { aiPreview, restaurant } from '@foodmind/core';
import { restaurantPhotos } from '@foodmind/mobile/src/data/restaurantPhotos';
import { routes } from '@foodmind/mobile/src/navigation/routes';
import { Link } from './browser';
import { FM_COLORS, FoodMindBrandMark, foodmindTheme } from './muiTheme';

export function Brand() {
  return (
    <Stack
      component={Link} to="/" direction="row" spacing={1.25} sx={{ textDecoration: 'none', '&:hover .fm-brand-mark': { transform: 'scale(1.04)' }, alignItems: "center" }}
    >
      <Box className="fm-brand-mark" sx={{ transition: 'transform 160ms ease' }}>
        <FoodMindBrandMark size={38} />
      </Box>
      <Typography
        sx={{
          fontFamily: '"Plus Jakarta Sans", sans-serif',
          fontWeight: 800,
          fontSize: '1.25rem',
          color: FM_COLORS.primary,
          letterSpacing: '-0.02em',
        }}
      >
        FoodMind
      </Typography>
    </Stack>
  );
}

export function Landing() {
  const workspaceCards = [
    {
      title: 'For Diners',
      text: 'Discover dishes, compare choices and track your order.',
      to: '/sign-up',
      cta: 'Create Customer Account',
      highlight: true,
      icon: <ShoppingBagOutlinedIcon sx={{ fontSize: 24, color: FM_COLORS.primaryDark }} />,
    },
    {
      title: 'For Restaurant Partners',
      text: 'Manage your menu and keep orders moving through the kitchen.',
      to: '/sign-up/partner',
      cta: 'Become a Partner',
      highlight: false,
      icon: <StorefrontOutlinedIcon sx={{ fontSize: 24, color: FM_COLORS.primaryDark }} />,
    },
    {
      title: 'For Riders',
      text: 'Receive delivery offers and manage pickups and drop-offs.',
      to: '/become-a-rider',
      cta: 'Become a Rider',
      highlight: false,
      icon: <TwoWheelerOutlinedIcon sx={{ fontSize: 24, color: FM_COLORS.primaryDark }} />,
    },
  ];

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: FM_COLORS.background, color: FM_COLORS.text, display: 'flex', flexDirection: 'column' }}>
      {/* Top Header */}
      <AppBar
        position="sticky"
        color="inherit"
        elevation={0}
        sx={{
          bgcolor: 'rgba(255,255,255,0.96)',
          backdropFilter: 'blur(8px)',
          borderBottom: `1px solid ${FM_COLORS.border}`,
          borderRadius: 0,
        }}
      >
        <Container maxWidth="lg">
          <Toolbar disableGutters sx={{ height: 68, justifyContent: 'space-between' }}>
            <Brand />
            <Stack component="nav" aria-label="FoodMind" direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
              <Button
                href="#workspaces"
                variant="text"
                sx={{ display: { xs: 'none', sm: 'inline-flex' }, color: FM_COLORS.textSecondary, borderRadius: '999px' }}
              >
                How it works
              </Button>
              <Button
                component={Link}
                to="/sign-in"
                variant="outlined"
                sx={{ borderRadius: '999px', px: 2.5, bgcolor: FM_COLORS.inputBackground }}
              >
                Sign In
              </Button>
              <Button
                component={Link}
                to="/sign-up"
                variant="contained"
                color="primary"
                sx={{ borderRadius: '999px', px: 2.75, py: 1 }}
              >
                Get Started
              </Button>
            </Stack>
          </Toolbar>
        </Container>
      </AppBar>

      {/* Main Content */}
      <Box component="main" sx={{ flex: 1 }}>
        <Container maxWidth="lg" sx={{ pt: { xs: 5, md: 9 }, pb: { xs: 6, md: 10 } }}>
          <Grid container spacing={{ xs: 4, md: 7 }} sx={{ alignItems: "center" }}>
            <Grid size={{ xs: 12, lg: 6 }}>
              <Typography
                variant="caption"
                sx={{
                  display: 'block',
                  color: FM_COLORS.primaryDark,
                  fontWeight: 800,
                  letterSpacing: '0.1em',
                  mb: 1.5,
                }}
              >
                DISCOVER · COMPARE · ORDER
              </Typography>
              <Typography
                variant="h1"
                sx={{
                  fontSize: { xs: '2.25rem', sm: '2.85rem', lg: '3.35rem' },
                  lineHeight: 1.08,
                  mb: 2.5,
                }}
              >
                Culinary intelligence for your every craving.
              </Typography>
              <Typography variant="body1" color="text.secondary" sx={{ fontSize: { xs: '1rem', sm: '1.125rem' }, lineHeight: 1.65, maxWidth: 520, mb: 3.5 }}>
                Discover food tailored to your taste, cravings and preferences.
              </Typography>

              <Stack direction="row" sx={{ mb: 3.5, flexWrap: "wrap", gap: 2 }}>
                <Button
                  component={Link}
                  to="/sign-up"
                  variant="contained"
                  color="primary"
                  size="large"
                  sx={{ borderRadius: '999px', px: 3.5, py: 1.4, fontSize: '0.98rem' }}
                >
                  Get Started
                </Button>
                <Button
                  component={Link}
                  to="/sign-in"
                  variant="outlined"
                  size="large"
                  sx={{ borderRadius: '999px', px: 3.5, py: 1.4, fontSize: '0.98rem' }}
                >
                  Sign In
                </Button>
              </Stack>

              <Stack direction="row" spacing={2.5} sx={{ flexWrap: "wrap", alignItems: "center" }}>
                {['AI-curated picks', 'Live order tracking', 'Partner & rider portals'].map(item => (
                  <Stack key={item} direction="row" spacing={0.9} sx={{ alignItems: "center" }}>
                    <CheckCircleIcon sx={{ fontSize: 18, color: FM_COLORS.primaryDark }} />
                    <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
                      {item}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, lg: 6 }}>
              <Box sx={{ position: 'relative' }}>
                <Paper
                  sx={{
                    overflow: 'hidden',
                    borderRadius: '18px',
                    height: { xs: 280, sm: 380 },
                    boxShadow: '0 14px 36px rgba(33, 27, 24, 0.08)',
                  }}
                >
                  <Image
                    source={restaurantPhotos[restaurant.image]}
                    accessibilityLabel={restaurant.name}
                    resizeMode="cover"
                    style={{ width: '100%', height: '100%' }}
                  />
                </Paper>

                <Paper
                  sx={{
                    position: { xs: 'relative', sm: 'absolute' },
                    bottom: { sm: -18 },
                    left: { sm: 24 },
                    mt: { xs: 2, sm: 0 },
                    p: 2,
                    maxWidth: { sm: 330 },
                    borderRadius: '14px',
                    bgcolor: 'rgba(255,255,255,0.97)',
                    boxShadow: '0 8px 24px rgba(33, 27, 24, 0.1)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 1.5,
                  }}
                >
                  <Box
                    sx={{
                      width: 40,
                      height: 40,
                      borderRadius: '10px',
                      bgcolor: FM_COLORS.primaryLight,
                      border: `1px solid ${FM_COLORS.primaryBorder}`,
                      color: FM_COLORS.primaryDark,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <AutoAwesomeIcon fontSize="small" />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      <Typography variant="caption" sx={{ color: FM_COLORS.primary, fontWeight: 800, letterSpacing: '0.06em' }}>
                        FOODMIND AI
                      </Typography>
                      <Chip
                        size="small"
                        label="Top Match"
                        sx={{
                          height: 20,
                          fontSize: '0.68rem',
                          bgcolor: FM_COLORS.successLight,
                          color: FM_COLORS.success,
                          border: `1px solid ${FM_COLORS.successBorder}`,
                        }}
                      />
                    </Stack>
                    <Typography variant="subtitle2" noWrap sx={{ mt: 0.25, fontWeight: 700 }}>
                      {aiPreview?.title || 'Creamy Chicken Pasta & Classic Smash'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                      Matched to your taste, craving &amp; budget
                    </Typography>
                  </Box>
                </Paper>
              </Box>
            </Grid>
          </Grid>

          {/* Workspace Role Entry Cards */}
          <Box id="workspaces" sx={{ pt: { xs: 7, md: 10 }, mt: { xs: 6, md: 9 }, borderTop: `1px solid ${FM_COLORS.border}` }}>
            <Box sx={{ maxWidth: 640, mb: 4.5 }}>
              <Typography variant="h2" sx={{ fontSize: { xs: '1.65rem', md: '2rem' }, fontWeight: 800 }}>
                Choose your FoodMind workspace
              </Typography>
              <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
                Select the portal tailored to how you experience FoodMind.
              </Typography>
            </Box>

            <Grid container spacing={3}>
              {workspaceCards.map(card => (
                <Grid key={card.title} size={{ xs: 12, md: 4 }}>
                  <Paper
                    sx={{
                      p: 3.5,
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      transition: 'box-shadow 180ms ease',
                      '&:hover': { boxShadow: '0 6px 20px rgba(33, 27, 24, 0.06)' },
                    }}
                  >
                    <Box>
                      <Box
                        sx={{
                          width: 48,
                          height: 48,
                          borderRadius: '12px',
                          bgcolor: FM_COLORS.primaryLight,
                          border: `1px solid ${FM_COLORS.primaryBorder}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          mb: 2.5,
                        }}
                      >
                        {card.icon}
                      </Box>
                      <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
                        {card.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                        {card.text}
                      </Typography>
                    </Box>

                    <Box sx={{ mt: 3.5 }}>
                      <Button
                        component={Link}
                        to={card.to}
                        fullWidth
                        endIcon={<ArrowForwardIcon fontSize="small" />}
                        variant="outlined"
                        sx={
                          card.highlight
                            ? {
                                borderRadius: '999px',
                                bgcolor: FM_COLORS.primaryLight,
                                borderColor: FM_COLORS.primaryBorder,
                                color: FM_COLORS.primaryDark,
                                '&:hover': { bgcolor: '#FFE4D7', borderColor: FM_COLORS.primary },
                              }
                            : {
                                borderRadius: '999px',
                                bgcolor: FM_COLORS.inputBackground,
                                '&:hover': { bgcolor: '#EFEAE6' },
                              }
                        }
                      >
                        {card.cta}
                      </Button>
                    </Box>
                  </Paper>
                </Grid>
              ))}
            </Grid>
          </Box>
        </Container>
      </Box>

      {/* Footer */}
      <Box component="footer" sx={{ bgcolor: FM_COLORS.surface, borderTop: `1px solid ${FM_COLORS.border}`, py: 3.5 }}>
        <Container maxWidth="lg">
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { xs: 'flex-start', sm: 'center' } }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0.5, sm: 2 }} sx={{ alignItems: { sm: 'center' } }}>
              <Typography variant="subtitle2" sx={{ fontFamily: foodmindTheme.typography.h1.fontFamily, fontWeight: 800, color: FM_COLORS.primaryDark }}>
                FoodMind
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Sign in with any workspace role to explore live ordering, kitchen, and delivery flows.
              </Typography>
            </Stack>
            <Stack direction="row" spacing={3}>
              {[
                ['How it works', '#workspaces', true],
                ['Sign In', '/sign-in', false],
                ['Create Account', '/sign-up', false],
              ].map(([label, href, anchor]) => (
                <Typography
                  key={label}
                  component={anchor ? 'a' : Link}
                  href={anchor ? href : undefined}
                  to={anchor ? undefined : href}
                  variant="caption"
                  sx={{ color: FM_COLORS.textSecondary, textDecoration: 'none', fontWeight: 600, '&:hover': { color: FM_COLORS.text } }}
                >
                  {label}
                </Typography>
              ))}
            </Stack>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
}

export function Welcome({ route, navigation, onLogin, onRegister }) {
  const rider = route.name === routes.RIDER_WELCOME;
  const signup = route.name === routes.REGISTER;
  const role = ['partner', 'rider'].includes(route.params.role) ? route.params.role : 'customer';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);
  const next = route.params.next ? `?next=${encodeURIComponent(route.params.next)}` : '';
  const signupUrl = value => `/sign-up${value === 'customer' ? '' : `/${value}`}${next}`;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const password = String(data.get('password') || '');
    if (signup && password !== data.get('confirmation')) {
      setError('Passwords do not match.');
      return;
    }
    if (signup && !String(data.get('name') || '').trim()) {
      setError('Please enter your name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (signup) {
        const result = await onRegister({ name: String(data.get('name') || '').trim(), email, password }, role);
        if (result.success) {
          if (!result.signedIn) navigation.replace(routes.LOGIN, { registered: true, email: result.email || email });
        } else if (result.kind !== 'cancelled') {
          setError(result.message || 'Could not create your account.');
        }
      } else {
        const result = await onLogin(email, password);
        const ok = typeof result === 'boolean' ? result : Boolean(result?.success);
        if (!ok && result?.kind !== 'cancelled') {
          setError(result?.message || 'Invalid email or password. Could not sign you in.');
        }
      }
    } catch {
      setError('Could not complete the request. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: FM_COLORS.background, display: 'flex', alignItems: 'center', py: 5 }}>
      <Container maxWidth="lg">
        <Grid container spacing={6} sx={{ alignItems: "center" }}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Box sx={{ mb: 3 }}>
              <Brand />
            </Box>
            <Typography variant="caption" sx={{ color: FM_COLORS.primaryDark, fontWeight: 800, letterSpacing: '0.1em', display: 'block', mb: 1 }}>
              {rider ? 'RIDER PORTAL' : 'DISCOVER · COMPARE · ORDER'}
            </Typography>
            <Typography variant="h1" sx={{ fontSize: { xs: '2rem', md: '2.75rem' }, mb: 2 }}>
              {rider ? 'Deliver with FoodMind' : 'Culinary intelligence for your every craving.'}
            </Typography>
            <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 460 }}>
              {rider ? 'Receive delivery offers, pick up orders, and deliver them to customers.' : 'Sign in or create an account to enter your FoodMind workspace.'}
            </Typography>
          </Grid>

          <Grid size={{ xs: 12, md: 6 }}>
            <Paper sx={{ p: { xs: 3, sm: 4 }, maxWidth: 480, mx: 'auto' }}>
              {rider ? (
                <Stack spacing={2.5}>
                  <Typography variant="h5" component="h2">Become a Rider</Typography>
                  <Typography variant="body2" color="text.secondary">
                    Create a FoodMind rider account or sign in if you already have one.
                  </Typography>
                  <Stack direction="row" spacing={1.5}>
                    <Button component={Link} to={signupUrl('rider')} variant="contained" fullWidth>
                      Become a Rider
                    </Button>
                    <Button component={Link} to={`/sign-in${next}`} variant="outlined" fullWidth>
                      Sign In
                    </Button>
                  </Stack>
                </Stack>
              ) : (
                <Stack spacing={2.5}>
                  <Stack
                    component="nav"
                    aria-label="Authentication"
                    direction="row"
                    spacing={0.5}
                    sx={{ p: 0.5, bgcolor: FM_COLORS.inputBackground, borderRadius: '12px', border: `1px solid ${FM_COLORS.border}` }}
                  >
                    <Button
                      component={Link}
                      to={`/sign-in${next}`}
                      fullWidth
                      aria-current={!signup ? 'page' : undefined}
                      sx={{
                        borderRadius: '9px',
                        bgcolor: !signup ? FM_COLORS.surface : 'transparent',
                        color: !signup ? FM_COLORS.primaryDark : FM_COLORS.textSecondary,
                        boxShadow: !signup ? '0 1px 2px rgba(33,27,24,0.06)' : 'none',
                      }}
                    >
                      Sign In
                    </Button>
                    <Button
                      component={Link}
                      to={signupUrl(role)}
                      fullWidth
                      aria-current={signup ? 'page' : undefined}
                      sx={{
                        borderRadius: '9px',
                        bgcolor: signup ? FM_COLORS.surface : 'transparent',
                        color: signup ? FM_COLORS.primaryDark : FM_COLORS.textSecondary,
                        boxShadow: signup ? '0 1px 2px rgba(33,27,24,0.06)' : 'none',
                      }}
                    >
                      Sign Up
                    </Button>
                  </Stack>

                  <Typography variant="h5" component="h2">
                    {signup ? 'Create an account' : 'Sign in to FoodMind'}
                  </Typography>

                  {signup ? (
                    <Stack component="nav" aria-label="Account type" direction="row" spacing={1}>
                      {[
                        ['customer', 'Customer'],
                        ['partner', 'Partner'],
                        ['rider', 'Rider'],
                      ].map(([value, label]) => {
                        const selected = role === value;
                        return (
                          <Button
                            key={value}
                            component={Link}
                            to={signupUrl(value)}
                            aria-current={selected ? 'page' : undefined}
                            size="small"
                            variant={selected ? 'contained' : 'outlined'}
                            sx={
                              selected
                                ? { flex: 1, bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, border: `1px solid ${FM_COLORS.primaryBorder}`, '&:hover': { bgcolor: FM_COLORS.primaryLight } }
                                : { flex: 1 }
                            }
                          >
                            {label}
                          </Button>
                        );
                      })}
                    </Stack>
                  ) : null}

                  {!signup && route.params.registered === 'true' ? (
                    <Alert severity="success" role="status">
                      Account created! Enter your password to sign in.
                    </Alert>
                  ) : null}

                  <Box component="form" onSubmit={submit} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {signup ? (
                      <TextField
                        label="Full name"
                        name="name"
                        required
                        autoComplete="name"
                        slotProps={{ htmlInput: { minLength: 2 } }}
                        fullWidth
                        size="small"
                      />
                    ) : null}

                    <TextField
                      label="Email address"
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      defaultValue={route.params.email || ''}
                      slotProps={{ htmlInput: { 'data-testid': 'login-email' } }}
                      fullWidth
                      size="small"
                    />

                    <TextField
                      id="fw-auth-password"
                      label="Password"
                      name="password"
                      type={show ? 'text' : 'password'}
                      required
                      autoComplete={signup ? 'new-password' : 'current-password'}
                      fullWidth
                      size="small"
                      slotProps={{
                        htmlInput: { minLength: 6, 'data-testid': 'login-password' },
                        input: {
                          endAdornment: (
                            <InputAdornment position="end">
                              <IconButton
                                size="small"
                                aria-label={show ? 'Hide password' : 'Show password'}
                                onClick={() => setShow(!show)}
                              >
                                {show ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
                              </IconButton>
                            </InputAdornment>
                          ),
                        },
                      }}
                    />

                    {signup ? (
                      <TextField
                        label="Confirm password"
                        name="confirmation"
                        type={show ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        fullWidth
                        size="small"
                      />
                    ) : null}

                    {error ? (
                      <Alert severity="error" role="alert">
                        {error}
                      </Alert>
                    ) : null}

                    <Button
                      type="submit"
                      variant="contained"
                      color="primary"
                      size="large"
                      disabled={busy}
                      data-testid="login-button"
                      fullWidth
                      sx={{ py: 1.25 }}
                    >
                      {busy ? (signup ? 'Creating account…' : 'Signing in…') : signup ? 'Create Account' : 'Sign In to Workspace'}
                    </Button>
                  </Box>
                </Stack>
              )}
            </Paper>
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
}
