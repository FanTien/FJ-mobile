import axios from 'axios';
import { apiOrigin } from '@/config/environment';
import type { ApiResponse, AuthResponse } from '@/types';
import { storage, matchesWebAccount } from './storage';

const client = axios.create({ baseURL: apiOrigin, withCredentials: true, timeout: 30000,
  headers: { 'ngrok-skip-browser-warning': 'true' } });
let refreshing: Promise<AuthResponse> | undefined;

// Serialize cookie rotation across tabs where Web Locks is available.
export async function withSessionLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return await navigator.locks.request('findjob.mobile.session', task);
  }
  return task();
}

export function refreshWebSession() {
  if (!refreshing) {
    refreshing = withSessionLock(async () => {
      const current = await storage.getUser();
      if (!current || !matchesWebAccount(current.id)) throw new Error('Phiên đăng nhập đã kết thúc.');
      // The refresh cookie is attached by the browser. Never retry this call via api.
      const { data } = await client.post<ApiResponse<AuthResponse>>('/api/v1/auth/refresh-token');
      const result = data.data;
      if ((await storage.getUser())?.id !== current.id) {
        window.location.replace('/');
        throw new Error('Tài khoản đã thay đổi.');
      }
      if (result.id !== current.id) {
        await storage.clearAll();
        window.location.replace('/');
        throw new Error('Tài khoản đã thay đổi.');
      }
      storage.setAccessToken(result.accessToken);
      await storage.setUser({ id: result.id, username: result.username, roles: result.roles,
        hasPassword: result.hasPassword });
      return { ...result, refreshToken: null };
    }).finally(() => { refreshing = undefined; });
  }
  return refreshing;
}

export async function logoutWeb() {
  await withSessionLock(async () => {
    const current = await storage.getUser();
    if (!current || !matchesWebAccount(current.id)) return;
    const token = storage.getAccessToken();
    try {
      await client.post('/api/v1/auth/logout', undefined, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      // Even offline, remove the local session marker so reload won't refresh it.
    } finally {
      await storage.clearAll();
    }
  });
  window.location.replace('/login');
}
