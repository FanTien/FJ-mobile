import api from '@/services/api';
import { Alert } from './feedback';

export async function fetchPdf(url: string) {
  const target = new URL(url, window.location.origin);
  const base = new URL(api.defaults.baseURL || '/', window.location.origin);
  if (target.username || target.password) throw new Error();
  // Các đơn cũ lưu trường url (HTTP) của Cloudinary thay vì secure_url.
  if (target.origin === 'http://res.cloudinary.com') {
    target.protocol = 'https:';
  }
  let blob: Blob;
  if (target.origin === base.origin && target.pathname.startsWith('/api/')) {
    blob = (await api.get<Blob>(target.href, { responseType: 'blob' })).data;
  } else {
    if (target.protocol !== 'https:') throw new Error();
    const res = await fetch(target.href, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error();
    blob = await res.blob();
  }
  if (await blob.slice(0, 5).text() !== '%PDF-') throw new Error();
  return URL.createObjectURL(blob.slice(0, blob.size, 'application/pdf'));
}

export async function openCv(url: string) {
  const tab = window.open('about:blank', '_blank');
  if (!tab) {
    Alert.alert('Không thể mở CV', 'Hãy cho phép cửa sổ bật lên hoặc chọn tải xuống.');
    return;
  }
  tab.opener = null;
  try {
    const src = await fetchPdf(url);
    window.setTimeout(() => URL.revokeObjectURL(src), 60000);
    if (!tab.closed) tab.location.replace(src);
  } catch (error) {
    tab.close();
    throw error;
  }
}

export async function downloadToDevice(url: string, fileName: string, opts?: { errorTitle?: string; successTitle?: string }) {
  try {
    const href = await fetchPdf(url);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 60000);
  } catch {
    Alert.alert(opts?.errorTitle ?? 'Không tải được CV', 'Vui lòng kiểm tra kết nối hoặc liên kết tệp và thử lại.');
  }
}
