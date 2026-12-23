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
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, Education } from '@/types';
import { getMyProfile, updateEducation } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

type EditEducationNav = NativeStackNavigationProp<RootStackParamList, 'EditEducation'>;

// Giới hạn số học vấn tối đa
const MAX_EDUCATION = 20;

/**
 * EditEducationScreen — Chỉnh sửa danh sách học vấn.
 *
 * API: PUT /api/v1/employees/me/education
 *   - Body: JSON array các object EducationDto:
 *     { school, degree, major, description, startDate: "YYYY-MM-DD", endDate, isCurrent }
 *   - Ghi đè TOÀN BỘ danh sách
 *
 * Ràng buộc BE (phải validate client-side để tránh lỗi 400):
 *   - startDate bắt buộc
 *   - isCurrent = true → endDate phải null (bỏ)
 *   - isCurrent = false → endDate bắt buộc và endDate >= startDate
 */
export default function EditEducationScreen() {
  const navigation = useNavigation<EditEducationNav>();
  const insets = useSafeAreaInsets();

  // ---- State ----
  const [initialLoading, setInitialLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Danh sách học vấn đang edit (form state riêng để dễ thao tác)
  const [education, setEducation] = useState<EducationForm[]>([]);

  // ---- Load học vấn hiện tại để pre-fill ----
  const loadEducation = useCallback(async () => {
    try {
      const profile = await getMyProfile();
      // Convert Education (API) → EducationForm (form hiển thị DD/MM/YYYY)
      const list = (profile.education ?? []).map((edu) => ({
        school: edu.school ?? '',
        degree: edu.degree ?? '',
        major: edu.major ?? '',
        description: edu.description ?? '',
        startDate: edu.startDate ? convertApiDateToDisplay(edu.startDate) : '',
        endDate: edu.endDate ? convertApiDateToDisplay(edu.endDate) : '',
        isCurrent: edu.isCurrent ?? false,
      }));
      setEducation(list);
    } catch (err: any) {
      Alert.alert('Lỗi', 'Không thể tải danh sách học vấn');
      navigation.goBack();
    } finally {
      setInitialLoading(false);
    }
  }, [navigation]);

  useEffect(() => {
    loadEducation();
  }, [loadEducation]);

  // ---- Update 1 field của 1 học vấn ----
  const updateField = (
    index: number,
    field: keyof EducationForm,
    value: string | boolean,
  ) => {
    setEducation((prev) =>
      prev.map((edu, i) => (i === index ? { ...edu, [field]: value } : edu)),
    );
  };

  // ---- Thêm 1 học vấn trống ----
  const handleAdd = () => {
    if (education.length >= MAX_EDUCATION) {
      Alert.alert('Giới hạn', `Tối đa ${MAX_EDUCATION} học vấn`);
      return;
    }
    setEducation([
      ...education,
      { school: '', degree: '', major: '', description: '', startDate: '', endDate: '', isCurrent: false },
    ]);
  };

  // ---- Xoá 1 học vấn ----
  const handleRemove = (index: number) => {
    setEducation(education.filter((_, i) => i !== index));
  };

  // ---- Validate + Save ----
  const handleSave = async () => {
    // Validate từng học vấn (giống ràng buộc BE)
    for (let i = 0; i < education.length; i++) {
      const edu = education[i];
      const label = `Học vấn ${i + 1}`;

      // startDate bắt buộc
      const startDate = convertDisplayToApiDate(edu.startDate);
      if (!edu.startDate || !startDate) {
        Alert.alert('Thiếu thông tin', `${label}: vui lòng nhập đủ Ngày bắt đầu (DD/MM/YYYY)`);
        return;
      }

      // isCurrent = true → endDate phải trống
      if (edu.isCurrent) {
        continue;
      }

      // isCurrent = false → endDate bắt buộc
      const endDate = convertDisplayToApiDate(edu.endDate);
      if (!edu.endDate || !endDate) {
        Alert.alert('Thiếu thông tin', `${label}: vui lòng nhập Ngày kết thúc (hoặc bật "Đang học đến hiện tại")`);
        return;
      }

      // endDate >= startDate
      if (endDate < startDate) {
        Alert.alert('Ngày không hợp lệ', `${label}: Ngày kết thúc phải sau Ngày bắt đầu`);
        return;
      }
    }

    // Convert form → API payload
    // Lưu ý: gửi `undefined` (không gửi `null`) vì type Education.endDate là `string | undefined`;
    // key undefined bị JSON.stringify bỏ đi → Jackson đọc như null → đúng contract BE
    // (isCurrent = true → endDate phải null).
    const payload: Education[] = education.map((edu) => ({
      school: edu.school.trim() || undefined,
      degree: edu.degree.trim() || undefined,
      major: edu.major.trim() || undefined,
      description: edu.description.trim() || undefined,
      startDate: convertDisplayToApiDate(edu.startDate)!,
      endDate: edu.isCurrent ? undefined : (convertDisplayToApiDate(edu.endDate) ?? undefined),
      isCurrent: edu.isCurrent,
    }));

    setSaving(true);
    try {
      await updateEducation(payload);
      // Quay về EmployeeProfile kèm updatedAt → refetch chắc chắn
      // ⚠️ DÙNG popTo() THAY VÌ navigate(): v7 sẽ PUSH instance mới nếu dùng
      // navigate() khi screen đã có trong stack → user phải back nhiều lần.
      // popTo() = pop về screen đã tồn tại + cập nhật params.
      Alert.alert('Thành công', 'Đã cập nhật học vấn', [
        {
          text: 'OK',
          onPress: () =>
            navigation.popTo('EmployeeProfile', {
              updatedAt: Date.now(),
            }),
        },
      ]);
    } catch (err: any) {
      const message =
        err.response?.data?.message || 'Có lỗi xảy ra, vui lòng thử lại';
      Alert.alert('Lỗi', message);
    } finally {
      setSaving(false);
    }
  };

  // ===== Render: Loading =====
  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Học vấn</Text>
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
        <Text style={styles.headerTitle}>Học vấn</Text>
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
          {/* Danh sách học vấn */}
          {education.length === 0 ? (
            <View style={styles.section}>
              <Text style={styles.emptyPlaceholder}>
                Chưa có thông tin học vấn nào. Bấm "Thêm học vấn" để bắt đầu!
              </Text>
            </View>
          ) : (
            education.map((edu, index) => (
              <View key={index} style={styles.section}>
                {/* Header card: số thứ tự + nút xoá */}
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>Học vấn {index + 1}</Text>
                  <TouchableOpacity
                    onPress={() => handleRemove(index)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="trash-outline" size={20} color="#EF4444" />
                  </TouchableOpacity>
                </View>

                <FormField label="Trường" icon="school-outline">
                  <TextInput
                    style={styles.input}
                    value={edu.school}
                    onChangeText={(t) => updateField(index, 'school', t)}
                    placeholder="VD: Đại học Bách Khoa Hà Nội"
                    placeholderTextColor="#D1D5DB"
                    maxLength={255}
                  />
                </FormField>

                <FormField label="Bằng cấp" icon="ribbon-outline">
                  <TextInput
                    style={styles.input}
                    value={edu.degree}
                    onChangeText={(t) => updateField(index, 'degree', t)}
                    placeholder="VD: Cử nhân, Kỹ sư, Thạc sĩ..."
                    placeholderTextColor="#D1D5DB"
                    maxLength={255}
                  />
                </FormField>

                <FormField label="Chuyên ngành" icon="git-branch-outline">
                  <TextInput
                    style={styles.input}
                    value={edu.major}
                    onChangeText={(t) => updateField(index, 'major', t)}
                    placeholder="VD: Công nghệ thông tin"
                    placeholderTextColor="#D1D5DB"
                    maxLength={255}
                  />
                </FormField>

                {/* Ngày bắt đầu + kết thúc */}
                <View style={styles.dateRow}>
                  <View style={styles.dateCol}>
                    <FormField label="Ngày bắt đầu" icon="calendar-outline">
                      <DateInput
                        value={edu.startDate}
                        onChangeText={(t) => updateField(index, 'startDate', t)}
                      />
                    </FormField>
                  </View>
                  <View style={styles.dateCol}>
                    <FormField label="Ngày kết thúc" icon="calendar-outline">
                      <DateInput
                        value={edu.endDate}
                        onChangeText={(t) => updateField(index, 'endDate', t)}
                        editable={!edu.isCurrent}
                      />
                    </FormField>
                  </View>
                </View>

                {/* Switch đang học đến hiện tại */}
                <View style={styles.currentRow}>
                  <View style={styles.currentInfo}>
                    <Text style={styles.currentLabel}>Đang học đến hiện tại</Text>
                    <Text style={styles.currentDesc}>
                      Bật nếu bạn vẫn đang theo học ở trường này
                    </Text>
                  </View>
                  <Switch
                    value={edu.isCurrent}
                    onValueChange={(val) => updateField(index, 'isCurrent', val)}
                    trackColor={{ false: '#E5E7EB', true: '#C7D2FE' }}
                    thumbColor={edu.isCurrent ? '#4F46E5' : '#9CA3AF'}
                    ios_backgroundColor="#E5E7EB"
                  />
                </View>

                <FormField label="Mô tả" icon="document-text-outline">
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    value={edu.description}
                    onChangeText={(t) => updateField(index, 'description', t)}
                    placeholder="Thành tích, GPA, hoạt động..."
                    placeholderTextColor="#D1D5DB"
                    multiline
                    numberOfLines={3}
                    textAlignVertical="top"
                    maxLength={2000}
                  />
                </FormField>
              </View>
            ))
          )}

          {/* Nút thêm học vấn */}
          <TouchableOpacity
            style={styles.addButton}
            onPress={handleAdd}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={20} color="#4F46E5" />
            <Text style={styles.addButtonText}>Thêm học vấn</Text>
          </TouchableOpacity>

          {/* Bottom spacing với safe area */}
          <View style={{ height: 40 + insets.bottom }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ============================================================
//  TYPES
// ============================================================

/** Form state cho 1 học vấn (ngày hiển thị dạng DD/MM/YYYY) */
interface EducationForm {
  school: string;
  degree: string;
  major: string;
  description: string;
  startDate: string;  // display format DD/MM/YYYY
  endDate: string;    // display format DD/MM/YYYY
  isCurrent: boolean;
}

// ============================================================
//  DATE INPUT — Masked input DD/MM/YYYY
// ============================================================

/**
 * DateInput — Ô nhập ngày có mask DD/MM/YYYY.
 * - Chỉ cho nhập số
 * - Tự động thêm '/' sau 2 và 4 ký tự
 * - editable=false khi isCurrent = true (không cần ngày kết thúc)
 */
function DateInput({
  value,
  onChangeText,
  editable = true,
}: {
  value: string;
  onChangeText: (text: string) => void;
  editable?: boolean;
}) {
  const handleChange = (text: string) => {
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
      style={[styles.dateInput, !editable && styles.dateInputDisabled]}
      value={value}
      onChangeText={handleChange}
      placeholder="DD / MM / YYYY"
      placeholderTextColor="#D1D5DB"
      keyboardType="number-pad"
      maxLength={10}
      editable={editable}
    />
  );
}

// ============================================================
//  DATE CONVERSION HELPERS
// ============================================================

/** Chuyển YYYY-MM-DD (API) → DD/MM/YYYY (hiển thị) */
function convertApiDateToDisplay(apiDate: string): string {
  if (!apiDate) return '';
  const parts = apiDate.split('-');
  if (parts.length !== 3) return apiDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/** Chuyển DD/MM/YYYY (hiển thị) → YYYY-MM-DD (API). Trả về null nếu chưa nhập đủ */
function convertDisplayToApiDate(display: string): string | null {
  if (!display || display.length < 10) return null;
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
  emptyPlaceholder: {
    fontSize: 14,
    color: '#D1D5DB',
    fontStyle: 'italic',
    lineHeight: 20,
  },

  // Card header
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },

  // Field
  fieldContainer: { marginBottom: 14 },
  fieldLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: '#374151' },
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
  textArea: { minHeight: 80, paddingTop: 12 },

  // Date row
  dateRow: { flexDirection: 'row', gap: 10 },
  dateCol: { flex: 1 },
  dateInput: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
    letterSpacing: 2,
    fontVariant: ['tabular-nums'],
  },
  dateInputDisabled: {
    backgroundColor: '#F3F4F6',
    color: '#9CA3AF',
  },

  // Current switch
  currentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    marginBottom: 14,
  },
  currentInfo: { flex: 1, marginRight: 12 },
  currentLabel: { fontSize: 14, fontWeight: '600', color: '#111827' },
  currentDesc: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },

  // Add button
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 16,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#C7D2FE',
    borderStyle: 'dashed',
    backgroundColor: '#EEF2FF',
  },
  addButtonText: { fontSize: 15, fontWeight: '600', color: '#4F46E5' },
});
