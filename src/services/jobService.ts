import api from './api';
import type {
  ApiResponse,
  CategoryResponse,
  CreateJobRequest,
  JobResponse,
  KeysetPage,
  PaginatedResult,
  UpdateJobRequest,
} from '@/types';

/**
 * GET /api/v1/jobs/company/{companyId} — Lấy danh sách job của 1 công ty.
 *
 * ⚠️ Đây là API PUBLIC có sẵn của BE (đối chiếu JobController.java):
 *   - Chỉ trả job ACTIVE / EXPIRED (đã hết hạn), chưa bị xoá mềm
 *   - KHÔNG trả DRAFT / CLOSED — đó là hành vi hiện có của BE
 *     (web FE cũng dùng endpoint này cho màn quản lý tin tuyển dụng)
 *   - Có search theo title (không dấu, không phân biệt hoa thường)
 *   - Có phân trang (page bắt đầu từ 0, size mặc định 20)
 *
 * Vì là endpoint public nên KHÔNG cần token — nhưng vẫn gọi qua `api`
 * (axios instance có interceptor) cho đồng bộ convention của dự án.
 *
 * @param companyId  ID công ty (lấy từ GET /api/v1/companies/me)
 * @param search     Từ khoá tìm theo title (optional)
 * @param page       Số trang, bắt đầu từ 0
 * @param size       Số phần tử mỗi trang
 * @returns PaginatedResult<JobResponse>
 */
export const getJobsByCompany = async (
  companyId: number,
  search?: string,
  page = 0,
  size = 20,
): Promise<PaginatedResult<JobResponse>> => {
  const { data } = await api.get<ApiResponse<PaginatedResult<JobResponse>>>(
    `/api/v1/jobs/company/${companyId}`,
    {
      params: {
        search: search || undefined,
        page,
        size,
      },
    },
  );
  return data.data;
};

/**
 * GET /api/v1/jobs — Tìm kiếm việc làm (Public, dành cho USER).
 *
 * Đối chiếu JobController.searchJobs (BE):
 *   - @PreAuthorize KHÔNG có → bất kỳ ai (kể cả chưa đăng nhập) cũng gọi được
 *   - Chỉ trả job ACTIVE / EXPIRED, chưa bị xoá mềm
 *   - Các filter đều OPTIONAL: search (title/công ty), city (enum), seniority,
 *     jobType (enum name)
 *   - Phân trang OFFSET: page bắt đầu từ 0, size mặc định 20 (max 100)
 *   - Sort CỐ ĐỊNH createdAt DESC (BE tự quyết, không có param sort)
 *
 * ⚠️ KHÁC với GET /api/v1/jobs/manage (keyset): endpoint này dùng page/size
 * offset thông thường — trả PaginatedResult (page, totalItems, hasNext...).
 *
 * @param options.search     Từ khoá tìm theo title/công ty (optional)
 * @param options.city       Enum name City (vd: 'HA_NOI') — xem constants/cities.ts
 * @param options.seniority  Enum name Seniority (vd: 'MIDDLE') — optional
 * @param options.jobType    Enum name JobType (vd: 'FULL_TIME') — optional
 * @param options.salaryMin  Lọc job có mức lương tối thiểu >= giá trị này (VND)
 * @param options.salaryMax  Lọc job có mức lương tối đa <= giá trị này (VND)
 * @param options.sort       Sắp xếp dạng 'field,direction' (vd 'salaryMax,desc').
 *                           Field trong WHITELIST BE: title, createdAt, updatedAt,
 *                           salaryMin, salaryMax, expiryDate, city, seniority, jobType.
 *                           Bỏ qua = mặc định createdAt DESC.
 * @param options.page       Số trang, bắt đầu từ 0
 * @param options.size       Số phần tử mỗi trang
 * @returns PaginatedResult<JobResponse>
 */
export const searchJobs = async (options?: {
  search?: string;
  city?: string;
  seniority?: string;
  jobType?: string;
  salaryMin?: number;
  salaryMax?: number;
  sort?: string;
  page?: number;
  size?: number;
}): Promise<PaginatedResult<JobResponse>> => {
  const {
    search,
    city,
    seniority,
    jobType,
    salaryMin,
    salaryMax,
    sort,
    page = 0,
    size = 20,
  } = options ?? {};
  const { data } = await api.get<ApiResponse<PaginatedResult<JobResponse>>>(
    '/api/v1/jobs',
    {
      params: {
        search: search || undefined,
        city: city || undefined,
        seniority: seniority || undefined,
        jobType: jobType || undefined,
        salaryMin: salaryMin ?? undefined,
        salaryMax: salaryMax ?? undefined,
        sort: sort || undefined,
        page,
        size,
      },
    },
  );
  return data.data;
};

/**
 * GET /api/v1/jobs/{id} — Xem chi tiết job (Public, dành cho USER).
 *
 * Đối chiếu JobController.getJobById (BE):
 *   - Không yêu cầu đăng nhập, không yêu cầu role
 *   - Trả job ACTIVE / EXPIRED (chưa xoá mềm) — DRAFT/CLOSED thì JOB_NOT_FOUND
 *
 * ⚠️ KHÁC với GET /api/v1/jobs/{id}/owner (COMPANY): endpoint public này KHÔNG
 * trả DRAFT/CLOSED — dùng cho màn tìm kiếm việc làm của USER.
 *
 * @param jobId ID của job
 * @returns JobResponse đầy đủ (chỉ job đang tuyển)
 */
export const getJobById = async (jobId: number): Promise<JobResponse> => {
  const { data } = await api.get<ApiResponse<JobResponse>>(
    `/api/v1/jobs/${jobId}`,
  );
  return data.data;
};

/**
 * GET /api/v1/categories — Lấy danh sách danh mục job (Public).
 *
 * Dùng để hiển thị các danh mục có thể chọn khi tạo job
 * (CategoryService.CategoryResponse: id, name, slug, description).
 *
 * @returns CategoryResponse[]
 */
export const getCategories = async (): Promise<CategoryResponse[]> => {
  const { data } = await api.get<ApiResponse<CategoryResponse[]>>(
    '/api/v1/categories',
  );
  return data.data;
};

/**
 * POST /api/v1/jobs — Tạo job mới (role COMPANY).
 *
 * Đối chiếu CreateJobRequest.java (BE):
 *   - Bắt buộc: title, description, requirements, seniority, jobType,
 *     city, expiryDate (@NotNull/@NotBlank)
 *   - Tùy chọn: benefits, salaryMin/Max, salaryCurrency, yearsOfExperience,
 *     location, skillsRequired, categoryIds
 *   - expiryDate phải ở TƯƠNG LAI (BE trả EXPIRY_DATE_IN_PAST nếu ở quá khứ)
 *   - seniority/jobType/city là enum name (vd: 'MIDDLE', 'FULL_TIME', 'HA_NOI')
 *
 * BE tự: generate slug, set status = ACTIVE, gắn categoryIds vào JobCategory.
 *
 * @param request CreateJobRequest
 * @returns JobResponse vừa tạo
 */
export const createJob = async (
  request: CreateJobRequest,
): Promise<JobResponse> => {
  const { data } = await api.post<ApiResponse<JobResponse>>(
    '/api/v1/jobs',
    request,
  );
  return data.data;
};

/**
 * PUT /api/v1/jobs/{id} — Cập nhật job (role COMPANY, chủ sở hữu).
 *
 * Đối chiếu UpdateJobRequest.java + JobService.updateJob (BE):
 *   - Tất cả field OPTIONAL — BE chỉ cập nhật field KHÁC null
 *   - categoryIds != null → xoá JobCategory cũ + tạo lại → gửi [] để xoá hết
 *   - title != null → BE regenerate slug mới
 *   - expiryDate != null → phải ở tương lai (EXPIRY_DATE_IN_PAST)
 *
 * @param jobId   ID của job cần sửa
 * @param request UpdateJobRequest (chỉ field cần đổi, hoặc gửi đủ)
 * @returns JobResponse mới nhất
 */
export const updateJob = async (
  jobId: number,
  request: UpdateJobRequest,
): Promise<JobResponse> => {
  const { data } = await api.put<ApiResponse<JobResponse>>(
    `/api/v1/jobs/${jobId}`,
    request,
  );
  return data.data;
};

/**
 * GET /api/v1/jobs/{id}/owner — Xem chi tiết job dành cho COMPANY (chủ sở hữu).
 *
 * Đối chiếu JobController.getMyJobDetail (BE):
 *   - @PreAuthorize("hasRole('COMPANY')")
 *   - Chỉ chủ sở hữu job mới xem được (không phải owner → ACCESS_DENIED)
 *   - KHÁC với GET /api/v1/jobs/{id} (public): KHÔNG filter status →
 *     owner xem được cả DRAFT / CLOSED của job mình
 *   - Vẫn check isDeleted (job đã xoá mềm → JOB_NOT_FOUND)
 *
 * @param jobId ID của job
 * @returns JobResponse đầy đủ (mọi trạng thái)
 */
export const getMyJobDetail = async (
  jobId: number,
): Promise<JobResponse> => {
  const { data } = await api.get<ApiResponse<JobResponse>>(
    `/api/v1/jobs/${jobId}/owner`,
  );
  return data.data;
};

/**
 * GET /api/v1/jobs/manage — Liệt kê job dành cho COMPANY (chủ sở hữu).
 *
 * Đối chiếu JobController.getMyJobs (BE — endpoint MỚI):
 *   - @PreAuthorize("hasRole('COMPANY')") — chỉ COMPANY gọi được
 *   - Lấy companyId từ userId (JWT) — client KHÔNG truyền công ty
 *   - Trả TẤT CẢ status (ACTIVE/EXPIRED/DRAFT/CLOSED) nếu không truyền statuses
 *   - Có thể lọc theo MỘT HOẶC NHIỀU status: status=ACTIVE,DRAFT
 *   - Luôn loại job đã xoá mềm
 *   - Có search (title) + phân trang KEYSET (cursor)
 *
 * 🔑 PHÂN TRANG KEYSET (thay vì page/size offset):
 *   - Trang đầu: KHÔNG gửi cursor → BE trả items + nextCursor
 *   - Trang kế: gửi nextCursor của trang trước lên param cursor
 *   - nextCursor = null → đã hết dữ liệu, không load thêm được nữa
 *   - Đổi filter/search → BỎ cursor (bắt đầu lại từ đầu)
 *   - Sort CỐ ĐỊNH created_at DESC (BE tự quyết, không có param sort)
 *
 * ⚠️ KHÁC với GET /api/v1/jobs/company/{companyId} (public — chỉ ACTIVE/EXPIRED):
 *   endpoint /manage dùng cho màn hình "Quản lý tin tuyển dụng" — thấy được cả
 *   DRAFT/CLOSED của chính mình.
 *
 * @param options.statuses Danh sách status cần lọc (rỗng/undefined = tất cả)
 * @param options.search   Từ khoá tìm theo title (optional)
 * @param options.cursor   Mốc trang kế — lấy từ nextCursor của response trước
 *                         (undefined = trang đầu)
 * @param options.size     Số phần tử mỗi trang (BE clamp 1..100, mặc định 20)
 * @returns KeysetPage<JobResponse>
 */
export const getMyJobs = async (options?: {
  statuses?: string[];
  search?: string;
  cursor?: string;
  size?: number;
}): Promise<KeysetPage<JobResponse>> => {
  const { statuses, search, cursor, size } = options ?? {};
  const { data } = await api.get<ApiResponse<KeysetPage<JobResponse>>>(
    '/api/v1/jobs/manage',
    {
      params: {
        // BE nhận status=ACTIVE,DRAFT (dấu phẩy = nhiều status)
        status: statuses && statuses.length > 0 ? statuses.join(',') : undefined,
        search: search || undefined,
        cursor: cursor || undefined,
        size,
      },
    },
  );
  return data.data;
};

/**
 * PATCH /api/v1/jobs/{id}/status — Cập nhật trạng thái job (role COMPANY, chủ sở hữu).
 *
 * Đối chiếu JobController.updateJobStatus + JobService.updateJobStatus (BE):
 *   - @PreAuthorize("hasRole('COMPANY')")
 *   - Chỉ chủ sở hữu job mới đổi được (không phải owner → ACCESS_DENIED)
 *   - Body: { "status": "ACTIVE" | "DRAFT" | "CLOSED" } (uppercase enum name)
 *   - Trả về JobResponse mới nhất sau khi đổi
 *
 * ⚠️ KHÔNG chọn EXPIRED bằng tay: enum JobStatus có ACTIVE/EXPIRED/CLOSED/DRAFT,
 *   nhưng EXPIRED do JobExpiryScheduler (BE) tự set lúc nửa đêm khi quá
 *   expiryDate — UI chỉ cho chọn 3 trạng thái chủ động của công ty.
 *
 * @param jobId  ID của job cần đổi trạng thái
 * @param status 'ACTIVE' | 'DRAFT' | 'CLOSED'
 * @returns JobResponse mới nhất
 */
export const updateJobStatus = async (
  jobId: number,
  status: string,
): Promise<JobResponse> => {
  const { data } = await api.patch<ApiResponse<JobResponse>>(
    `/api/v1/jobs/${jobId}/status`,
    { status },
  );
  return data.data;
};

/**
 * DELETE /api/v1/jobs/{id} — Xoá job (role COMPANY, chủ sở hữu).
 *
 * Đối chiếu JobController.deleteJob + JobService.deleteJob (BE):
 *   - @PreAuthorize("hasRole('COMPANY')")
 *   - SOFT DELETE: BE chỉ set deleted = true (KHÔNG xoá khỏi DB)
 *   - Chỉ chủ sở hữu job mới xoá được (không phải owner → ACCESS_DENIED)
 *   - Job đã xoá mềm → JOB_NOT_FOUND
 *
 * @param jobId ID của job cần xoá
 */
export const deleteJob = async (jobId: number): Promise<void> => {
  await api.delete<ApiResponse<void>>(`/api/v1/jobs/${jobId}`);
};
