import { Alert } from '@/utils/feedback';
import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, CertificateResponse } from '@/types';
import { getCertificates, deleteCertificate } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

type ManageCertsNav = NativeStackNavigationProp<RootStackParamList, 'ManageCertificates'>;

/**
 * ManageCertificatesScreen — Danh sách + quản lý chứng chỉ.
 *
 * API:
 *   - GET    /api/v1/employees/me/certificates  → load danh sách
 *   - DELETE /api/v1/employees/me/certificates/{id} → xoá (có confirm)
 *   - Thêm/Sửa chuyển sang CertificateFormScreen
 *
 * Refetch mỗi lần focus (useFocusEffect) + dependency route.params.updatedAt
 * → sau khi form thêm/sửa popTo về đây kèm updatedAt, danh sách tự cập nhật.
 */
export default function ManageCertificatesScreen() {
  const navigation = useNavigation<ManageCertsNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'ManageCertificates'>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const compact = isWeb && width < webLayout.tablet;
  const requestId = useRef(0);
  const fetching = useRef(false);
  const deleteLock = useRef(false);
  const focused = useRef(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const back = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace('EmployeeProfile');
  };

  const [certificates, setCertificates] = useState<CertificateResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchCertificates = useCallback(async (isRefresh = false) => {
    if (deleteLock.current) return;
    const id = ++requestId.current;
    fetching.current = true;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const certs = await getCertificates();
      if (id !== requestId.current) return;
      setCertificates(certs);
    } catch (err: any) {
      if (id !== requestId.current) return;
      if ([401, 403, 404].includes(err.response?.status)) setCertificates([]);
      setError(err.response?.data?.message || 'Không thể tải danh sách chứng chỉ');
    } finally {
      if (id === requestId.current) {
        fetching.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // useFocusEffect + dep updatedAt → refetch khi quay về từ CertificateForm
  useFocusEffect(
    React.useCallback(() => {
      focused.current = true;
      void fetchCertificates();
      return () => { focused.current = false; requestId.current += 1; fetching.current = false; };
    }, [fetchCertificates, route.params?.updatedAt]),
  );

  // ---- Xoá chứng chỉ (có xác nhận) ----
  const handleDelete = (cert: CertificateResponse) => {
    if (deleteLock.current || fetching.current) return;
    Alert.alert(
      'Xoá chứng chỉ',
      `Bạn có chắc muốn xoá "${cert.name}"?`,
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Xoá',
          style: 'destructive',
          onPress: async () => {
            if (deleteLock.current || fetching.current || !focused.current) return;
            deleteLock.current = true;
            setDeletingId(cert.id);
            setDeleteError('');
            try {
              await deleteCertificate(cert.id);
              if (!focused.current) return;
              requestId.current += 1;
              // Xoá khỏi state cục bộ (không cần refetch lại cả list)
              setCertificates((prev) => prev.filter((c) => c.id !== cert.id));
            } catch (err: any) {
              if (!focused.current) return;
              const message = err.response?.data?.message || 'Không thể xoá chứng chỉ. Vui lòng thử lại.';
              if ([401, 403].includes(err.response?.status)) {
                requestId.current += 1;
                setCertificates([]);
                setError(message);
              } else if (isWeb) setDeleteError(message);
              else Alert.alert('Lỗi', message);
            } finally {
              deleteLock.current = false;
              setDeletingId(null);
            }
          },
        },
      ],
    );
  };

  // ---- Mở form thêm / sửa ----
  const openForm = (certId?: number) => {
    if (deleteLock.current || fetching.current) return;
    navigation.navigate('CertificateForm', certId != null ? { certId } : undefined);
  };

  const webHeader = (
    <View style={web.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" style={web.action} disabled={deletingId !== null} onPress={back}>
        <Ionicons name="arrow-back" size={24} color="#4F46E5" />
      </TouchableOpacity>
      <Text accessibilityRole="header" style={web.title}>Quản lý chứng chỉ</Text>
      <TouchableOpacity accessibilityRole="button" disabled={loading || refreshing || deletingId !== null}
        style={web.action} onPress={() => fetchCertificates(true)}>
        {loading || refreshing ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={20} color="#4F46E5" />}
        <Text style={web.link}>Làm mới</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" disabled={loading || refreshing || deletingId !== null}
        style={web.add} onPress={() => openForm()}>
        <Ionicons name="add" size={20} color="#fff" />
        <Text style={web.addText}>Thêm chứng chỉ</Text>
      </TouchableOpacity>
    </View>
  );

  // ===== Render: Loading (lần đầu) =====
  if (loading && certificates.length === 0) {
    return (
      <View style={[styles.container, { paddingTop: isWeb ? 0 : insets.top }, isWeb && web.page]}>
        {isWeb ? webHeader : (
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Chứng chỉ</Text>
          <View style={styles.headerBtn} />
        </View>
        )}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // ===== Render: Error (chưa có data) =====
  if (error && certificates.length === 0) {
    return (
      <View style={[styles.container, { paddingTop: isWeb ? 0 : insets.top }, isWeb && web.page]}>
        {isWeb ? webHeader : (
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Chứng chỉ</Text>
          <View style={styles.headerBtn} />
        </View>
        )}
        <View style={styles.loadingContainer}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchCertificates()}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: isWeb ? 0 : insets.top }, isWeb && web.page]}>
      {/* Header */}
      {isWeb ? webHeader : (
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Chứng chỉ</Text>
        <TouchableOpacity
          onPress={() => openForm()}
          style={styles.headerBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="add" size={26} color="#fff" />
        </TouchableOpacity>
      </View>
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.content]}
        showsVerticalScrollIndicator={isWeb}
        refreshControl={isWeb ? undefined : (
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchCertificates(true)} />
        )}
      >
        {isWeb && !!error && (
          <View style={web.errorBox}>
            <Text accessibilityRole="alert" style={web.error}>{error}</Text>
            <TouchableOpacity accessibilityRole="button" disabled={loading || refreshing || deletingId !== null}
              style={web.action} onPress={() => fetchCertificates(true)}><Text style={web.link}>Thử lại</Text></TouchableOpacity>
          </View>
        )}
        {isWeb && !!deleteError && <Text accessibilityRole="alert" style={web.error}>Xóa chưa thành công. {deleteError}</Text>}
        {isWeb && <Text style={web.hint}>{certificates.length} chứng chỉ đang hiển thị. Thêm hoặc sửa để cập nhật thông tin trên hồ sơ.</Text>}
        <View style={wide && web.grid}>
        {certificates.length === 0 ? (
          <View style={[styles.section, isWeb && web.card]}>
            <Text style={styles.emptyPlaceholder}>
              {isWeb ? 'Chưa có chứng chỉ nào. Bấm Thêm chứng chỉ để bắt đầu.' : 'Chưa có chứng chỉ nào. Bấm nút "+" ở góc trên bên phải để thêm!'}
            </Text>
          </View>
        ) : (
          certificates.map((cert, index) => (
            <View key={cert.id ?? index} style={[styles.section, isWeb && web.card, wide && web.gridCard]}>
              <View style={[styles.certHeader, compact && web.column]}>
                <View style={styles.certIcon}>
                  <Ionicons name="ribbon" size={18} color="#4F46E5" />
                </View>
                <View style={styles.certInfo}>
                  <Text style={styles.certName}>{cert.name}</Text>
                  <Text style={styles.certIssuer}>
                    {cert.issuer || 'Chưa có tổ chức cấp'}
                  </Text>
                </View>
                <View style={[styles.actionRow, compact && web.actions]}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Sửa chứng chỉ ${cert.name}`}
                    disabled={deletingId !== null || loading || refreshing}
                    onPress={() => openForm(cert.id)}
                    style={[styles.actionBtn, isWeb && web.action]}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Ionicons name="create-outline" size={20} color="#4F46E5" />
                    {isWeb && <Text style={web.link}>Sửa</Text>}
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Xóa chứng chỉ ${cert.name}`}
                    disabled={deletingId !== null || loading || refreshing}
                    onPress={() => handleDelete(cert)}
                    style={[styles.actionBtn, isWeb && web.action]}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    {deletingId === cert.id ? <ActivityIndicator color="#DC2626" /> : <Ionicons name="trash-outline" size={20} color="#EF4444" />}
                    {isWeb && <Text style={web.deleteText}>{deletingId === cert.id ? 'Đang xóa…' : 'Xóa'}</Text>}
                  </TouchableOpacity>
                </View>
              </View>

              {/* Ngày cấp / hết hạn */}
              <View style={[styles.certDates, isWeb && web.wrap]}>
                <View style={styles.certDateItem}>
                  <Ionicons name="calendar-outline" size={14} color="#9CA3AF" />
                  <Text style={styles.certDateText}>
                    Cấp: {cert.issueDate ? formatDate(cert.issueDate) : 'Không rõ'}
                  </Text>
                </View>
                <View style={styles.certDateItem}>
                  <Ionicons name="time-outline" size={14} color="#9CA3AF" />
                  <Text style={styles.certDateText}>
                    Hết hạn: {cert.expiryDate ? formatDate(cert.expiryDate) : 'Không hết hạn'}
                  </Text>
                </View>
              </View>

              {/* Link credential */}
              {cert.credentialUrl ? (
                <View style={styles.certLinkRow}>
                  <Ionicons name="link-outline" size={14} color="#4F46E5" />
                  {isWeb ? <CredentialLink value={cert.credentialUrl} /> : (
                    <Text style={styles.certLink} numberOfLines={1}>{cert.credentialUrl}</Text>
                  )}
                </View>
              ) : null}
            </View>
          ))
        )}

        </View>
        {/* Bottom spacing với safe area */}
        <View style={{ height: 40 + insets.bottom }} />
      </ScrollView>
    </View>
  );
}

// ============================================================
//  HELPERS
// ============================================================

function CredentialLink({ value }: { value: string }) {
  let href: string | undefined;
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) href = url.href;
  } catch { /* Liên kết không hợp lệ vẫn hiển thị dạng chữ. */ }
  return (
    <Text style={[styles.certLink, web.linkValue]} accessibilityRole={href ? 'link' : undefined}
      onPress={href ? () => { window.open(href, '_blank', 'noopener,noreferrer'); } : undefined}>
      {value}
    </Text>
  );
}

function formatDate(dateStr: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  }
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString('vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return dateStr;
  }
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
    gap: 12,
  },
  errorText: { color: '#EF4444', fontSize: 14, textAlign: 'center', paddingHorizontal: 24 },
  retryButton: {
    marginTop: 8,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: '#fff', fontSize: 14, fontWeight: '600' },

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

  // Certificate card
  certHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  certIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  certInfo: { flex: 1, marginRight: 8 },
  certName: { fontSize: 15, fontWeight: '600', color: '#111827' },
  certIssuer: { fontSize: 13, color: '#6B7280', marginTop: 2 },
  actionRow: { flexDirection: 'row', gap: 4 },
  actionBtn: {
    padding: 6,
  },

  certDates: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  certDateItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  certDateText: { fontSize: 12, color: '#6B7280' },

  certLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
  },
  certLink: { fontSize: 12, color: '#4F46E5', flex: 1 },
});

const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 16, backgroundColor: '#fff' },
  title: { flex: 1, minWidth: 180, fontSize: 22, fontWeight: '700', color: '#17223B' },
  action: { minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  link: { color: '#4F46E5', fontWeight: '600' },
  add: { minHeight: 44, paddingHorizontal: 14, backgroundColor: '#4F46E5', borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  addText: { color: '#fff', fontWeight: '600' },
  content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between' },
  card: { marginHorizontal: 0, marginTop: 0, marginBottom: 16, padding: 20, borderWidth: 1, borderColor: '#E2E8F0', shadowOpacity: 0, elevation: 0 },
  gridCard: { width: '49%' },
  hint: { color: '#64748B', lineHeight: 22, marginBottom: 16 },
  errorBox: { padding: 12, backgroundColor: '#FEF2F2', borderRadius: 12, marginBottom: 16 },
  error: { color: '#B91C1C', lineHeight: 22, padding: 12 },
  wrap: { flexWrap: 'wrap' },
  column: { flexDirection: 'column', alignItems: 'flex-start', gap: 12 },
  actions: { alignSelf: 'flex-end' },
  deleteText: { color: '#DC2626', fontWeight: '600' },
  linkValue: { flexShrink: 1, lineHeight: 21 },
});
