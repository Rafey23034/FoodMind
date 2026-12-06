// One mapping from the API's approval state to the onboarding labels the partner and rider screens already use.
// approvalStatus comes from GET /auth/me; pplication from GET /applications/me (null when nothing was submitted).
function onboardingStatus(role, approvalStatus, application) {
  if (approvalStatus === 'approved' || application?.status === 'approved') return 'Approved';
  if (application?.status === 'pending') return role === 'rider' ? 'Under review' : 'Pending approval';
  if (application?.status === 'rejected') return 'Rejected';
  return 'Draft';
}
module.exports = { onboardingStatus };
