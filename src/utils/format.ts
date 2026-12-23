// ============================================================================
//  utils/format.ts — Các hàm định dạng hiển thị DÙNG CHUNG
// ============================================================================
//  Trước đây formatSalary / salaryRange bị copy-paste ở 5 màn hình khác nhau
//  với hành vi KHÔNG nhất quán:
//    - Màn list (Search/JobManage/CompanyDetailUser): null → '' (trống)
//    - Màn detail (JobDetail/JobDetailUser):           null → 'Thoả thuận'

import type { JobResponse } from '@/types';

/**
 * formatSalary — Định dạng 1 số tiền lương (VND) theo triệu đồng.
 *
 * @param val Số tiền (đơn vị: VND), có thể null/undefined khi job không công bố lương
 * @returns Chuỗi hiển thị:
 *   - null / undefined / 0 → 'Thoả thuận'
 *   - ≥ 1.000.000          → '10tr', '30tr' (bỏ phần lẻ)
 *   - < 1.000.000          → số nguyên có dấu phân cách theo locale vi-VN
 */
export function formatSalary(val: number | null | undefined): string {
  if (!val) return 'Thoả thuận';
  const millions = val / 1_000_000;
  return millions >= 1 ? `${millions.toFixed(0)}tr` : val.toLocaleString('vi-VN');
}

/**
 * salaryRange — Chuỗi lương hoàn chỉnh cho 1 job: "10tr - 30tr VND".
 *
 * @param job Job cần hiển thị lương (có thể null khi chưa load xong)
 * @returns Chuỗi hiển thị:
 *   - job null                       → '' (chưa có dữ liệu)
 *   - cả 2 mức đều null/undefined    → 'Thoả thuận'
 *   - có ít nhất 1 mức lương         → "10tr - 30tr VND" (đơn vị mặc định VND)
 */
export function salaryRange(job: JobResponse | null): string {
  if (!job) return '';
  if (job.salaryMin == null && job.salaryMax == null) return 'Thoả thuận';
  const min = formatSalary(job.salaryMin);
  const max = formatSalary(job.salaryMax);
  return `${min} - ${max} ${job.salaryCurrency ?? 'VND'}`.trim();
}

/**
 * formatAppliedAt — Định dạng thời điểm ứng tuyển: ISO instant → dd/MM/yyyy HH:mm
 * (theo giờ địa phương của thiết bị).
 *
 * @param iso Chuỗi ISO instant (vd: 2026-08-02T10:00:00Z)
 * @returns Chuỗi "dd/MM/yyyy HH:mm" — chuỗi rỗng nếu ngày không hợp lệ.
 *
 * Dùng chung ở các màn list ứng tuyển / ứng viên:
 *   - MyApplicationsScreen (USER xem job đã ứng tuyển)
 *   - ApplicantsScreen (COMPANY xem danh sách ứng viên)
 */
export function formatAppliedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${pad(d.getFullYear())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * formatNotificationTime — Thời gian tương đối cho thông báo (ISO instant → "vừa xong").
 *
 * Quy tắc hiển thị (gần giống Facebook/Zalo):
 *   - < 1 phút            → 'Vừa xong'
 *   - < 60 phút           → 'X phút trước'
 *   - < 24 giờ            → 'X giờ trước'
 *   - < 7 ngày            → 'X ngày trước'
 *   - còn lại             → 'dd/MM/yyyy' (quá cũ, không cần chi tiết)
 *
 * @param iso Chuỗi ISO instant (vd: 2026-08-02T10:00:00Z)
 * @returns Chuỗi thời gian tương đối — rỗng nếu ngày không hợp lệ.
 *
 * Dùng cho NotificationScreen (hiển thị thời gian nhận thông báo).
 */
export function formatNotificationTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';

  const diffMs = Date.now() - d.getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ngày trước`;

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}
