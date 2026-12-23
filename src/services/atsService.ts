import { appendUpload, type UploadFile } from '@/utils/upload';
import api from './api';
import type { ApiResponse, AtsResultDto } from '@/types';

/**
 * POST /api/v1/ats/scan — Chấm CV bằng AI (Groq) — role USER.
 *
 * Gửi file CV PDF/DOCX kèm jobId (lấy JD từ DB) hoặc jdText (tự paste).
 * BE trả về điểm số + kỹ năng khớp/thiếu + gợi ý cải thiện.
 *
 * @param file   File CV (PDF hoặc DOCX) — lấy từ DocumentPicker
 * @param jobId  ID của job cần so sánh (optional — nếu có thì lấy JD từ BE)
 * @param jdText JD tự paste (optional — nếu không có jobId). Max 3000 ký tự.
 * @returns AtsResultDto kết quả chấm
 *
 * @throws 400 ATS_CV_EMPTY — CV không đọc được (ảnh scan)
 * @throws 400 ATS_MISSING_INPUT — thiếu cả jobId và jdText
 * @throws 503 ATS_PROVIDER_ERROR — Groq lỗi/quá tải
 */
export const scanCv = async (
  file: UploadFile,
  jobId?: number,
  jdText?: string,
): Promise<AtsResultDto> => {
  const formData = new FormData();
  appendUpload(formData, file, 'ats');
  if (jobId != null) {
    formData.append('jobId', String(jobId));
  }
  if (jdText) {
    formData.append('jdText', jdText);
  }

  const { data } = await api.post<ApiResponse<AtsResultDto>>(
    '/api/v1/ats/scan',
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      // Timeout dài hơn bình thường vì AI call có thể mất 5-10s
      timeout: 30000,
    },
  );
  return data.data;
};