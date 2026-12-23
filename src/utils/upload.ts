import { Platform } from 'react-native';

export type UploadFile = { uri: string; name: string; type: string; file?: File };
const pdf = 'application/pdf';
const allowed = {
  image: ['image/jpeg', 'image/png', 'image/webp'],
  cv: [pdf],
  ats: [pdf, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};

export function appendUpload(data: FormData, input: UploadFile, kind: keyof typeof allowed) {
  if (Platform.OS !== 'web') {
    const { uri, name, type } = input;
    data.append('file', { uri, name, type } as unknown as Blob);
    return;
  }
  const file = input.file;
  const maxMB = kind === 'cv' ? 5 : 10;
  if (!file?.size) throw new Error('Tệp trống hoặc không đọc được. Vui lòng chọn lại.');
  if (file.size > maxMB * 1024 * 1024) throw new Error(`Tệp vượt quá ${maxMB} MB.`);
  if (!allowed[kind].includes(file.type)) {
    throw new Error(kind === 'image' ? 'Vui lòng chọn ảnh JPG, PNG hoặc WebP.'
      : kind === 'cv' ? 'CV phải là PDF.' : 'Vui lòng chọn PDF hoặc DOCX.');
  }
  data.append('file', file, file.name);
}
