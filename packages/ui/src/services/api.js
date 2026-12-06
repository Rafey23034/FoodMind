import { Platform } from 'react-native';
import { createApiClient, ApiError as CoreApiError } from '@foodmind/core';

const fallbackOrigin = Platform.OS === 'android' ? 'http://10.0.2.2:3001' : 'http://localhost:3001';
const configured = (process.env.EXPO_PUBLIC_API_URL || fallbackOrigin).replace(/\/+$/, '');

export const API_ORIGIN = configured.replace(/\/api\/v1$/, '');
export const API_BASE_URL = API_ORIGIN + '/api/v1';
export const API_ENABLED = process.env.NODE_ENV !== 'test' && process.env.EXPO_PUBLIC_API_ENABLED !== 'false';

// Identity belongs to Firebase Auth: services/auth.js registers the provider that supplies the current ID token.
// Until then requests are sent without credentials.
const noUser = { getIdToken: async () => null, getCachedIdToken: () => null, hasUser: () => false };
let tokenProvider = noUser;

export function setTokenProvider(provider) {
  tokenProvider = { ...noUser, ...provider };
}

export const hasApiSession = () => Boolean(tokenProvider.hasUser());
export const getCachedIdToken = () => tokenProvider.getCachedIdToken();

const client = createApiClient({
  baseUrl: API_BASE_URL,
  getIdToken: force => tokenProvider.getIdToken(force),
  getCachedIdToken: () => tokenProvider.getCachedIdToken(),
  fetchImpl: (...args) => fetch(...args),
});

export const ApiError = CoreApiError;
export const apiRequest = (path, options = {}) => client.apiRequest(path, options);
export const orderMapSource = client.orderMapSource;
export const proofSource = client.proofSource;
export const proofObjectUrl = client.proofObjectUrl;
export const api = client.api;
