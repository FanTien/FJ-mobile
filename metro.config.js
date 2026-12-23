const { getDefaultConfig } = require('expo/metro-config');
const { createDevApiProxy } = require('./scripts/dev-api-proxy.cjs');

const config = getDefaultConfig(__dirname);
const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const fallback = enhanceMiddleware ? enhanceMiddleware(middleware, server) : middleware;
  // Expo loads .env before Metro config. Native requests still use EXPO_PUBLIC_API_URL.
  const target = process.env.DEV_API_PROXY_TARGET || process.env.EXPO_PUBLIC_API_URL;
  return target ? createDevApiProxy(target, fallback) : fallback;
};
module.exports = config;
