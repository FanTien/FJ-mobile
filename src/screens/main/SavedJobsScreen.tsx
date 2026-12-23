import { Alert } from '@/utils/feedback';
// =====================================================================
// SavedJobsScreen — Việc làm đã lưu (tab "Đã lưu" — role USER)
// =====================================================================
// Màn hình liệt kê các job mà employee đã lưu để xem sau.
//
// 📡 API dùng (SavedJobController BE):
//   - GET  /api/v1/saved-jobs/me?page&size  → getSavedJobs() (ROLE_USER)
//   - DELETE /api/v1/saved-jobs/jobs/{jobId} → unsaveJob()   (ROLE_USER)
//   - Mở chi tiết job → navigate JobDetailUser (GET /api/v1/jobs/{id})
//
// 🔑 PHÂN TRANG OFFSET: page/size, cuộn tới cuối → load trang kế nếu hasNext.
//
// ⚠️ LƯU Ý ROLE: API chỉ cho USER (employee). Nếu đăng nhập bằng COMPANY
// thì không gọi API — hiển thị thông báo "chỉ người tìm việc mới lưu được".

import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Image,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainTabParamList, RootStackParamList, SavedJobResponse } from '@/types';
import { getSavedJobs, unsaveJob } from '@/services/savedJobService';
import { storage } from '@/services/storage';
import { Ionicons } from '@expo/vector-icons';

// SavedJobsScreen nằm trong Tab (MainTabParamList) nhưng navigate tới màn Stack
// (JobDetailUser) → cần CompositeNavigationProp kết hợp cả 2 navigator.
type SavedNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Saved'>,
  NativeStackNavigationProp<RootStackParamList>
>;

// Badge trạng thái job (USER chỉ thấy Đang tuyển / Hết hạn)
const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  ACTIVE: { label: 'Đang tuyển', bg: '#D1FAE5', text: '#059669' },
  EXPIRED: { label: 'Hết hạn', bg: '#FEE2E2', text: '#DC2626' },
};

/** Định dạng thời gian lưu: ISO instant → dd/MM/yyyy HH:mm (giờ địa phương) */
function formatSavedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function SavedJobsScreen() {
  const navigation = useNavigation<SavedNav>();

  // ---- State: dữ liệu ----
  const [jobs, setJobs] = useState<SavedJobResponse[]>([]);
  const [isEmployee, setIsEmployee] = useState(false);   // role có phải USER?
  const [roleChecked, setRoleChecked] = useState(false);  // đã đọc xong role chưa

  // ---- State: phân trang OFFSET ----
  const pageRef = useRef(0);
  const [hasNext, setHasNext] = useState(false);

  // ---- State: trạng thái UI ----
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [unsavingId, setUnsavingId] = useState<number | null>(null);

  /**
   * fetchPage — Tải 1 trang saved jobs.
   *
   * @param page  Số trang cần tải
   * @param mode  'initial'/'refresh' (thay toàn bộ) | 'append' (thêm vào cuối)
   */
  const fetchPage = useCallback(async (page: number, mode: 'initial' | 'refresh' | 'append') => {
    if (mode === 'append') setLoadingMore(true);
    else if (mode === 'refresh') setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const result = await getSavedJobs({ page, size: 20 });
      setJobs((prev) => (mode === 'append' ? [...prev, ...result.items] : result.items));
      pageRef.current = page;
      setHasNext(result.hasNext);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Không thể tải danh sách việc đã lưu');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, []);

  // ---- Mỗi khi tab được focus: đọc role (1 lần) + load trang đầu ----
  useFocusEffect(
    React.useCallback(() => {
      storage.getUser().then((u) => {
        const emp = u?.roles?.[0]?.name === 'USER';
        setIsEmployee(emp);
        setRoleChecked(true);
        if (emp) {
          fetchPage(0, 'initial');
        } else {
          // Role không phải USER → xoá sạch cả state lẫn mốc phân trang
          // (tránh state cũ sót lại nếu đổi tài khoản giữa chừng)
          setLoading(false);
          setJobs([]);
          pageRef.current = 0;
          setHasNext(false);
        }
      });
    }, [fetchPage]),
  );

  /**
   * handleUnsave — Bỏ lưu 1 job.
   * Xác nhận trước (thao tác xoá), gọi API, xoá khỏi list ngay khi thành công.
   */
  const handleUnsave = (item: SavedJobResponse) => {
    Alert.alert('Bỏ lưu việc làm', `Bạn có chắc muốn bỏ lưu "${item.jobTitle}"?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Bỏ lưu',
        style: 'destructive',
        onPress: async () => {
          setUnsavingId(item.jobId);
          try {
            await unsaveJob(item.jobId);
            setJobs((prev) => prev.filter((j) => j.jobId !== item.jobId));
          } catch (err: any) {
            Alert.alert('Lỗi', err.response?.data?.message || 'Không thể bỏ lưu, vui lòng thử lại');
          } finally {
            setUnsavingId(null);
          }
        },
      },
    ]);
  };

  // ---- Handler: cuộn tới cuối → load trang kế ----
  const handleLoadMore = () => {
    if (!hasNext || loadingMore || loading || refreshing) return;
    fetchPage(pageRef.current + 1, 'append');
  };

  // ---- Render từng job card ----
  const renderJob = ({ item }: { item: SavedJobResponse }) => {
    const statusMeta = STATUS_META[item.status] ?? { label: item.status, bg: '#F3F4F6', text: '#6B7280' };
    return (
      <TouchableOpacity
        style={styles.jobCard}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('JobDetailUser', { jobId: item.jobId })}
      >
        <View style={styles.jobHeader}>
          {/* Logo công ty — ảnh thật nếu có, ngược lại ô chữ cái đầu */}
          {item.companyLogoUrl ? (
            <Image source={{ uri: item.companyLogoUrl }} style={styles.logoImage} />
          ) : (
            <View style={styles.logoWrap}>
              <Text style={styles.logoText} numberOfLines={1}>
                {item.companyName?.[0] ?? '?'}
              </Text>
            </View>
          )}
          <View style={styles.jobHeaderInfo}>
            <Text style={styles.jobTitle} numberOfLines={2}>{item.jobTitle}</Text>
            <Text style={styles.companyName} numberOfLines={1}>{item.companyName}</Text>
          </View>

          {/* Nút bỏ lưu — bookmark đậm (đã lưu) → tap để unsave */}
          <TouchableOpacity
            style={styles.unsaveButton}
            onPress={() => handleUnsave(item)}
            disabled={unsavingId === item.jobId}
            hitSlop={8}
          >
            {unsavingId === item.jobId ? (
              <ActivityIndicator size="small" color="#EF4444" />
            ) : (
              <Ionicons name="bookmark" size={20} color="#4F46E5" />
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.jobFooter}>
          <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
            <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{statusMeta.label}</Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons name="time-outline" size={13} color="#9CA3AF" />
            <Text style={styles.metaText}>Lưu lúc {formatSavedAt(item.savedAt)}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* ===== Header ===== */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Việc làm đã lưu</Text>
      </View>

      {/* ===== Body ===== */}
      {!roleChecked || (roleChecked && isEmployee && loading) ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : !isEmployee ? (
        // COMPANY đăng nhập → không có quyền lưu job
        <View style={styles.centerBox}>
          <Ionicons name="briefcase-outline" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>Chỉ tài khoản người tìm việc mới lưu được</Text>
          <Text style={styles.emptySubtext}>
            Đăng nhập bằng tài khoản ứng viên để lưu việc làm và xem lại sau.
          </Text>
        </View>
      ) : error && jobs.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchPage(0, 'initial')}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : jobs.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="bookmarks-outline" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>Chưa có việc làm nào được lưu</Text>
          <Text style={styles.emptySubtext}>
            Tìm việc làm phù hợp và bấm nút "Lưu tin" để xem lại sau.
          </Text>
        </View>
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={(item) => String(item.jobId)}
          renderItem={renderJob}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchPage(0, 'refresh')}
              colors={['#4F46E5']}
              tintColor="#4F46E5"
            />
          }
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={styles.footerLoader} color="#4F46E5" />
            ) : !hasNext && jobs.length > 0 ? (
              <Text style={styles.endText}>Đã hiển thị toàn bộ việc làm đã lưu</Text>
            ) : null
          }
        />
      )}
    </View>
  );
}

// ============================================================
//  STYLES
// ============================================================

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  header: {
    paddingTop: 16,
    paddingHorizontal: 24,
    paddingBottom: 20,
    backgroundColor: '#4F46E5',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#fff',
  },

  // List
  listContent: { padding: 16, paddingBottom: 32 },
  jobCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  jobHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoImage: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
  },
  logoText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  jobHeaderInfo: { flex: 1 },
  jobTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },
  companyName: { fontSize: 13, color: '#6B7280', marginTop: 3 },
  unsaveButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
  },

  jobFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, color: '#9CA3AF' },

  // Trạng thái UI
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  errorText: { color: '#EF4444', fontSize: 14, textAlign: 'center' },
  retryButton: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  emptyTitle: { fontSize: 18, fontWeight: '600', color: '#374151', marginTop: 16 },
  emptySubtext: { fontSize: 14, color: '#9CA3AF', textAlign: 'center' },

  footerLoader: { marginVertical: 16 },
  endText: {
    textAlign: 'center',
    color: '#9CA3AF',
    fontSize: 13,
    marginVertical: 16,
  },
});
