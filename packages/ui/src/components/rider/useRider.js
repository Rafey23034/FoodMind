import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { riderKey, selectRiderAccount, selectRiderApplication } from '../../redux/riderSlice';

// Read-only view of the signed-in rider: everything comes from Redux, which mirrors the API (redux/thunks/rider.js).
export default function useRider() {
  const user = useSelector(state => state.auth.user);
  const saved = useSelector(selectRiderAccount);
  // Onboarding status: the account's approvalStatus from the API, then the submitted application.
  const application = useSelector(selectRiderApplication);
  const userKey = riderKey(user);
  return useMemo(() => ({
    ...saved,
    profile: { fullName: user?.name || '', email: user?.email || '', phone: user?.phone || '', ...saved.profile },
    application,
    userKey,
    avatarUrl: user?.avatarUrl || null,
  }), [saved, application, user, userKey]);
}
