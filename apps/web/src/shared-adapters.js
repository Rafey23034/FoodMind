import { createContext, useContext, useEffect, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import NativeFrame from '../../mobile/src/components/ScreenFrame.js';
import { FM_COLORS, PageTitleHeader } from './muiTheme';

export const DesktopFrame = createContext(false);

export function ScreenFrame(props) {
  const desktop = useContext(DesktopFrame);
  if (!desktop) return <NativeFrame {...props} />;
  const { title, subtitle, right, children, error, footer, onBack, backLabel } = props;
  return (
    <Box className="fw-shared-frame" sx={{ maxWidth: 920 }}>
      {(title || subtitle || right || typeof onBack === 'function') ? (
        <PageTitleHeader
          title={title || 'Details'}
          subtitle={subtitle}
          actions={
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              {typeof onBack === 'function' ? (
                <Button variant="outlined" size="small" onClick={onBack}>
                  {backLabel || 'Back'}
                </Button>
              ) : null}
              {right}
            </Stack>
          }
        />
      ) : null}
      <Box className="fw-shared-content">{children}</Box>
      {error ? (
        <Alert severity="error" sx={{ mt: 2, borderRadius: '12px' }}>
          {error}
        </Alert>
      ) : null}
      {footer ? <Box sx={{ mt: 2.5 }}>{footer}</Box> : null}
    </Box>
  );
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
  return (
    <Dialog open={Boolean(pending)} onClose={() => setPending(null)} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, color: FM_COLORS.text }}>{pending?.title}</DialogTitle>
      {pending?.message ? (
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {pending.message}
          </Typography>
        </DialogContent>
      ) : null}
      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
        <Button variant="outlined" autoFocus onClick={() => setPending(null)}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="primary"
          onClick={() => {
            const action = pending?.onConfirm;
            setPending(null);
            action?.();
          }}
        >
          {pending?.confirmLabel || 'Confirm'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
