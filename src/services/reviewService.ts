import api from './api';
import type {
  ApiResponse,
  CompanyRatingResponse,
  CreateReviewRequest,
  PaginatedResult,
  ReviewResponse,
  UpdateReviewRequest,
} from '@/types';

/**
 * 📌 Review Service — Đánh giá công ty.
 *
 * Đối chiếu ReviewController.java (BE):
 *   - GET    /api/v1/companies/{companyId}/ratings  → Tổng quan rating (public)
 *   - GET    /api/v1/companies/{companyId}/reviews  → Danh sách review (public)
 *   - POST   /api/v1/companies/{companyId}/reviews  → Tạo review (USER)
 *   - PUT    /api/v1/reviews/{reviewId}             → Sửa review của mình (USER)
 *   - DELETE /api/v1/reviews/{reviewId}             → Xoá review của mình (USER)
 *
 * ⚠️ Mỗi employee chỉ review 1 lần / 1 công ty — tạo trùng → BE trả lỗi.
 */

/**
 * GET /api/v1/companies/{companyId}/ratings — Tổng quan đánh giá công ty.
 *
 * Trả về: averageRating (điểm TB 1-5), totalReviews (tổng số review),
 * ratingDistribution ({ 1: n1, 2: n2, ..., 5: n5 }).
 *
 * @param companyId ID của công ty
 * @returns CompanyRatingResponse
 */
export const getCompanyRating = async (companyId: number): Promise<CompanyRatingResponse> => {
  const { data } = await api.get<ApiResponse<CompanyRatingResponse>>(
    `/api/v1/companies/${companyId}/ratings`,
  );
  return data.data;
};

/**
 * GET /api/v1/companies/{companyId}/reviews — Danh sách review (phân trang, mới nhất trước).
 *
 * @param options.page  Số trang, bắt đầu từ 0
 * @param options.size  Số phần tử mỗi trang (BE mặc định 10)
 * @returns PaginatedResult<ReviewResponse>
 */
export const getCompanyReviews = async (
  companyId: number,
  options?: { page?: number; size?: number },
): Promise<PaginatedResult<ReviewResponse>> => {
  const { page = 0, size = 10 } = options ?? {};
  const { data } = await api.get<ApiResponse<PaginatedResult<ReviewResponse>>>(
    `/api/v1/companies/${companyId}/reviews`,
    { params: { page, size } },
  );
  return data.data;
};

// ============================================================
//  CRUD (role USER — cần access token qua interceptor api.ts)
// ============================================================

/**
 * POST /api/v1/companies/{companyId}/reviews — Tạo đánh giá mới cho công ty.
 *
 * BE: hasRole('USER'). Mỗi employee chỉ review 1 lần/công ty —
 * nếu đã review rồi → BE trả lỗi (REVIEW_EXISTS).
 *
 * @param companyId ID công ty cần đánh giá
 * @param request   rating (bắt buộc 1-5) + content (bắt buộc >= 10 ký tự) + title/pros/cons
 * @returns ReviewResponse vừa tạo
 */
export const createReview = async (
  companyId: number,
  request: CreateReviewRequest,
): Promise<ReviewResponse> => {
  const { data } = await api.post<ApiResponse<ReviewResponse>>(
    `/api/v1/companies/${companyId}/reviews`,
    request,
  );
  return data.data;
};

/**
 * PUT /api/v1/reviews/{reviewId} — Cập nhật đánh giá của CHÍNH MÌNH.
 *
 * BE: hasRole('USER') + chỉ chủ sở hữu review mới sửa được.
 * Tất cả fields optional — BE chỉ cập nhật field != null.
 *
 * @param reviewId ID review cần sửa
 * @param request  Các field muốn đổi (rating/title/content/pros/cons)
 * @returns ReviewResponse đã cập nhật
 */
export const updateReview = async (
  reviewId: number,
  request: UpdateReviewRequest,
): Promise<ReviewResponse> => {
  const { data } = await api.put<ApiResponse<ReviewResponse>>(
    `/api/v1/reviews/${reviewId}`,
    request,
  );
  return data.data;
};

/**
 * DELETE /api/v1/reviews/{reviewId} — Xoá đánh giá của CHÍNH MÌNH.
 *
 * BE: hasRole('USER') + chỉ chủ sở hữu review mới xoá được.
 *
 * @param reviewId ID review cần xoá
 */
export const deleteReview = async (reviewId: number): Promise<void> => {
  await api.delete(`/api/v1/reviews/${reviewId}`);
};
