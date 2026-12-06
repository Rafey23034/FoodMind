import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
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
import TagIcon from '@mui/icons-material/Tag';
import TimerOutlinedIcon from '@mui/icons-material/TimerOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import SearchIcon from '@mui/icons-material/Search';
import AddIcon from '@mui/icons-material/Add';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import {
  PARTNER_STAGE_LABELS,
  archivePartnerMenuItem,
  delayPartnerPickup,
  formatPrice,
  loadPartnerExamples,
  orderNumber,
  partnerStage,
  reorderPartnerMenu,
  savePartnerMenuItem,
  selectMenuCategories,
  selectMenuItems,
  selectPartnerOrders,
  setPartnerMenuItemAvailability,
  transitionPartnerOrder,
  userKey,
} from '@foodmind/core';
import { useOrders } from '@foodmind/mobile/src/hooks/useRealtimeOrders';
import usePartner from '@foodmind/mobile/src/components/partner/usePartner';
import { getFoodPhoto } from '@foodmind/mobile/src/data/foodPhotos';
import { Link } from '../browser';
import DataTable, { FilterPanel, exportCsv, useFilters } from '../DataTable';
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
const contains = (query, ...values) => !query?.trim() || values.join(' ').toLowerCase().includes(query.trim().toLowerCase());
const column = (key, label, value, render, sortValue) => ({ key, label, value, render, sortValue });

/* ============================================================================
 * 1. PARTNER LIVE ORDERS KANBAN + DOCKED ORDER ACTION INSPECTOR
 * ========================================================================== */
export function PartnerLiveOrdersWorkspace({ route }) {
  const user = useSelector(state => state.auth.user);
  // The merged partner profile: the restaurant document once approved, the onboarding draft before that.
  const account = usePartner();
  const source = useSelector(selectPartnerOrders);
  const dispatch = useDispatch();
  const realtime = useOrders('partner');
  const { params, change } = useFilters();

  const [paymentFilter, setPaymentFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(route?.params?.orderId || null);
  const [prepMinutes, setPrepMinutes] = useState(20);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [contactOpen, setContactOpen] = useState(false);

  const q = params.get('q') || '';
  const viewTable = params.get('view') === 'table';
  const apiPartner = Boolean(user?.id);
  const allowed = realtime.kind === 'ready' || realtime.kind === 'empty' || realtime.stale;
  const rtError = realtime.error ? realtime.message : '';

  const filtered = source.filter(order => {
    const matchText = contains(q, order.id, order.restaurant, order.customerName, ...order.items.map(i => i.name));
    const st = partnerStage(order);
    const matchStage = stageFilter === 'all' || st === stageFilter;
    const matchPay = paymentFilter === 'all' || (paymentFilter === 'paid' ? order.isPaid : !order.isPaid);
    return matchText && matchStage && matchPay;
  });

  useEffect(() => {
    if (route?.params?.orderId) {
      setSelectedId(route.params.orderId);
    } else if (!selectedId && source.length) {
      const preferred = source.find(o => ['ready', 'preparing', 'new'].includes(partnerStage(o))) || source[0];
      setSelectedId(preferred.id);
    }
  }, [route?.params?.orderId, source, selectedId]);

  const selectedOrder =
    source.find(o => String(o.id) === String(selectedId)) ||
    filtered[0] ||
    source[0] ||
    null;

  const incomingCount = source.filter(o => partnerStage(o) === 'new').length;
  const preparingCount = source.filter(o => partnerStage(o) === 'preparing').length;
  const readyCount = source.filter(o => partnerStage(o) === 'ready').length;
  const completedCount = source.filter(o => ['picked-up', 'delivered'].includes(partnerStage(o))).length;

  async function runStage(order, stage, customPrep) {
    if (busy || !order) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await dispatch(transitionPartnerOrder({ id: order.id, stage, prepMinutes: customPrep || prepMinutes }));
      if (res.ok) {
        setToast(`Order #${orderNumber(order)} → ${PARTNER_STAGE_LABELS[stage] || stage}`);
      } else {
        setErrorMsg(res.error || 'Could not update order status.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function runDelay(order) {
    if (busy || !order) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await dispatch(delayPartnerPickup(order.id));
      if (res.ok) setToast(`Added +5 min prep delay to #${orderNumber(order)}`);
      else setErrorMsg(res.error || 'Could not extend prep time.');
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    column('id', 'Order', row => `#${row.id}`, row => (
      <Button size="small" variant="text" onClick={() => { change({ view: '' }); setSelectedId(row.id); }} sx={{ p: 0, minWidth: 'auto' }}>
        #{row.id}
      </Button>
    )),
    column('party', 'Customer', row => row.customerName || 'FoodMind diner'),
    column('status', 'Status', row => PARTNER_STAGE_LABELS[partnerStage(row)], row => <StatusPill label={PARTNER_STAGE_LABELS[partnerStage(row)]} tone="primary" />),
    column('payment', 'Payment', row => (row.isPaid ? 'Paid' : 'Cash on Delivery')),
    column('total', 'Total', row => formatPrice(row.total), null, row => row.total),
  ];

  const selectedStage = selectedOrder ? partnerStage(selectedOrder) : null;
  const updatePreviewMsg = selectedOrder
    ? selectedStage === 'ready'
      ? `Your order from ${account.profile?.name || 'the kitchen'} is ready for pickup. The rider should be on the way shortly.`
      : selectedStage === 'picked-up'
        ? 'Your rider has collected your order and is on the way.'
        : selectedStage === 'preparing'
          ? 'Your order has been accepted and is being prepared.'
          : selectedStage === 'delivered'
            ? 'Your order has been delivered. Enjoy your meal!'
            : selectedStage === 'rejected'
              ? 'This order could not be accepted.'
              : 'Your order has been received by the restaurant.'
    : '';

  return (
    <Stack spacing={2.5}>
      <PageTitleHeader
        kicker="KITCHEN OPERATIONS"
        title="Live Orders"
        subtitle="Accept, prepare, and coordinate rider handoff in real time."
        actions={
          <>
            <Button
              size="small"
              variant="outlined"
              onClick={() =>
                dispatch(
                  loadPartnerExamples({
                    userKey: userKey(user),
                    at: new Date().toISOString(),
                    reset: Boolean(account.demoOrders?.length),
                  }),
                )
              }
            >
              {account.demoOrders?.length ? 'Reset sample orders' : 'Load sample orders'}
            </Button>

            <Paper sx={{ p: 0.5, borderRadius: '12px', display: 'inline-flex', gap: 0.5, bgcolor: FM_COLORS.inputBackground }}>
              <Button
                size="small"
                onClick={() => change({ view: '' })}
                sx={{
                  borderRadius: '9px',
                  px: 2,
                  bgcolor: !viewTable ? FM_COLORS.surface : 'transparent',
                  color: !viewTable ? FM_COLORS.text : FM_COLORS.textSecondary,
                  boxShadow: !viewTable ? '0 1px 2px rgba(33,27,24,0.08)' : 'none',
                }}
              >
                Kanban Board
              </Button>
              <Button
                size="small"
                onClick={() => change({ view: 'table' })}
                sx={{
                  borderRadius: '9px',
                  px: 2,
                  bgcolor: viewTable ? FM_COLORS.surface : 'transparent',
                  color: viewTable ? FM_COLORS.text : FM_COLORS.textSecondary,
                  boxShadow: viewTable ? '0 1px 2px rgba(33,27,24,0.08)' : 'none',
                }}
              >
                All Orders Table
              </Button>
            </Paper>
          </>
        }
        sx={{ mb: 0 }}
      />

      {/* Inline Filter Row + Compact 4-Metric Kitchen KPI Strip */}
      <Stack
        direction={{ xs: 'column', xl: 'row' }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { xl: 'center' } }}
      >
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.25, alignItems: "center" }}>
          <TextField
            size="small"
            placeholder="Search #order or dish..."
            value={q}
            onChange={e => change({ q: e.target.value })}
            sx={{ width: { xs: '100%', sm: 235 } }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <TagIcon sx={{ fontSize: 16, color: FM_COLORS.textSecondary }} />
                  </InputAdornment>
                ),
              },
            }}
          />

          <Select
            size="small"
            value={paymentFilter}
            onChange={e => setPaymentFilter(e.target.value)}
            sx={{ minWidth: 145, borderRadius: '10px', bgcolor: FM_COLORS.surface }}
          >
            <MenuItem value="all">Payment: All</MenuItem>
            <MenuItem value="cod">Cash on Delivery</MenuItem>
            <MenuItem value="paid">Online Paid</MenuItem>
          </Select>

          <Select
            size="small"
            value={stageFilter}
            onChange={e => setStageFilter(e.target.value)}
            sx={{ minWidth: 150, borderRadius: '10px', bgcolor: FM_COLORS.surface }}
          >
            <MenuItem value="all">Stage: All Stages</MenuItem>
            <MenuItem value="new">Incoming</MenuItem>
            <MenuItem value="preparing">Preparing</MenuItem>
            <MenuItem value="ready">Ready for Pickup</MenuItem>
          </Select>
        </Stack>

        <Grid container spacing={1.25} sx={{ flexShrink: 0 }}>
          {[
            ['Incoming', incomingCount, FM_COLORS.primary],
            ['Preparing', preparingCount, FM_COLORS.warning],
            ['Ready for Pickup', readyCount, FM_COLORS.success],
            ['Completed', completedCount, FM_COLORS.info],
          ].map(([label, val, dot]) => (
            <Grid key={label} size={{ xs: 6, sm: 3 }}>
              <Paper sx={{ px: 1.75, py: 1, display: 'flex', alignItems: 'center', gap: 1, whiteSpace: 'nowrap' }}>
                {label === 'Completed' ? (
                  <TimerOutlinedIcon sx={{ fontSize: 15, color: dot }} />
                ) : (
                  <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: dot, flexShrink: 0 }} />
                )}
                <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                  {label} ({val})
                </Typography>
              </Paper>
            </Grid>
          ))}
        </Grid>
      </Stack>

      {(rtError || errorMsg) ? (
        <Alert severity="error" action={rtError ? <Button size="small" onClick={() => realtime.retry()}>Retry</Button> : null}>
          {rtError || errorMsg}
        </Alert>
      ) : null}

      {viewTable ? (
        <Grid container spacing={2.5} sx={{ alignItems: "flex-start" }}>
          <Grid size={{ xs: 12, lg: 3 }}>
            <FilterPanel
              fields={[
                { key: 'q', label: 'Search' },
                { key: 'status', label: 'Status', options: [...new Set(source.map(o => PARTNER_STAGE_LABELS[partnerStage(o)]))] },
              ]}
            />
          </Grid>
          <Grid size={{ xs: 12, lg: 9 }}>
            <DataTable
              name="Orders"
              columns={columns}
              rows={filtered}
              loading={Boolean(user?.id && realtime.kind !== 'idle' && !allowed && !rtError)}
              error={rtError}
              onRetry={() => realtime.retry()}
              empty="No matching orders."
              actions={(row, close) => (
                <Button size="small" variant="text" onClick={() => { close(); change({ view: '' }); setSelectedId(row.id); }}>
                  Inspect Order
                </Button>
              )}
            />
          </Grid>
        </Grid>
      ) : apiPartner && !allowed && !rtError && !source.length ? (
        <CardPanel sx={{ py: 5, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary" role="status">Loading live kitchen orders…</Typography>
        </CardPanel>
      ) : (
        <Grid container spacing={2.5} sx={{ alignItems: "flex-start" }}>
          {/* Left 3-Column Kanban (8 / 12 cols on desktop) */}
          <Grid size={{ xs: 12, lg: 8 }}>
            <Grid container spacing={2}>
              {[
                ['new', '1. Incoming', FM_COLORS.primaryLight, FM_COLORS.primaryDark],
                ['preparing', '2. Preparing', FM_COLORS.warningLight, '#9A6008'],
                ['ready', '3. Ready for Pickup', FM_COLORS.successLight, FM_COLORS.success],
              ].map(([stageKey, heading, badgeBg, badgeInk]) => {
                const lane = filtered.filter(o => partnerStage(o) === stageKey);
                return (
                  <Grid key={stageKey} size={{ xs: 12, md: 4 }}>
                    <Paper sx={{ p: 1.75, bgcolor: FM_COLORS.inputBackground, borderRadius: '16px', minHeight: 280 }}>
                      <Stack direction="row" sx={{ px: 0.5, mb: 1.75, justifyContent: "space-between", alignItems: "center" }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{heading}</Typography>
                        <Chip
                          size="small"
                          label={lane.length}
                          sx={{ height: 22, fontSize: '0.72rem', fontWeight: 800, bgcolor: badgeBg, color: badgeInk, fontVariantNumeric: 'tabular-nums' }}
                        />
                      </Stack>

                      <Stack spacing={1.5}>
                        {!lane.length ? (
                          <Typography variant="caption" color="text.secondary" sx={{ p: 1 }}>
                            No orders in this stage.
                          </Typography>
                        ) : null}

                        {lane.map(order => {
                          const isSelected = selectedOrder && String(selectedOrder.id) === String(order.id);
                          return (
                            <Paper
                              key={order.id}
                              onClick={() => setSelectedId(order.id)}
                              sx={{
                                p: 1.75,
                                cursor: 'pointer',
                                border: isSelected ? `2px solid ${FM_COLORS.primary}` : `1px solid ${FM_COLORS.border}`,
                                transition: 'border-color 140ms ease',
                                '&:hover': { borderColor: FM_COLORS.primaryBorder },
                              }}
                            >
                              <Stack direction="row" sx={{ mb: 1, justifyContent: "space-between", alignItems: "center" }}>
                                <Typography
                                  variant="caption" sx={{ color: isSelected ? FM_COLORS.primary : FM_COLORS.text, fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}
                                >
                                  #{orderNumber(order)}
                                </Typography>
                                {stageKey === 'ready' ? (
                                  <StatusPill label="Ready" tone="success" sx={{ height: 22 }} />
                                ) : (
                                  <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                                    {order.prepMinutes ? `${order.prepMinutes}m prep` : 'New'}
                                  </Typography>
                                )}
                              </Stack>

                              <Typography variant="body2" sx={{ lineHeight: 1.35, fontWeight: 700 }}>
                                {order.items.map(i => `${i.name} ×${i.quantity}`).join(', ')}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75, fontVariantNumeric: 'tabular-nums' }}>
                                {formatPrice(order.total)} · {order.isPaid ? 'Online Paid' : 'Cash on Delivery'}
                              </Typography>

                              {stageKey === 'new' ? (
                                <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} onClick={e => e.stopPropagation()}>
                                  <Button
                                    size="small"
                                    variant="contained"
                                    disabled={busy}
                                    onClick={() => runStage(order, 'preparing', 20)}
                                    sx={{ flex: 1, fontSize: '0.73rem', py: 0.65, whiteSpace: 'nowrap' }}
                                  >
                                    Accept (20m)
                                  </Button>
                                  <Button
                                    size="small"
                                    variant="text"
                                    disabled={busy}
                                    onClick={() =>
                                      confirmAction({
                                        title: `Reject order #${orderNumber(order)}?`,
                                        message: 'The customer will be notified that the order could not be accepted.',
                                        confirmLabel: 'Reject Order',
                                        onConfirm: () => runStage(order, 'rejected'),
                                      })
                                    }
                                    sx={{
                                      minWidth: 'auto',
                                      px: 1.25,
                                      py: 0.65,
                                      fontSize: '0.73rem',
                                      bgcolor: FM_COLORS.dangerLight,
                                      color: FM_COLORS.danger,
                                      '&:hover': { bgcolor: '#FBDADB' },
                                    }}
                                  >
                                    Reject
                                  </Button>
                                </Stack>
                              ) : null}

                              {stageKey === 'preparing' ? (
                                <Button
                                  fullWidth
                                  size="small"
                                  variant="contained"
                                  disabled={busy}
                                  onClick={e => {
                                    e.stopPropagation();
                                    runStage(order, 'ready');
                                  }}
                                  sx={{ mt: 1.5, fontSize: '0.75rem', py: 0.75 }}
                                >
                                  Mark Ready for Pickup
                                </Button>
                              ) : null}

                              {stageKey === 'ready' && order.pickupCode ? (
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, fontVariantNumeric: 'tabular-nums' }}>
                                  Pickup Code: <strong>{order.pickupCode}</strong>
                                </Typography>
                              ) : null}
                            </Paper>
                          );
                        })}
                      </Stack>
                    </Paper>
                  </Grid>
                );
              })}
            </Grid>
          </Grid>

          {/* Right Docked Panel: Order Action Inspector (4 / 12 cols on desktop) */}
          <Grid size={{ xs: 12, lg: 4 }}>
            <CardPanel sx={{ position: { lg: 'sticky' }, top: { lg: 88 }, p: 2.75 }}>
              {!selectedOrder ? (
                <Box sx={{ py: 5, textAlign: 'center' }}>
                  <Typography variant="h6" gutterBottom>No order selected</Typography>
                  <Typography variant="body2" color="text.secondary">
                    Select any order card on the Kanban board to inspect items, prep time, and handoff controls.
                  </Typography>
                </Box>
              ) : (
                <Stack spacing={2.5}>
                  <Stack direction="row" sx={{ pb: 2, borderBottom: `1px solid ${FM_COLORS.border}`, justifyContent: "space-between", alignItems: "center" }}>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: '0.08em', fontWeight: 700 }}>
                        ORDER INSPECTOR
                      </Typography>
                      <Typography variant="h6" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                        #{orderNumber(selectedOrder)}
                      </Typography>
                    </Box>
                    <StatusPill
                      label={PARTNER_STAGE_LABELS[selectedStage] || selectedStage}
                      tone={selectedStage === 'ready' || selectedStage === 'delivered' ? 'success' : selectedStage === 'rejected' ? 'danger' : 'primary'}
                    />
                  </Stack>

                  {/* Items Breakdown */}
                  <Box>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1, fontWeight: 700 }}>
                      ITEMS BREAKDOWN
                    </Typography>
                    <Paper sx={{ p: 2, bgcolor: FM_COLORS.inputBackground, boxShadow: 'none' }}>
                      <Stack spacing={1}>
                        {selectedOrder.items.map((item, i) => (
                          <Stack key={`${item.id}-${i}`} direction="row" sx={{ fontSize: '0.85rem', justifyContent: "space-between" }}>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                              {item.name} ×{item.quantity}
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatPrice(item.price * item.quantity)}
                            </Typography>
                          </Stack>
                        ))}
                        <Divider sx={{ my: 0.75 }} />
                        <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                          <Typography variant="caption" sx={{ fontWeight: 700 }}>Receipt Summary</Typography>
                          <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                            {formatPrice(selectedOrder.total)} · {selectedOrder.isPaid ? 'Online Paid' : 'Cash on Delivery'}
                          </Typography>
                        </Stack>
                      </Stack>
                    </Paper>
                  </Box>

                  {/* 4-Step Horizontal Workflow Bar */}
                  <Box>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1, fontWeight: 700 }}>
                      ORDER PROGRESS
                    </Typography>
                    <Paper
                      sx={{
                        px: 1.5,
                        py: 1.25,
                        bgcolor: FM_COLORS.inputBackground,
                        boxShadow: 'none',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 0.5,
                      }}
                    >
                      {[
                        ['Accepted', ['preparing', 'ready', 'picked-up', 'delivered'].includes(selectedStage)],
                        ['Preparing', ['ready', 'picked-up', 'delivered'].includes(selectedStage)],
                        ['Ready', ['ready', 'picked-up', 'delivered'].includes(selectedStage)],
                        ['Picked Up', ['picked-up', 'delivered'].includes(selectedStage)],
                      ].map(([lbl, done], i) => (
                        <React.Fragment key={lbl}>
                          {i > 0 ? <Typography variant="caption" color="text.secondary">→</Typography> : null}
                          <Typography
                            variant="caption" sx={{ color: done ? FM_COLORS.success : FM_COLORS.textSecondary, fontSize: '0.72rem', fontWeight: 700 }}
                          >
                            {lbl}{done ? ' ✓' : ''}
                          </Typography>
                        </React.Fragment>
                      ))}
                    </Paper>
                  </Box>

                  {/* Prep selector when New */}
                  {selectedStage === 'new' ? (
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1, fontWeight: 700 }}>
                        ESTIMATED PREP TIME
                      </Typography>
                      <Stack direction="row" spacing={1}>
                        {[15, 20, 30, 45].map(m => (
                          <Chip
                            key={m}
                            label={`${m} min`}
                            size="small"
                            clickable
                            onClick={() => setPrepMinutes(m)}
                            sx={
                              prepMinutes === m
                                ? { bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, border: `1px solid ${FM_COLORS.primary}` }
                                : { bgcolor: FM_COLORS.inputBackground }
                            }
                          />
                        ))}
                      </Stack>
                    </Box>
                  ) : null}

                  {/* Primary Action */}
                  <Stack spacing={1.25}>
                    {selectedStage === 'new' ? (
                      <Button fullWidth variant="contained" size="large" disabled={busy} onClick={() => runStage(selectedOrder, 'preparing', prepMinutes)}>
                        Accept Order ({prepMinutes} min)
                      </Button>
                    ) : selectedStage === 'preparing' ? (
                      <Button fullWidth variant="contained" size="large" disabled={busy} onClick={() => runStage(selectedOrder, 'ready')}>
                        Mark Ready for Pickup
                      </Button>
                    ) : selectedStage === 'ready' ? (
                      selectedOrder.source === 'api' ? (
                        <Alert severity="info" sx={{ borderRadius: '10px' }}>
                          Waiting for rider pickup code verification ({selectedOrder.pickupCode || 'ready'}).
                        </Alert>
                      ) : (
                        <Button fullWidth variant="contained" size="large" disabled={busy} onClick={() => runStage(selectedOrder, 'picked-up')}>
                          Mark Picked Up
                        </Button>
                      )
                    ) : null}

                    <Grid container spacing={1.25}>
                      <Grid size={{ xs: 6 }}>
                        <Button
                          fullWidth
                          variant="outlined"
                          size="small"
                          disabled={busy || !['preparing', 'ready'].includes(selectedStage)}
                          onClick={() => runDelay(selectedOrder)}
                        >
                          +5 min Delay
                        </Button>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Button
                          fullWidth
                          variant="outlined"
                          size="small"
                          disabled={!selectedOrder.rider || ['rejected', 'delivered'].includes(selectedStage)}
                          startIcon={<PhoneOutlinedIcon sx={{ fontSize: 15 }} />}
                          onClick={() => setContactOpen(!contactOpen)}
                        >
                          Contact Rider
                        </Button>
                      </Grid>
                    </Grid>
                  </Stack>

                  {contactOpen ? (
                    <Alert severity="info">
                      Rider: {selectedOrder.rider?.name || 'Assigned rider'}. Voice handoff activates once live delivery service connects.
                    </Alert>
                  ) : null}

                  {selectedOrder.source === 'api' && !['rejected', 'delivered'].includes(selectedStage) ? (
                    <Paper sx={{ overflow: 'hidden', borderRadius: '12px' }}>
                      <LiveOrderMap orderId={selectedOrder.id} fallbackOrder={selectedOrder} />
                    </Paper>
                  ) : null}

                  <Paper
                    sx={{
                      p: 1.5,
                      bgcolor: FM_COLORS.warningLight,
                      borderColor: FM_COLORS.warning,
                      boxShadow: 'none',
                      display: 'flex',
                      gap: 1.25,
                      alignItems: 'flex-start',
                    }}
                  >
                    <InfoOutlinedIcon sx={{ fontSize: 17, color: '#9A6008', mt: 0.2 }} />
                    <Box>
                      <Typography variant="caption" sx={{ display: 'block', fontWeight: 700 }}>
                        Customer Update Preview (No SMS/Push sent)
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        “{updatePreviewMsg}”
                      </Typography>
                    </Box>
                  </Paper>
                </Stack>
              )}
            </CardPanel>
          </Grid>
        </Grid>
      )}

      <StitchToast open={Boolean(toast)} message={toast} onClose={() => setToast('')} />
    </Stack>
  );
}

/* ============================================================================
 * 2. PARTNER MENU MANAGEMENT TABLE (/partner/menu)
 * ========================================================================== */
function InlineDirtyPriceCell({ row, onSave }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(String(row.price));

  useEffect(() => {
    setVal(String(row.price));
    setEditing(false);
  }, [row.price]);

  const numeric = Number(val);
  const dirty = Number.isFinite(numeric) && numeric > 0 && numeric !== Number(row.price);

  if (!editing && !dirty) {
    return (
      <Button
        variant="text"
        size="small"
        onClick={() => setEditing(true)}
        aria-label={`Edit price for ${row.name}`}
        sx={{
          color: FM_COLORS.text,
          fontWeight: 600,
          fontVariantNumeric: 'tabular-nums',
          px: 1,
          borderRadius: '8px',
          '&:hover': { bgcolor: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark },
        }}
      >
        {formatPrice(row.price)}
      </Button>
    );
  }

  return (
    <Stack
      component="form" direction="row" spacing={0.75} onSubmit={e => {
        e.preventDefault();
        if (dirty) onSave(numeric);
        else setEditing(false);
      }} sx={{ alignItems: "center" }}
    >
      <TextField
        size="small"
        type="number"
        autoFocus
        value={val}
        onChange={e => setVal(e.target.value)}
        slotProps={{ htmlInput: { min: 1, step: 1, 'aria-label': `Price for ${row.name}` } }}
        sx={{
          width: 98,
          '& .MuiOutlinedInput-root': {
            bgcolor: '#FFFFFF',
            '& fieldset': { borderColor: dirty ? FM_COLORS.primary : FM_COLORS.border, borderWidth: dirty ? 2 : 1 },
          },
          '& input': { py: 0.65, fontSize: '0.82rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' },
        }}
      />
      {dirty ? (
        <>
          <Button type="submit" size="small" variant="contained" sx={{ borderRadius: '999px', px: 1.5, py: 0.4, fontSize: '0.72rem', minWidth: 'auto' }}>
            Save
          </Button>
          <Button
            type="button"
            size="small"
            variant="outlined"
            onClick={() => { setVal(String(row.price)); setEditing(false); }}
            sx={{ borderRadius: '999px', px: 1.25, py: 0.4, fontSize: '0.72rem', minWidth: 'auto' }}
          >
            Reset
          </Button>
        </>
      ) : (
        <Button size="small" variant="text" onClick={() => setEditing(false)} sx={{ fontSize: '0.72rem', minWidth: 'auto' }}>
          Done
        </Button>
      )}
    </Stack>
  );
}

export function PartnerMenuManagement() {
  const items = useSelector(selectMenuItems);
  const categories = useSelector(selectMenuCategories);
  // The merged partner profile: the restaurant document once approved, the onboarding draft before that.
  const account = usePartner();
  const dispatch = useDispatch();
  const { params, change } = useFilters();

  const [selectedIds, setSelectedIds] = useState([]);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [anchorEl, setAnchorEl] = useState(null);
  const [menuRow, setMenuRow] = useState(null);

  const q = params.get('q') || '';
  const cat = params.get('category') || '';
  const avail = params.get('availability') || '';
  const filterActive = Boolean(q.trim() || cat || avail);

  const availableCount = items.filter(i => i.available !== false).length;
  const unavailableCount = items.length - availableCount;

  const rows = items.filter(row => {
    const matchText = contains(q, row.name, row.category);
    const matchCat = !cat || row.category === cat;
    const isAvail = row.available !== false;
    const matchAvail = !avail || (avail === 'Available' ? isAvail : !isAvail);
    return matchText && matchCat && matchAvail;
  });

  async function edit(label, req) {
    setError('');
    const result = await req();
    if (result.ok) setToast(label);
    else setError(result.error || 'Could not update menu.');
    return result;
  }

  function move(fromId, toId) {
    if (filterActive) return;
    const ids = items.map(i => i.id);
    const a = ids.indexOf(fromId);
    const b = ids.indexOf(toId);
    if (a < 0 || b < 0 || a === b) return;
    ids.splice(a, 1);
    ids.splice(b, 0, fromId);
    edit('Menu order updated', () => dispatch(reorderPartnerMenu(ids)));
  }

  const allChecked = rows.length > 0 && selectedIds.length === rows.length;
  const selectedRows = items.filter(i => selectedIds.includes(String(i.id)));

  const bulkAvailability = makeAvailable =>
    edit('Availability updated', async () => {
      for (const row of selectedRows) {
        if ((row.available !== false) !== makeAvailable) {
          const r = await dispatch(setPartnerMenuItemAvailability(row.id, makeAvailable));
          if (!r.ok) return r;
        }
      }
      return { ok: true };
    });

  const bulkDelete = () =>
    confirmAction({
      title: `Delete ${selectedRows.length} menu item${selectedRows.length === 1 ? '' : 's'}?`,
      message: 'Customers will no longer see hidden or archived dishes.',
      confirmLabel: 'Delete',
      onConfirm: async () => {
        for (const row of selectedRows) {
          await dispatch(archivePartnerMenuItem(row.id));
        }
        setSelectedIds([]);
        setToast('Menu items deleted');
      },
    });

  const exportCols = [
    { label: 'Dish', value: r => r.name },
    { label: 'Category', value: r => r.category },
    { label: 'Price', value: r => formatPrice(r.price) },
    { label: 'Availability', value: r => (r.available === false ? 'Out of Stock' : 'Available') },
  ];

  return (
    <Stack spacing={2.5}>
      <PageTitleHeader
        kicker="MENU"
        title="Menu Management"
        subtitle={`${items.length} dishes across ${categories.length} categories · ${account.profile?.name || 'FoodMind Kitchen'}.`}
        actions={
          <>
            <Button
              variant="outlined"
              size="small"
              startIcon={<DownloadOutlinedIcon fontSize="small" />}
              disabled={!rows.length}
              onClick={() => exportCsv('Menu', exportCols, selectedRows.length ? selectedRows : rows)}
            >
              Export CSV
            </Button>
            <Button
              variant="outlined"
              size="small"
              startIcon={<PrintOutlinedIcon fontSize="small" />}
              disabled={!rows.length}
              onClick={() => window.print()}
            >
              Print / PDF
            </Button>
            <Button
              component={Link}
              to="/partner/menu/new"
              variant="contained"
              startIcon={<AddIcon fontSize="small" />}
            >
              Add New Item
            </Button>
          </>
        }
        sx={{ mb: 0 }}
      />

      {error ? <Alert severity="error" role="alert">{error}</Alert> : null}

      {/* Full-Width Horizontal Filter & Helper Toolbar */}
      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', xl: 'row' }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { xl: 'center' } }}>
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, alignItems: "center" }}>
            <TextField
              size="small"
              placeholder="Filter dishes by name..."
              value={q}
              onChange={e => change({ q: e.target.value })}
              sx={{ width: { xs: '100%', sm: 230 } }}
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
              value={cat}
              onChange={e => change({ category: e.target.value })}
              sx={{ minWidth: 160, borderRadius: '10px', bgcolor: FM_COLORS.inputBackground }}
            >
              <MenuItem value="">All Categories</MenuItem>
              {categories.map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}
            </Select>

            <Paper sx={{ p: 0.4, borderRadius: '10px', bgcolor: FM_COLORS.inputBackground, display: 'inline-flex', gap: 0.5, boxShadow: 'none' }}>
              {[
                ['', `All (${items.length})`],
                ['Available', `Available (${availableCount})`],
                ['Hidden', `Unavailable (${unavailableCount})`],
              ].map(([val, lbl]) => {
                const active = avail === val;
                return (
                  <Button
                    key={lbl}
                    size="small"
                    onClick={() => change({ availability: val })}
                    sx={{
                      px: 1.5,
                      py: 0.4,
                      fontSize: '0.75rem',
                      borderRadius: '7px',
                      bgcolor: active ? FM_COLORS.primaryLight : 'transparent',
                      color: active ? FM_COLORS.primaryDark : FM_COLORS.textSecondary,
                      border: active ? `1px solid ${FM_COLORS.primaryBorder}` : '1px solid transparent',
                    }}
                  >
                    {lbl}
                  </Button>
                );
              })}
            </Paper>
          </Stack>

          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}>
            <Chip
              size="small"
              icon={<EditOutlinedIcon sx={{ fontSize: '14px !important', color: '#9A6008 !important' }} />}
              label="Click a price to edit inline"
              sx={{ bgcolor: FM_COLORS.warningLight, border: `1px solid ${FM_COLORS.warning}`, color: '#9A6008' }}
            />
            {filterActive ? (
              <Chip
                size="small"
                icon={<SwapVertIcon sx={{ fontSize: '14px !important' }} />}
                label="Reorder disabled while filter is active"
                sx={{ bgcolor: FM_COLORS.inputBackground, border: `1px solid ${FM_COLORS.border}` }}
              />
            ) : null}
          </Stack>
        </Stack>

        {selectedRows.length > 0 ? (
          <Stack direction="row" spacing={1.25} sx={{ mt: 2, pt: 1.5, borderTop: `1px solid ${FM_COLORS.border}`, alignItems: "center", flexWrap: "wrap" }}>
            <Typography variant="caption" sx={{ fontWeight: 700 }}>{selectedRows.length} selected</Typography>
            <Button size="small" variant="outlined" onClick={() => bulkAvailability(true)}>Make Available</Button>
            <Button size="small" variant="outlined" onClick={() => bulkAvailability(false)}>Hide</Button>
            <Button size="small" variant="outlined" color="error" onClick={bulkDelete}>Delete Selected</Button>
            <Button size="small" variant="text" onClick={() => setSelectedIds([])}>Clear</Button>
          </Stack>
        ) : null}
      </Paper>

      {/* Full-Width MUI Data Table */}
      <TableContainer component={Paper} sx={{ overflowX: 'auto' }}>
        <Table aria-label="Menu items">
          <TableHead>
            <TableRow sx={{ bgcolor: FM_COLORS.inputBackground }}>
              <TableCell padding="checkbox">
                <Checkbox
                  size="small"
                  aria-label="Select all menu items"
                  checked={allChecked}
                  indeterminate={selectedIds.length > 0 && !allChecked}
                  onChange={() => setSelectedIds(allChecked ? [] : rows.map(r => String(r.id)))}
                />
              </TableCell>
              <TableCell sx={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: FM_COLORS.textSecondary }}>Dish</TableCell>
              <TableCell sx={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: FM_COLORS.textSecondary }}>Category</TableCell>
              <TableCell sx={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: FM_COLORS.textSecondary }}>Price (Rs.)</TableCell>
              <TableCell sx={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: FM_COLORS.textSecondary }}>Availability</TableCell>
              <TableCell align="center" sx={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: FM_COLORS.textSecondary }}>Display Order</TableCell>
              <TableCell align="right" sx={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: FM_COLORS.textSecondary }}>Actions</TableCell>
            </TableRow>
          </TableHead>

          <TableBody>
            {!rows.length ? (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 5 }}>
                  <Typography variant="body2" color="text.secondary">No dishes match these filters.</Typography>
                </TableCell>
              </TableRow>
            ) : null}

            {rows.map(row => {
              const isAvail = row.available !== false;
              const checked = selectedIds.includes(String(row.id));
              const idx = items.findIndex(item => item.id === row.id);
              const editUrl = `/partner/menu/${esc(row.id)}/edit`;
              return (
                <TableRow
                  key={row.id}
                  hover
                  selected={checked}
                  sx={{ '&:last-child td': { borderBottom: 0 } }}
                >
                  <TableCell padding="checkbox">
                    <Checkbox
                      size="small"
                      aria-label={`Select ${row.name}`}
                      checked={checked}
                      onChange={() =>
                        setSelectedIds(prev => (checked ? prev.filter(id => id !== String(row.id)) : [...prev, String(row.id)]))
                      }
                    />
                  </TableCell>

                  <TableCell>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                      <Paper sx={{ width: 40, height: 40, borderRadius: '8px', overflow: 'hidden', flexShrink: 0, boxShadow: 'none' }}>
                        <FoodPhotoBox source={getFoodPhoto(row)} symbol={row.symbol} alt={row.name} height={40} />
                      </Paper>
                      <Typography
                        component={Link} to={editUrl} variant="body2" sx={{ color: FM_COLORS.text, textDecoration: 'none', '&:hover': { color: FM_COLORS.primaryDark }, fontWeight: 700 }}
                      >
                        {row.name}
                      </Typography>
                    </Stack>
                  </TableCell>

                  <TableCell>
                    <Chip size="small" label={row.category} sx={{ bgcolor: FM_COLORS.inputBackground, fontWeight: 600, fontSize: '0.74rem' }} />
                  </TableCell>

                  <TableCell>
                    <InlineDirtyPriceCell
                      row={row}
                      onSave={price => edit('Price saved', () => dispatch(savePartnerMenuItem({ id: row.id, price })))}
                    />
                  </TableCell>

                  <TableCell>
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      <Switch
                        size="small"
                        color="success"
                        checked={isAvail}
                        slotProps={{ input: { 'aria-label': `${row.name} available` } }}
                        onChange={() => edit('Availability updated', () => dispatch(setPartnerMenuItemAvailability(row.id, !isAvail)))}
                      />
                      <StatusPill label={isAvail ? 'Available' : 'Out of Stock'} tone={isAvail ? 'success' : 'neutral'} />
                    </Stack>
                  </TableCell>

                  <TableCell align="center">
                    <Stack direction="row" spacing={0.25} sx={{ justifyContent: "center" }}>
                      <Tooltip title={filterActive ? 'Clear filters to reorder' : 'Move up'}>
                        <span>
                          <IconButton
                            size="small"
                            aria-label={`Move ${row.name} up`}
                            disabled={filterActive || idx <= 0}
                            onClick={() => move(row.id, items[idx - 1]?.id)}
                          >
                            <ArrowUpwardIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={filterActive ? 'Clear filters to reorder' : 'Move down'}>
                        <span>
                          <IconButton
                            size="small"
                            aria-label={`Move ${row.name} down`}
                            disabled={filterActive || idx === items.length - 1}
                            onClick={() => move(row.id, items[idx + 1]?.id)}
                          >
                            <ArrowDownwardIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </Stack>
                  </TableCell>

                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} sx={{ justifyContent: "flex-end" }}>
                      <Button component={Link} to={editUrl} size="small" variant="text" sx={{ minWidth: 'auto', px: 1 }}>
                        Edit
                      </Button>
                      <IconButton
                        size="small"
                        aria-label={`Actions for ${row.name}`}
                        onClick={e => {
                          setAnchorEl(e.currentTarget);
                          setMenuRow(row);
                        }}
                      >
                        <MoreHorizIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      <Menu anchorEl={anchorEl} open={Boolean(anchorEl && menuRow)} onClose={() => setAnchorEl(null)}>
        <MenuItem
          onClick={() => {
            const target = menuRow;
            setAnchorEl(null);
            edit('Availability updated', () => dispatch(setPartnerMenuItemAvailability(target.id, target.available === false)));
          }}
        >
          {menuRow?.available === false ? 'Make available' : 'Hide item'}
        </MenuItem>
        <MenuItem
          sx={{ color: FM_COLORS.danger }}
          onClick={() => {
            const target = menuRow;
            setAnchorEl(null);
            confirmAction({
              title: `Delete ${target.name}?`,
              message: 'Customers will no longer see this item.',
              confirmLabel: 'Delete',
              onConfirm: () => edit('Menu item deleted', () => dispatch(archivePartnerMenuItem(target.id))),
            });
          }}
        >
          Delete item
        </MenuItem>
      </Menu>

      <StitchToast open={Boolean(toast)} message={toast} onClose={() => setToast('')} />
    </Stack>
  );
}
