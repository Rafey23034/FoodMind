import { configureCoreRedux } from '@foodmind/core/src/redux/deps';
import { api, ApiError, hasApiSession } from '../services/api';
import { authService } from '../services/auth';
import { riderLocationConfig } from '../services/location/riderLocation';

// Getters keep reads lazy so the mobile API adapter (and test mocks of it) are used at call time.
configureCoreRedux({
  get api() { return api; },
  get ApiError() { return ApiError; },
  get hasApiSession() { return hasApiSession; },
  get authService() { return authService; },
  get riderLocation() { return riderLocationConfig; },
});
