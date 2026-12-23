// =====================================================================
// MyApplicationsScreen — Việc làm đã ứng tuyển (role USER)
// =====================================================================
// Màn hình liệt kê các job mà employee đã ứng tuyển, mở từ Profile
// (menu "Việc làm đã ứng tuyển").
//
// 📡 API dùng (ApplicationController BE):
//   - GET  /api/v1/applications/me?page&size → getMyApplications() (ROLE_USER)
//   - POST /api/v1/applications/{id}/cancel  → cancelApplication() (ROLE_USER)
//   - Mở chi tiết job → navigate JobDetailUser (GET /api/v1/jobs/{id})
//
// 🔑 PHÂN TRANG OFFSET: page/size, cuộn tới cuối → load trang kế nếu hasNext.
//
// ⚠️ LƯU Ý ROLE: API chỉ cho USER (employee). Nếu đăng nhập bằng COMPANY
// thì không gọi API — hiển thị thông báo "chỉ người tìm việc mới ứng tuyển".
//
// 🏷️ TRẠNG THÁI ĐƠN (ApplicationStatus BE):
//   PENDING → REVIEWING → SHORTLISTED → ACCEPTED/REJECTED
//   CANCELLED = user đã huỷ. Chỉ PENDING mới cho phép huỷ từ app.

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
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, ApplicationResponse } from '@/types';
import { getMyApplications } from '@/services/applicationService';
import { storage } from '@/services/storage';
import { Ionicons } from '@expo/vector-icons';
import { formatAppliedAt } from '@/utils/format';

import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

type MyAppNav = NativeStackNavigationProp<RootStackParamList, 'MyApplications'>;

// Nhãn + màu cho từng trạng thái application (khớp ApplicationStatus BE)
const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  PENDING:    { label: 'Chờ duyệt', bg: '#FEF3C7', text: '#D97706' },
  REVIEWING:  { label: 'Đang xem xét', bg: '#DBEAFE', text: '#2563EB' },
  SHORTLISTED:{ label: 'Lọt danh sách', bg: '#EDE9FE', text: '#7C3AED' },
  ACCEPTED:   { label: 'Đã nhận', bg: '#D1FAE5', text: '#059669' },
  REJECTED:   { label: 'Đã từ chối', bg: '#FEE2E2', text: '#DC2626' },
  CANCELLED:  { label: 'Đã huỷ', bg: '#F3F4F6', text: '#6B7280' },
};

// Nhãn + màu cho trạng thái JOB trên card (khớp JobStatus BE).
// ⚠️ KHÁC với STATUS_META (trạng thái ĐƠN) — đây là trạng thái của tin tuyển dụng.
// Dùng để phân biệt job còn "Đang tuyển" hay "Hết hạn" ngay trên list đã ứng tuyển.
const JOB_STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  ACTIVE:  { label: 'Đang tuyển', bg: '#D1FAE5', text: '#059669' },
  EXPIRED: { label: 'Hết hạn', bg: '#FEE2E2', text: '#DC2626' },
  CLOSED:  { label: 'Đã đóng', bg: '#F3F4F6', text: '#6B7280' },
  DRAFT:   { label: 'Nháp', bg: '#F3F4F6', text: '#6B7280' },
};

// Bộ lọc theo trạng thái JOB — value gửi lên param jobStatus của BE
// (null = Tất cả, không gửi param). BE lọc ở DB nên kết hợp đúng phân trang.
const JOB_FILTERS: { label: string; value: string | null }[] = [
  { label: 'Tất cả', value: null },
  { label: 'Đang tuyển', value: 'ACTIVE' },
  { label: 'Hết hạn', value: 'EXPIRED' },
];

export default function MyApplicationsScreen() {
  const navigation = useNavigation<MyAppNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const requestId = useRef(0);
  const pending = useRef(false);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});
  const [failedPage, setFailedPage] = useState<number | null>(null);

  // ---- State: dữ liệu ----
  const [applications, setApplications] = useState<ApplicationResponse[]>([]);
  const [isEmployee, setIsEmployee] = useState(false);   // role có phải USER?
  const [roleChecked, setRoleChecked] = useState(false);  // đã đọc xong role chưa

  // ---- State: bộ lọc trạng thái JOB ----
  // null = Tất cả | 'ACTIVE' = Đang tuyển | 'EXPIRED' = Hết hạn
  // Lọc ở BE (param jobStatus) — vì list phân trang OFFSET nên lọc client
  // chỉ đúng trên trang hiện tại, phải lọc DB mới chính xác toàn bộ list.
  const [jobFilter, setJobFilter] = useState<string | null>(null);
  // Ref đồng bộ với jobFilter — dùng để LOẠI BỎ response cũ (stale) khi user
  // đổi filter giữa chừng: request của filter A trả về sau khi đã chuyển sang
  // filter B thì phải bỏ qua, tránh ghi đè list bằng dữ liệu sai filter.
  const jobFilterRef = useRef<string | null>(null);

  // ---- State: phân trang OFFSET ----
  const pageRef = useRef(0);
  const [hasNext, setHasNext] = useState(false);

  // ---- State: trạng thái UI ----
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  /**
   * fetchPage — Tải 1 trang đơn ứng tuyển.
   *
   * @param page  Số trang cần tải
   * @param mode  'initial'/'refresh' (thay toàn bộ) | 'append' (thêm vào cuối)
   *
   * Gửi kèm jobFilter (state) lên BE — đổi filter sẽ tạo fetchPage mới
   * (dependency), khiến useFocusEffect chạy lại và tải trang đầu với filter mới.
   */
  const fetchPage = useCallback(async (page: number, mode: 'initial' | 'refresh' | 'append') => {
    if (mode === 'append' && pending.current) return;
    const id = ++requestId.current;
    pending.current = true;
    setFailedPage(null);
    if (mode === 'append') setLoadingMore(true);
    else if (mode === 'refresh') setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const result = await getMyApplications({
        page,
        size: 20,
        jobStatus: jobFilter ?? undefined,
      });

      // ⚠️ Guard chống race condition: nếu user đã đổi filter trong lúc
      // request này đang bay, response là STALE → bỏ qua, không ghi đè list.
      if (id !== requestId.current || jobFilterRef.current !== jobFilter) return;

      setApplications((prev) => (mode === 'append' ? [...prev, ...result.items.filter(item => !prev.some(old => old.id === item.id))] : result.items));
      pageRef.current = page;
      setHasNext(result.hasNext);
    } catch (err: any) {
      if (id !== requestId.current || jobFilterRef.current !== jobFilter) return;
      if (isWeb && [401, 403, 404].includes(err.response?.status)) {
        setApplications([]);
        pageRef.current = 0;
        setHasNext(false);
      }
      setFailedPage(page);
      setError(err.response?.data?.message || 'Không thể tải danh sách việc đã ứng tuyển');
    } finally {
      // Chỉ reset cờ loading nếu vẫn còn là filter hiện tại — nếu đã đổi
      // filter, để request mới (đang chạy) tự quản lý cờ của nó.
      if (id === requestId.current && jobFilterRef.current === jobFilter) {
        pending.current = false;
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [jobFilter]);

  // ---- Mỗi khi màn hình được focus: đọc role (1 lần) + load trang đầu ----
  // useFocusEffect (thay vì useEffect): sau khi apply 1 job mới ở
  // ApplyJobScreen rồi quay lại → tự refetch để list có đơn mới.
  useFocusEffect(
    React.useCallback(() => {
      let active = true;
      storage.getUser().then((u) => {
        if (!active) return;
        const emp = u?.roles?.some(role => role.name === 'USER') ?? false;
        setIsEmployee(emp);
        setRoleChecked(true);
        if (emp) {
          fetchPage(0, 'initial');
        } else {
          // Role không phải USER → xoá sạch cả state lẫn mốc phân trang
          // (tránh state cũ sót lại nếu đổi tài khoản giữa chừng)
          setLoading(false);
          setApplications([]);
          pageRef.current = 0;
          setHasNext(false);
        }
      }).catch(() => {
        if (!active) return;
        setRoleChecked(true);
        setIsEmployee(false);
        setApplications([]);
        setLoading(false);
      });
      return () => {
        active = false;
        requestId.current += 1;
        pending.current = false;
      };
    }, [fetchPage]),
  );

  /**
   * handleChangeFilter — Đổi bộ lọc trạng thái JOB.
   * Reset toàn bộ list + phân trang về đầu, rồi set filter mới.
   * useFocusEffect phụ thuộc fetchPage (phụ thuộc jobFilter) nên sẽ tự
   * chạy lại → tải trang đầu với filter mới.
   */
  const handleChangeFilter = (value: string | null) => {
    if (value === jobFilter) return; // bấm lại chip đang chọn → bỏ qua
    // Bật loading NGAY + cập nhật ref filter trước state:
    //   - setLoading(true): tránh flash empty state 1 khung hình
    //   - jobFilterRef.current = value: request cũ của filter trước đó
    //     trả về sau sẽ bị fetchPage loại bỏ (guard stale)
    requestId.current += 1;
    pending.current = false;
    setError('');
    setFailedPage(null);
    setLoadingMore(false);
    setRefreshing(false);
    setLoading(true);
    setApplications([]);
    setHasNext(false);
    pageRef.current = 0;
    jobFilterRef.current = value;
    setJobFilter(value);
  };

  // ---- Handler: cuộn tới cuối → load trang kế ----
  const handleLoadMore = () => {
    if (!hasNext || loadingMore || loading || refreshing || pending.current || error) return;
    fetchPage(pageRef.current + 1, 'append');
  };

  // ---- Render từng đơn ứng tuyển card ----
  const renderApplication = ({ item }: { item: ApplicationResponse }) => {
    const statusMeta = STATUS_META[item.status] ?? { label: item.status, bg: '#F3F4F6', text: '#6B7280' };

    // Badge trạng thái JOB:
    //   - expired=true (BE tính từ expiryDate) → luôn coi là "Hết hạn",
    //     kể cả khi scheduler chưa kịp đổi status ACTIVE → EXPIRED
    //   - ngược lại → theo item.jobStatus (Đang tuyển / Đã đóng / Nháp)
    const effectiveJobStatus = item.expired ? 'EXPIRED' : (item.jobStatus ?? 'ACTIVE');
    const jobStatusMeta = JOB_STATUS_META[effectiveJobStatus]
      ?? { label: effectiveJobStatus, bg: '#F3F4F6', text: '#6B7280' };

    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Xem việc làm ${item.jobTitle} tại ${item.companyName}`}
        style={[styles.appCard, isWeb && web.card, wide && web.cardWide]}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('JobDetailUser', { jobId: item.jobId })}
      >
        <View style={[styles.cardHeader, wide && web.cardHeading]}>
          {/* Logo công ty — ảnh thật nếu có, ngược lại ô chữ cái đầu */}
          {item.companyLogoUrl && !failedLogos[item.companyLogoUrl] ? (
            <Image source={{ uri: item.companyLogoUrl }} style={styles.logoImage}
              onError={() => { if (item.companyLogoUrl) setFailedLogos(prev => ({ ...prev, [item.companyLogoUrl!]: true })); }} />
          ) : (
            <View style={styles.logoWrap}>
              <Text style={styles.logoText} numberOfLines={1}>
                {item.companyName?.[0] ?? '?'}
              </Text>
            </View>
          )}
          <View style={styles.cardInfo}>
            <Text style={styles.jobTitle} numberOfLines={isWeb ? undefined : 2}>{item.jobTitle}</Text>
            <Text style={styles.companyName} numberOfLines={isWeb ? undefined : 1}>{item.companyName}</Text>
          </View>
        </View>

        <View style={[styles.cardFooter, wide && web.cardStatus]}>
          {/* Badge trạng thái ĐƠN (chờ duyệt / đang xem xét / ...) */}
          <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
            <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{isWeb ? 'Đơn · ' : ''}{statusMeta.label}</Text>
          </View>
          {/* Badge trạng thái JOB (đang tuyển / hết hạn / đã đóng) */}
          <View style={[styles.statusBadge, { backgroundColor: jobStatusMeta.bg }]}>
            <Text style={[styles.statusBadgeText, { color: jobStatusMeta.text }]}>{isWeb ? 'Tin · ' : ''}{jobStatusMeta.label}</Text>
          </View>
          <View style={[styles.metaItem, isWeb && web.meta]}>
            <Ionicons name="time-outline" size={13} color="#9CA3AF" />
            <Text style={[styles.metaText, isWeb && web.metaText]}>Ứng tuyển lúc {formatAppliedAt(item.appliedAt)}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const retry = () => {
    const page = failedPage ?? 0;
    void fetchPage(page, page > 0 ? 'append' : 'refresh');
  };

  return (
    <View style={[styles.container, isWeb && web.page]}>
      {/* ===== Header: nút back + title ===== */}
      {isWeb ? (
        <View style={web.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" style={web.action}
            onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Search', { initialMode: 'job' })}>
            <Ionicons name="arrow-back" size={22} color="#4F46E5" />
          </TouchableOpacity>
          <Text accessibilityRole="header" style={web.title}>Đơn đã ứng tuyển</Text>
          {roleChecked && isEmployee && <TouchableOpacity accessibilityRole="button" disabled={loading || refreshing}
            style={web.action} onPress={() => fetchPage(0, 'refresh')}>
            {refreshing || loading ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={20} color="#4F46E5" />}
            <Text style={web.actionText}>Làm mới</Text>
          </TouchableOpacity>}
        </View>
      ) : <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Việc làm đã ứng tuyển</Text>
        {/* Spacer cân xứng với nút back bên trái để title nằm giữa */}
        <View style={styles.backButton} />
      </View>}

      {/* ===== Filter chips: Tất cả / Đang tuyển / Hết hạn =====
          Chỉ hiện cho role USER (COMPANY không vào được màn này).
          Chọn chip → gửi jobStatus lên BE, lọc ở DB (phân trang chính xác). */}
      {roleChecked && isEmployee && (
        <View style={[styles.filterRow, isWeb && web.filters]}>
          {isWeb && <Text style={web.filterLabel}>Trạng thái tin tuyển dụng</Text>}
          {JOB_FILTERS.map((f) => {
            const active = jobFilter === f.value;
            return (
              <TouchableOpacity
                key={f.label}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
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
        </View>
      )}

      {/* ===== Body ===== */}
      {!roleChecked || (roleChecked && isEmployee && loading) ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : !isEmployee ? (
        // COMPANY đăng nhập → không có quyền ứng tuyển
        <View style={styles.centerBox}>
          <Ionicons name="briefcase-outline" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>Chỉ tài khoản người tìm việc mới ứng tuyển được</Text>
          <Text style={styles.emptySubtext}>
            Đăng nhập bằng tài khoản ứng viên để ứng tuyển và theo dõi hồ sơ.
          </Text>
        </View>
      ) : error && applications.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchPage(0, 'initial')}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : applications.length === 0 ? (
        // Khác biệt 2 trường hợp rỗng:
        //   - Có filter → "không có kết quả theo bộ lọc" (chuyển sang Tất cả)
        //   - Không filter → "chưa ứng tuyển việc làm nào" (mời đi tìm việc)
        jobFilter ? (
          <View style={styles.centerBox}>
            <Ionicons name="filter-outline" size={64} color="#E5E7EB" />
            <Text style={styles.emptyTitle}>Không có việc làm trong bộ lọc này</Text>
            <Text style={styles.emptySubtext}>
              Không có đơn ứng tuyển nào cho tin tuyển dụng ở trạng thái "{JOB_FILTERS.find((f) => f.value === jobFilter)?.label}".
            </Text>
            {isWeb && <TouchableOpacity accessibilityRole="button" style={styles.retryButton} onPress={() => handleChangeFilter(null)}>
              <Text style={styles.retryText}>Xem tất cả đơn</Text>
            </TouchableOpacity>}
          </View>
        ) : (
          <View style={styles.centerBox}>
            <Ionicons name="send-outline" size={64} color="#E5E7EB" />
            <Text style={styles.emptyTitle}>Chưa ứng tuyển việc làm nào</Text>
            <Text style={styles.emptySubtext}>
              Tìm việc làm phù hợp và bấm nút "Ứng tuyển ngay" để bắt đầu.
            </Text>
            {isWeb && <TouchableOpacity accessibilityRole="button" style={styles.retryButton}
              onPress={() => navigation.navigate('Search', { initialMode: 'job' })}>
              <Text style={styles.retryText}>Tìm việc làm</Text>
            </TouchableOpacity>}
          </View>
        )
      ) : (
        <FlatList
          data={applications}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderApplication}
          contentContainerStyle={[styles.listContent, isWeb && web.list]}
          showsVerticalScrollIndicator={isWeb}
          refreshControl={isWeb ? undefined : (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchPage(0, 'refresh')}
              colors={['#4F46E5']}
              tintColor="#4F46E5"
            />
          )}
          onEndReached={isWeb ? undefined : handleLoadMore}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={isWeb && error ? (
            <View style={web.errorBox}>
              <Text accessibilityRole="alert" style={web.error}>{error}</Text>
              <TouchableOpacity accessibilityRole="button" disabled={loadingMore || refreshing} style={web.action} onPress={retry}>
                <Text style={web.actionText}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={styles.footerLoader} color="#4F46E5" />
            ) : !hasNext && applications.length > 0 ? (
              <Text style={styles.endText}>Đã hiển thị toàn bộ đơn ứng tuyển</Text>
            ) : isWeb && hasNext && !error ? (
              <TouchableOpacity accessibilityRole="button" style={web.more} onPress={handleLoadMore}
                disabled={loading || refreshing}>
                <Text style={web.actionText}>Tải thêm đơn ứng tuyển</Text>
              </TouchableOpacity>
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

  // Filter chips
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  filterChip: {
    paddingHorizontal: 14,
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
  filterChipText: { fontSize: 13, fontWeight: '600', color: '#6B7280' },
  filterChipTextActive: { color: '#fff' },

  // List
  listContent: { padding: 16, paddingBottom: 32 },
  appCard: {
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
    gap: 10,
  },
  logoWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoImage: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
  },
  logoText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  cardInfo: { flex: 1 },
  jobTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },
  companyName: { fontSize: 13, color: '#6B7280', marginTop: 3 },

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

const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 16, backgroundColor: '#fff' },
  title: { flex: 1, minWidth: 170, fontSize: 22, fontWeight: '700', color: '#17223B' },
  action: { minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  actionText: { color: '#4F46E5', fontWeight: '600', fontSize: 14 },
  filters: { width: '100%', maxWidth: webLayout.list, alignSelf: 'center', flexWrap: 'wrap', alignItems: 'center', paddingBottom: 12 },
  filterLabel: { width: '100%', color: '#64748B', fontSize: 13, marginBottom: 4 },
  list: { width: '100%', maxWidth: webLayout.list, alignSelf: 'center' },
  card: { borderWidth: 1, borderColor: '#E2E8F0', padding: 20, shadowOpacity: 0, elevation: 0 },
  cardWide: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  cardHeading: { flex: 1, minWidth: 0 },
  cardStatus: { width: 340, marginTop: 0, paddingTop: 0, borderTopWidth: 0 },
  meta: { maxWidth: '100%', flexShrink: 1 },
  metaText: { flexShrink: 1, lineHeight: 20 },
  more: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginVertical: 12 },
  errorBox: { padding: 12, backgroundColor: '#FEF2F2', borderRadius: 12, marginBottom: 16 },
  error: { color: '#B91C1C', lineHeight: 21 },
});
