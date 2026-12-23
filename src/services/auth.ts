import { refreshWebSession, logoutWeb, withSessionLock } from './webSession';
import { Platform } from 'react-native';
import api from './api';
import { storage } from './storage';
import type {
  ApiResponse,
  AuthResponse,
  RegisterResponse,
  ResendOtpResponse,
  VerifyOtpResponse,
  LoginInactiveResponse,
} from '@/types';

// ============================================================
//  AUTH SERVICE
//  Tất cả API đều dùng dual-mode:
//  - Web dùng cookie HttpOnly cho refresh và OTP
//  - Native dùng body refreshToken và header X-Pending-Token
// ============================================================

/**
 * Kết quả login — có thể là AuthResponse (active) hoặc LoginInactiveResponse (chưa active)
 */
const sessionRequest = Platform.OS === 'web' ? withSessionLock : <T>(task: () => Promise<T>) => task();

export type LoginResult = AuthResponse | LoginInactiveResponse;

/**
 * Đăng nhập bằng email/password
 * - User active → AuthResponse (có accessToken + refreshToken trong body)
 * - User inactive → LoginInactiveResponse (có pendingToken, cần verify OTP)
 */
export const login = async (
  email: string,
  password: string,
  deviceId: string,
  deviceName: string,
): Promise<LoginResult> => {
  const { data } = await sessionRequest(() => api.post<ApiResponse<AuthResponse | LoginInactiveResponse>>(
    '/api/v1/auth/login',
    { email, password, deviceId, deviceName },
  ));

  const result = data.data;

  // Kiểm tra nếu là inactive (có pendingToken, ko có accessToken)
  if ('pendingToken' in result && !('accessToken' in result)) {
    return result as LoginInactiveResponse;
  }

  // Active user — lưu token
  const authResult = result as AuthResponse;
  storage.setAccessToken(authResult.accessToken);
  if (Platform.OS !== 'web' && authResult.refreshToken) {
    await storage.setRefreshToken(authResult.refreshToken);
  }
  await storage.setUser({
    id: authResult.id,
    username: authResult.username,
    roles: authResult.roles,
    // Lưu hasPassword: quyết định form đổi mk (3 field) hay đặt mk lần đầu (2 field)
    hasPassword: authResult.hasPassword,
  });

  return Platform.OS === 'web' ? { ...authResult, refreshToken: null } : authResult;
};

/**
 * Đăng ký tài khoản mới
 * Response có pendingToken → lưu lại để dùng cho verify-otp
 */
export const register = async (
  email: string,
  username: string,
  password: string,
  confirmPassword: string,
  fullName: string,
  accountType?: string,
  companyName?: string,
  pendingToken?: string,
): Promise<RegisterResponse> => {
  const headers: Record<string, string> = {};
  if (Platform.OS !== 'web' && pendingToken) {
    headers['X-Pending-Token'] = pendingToken;
  }

  const { data } = await api.post<ApiResponse<RegisterResponse>>(
    '/api/v1/auth/register',
    { email, username, password, confirmPassword, fullName, accountType, companyName },
    { headers },
  );

  return data.data;
};

/**
 * Xác thực OTP — gửi pendingToken trong header
 */
export const verifyOtp = async (
  otp: string,
  pendingToken?: string,
): Promise<VerifyOtpResponse> => {
  const { data } = await api.post<ApiResponse<VerifyOtpResponse>>(
    '/api/v1/auth/verify-otp',
    { otp },
    { headers: Platform.OS !== 'web' && pendingToken ? { 'X-Pending-Token': pendingToken } : {} },
  );

  return data.data;
};

/**
 * Gửi lại OTP — gửi pendingToken trong header
 */
export const resendOtp = async (
  pendingToken?: string,
): Promise<ResendOtpResponse> => {
  const { data } = await api.post<ApiResponse<ResendOtpResponse>>(
    '/api/v1/auth/resend-otp',
    {},
    { headers: Platform.OS !== 'web' && pendingToken ? { 'X-Pending-Token': pendingToken } : {} },
  );

  return data.data;
};

/**
 * Refresh token — gửi refreshToken trong body
 * (Khác với web dùng cookie)
 */
export const refreshToken = async () => {
  if (Platform.OS === 'web') return refreshWebSession();
  const refreshToken = await storage.getRefreshToken();
  if (!refreshToken) throw new Error('No refresh token');

  const { data } = await api.post<ApiResponse<AuthResponse>>(
    '/api/v1/auth/refresh-token',
    { refreshToken },
  );

  const result = data.data;
  storage.setAccessToken(result.accessToken);
  if (result.refreshToken) {
    await storage.setRefreshToken(result.refreshToken);
  }
  // Refresh cũng trả hasPassword — cập nhật lại để tránh dữ liệu cũ
  const currentUser = await storage.getUser();
  if (currentUser) {
    await storage.setUser({ ...currentUser, hasPassword: result.hasPassword });
  }

  return result;
};

/**
 * Logout — cookie trên web, refreshToken trong body trên native
 */
export const logout = async (): Promise<void> => {
  if (Platform.OS === 'web') return logoutWeb();
  const refreshToken = await storage.getRefreshToken();
  if (refreshToken) {
    try {
      await api.post('/api/v1/auth/logout', { refreshToken });
    } catch {
      // Bỏ qua lỗi logout — vẫn clear local
    }
  }
  await storage.clearAll();
};

/**
 * Đổi mật khẩu — yêu cầu ĐÃ ĐĂNG NHẬP (có JWT trong header).
 *
 * Endpoint: POST /api/v1/auth/change-password
 *   Body: { oldPassword, newPassword }  (newPassword min 8 ký tự)
 *   Auth: Bearer token — bắt buộc (interceptor api.ts tự gắn)
 *
 * ⚠️ HÀNH VI BE (AuthServiceImplement.changePassword):
 *   - User CÓ password (hasPassword = true) → bắt buộc so khớp oldPassword với
 *     hash hiện tại; sai (kể cả null/rỗng) → throw INVALID_CREDENTIALS (1002).
 *   - User KHÔNG có password (Google user, hasPassword = false) → BỎ QUA check
 *     oldPassword hoàn toàn; endpoint đóng vai trò "ĐẶT mật khẩu lần đầu".
 *   - Đổi xong → force logout TẤT CẢ thiết bị KHÁC (chỉ giữ thiết bị đang đổi)
 *     → user vẫn ở phiên hiện tại, không cần đăng nhập lại.
 *
 * Response: APIResponse<Void> — data = null, chỉ có code + message.
 */
export const changePassword = async (
  oldPassword: string,
  newPassword: string,
): Promise<void> => {
  await api.post('/api/v1/auth/change-password', {
    oldPassword,
    newPassword,
  });
};

/**
 * Exchange ticket từ OIDC flow (Google OAuth).
 * Mobile dùng WebBrowser.openAuthSessionAsync để lấy ticket,
 * gửi lên backend exchange lấy JWT.
 *
 * Lưu ý: Endpoint /api/v1/auth/google-login đã bị @Deprecated (token substitution attack).
 * Mobile CHỈ dùng exchange-ticket flow này.
 */
export const exchangeTicket = async (
  ticket: string,
): Promise<AuthResponse> => {
  const { data } = await sessionRequest(() => api.post<ApiResponse<AuthResponse>>(
    '/api/v1/auth/exchange-ticket',
    { ticket },
  ));

  const result = data.data;
  storage.setAccessToken(result.accessToken);
  if (Platform.OS !== 'web' && result.refreshToken) {
    await storage.setRefreshToken(result.refreshToken);
  }
  await storage.setUser({
    id: result.id,
    username: result.username,
    roles: result.roles,
    hasPassword: result.hasPassword,
  });

  return Platform.OS === 'web' ? { ...result, refreshToken: null } : result;
};
