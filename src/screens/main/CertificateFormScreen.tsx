import { Alert } from '@/utils/feedback';
import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  useWindowDimensions,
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

import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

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
  const route = useRoute<RouteProp<RootStackParamList, 'CertificateForm'>>();
  const certId = route.params?.certId;
  return <CertificateContent key={certId ?? 'new'} certId={certId} />;
}

function CertificateContent({ certId }: { certId?: number }) {
  const navigation = useNavigation<CertificateFormNav>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const compact = isWeb && width < webLayout.tablet;
  const requestId = useRef(0);
  const saveLock = useRef(false);
  const completed = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const back = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace('ManageCertificates');
  };
  const showError = (title: string, message: string) => {
    if (isWeb) {
      setError(message);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    } else Alert.alert(title, message);
  };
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
    if (certId == null) return;
    const id = ++requestId.current;
    setInitialLoading(true);
    setLoadError('');
    try {
      const certs = await getCertificates();
      if (id !== requestId.current) return;
      const cert = certs.find((c) => c.id === certId);
      if (!cert) {
        if (isWeb) setLoadError('Chứng chỉ không còn tồn tại hoặc bạn không có quyền xem.');
        else {
          Alert.alert('Lỗi', 'Không tìm thấy chứng chỉ');
          navigation.goBack();
        }
        return;
      }
      setName(cert.name ?? '');
      setIssuer(cert.issuer ?? '');
      setIssueDate(cert.issueDate ? convertApiDateToDisplay(cert.issueDate) : '');
      setExpiryDate(cert.expiryDate ? convertApiDateToDisplay(cert.expiryDate) : '');
      setCredentialUrl(cert.credentialUrl ?? '');
    } catch (err: any) {
      if (id !== requestId.current) return;
      if (isWeb) setLoadError(err.response?.data?.message || 'Không thể tải thông tin chứng chỉ.');
      else {
        Alert.alert('Lỗi', 'Không thể tải thông tin chứng chỉ');
        navigation.goBack();
      }
    } finally {
      if (id === requestId.current) setInitialLoading(false);
    }
  }, [certId, navigation]);

  useEffect(() => {
    if (isEdit) void loadCertificate();
    else setInitialLoading(false);
    return () => { requestId.current += 1; };
  }, [isEdit, loadCertificate]);

  // ---- Validate + Save ----
  const handleSave = async () => {
    if (saveLock.current || initialLoading || loadError) return;
    setError('');
    // name bắt buộc (giống @NotBlank của BE)
    if (!name.trim()) {
      showError('Thiếu thông tin', 'Vui lòng nhập tên chứng chỉ');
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
      showError('Ngày không hợp lệ', 'Vui lòng nhập ngày cấp có thật theo DD/MM/YYYY.');
      return;
    }
    if (expiryDate && !payload.expiryDate) {
      showError('Ngày không hợp lệ', 'Vui lòng nhập ngày hết hạn có thật theo DD/MM/YYYY.');
      return;
    }
    // expiry >= issue (nếu cả 2 có)
    if (payload.issueDate && payload.expiryDate && payload.expiryDate < payload.issueDate) {
      showError('Ngày không hợp lệ', 'Ngày hết hạn phải bằng hoặc sau ngày cấp.');
      return;
    }

    if (isWeb && credentialUrl.trim()) {
      try {
        const url = new URL(credentialUrl.trim());
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error();
      } catch {
        showError('Liên kết chưa hợp lệ', 'Liên kết chứng chỉ cần bắt đầu bằng http:// hoặc https:// và có địa chỉ hợp lệ.');
        return;
      }
    }
    saveLock.current = true;
    setSaving(true);
    try {
      if (isEdit && certId != null) {
        await updateCertificate(certId, payload);
      } else {
        await addCertificate(payload);
      }
      completed.current = true;
      if (isWeb) {
        navigation.popTo('ManageCertificates', { updatedAt: Date.now() });
        return;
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
      showError('Lỗi', message);
    } finally {
      if (!completed.current) saveLock.current = false;
      setSaving(false);
    }
  };

  const webHeader = (
    <View style={web.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" disabled={saving} style={web.action} onPress={back}>
        <Ionicons name="arrow-back" size={24} color="#4F46E5" />
      </TouchableOpacity>
      <Text accessibilityRole="header" style={web.title}>{isEdit ? 'Sửa chứng chỉ' : 'Thêm chứng chỉ'}</Text>
      <TouchableOpacity accessibilityRole="button" disabled={saving || initialLoading || !!loadError}
        style={[web.save, (saving || initialLoading || !!loadError) && web.disabled]} onPress={handleSave}>
        {saving && <ActivityIndicator color="#fff" />}
        <Text style={web.saveText}>{saving ? 'Đang lưu…' : 'Lưu chứng chỉ'}</Text>
      </TouchableOpacity>
    </View>
  );

  // ===== Render: Loading =====
  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: isWeb ? 0 : insets.top }, isWeb && web.page]}>
        {isWeb ? webHeader : (
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{isEdit ? 'Sửa chứng chỉ' : 'Thêm chứng chỉ'}</Text>
          <View style={styles.headerBtn} />
        </View>
        )}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  if (isWeb && loadError) return (
    <View style={[styles.container, web.page]}>
      {webHeader}
      <View style={styles.loadingContainer}>
        <Text accessibilityRole="alert" style={web.error}>{loadError}</Text>
        <TouchableOpacity accessibilityRole="button" style={web.action} onPress={() => void loadCertificate()}>
          <Text style={web.link}>Thử lại</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: isWeb ? 0 : insets.top }, isWeb && web.page]}>
      {/* Header */}
      {isWeb ? webHeader : (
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
      )}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, isWeb && web.content]}
          showsVerticalScrollIndicator={isWeb}
          keyboardShouldPersistTaps="handled"
        >
          {isWeb && !!error && <Text accessibilityRole="alert" style={web.error}>{error}</Text>}
          <View style={wide && web.columns}>
          {isWeb && <View style={[web.summary, wide && web.side]}>
            <Ionicons name="ribbon-outline" size={32} color="#4F46E5" />
            <Text style={web.summaryTitle}>{isEdit ? 'Cập nhật thông tin chứng chỉ' : 'Bổ sung chứng chỉ vào hồ sơ'}</Text>
            <Text style={web.hint}>Tên chứng chỉ là bắt buộc. Tổ chức cấp, ngày và liên kết xác thực có thể để trống.</Text>
            <Text style={web.hint}>Để trống ngày hết hạn nếu chứng chỉ không có thời hạn.</Text>
          </View>}
          <View style={[styles.section, isWeb && web.section, wide && web.main]}>
            <FormField label="Tên chứng chỉ *" icon="ribbon-outline">
              <TextInput
                style={styles.input}
                accessibilityLabel="Tên chứng chỉ"
                editable={!saving}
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
                accessibilityLabel="Tổ chức cấp"
                editable={!saving}
                value={issuer}
                onChangeText={setIssuer}
                placeholder="VD: Amazon Web Services"
                placeholderTextColor="#D1D5DB"
                maxLength={255}
              />
            </FormField>

            {/* Ngày cấp + hết hạn */}
            <View style={[styles.dateRow, compact && web.dateColumn]}>
              <View style={styles.dateCol}>
                <FormField label="Ngày cấp" icon="calendar-outline">
                  <DateInput
                    editable={!saving}
                    label="Ngày cấp, ngày/tháng/năm"
                    value={issueDate}
                    onChangeText={setIssueDate}
                  />
                </FormField>
              </View>
              <View style={styles.dateCol}>
                <FormField label="Ngày hết hạn" icon="calendar-outline">
                  <DateInput
                    editable={!saving}
                    label="Ngày hết hạn, ngày/tháng/năm"
                    value={expiryDate}
                    onChangeText={setExpiryDate}
                  />
                </FormField>
              </View>
            </View>

            <FormField label="Link chứng chỉ" icon="link-outline">
              <TextInput
                style={styles.input}
                accessibilityLabel="Liên kết chứng chỉ"
                editable={!saving}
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
  editable = true,
  label,
}: {
  label?: string;
  editable?: boolean;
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
      accessibilityLabel={label}
      editable={editable}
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
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(display) || Number(yyyy) < 1) return null;
  const date = new Date(0);
  date.setUTCFullYear(Number(yyyy), Number(mm) - 1, Number(dd));
  if (date.getUTCFullYear() !== Number(yyyy) || date.getUTCMonth() !== Number(mm) - 1 ||
      date.getUTCDate() !== Number(dd)) return null;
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

const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 16, backgroundColor: '#fff' },
  title: { flex: 1, minWidth: 170, fontSize: 22, fontWeight: '700', color: '#17223B' },
  action: { minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  save: { minHeight: 44, paddingHorizontal: 16, backgroundColor: '#4F46E5', borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  saveText: { color: '#fff', fontWeight: '600' },
  disabled: { opacity: 0.5 },
  content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  side: { width: 300, minWidth: 0 },
  main: { flex: 1, minWidth: 0 },
  section: { marginHorizontal: 0, marginTop: 0, marginBottom: 16, padding: 20, borderWidth: 1, borderColor: '#E2E8F0', shadowOpacity: 0, elevation: 0 },
  summary: { backgroundColor: '#fff', padding: 20, borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 16 },
  summaryTitle: { fontSize: 18, fontWeight: '700', color: '#17223B', marginTop: 12 },
  hint: { color: '#64748B', lineHeight: 22, marginTop: 12 },
  error: { color: '#B91C1C', lineHeight: 22, padding: 12 },
  link: { color: '#4F46E5', fontWeight: '600' },
  dateColumn: { flexDirection: 'column' },
});
