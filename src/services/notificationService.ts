import api from './api';
import type { ApiResponse, NotificationResponse, PaginatedResult } from '@/types';

/**
 * 📌 Notification Service — Thông báo in-app (cả role USER lẫn COMPANY).
 *
 * Đối chiếu NotificationController.java (BE):
 *   - Tất cả endpoint @PreAuthorize("isAuthenticated()") — chỉ cần đăng nhập,
 *     KHÔNG giới hạn role (USER nhận notif đổi trạng thái đơn, COMPANY nhận
 *     notif có ứng viên mới).
 *
 * BE đảm bảo:
 *   - getMyNotifications: phân trang OFFSET, mới nhất trước (createdAt DESC)
 *   - getUnreadCount: trả { unreadCount } → badge trên icon chuông
 *   - markAsRead: chỉ chủ sở hữu mới đánh dấu được (khác user → ACCESS_DENIED)
 *   - markAllAsRead: 1 câu UPDATE bulk, đánh dấu hết chưa đọc → đã đọc
 */

/**
 * GET /api/v1/notifications/me — Danh sách thông báo của user hiện tại.
 *
 * @param options.page  Số trang, bắt đầu từ 0
 * @param options.size  Số phần tử mỗi trang (mặc định 20)
 * @returns PaginatedResult<NotificationResponse>
 */
export const getMyNotifications = async (options?: {
  page?: number;
  size?: number;
}): Promise<PaginatedResult<NotificationResponse>> => {
  const { page = 0, size = 20 } = options ?? {};
  const { data } = await api.get<ApiResponse<PaginatedResult<NotificationResponse>>>(
    '/api/v1/notifications/me',
    { params: { page, size } },
  );
  return data.data;
};

/**
 * GET /api/v1/notifications/unread-count — Số thông báo CHƯA ĐỌC.
 *
 * Dùng cho badge trên icon chuông ở HomeScreen header. Gọi mỗi khi màn hình
 * focus để badge luôn cập nhật.
 *
 * @returns số thông báo chưa đọc (>= 0)
 */
export const getUnreadCount = async (): Promise<number> => {
  const { data } = await api.get<ApiResponse<{ unreadCount: number }>>(
    '/api/v1/notifications/unread-count',
  );
  return data.data.unreadCount;
};

/**
 * PATCH /api/v1/notifications/{id}/read — Đánh dấu 1 thông báo đã đọc.
 *
 * Gọi khi user tap vào 1 thông báo (trước khi navigate) để lần sau
 * không còn hiện dấu chấm chưa đọc.
 *
 * @param id ID của thông báo
 */
export const markAsRead = async (id: number): Promise<void> => {
  await api.patch<ApiResponse<void>>(`/api/v1/notifications/${id}/read`);
};

/**
 * PATCH /api/v1/notifications/read-all — Đánh dấu TẤT CẢ đã đọc.
 *
 * Dùng cho nút "Đánh dấu tất cả đã đọc" trên màn Notification.
 */
export const markAllAsRead = async (): Promise<void> => {
  await api.patch<ApiResponse<void>>('/api/v1/notifications/read-all');
};
