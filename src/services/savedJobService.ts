import api from './api';
import type {
  ApiResponse,
  PaginatedResult,
  SavedJobResponse,
  SaveStatusResponse,
} from '@/types';

/**
 * 📌 Saved Job Service — Lưu / bỏ lưu / danh sách job đã lưu (role USER).
 *
 * Đối chiếu SavedJobController.java (BE):
 *   - Tất cả endpoint đều @PreAuthorize("hasRole('USER')")
 *     → chỉ EMPLOYEE gọi được, COMPANY sẽ bị 403 (app phải tự ẩn nút).
 *
 * BE đảm bảo:
 *   - saveJob: lưu 1 job chưa lưu (đã lưu rồi → ALREADY_SAVED_JOB)
 *   - unsaveJob: bỏ lưu 1 job đang lưu (chưa lưu → NOT_SAVED_JOB)
 *   - getSavedJobs: phân trang, mới nhất trước (savedAt DESC)
 *   - getSaveStatus: { isSaved } — kiểm tra đã lưu chưa
 */

/**
 * POST /api/v1/saved-jobs/jobs/{jobId} — Lưu 1 job để xem sau.
 *
 * @param jobId ID của job cần lưu
 */
export const saveJob = async (jobId: number): Promise<void> => {
  await api.post<ApiResponse<void>>(`/api/v1/saved-jobs/jobs/${jobId}`);
};

/**
 * DELETE /api/v1/saved-jobs/jobs/{jobId} — Bỏ lưu 1 job.
 *
 * @param jobId ID của job cần bỏ lưu
 */
export const unsaveJob = async (jobId: number): Promise<void> => {
  await api.delete<ApiResponse<void>>(`/api/v1/saved-jobs/jobs/${jobId}`);
};

/**
 * GET /api/v1/saved-jobs/me — Danh sách job đã lưu (phân trang OFFSET).
 *
 * @param options.page  Số trang, bắt đầu từ 0
 * @param options.size  Số phần tử mỗi trang (mặc định 20)
 * @returns PaginatedResult<SavedJobResponse>
 */
export const getSavedJobs = async (options?: {
  page?: number;
  size?: number;
}): Promise<PaginatedResult<SavedJobResponse>> => {
  const { page = 0, size = 20 } = options ?? {};
  const { data } = await api.get<ApiResponse<PaginatedResult<SavedJobResponse>>>(
    '/api/v1/saved-jobs/me',
    { params: { page, size } },
  );
  return data.data;
};

/**
 * GET /api/v1/saved-jobs/jobs/{jobId}/status — Kiểm tra job đã lưu chưa.
 *
 * BE trả { isSaved: boolean } — dùng để hiển thị trạng thái bookmark
 * trên màn chi tiết job (đã lưu → icon đậm / chưa → icon outline).
 *
 * @param jobId ID của job cần kiểm tra
 * @returns { isSaved: boolean }
 */
export const getSaveStatus = async (jobId: number): Promise<SaveStatusResponse> => {
  const { data } = await api.get<ApiResponse<SaveStatusResponse>>(
    `/api/v1/saved-jobs/jobs/${jobId}/status`,
  );
  return data.data;
};
