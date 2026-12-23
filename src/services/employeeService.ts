import { appendUpload, type UploadFile } from '@/utils/upload';
import api from './api';
import type {
  ApiResponse,
  CandidateSummaryResponse,
  CertificateRequest,
  CertificateResponse,
  Education,
  EmployeeResponse,
  Experience,
  PaginatedResult,
  UpdateEmployeeRequest,
} from '@/types';

/**
 * GET /api/v1/employees/me — Lấy employee profile của user hiện tại
 */
export const getMyProfile = async (): Promise<EmployeeResponse> => {
  const { data } = await api.get<ApiResponse<EmployeeResponse>>(
    '/api/v1/employees/me',
  );
  return data.data;
};

/**
 * GET /api/v1/employees/search — Tìm kiếm ứng viên (role COMPANY).
 *
 * Đối chiếu EmployeeController.searchCandidates (BE):
 *   - @PreAuthorize("hasRole('COMPANY')") — chỉ nhà tuyển dụng gọi được
 *   - CHỈ trả hồ sơ CÔNG KHAI (isPublic = true) + user chưa bị ban
 *   - search: tên / chức danh / kỹ năng (containsIgnoreCase)
 *   - skills: chuỗi cách nhau dấu phẩy — match TẤT CẢ (vd "Java,Spring Boot")
 *   - city: enum name (vd HA_NOI), isOpenToWork: boolean
 *   - Phân trang OFFSET (page từ 0, size mặc định 20), sort updatedAt DESC
 *
 * @param params Bộ lọc + phân trang (tất cả optional)
 * @returns PaginatedResult<CandidateSummaryResponse>
 */
export const searchCandidates = async (params: {
  search?: string;
  skills?: string;
  city?: string;
  isOpenToWork?: boolean;
  page?: number;
  size?: number;
}): Promise<PaginatedResult<CandidateSummaryResponse>> => {
  const { data } = await api.get<ApiResponse<PaginatedResult<CandidateSummaryResponse>>>(
    '/api/v1/employees/search',
    { params },
  );
  return data.data;
};

/**
 * GET /api/v1/employees/{employeeId} — Xem hồ sơ CÔNG KHAI của 1 employee.
 *
 * Đối chiếu EmployeeController.getPublicProfile (BE):
 *   - Public — ai cũng xem được (kể cả COMPANY)
 *   - Nếu employee isPublic = false HOẶC user bị ban → 404 EMPLOYEE_NOT_FOUND
 *   - Trả về EmployeeResponse ĐẦY ĐỦ (skills, experiences, education, certificates...)
 *
 * Dùng khi COMPANY xem profile đầy đủ của ứng viên (nút "Xem hồ sơ đầy đủ"
 * trong ApplicantDetailScreen — chỉ hiển thị khi ứng viên profile public).
 */
export const getPublicEmployeeProfile = async (
  employeeId: number,
): Promise<EmployeeResponse> => {
  const { data } = await api.get<ApiResponse<EmployeeResponse>>(
    `/api/v1/employees/${employeeId}`,
  );
  return data.data;
};

/**
 * PUT /api/v1/employees/me/experiences — Cập nhật danh sách kinh nghiệm (ghi đè toàn bộ).
 *
 * BE nhận JSON array các object ExperienceDto:
 * [
 *   { company, position, description, startDate: "YYYY-MM-DD", endDate: "YYYY-MM-DD", isCurrent }
 * ]
 *
 * Ràng buộc BE (EmployeeService.updateExperiences):
 *   - startDate bắt buộc (không null)
 *   - isCurrent = true → endDate phải null
 *   - isCurrent = false → endDate bắt buộc và endDate >= startDate
 *
 * Response: EmployeeResponse mới nhất.
 */
export const updateExperiences = async (
  experiences: Experience[],
): Promise<EmployeeResponse> => {
  const { data } = await api.put<ApiResponse<EmployeeResponse>>(
    '/api/v1/employees/me/experiences',
    experiences,
  );
  return data.data;
};

/**
 * PUT /api/v1/employees/me/education — Cập nhật danh sách học vấn (ghi đè toàn bộ).
 *
 * BE nhận JSON array các object EducationDto:
 * [
 *   { school, degree, major, description, startDate: "YYYY-MM-DD", endDate, isCurrent }
 * ]
 *
 * Ràng buộc BE (EmployeeService.updateEducation):
 *   - startDate bắt buộc (không null)
 *   - isCurrent = true → endDate phải null
 *   - isCurrent = false → endDate bắt buộc và endDate >= startDate
 *
 * Response: EmployeeResponse mới nhất.
 */
export const updateEducation = async (
  education: Education[],
): Promise<EmployeeResponse> => {
  const { data } = await api.put<ApiResponse<EmployeeResponse>>(
    '/api/v1/employees/me/education',
    education,
  );
  return data.data;
};

/**
 * GET /api/v1/employees/me/certificates — Lấy danh sách chứng chỉ.
 * Khác với skills/experiences/education: certificate là entity riêng,
 * CRUD từng cái chứ KHÔNG ghi đè toàn bộ.
 */
export const getCertificates = async (): Promise<CertificateResponse[]> => {
  const { data } = await api.get<ApiResponse<CertificateResponse[]>>(
    '/api/v1/employees/me/certificates',
  );
  return data.data;
};

/**
 * POST /api/v1/employees/me/certificates — Thêm chứng chỉ mới.
 * Trả về CertificateResponse vừa tạo.
 */
export const addCertificate = async (
  request: CertificateRequest,
): Promise<CertificateResponse> => {
  const { data } = await api.post<ApiResponse<CertificateResponse>>(
    '/api/v1/employees/me/certificates',
    request,
  );
  return data.data;
};

/**
 * PUT /api/v1/employees/me/certificates/{certId} — Cập nhật chứng chỉ.
 */
export const updateCertificate = async (
  certId: number,
  request: CertificateRequest,
): Promise<CertificateResponse> => {
  const { data } = await api.put<ApiResponse<CertificateResponse>>(
    `/api/v1/employees/me/certificates/${certId}`,
    request,
  );
  return data.data;
};

/**
 * DELETE /api/v1/employees/me/certificates/{certId} — Xoá chứng chỉ.
 */
export const deleteCertificate = async (certId: number): Promise<void> => {
  await api.delete(`/api/v1/employees/me/certificates/${certId}`);
};

/**
 * PUT /api/v1/employees/me/skills — Cập nhật danh sách kỹ năng (ghi đè toàn bộ).
 *
 * BE nhận JSON array thuần: ["Java", "Spring Boot", "PostgreSQL"]
 * (KHÔNG bọc trong object) và trả về EmployeeResponse mới nhất.
 */
export const updateSkills = async (skills: string[]): Promise<EmployeeResponse> => {
  const { data } = await api.put<ApiResponse<EmployeeResponse>>(
    '/api/v1/employees/me/skills',
    skills,
  );
  return data.data;
};

/**
 * PUT /api/v1/employees/me — Cập nhật thông tin cơ bản của Employee profile
 */
export const updateProfile = async (
  request: UpdateEmployeeRequest,
): Promise<EmployeeResponse> => {
  const { data } = await api.put<ApiResponse<EmployeeResponse>>(
    '/api/v1/employees/me',
    request,
  );
  return data.data;
};

/**
 * POST /api/v1/employees/me/avatar — Upload avatar cho employee.
 *
 * BE nhận multipart/form-data với field name là "file".
 * Ảnh phải là JPEG/PNG/WebP (BE whitelist content-type).
 *
 * @param file Đối tượng ảnh lấy từ expo-image-picker
 *             ({ uri, name, type } là format chuẩn của FormData trong RN)
 * @returns EmployeeResponse mới (có avatarUrl đã cập nhật)
 */
export const uploadAvatar = async (file: UploadFile): Promise<EmployeeResponse> => {
  // FormData trong React Native KHÁC với Web:
  // - Không cần new Blob() — RN tự xử lý khi append object { uri, name, type }
  // - Bắt buộc phải có name + type, nếu không BE sẽ reject
  const formData = new FormData();
  appendUpload(formData, file, 'image');

  const { data } = await api.post<ApiResponse<EmployeeResponse>>(
    '/api/v1/employees/me/avatar',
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
