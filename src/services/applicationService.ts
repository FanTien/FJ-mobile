import { appendUpload, type UploadFile } from '@/utils/upload';
import api from './api';
import type {
  ApiResponse,
  ApplicationDetailResponse,
  ApplicationResponse,
  ApplicationStatusResponse,
  ApplicationSummaryResponse,
  PaginatedResult,
} from '@/types';

/**
 * 📌 Application Service — Ứng tuyển việc làm (role USER).
 *
 * Đối chiếu ApplicationController.java (BE):
 *   - Tất cả endpoint đều @PreAuthorize("hasRole('USER')")
 *     → chỉ EMPLOYEE gọi được, COMPANY sẽ bị 403 (app phải tự ẩn nút).
 *
 * BE đảm bảo:
 *   - apply: chưa apply → tạo mới + tăng apply_count; đã apply → cập nhật
 *     CV/coverLetter (không tăng count). Chặn sửa nếu đơn đã ACCEPTED/REJECTED.
 *   - cancel: huỷ ứng tuyển (xoá hẳn) — chỉ chủ sở hữu.
 *   - getMyApplications: danh sách job đã apply (phân trang OFFSET, mới nhất trước)
 *   - getApplicationStatus: { isApplied, applicationId, status } — kiểm tra
 *     user đã apply job này chưa (pattern giống getSaveStatus).
 */

/**
 * POST /api/v1/applications/jobs/{jobId} — Ứng tuyển / cập nhật ứng tuyển cho 1 job.
 *
 * BE nhận multipart/form-data với:
 *   - file (CV PDF) — BẮT BUỘC từ app (BE upload lên Cloudinary + set cvUrl)
 *   - coverLetter — tuỳ chọn
 *
 * ⚠️ Ràng buộc BE (CloudinaryService.PDF_TYPE): chỉ chấp nhận content-type
 * 'application/pdf' — file khác sẽ bị reject BLANK_FIELD. App đã giới hạn
 * document picker chỉ chọn PDF ở ApplyJobScreen.
 *
 * @param jobId       ID của job cần ứng tuyển
 * @param file        File CV đã chọn ({ uri, name, type } — format FormData RN)
 * @param coverLetter Thư xin việc (tuỳ chọn — rỗng sẽ không gửi field)
 * @returns ApplicationResponse vừa tạo/cập nhật
 */
export const applyJob = async (
  jobId: number,
  file: UploadFile,
  coverLetter?: string,
): Promise<ApplicationResponse> => {
  // FormData trong React Native KHÁC với Web:
  // - Không cần new Blob() — RN tự xử lý khi append object { uri, name, type }
  // - Bắt buộc phải có name + type, nếu không BE sẽ reject
  const formData = new FormData();
  appendUpload(formData, file, 'cv');
  if (coverLetter && coverLetter.trim()) {
    formData.append('coverLetter', coverLetter.trim());
  }

  const { data } = await api.post<ApiResponse<ApplicationResponse>>(
    `/api/v1/applications/jobs/${jobId}`,
    formData,
    {
      // Để axios tự đặt header multipart/form-data với boundary
      // (không ghi đè 'Content-Type': 'application/json' mặc định)
      headers: { 'Content-Type': 'multipart/form-data' },
    },
  );
  return data.data;
};

/**
 * POST /api/v1/applications/{applicationId}/cancel — Huỷ ứng tuyển.
 *
 * BE xoá hẳn application + giảm apply_count của job.
 * Chỉ chủ sở hữu mới huỷ được (APPLICATION_NOT_OWNER nếu không phải).
 *
 * @param applicationId ID của application cần huỷ
 */
export const cancelApplication = async (applicationId: number): Promise<void> => {
  await api.post<ApiResponse<void>>(
    `/api/v1/applications/${applicationId}/cancel`,
  );
};

/**
 * GET /api/v1/applications/me — Danh sách job đã ứng tuyển (phân trang OFFSET).
 *
 * @param options.page      Số trang, bắt đầu từ 0
 * @param options.size      Số phần tử mỗi trang (mặc định 20)
 * @param options.jobStatus Lọc theo trạng thái JOB ('ACTIVE' | 'EXPIRED' | ...) —
 *                          undefined = tất cả (filter chips "Tất cả / Đang tuyển / Hết hạn")
 * @returns PaginatedResult<ApplicationResponse>
 */
export const getMyApplications = async (options?: {
  page?: number;
  size?: number;
  jobStatus?: string;
}): Promise<PaginatedResult<ApplicationResponse>> => {
  const { page = 0, size = 20, jobStatus } = options ?? {};
  const { data } = await api.get<ApiResponse<PaginatedResult<ApplicationResponse>>>(
    '/api/v1/applications/me',
    { params: { page, size, jobStatus: jobStatus ?? undefined } },
  );
  return data.data;
};

/**
 * GET /api/v1/applications/jobs/{jobId} — Danh sách ứng viên đã apply vào 1 job
 * (role COMPANY — chủ sở hữu job).
 *
 * Đối chiếu ApplicationController.getApplicationsByJob (BE):
 *   - @PreAuthorize("hasRole('COMPANY')") + verify ownership → chỉ chủ job xem được
 *   - status: lọc theo trạng thái ĐƠN (PENDING/REVIEWING/...) — bỏ trống = tất cả
 *   - Trả về thông tin CƠ BẢN; nếu ứng viên profile private (isPublic=false)
 *     thì fullName/avatarUrl/email = null (ẩn thông tin cá nhân)
 *
 * @param options.jobId    ID của job cần xem ứng viên
 * @param options.status   Lọc theo trạng thái đơn (optional, undefined = tất cả)
 * @param options.page     Số trang, bắt đầu từ 0
 * @param options.size     Số phần tử mỗi trang (mặc định 20)
 * @returns PaginatedResult<ApplicationSummaryResponse>
 */
export const getApplicationsByJob = async (options: {
  jobId: number;
  status?: string;
  page?: number;
  size?: number;
}): Promise<PaginatedResult<ApplicationSummaryResponse>> => {
  const { jobId, status, page = 0, size = 20 } = options;
  const { data } = await api.get<ApiResponse<PaginatedResult<ApplicationSummaryResponse>>>(
    `/api/v1/applications/jobs/${jobId}`,
    { params: { status: status ?? undefined, page, size } },
  );
  return data.data;
};

/**
 * PATCH /api/v1/applications/{applicationId}/status — Đổi trạng thái đơn ứng tuyển
 * (role COMPANY — chủ sở hữu job).
 *
 * Đối chiếu ApplicationController.updateApplicationStatus (BE):
 *   - status bắt buộc; KHÔNG được đặt CANCELLED (dành riêng employee)
 *   - status = REJECTED → BẮT BUỘC kèm rejectedReason
 *   - Đơn đã ACCEPTED → không đổi được nữa (quyết định cuối — BE chặn)
 *   - Đơn REJECTED → vẫn có thể revert lại trạng thái khác
 *   - recruiterNote: ghi chú nội bộ (optional)
 *
 * @param applicationId      ID của application cần đổi trạng thái
 * @param options.status     Trạng thái mới: 'PENDING'|'REVIEWING'|'SHORTLISTED'|'ACCEPTED'|'REJECTED'
 * @param options.rejectedReason Lý do từ chối — bắt buộc nếu status = 'REJECTED'
 * @param options.recruiterNote  Ghi chú nội bộ (optional)
 * @returns ApplicationDetailResponse sau khi đổi
 */
export const updateApplicationStatus = async (
  applicationId: number,
  options: {
    status: string;
    rejectedReason?: string;
    recruiterNote?: string;
  },
): Promise<ApplicationDetailResponse> => {
  const { status, rejectedReason, recruiterNote } = options;
  const { data } = await api.patch<ApiResponse<ApplicationDetailResponse>>(
    `/api/v1/applications/${applicationId}/status`,
    {
      status,
      rejectedReason: rejectedReason ?? undefined,
      recruiterNote: recruiterNote ?? undefined,
    },
  );
  return data.data;
};

/**
 * GET /api/v1/applications/{applicationId} — Chi tiết 1 ứng viên (role COMPANY).
 *
 * Đối chiếu ApplicationController.getApplicationDetail (BE):
 *   - @PreAuthorize("hasRole('COMPANY')") + verify ownership → chỉ chủ job xem được
 *   - Trả về thông tin ĐẦY ĐỦ của ứng viên (skills, experiences, education, contact...)
 *     + application (coverLetter, cvUrl, status, recruiterNote...) + job context
 *   - Nếu ứng viên profile private (isPublic=false) → field cá nhân = null
 *
 * @param applicationId ID của application cần xem chi tiết
 * @returns ApplicationDetailResponse
 */
export const getApplicationDetail = async (
  applicationId: number,
): Promise<ApplicationDetailResponse> => {
  const { data } = await api.get<ApiResponse<ApplicationDetailResponse>>(
    `/api/v1/applications/${applicationId}`,
  );
  return data.data;
};

/**
 * GET /api/v1/applications/jobs/{jobId}/status — Kiểm tra đã ứng tuyển job này chưa.
 *
 * BE trả { isApplied, applicationId, status } — dùng để hiển thị nút
 * "Ứng tuyển ngay" (chưa apply) hay "Đã ứng tuyển" (đã apply) trên
 * màn chi tiết job.
 *
 * @param jobId ID của job cần kiểm tra
 * @returns ApplicationStatusResponse
 */
export const getApplicationStatus = async (
  jobId: number,
): Promise<ApplicationStatusResponse> => {
  const { data } = await api.get<ApiResponse<ApplicationStatusResponse>>(
    `/api/v1/applications/jobs/${jobId}/status`,
  );
  return data.data;
};
