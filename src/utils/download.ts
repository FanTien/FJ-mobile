// utils/download.ts — Hàm tải file xuống máy, DÙNG CHUNG cho nhiều màn hình:
//   - User tải CV của mình (JobDetailUserScreen)
//   - Company tải CV ứng viên (ApplicantDetailScreen)
import { Alert } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

/**
 * Tải 1 file từ URL về bộ nhớ cache của máy, rồi mở share sheet để người
 * dùng lưu file ra nơi họ muốn (vd: lưu CV PDF vào thiết bị).
 *
 * @param url      Đường dẫn file cần tải (vd: link CV trên Cloudinary)
 * @param fileName Tên file sẽ lưu trong cache (vd: "CV_123.pdf") — chỉ tên,
 *                 KHÔNG kèm đường dẫn
 * @param opts.errorTitle   Tiêu đề Alert báo lỗi (mặc định: "Lỗi")
 * @param opts.successTitle Tiêu đề Alert báo thành công khi máy KHÔNG có
 *                          share sheet (mặc định: "Đã tải xuống")
 */
export async function downloadToDevice(
  url: string,
  fileName: string,
  opts?: { errorTitle?: string; successTitle?: string },
): Promise<void> {
  // cacheDirectory có thể null trên 1 số thiết bị → không có chỗ lưu file tạm
  if (!FileSystem.cacheDirectory) {
    Alert.alert(opts?.errorTitle ?? 'Lỗi', 'Không thể truy cập bộ nhớ thiết bị');
    return;
  }

  try {
    // Nơi lưu file tạm: thư mục cache của app + tên file do caller đặt
    const targetUri = `${FileSystem.cacheDirectory}${fileName}`;
    const result = await FileSystem.downloadAsync(url, targetUri);
    if (result.status !== 200) {
      throw new Error('Download failed');
    }

    // Hầu hết thiết bị (Android/iOS) đều hỗ trợ share sheet → mở ra để người
    // dùng chọn nơi lưu (Downloads, Drive, mail...). Chỉ khi máy KHÔNG hỗ trợ
    // share sheet thì mới rơi vào nhánh else phía dưới.
    if (await Sharing.isAvailableAsync()) {
      // Nếu user đóng sheet giữa chừng thì shareAsync sẽ fail — nhưng file đã
      // tải xong vào cache rồi, nên KHÔNG coi đây là lỗi, chỉ bỏ qua.
      await Sharing.shareAsync(result.uri, {
        mimeType: 'application/pdf',
        dialogTitle: 'Lưu file',
        UTI: 'com.adobe.pdf',
      }).catch(() => {
        // Người dùng huỷ share sheet → bỏ qua, không báo lỗi
      });

      // Dọn file tạm trong cache: dù user đã lưu sang nơi khác hay chỉ đóng
      // sheet, file trong cache không còn cần thiết (tránh tích rác + tránh CV
      // nhạy cảm nằm lại trên máy). idempotent: file không tồn tại cũng không
      // báo lỗi. Lỗi xoá thì bỏ qua — OS tự dọn cache khi cần.
      FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => {});
    } else {
      // Máy không có share sheet → chỉ thông báo file đã tải xong.
      // (File nằm trong cache của app — người dùng có thể vào đó để lấy.)
      Alert.alert(opts?.successTitle ?? 'Đã tải xuống', 'File đã được tải xuống thiết bị');
    }
  } catch {
    // Lỗi mạng, URL hỏng, server trả mã khác 200... → báo lỗi chung
    Alert.alert(opts?.errorTitle ?? 'Lỗi', 'Không thể tải file, vui lòng thử lại');
  }
}

export { openBrowserAsync as openCv } from 'expo-web-browser';
