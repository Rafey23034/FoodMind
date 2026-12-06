const { createAction, createSlice } = require('@reduxjs/toolkit');
// Redux only keeps the signed-in user's serializable profile (never tokens or passwords).
// Identity and tokens live in Firebase Auth; the profile comes from GET /auth/me.
const authSlice = createSlice({
  name: 'auth',
  initialState: { user: null },
  reducers: {
    login: (state, action) => { state.user = action.payload; },
    logout: state => { state.user = null; },
    // Profile edits change display details without starting a new session.
    updateUser: (state, action) => {
      if (state.user) state.user = { ...state.user, ...action.payload, email: state.user.email, role: state.user.role };
    },
  },
});

const { login, logout, updateUser } = authSlice.actions;
// Dispatched on sign-out and account switch: every slice that caches one account's data clears it.
const resetUserData = createAction('auth/resetUserData');
const selectUser = state => state.auth.user;
// True for a profile that came from the API (it has the Firebase uid), so data screens may call the API.
const selectHasApiSession = state => Boolean(state.auth.user?.id);

module.exports = {
  reducer: authSlice.reducer,
  login,
  logout,
  updateUser,
  resetUserData,
  selectUser,
  selectHasApiSession,
};
