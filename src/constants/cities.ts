// =====================================================================
// 📍 DANH SÁCH 63 TỈNH/THÀNH PHỐ VIỆT NAM
// =====================================================================
//  Đồng bộ với City.java bên BE — value PHẢI là enum name (vd: "HA_NOI"),
//  vì BE dùng City.valueOf() để parse từ request JSON.
//  label là tên hiển thị tiếng Việt trên UI.
//
//  Cách dùng:
//    <Text>{getCityLabel(profile.city)}</Text>        // "Hà Nội"
//    CITIES.map(c => ({ label: c.label, value: c.value }))  // cho dropdown
//
//  ⚠️ Nếu BE thêm/sửa tên enum → phải cập nhật file này đồng bộ,
//     nếu không select gửi sai value → BE trả lỗi 400.

export interface CityOption {
  value: string; // Enum name trong City.java (gửi lên API)
  label: string; // Tên hiển thị tiếng Việt
}

export const CITIES: CityOption[] = [
  { value: 'AN_GIANG', label: 'An Giang' },
  { value: 'BA_RIA_VUNG_TAU', label: 'Bà Rịa - Vũng Tàu' },
  { value: 'BAC_LIEU', label: 'Bạc Liêu' },
  { value: 'BAC_GIANG', label: 'Bắc Giang' },
  { value: 'BAC_KAN', label: 'Bắc Kạn' },
  { value: 'BAC_NINH', label: 'Bắc Ninh' },
  { value: 'BEN_TRE', label: 'Bến Tre' },
  { value: 'BINH_DUONG', label: 'Bình Dương' },
  { value: 'BINH_DINH', label: 'Bình Định' },
  { value: 'BINH_PHUOC', label: 'Bình Phước' },
  { value: 'BINH_THUAN', label: 'Bình Thuận' },
  { value: 'CA_MAU', label: 'Cà Mau' },
  { value: 'CAO_BANG', label: 'Cao Bằng' },
  { value: 'CAN_THO', label: 'Cần Thơ' },
  { value: 'DA_NANG', label: 'Đà Nẵng' },
  { value: 'DAK_LAK', label: 'Đắk Lắk' },
  { value: 'DAK_NONG', label: 'Đắk Nông' },
  { value: 'DIEN_BIEN', label: 'Điện Biên' },
  { value: 'DONG_NAI', label: 'Đồng Nai' },
  { value: 'DONG_THAP', label: 'Đồng Tháp' },
  { value: 'GIA_LAI', label: 'Gia Lai' },
  { value: 'HA_GIANG', label: 'Hà Giang' },
  { value: 'HA_NAM', label: 'Hà Nam' },
  { value: 'HA_NOI', label: 'Hà Nội' },
  { value: 'HA_TINH', label: 'Hà Tĩnh' },
  { value: 'HAI_DUONG', label: 'Hải Dương' },
  { value: 'HAI_PHONG', label: 'Hải Phòng' },
  { value: 'HAU_GIANG', label: 'Hậu Giang' },
  { value: 'HOA_BINH', label: 'Hòa Bình' },
  { value: 'HO_CHI_MINH', label: 'Hồ Chí Minh' },
  { value: 'HUNG_YEN', label: 'Hưng Yên' },
  { value: 'KHANH_HOA', label: 'Khánh Hòa' },
  { value: 'KIEN_GIANG', label: 'Kiên Giang' },
  { value: 'KON_TUM', label: 'Kon Tum' },
  { value: 'LAI_CHAU', label: 'Lai Châu' },
  { value: 'LANG_SON', label: 'Lạng Sơn' },
  { value: 'LAO_CAI', label: 'Lào Cai' },
  { value: 'LAM_DONG', label: 'Lâm Đồng' },
  { value: 'LONG_AN', label: 'Long An' },
  { value: 'NAM_DINH', label: 'Nam Định' },
  { value: 'NGHE_AN', label: 'Nghệ An' },
  { value: 'NINH_BINH', label: 'Ninh Bình' },
  { value: 'NINH_THUAN', label: 'Ninh Thuận' },
  { value: 'PHU_THO', label: 'Phú Thọ' },
  { value: 'PHU_YEN', label: 'Phú Yên' },
  { value: 'QUANG_BINH', label: 'Quảng Bình' },
  { value: 'QUANG_NAM', label: 'Quảng Nam' },
  { value: 'QUANG_NGAI', label: 'Quảng Ngãi' },
  { value: 'QUANG_NINH', label: 'Quảng Ninh' },
  { value: 'QUANG_TRI', label: 'Quảng Trị' },
  { value: 'SOC_TRANG', label: 'Sóc Trăng' },
  { value: 'SON_LA', label: 'Sơn La' },
  { value: 'TAY_NINH', label: 'Tây Ninh' },
  { value: 'THAI_BINH', label: 'Thái Bình' },
  { value: 'THAI_NGUYEN', label: 'Thái Nguyên' },
  { value: 'THANH_HOA', label: 'Thanh Hóa' },
  { value: 'THUA_THIEN_HUE', label: 'Thừa Thiên Huế' },
  { value: 'TIEN_GIANG', label: 'Tiền Giang' },
  { value: 'TRA_VINH', label: 'Trà Vinh' },
  { value: 'TUYEN_QUANG', label: 'Tuyên Quang' },
  { value: 'VINH_LONG', label: 'Vĩnh Long' },
  { value: 'VINH_PHUC', label: 'Vĩnh Phúc' },
  { value: 'YEN_BAI', label: 'Yên Bái' },
];

/** Lấy tên tiếng Việt của 1 city theo enum value (vd: "HA_NOI" → "Hà Nội"). */
export function getCityLabel(value?: string | null): string {
  if (!value) return 'Chưa cập nhật';
  const found = CITIES.find((c) => c.value === value);
  return found ? found.label : value;
}
