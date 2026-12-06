import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { defaultPartnerProfile, selectPartnerAccount, selectPartnerApplication, partnerKey } from '../../redux/partnerSlice';

export default function usePartner() {
  const user = useSelector(state => state.auth.user);
  const account = useSelector(selectPartnerAccount);
  // Onboarding status: the account's approvalStatus from the API, then the submitted application.
  const application = useSelector(selectPartnerApplication);
  return useMemo(() => {
    const store = account.store;
    // Once the restaurant exists on the server, its document is the profile; the draft only fills the gaps.
    const fromStore = store ? { name: store.name, description: store.description, address: store.address, phone: store.phone || '', logoUri: store.logoUrl || null, coverUri: store.coverUrl || null, logoUrl: store.logoUrl || null, coverUrl: store.coverUrl || null, cuisines: store.cuisine ? String(store.cuisine).split(',').map(value => value.trim()).filter(Boolean) : [] } : {};
    return { ...account, userKey: partnerKey(user),
      profile: { ...defaultPartnerProfile(user), ...account.profile, ...Object.fromEntries(Object.entries(fromStore).filter(([, value]) => value && (!Array.isArray(value) || value.length))) },
      application,
    };
  }, [account, application, user]);
}
