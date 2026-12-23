import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { Platform } from 'react-native';
import { storage } from './storage';
import { navigationRef } from '@/utils/navigationRef';


import { apiOrigin as API_BASE_URL } from '@/config/environment';
import { refreshWebSession } from './webSession';

// Tạo Axios instance với config mặc định.
// Từ giờ, mọi request qua api.get(), api.post(), ... đều dùng chung
// baseURL và headers này — khỏi ghi lại mỗi lần.
const api = axios.create({
  baseURL: API_BASE_URL,
  // Web nhận/gửi cookie HttpOnly (pendingToken); native giữ cơ chế header/body.
  withCredentials: Platform.OS === 'web',
  headers: {
    'Content-Type': 'application/json',

    // Ngrok (tunnel expose localhost) có free tier hiển thị HTML warning
    // nếu request không có header này. Thêm vào để tránh warning.
    'ngrok-skip-browser-warning': 'true',
  },
});

api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (Platform.OS === 'web' && config.data instanceof FormData) {
      config.headers.delete('Content-Type'); // Browser supplies the multipart boundary.
    }
    // Token được lưu vào memory khi login thành công (setAccessToken)
    const token = storage.getAccessToken();

    // Nếu có token → gắn vào header Authorization
    // Format: "Bearer <token>" — chuẩn JWT
    const signingIn = Platform.OS === 'web' && ['/api/v1/auth/login', '/api/v1/auth/exchange-ticket'].includes(config.url ?? '');
    if (token && config.headers && !signingIn) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Không gửi headers mặc định — chỉ gửi khi cần
    return config;
  },
  (error) => Promise.reject(error),
);

// =====================================================================
// INTERCEPTOR: RESPONSE (tự động refresh token khi 401)
//
// Vấn đề:
//   accessToken có thời hạn ngắn (~15 phút). Khi hết hạn, API trả về
//   401 Unauthorized. Thay vì bắt user đăng nhập lại, ta tự động
//   gọi /api/v1/auth/refresh-token để lấy token mới.
//
// Vấn đề thứ 2: Race condition:
//   Nhiều request cùng lúc đều bị 401 → nhiều request refresh cùng
//   lúc → tốn tài nguyên, có thể bị rate limit.
//
// Giải pháp: Request queue:
//   Chỉ cho phép 1 request refresh chạy. Các request khác bị 401
//   sẽ xếp hàng đợi (failedQueue). Khi refresh xong, cả queue được
//   xử lý một lượt với token mới.

// ---- isRefreshing: Cờ báo hiệu "đang có 1 request refresh chạy" ----
let isRefreshing = false;

// ---- failedQueue: Hàng đợi các request đang chờ refresh xong ----
// Mỗi phần tử là 1 Promise với 2 callback:
//   resolve(token): chạy lại request gốc với token mới
//   reject(error): từ chối request vì refresh thất bại
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}> = [];

/**
 * processQueue — Xử lý toàn bộ hàng đợi khi refresh hoàn tất.
 *
 * @param error - Nếu có lỗi → reject toàn bộ queue
 * @param token - Nếu thành công → resolve toàn bộ queue với token mới
 *
 * Cách hoạt động:
 *   - Nếu refresh OK: duyệt queue, gán token mới cho từng request,
 *     rồi gọi lại request gốc (api(originalRequest))
 *   - Nếu refresh fail: duyệt queue, reject tất cả
 *   - Sau đó reset queue về rỗng
 */
const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else if (token) {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Đăng ký interceptor cho response
api.interceptors.response.use(
  // Trường hợp thành công, trả về response như bình thường
  (response) => response,

  // ---- Trường hợp lỗi (status 4xx, 5xx)
  async (error: AxiosError) => {
    // Lấy config của request gốc, dùng để gọi lại sau khi refresh
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;  // Đánh dấu "đã thử refresh 1 lần rồi"
    };

    // Điều kiện để refresh:
    //   1. Lỗi 401 (Unauthorized — token hết hạn hoặc không hợp lệ)
    //   2. Chưa từng retry (tránh loop vô hạn)
    //   3. Request gốc CÓ gửi header Authorization (đã có token)
    //      — không có token (vd /api/v1/auth/login trả 401 sai mật khẩu) thì KHÔNG refresh,
    //      để lỗi 401 trả thẳng về màn hình cho user thấy thông báo
    if (!originalRequest) throw error;
    if (Platform.OS === 'web') {
      const sent = originalRequest.headers?.Authorization;
      const token = storage.getAccessToken();
      if (error.response?.status !== 401 || originalRequest._retry || !sent || !token) throw error;
      originalRequest._retry = true;
      if (sent === 'Bearer ' + token) {
        try {
          await refreshWebSession();
        } catch (failure) {
          if (axios.isAxiosError(failure) && [400, 401, 403].includes(failure.response?.status ?? 0)) {
            await storage.clearAll();
            window.location.replace('/login');
          }
          throw failure;
        }
      }
      return api(originalRequest);
    }
    const hasAuthHeader = Boolean(originalRequest.headers?.Authorization);
    if (error.response?.status === 401 && !originalRequest._retry && hasAuthHeader) {
      // Trường hợp 1: Đã có 1 refresh đang chạy
      // -> Xếp hàng đợi, chờ refresh xong
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (token: string) => {
              // Gán token mới vào request gốc
              if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${token}`;
              }
              // Gọi lại request gốc với token mới
              resolve(api(originalRequest));
            },
            reject,
          });
        });
      }

      // Trường hợp 2: Chưa có ai refresh
      // Đánh dấu đang refresh + retry
      originalRequest._retry = true;
      isRefreshing = true;

      try {
        // --- Bước 1: Lấy refreshToken từ SecureStore ---
        // SecureStore là bộ nhớ mã hoá của iOS/Android, an toàn hơn
        // AsyncStorage. Dùng để lưu refreshToken (thời hạn dài).
        const refreshToken = await storage.getRefreshToken();

        if (!refreshToken) {
          // Không có refreshToken → không thể refresh → báo lỗi
          throw new Error('No refresh token');
        }

        // --- Bước 2: Gọi API refresh token ---
        // ❗ Khác với Web (dùng cookie httpOnly):
        // Mobile gửi refreshToken trong body request (JSON).
        //
        // Vì interceptor đang xử lý, KHÔNG dùng api.post() (sợ loop),
        // mà dùng axios.post() trực tiếp.
        const { data } = await axios.post<{
          code: number;
          data: { accessToken: string; refreshToken: string };
        }>(`${API_BASE_URL}/api/v1/auth/refresh-token`, { refreshToken });

        const newAccess = data.data.accessToken;
        const newRefresh = data.data.refreshToken;

        // --- Bước 3: Lưu token mới ---
        // setAccessToken: lưu vào memory (synchronous)
        // setRefreshToken: lưu vào SecureStore (asynchronous)
        storage.setAccessToken(newAccess);
        await storage.setRefreshToken(newRefresh);

        // --- Bước 4: Xử lý queue ---
        // Refresh thành công → resolve toàn bộ queue với token mới
        processQueue(null, newAccess);

        // --- Bước 5: Gọi lại request gốc với token mới ---
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        }
        return api(originalRequest);
      } catch (refreshError) {
        // --- Refresh thất bại: huỷ queue + logout ---
        processQueue(refreshError, null);

        // Xoá toàn bộ token khỏi memory và SecureStore
        // (giữ lại deviceId — dùng cho lần đăng nhập sau)
        await storage.clearAll();

        // Redirect về màn hình Login
        // Dùng navigationRef (không phải hook) vì code này chạy
        // NGOÀI React component — không có navigation prop.
        // reset: thay toàn bộ stack, chỉ còn màn hình Login.
        // index: 0 = route active đầu tiên.
        if (navigationRef.isReady()) {
          navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
        }

        return Promise.reject(refreshError);
      } finally {
        // ---- Dọn dẹp: reset cờ ---
        // Luôn chạy dù try thành công hay catch lỗi.
        // Cho phép lần 401 tiếp theo được refresh bình thường.
        isRefreshing = false;
      }
    }

    // Không phải lỗi 401 hoặc đã retry rồi → trả về lỗi gốc
    return Promise.reject(error);
  },
);

export default api;
