// =====================================================================
// ApplicantsScreen — Danh sách ứng viên của 1 job (role COMPANY)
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
  ScrollView,
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, ApplicationSummaryResponse } from '@/types';
import { getApplicationsByJob } from '@/services/applicationService';
import { Ionicons } from '@expo/vector-icons';
import { formatAppliedAt } from '@/utils/format';

type ApplicantsNav = NativeStackNavigationProp<RootStackParamList, 'Applicants'>;

// Nhãn + màu cho từng trạng thái đơn ứng tuyển (khớp ApplicationStatus BE)
const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  PENDING:     { label: 'Chờ duyệt', bg: '#FEF3C7', text: '#D97706' },
  REVIEWING:   { label: 'Đang xem xét', bg: '#DBEAFE', text: '#2563EB' },
  SHORTLISTED: { label: 'Lọt danh sách', bg: '#EDE9FE', text: '#7C3AED' },
  ACCEPTED:    { label: 'Đã nhận', bg: '#D1FAE5', text: '#059669' },
  REJECTED:    { label: 'Đã từ chối', bg: '#FEE2E2', text: '#DC2626' },
  CANCELLED:   { label: 'Đã huỷ', bg: '#F3F4F6', text: '#6B7280' },
};

// Bộ lọc theo trạng thái đơn — value gửi lên param status của BE
// (null = Tất cả, không gửi param). BE lọc ở DB nên đúng với phân trang.
const STATUS_FILTERS: { label: string; value: string | null }[] = [
  { label: 'Tất cả', value: null },
  { label: 'Chờ duyệt', value: 'PENDING' },
  { label: 'Đang xem', value: 'REVIEWING' },
  { label: 'Lọt DS', value: 'SHORTLISTED' },
  { label: 'Đã nhận', value: 'ACCEPTED' },
  { label: 'Từ chối', value: 'REJECTED' },
];

export default function ApplicantsScreen() {
  const navigation = useNavigation<ApplicantsNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'Applicants'>>();
  const { jobId } = route.params;

  // ---- State: dữ liệu + filter ----
  const [applicants, setApplicants] = useState<ApplicationSummaryResponse[]>([]);
  // null = Tất cả | 'PENDING' | 'REVIEWING' | ... (lọc theo trạng thái ĐƠN)
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  // Ref đồng bộ với statusFilter — loại bỏ response cũ (stale) khi đổi filter
  const statusFilterRef = useRef<string | null>(null);

  // ---- State: phân trang OFFSET ----
  const pageRef = useRef(0);
  const [hasNext, setHasNext] = useState(false);

  // ---- State: trạng thái UI ----
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  /**
   * fetchPage — Tải 1 trang ứng viên.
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
      const result = await getApplicationsByJob({
        jobId,
        status: statusFilter ?? undefined,
        page,
        size: 20,
      });

      // Guard chống race condition: đổi filter giữa chừng -> response cũ bỏ qua
      if (statusFilterRef.current !== statusFilter) return;

      setApplicants((prev) => (mode === 'append' ? [...prev, ...result.items] : result.items));
      pageRef.current = page;
      setHasNext(result.hasNext);
    } catch (err: any) {
      if (statusFilterRef.current !== statusFilter) return;
      setError(err.response?.data?.message || 'Không thể tải danh sách ứng viên');
    } finally {
      if (statusFilterRef.current === statusFilter) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [jobId, statusFilter]);

  // ---- Mỗi khi màn hình được focus: load trang đầu (đổi filter → tự chạy lại) ----
  useFocusEffect(
    React.useCallback(() => {
      fetchPage(0, 'initial');
    }, [fetchPage]),
  );

  /** Đổi filter → reset list + phân trang + bật loading ngay (tránh flash empty). */
  const handleChangeFilter = (value: string | null) => {
    if (value === statusFilter) return;
    setLoading(true);
    setApplicants([]);
    setHasNext(false);
    pageRef.current = 0;
    statusFilterRef.current = value;
    setStatusFilter(value);
  };

  /** Cuộn tới cuối → load trang kế */
  const handleLoadMore = () => {
    if (!hasNext || loadingMore || loading || refreshing) return;
    fetchPage(pageRef.current + 1, 'append');
  };

  // ---- Render từng ứng viên card ----
  const renderApplicant = ({ item }: { item: ApplicationSummaryResponse }) => {
    const statusMeta = STATUS_META[item.status] ?? { label: item.status, bg: '#F3F4F6', text: '#6B7280' };

    // Profile private -> BE che hết thông tin cá nhân -> hiển thị cảnh báo
    const isPrivate = !item.isPublic;
    const displayName = item.fullName || (isPrivate ? 'Ẩn thông tin' : 'Ứng viên');

    return (
      // Tap card → mở chi tiết ứng viên (preview CV + tải CV + thông tin employee)
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('ApplicantDetail', { applicationId: item.id })}
      >
        <View style={styles.cardHeader}>
          {/* Avatar — ảnh thật nếu có, ngược lại ô chữ cái đầu / icon ẩn */}
          {item.avatarUrl ? (
            <Image source={{ uri: item.avatarUrl }} style={styles.avatarImage} />
          ) : (
            <View style={[styles.avatarWrap, isPrivate && styles.avatarPrivate]}>
              {isPrivate ? (
                <Ionicons name="eye-off-outline" size={18} color="#9CA3AF" />
              ) : (
                <Text style={styles.avatarText} numberOfLines={1}>
                  {displayName[0] ?? '?'}
                </Text>
              )}
            </View>
          )}

          <View style={styles.cardInfo}>
            <Text style={styles.name} numberOfLines={1}>{displayName}</Text>
            {/* Email — bị ẩn nếu profile private */}
            {item.email ? (
              <Text style={styles.email} numberOfLines={1}>{item.email}</Text>
            ) : isPrivate ? (
              <Text style={styles.privateHint}>Ứng viên ẩn thông tin cá nhân</Text>
            ) : null}
          </View>

          {/* Badge trạng thái đơn */}
          <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
            <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{statusMeta.label}</Text>
          </View>
        </View>

        {/* Chevron nhỏ báo hiệu có thể bấm vào xem chi tiết */}
        <View style={styles.cardChevron}>
          <Ionicons name="chevron-forward" size={16} color="#D1D5DB" />
        </View>

        <View style={styles.cardFooter}>
          <View style={styles.metaItem}>
            <Ionicons name="time-outline" size={13} color="#9CA3AF" />
            <Text style={styles.metaText}>Ứng tuyển lúc {formatAppliedAt(item.appliedAt)}</Text>
          </View>
          {/* Có CV đính kèm hay không (cvUrl lấy từ ĐƠN — không phụ thuộc profile) */}
          <View style={styles.metaItem}>
            <Ionicons
              name={item.cvUrl ? 'document-attach' : 'document-outline'}
              size={13}
              color={item.cvUrl ? '#4F46E5' : '#D1D5DB'}
            />
            <Text style={[styles.metaText, item.cvUrl && styles.metaTextHasCv]}>
              {item.cvUrl ? 'Có CV' : 'Không có CV'}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* ===== Header: nút back + title ===== */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Ứng viên</Text>
        <View style={styles.backButton} />
      </View>

      {/* ===== Filter chips: trạng thái đơn =====
          Pattern CHUẨN như JobManage/Search/CompanySearch:
            <View filterWrap> → <ScrollView horizontal>
          - ScrollView horizontal → vuốt ngang được
          - Bọc trong View (filterWrap) để ScrollView KHÔNG bị flex
            giãn theo chiều dọc của container (flex: 1) — nếu để trực
            tiếp, content container (alignItems mặc định stretch) sẽ
            kéo chips cao hết màn hình */}
      <View style={styles.filterWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.value;
            return (
              <TouchableOpacity
                key={f.label}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => handleChangeFilter(f.value)}
                activeOpacity={0.7}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* ===== Body ===== */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : error && applicants.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchPage(0, 'initial')}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : applicants.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="people-outline" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>
            {statusFilter ? 'Không có ứng viên ở trạng thái này' : 'Chưa có ai ứng tuyển'}
          </Text>
          <Text style={styles.emptySubtext}>
            {statusFilter
              ? 'Thử chuyển sang bộ lọc khác để xem thêm.'
              : 'Khi có ứng viên ứng tuyển, họ sẽ xuất hiện ở đây.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={applicants}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderApplicant}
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
            ) : !hasNext && applicants.length > 0 ? (
              <Text style={styles.endText}>Đã hiển thị toàn bộ ứng viên</Text>
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 16,
    backgroundColor: '#4F46E5',
  },
  backButton: { width: 40, alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#fff' },

  // Filter chips — khớp pattern JobManageScreen/SearchScreen
  filterWrap: { marginHorizontal: 16, marginTop: 12 },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
    // alignItems center: chống stretch chiều dọc nếu ScrollView có
    // thêm khoảng trống (chip luôn giữ chiều cao tự nhiên)
    alignItems: 'center',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  filterChipActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#4F46E5',
  },
  filterChipText: { fontSize: 12, fontWeight: '600', color: '#6B7280' },
  filterChipTextActive: { color: '#fff' },

  // List
  listContent: { padding: 16, paddingBottom: 32 },
  card: {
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
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarPrivate: { backgroundColor: '#F3F4F6' },
  avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EEF2FF',
  },
  avatarText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  cardInfo: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700', color: '#111827' },
  email: { fontSize: 12, color: '#6B7280', marginTop: 2 },
  privateHint: { fontSize: 12, color: '#9CA3AF', fontStyle: 'italic', marginTop: 2 },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },

  cardChevron: {
    alignItems: 'flex-end',
    marginTop: -4,
  },

  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, color: '#9CA3AF' },
  metaTextHasCv: { color: '#4F46E5', fontWeight: '600' },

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
