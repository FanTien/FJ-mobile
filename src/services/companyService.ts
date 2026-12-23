import { appendUpload, type UploadFile } from '@/utils/upload';
import api from './api';
import type {
  ApiResponse,
  CompanyResponse,
  CompanyStatsResponse,
  CompanySummaryResponse,
  FollowStatusResponse,
  FollowedCompanyResponse,
  PaginatedResult,
  UpdateCompanyRequest,
} from '@/types';

/**
 * GET /api/v1/companies/me — Lấy thông tin công ty của user hiện tại.
 *
 * BE yêu cầu isAuthenticated + user phải có role COMPANY
 * (CompanyService.getMyCompany check role, không có → ACCESS_DENIED).
 * Nếu user chưa tạo công ty → COMPANY_NOT_FOUND.
 */
export const getMyCompany = async (): Promise<CompanyResponse> => {
  const { data } = await api.get<ApiResponse<CompanyResponse>>(
    '/api/v1/companies/me',
  );
  return data.data;
};

/**
 * GET /api/v1/companies/me/stats — Thống kê tổng quan cho Company Dashboard.
 *
 * Đối chiếu CompanyController.getCompanyStats (BE):
 *   - Yêu cầu hasRole('COMPANY') — chỉ nhà tuyển dụng xem được
 *   - Không có công ty → COMPANY_NOT_FOUND
 *
 * Response CompanyStatsResponse:
 *   - totalJobs / activeJobs / totalApplicants / totalFollowers: các chỉ số chính
 *   - recentApplications: 5 đơn ứng tuyển GẦN NHẤT (applicationId → bấm vào
 *     mở ApplicantDetail — màn chi tiết đơn của COMPANY)
 *   - applicationsByStatus: Map status -> count (luôn đủ key, giá trị có thể 0)
 */
export const getCompanyStats = async (): Promise<CompanyStatsResponse> => {
  const { data } = await api.get<ApiResponse<CompanyStatsResponse>>(
    '/api/v1/companies/me/stats',
  );
  return data.data;
};

/**
 * PUT /api/v1/companies/{companyId} — Cập nhật thông tin công ty.
 *
 * BE (CompanyService.updateCompany):
 *   - Chỉ owner mới được update (không phải owner → ACCESS_DENIED)
 *   - CHỈ cập nhật field KHÁC null → gửi null = giữ nguyên, '' = xoá/đặt rỗng
 *   - Nếu đổi name → BE tự generate slug mới (và xử lý trùng slug)
 *
 * Response: CompanyResponse mới nhất.
 */
export const updateCompany = async (
  companyId: number,
  request: UpdateCompanyRequest,
): Promise<CompanyResponse> => {
  const { data } = await api.put<ApiResponse<CompanyResponse>>(
    `/api/v1/companies/${companyId}`,
    request,
  );
  return data.data;
};

/**
 * GET /api/v1/companies/{id} — Chi tiết công ty (Public).
 *
 * Đối chiếu CompanyController.getCompanyById (BE):
 *   - Không cần đăng nhập, không yêu cầu role
 *   - Công ty đã xoá mềm → COMPANY_NOT_FOUND
 *   - Trả CompanyResponse đầy đủ (mô tả, liên hệ, mạng xã hội, ...)
 *
 * ⚠️ CompanyResponse KHÔNG có rating — muốn rating phải gọi riêng
 * GET /api/v1/companies/{id}/ratings (xem reviewService.ts).
 *
 * @param companyId ID của công ty
 * @returns CompanyResponse đầy đủ
 */
export const getCompanyById = async (companyId: number): Promise<CompanyResponse> => {
  const { data } = await api.get<ApiResponse<CompanyResponse>>(
    `/api/v1/companies/${companyId}`,
  );
  return data.data;
};

/**
 * POST /api/v1/companies/{id}/logo — Upload logo cho công ty (multipart).
 *
 * BE nhận multipart/form-data với field name là "file".
 * Ảnh phải là JPEG/PNG/WebP (BE whitelist content-type).
 *
 * @param file Đối tượng ảnh lấy từ expo-image-picker
 *             ({ uri, name, type } là format chuẩn của FormData trong RN)
 * @returns CompanyResponse mới (có logoUrl đã cập nhật)
 */
export const uploadCompanyLogo = async (
  companyId: number,
  file: UploadFile,
): Promise<CompanyResponse> => {
  // FormData trong React Native KHÁC với Web:
  // - Không cần new Blob() — RN tự xử lý khi append object { uri, name, type }
  // - Bắt buộc phải có name + type, nếu không BE sẽ reject
  const formData = new FormData();
  appendUpload(formData, file, 'image');

  const { data } = await api.post<ApiResponse<CompanyResponse>>(
    `/api/v1/companies/${companyId}/logo`,
    formData,
    {
      // ❗ QUAN TRỌNG: Không được để 'Content-Type': 'application/json'
      // (mặc định trong api.ts) vì BE cần parse multipart.
      // Để axios tự đặt header multipart/form-data với boundary.
      headers: { 'Content-Type': 'multipart/form-data' },
    },
  );
  return data.data;
};

/**
 * GET /api/v1/companies — Tìm kiếm / liệt kê công ty (Public).
 *
 * Đối chiếu CompanyController.getPaginatedCompanies + CompanyQueryDSL (BE):
 *   - KHÔNG cần đăng nhập, không yêu cầu role
 *   - Luôn loại công ty đã xoá mềm
 *   - search: tìm theo TÊN công ty (containsIgnoreCase — không phân biệt hoa/thường)
 *   - industry: lọc theo ngành nghề (containsIgnoreCase)
 *   - city: lọc theo thành phố (enum name City, vd 'HA_NOI')
 *   - sort: 'field,direction' — WHITELIST BE: name, createdAt, updatedAt,
 *     industry, city. Mặc định createdAt,desc. Field không hợp lệ → createdAt DESC
 *   - Phân trang OFFSET: page bắt đầu 0, size mặc định 20
 *
 * ⚠️ jobCount trong response là String (BE khai báo String) — hiển thị trực tiếp.
 *
 * @param options.search     Từ khoá tìm theo tên công ty (optional)
 * @param options.industry   Lọc theo ngành nghề (optional)
 * @param options.city       Enum name City (vd: 'HA_NOI') — optional
 * @param options.sort       'field,direction' (vd 'name,asc') — optional
 * @param options.page       Số trang, bắt đầu từ 0
 * @param options.size       Số phần tử mỗi trang
 * @returns PaginatedResult<CompanySummaryResponse>
 */
export const searchCompanies = async (options?: {
  search?: string;
  industry?: string;
  city?: string;
  sort?: string;
  page?: number;
  size?: number;
}): Promise<PaginatedResult<CompanySummaryResponse>> => {
  const {
    search,
    industry,
    city,
    sort,
    page = 0,
    size = 20,
  } = options ?? {};
  const { data } = await api.get<ApiResponse<PaginatedResult<CompanySummaryResponse>>>(
    '/api/v1/companies',
    {
      params: {
        search: search || undefined,
        industry: industry || undefined,
        city: city || undefined,
        sort: sort || undefined,
        page,
        size,
      },
    },
  );
  return data.data;
};

/**
 * POST /api/v1/companies/{id}/cover — Upload ảnh bìa cho công ty (multipart).
 *
 * Tương tự uploadCompanyLogo nhưng vào endpoint /cover (ảnh bìa ngang).
 * Response: CompanyResponse mới (có coverUrl đã cập nhật).
 */
export const uploadCompanyCover = async (
  companyId: number,
  file: UploadFile,
): Promise<CompanyResponse> => {
  const formData = new FormData();
  appendUpload(formData, file, 'image');

  const { data } = await api.post<ApiResponse<CompanyResponse>>(
    `/api/v1/companies/${companyId}/cover`,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
    },
  );
  return data.data;
};

// ============================================================
//  FOLLOW / UNFOLLOW CÔNG TY (role USER)
// ============================================================
//  Đối chiếu FollowController (BE):
//    - POST   /api/v1/follows/companies/{companyId}               → follow
//    - DELETE /api/v1/follows/companies/{companyId}               → unfollow
//    - GET    /api/v1/follows/companies/{companyId}/status        → trạng thái follow
//  Follow/unfollow yêu cầu hasRole('USER') — chỉ người tìm việc mới follow.
//  Endpoint /status là PUBLIC (không cần đăng nhập) — trả followerCount
//  cho mọi người, còn isFollowing chỉ true nếu user đã đăng nhập + role USER.

/**
 * POST /api/v1/follows/companies/{companyId} — Follow một công ty.
 *
 * BE: yêu cầu hasRole('USER'). Follow trùng (đã follow rồi) → BE xử lý
 * idempotent (không lỗi, chỉ trả success).
 *
 * @param companyId ID công ty cần follow
 */
export const followCompany = async (companyId: number): Promise<void> => {
  await api.post(`/api/v1/follows/companies/${companyId}`);
};

/**
 * DELETE /api/v1/follows/companies/{companyId} — Bỏ follow một công ty.
 *
 * BE: yêu cầu hasRole('USER'). Unfollow công ty mình chưa follow → BE
 * xử lý idempotent (không lỗi, chỉ trả success).
 *
 * @param companyId ID công ty cần bỏ follow
 */
export const unfollowCompany = async (companyId: number): Promise<void> => {
  await api.delete(`/api/v1/follows/companies/${companyId}`);
};

/**
 * GET /api/v1/follows/companies/{companyId}/status — Kiểm tra trạng thái follow.
 *
 * PUBLIC (không cần token) — nhưng isFollowing chỉ phản ánh đúng khi
 * request CÓ kèm token của user role USER (interceptor api.ts tự gắn nếu có).
 *
 * @param companyId ID công ty cần kiểm tra
 * @returns { followerCount, isFollowing }
 */
export const getFollowStatus = async (
  companyId: number,
): Promise<FollowStatusResponse> => {
  const { data } = await api.get<ApiResponse<FollowStatusResponse>>(
    `/api/v1/follows/companies/${companyId}/status`,
  );
  return data.data;
};

/**
 * GET /api/v1/follows/companies — Danh sách công ty user đang follow (phân trang OFFSET).
 *
 * Đối chiếu FollowController.getFollowedCompanies (BE):
 *   - Yêu cầu hasRole('USER') — chỉ người tìm việc xem được list của mình
 *   - Phân trang OFFSET: page bắt đầu 0, size mặc định 20
 *   - Sort CỐ ĐỊNH: followedAt DESC (mới follow trước) — BE fix cứng trong controller
 *   - Đã lọc company bị soft-delete (FollowQueryDSL thêm company.deleted.isFalse())
 *
 * @param options.page  Số trang, bắt đầu từ 0
 * @param options.size  Số phần tử mỗi trang (mặc định 20)
 * @returns PaginatedResult<FollowedCompanyResponse>
 */
export const getFollowedCompanies = async (options?: {
  page?: number;
  size?: number;
}): Promise<PaginatedResult<FollowedCompanyResponse>> => {
  const { page = 0, size = 20 } = options ?? {};
  const { data } = await api.get<ApiResponse<PaginatedResult<FollowedCompanyResponse>>>(
    '/api/v1/follows/companies',
    { params: { page, size } },
  );
  return data.data;
};
