import { Alert } from '@/utils/feedback';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, UpdateEmployeeRequest } from '@/types';
import { getMyProfile, updateProfile, uploadAvatar } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

// expo-image-picker: cho phép chọn ảnh từ thư viện hoặc chụp từ camera.
// Được cài qua `npx expo install expo-image-picker` (tương thích Expo 54).
import * as ImagePicker from 'expo-image-picker';

type EditProfileNav = NativeStackNavigationProp<RootStackParamList, 'EditProfile'>;

const GENDERS = [
  { label: 'Nam', value: 'MALE' },
  { label: 'Nữ', value: 'FEMALE' },
  { label: 'Khác', value: 'OTHER' },
];

/**
 * Edit Profile Screen — Cập nhật thông tin cơ bản của Employee profile.
 * PUT /api/v1/employees/me
 */
export default function EditProfileScreen() {
  const navigation = useNavigation<EditProfileNav>();
  const insets = useSafeAreaInsets();

  // Loading state
  const [initialLoading, setInitialLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Avatar state
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null); // URL hiện tại trên server
  const [uploadingAvatar, setUploadingAvatar] = useState(false);   // Cờ đang upload ảnh

  // Form fields — khởi tạo null, sẽ fill từ profile khi load xong
  const [title, setTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [displayDate, setDisplayDate] = useState('');       // Display format: DD/MM/YYYY
  const [gender, setGender] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [bio, setBio] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [cvUrl, setCvUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [isOpenToWork, setIsOpenToWork] = useState(false);

  // Load profile để pre-fill form
  const loadProfile = useCallback(async () => {
    try {
      const profile = await getMyProfile();
      setAvatarUrl(profile.avatarUrl ?? null);
      setTitle(profile.title ?? '');
      setPhone(profile.phone ?? '');
      setDisplayDate(
        profile.dateOfBirth ? convertApiDateToDisplay(profile.dateOfBirth) : '',
      );
      setGender(profile.gender ?? null);
      setCity(profile.city ?? '');
      setAddress(profile.address ?? '');
      setBio(profile.bio ?? '');
      setGithubUrl(profile.githubUrl ?? '');
      setLinkedinUrl(profile.linkedinUrl ?? '');
      setPortfolioUrl(profile.portfolioUrl ?? '');
      setCvUrl(profile.cvUrl ?? '');
      setIsPublic(profile.isPublic ?? true);
      setIsOpenToWork(profile.isOpenToWork ?? false);
    } catch (err: any) {
      Alert.alert('Lỗi', 'Không thể tải thông tin hồ sơ');
      navigation.goBack();
    } finally {
      setInitialLoading(false);
    }
  }, [navigation]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // ============================================================
  // Avatar — chọn ảnh & upload lên server
  // ============================================================

  /**
   * Chọn ảnh từ thư viện hoặc camera rồi upload ngay lên server.
   * Sau khi upload thành công, BE trả về EmployeeResponse mới
   * (có avatarUrl đã cập nhật) → cập nhật lại state để hiển thị.
   */
  const handlePickAvatar = async (source: 'library' | 'camera') => {
    // Lưu avatar hiện tại để restore nếu upload thất bại.
    // Khai báo ngoài try vì catch cần truy cập.
    const previousAvatar = avatarUrl;
    try {
      // --- Xử lý quyền truy cập ---
      if (source === 'camera') {
        // Camera: cần request quyền trước (iOS bắt buộc)
        const camPerm = await ImagePicker.requestCameraPermissionsAsync();
        if (!camPerm.granted) {
          Alert.alert('Lỗi', 'Bạn cần cấp quyền camera để chụp ảnh đại diện');
          return;
        }
      } else {
        // Thư viện: request quyền truy cập ảnh
        const libPerm = Platform.OS === 'web' ? { granted: true } : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!libPerm.granted) {
          Alert.alert('Lỗi', 'Bạn cần cấp quyền truy cập thư viện ảnh');
          return;
        }
      }

      // --- Mở picker ---
      // allowsEditing: cho phép crop ảnh vuông trước khi upload
      // aspect [1,1]: khung crop vuông (phù hợp avatar)
      // quality 0.8: nén ảnh để giảm dung lượng upload
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.8,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.8,
            });

      // User huỷ chọn ảnh → không làm gì
      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];

      // Hiển thị preview local ngay lập tức (trước khi upload xong)
      setAvatarUrl(asset.uri);
      setUploadingAvatar(true);

      // --- Upload lên server ---
      // Object { uri, name, type } là format FormData chuẩn của React Native
      const updated = await uploadAvatar({
        uri: asset.uri,
        file: asset.file,
        name: asset.fileName ?? `avatar-${Date.now()}.jpg`,
        type: asset.mimeType ?? 'image/jpeg',
      });

      // Upload thành công → lấy URL chính thức từ server
      setAvatarUrl(updated.avatarUrl);
    } catch (err: any) {
      // Upload fail → trả về avatar cũ (không giữ preview local chưa được lưu)
      setAvatarUrl(previousAvatar);
      const message =
        err.response?.data?.message || err.message || 'Không thể tải ảnh lên. Vui lòng thử lại.';
      Alert.alert('Lỗi', message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  // Hộp thoại chọn nguồn ảnh (thư viện / camera)
  const showAvatarSourceOptions = () => {
    if (Platform.OS === 'web') return handlePickAvatar('library');
    Alert.alert('Đổi ảnh đại diện', 'Chọn nguồn ảnh:', [
      { text: 'Huỷ', style: 'cancel' },
      {
        text: 'Chụp ảnh',
        onPress: () => handlePickAvatar('camera'),
      },
      {
        text: 'Chọn từ thư viện',
        onPress: () => handlePickAvatar('library'),
      },
    ]);
  };

  // Validate & Save
  const handleSave = async () => {
    // Auto-convert display date → API format trước khi lưu
    const finalDob = displayDate ? convertDisplayToApiDate(displayDate) : null;
    if (displayDate && !finalDob) {
      Alert.alert('Lỗi', 'Ngày sinh không hợp lệ. Vui lòng nhập đủ ngày/tháng/năm.');
      return;
    }

    setSaving(true);

    const request: UpdateEmployeeRequest = {
      title: title.trim() || null,
      phone: phone.trim() || null,
      dateOfBirth: finalDob,
      gender: gender,
      city: city.trim() || null,
      address: address.trim() || null,
      bio: bio.trim() || null,
      githubUrl: githubUrl.trim() || null,
      linkedinUrl: linkedinUrl.trim() || null,
      portfolioUrl: portfolioUrl.trim() || null,
      cvUrl: cvUrl.trim() || null,
      isPublic,
      isOpenToWork,
    };

    try {
      await updateProfile(request);
      // Quay về EmployeeProfileScreen kèm param updatedAt (timestamp) để
      // EmployeeProfileScreen biết data đã đổi → refetch chắc chắn.
      // ⚠️ DÙNG popTo() THAY VÌ navigate(): React Navigation v7 đã đổi hành vi —
      // navigate('EmployeeProfile') khi screen đó ĐÃ nằm trong stack sẽ PUSH
      // thêm 1 instance MỚI (không pop về) → user phải back rất nhiều lần.
      // popTo() = pop về screen đã tồn tại + cập nhật params (đúng ý muốn).
      Alert.alert('Thành công', 'Cập nhật hồ sơ thành công', [
        {
          text: 'OK',
          onPress: () =>
            navigation.popTo('EmployeeProfile', {
              updatedAt: Date.now(),
            }),
        },
      ]);
    } catch (err: any) {
      const message = err.response?.data?.message || 'Có lỗi xảy ra, vui lòng thử lại';
      Alert.alert('Lỗi', message);
    } finally {
      setSaving(false);
    }
  };

  // ===== Render =====
  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Chỉnh sửa hồ sơ</Text>
          <View style={styles.headerBtn} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Ionicons name="close" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Chỉnh sửa hồ sơ</Text>
        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          style={styles.headerBtn}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Ionicons name="checkmark" size={26} color="#fff" />
          )}
        </TouchableOpacity>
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
          {/* ===== Avatar section — đặt ở đầu form ===== */}
          <View style={[styles.section, styles.avatarSection]}>
            {/* Nút bấm để đổi ảnh đại diện (cả ảnh + icon máy ảnh đều click được) */}
            <TouchableOpacity
              style={styles.avatarWrapper}
              onPress={showAvatarSourceOptions}
              disabled={uploadingAvatar}
              activeOpacity={0.8}
            >
              {/* Vòng tròn avatar: nếu có ảnh → hiện ảnh, ngược lại → icon người */}
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Ionicons name="person" size={44} color="#fff" />
                </View>
              )}

              {/* Badge icon camera nhỏ ở góc phải dưới avatar */}
              <View style={styles.avatarBadge}>
                {uploadingAvatar ? (
                  <ActivityIndicator size="small" color="#4F46E5" />
                ) : (
                  <Ionicons name="camera" size={16} color="#4F46E5" />
                )}
              </View>
            </TouchableOpacity>

            <Text style={styles.avatarHint}>
              {uploadingAvatar ? 'Đang tải ảnh lên...' : 'Chạm để đổi ảnh đại diện'}
            </Text>
          </View>

          {/* Thông tin cơ bản */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Thông tin cơ bản</Text>

            <FormField label="Chức danh" icon="briefcase-outline">
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                placeholder="VD: Senior Java Developer"
                placeholderTextColor="#D1D5DB"
              />
            </FormField>

            <FormField label="Số điện thoại" icon="call-outline">
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="VD: 0987654321"
                placeholderTextColor="#D1D5DB"
                keyboardType="phone-pad"
                maxLength={20}
              />
            </FormField>

            <FormField label="Ngày sinh" icon="calendar-outline">
              <DateInput
                value={displayDate}
                onChangeText={setDisplayDate}
              />
            </FormField>

            <FormField label="Giới tính" icon="male-female-outline">
              <View style={styles.genderRow}>
                {GENDERS.map((g) => (
                  <TouchableOpacity
                    key={g.value}
                    style={[
                      styles.genderBtn,
                      gender === g.value && styles.genderBtnActive,
                    ]}
                    onPress={() => setGender(g.value)}
                  >
                    <Text
                      style={[
                        styles.genderText,
                        gender === g.value && styles.genderTextActive,
                      ]}
                    >
                      {g.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </FormField>
          </View>

          {/* Địa chỉ */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Địa chỉ</Text>

            <FormField label="Thành phố" icon="location-outline">
              <TextInput
                style={styles.input}
                value={city}
                onChangeText={setCity}
                placeholder="VD: Hồ Chí Minh"
                placeholderTextColor="#D1D5DB"
              />
            </FormField>

            <FormField label="Địa chỉ" icon="home-outline">
              <TextInput
                style={styles.input}
                value={address}
                onChangeText={setAddress}
                placeholder="VD: 123 Nguyễn Huệ, Quận 1"
                placeholderTextColor="#D1D5DB"
              />
            </FormField>
          </View>

          {/* Giới thiệu */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Giới thiệu</Text>

            <FormField label="Bio / Mô tả bản thân" icon="document-text-outline">
              <TextInput
                style={[styles.input, styles.textArea]}
                value={bio}
                onChangeText={setBio}
                placeholder="Viết một vài dòng giới thiệu về bản thân..."
                placeholderTextColor="#D1D5DB"
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                maxLength={5000}
              />
            </FormField>
          </View>

          {/* Liên kết */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Liên kết</Text>

            <FormField label="GitHub URL" icon="logo-github">
              <TextInput
                style={styles.input}
                value={githubUrl}
                onChangeText={setGithubUrl}
                placeholder="https://github.com/username"
                placeholderTextColor="#D1D5DB"
                keyboardType="url"
                autoCapitalize="none"
              />
            </FormField>

            <FormField label="LinkedIn URL" icon="logo-linkedin">
              <TextInput
                style={styles.input}
                value={linkedinUrl}
                onChangeText={setLinkedinUrl}
                placeholder="https://linkedin.com/in/username"
                placeholderTextColor="#D1D5DB"
                keyboardType="url"
                autoCapitalize="none"
              />
            </FormField>

            <FormField label="Portfolio URL" icon="globe-outline">
              <TextInput
                style={styles.input}
                value={portfolioUrl}
                onChangeText={setPortfolioUrl}
                placeholder="https://portfolio.dev"
                placeholderTextColor="#D1D5DB"
                keyboardType="url"
                autoCapitalize="none"
              />
            </FormField>

            <FormField label="CV URL" icon="document-attach-outline">
              <TextInput
                style={styles.input}
                value={cvUrl}
                onChangeText={setCvUrl}
                placeholder="Link đến CV của bạn"
                placeholderTextColor="#D1D5DB"
                keyboardType="url"
                autoCapitalize="none"
              />
            </FormField>
          </View>

          {/* Cài đặt */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Cài đặt</Text>

            <ToggleRow
              icon="eye-outline"
              label="Hồ sơ công khai"
              description="Cho phép nhà tuyển dụng tìm thấy hồ sơ của bạn"
              value={isPublic}
              onValueChange={setIsPublic}
            />

            <View style={styles.toggleDivider} />

            <ToggleRow
              icon="briefcase-outline"
              label="Sẵn sàng làm việc"
              description="Hiển thị trạng thái sẵn sàng nhận việc trên hồ sơ"
              value={isOpenToWork}
              onValueChange={setIsOpenToWork}
            />
          </View>

          {/* Bottom spacing với safe area */}
          <View style={{ height: 40 + insets.bottom }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ============================================================
//  DATE INPUT — Masked input DD/MM/YYYY
// ============================================================

/**
 * DateInput — Ô nhập ngày sinh có mask DD/MM/YYYY.
 * - Chỉ cho nhập số
 * - Tự động thêm '/' sau 2 và 4 ký tự
 * - Xoá đúng: backspace ở '/' sẽ xoá luôn cả dấu
 * - Hiển thị placeholder mờ: DD/MM/YYYY
 */
function DateInput({
  value,
  onChangeText,
}: {
  value: string;
  onChangeText: (text: string) => void;
}) {
  const handleChange = (text: string) => {
    // Chỉ giữ lại số, tự động chèn '/' sau 2 và 4 ký tự
    const digits = text.replace(/\D/g, '');
    let formatted = '';
    for (let i = 0; i < digits.length && i < 8; i++) {
      if (i === 2 || i === 4) formatted += '/';
      formatted += digits[i];
    }
    onChangeText(formatted);
  };

  return (
    <TextInput
      style={styles.dateInput}
      value={value}
      onChangeText={handleChange}
      placeholder="DD / MM / YYYY"
      placeholderTextColor="#D1D5DB"
      keyboardType="number-pad"
      maxLength={10}
    />
  );
}

// ============================================================
//  DATE CONVERSION HELPERS
// ============================================================

/**
 * Chuyển YYYY-MM-DD (API) → DD/MM/YYYY (hiển thị)
 */
function convertApiDateToDisplay(apiDate: string): string {
  if (!apiDate) return '';
  const parts = apiDate.split('-');
  if (parts.length !== 3) return apiDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Chuyển DD/MM/YYYY (hiển thị) → YYYY-MM-DD (API)
 * Trả về null nếu chưa nhập đủ
 */
function convertDisplayToApiDate(display: string): string | null {
  if (display.length < 10) return null;
  const parts = display.split('/');
  if (parts.length !== 3) return null;
  const [dd, mm, yyyy] = parts;
  if (dd.length !== 2 || mm.length !== 2 || yyyy.length !== 4) return null;
  return `${yyyy}-${mm}-${dd}`;
}

// ============================================================
//  HELPER COMPONENTS
// ============================================================

/** Form field wrapper — icon + label + children */
function FormField({
  label,
  icon,
  children,
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  children: React.ReactNode;
}) {
  return (
    <View style={styles.fieldContainer}>
      <View style={styles.fieldLabelRow}>
        <Ionicons name={icon} size={16} color="#6B7280" />
        <Text style={styles.fieldLabel}>{label}</Text>
      </View>
      {children}
    </View>
  );
}

/** Toggle row — Switch với label + description */
function ToggleRow({
  icon,
  label,
  description,
  value,
  onValueChange,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  description: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleLeft}>
        <View style={styles.toggleIconContainer}>
          <Ionicons name={icon} size={18} color="#4F46E5" />
        </View>
        <View style={styles.toggleInfo}>
          <Text style={styles.toggleLabel}>{label}</Text>
          <Text style={styles.toggleDesc}>{description}</Text>
        </View>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: '#E5E7EB', true: '#C7D2FE' }}
        thumbColor={value ? '#4F46E5' : '#9CA3AF'}
        ios_backgroundColor="#E5E7EB"
      />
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },

  scrollView: { flex: 1 },
  scrollContent: { paddingTop: 8, paddingBottom: 40 },

  // Avatar section
  avatarSection: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  avatarWrapper: {
    width: 96,
    height: 96,
  },
  avatarImage: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#EEF2FF',
  },
  avatarPlaceholder: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#E5E7EB',
  },
  avatarHint: {
    marginTop: 12,
    fontSize: 13,
    color: '#6B7280',
  },

  // Section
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
    marginBottom: 16,
  },

  // Field
  fieldContainer: {
    marginBottom: 16,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  input: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
  },
  textArea: {
    minHeight: 100,
    paddingTop: 12,
  },

  // Date input
  dateInput: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },

  // Gender selector
  genderRow: {
    flexDirection: 'row',
    gap: 10,
  },
  genderBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
  },
  genderBtnActive: {
    borderColor: '#4F46E5',
    backgroundColor: '#EEF2FF',
  },
  genderText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#6B7280',
  },
  genderTextActive: {
    color: '#4F46E5',
    fontWeight: '700',
  },

  // Toggle
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  toggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  toggleIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  toggleInfo: { flex: 1 },
  toggleLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
  },
  toggleDesc: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 2,
  },
  toggleDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 12,
  },
});
