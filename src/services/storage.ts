import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { User } from '@/types';

const KEYS = {
  ACCESS_TOKEN: 'accessToken',
  REFRESH_TOKEN: 'refreshToken',
  USER: 'user',
  DEVICE_ID: 'deviceId',
} as const;

// Web dùng localStorage (không có SecureStore). Prefix riêng để không đụng
// key của web app FINDJOB-FE nếu chạy cùng origin.
const WEB_KEYS = {
  REFRESH_TOKEN: 'findjob.mobile.refreshToken',
  USER: 'findjob.mobile.user',
  DEVICE_ID: 'findjob.mobile.deviceId',
} as const;

const isWeb = Platform.OS === 'web';

function webGet(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function webSet(key: string, value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // localStorage bị chặn (private mode / quota) → coi như không lưu được
  }
}

/**
 * Lưu accessToken vào memory (mất khi app đóng)
 * Dùng biến thay vì AsyncStorage vì accessToken là short-lived
 */
let accessToken: string | null = null;
let webUser: User | null = null;
if (isWeb) webSet(WEB_KEYS.REFRESH_TOKEN, null); // Remove legacy plaintext token.

export function currentWebRole() {
  return accessToken ? webUser?.roles?.[0]?.name : undefined;
}

export function matchesWebAccount(id: number) {
  return !webUser || webUser.id === id;
}

export function watchWebAccount() {
  const changed = (event: StorageEvent) => {
    if (event.key !== WEB_KEYS.USER && event.key !== null) return;
    // A new document also drops the previous account's in-memory navigation history.
    if (event.newValue !== JSON.stringify(webUser)) window.location.replace('/');
  };
  const restored = (event: PageTransitionEvent) => {
    if (event.persisted) window.location.reload();
  };
  window.addEventListener('pageshow', restored);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener('storage', changed);
    window.removeEventListener('pageshow', restored);
  };
}

/**
 * SecureStore là API của Expo để ứng dụng lưu dữ liệu nhạy cảm thông qua cơ chế 
 * secure storage của hệ điều hành, chứ bản thân SecureStore không phải là một bộ 
 * nhớ của hệ điều hành.
 */
export const storage = {
  // === Access Token (memory) ===
  getAccessToken(): string | null {
    return accessToken;
  },

  setAccessToken(token: string | null): void {
    accessToken = token;
  },

  // === Refresh Token (SecureStore trên native, cookie HttpOnly trên web) ===
  async getRefreshToken(): Promise<string | null> {
    if (isWeb) return null;
    try {
      return await SecureStore.getItemAsync(KEYS.REFRESH_TOKEN);
    } catch {
      return null;
    }
  },

  async setRefreshToken(token: string | null): Promise<void> {
    if (isWeb) {
      // Browser accepts Set-Cookie directly.
      return;
    }
    try {
      if (token) {
        await SecureStore.setItemAsync(KEYS.REFRESH_TOKEN, token);
      } else {
        await SecureStore.deleteItemAsync(KEYS.REFRESH_TOKEN);
      }
    } catch {
      // SecureStore fail -> silent
    }
  },

  // === User (SecureStore trên native, metadata trên web) ===
  async getUser(): Promise<User | null> {
    if (isWeb) {
      const json = webGet(WEB_KEYS.USER);
      if (!json) return webUser;
      try {
        return JSON.parse(json) as User;
      } catch {
        return null;
      }
    }
    try {
      const json = await SecureStore.getItemAsync(KEYS.USER);
      return json ? JSON.parse(json) : null;
    } catch {
      return null;
    }
  },

  async setUser(user: User | null): Promise<void> {
    if (isWeb) {
      webUser = user;
      webSet(WEB_KEYS.USER, user ? JSON.stringify(user) : null);
      return;
    }
    try {
      if (user) {
        await SecureStore.setItemAsync(KEYS.USER, JSON.stringify(user));
      } else {
        await SecureStore.deleteItemAsync(KEYS.USER);
      }
    } catch {
      // silent
    }
  },

  // === Device ID (SecureStore trên native, cookie HttpOnly trên web) ===
  /**
   * Lấy deviceId đã lưu.
   * DeviceId được sinh 1 lần khi login lần đầu, persist để BE quản lý session.
   */
  async getDeviceId(): Promise<string | null> {
    if (isWeb) return webGet(WEB_KEYS.DEVICE_ID);
    try {
      return await SecureStore.getItemAsync(KEYS.DEVICE_ID);
    } catch {
      return null;
    }
  },

  async setDeviceId(id: string): Promise<void> {
    if (isWeb) {
      webSet(WEB_KEYS.DEVICE_ID, id);
      return;
    }
    try {
      await SecureStore.setItemAsync(KEYS.DEVICE_ID, id);
    } catch {
      // silent
    }
  },

  // === Clean all (GIỮ LẠI deviceId) ===
  async clearAll(): Promise<void> {
    accessToken = null;
    if (isWeb) {
      webSet(WEB_KEYS.REFRESH_TOKEN, null);
      webUser = null;
      webSet(WEB_KEYS.USER, null);
      return;
    }
    try {
      await SecureStore.deleteItemAsync(KEYS.REFRESH_TOKEN);
      await SecureStore.deleteItemAsync(KEYS.USER);
      // Không xoá deviceId — persist xuyên suốt
    } catch {
      // silent
    }
  },
};
