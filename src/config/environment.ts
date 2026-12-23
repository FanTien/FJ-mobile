import { Platform } from 'react-native';

const nativeOrigin = process.env.EXPO_PUBLIC_API_URL;
const webOrigin = process.env.EXPO_PUBLIC_WEB_API_URL?.trim() || '';

function productionOrigin() {
  if (!webOrigin) return ''; // Same-origin HTTPS reverse proxy.
  const url = new URL(webOrigin);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash || url.hostname === '10.0.2.2') {
    throw new Error('EXPO_PUBLIC_WEB_API_URL phải là HTTPS origin của API.');
  }
  return url.origin;
}

export const apiOrigin = Platform.OS === 'web'
  ? (__DEV__ ? '' : productionOrigin())
  : nativeOrigin ?? 'http://10.0.2.2:8080';

// Only /api is proxied by Metro. Google authorization opens the backend directly.
export const oauthOrigin = Platform.OS !== 'web'
  ? nativeOrigin || 'http://localhost:8080'
  : __DEV__ ? webOrigin || (nativeOrigin && !nativeOrigin.includes('10.0.2.2')
    ? nativeOrigin : 'http://localhost:8080') : apiOrigin;
