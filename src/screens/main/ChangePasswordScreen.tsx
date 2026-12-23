import { Alert } from '@/utils/feedback';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';
import { changePassword } from '@/services/auth';
import { storage } from '@/services/storage';
import { Ionicons } from '@expo/vector-icons';

type ChangePasswordNav = NativeStackNavigationProp<RootStackParamList, 'ChangePassword'>;

/**
 * ChangePasswordScreen — Đổi mật khẩu (yêu cầu ĐÃ ĐĂNG NHẬP).
 *
 * API: POST /api/v1/auth/change-password
 *   - Body: { oldPassword, newPassword } — newPassword ≥ 8 ký tự
 *   - Auth: Bearer token (interceptor api.ts tự gắn)
 *   - Response: APIResponse<Void> — data = null
 *
 * ⚠️ Hành vi BE (đã sửa theo plan 02-fix-change-password):
 *   - oldPassword KHÔNG còn @NotBlank ở DTO → user Google (password = null)
 *     gửi oldPassword rỗng/null vẫn qua validation.
 *   - Service quyết định: user có password (hasPassword = true) mới check
 *     oldPassword khớp; Google user (hasPassword = false) bỏ qua check →
 *     màn hình này thành "ĐẶT mật khẩu lần đầu".
 *   - Sai mật khẩu cũ → INVALID_CREDENTIALS (message "Incorrect email or password")
 *   - Đổi xong → BE force logout các thiết bị KHÁC (giữ thiết bị hiện tại)
 *     → user vẫn đăng nhập, không cần login lại.
 *
 * UX (phụ thuộc user có password cũ hay không — đọc từ storage.hasPassword):
 *   - hasPassword = true  → 3 ô nhập: mật khẩu cũ / mới / nhập lại (ĐỔI mk)
 *   - hasPassword = false → 2 ô nhập: mật khẩu mới / nhập lại (ĐẶT mk lần đầu)
 *   - Validate local: mật khẩu mới ≥ 8 ký tự, khớp với ô nhập lại
 *   - Không được giống mật khẩu cũ (chỉ khi user có mật khẩu cũ)
 *   - Thành công → Alert + quay về màn hình trước
 */
export default function ChangePasswordScreen() {
  const navigation = useNavigation<ChangePasswordNav>();
  const insets = useSafeAreaInsets();

  // ---- State ----
  // hasPassword: user có mật khẩu cũ hay không (Google user = false)
  // - true  → hiện 3 field (đổi mk) + validate mật khẩu cũ
  // - false → hiện 2 field (đặt mk lần đầu), oldPassword gửi rỗng
  // Mặc định true (safety-first: user LOCAL vẫn thấy đủ field) — nếu storage
  // chưa có field này (login từ phiên bản cũ) thì vẫn ổn.
  const [hasPassword, setHasPassword] = useState(true);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // ---- Load hasPassword từ storage khi mở màn hình ----
  useEffect(() => {
    storage.getUser().then((user) => {
      // user?.hasPassword có thể undefined (storage cũ) → giữ mặc định true
      if (user && typeof user.hasPassword === 'boolean') {
        setHasPassword(user.hasPassword);
      }
    });
  }, []);

  // ---- Validate trước khi gọi API ----
  // Trả về chuỗi lỗi (null = hợp lệ). Validate LOCAL trước để đỡ tốn request.
  const validate = (): string | null => {
    // Chỉ bắt buộc mật khẩu cũ khi user CÓ password cũ
    if (hasPassword && !oldPassword.trim()) return 'Vui lòng nhập mật khẩu hiện tại';
    if (!newPassword.trim()) return 'Vui lòng nhập mật khẩu mới';
    if (newPassword.length < 8) return 'Mật khẩu mới phải có ít nhất 8 ký tự';
    if (hasPassword && newPassword === oldPassword) return 'Mật khẩu mới phải khác mật khẩu cũ';
    if (!confirmPassword.trim()) return 'Vui lòng nhập lại mật khẩu mới';
    if (newPassword !== confirmPassword) return 'Mật khẩu nhập lại không khớp';
    return null;
  };

  // ---- Gọi API đổi mật khẩu ----
  const handleSave = async () => {
    // Validate local trước — sai thì báo ngay, không gọi API
    const error = validate();
    if (error) {
      Alert.alert('Lỗi', error);
      return;
    }

    setSaving(true);
    try {
      // Google user (hasPassword = false): gửi oldPassword rỗng — BE bỏ qua check
      await changePassword(hasPassword ? oldPassword.trim() : '', newPassword.trim());

      // Xoá ô nhập phòng trường hợp user quay lại nhập tiếp
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');

      // Đặt xong mk → user giờ CÓ password → cập nhật lại storage.hasPassword = true
      // để lần sau vào màn hình này hiện đủ 3 field (đổi mk bình thường)
      const currentUser = await storage.getUser();
      if (currentUser) {
        await storage.setUser({ ...currentUser, hasPassword: true });
      }

      // Thành công → quay về màn hình trước
      // Dùng popTo/goBack đơn giản vì screen này được push từ Profile
      Alert.alert('Thành công', 'Mật khẩu đã được cập nhật', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (err: any) {
      // Lỗi từ BE: sai mật khẩu cũ (1002 INVALID_CREDENTIALS) hoặc lỗi khác
      const message =
        err.response?.data?.message || 'Có lỗi xảy ra, vui lòng thử lại';
      Alert.alert('Lỗi', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Ionicons name="close" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Đổi mật khẩu</Text>
        <View style={styles.headerBtn} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ===== Form ===== */}
          <View style={styles.section}>
            {/* hasPassword = true → "Thiết lập mật khẩu mới" (đổi mk)
                hasPassword = false → "Đặt mật khẩu" (user Google đặt mk lần đầu) */}
            <Text style={styles.sectionTitle}>
              {hasPassword ? 'Thiết lập mật khẩu mới' : 'Đặt mật khẩu'}
            </Text>
            <Text style={styles.hint}>
              {hasPassword
                ? 'Mật khẩu mới phải có ít nhất 8 ký tự. Sau khi đổi, các thiết bị khác sẽ bị đăng xuất.'
                : 'Bạn đang đăng nhập bằng Google và chưa đặt mật khẩu. Đặt mật khẩu để có thể đăng nhập bằng email/password.'}
            </Text>

            {/* Mật khẩu hiện tại — CHỈ hiện khi user CÓ password cũ */}
            {hasPassword && (
              <>
                <Text style={styles.label}>Mật khẩu hiện tại</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    style={styles.input}
                    value={oldPassword}
                    onChangeText={setOldPassword}
                    placeholder="Nhập mật khẩu hiện tại"
                    placeholderTextColor="#D1D5DB"
                    secureTextEntry={!showOld}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    onPress={() => setShowOld(!showOld)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name={showOld ? 'eye-off-outline' : 'eye-outline'}
                      size={22}
                      color="#9CA3AF"
                    />
                  </TouchableOpacity>
                </View>
              </>
            )}

            {/* Mật khẩu mới */}
            <Text style={styles.label}>Mật khẩu mới</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Ít nhất 8 ký tự"
                placeholderTextColor="#D1D5DB"
                secureTextEntry={!showNew}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.eyeBtn}
                onPress={() => setShowNew(!showNew)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name={showNew ? 'eye-off-outline' : 'eye-outline'}
                  size={22}
                  color="#9CA3AF"
                />
              </TouchableOpacity>
            </View>

            {/* Nhập lại mật khẩu mới */}
            <Text style={styles.label}>Nhập lại mật khẩu mới</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Nhập lại mật khẩu mới"
                placeholderTextColor="#D1D5DB"
                secureTextEntry={!showConfirm}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.eyeBtn}
                onPress={() => setShowConfirm(!showConfirm)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name={showConfirm ? 'eye-off-outline' : 'eye-outline'}
                  size={22}
                  color="#9CA3AF"
                />
              </TouchableOpacity>
            </View>

            {/* Nút lưu */}
            <TouchableOpacity
              style={[styles.saveButton, saving && styles.saveButtonDisabled]}
              onPress={handleSave}
              disabled={saving}
              activeOpacity={0.8}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.saveButtonText}>Đổi mật khẩu</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Bottom spacing với safe area */}
          <View style={{ height: 40 + insets.bottom }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ============================================================
//  STYLES
// ============================================================

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#4F46E5',
  },
  headerBtn: { width: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#fff' },

  scrollView: { flex: 1 },
  scrollContent: { paddingTop: 8, paddingBottom: 40 },

  section: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 16,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 6,
  },
  hint: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 19,
    marginBottom: 16,
  },

  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 6,
    marginTop: 12,
  },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    // paddingRight 44: chừa khoảng cho nút eye (position absolute bên phải)
    // để text nhập không bị chạy dưới icon
    paddingHorizontal: 14,
    paddingRight: 44,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
  },
  eyeBtn: {
    position: 'absolute',
    right: 12,
    padding: 4,
  },

  saveButton: {
    backgroundColor: '#4F46E5',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
});
