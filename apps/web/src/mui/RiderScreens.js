import { useEffect, useState } from 'react';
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
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import TodayOutlinedIcon from '@mui/icons-material/TodayOutlined';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import NavigationOutlinedIcon from '@mui/icons-material/NavigationOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import {
  advanceRiderDelivery,
  formatPrice,
  saveRiderProof,
  selectHasApiSession,
} from '@foodmind/core';
import { completeApiOrder, pickupApiOrder, respondToRiderOffer, setRiderAvailability, syncRiderData, uploadImage } from '@foodmind/ui/src/redux/apiThunks';
import ProofImage from '@foodmind/ui/src/components/rider/ProofImage';
import useRider from '@foodmind/ui/src/components/rider/useRider';
import { useRiderLive } from '@foodmind/ui/src/components/rider/useRiderRealtime';
import LiveOrderMap from '@foodmind/ui/src/components/map/LiveOrderMap';
import { Link, useBrowser } from '../browser';
import { FileDropzone } from '../Onboarding';
import { exportCsv, useFilters } from '../DataTable';
import {
  CardPanel,
  FM_COLORS,
  PageTitleHeader,
  StatusPill,
  StitchToast,
} from '../muiTheme';

const DEMO_PICKUP_CODE = '8421';
const esc = encodeURIComponent;

/* ============================================================================
 * 1. RIDER DISPATCH & CONSOLIDATED 3-STEP ACTIVE DELIVERY WORKSPACE
 * ========================================================================== */
export function RiderDispatchWorkspace({ route }) {
  const rider = useRider();
  const live = useRiderLive();
  const signedIn = useSelector(selectHasApiSession);
  const { go } = useBrowser();
  const dispatch = useDispatch();

  const [now, setNow] = useState(Date.now);
  const [sortMode, setSortMode] = useState('all');
  const [busy, setBusy] = useState(false);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Consolidated 3-step active delivery state
  const [sealedChecked, setSealedChecked] = useState(true);
  const [pinCode, setPinCode] = useState('');
  const [showDemoCode, setShowDemoCode] = useState(false);

  const offer = rider.apiOffer;
  const active = rider.activeDelivery;
  const routeOfferId = route?.params?.requestId;
  const routeDeliveryId = route?.params?.deliveryId;
  const completed = route?.name === 'RiderCompleted' ? rider.deliveries.find(item => item.id === routeDeliveryId) : null;
  const expiry = Date.parse(offer?.expiresAt);
  const remaining = Number.isFinite(expiry) ? Math.max(0, Math.ceil((expiry - now) / 1000)) : null;
  const currentOffer = offer && (!routeOfferId || String(offer.id) === routeOfferId);
  const activeMatchesRoute = active && (!routeDeliveryId || String(active.id) === routeDeliveryId);

  useEffect(() => {
    if (!offer) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [offer?.id, offer?.expiresAt]);

  async function toggleOnline() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await dispatch(setRiderAvailability(!rider.online));
      const ok = typeof result === 'boolean' ? result : Boolean(result?.ok);
      if (!ok) setError(result?.error || 'Could not update rider availability.');
      else setToast(!rider.online ? 'You are now Online · Receiving Offers' : 'You are now Offline');
    } finally {
      setBusy(false);
    }
  }

  async function respondOffer(action) {
    if (busy || !currentOffer || remaining === 0 || !rider.online || active) return;
    setBusy(true);
    setError('');
    try {
      const result = await dispatch(respondToRiderOffer(offer.id, action));
      if (!result.ok) {
        setError(result.error);
        dispatch(syncRiderData());
      } else {
        setToast(action === 'accept' ? `Accepted delivery #${result.delivery?.orderId || ''}` : 'Offer declined');
        go(result.delivery ? `/rider/deliveries/${esc(result.delivery.id)}` : '/rider/jobs', Boolean(routeOfferId));
      }
    } catch {
      setError('Could not respond to this offer.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmPickup() {
    if (!active || busy) return;
    if (!sealedChecked) {
      setError('Verify that the restaurant bag is sealed before starting route.');
      return;
    }
    const cleanPin = pinCode.trim();
    if (!cleanPin) {
      setError('Enter the 4-digit restaurant pickup code.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (active.isApi) {
        const result = await dispatch(pickupApiOrder(active.id, cleanPin));
        if (!result.ok) {
          setError(result.error);
          return;
        }
      } else {
        if (cleanPin !== DEMO_PICKUP_CODE) {
          setError('The restaurant pickup code does not match.');
          return;
        }
        dispatch(advanceRiderDelivery({ userKey: rider.userKey, to: 'to-customer' }));
      }
      setToast('Pickup confirmed! Heading to customer.');
    } finally {
      setBusy(false);
    }
  }

  async function completeDropOff() {
    if (!active || busy || uploadingProof) return;
    setBusy(true);
    setError('');
    try {
      if (active.isApi) {
        const result = await dispatch(completeApiOrder(active.id));
        if (!result.ok) {
          setError(result.error);
          return;
        }
      } else {
        dispatch(advanceRiderDelivery({ userKey: rider.userKey, to: 'completed', at: new Date().toISOString() }));
      }
      setToast('Delivery marked completed!');
      go(`/rider/deliveries/${esc(active.id)}/completed`, true);
    } catch {
      setError('Could not complete this delivery.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadProof(file) {
    if (!active || !file || busy || uploadingProof) return;
    setUploadingProof(true);
    setError('');
    try {
      const result = await dispatch(uploadImage('proof', file));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      dispatch(saveRiderProof({ userKey: rider.userKey, deliveryId: active.id, url: result.image.url }));
      setToast('Delivery photo uploaded');
    } catch {
      setError('Could not upload that photo.');
    } finally {
      setUploadingProof(false);
    }
  }

  const offersList = currentOffer ? [offer] : [];
  const sortedOffers = [...offersList].sort((a, b) => {
    if (sortMode === 'nearest') return Number(a.distanceKm || 0) - Number(b.distanceKm || 0);
    if (sortMode === 'highest') return Number(b.deliveryFee || 0) - Number(a.deliveryFee || 0);
    return 0;
  });

  const activeStep =
    route?.name === 'RiderCompleted' || active?.status === 'completed'
      ? 3
      : active?.status === 'to-customer' || active?.status === 'arrived' || ['RiderToCustomer', 'RiderUpdateStatus', 'RiderProof'].includes(route?.name)
        ? 2
        : 1;

  return (
    <Stack spacing={3}>
      <PageTitleHeader
        kicker="RIDER PORTAL"
        title="Rider Dispatch & Active Delivery"
        subtitle={
          active
            ? `Active order #${active.orderId} · ${signedIn && live ? 'Live tracking connected' : 'Real-time dispatch queue'}`
            : rider.online
              ? 'You are online and matched to incoming delivery offers.'
              : 'Go online to start receiving nearby delivery offers.'
        }
        actions={
          <Button
            variant={rider.online ? 'outlined' : 'contained'}
            disabled={busy}
            onClick={toggleOnline}
          >
            {rider.online ? 'Go Offline' : 'Go Online'}
          </Button>
        }
        sx={{ mb: 0 }}
      />

      {error ? <Alert severity="error" role="alert">{error}</Alert> : null}

      <Grid container spacing={3} sx={{ alignItems: "flex-start" }}>
        {/* Left Column: Available Offers Queue (5 cols) */}
        <Grid size={{ xs: 12, lg: 5 }}>
          <Stack spacing={2}>
            <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
              <Typography variant="h6" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                Available Offers ({sortedOffers.length})
              </Typography>
              <Paper sx={{ p: 0.4, borderRadius: '10px', bgcolor: FM_COLORS.inputBackground, display: 'inline-flex', gap: 0.4, boxShadow: 'none' }}>
                {[
                  ['all', 'All'],
                  ['nearest', 'Nearest'],
                  ['highest', 'Highest Rs.'],
                ].map(([mode, lbl]) => (
                  <Button
                    key={mode}
                    size="small"
                    onClick={() => setSortMode(mode)}
                    sx={{
                      px: 1.5,
                      py: 0.35,
                      fontSize: '0.73rem',
                      borderRadius: '7px',
                      minWidth: 'auto',
                      bgcolor: sortMode === mode ? FM_COLORS.primary : 'transparent',
                      color: sortMode === mode ? '#FFFFFF' : FM_COLORS.textSecondary,
                      '&:hover': { bgcolor: sortMode === mode ? FM_COLORS.primaryDark : FM_COLORS.border },
                    }}
                  >
                    {lbl}
                  </Button>
                ))}
              </Paper>
            </Stack>

            {sortedOffers.map(o => (
              <Paper key={o.id} sx={{ p: 2.25 }}>
                <Stack direction="row" sx={{ mb: 1.5, justifyContent: "space-between", alignItems: "flex-start" }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Stack direction="row" spacing={1} sx={{ mb: 0.5, alignItems: "center" }}>
                      <StatusPill label={remaining === 0 ? 'Expired' : remaining != null ? `${remaining}s left` : 'New Offer'} tone={remaining === 0 ? 'danger' : 'warning'} />
                    </Stack>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      {o.restaurantName}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {o.distanceKm || '—'} km · {o.restaurantAddress || 'Pickup at restaurant'}
                    </Typography>
                  </Box>
                  <Box sx={{ textAlign: 'right', ml: 1.5, flexShrink: 0 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: '0.06em', fontWeight: 700 }}>
                      PAYOUT
                    </Typography>
                    <Typography variant="h6" sx={{ color: FM_COLORS.primaryDark, fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                      {o.deliveryFee != null ? formatPrice(o.deliveryFee) : '—'}
                    </Typography>
                  </Box>
                </Stack>

                <Divider sx={{ my: 1.5 }} />
                <Grid container spacing={1.25}>
                  <Grid size={{ xs: 6 }}>
                    <Button
                      fullWidth
                      variant="outlined"
                      disabled={busy || !rider.online || Boolean(active) || remaining === 0}
                      onClick={() => respondOffer('decline')}
                    >
                      Decline
                    </Button>
                  </Grid>
                  <Grid size={{ xs: 6 }}>
                    <Button
                      fullWidth
                      variant="contained"
                      disabled={busy || !rider.online || Boolean(active) || remaining === 0}
                      onClick={() => respondOffer('accept')}
                    >
                      Accept Offer
                    </Button>
                  </Grid>
                </Grid>
              </Paper>
            ))}

            {!sortedOffers.length ? (
              <CardPanel sx={{ textAlign: 'center', py: 4 }}>
                <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 700 }}>
                  {routeOfferId ? 'Offer unavailable or expired' : active ? 'Complete your active delivery first' : rider.online ? 'Waiting for delivery offers' : 'You are currently offline'}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {rider.online ? 'New nearby pickup requests appear here automatically.' : 'Switch availability to Online above to receive requests.'}
                </Typography>
              </CardPanel>
            ) : null}
          </Stack>
        </Grid>

        {/* Right Column: Consolidated 3-Step Active Delivery (7 cols) */}
        <Grid size={{ xs: 12, lg: 7 }}>
          <CardPanel sx={{ p: { xs: 2.5, sm: 3 } }}>
            {completed ? (
              <Stack spacing={2}>
                <Typography variant="h6">Delivery Completed!</Typography>
                <Typography>Payout earned: <strong>{formatPrice(completed.earnings)}</strong></Typography>
                <ProofImage url={completed.proofUrl} style={{ width: '100%', height: 160, borderRadius: 10 }} />
                <Button component={Link} to={`/rider/deliveries/${esc(completed.id)}/rate`}>Rate This Delivery</Button>
                <Button component={Link} to="/rider/jobs">Return to Jobs</Button>
              </Stack>
            ) : !active || !activeMatchesRoute ? (
              <Box sx={{ py: 7, textAlign: 'center' }}>
                <CheckCircleOutlinedIcon sx={{ fontSize: 38, color: FM_COLORS.primary, mb: 1.5 }} />
                <Typography variant="h6" gutterBottom>
                  {routeDeliveryId && active ? 'Selected delivery not found' : 'No active delivery right now'}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420, mx: 'auto', mb: 2.5 }}>
                  {active
                    ? 'You have another active delivery in progress.'
                    : 'Once you accept a delivery offer on the left, your 3-step pickup, drop-off, and verification workspace opens here.'}
                </Typography>
                {active ? (
                  <Button component={Link} to={`/rider/deliveries/${esc(active.id)}`} variant="contained">
                    Resume Active Delivery #{active.orderId}
                  </Button>
                ) : null}
              </Box>
            ) : (
              <Stack spacing={2.5}>
                {/* Active Header */}
                <Stack direction="row" sx={{ pb: 2, borderBottom: `1px solid ${FM_COLORS.border}`, justifyContent: "space-between", alignItems: "center" }}>
                  <Box>
                    <Typography variant="caption" sx={{ color: FM_COLORS.primaryDark, fontWeight: 800, letterSpacing: '0.08em' }}>
                      ACTIVE DELIVERY
                    </Typography>
                    <Typography variant="h5" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                      #{active.orderId}
                    </Typography>
                  </Box>
                  <StatusPill
                    label={activeStep === 3 ? 'Completed' : active.status === 'arrived' ? 'Arrived at Drop-off' : 'In Progress'}
                    tone={activeStep === 3 ? 'success' : 'primary'}
                  />
                </Stack>

                {/* Consolidated 3-Step Stepper Pills */}
                <Grid container spacing={1}>
                  {[
                    [1, 'Pickup & Verify'],
                    [2, 'En Route & Drop-off'],
                    [3, 'Complete & Rate'],
                  ].map(([num, label]) => {
                    const isCurrent = activeStep === num;
                    const isDone = activeStep > num;
                    return (
                      <Grid key={num} size={{ xs: 4 }}>
                        <Paper
                          sx={{
                            px: 1.5,
                            py: 1.25,
                            boxShadow: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1,
                            bgcolor: isCurrent ? FM_COLORS.primary : isDone ? FM_COLORS.successLight : FM_COLORS.inputBackground,
                            color: isCurrent ? '#FFFFFF' : isDone ? FM_COLORS.success : FM_COLORS.textSecondary,
                            borderColor: isCurrent ? FM_COLORS.primary : isDone ? FM_COLORS.successBorder : FM_COLORS.border,
                          }}
                        >
                          <Box
                            sx={{
                              width: 22,
                              height: 22,
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              flexShrink: 0,
                              bgcolor: isCurrent ? 'rgba(255,255,255,0.22)' : FM_COLORS.surface,
                            }}
                          >
                            {isDone ? '✓' : num}
                          </Box>
                          <Typography variant="caption" noWrap sx={{ color: 'inherit', fontWeight: 700 }}>
                            {label}
                          </Typography>
                        </Paper>
                      </Grid>
                    );
                  })}
                </Grid>

                {/* Route Strip */}
                <Paper sx={{ overflow: 'hidden', borderRadius: '12px' }}>
                  <LiveOrderMap orderId={active.orderId} fallbackOrder={active} />
                  <Stack
                    direction="row" sx={{ px: 2, py: 1.25, bgcolor: FM_COLORS.surface, borderTop: `1px solid ${FM_COLORS.border}`, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 600 }}>
                      {active.restaurant} → {active.customerAddress || 'Customer drop-off'}
                    </Typography>
                    <Typography variant="caption" sx={{ color: FM_COLORS.primaryDark, fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                      {active.distanceKm ? `${active.distanceKm} km` : 'Route Ready'} · Fee {formatPrice(active.earnings)}
                    </Typography>
                  </Stack>
                </Paper>

                {/* Order Checklist */}
                <Paper sx={{ p: 2, bgcolor: FM_COLORS.inputBackground, boxShadow: 'none' }}>
                  <Stack direction="row" sx={{ mb: 1.5, justifyContent: "space-between" }}>
                    <Box>
                      <Typography variant="caption" color="text.secondary">Restaurant</Typography>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{active.restaurant}</Typography>
                    </Box>
                    <Box sx={{ textAlign: 'right' }}>
                      <Typography variant="caption" color="text.secondary">Customer</Typography>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{active.customer}</Typography>
                    </Box>
                  </Stack>
                  <Divider sx={{ my: 1.25 }} />
                  <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {active.items.map(i => `${i.name} ×${i.quantity}`).join(', ')}
                    </Typography>
                    <StatusPill label={`Delivery Fee ${formatPrice(active.earnings)}`} tone="success" />
                  </Stack>
                  {active.customerNote ? (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                      Instructions: {active.customerNote}
                    </Typography>
                  ) : null}
                </Paper>

                {/* Step-Specific Controls */}
                {activeStep === 1 ? (
                  <Stack spacing={2}>
                    <FormControlLabel
                      control={<Checkbox checked={sealedChecked} onChange={e => setSealedChecked(e.target.checked)} />}
                      label={<Typography variant="body2" sx={{ fontWeight: 600 }}>Sealed bag verified with restaurant staff</Typography>}
                    />

                    <Paper sx={{ p: 2, boxShadow: 'none' }}>
                      <Stack direction="row" sx={{ mb: 1, justifyContent: "space-between", alignItems: "center" }}>
                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                          4-DIGIT PICKUP PIN
                        </Typography>
                        {!active.isApi ? (
                          <Button size="small" variant="text" onClick={() => setShowDemoCode(true)} sx={{ p: 0, minWidth: 'auto', fontSize: '0.75rem' }}>
                            {showDemoCode ? `Demo code: ${DEMO_PICKUP_CODE}` : 'Show demo code'}
                          </Button>
                        ) : (
                          <Typography variant="caption" color="text.secondary">Ask kitchen staff</Typography>
                        )}
                      </Stack>
                      <TextField
                        fullWidth
                        placeholder="Enter 4-digit pickup PIN"
                        value={pinCode}
                        onChange={e => { setPinCode(e.target.value.replace(/\D/g, '').slice(0, 4)); setError(''); }}
                        slotProps={{ htmlInput: { maxLength: 4, inputMode: 'numeric', style: { fontSize: '1.35rem', fontWeight: 800, letterSpacing: '0.4em', textAlign: 'center' } } }}
                      />
                    </Paper>

                    <Button fullWidth variant="contained" size="large" disabled={busy} onClick={confirmPickup} sx={{ py: 1.4 }}>
                      {busy ? 'Confirming…' : 'Confirm Pickup & Start Route →'}
                    </Button>
                  </Stack>
                ) : activeStep === 2 ? (
                  <Stack spacing={2}>
                    {active.status !== 'arrived' && !active.isApi ? (
                      <Button
                        fullWidth
                        variant="outlined"
                        onClick={() => {
                          dispatch(advanceRiderDelivery({ userKey: rider.userKey, to: 'arrived' }));
                          setToast('Marked arrived at customer');
                        }}
                      >
                        Mark Arrived at Customer
                      </Button>
                    ) : null}

                    <Paper sx={{ p: 2, bgcolor: FM_COLORS.inputBackground, boxShadow: 'none' }}>
                      <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 700 }}>
                        Optional Delivery Proof Photo
                      </Typography>
                      <FileDropzone
                        label={uploadingProof ? 'Uploading photo…' : 'Add delivery photo (optional)'}
                        imageOnly
                        disabled={busy || uploadingProof}
                        onFiles={([file]) => { if (file) uploadProof(file); }}
                      />
                      <ProofImage url={active.proofUrl} style={{ width: '100%', height: 140, marginTop: 12, borderRadius: 10 }} />
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                        Your photo is uploaded privately and can only be viewed from your rider account. You can complete without a photo.
                      </Typography>
                    </Paper>

                    <Button
                      fullWidth
                      variant="contained"
                      size="large"
                      disabled={busy || uploadingProof || (!active.isApi && active.status === 'to-pickup')}
                      onClick={completeDropOff}
                      sx={{ py: 1.4 }}
                    >
                      {busy ? 'Completing…' : 'Confirm Order Delivered →'}
                    </Button>
                  </Stack>
                ) : (
                  <Stack spacing={2} sx={{ textAlign: 'center', py: 2 }}>
                    <Typography variant="h6">Delivery Completed!</Typography>
                    <Typography variant="body2" color="text.secondary">
                      Payout earned: <strong>{formatPrice(active.earnings)}</strong>
                    </Typography>
                    <Stack direction="row" spacing={1.5} sx={{ justifyContent: "center" }}>
                      <Button component={Link} to={`/rider/deliveries/${esc(active.id)}/rate`} variant="contained">
                        Rate This Delivery
                      </Button>
                      <Button component={Link} to="/rider/jobs" variant="outlined">
                        Return to Jobs
                      </Button>
                    </Stack>
                  </Stack>
                )}

                {activeStep < 3 ? (
                  <Grid container spacing={1.5}>
                    <Grid size={{ xs: 6 }}>
                      <Button
                        component={Link}
                        to="/rider/support"
                        fullWidth
                        variant="outlined"
                        startIcon={<PhoneOutlinedIcon fontSize="small" />}
                      >
                        Contact Support
                      </Button>
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                      <Button
                        component={Link}
                        to="/rider/jobs"
                        fullWidth
                        variant="outlined"
                        startIcon={<NavigationOutlinedIcon fontSize="small" />}
                      >
                        All Offers
                      </Button>
                    </Grid>
                  </Grid>
                ) : null}
              </Stack>
            )}
          </CardPanel>
        </Grid>
      </Grid>

      <StitchToast open={Boolean(toast)} message={toast} onClose={() => setToast('')} />
    </Stack>
  );
}

/* ============================================================================
 * 2. RIDER EARNINGS & WEEKLY PAYOUT ANALYTICS (/rider/earnings)
 * ========================================================================== */
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function RiderEarningsDashboard() {
  const { deliveries, earnings } = useRider();
  const { params, change } = useFilters();
  const [toast, setToast] = useState('');

  const last = params.get('period') === 'last';
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (last ? 13 : 6));
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (last ? 6 : -1));
  const rows = deliveries.filter(item => {
    const time = Date.parse(item.completedAt);
    return time >= start.getTime() && time < end.getTime();
  });

  const shown = last ? earnings?.previousWeek : earnings?.week;
  const tripCount = shown?.deliveries ?? rows.length;
  const totalAmount = shown?.earnings ?? rows.reduce((s, r) => s + Number(r.earnings || 0), 0);
  const avgPayout = tripCount > 0 ? Math.round(totalAmount / tripCount) : 0;

  // Build 7-day chart buckets strictly from real period dates
  const buckets = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const isToday = !last && d.toDateString() === today.toDateString();
    const total = rows
      .filter(r => {
        const dt = new Date(r.completedAt);
        return `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}` === key;
      })
      .reduce((acc, r) => acc + Number(r.earnings || 0), 0);
    return { label: DAY_NAMES[d.getDay()], total, isToday };
  });
  const maxBucket = Math.max(500, ...buckets.map(b => b.total));

  const csvCols = [
    { label: 'Order ID', value: r => `#${r.orderId || r.id}` },
    { label: 'Restaurant', value: r => r.restaurant },
    { label: 'Drop-off Zone', value: r => r.customerAddress || '—' },
    { label: 'Completed Date', value: r => new Date(r.completedAt).toLocaleDateString() },
    { label: 'Earnings', value: r => formatPrice(r.earnings) },
  ];

  return (
    <Stack spacing={3}>
      <PageTitleHeader
        kicker="RIDER PORTAL"
        title="Earnings & Payouts"
        subtitle="Track completed deliveries, daily payouts, and weekly totals."
        actions={
          <>
            <Button
              variant="outlined"
              size="small"
              startIcon={<DownloadOutlinedIcon fontSize="small" />}
              disabled={!rows.length}
              onClick={() => {
                exportCsv('Rider-Earnings', csvCols, rows);
                setToast('Earnings CSV exported');
              }}
            >
              Export CSV
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<PrintOutlinedIcon fontSize="small" />}
              onClick={() => window.print()}
            >
              Print Statement
            </Button>
          </>
        }
        sx={{ mb: 0 }}
      />

      {/* Consistent Pill Tabs */}
      <Box>
        <Paper
          role="tablist"
          aria-label="Earnings timeframe"
          sx={{ p: 0.5, borderRadius: '999px', bgcolor: FM_COLORS.inputBackground, display: 'inline-flex', gap: 0.5, boxShadow: 'none' }}
        >
          {[
            ['This Week', !last, () => change({ period: '' }), null],
            ['Last Week', last, () => change({ period: 'last' }), null],
            ['Delivery History', false, null, '/rider/history'],
          ].map(([label, active, onClick, href]) => (
            <Button
              key={label}
              component={href ? Link : 'button'}
              to={href || undefined}
              onClick={onClick || undefined}
              role="tab"
              aria-selected={active}
              size="small"
              sx={{
                px: 2.25,
                py: 0.75,
                borderRadius: '999px',
                bgcolor: active ? FM_COLORS.surface : 'transparent',
                color: active ? FM_COLORS.primaryDark : FM_COLORS.textSecondary,
                border: active ? `1px solid ${FM_COLORS.primary}` : '1px solid transparent',
                boxShadow: active ? '0 1px 2px rgba(33,27,24,0.06)' : 'none',
              }}
            >
              {label}
            </Button>
          ))}
        </Paper>
      </Box>

      {!earnings ? (
        <Alert severity="info" role="status">Earnings summary is loading or waiting for backend sync.</Alert>
      ) : null}

      {/* 3 Balanced KPI Cards */}
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 4 }}>
          <CardPanel>
            <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                {last ? 'Last Week Total' : 'This Week Total'}
              </Typography>
              <Box sx={{ width: 34, height: 34, borderRadius: '10px', bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <PaymentsOutlinedIcon fontSize="small" />
              </Box>
            </Stack>
            <Stack direction="row" sx={{ mt: 1.5, alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
              <Typography variant="h4" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                {earnings ? formatPrice(totalAmount) : '—'}
              </Typography>
              <Chip
                size="small"
                icon={<TrendingUpIcon sx={{ fontSize: '14px !important', color: `${FM_COLORS.success} !important` }} />}
                label="Synced payouts"
                sx={{ bgcolor: FM_COLORS.successLight, color: FM_COLORS.success, border: `1px solid ${FM_COLORS.successBorder}` }}
              />
            </Stack>
          </CardPanel>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <CardPanel>
            <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>Completed Deliveries</Typography>
              <Box sx={{ width: 34, height: 34, borderRadius: '10px', bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <LocalShippingOutlinedIcon fontSize="small" />
              </Box>
            </Stack>
            <Typography variant="h4" sx={{ mt: 1.5, fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
              {earnings ? `${tripCount} trip${tripCount === 1 ? '' : 's'}` : '—'}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              Avg {formatPrice(avgPayout)} / delivery
            </Typography>
          </CardPanel>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <CardPanel>
            <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>Today</Typography>
              <Box sx={{ width: 34, height: 34, borderRadius: '10px', bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <TodayOutlinedIcon fontSize="small" />
              </Box>
            </Stack>
            <Typography variant="h4" sx={{ mt: 1.5, fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
              {earnings ? formatPrice(earnings.today.earnings) : '—'}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {earnings ? `${earnings.today.deliveries ?? 0} completed trips today` : 'Pending sync'}
            </Typography>
          </CardPanel>
        </Grid>
      </Grid>

      {/* Weekly Breakdown Chart */}
      <CardPanel>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 3, justifyContent: "space-between", alignItems: { sm: 'center' } }}>
          <Box>
            <Typography variant="h6">Weekly Breakdown</Typography>
            <Typography variant="caption" color="text.secondary">
              Daily completed trip payouts in Rs.
            </Typography>
          </Box>
          <Stack direction="row" spacing={2}>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
              <Box sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: FM_COLORS.primary }} />
              <Typography variant="caption" color="text.secondary">Completed Day</Typography>
            </Stack>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
              <Box sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: FM_COLORS.primaryMuted }} />
              <Typography variant="caption" color="text.secondary">Today</Typography>
            </Stack>
          </Stack>
        </Stack>

        <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', height: 210, gap: { xs: 1.5, sm: 3 }, pt: 3, px: { xs: 0, sm: 2 }, borderBottom: `1px solid ${FM_COLORS.border}` }}>
          {buckets.map((bar, idx) => {
            const pct = bar.total > 0 ? Math.max(8, Math.round((bar.total / maxBucket) * 100)) : 4;
            return (
              <Tooltip key={`${bar.label}-${idx}`} title={`${bar.label}: ${formatPrice(bar.total)}`} arrow>
                <Box sx={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', pb: 1 }}>
                  <Box
                    sx={{
                      width: '100%',
                      maxWidth: 44,
                      height: `${pct}%`,
                      borderRadius: '8px 8px 0 0',
                      bgcolor: bar.total === 0 ? FM_COLORS.border : bar.isToday ? FM_COLORS.primaryMuted : FM_COLORS.primary,
                      transition: 'height 220ms ease',
                    }}
                  />
                </Box>
              </Tooltip>
            );
          })}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: { xs: 1.5, sm: 3 }, pt: 1, px: { xs: 0, sm: 2 } }}>
          {buckets.map((bar, idx) => (
            <Typography
              key={`${bar.label}-lbl-${idx}`}
              variant="caption"
              sx={{
                flex: 1,
                textAlign: 'center',
                fontWeight: bar.isToday ? 800 : 500,
                color: bar.isToday ? FM_COLORS.primaryDark : FM_COLORS.textSecondary,
              }}
            >
              {bar.label}
            </Typography>
          ))}
        </Box>
      </CardPanel>

      {/* Payouts Table */}
      <TableContainer component={Paper} sx={{ overflowX: 'auto' }}>
        <Stack direction="row" sx={{ px: 3, py: 2, borderBottom: `1px solid ${FM_COLORS.border}`, justifyContent: "space-between", alignItems: "center" }}>
          <Typography variant="h6">Recent Payouts</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            Showing {rows.length} completed deliver{rows.length === 1 ? 'y' : 'ies'}
          </Typography>
        </Stack>
        <Table aria-label="Payout ledger">
          <TableHead>
            <TableRow sx={{ bgcolor: FM_COLORS.inputBackground }}>
              <TableCell sx={{ fontSize: '0.75rem', fontWeight: 700, color: FM_COLORS.textSecondary }}>Order ID</TableCell>
              <TableCell sx={{ fontSize: '0.75rem', fontWeight: 700, color: FM_COLORS.textSecondary }}>Restaurant</TableCell>
              <TableCell sx={{ fontSize: '0.75rem', fontWeight: 700, color: FM_COLORS.textSecondary }}>Drop-off</TableCell>
              <TableCell sx={{ fontSize: '0.75rem', fontWeight: 700, color: FM_COLORS.textSecondary }}>Date</TableCell>
              <TableCell sx={{ fontSize: '0.75rem', fontWeight: 700, color: FM_COLORS.textSecondary }}>Status</TableCell>
              <TableCell align="right" sx={{ fontSize: '0.75rem', fontWeight: 700, color: FM_COLORS.textSecondary }}>Earnings</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {!rows.length ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                  <Typography variant="body2" color="text.secondary">No completed deliveries in this period.</Typography>
                </TableCell>
              </TableRow>
            ) : null}

            {rows.map(row => (
              <TableRow key={row.id} hover>
                <TableCell sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  #{row.orderId || row.id}
                </TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{row.restaurant}</TableCell>
                <TableCell sx={{ color: FM_COLORS.textSecondary }}>{row.customerAddress || '—'}</TableCell>
                <TableCell sx={{ color: FM_COLORS.textSecondary, fontVariantNumeric: 'tabular-nums' }}>
                  {new Date(row.completedAt).toLocaleDateString()}
                </TableCell>
                <TableCell>
                  <StatusPill label={row.status || 'Paid'} tone="success" />
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                  {formatPrice(row.earnings)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <StitchToast open={Boolean(toast)} message={toast} onClose={() => setToast('')} />
    </Stack>
  );
}
