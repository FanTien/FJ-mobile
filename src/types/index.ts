
// 1. API RESPONSE WRAPPER

/**
 * ApiResponse<T>: Format chuẩn cho mọi response từ Backend.
 *
 * BE trả về JSON kiểu:
 * {
 *   "code": 200,
 *   "message": "Success",
 *   "data": { ... }         // <--- Nội dung chính (kiểu T)
 * }
 *
 * Cách dùng:
 *   const res = await api.get<ApiResponse<User>>('/api/users/me');
 *   console.log(res.data.data.username); // data.data hơi lồng, nhưng chuẩn
 */
export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

// 2. AUTHENTICATION (Đăng nhập, Đăng ký, OTP)

/**
 * AuthResponse: Kết quả khi đăng nhập thành công (tài khoản đã active).
 */
export interface AuthResponse {
  code: number;
  id: number;
  username: string;
  roles: { id: number; name: string }[];
  accessToken: string;
  refreshToken: string | null;
  hasPassword: boolean;
}

/**
 * RegisterResponse: Kết quả sau khi đăng ký tài khoản mới.
 *
 * Tài khoản mới ở trạng thái "chưa active" -> cần verify OTP.
 * pendingToken: token tạm thời để gửi kèm request verify OTP.
 * Các field OTP (wrongRemaining, cooldownRemaining, ...):
 * thông tin để UI hiển thị trạng thái cho user.
 */
export interface RegisterResponse {
  code: number;
  message: string;
  otpExpiresIn: number | null;       // OTP còn hiệu lực trong bao nhiêu giây
  cooldownRemaining: number | null;  // Còn phải chờ bao nhiêu giây mới gửi lại được
  wrongRemaining: number | null;     // Còn được nhập sai bao nhiêu lần
  attemptsTTL: number | null;        // Sau bao lâu thì counter wrong được reset
  pendingToken: string | null;       // Token tạm để verify OTP
}

/**
 * VerifyOtpResponse: Kết quả sau khi xác thực OTP.
 *
 * Nếu OTP đúng: tài khoản được active -> app chuyển sang màn hình chính.
 * Nếu OTP sai: trả về wrongRemaining để UI cảnh báo user.
 * Lưu ý: AuthResponse được trả về trong data của response này
 * (không phải field riêng). Khi code=200 là OTP đúng.
 */
export interface VerifyOtpResponse {
  code: number;
  message: string;
  otpExpiresIn: number | null;
  cooldownRemaining: number | null;
  wrongRemaining: number | null;
  attemptsTTL: number | null;
  pendingToken: string | null;
}

/**
 * ResendOtpResponse - Kết quả sau khi yêu cầu gửi lại OTP.
 *
 * Vì OTP mới được gửi, các thông số (expiresIn, cooldown, ...)
 * được reset về giá trị mới.
 * pendingToken mới cũng được cấp (nếu cần).
 */
export interface ResendOtpResponse {
  code: number;
  message: string;
  otpExpiresIn: number | null;
  cooldownRemaining: number | null;
  wrongRemaining: number | null;
  attemptsTTL: number | null;
  pendingToken: string | null;
}

/**
 * User - Thông tin user hiện tại (lưu trong AuthContext).
 *
 * Dùng để hiển thị tên, role trên Header và các màn hình khác.
 */
export interface User {
  id: number;
  username: string;
  roles: { id: number; name: string }[];
  /**
   * User có mật khẩu cũ hay không (Google user = false).
   * Lưu vào storage khi login/refresh để ChangePasswordScreen
   * biết cần hiện 2 hay 3 field.
   * Optional vì storage cũ (login trước khi có field này) sẽ thiếu.
   */
  hasPassword?: boolean;
}

/**
 * LoginInactiveResponse: Kết quả login khi tài khoản chưa active.
 *
 * Thay vì trả AuthResponse, BE trả response này kèm pendingToken
 * để chuyển hướng user sang màn hình Verify OTP.
 * Các thông số OTP giúp UI hiển thị đếm ngược và cảnh báo.
 */
export interface LoginInactiveResponse {
  code: number;
  message: string;
  pendingToken: string | null;
  otpExpiresIn: number | null;
  cooldownRemaining: number | null;
  wrongRemaining: number | null;
}

/**
 * OtpSession: State lưu tạm trong quá trình verify OTP.
 *
 * Khi user đăng ký hoặc login (inactive), app lưu các thông tin này
 * để dùng trong màn hình VerifyOtpScreen:
 * - pendingToken: gửi kèm mỗi request verify/resend
 * - email + password + fullName: để pre-fill nếu cần quay lại
 * - Các thông số OTP: hiển thị đếm ngược, số lần sai, ...
 */
export interface OtpSession {
  pendingToken: string;
  otpExpiresIn: number;
  cooldownRemaining: number;
  wrongRemaining: number;
  email: string;
  password: string;
  fullName: string;
}

// 3. NAVIGATION (Điều hướng màn hình)

/**
 * RootStackParamList: Danh sách tất cả màn hình trong Stack Navigator.
 *
 * Mỗi key là tên screen, value là params mà screen đó nhận.
 * Nếu screen không cần params → dùng undefined.
 *
 * Cách dùng:
 *   navigation.navigate('VerifyOtp', {
 *     pendingToken: 'abc',
 *     otpExpiresIn: 120,
 *     cooldownRemaining: 0,
 *     wrongRemaining: 5,
 *   });
 *
 * Sơ đồ Stack:
 *   Login <-> Register -> VerifyOtp -> Home (MainTabs)
 *                                    ├── EmployeeProfile
 *                                    └── EditProfile
 */
export type RootStackParamList = {
  Login: undefined;
  Register: undefined;
  VerifyOtp: {
    pendingToken?: string;
    otpExpiresIn: number;
    cooldownRemaining: number;
    wrongRemaining: number;
  } | undefined;
  Home: undefined;              // -> MainTabs (Bottom Tab bên trong)
  // EmployeeProfile nhận param `updatedAt` (timestamp) để biết data đã thay đổi
  // sau khi quay về từ EditProfileScreen -> dùng làm dep để refetch chắc chắn.
  EmployeeProfile: { updatedAt?: number } | undefined; 
  EditProfile: undefined;       
  EditSkills: undefined;      
  EditExperiences: undefined;
  EditEducation: undefined;
  ManageCertificates: { updatedAt?: number } | undefined;
  CertificateForm: { certId?: number } | undefined;
  // ===== Công ty (role COMPANY) =====
  CompanyProfile: { updatedAt?: number } | undefined;  // Xem hồ sơ công ty của mình (role COMPANY)
  EditCompany: undefined;                               // Sửa thông tin công ty + upload logo/bìa
  JobManage: { updatedAt?: number } | undefined;        // Quản lý tin tuyển dụng (list job của công ty)
  // JobForm: KHÔNG có jobId → tạo mới (POST) | CÓ jobId -> sửa (PUT)
  JobForm: { jobId?: number } | undefined;              // Đăng tin mới / Sửa tin tuyển dụng
  JobDetail: { jobId: number };                         // Xem chi tiết job (owner - COMPANY)
  // JobDetailUser: chi tiết job cho USER (public GET /api/v1/jobs/{id})
  // Mở từ màn Tìm kiếm việc làm (SearchScreen) - khác JobDetail (COMPANY owner)
  JobDetailUser: { jobId: number };                     // Xem chi tiết job (public - USER)
  // CompanyDetailUser: chi tiết công ty cho USER (public GET /api/v1/companies/{id})
  // Mở từ màn Tìm kiếm công ty (CompanySearchScreen) - hiển thị thông tin +
  // danh sách job + review của công ty.
  CompanyDetailUser: { companyId: number };             // Xem chi tiết công ty (public - USER)
  // FollowedCompanies: danh sách công ty USER đang follow
  FollowedCompanies: undefined;
  // ApplyJob: form ứng tuyển cho 1 job (POST /api/v1/applications/jobs/{jobId}) - role USER
  ApplyJob: { jobId: number };
  // MyApplications: danh sách job đã ứng tuyển của USER (GET /api/v1/applications/me)
  MyApplications: undefined;
  // Applicants: danh sách ứng viên đã apply vào 1 job (GET /api/v1/applications/jobs/{jobId})
  // - role COMPANY, mở từ JobDetailScreen (nút "Xem ứng viên")
  Applicants: { jobId: number };
  // ApplicantDetail: chi tiết 1 ứng viên (GET /api/v1/applications/{applicationId})
  // - role COMPANY, mở từ ApplicantsScreen khi tap vào 1 card
  ApplicantDetail: { applicationId: number };
  // EmployeePublicProfile: xem hồ sơ CÔNG KHAI của 1 ứng viên (GET /api/v1/employees/{id})
  // - role COMPANY, mở từ ApplicantDetailScreen qua nút "Xem hồ sơ đầy đủ"
  // (chỉ hiện khi ứng viên profile public - BE trả 404 nếu isPublic=false)
  EmployeePublicProfile: { employeeId: number };
  // ReviewForm: viết/sửa đánh giá công ty (POST/PUT /reviews) - mở từ
  // CompanyDetailUserScreen. CÓ review = chế độ SỬA (pre-fill + PUT),
  // KHÔNG có = chế độ TẠO MỚI (POST).
  ReviewForm: { companyId: number; review?: ReviewResponse };
  AtsResult: { result: AtsResultDto; jobId?: number };                 // Kết quả chấm CV ATS
  ChangePassword: undefined;                            // Đổi mật khẩu (đã đăng nhập)
  // Notification: danh sách thông báo in-app (GET /api/v1/notifications/me)
  // - Mở từ icon chuông trên HomeScreen header (cả USER lẫn COMPANY)
  Notification: undefined;
};

/**
 * MainTabParamList - Các tab ở bottom sau khi đăng nhập.
 *
 * TÁCH THEO ROLE (MainTabs render khác nhau tuỳ role):
 *   - USER (người tìm việc):  HomeTab | Search | Saved | Profile
 *   - COMPANY (nhà tuyển dụng): HomeTab | CandidateSearch | JobManageTab | Profile
 *
 * Các tab không dùng cho role nào vẫn nằm trong type (TS union) —
 * chỉ không render Tab.Screen tương ứng trong MainTabs.
 *
 * HomeTab        -> Trang chủ (danh sách job gợi ý)
 * Search         -> Tìm kiếm việc làm (USER)
 * Saved          -> Công việc đã lưu (USER)
 * CandidateSearch-> Tìm kiếm ứng viên (COMPANY - GET /api/v1/employees/search)
 * JobManageTab   -> Quản lý tin tuyển dụng (COMPANY - render JobManageScreen)
 * Profile        -> Thông tin tài khoản
 */
export type MainTabParamList = {
  HomeTab: undefined;
  // Search: tab tìm kiếm của USER - nhận param initialMode để mở thẳng
  // chế độ 'company' khi bấm card "Công ty" trên Trang chủ
  // (undefined = chế độ mặc định 'job').
  Search: { initialMode?: 'job' | 'company' } | undefined;
  Saved: undefined;
  Profile: undefined;
  CandidateSearch: undefined;
  JobManageTab: undefined;
};


// 4. EMPLOYEE (Hồ sơ ứng viên)

/**
 * UpdateEmployeeRequest - Body cho API PUT /api/v1/employees/me
 *
 * Tất cả fields đều optional - chỉ gửi field cần sửa.
 * Nếu gửi null -> BE sẽ xoá giá trị hiện tại của field đó.
 *
 * Lưu ý khi gửi từ form:
 * - String rỗng → nên chuyển thành null để BE xoá đúng
 * - dateOfBirth: UI nhập DD/MM/YYYY → API cần YYYY-MM-DD
 * - gender: 'MALE' | 'FEMALE' | 'OTHER' (BE enum)
 */
export interface UpdateEmployeeRequest {
  phone?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  city?: string | null;
  address?: string | null;
  cvUrl?: string | null;
  githubUrl?: string | null;
  linkedinUrl?: string | null;
  portfolioUrl?: string | null;
  isPublic?: boolean | null;       // Hồ sơ có được public cho người khác xem không?
  isOpenToWork?: boolean | null;   // Có đang sẵn sàng nhận việc không?
  title?: string | null;           // Chức danh hiện tại (vd: "Frontend Developer")
  bio?: string | null;             // Giới thiệu ngắn về bản thân
}

/**
 * EmployeeResponse - Response từ GET /api/v1/employees/me
 *
 * Đây là hồ sơ đầy đủ của ứng viên, bao gồm:
 * - Thông tin cơ bản (phone, ngày sinh, giới tính, địa chỉ)
 * - Liên kết mạng xã hội / portfolio
 * - Cài đặt (isPublic, isOpenToWork)
 * - Danh sách kỹ năng (mảng string)
 * - Kinh nghiệm, học vấn, chứng chỉ (mảng object)
 * - fullName + avatarUrl: lấy từ User entity (không phải Employee)
 *
 * Dùng cho:
 * - EmployeeProfileScreen: hiển thị hồ sơ
 * - EditProfileScreen: load data cũ để pre-fill form
 */
export interface EmployeeResponse {
  id: number;
  userId: number;
  fullName: string | null;      // Tên hiển thị (lấy từ User)
  avatarUrl: string | null;     // Avatar (lấy từ User)
  phone: string | null;
  dateOfBirth: string | null;   // Định dạng YYYY-MM-DD
  gender: string | null;        // 'MALE' | 'FEMALE' | 'OTHER'
  city: string | null;
  address: string | null;
  cvUrl: string | null;
  githubUrl: string | null;
  linkedinUrl: string | null;
  portfolioUrl: string | null;
  isPublic: boolean;            // Mặc định true
  isOpenToWork: boolean;        // Mặc định false
  title: string | null;
  bio: string | null;
  skills: string[];             // Mảng kỹ năng (vd: ["React", "Java", "SQL"])
  experiences: Experience[];    // Lịch sử làm việc
  education: Education[];       // Học vấn
  certificates: CertificateResponse[];  // Chứng chỉ (entity riêng trong DB)
  createdAt: string;
  updatedAt: string;
}

/**
 * Experience — Kinh nghiệm làm việc (embedded JSON trong Employee).
 *
 * Mỗi entry là 1 công việc đã từng làm.
 * isCurrent = true → hiện tại vẫn đang làm ở công ty này
 *   (khi đó endDate thường là null hoặc bỏ qua).
 * startDate/endDate dạng string (YYYY-MM-DD), BE dùng LocalDate.
 *
 * Cách hiển thị trên UI:
 *   Vị trí @ Công ty  (Tháng 1/2020 - Tháng 3/2022)
 *   Mô tả công việc...
 */
export interface Experience {
  company?: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  isCurrent?: boolean;
}

/**
 * Education: Học vấn (embedded JSON trong Employee).
 *
 * KHỚP VỚI BE: backend dùng startDate/endDate (LocalDate YYYY-MM-DD)
 * và isCurrent (giống Experience) - KHÔNG phải startYear/endYear/gpa.
 *
 * isCurrent = true -> đang học (endDate null)
 * isCurrent = false -> bắt buộc có endDate và endDate >= startDate
 */
export interface Education {
  school?: string;       // Tên trường
  degree?: string;       // "Cử nhân", "Kỹ sư", "Thạc sĩ", ...
  major?: string;        // "Công nghệ thông tin", ...
  description?: string;  // Mô tả thêm (nếu có)
  startDate?: string;    // YYYY-MM-DD
  endDate?: string;      // YYYY-MM-DD (null nếu isCurrent)
  isCurrent?: boolean;   // Đang học
}

/**
 * CandidateSummaryResponse - Item trong kết quả tìm kiếm ứng viên
 * (GET /api/v1/employees/search - role COMPANY).
 *
 * Đối chiếu CandidateSummaryResponse.java (BE):
 *   - CHỈ trả hồ sơ CÔNG KHAI (isPublic = true) - tôn trọng quyền riêng tư
 *   - Thông tin TÓM TẮT cho card list: id -> bấm vào mở
 *     EmployeePublicProfile (GET /api/v1/employees/{id}) xem chi tiết
 *   - Không có email/phone/address (ẩn - chỉ xem được ở profile chi tiết)
 */
export interface CandidateSummaryResponse {
  id: number;
  fullName: string | null;
  avatarUrl: string | null;
  title: string | null;
  city: string | null;
  bio: string | null;
  isOpenToWork: boolean;
  skills: string[];
  updatedAt: string;
}

/**
 * CertificateResponse - Chứng chỉ (entity riêng trong DB).
 *
 * Khác với Experience và Education (embedded JSON), Certificate
 * là entity riêng với id, có thể CRUD riêng biệt.
 * credentialUrl: link đến chứng chỉ gốc trên web (nếu có).
 *
 * Cách hiển thị trên UI:
 *   Tên chứng chỉ - Tổ chức cấp
 *   Ngày cấp: 15/05/2023 - Hết hạn: 15/05/2026
 */
export interface CertificateResponse {
  id: number;
  name: string;
  issuer: string | null;         // Tổ chức cấp (vd: "Google", "AWS")
  issueDate: string | null;      // Ngày cấp (YYYY-MM-DD)
  expiryDate: string | null;     // Ngày hết hạn (YYYY-MM-DD), null = không hết hạn
  credentialUrl: string | null;  // Link đến credential gốc
}

/**
 * CertificateRequest: Body cho POST / PUT /api/v1/employees/me/certificates
 *
 * Khớp contract BE (CertificateRequest):
 *   - name: BẮT BUỘC (@NotBlank, max 255)
 *   - issuer: tùy chọn (max 255)
 *   - issueDate / expiryDate: LocalDate YYYY-MM-DD, tùy chọn
 *   - credentialUrl: tùy chọn (max 500)
 */
export interface CertificateRequest {
  name: string;
  issuer?: string | null;
  issueDate?: string | null;      // YYYY-MM-DD
  expiryDate?: string | null;     // YYYY-MM-DD
  credentialUrl?: string | null;
}

// =====================================================================
// 5. COMPANY (Hồ sơ công ty: role COMPANY)
// =====================================================================

/**
 * CompanyResponse: Response từ GET /api/v1/companies/me
 * (và các endpoint company khác)
 *
 * Đối chiếu với CompanyResponse.java (BE):
 *   - id: mã công ty
 *   - ownerId/ownerName: thông tin user sở hữu công ty
 *   - name/slug: tên công ty + slug (URL thân thiện)
 *   - description: mô tả công ty (max 5000)
 *   - logoUrl/coverUrl: ảnh đại diện + ảnh bìa (lưu Cloudinary)
 *   - website/companySize/industry/city/address: thông tin doanh nghiệp
 *   - email/phone: liên hệ
 *   - facebookUrl/linkedinUrl: mạng xã hội
 *   - contactPosition: chức vụ người liên hệ
 *   - followerCount: số người theo dõi (cache counter)
 *
 * LƯU Ý: city là enum City của BE (vd: "HA_NOI", "HO_CHI_MINH")
 */
export interface CompanyResponse {
  id: number;
  ownerId: number;
  ownerName: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  website: string | null;
  companySize: string | null;
  industry: string | null;
  city: string | null;             // Enum name (vd: "HA_NOI")
  address: string | null;
  email: string | null;
  phone: string | null;
  facebookUrl: string | null;
  linkedinUrl: string | null;
  contactPosition: string | null;
  followerCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * CompanySummaryResponse: Item trong danh sách GET /api/v1/companies (public).
 *
 * Đối chiếu CompanySummaryResponse.java (BE):
 *   - id/name/slug: thông tin cơ bản
 *   - logoUrl/coverUrl: ảnh công ty
 *   - industry/companySize/city/website: thông tin doanh nghiệp (có thể null)
 *   - jobCount: SỐ JOB ĐANG TUYỂN - BE khai báo kiểu String (job.count()
 *     .stringValue()) dù bản chất là số → hiển thị trực tiếp, không ép kiểu
 *   - followerCount: số người theo dõi
 */
export interface CompanySummaryResponse {
  id: number;
  name: string;
  slug: string;
  logoUrl: string | null;
  coverUrl: string | null;
  industry: string | null;
  companySize: string | null;
  city: string | null;             // Enum name City (vd: 'HA_NOI')
  website: string | null;
  jobCount: string;                // String theo BE (số job ACTIVE)
  followerCount: number;
}

/**
 * FollowStatusResponse - Response của GET /api/v1/follows/companies/{companyId}/status.
 *
 * Đối chiếu FollowController.getFollowStatus (BE):
 *   - followerCount: tổng số người đang follow công ty (public - ai cũng xem được)
 *   - isFollowing: user hiện tại CÓ đang follow công ty này không
 *     (chỉ true khi user đã đăng nhập + có role USER + đã follow;
 *     user chưa đăng nhập hoặc role COMPANY → luôn false)
 *
 * App dùng để hiển thị nút "Theo dõi / Đang theo dõi" trên màn
 * chi tiết công ty (CompanyDetailUserScreen) + cập nhật số follower.
 */
export interface FollowStatusResponse {
  followerCount: number;
  isFollowing: boolean;
}

/**
 * FollowedCompanyResponse: Item trong danh sách GET /api/v1/follows/companies.
 *
 * Đối chiếu FollowedCompanyResponse.java (BE):
 *   - companyId/companyName/companySlug/companyLogoUrl: thông tin công ty
 *   - industry: ngành nghề (có thể null)
 *   - city: enum name City (vd: 'HA_NOI'): map qua constants/cities.ts
 *   - followerCount: số người theo dõi (cache counter trên company)
 *
 * KHÔNG phải CompanyResponse đầy đủ: muốn xem chi tiết thì gọi
 * GET /api/v1/companies/{companyId} riêng (navigate CompanyDetailUser).
 */
export interface FollowedCompanyResponse {
  companyId: number;
  companyName: string;
  companySlug: string;
  companyLogoUrl: string | null;
  industry: string | null;
  city: string | null;             // Enum name City (vd: 'HA_NOI')
  followerCount: number;
}

/**
 * CompanyStatsResponse: Response của GET /api/v1/companies/me/stats
 * (Dashboard thống kê cho role COMPANY).
 *
 * Đối chiếu CompanyStatsResponse.java (BE):
 *   - totalJobs: tổng số job (chưa bị xoá mềm)
 *   - activeJobs: job đang ACTIVE + chưa hết hạn
 *   - totalApplicants: tổng số ứng viên đã apply vào mọi job của công ty
 *   - totalFollowers: số người theo dõi (cache counter trên Company)
 *   - recentApplications: 5 đơn ứng tuyển GẦN NHẤT (BE query Top 5)
 *   - applicationsByStatus: số đơn gom theo từng trạng thái
 *     (Map status name -> count; LUÔN có đủ key kể cả khi = 0)
 */
export interface CompanyStatsResponse {
  totalJobs: number;
  activeJobs: number;
  totalApplicants: number;
  totalFollowers: number;
  recentApplications: RecentApplication[];
  applicationsByStatus: Record<string, number>;  // 'PENDING' -> n, 'ACCEPTED' -> n, ...
}

/**
 * RecentApplication: 1 item trong CompanyStatsResponse.recentApplications.
 *
 * Đối chiếu CompanyStatsResponse.RecentApplication (BE):
 *   - applicationId: để tap vào mở ApplicantDetail (màn chi tiết đơn — COMPANY)
 *   - jobTitle/employeeName/avatarUrl: thông tin hiển thị nhanh
 *   - appliedAt: thời điểm apply (ISO instant)
 */
export interface RecentApplication {
  applicationId: number;
  jobTitle: string;
  employeeName: string;
  avatarUrl: string | null;
  appliedAt: string;   // ISO instant
}

/**
 * CompanyRatingResponse: Response của GET /api/v1/companies/{companyId}/ratings.
 *
 * Đối chiếu CompanyRatingResponse.java (BE):
 *   - averageRating: điểm trung bình (1-5, làm tròn 1 chữ số; 0 nếu chưa có review)
 *   - totalReviews: tổng số review
 *   - ratingDistribution: Map { 1: n1, 2: n2, 3: n3, 4: n4, 5: n5 }, số review theo từng sao
 *
 * KHÔNG nằm trong CompanyResponse: phải gọi endpoint /ratings riêng.
 */
export interface CompanyRatingResponse {
  averageRating: number;
  totalReviews: number;
  ratingDistribution: Record<string, number>;  // key '1'..'5' → count
}

/**
 * ReviewResponse: Response của GET /api/v1/companies/{companyId}/reviews.
 *
 * Đối chiếu ReviewResponse.java (BE):
 *   - id: mã review
 *   - employeeId/employeeName/avatarUrl: người đánh giá
 *   - rating: số sao (1-5)
 *   - title/content/pros/cons: nội dung đánh giá
 */
export interface ReviewResponse {
  id: number;
  employeeId: number;
  employeeName: string;
  avatarUrl: string | null;
  rating: number;
  title: string | null;
  content: string | null;
  pros: string | null;
  cons: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * CreateReviewRequest: Body cho POST /api/v1/companies/{companyId}/reviews.
 *
 * Đối chiếu CreateReviewRequest.java (BE):
 *   - rating: BẮT BUỘC (1-5)
 *   - title: tuỳ chọn (max 255)
 *   - content: BẮT BUỘC, min 10 ký tự (@NotBlank + @Size(min=10, max=5000))
 *   - pros/cons: tuỳ chọn (max 2000)
 *
 * Mỗi employee chỉ review 1 lần/1 công ty
 */
export interface CreateReviewRequest {
  rating: number;            // 1-5
  title?: string | null;     // max 255
  content: string;           // bắt buộc, min 10 ký tự
  pros?: string | null;      // max 2000
  cons?: string | null;      // max 2000
}

/**
 * UpdateReviewRequest: Body cho PUT /api/v1/reviews/{reviewId}.
 *
 * Đối chiếu UpdateReviewRequest.java (BE):
 *   - Tất cả fields OPTIONAL: BE chỉ cập nhật field != null
 *   - rating: 1-5 (nếu gửi); content: nếu gửi phải >= 10 ký tự
 */
export interface UpdateReviewRequest {
  rating?: number | null;    // 1-5
  title?: string | null;     // max 255
  content?: string | null;   // nếu gửi: min 10 ký tự
  pros?: string | null;      // max 2000
  cons?: string | null;      // max 2000
}

/**
 * UpdateCompanyRequest: Body cho PUT /api/v1/companies/{companyId}
 *
 * Khớp contract BE (UpdateCompanyRequest):
 *   - name (max 255), description (max 5000)
 *   - logoUrl/coverUrl (max 500) — KHÔNG cần gửi khi upload qua multipart
 *   - website (255), companySize (50), industry (100)
 *   - city: enum City (vd: "HA_NOI"): xem constants/cities.ts
 *   - address (500), email (255), phone (20)
 *   - facebookUrl/linkedinUrl/contactPosition (255)
 *
 * BE chỉ cập nhật field KHÁC null (request.name() != null mới set) ->
 * gửi null = giữ nguyên giá trị cũ, gửi '' = xoá/đặt rỗng.
 */
export interface UpdateCompanyRequest {
  name?: string | null;
  description?: string | null;
  logoUrl?: string | null;
  coverUrl?: string | null;
  website?: string | null;
  companySize?: string | null;
  industry?: string | null;
  city?: string | null;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
  facebookUrl?: string | null;
  linkedinUrl?: string | null;
  contactPosition?: string | null;
}

// 6. JOB (Tin tuyển dụng: role COMPANY)

/**
 * PaginatedResult<T> — Format chuẩn cho mọi API phân trang của BE.
 *
 * Đối chiếu với PaginatedResult.java (BE):
 *   - items: danh sách phần tử của trang hiện tại
 *   - page: số trang hiện tại (bắt đầu từ 0)
 *   - pageSize: số phần tử mỗi trang
 *   - totalItems: tổng số phần tử (tất cả các trang)
 *   - totalPages: tổng số trang
 *   - first / last: có phải trang đầu / cuối không
 *   - hasNext / hasPrevious: có trang kế / trang trước không
 *     -> dùng hasNext để biết có nên load thêm khi cuộn tới cuối
 */
export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  first: boolean;
  last: boolean;
  hasNext: boolean;
  hasPrevious: boolean;
}

/**
 * KeysetPage<T> : Format response cho API phân trang KIỂU KEYSET (cursor).
 *
 * Đối chiếu với KeysetPage.java (BE):
 *   - items: danh sách phần tử của trang hiện tại
 *   - nextCursor: MỐC để gọi trang kế (gửi lên param cursor) - null = đã hết
 *   - hasMore: còn dữ liệu phía sau hay không
 *
 * KHÁC với PaginatedResult (offset — có page/totalItems):
 *   keyset KHÔNG có số trang, không đếm tổng, chỉ có "mốc cuối cùng đã đọc".
 *   Muốn load trang kế -> gửi nextCursor của trang hiện tại lên param cursor.
 *   Đổi filter/search -> bỏ cursor (bắt đầu lại từ đầu).
 *
 * Dùng cho: GET /api/v1/jobs/manage (keyset pagination của màn quản lý job).
 */
export interface KeysetPage<T> {
  items: T[];
  nextCursor: string | null;   // null = hết dữ liệu, không load thêm được nữa
  hasMore: boolean;
}

/**
 * JobResponse: Response của API job (đối chiếu JobResponse.java BE).
 *
 * Các field quan trọng để hiển thị trong list:
 *   - title: tiêu đề job
 *   - status: trạng thái - 'ACTIVE' | 'EXPIRED' | 'DRAFT' | 'CLOSED'
 *   - deleted: đã bị xoá mềm chưa
 *   - expired: có hết hạn chưa (BE tính từ expiryDate so với hôm nay)
 *   - salaryMin/salaryMax/salaryCurrency: mức lương
 *   - applyCount: số lượt ứng tuyển (cache counter)
 *   - expiryDate: ngày hết hạn (YYYY-MM-DD)
 *   - seniority/jobType/city/location: thông tin hiển thị phụ
 *
 * LƯU Ý: API GET /api/v1/jobs/company/{companyId} (public) chỉ trả
 * job ACTIVE/EXPIRED - không bao gồm DRAFT/CLOSED. Đây là hành vi
 * hiện có của BE (giống web FE), không phải thiếu sót.
 */
export interface JobResponse {
  id: number;
  companyId: number;
  companyName: string;
  companySlug: string;
  companyLogoUrl: string | null;
  createdBy: number;
  createdByName: string;
  title: string;
  slug: string;
  description: string;
  requirements: string;
  benefits: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  yearsOfExperience: number | null;
  seniority: string;             // 'INTERN' | 'FRESHER' | 'JUNIOR' | ...
  jobType: string;               // 'FULL_TIME' | 'PART_TIME' | ...
  location: string | null;
  city: string | null;           // Enum name (vd: 'HA_NOI')
  skillsRequired: string[];
  expiryDate: string;            // YYYY-MM-DD
  applyCount: number;
  status: string;                // 'ACTIVE' | 'EXPIRED' | 'DRAFT' | 'CLOSED'
  deleted: boolean;
  expired: boolean;
  categoryNames: string[];
  createdAt: string;
  updatedAt: string;
}

/**
 * SavedJobResponse - Response của GET /api/v1/saved-jobs/me (đối chiếu SavedJobResponse.java BE).
 *
 * Danh sách job mà employee đã lưu để xem sau:
 *   - jobId/jobTitle/companyName/...: thông tin tóm tắt job (để render list nhanh)
 *   - savedAt: thời điểm lưu (ISO instant)
 *   - note: ghi chú kèm khi lưu (BE hiện đang luôn null — chưa dùng)
 *   - status/expired: trạng thái job - dùng để hiện banner "Hết hạn"
 *
 * KHÔNG phải JobResponse đầy đủ - muốn xem chi tiết thì gọi
 * GET /api/v1/jobs/{jobId} riêng (navigate JobDetailUser).
 */
export interface SavedJobResponse {
  jobId: number;
  jobTitle: string;
  companyName: string;
  companySlug: string;
  companyLogoUrl: string | null;
  savedAt: string;          // ISO instant (vd: 2026-08-02T10:00:00Z)
  note: string | null;      // Ghi chú kèm khi lưu (BE chưa dùng -> null)
  status: string;           // 'ACTIVE' | 'EXPIRED' | 'DRAFT' | 'CLOSED'
  expired: boolean;         // Job đã hết hạn chưa (BE tính từ expiryDate)
}

/**
 * SaveStatusResponse - Response của GET /api/v1/saved-jobs/jobs/{jobId}/status.
 *
 * Chỉ có 1 field: isSaved = employee hiện tại ĐÃ lưu job này chưa.
 * App dùng nó để hiển thị trạng thái nút bookmark (đã lưu / chưa lưu).
 */
export interface SaveStatusResponse {
  isSaved: boolean;
}

/**
 * NotificationResponse - Một thông báo in-app (bảng notifications).
 *
 * Đối chiếu NotificationResponse.java (BE):
 *   - id: mã thông báo (dùng cho PATCH /api/v1/notifications/{id}/read)
 *   - type: loại thông báo — hiện có 2 loại do BE sinh:
 *       'APPLICATION_NEW'      → chủ công ty nhận khi có ứng viên mới
 *       'APPLICATION_STATUS'   → ứng viên nhận khi công ty đổi trạng thái đơn
 *   - title/content: nội dung hiển thị (BE soạn sẵn, app không tự dựng)
 *   - link: tham chiếu thực thể liên quan — BE lưu JOB ID dạng string
 *     (vd: "12"). App parse ra jobId để mở màn hình tương ứng theo role:
 *       USER    → JobDetailUser (xem chi tiết job + trạng thái đơn)
 *       COMPANY → Applicants (xem danh sách ứng viên của job)
 *   - isRead: đã đọc chưa → false hiện dấu chấm xanh + chữ đậm
 *   - createdAt: thời điểm tạo (ISO instant) — format qua utils/format.ts
 */
export interface NotificationResponse {
  id: number;
  type: string;          // 'APPLICATION_NEW' | 'APPLICATION_STATUS'
  title: string;
  content: string;
  link: string | null;   // jobId dạng string (BE) — null nếu không có
  isRead: boolean;
  createdAt: string;     // ISO instant
}

/**
 * ApplicationStatusResponse - Response của GET /api/v1/applications/jobs/{jobId}/status.
 *
 * Dùng để hiển thị trạng thái nút "Ứng tuyển" trên màn chi tiết job:
 *   - isApplied = false → chưa apply → hiện "Ứng tuyển ngay"
 *   - isApplied = true  → đã apply → hiện "Đã ứng tuyển · <status>"
 *     hoặc nút "Huỷ ứng tuyển" (nếu status = PENDING)
 *
 * applicationId/status/cvUrl = null khi chưa apply.
 * cvUrl: link CV đã đính kèm trong đơn (Cloudinary) - dùng để hiển thị
 * nút Xem / Tải CV trong job detail.
 */
export interface ApplicationStatusResponse {
  isApplied: boolean;
  applicationId: number | null;
  status: string | null;   // 'PENDING' | 'REVIEWING' | 'SHORTLISTED' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'
  cvUrl: string | null;     // Link CV của đơn (Cloudinary) - null nếu chưa apply / không có CV
}

/**
 * ApplicationResponse - Response của GET /api/v1/applications/me (danh sách job đã ứng tuyển).
 *
 * Đối chiếu ApplicationResponse.java (BE):
 *   - Mỗi item = 1 application của user hiện tại + thông tin job/company liên quan
 *   - status: trạng thái xử lý của company (PENDING -> REVIEWING -> ...)
 *   - jobStatus: trạng thái của JOB mà user đã ứng tuyển ('ACTIVE' | 'EXPIRED' | ...)
 *     - KHÁC với `status` (trạng thái đơn) - dùng để hiển thị badge
 *     "Đang tuyển" / "Hết hạn" trên card
 *   - expired: job đã hết hạn theo expiryDate chưa (BE tính so với hôm nay)
 *   - cvUrl: link CV ứng viên đã đính kèm khi apply (nếu có)
 *   - appliedAt: thời điểm ứng tuyển (ISO instant)
 */
export interface ApplicationResponse {
  id: number;              // applicationId
  jobId: number;
  jobTitle: string;
  companyId: number;
  companyName: string;
  companyLogoUrl: string | null;
  employeeId: number;
  coverLetter: string | null;
  cvUrl: string | null;
  status: string;          // 'PENDING' | 'REVIEWING' | 'SHORTLISTED' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'
  appliedAt: string;       // ISO instant
  jobStatus: string;       // 'ACTIVE' | 'EXPIRED' | 'DRAFT' | 'CLOSED' (trạng thái JOB)
  expired: boolean;        // Job đã hết hạn theo expiryDate chưa
}

/**
 * ApplicationSummaryResponse - Item trong danh sách ứng viên của 1 job
 * (GET /api/v1/applications/jobs/{jobId} - role COMPANY).
 *
 * Đối chiếu ApplicationSummaryResponse.java (BE):
 *   - Chỉ gồm thông tin CƠ BẢN để nhận diện ứng viên (list view)
 *   - fullName/avatarUrl/email = null nếu ứng viên để profile PRIVATE (isPublic=false)
 *     -> app phải hiển thị "Ẩn thông tin" thay vì dữ liệu thật
 *   - cvUrl: link CV trong đơn -> COMPANY xem được trực tiếp (không phụ thuộc profile)
 */
export interface ApplicationSummaryResponse {
  id: number;                       // applicationId
  status: string;                   // 'PENDING' | 'REVIEWING' | ...
  coverLetter: string | null;
  cvUrl: string | null;             // Link CV đính kèm trong đơn (Cloudinary)
  appliedAt: string;                // ISO instant
  employeeId: number;
  fullName: string | null;          // null nếu profile private
  avatarUrl: string | null;         // null nếu profile private
  email: string | null;             // null nếu profile private
  isPublic: boolean;                // profile ứng viên có public không
}

/**
 * ApplicationDetailResponse: Chi tiết 1 application (GET /api/v1/applications/{applicationId},
 * role COMPANY).
 *
 * Đối chiếu ApplicationDetailResponse.java (BE):
 *   - Đầy đủ hơn ApplicationSummaryResponse: thêm recruiterNote, rejectedReason,
 *     reviewedAt/respondedAt + thông tin employee CHI TIẾT (phone, title, bio, city,
 *     address, skills, experiences, education, mạng xã hội) + job context
 *   - Nếu employee profile private (isPublic=false): các field cá nhân = null
 *   - experiences/education: mảng Map (BE) - app chỉ hiển thị tóm tắt nếu cần
 */
export interface ApplicationDetailResponse {
  // ===== Application =====
  id: number;
  status: string;                   // 'PENDING' | 'REVIEWING' | ...
  coverLetter: string | null;
  cvUrl: string | null;             // Link CV trong đơn (Cloudinary)
  appliedAt: string;                // ISO instant
  recruiterNote: string | null;
  rejectedReason: string | null;
  reviewedAt: string | null;
  respondedAt: string | null;

  // ===== Employee (ẩn nếu private) =====
  employeeId: number;
  fullName: string | null;
  avatarUrl: string | null;
  email: string | null;
  phone: string | null;
  title: string | null;
  bio: string | null;
  city: string | null;
  address: string | null;
  skills: string[] | null;
  experiences: Record<string, unknown>[] | null;
  education: Record<string, unknown>[] | null;
  githubUrl: string | null;
  linkedinUrl: string | null;
  portfolioUrl: string | null;
  isPublic: boolean;

  // ===== Job context =====
  jobId: number;
  jobTitle: string;
  companyId: number;
  companyName: string;
  companyLogoUrl: string | null;
}

/**
 * CreateJobRequest: Body cho POST /api/v1/jobs (đối chiếu CreateJobRequest.java BE).
 *
 * Bắt buộc (@NotNull/@NotBlank): title, description, requirements, seniority,
 * jobType, city, expiryDate. Còn lại tùy chọn (null/undefined = bỏ qua).
 *
 * Lưu ý enum:
 *   - seniority: 'INTERN' | 'FRESHER' | 'JUNIOR' | 'MIDDLE' | 'SENIOR' | 'LEAD' | 'MANAGER'
 *   - jobType: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'REMOTE' | 'HYBRID'
 *   - city: enum name trong City.java (vd: 'HA_NOI') — dùng constants/cities.ts
 *
 * expiryDate: định dạng YYYY-MM-DD (LocalDate): BE từ chối ngày ở quá khứ (EXPIRY_DATE_IN_PAST).
 * skillsRequired/categoryIds: gửi undefined nếu không chọn.
 */
export interface CreateJobRequest {
  title: string;
  description: string;
  requirements: string;
  benefits?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string;      // 'VND' | 'USD' (mặc định VND nếu bỏ)
  yearsOfExperience?: number;
  seniority: string;
  jobType: string;
  location?: string;
  city: string;
  skillsRequired?: string[];
  expiryDate: string;           // YYYY-MM-DD
  categoryIds?: number[];
}

/**
 * UpdateJobRequest: Body cho PUT /api/v1/jobs/{id} (đối chiếu UpdateJobRequest.java BE).
 *
 * Tất cả fields đều OPTIONAL-  BE chỉ cập nhật field KHÁC null
 * (request.title() != null mới set). Đây là form "sửa toàn bộ" (pre-fill
 * hết) nên ta gửi đầy đủ các field đã điền; ô để trống -> gửi '' (BE set
 * thành rỗng = xoá) hoặc null (BE bỏ qua = giữ nguyên).
 *
 * LƯU Ý BE (JobService.updateJob):
 *   - categoryIds != null -> xoá hết JobCategory cũ + tạo lại -> muốn xoá
 *     hết danh mục thì gửi mảng RỖNG [] (không được gửi undefined!)
 *   - skillsRequired != null -> ghi đè → gửi [] nếu muốn xoá hết
 *   - expiryDate != null → phải ở tương lai (EXPIRY_DATE_IN_PAST nếu không)
 *   - title != null → BE tự regenerate slug mới
 */
export interface UpdateJobRequest {
  title?: string;
  description?: string;
  requirements?: string;
  benefits?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string;
  yearsOfExperience?: number;
  seniority?: string;
  jobType?: string;
  location?: string;
  city?: string | null;
  skillsRequired?: string[];
  expiryDate?: string;          // YYYY-MM-DD
  categoryIds?: number[];
}

/**
 * CategoryResponse - Response từ GET /api/v1/categories (public).
 *
 * Đối chiếu CategoryService.CategoryResponse (BE):
 *   - id: mã danh mục (dùng trong CreateJobRequest.categoryIds)
 *   - name: tên hiển thị (vd: 'Backend', 'Frontend', 'DevOps'...)
 *   - slug: slug của danh mục
 *   - description: mô tả (có thể null)
 */
export interface CategoryResponse {
  id: number;
  name: string;
  slug: string;
  description: string | null;
}

// 9️⃣ ATS (Resume Scoring - chấm CV bằng AI)

/**
 * AtsResultDto - Kết quả chấm CV ATS từ POST /api/v1/ats/scan.
 *
 * Đối chiếu AtsResultDto.java (BE):
 *   - overallScore: điểm tổng thể 0-100
 *   - matchedSkills: kỹ năng khớp với JD (bao gồm tương đương ngữ nghĩa)
 *   - missingSkills: kỹ năng JD yêu cầu nhưng CV chưa có
 *   - semanticReasoning: giải thích điểm số bằng tiếng Việt
 *   - tips: mẹo cải thiện CV (mảng string)
 *   - cvTextLength: độ dài text CV đã trích xuất
 *   - provider: 'groq'
 *   - model: 'llama-3.3-70b-versatile'
 *   - cached: true nếu kết quả lấy từ cache Redis (không tốn token)
 */
export interface AtsResultDto {
  overallScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  semanticReasoning: string;
  tips: string[];
  cvTextLength: number;
  provider: string;
  model: string;
  cached: boolean;
}
