import { Alert } from '@/utils/feedback';
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, CertificateResponse } from '@/types';
import { getCertificates, deleteCertificate } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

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

  const [certificates, setCertificates] = useState<CertificateResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchCertificates = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const certs = await getCertificates();
      setCertificates(certs);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Không thể tải danh sách chứng chỉ');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // useFocusEffect + dep updatedAt → refetch khi quay về từ CertificateForm
  useFocusEffect(
    React.useCallback(() => {
      fetchCertificates();
    }, [fetchCertificates, route.params?.updatedAt]),
  );

  // ---- Xoá chứng chỉ (có xác nhận) ----
  const handleDelete = (cert: CertificateResponse) => {
    Alert.alert(
      'Xoá chứng chỉ',
      `Bạn có chắc muốn xoá "${cert.name}"?`,
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Xoá',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteCertificate(cert.id);
              // Xoá khỏi state cục bộ (không cần refetch lại cả list)
              setCertificates((prev) => prev.filter((c) => c.id !== cert.id));
            } catch (err: any) {
              Alert.alert('Lỗi', err.response?.data?.message || 'Không thể xoá chứng chỉ');
            }
          },
        },
      ],
    );
  };

  // ---- Mở form thêm / sửa ----
  const openForm = (certId?: number) => {
    navigation.navigate('CertificateForm', certId != null ? { certId } : undefined);
  };

  // ===== Render: Loading (lần đầu) =====
  if (loading && certificates.length === 0) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Chứng chỉ</Text>
          <View style={styles.headerBtn} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // ===== Render: Error (chưa có data) =====
  if (error && certificates.length === 0) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Chứng chỉ</Text>
          <View style={styles.headerBtn} />
        </View>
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
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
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

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchCertificates(true)} />
        }
      >
        {certificates.length === 0 ? (
          <View style={styles.section}>
            <Text style={styles.emptyPlaceholder}>
              Chưa có chứng chỉ nào. Bấm nút "+" ở góc trên bên phải để thêm!
            </Text>
          </View>
        ) : (
          certificates.map((cert, index) => (
            <View key={cert.id ?? index} style={styles.section}>
              <View style={styles.certHeader}>
                <View style={styles.certIcon}>
                  <Ionicons name="ribbon" size={18} color="#4F46E5" />
                </View>
                <View style={styles.certInfo}>
                  <Text style={styles.certName}>{cert.name}</Text>
                  <Text style={styles.certIssuer}>
                    {cert.issuer || 'Chưa có tổ chức cấp'}
                  </Text>
                </View>
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    onPress={() => openForm(cert.id)}
                    style={styles.actionBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Ionicons name="create-outline" size={20} color="#4F46E5" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDelete(cert)}
                    style={styles.actionBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Ionicons name="trash-outline" size={20} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Ngày cấp / hết hạn */}
              <View style={styles.certDates}>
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
                  <Text style={styles.certLink} numberOfLines={1}>
                    {cert.credentialUrl}
                  </Text>
                </View>
              ) : null}
            </View>
          ))
        )}

        {/* Bottom spacing với safe area */}
        <View style={{ height: 40 + insets.bottom }} />
      </ScrollView>
    </View>
  );
}

// ============================================================
//  HELPERS
// ============================================================

function formatDate(dateStr: string): string {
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
