import { Alert } from '@/utils/feedback';
import React, { useState, useEffect, useCallback } from 'react';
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
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, CertificateRequest } from '@/types';
import {
  getCertificates,
  addCertificate,
  updateCertificate,
} from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

type CertificateFormNav = NativeStackNavigationProp<RootStackParamList, 'CertificateForm'>;

/**
 * CertificateFormScreen — Thêm mới hoặc sửa 1 chứng chỉ.
 *
 * 2 chế độ (phân biệt qua route param `certId`):
 *   - KHÔNG có certId → Thêm mới: POST /api/v1/employees/me/certificates
 *   - CÓ certId       → Sửa: PUT /api/v1/employees/me/certificates/{certId}
 *
 * Contract BE (CertificateRequest):
 *   - name: BẮT BUỘC (@NotBlank, max 255)
 *   - issuer / issueDate / expiryDate / credentialUrl: tùy chọn
 */
export default function CertificateFormScreen() {
  const navigation = useNavigation<CertificateFormNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'CertificateForm'>>();
  const insets = useSafeAreaInsets();

  const certId = route.params?.certId; // undefined = thêm mới
  const isEdit = certId != null;

  // ---- State ----
  const [initialLoading, setInitialLoading] = useState(isEdit); // Sửa thì cần load data cũ
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [issuer, setIssuer] = useState('');
  const [issueDate, setIssueDate] = useState('');   // display DD/MM/YYYY
  const [expiryDate, setExpiryDate] = useState(''); // display DD/MM/YYYY
  const [credentialUrl, setCredentialUrl] = useState('');

  // ---- Nếu đang sửa → load chứng chỉ cũ để pre-fill ----
  const loadCertificate = useCallback(async () => {
    try {
      const certs = await getCertificates();
      const cert = certs.find((c) => c.id === certId);
      if (!cert) {
        Alert.alert('Lỗi', 'Không tìm thấy chứng chỉ');
        navigation.goBack();
        return;
      }
      setName(cert.name ?? '');
      setIssuer(cert.issuer ?? '');
      setIssueDate(cert.issueDate ? convertApiDateToDisplay(cert.issueDate) : '');
      setExpiryDate(cert.expiryDate ? convertApiDateToDisplay(cert.expiryDate) : '');
      setCredentialUrl(cert.credentialUrl ?? '');
    } catch (err: any) {
      Alert.alert('Lỗi', 'Không thể tải thông tin chứng chỉ');
      navigation.goBack();
    } finally {
      setInitialLoading(false);
    }
  }, [certId, navigation]);

  useEffect(() => {
    if (isEdit) loadCertificate();
    else setInitialLoading(false);
  }, [isEdit, loadCertificate]);

  // ---- Validate + Save ----
  const handleSave = async () => {
    // name bắt buộc (giống @NotBlank của BE)
    if (!name.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập tên chứng chỉ');
      return;
    }

    // Convert ngày display → API (bỏ qua nếu trống)
    const payload: CertificateRequest = {
      name: name.trim(),
      issuer: issuer.trim() || undefined,
      issueDate: issueDate ? (convertDisplayToApiDate(issueDate) ?? undefined) : undefined,
      expiryDate: expiryDate ? (convertDisplayToApiDate(expiryDate) ?? undefined) : undefined,
      credentialUrl: credentialUrl.trim() || undefined,
    };

    // Nếu nhập ngày mà chưa đủ → cảnh báo
    if (issueDate && !payload.issueDate) {
      Alert.alert('Ngày không hợp lệ', 'Vui lòng nhập đủ Ngày cấp (DD/MM/YYYY)');
      return;
    }
    if (expiryDate && !payload.expiryDate) {
      Alert.alert('Ngày không hợp lệ', 'Vui lòng nhập đủ Ngày hết hạn (DD/MM/YYYY)');
      return;
    }
    // expiry >= issue (nếu cả 2 có)
    if (payload.issueDate && payload.expiryDate && payload.expiryDate < payload.issueDate) {
      Alert.alert('Ngày không hợp lệ', 'Ngày hết hạn phải sau Ngày cấp');
      return;
    }

    setSaving(true);
    try {
      if (isEdit && certId != null) {
        await updateCertificate(certId, payload);
      } else {
        await addCertificate(payload);
      }
      // Quay về ManageCertificates kèm updatedAt → refetch danh sách chắc chắn
      // ⚠️ popTo() thay vì navigate(): v7 sẽ PUSH instance mới nếu dùng navigate()
      Alert.alert('Thành công', isEdit ? 'Đã cập nhật chứng chỉ' : 'Đã thêm chứng chỉ', [
        {
          text: 'OK',
          onPress: () =>
            navigation.popTo('ManageCertificates', {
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
          <Text style={styles.headerTitle}>{isEdit ? 'Sửa chứng chỉ' : 'Thêm chứng chỉ'}</Text>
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
        <Text style={styles.headerTitle}>{isEdit ? 'Sửa chứng chỉ' : 'Thêm chứng chỉ'}</Text>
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
          <View style={styles.section}>
            <FormField label="Tên chứng chỉ *" icon="ribbon-outline">
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="VD: AWS Certified Developer"
                placeholderTextColor="#D1D5DB"
                maxLength={255}
              />
            </FormField>

            <FormField label="Tổ chức cấp" icon="business-outline">
              <TextInput
                style={styles.input}
                value={issuer}
                onChangeText={setIssuer}
                placeholder="VD: Amazon Web Services"
                placeholderTextColor="#D1D5DB"
                maxLength={255}
              />
            </FormField>

            {/* Ngày cấp + hết hạn */}
            <View style={styles.dateRow}>
              <View style={styles.dateCol}>
                <FormField label="Ngày cấp" icon="calendar-outline">
                  <DateInput
                    value={issueDate}
                    onChangeText={setIssueDate}
                  />
                </FormField>
              </View>
              <View style={styles.dateCol}>
                <FormField label="Ngày hết hạn" icon="calendar-outline">
                  <DateInput
                    value={expiryDate}
                    onChangeText={setExpiryDate}
                  />
                </FormField>
              </View>
            </View>

            <FormField label="Link chứng chỉ" icon="link-outline">
              <TextInput
                style={styles.input}
                value={credentialUrl}
                onChangeText={setCredentialUrl}
                placeholder="https://www.credential.net/..."
                placeholderTextColor="#D1D5DB"
                keyboardType="url"
                autoCapitalize="none"
                maxLength={500}
              />
            </FormField>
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
 * DateInput — Ô nhập ngày có mask DD/MM/YYYY.
 * - Chỉ cho nhập số
 * - Tự động thêm '/' sau 2 và 4 ký tự
 */
function DateInput({
  value,
  onChangeText,
}: {
  value: string;
  onChangeText: (text: string) => void;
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
});
