import { Alert } from '@/utils/feedback';
// =====================================================================
// JobManageScreen — Quản lý tin tuyển dụng (role COMPANY)
// =====================================================================
// Màn hình liệt kê các job của công ty mình (menu "Quản lý tin tuyển
// dụng" trong ProfileScreen — chỉ hiện với role COMPANY).
//
// 📡 API dùng:
//   GET /api/v1/jobs/manage   → list job của CHÍNH mình (owner endpoint)
//
// ⚠️ KHÁC VỚI GET /api/v1/jobs/company/{id} (public — chỉ ACTIVE/EXPIRED):
//   Endpoint /manage yêu cầu role COMPANY, lấy companyId từ JWT (client
//   không truyền công ty), và trả về TẤT CẢ status: ACTIVE/EXPIRED/
//   DRAFT/CLOSED (job chưa bị xoá mềm). Có filter status (nhiều), search,
//   phân trang, sort.
//
// 🎛️ Bộ lọc trạng thái (theo yêu cầu user):
//   - Mặc định: "Tất cả" (allMode = true) → fetch toàn bộ, không gửi param
//   - Đang chọn "Tất cả" → KHÔNG chọn được status khác (chips bị khoá)
//   - Bỏ "Tất cả" → mới chọn được NHIỀU status (multi-select)
//   - Bỏ hết status đã chọn → quay về "Tất cả"
//
// 📌 Trạng thái lọc dùng 2 biến:
//   - statusesRef (string[] | null): null = ALL | [] = bỏ ALL nhưng chưa
//     chọn gì | ['ACTIVE',...] = các status đã chọn
//   - allMode + selectedStatuses: mirror cho UI (highlight chip)

import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Link, useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, JobResponse } from '@/types';
import { webLayout } from '@/config/layout';
import { getMyJobs, deleteJob } from '@/services/jobService';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';
import { formatSalary } from '@/utils/format';

type JobManageNav = NativeStackNavigationProp<RootStackParamList, 'JobManage'>;

// Nhãn + màu cho từng trạng thái job (khớp web FE JobManagePage)
const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  ACTIVE: { label: 'Đang tuyển', bg: '#D1FAE5', text: '#059669' },
  EXPIRED: { label: 'Hết hạn', bg: '#FEE2E2', text: '#DC2626' },
  DRAFT: { label: 'Nháp', bg: '#FEF3C7', text: '#D97706' },
  CLOSED: { label: 'Đã đóng', bg: '#F3F4F6', text: '#6B7280' },
};

// Các status có thể lọc (khớp JobStatus.java BE) — thứ tự hiển thị trên chips
const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: 'ACTIVE', label: 'Đang tuyển' },
  { value: 'EXPIRED', label: 'Hết hạn' },
  { value: 'DRAFT', label: 'Nháp' },
  { value: 'CLOSED', label: 'Đã đóng' },
];

/** Badge trạng thái job */
function StatusBadge({ job }: { job: JobResponse }) {
  // Job đã xoá mềm → badge riêng (gạch ngang)
  if (job.deleted) {
    return (
      <View style={[styles.badge, { backgroundColor: '#FEE2E2' }]}>
        <Text style={[styles.badgeText, { color: '#DC2626', textDecorationLine: 'line-through' }]}>
          Đã xoá
        </Text>
      </View>
    );
  }
  const meta = STATUS_META[job.status] ?? { label: job.status, bg: '#F3F4F6', text: '#6B7280' };
  return (
    <View style={[styles.badge, { backgroundColor: meta.bg }]}>
      <Text style={[styles.badgeText, { color: meta.text }]}>{meta.label}</Text>
    </View>
  );
}

export default function JobManageScreen() {
  const navigation = useNavigation<JobManageNav>();
  const isWeb = Platform.OS === 'web';
  const { width } = useWindowDimensions();
  const isTab = (navigation.getState().type as string) === 'tab';
  const contentWidth = width - (isTab && width >= webLayout.desktop ? webLayout.sidebar : 0);
  const wide = isWeb && contentWidth > 920;
  const [searchFocused, setSearchFocused] = useState(false);
  // route.params.updatedAt: JobFormScreen truyền về sau khi tạo job thành công.
  // Dùng làm dependency → useFocusEffect chạy lại → list refetch chắc chắn.
  const route = useRoute<RouteProp<RootStackParamList, 'JobManage'>>();

  // ---- State: dữ liệu list ----
  const [jobs, setJobs] = useState<JobResponse[]>([]);

  // ---- State: bộ lọc trạng thái ----
  // statusesRef: null = Tất cả | [] = bỏ Tất cả, chưa chọn gì | ['ACTIVE',...] = đã chọn.
  // Dùng REF cho fetchJobs (identity ổn định → useFocusEffect không double-fetch);
  // allMode + selectedStatuses là mirror cho UI highlight.
  const statusesRef = useRef<string[] | null>(null);
  const [allMode, setAllMode] = useState(true);              // Mặc định "Tất cả"
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);

  const [search, setSearch] = useState('');        // Text hiện trong ô tìm kiếm
  const [appliedSearch, setAppliedSearch] = useState(''); // Search đã áp dụng (đợi user bấm Tìm)

  // ---- State: phân trang KEYSET ----
  // nextCursor: mốc của item cuối cùng đã đọc (lấy từ response BE).
  //   - null = chưa load lần nào HOẶC đã hết dữ liệu (không load thêm được)
  //   - có giá trị = còn trang sau → gửi lên param cursor khi cuộn tới cuối
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  // ---- State: trạng thái UI ----
  const [loading, setLoading] = useState(true);      // Load lần đầu
  const [refreshing, setRefreshing] = useState(false); // Kéo để làm mới
  const [loadingMore, setLoadingMore] = useState(false); // Load trang kế khi cuộn
  const [error, setError] = useState('');
  const keywordRef = useRef('');
  const requestId = useRef(0);
  const pending = useRef(false);
  const [failedCursor, setFailedCursor] = useState<string | null>(null);
  const deleting = useRef<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  /**
   * fetchJobs — Tải 1 trang job (KEYSET PAGINATION).
   *
   * @param cursor    Mốc keyset (từ nextCursor của response trước).
   *                  null/undefined = trang đầu (bắt đầu lại từ đầu).
   * @param keyword   Từ khoá search ('' = tất cả)
   * @param mode      'initial'/'refresh' (thay toàn bộ) | 'append' (thêm vào cuối list)
   *
   * Bộ lọc status đọc từ statusesRef:
   *   - null → gửi status=undefined → BE trả TẤT CẢ
   *   - []   → "bỏ Tất cả nhưng chưa chọn gì" → KHÔNG fetch (hiện gợi ý chọn)
   *   - ['ACTIVE',...] → gửi status=ACTIVE,DRAFT → BE lọc đúng các status
   *
   * 📌 KEYSET vs OFFSET: không có số trang — mỗi lần cuộn tới cuối ta gửi
   * nextCursor của trang hiện tại lên param cursor, BE trả items tiếp theo +
   * nextCursor mới. Đổi filter/search → gửi cursor=null (bắt đầu lại từ đầu).
   */
  const fetchJobs = useCallback(async (
    cursor: string | null,
    keyword: string,
    mode: 'initial' | 'refresh' | 'append',
  ) => {
    // A newer search or filter supersedes any in-flight page, even when it clears the list.
    if (mode === 'append' && pending.current) return;
    const id = ++requestId.current;
    keywordRef.current = keyword;
    setFailedCursor(null);
    const statusFilter = statusesRef.current;

    // Trường hợp "bỏ Tất cả nhưng chưa chọn status nào" → không có filter hợp
    // lệ → xoá list và hiện gợi ý (tránh gửi status rỗng = BE hiểu là tất cả).
    if (statusFilter !== null && statusFilter.length === 0) {
      pending.current = false;
      setJobs([]);
      setNextCursor(null);
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
      setError('');
      return;
    }

    pending.current = true;
    setLoadingMore(mode === 'append');
    setRefreshing(mode === 'refresh');
    setLoading(mode === 'initial');
    if (mode === 'initial') setNextCursor(null);
    setError('');

    try {
      const result = await getMyJobs({
        statuses: statusFilter ?? undefined,  // null → undefined → tất cả
        search: keyword || undefined,
        cursor: cursor || undefined,          // null → undefined → trang đầu
        size: 20,
      });

      if (id !== requestId.current) return;
      // append: nối vào cuối list cũ; initial/refresh: thay toàn bộ
      setJobs((prev) => (mode === 'append' ? [...prev, ...result.items] : result.items));
      // Cập nhật mốc keyset — null = đã hết, không còn trang sau
      setNextCursor(result.nextCursor);
    } catch (err: any) {
      if (id !== requestId.current) return;
      setFailedCursor(cursor);
      // Lỗi thật (vd: chưa tạo công ty → COMPANY_NOT_FOUND)
      // Chỉ set error — màn hình sẽ hiện error view nếu CHƯA có data nào
      // (append/refresh fail không làm mất list đã load — xem render bên dưới)
      setError(err.response?.data?.message || 'Không thể tải danh sách tin tuyển dụng');
    } finally {
      if (id === requestId.current) {
        pending.current = false;
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Load mỗi khi màn hình được focus ----
  // useFocusEffect (thay vì useEffect): refetch khi quay về từ JobFormScreen
  // (sau khi tạo/sửa job xong, màn hình vẫn mounted trong stack → useEffect
  // không chạy lại). Dep thêm route.params?.updatedAt: đảm bảo refetch chắc
  // chắn sau khi JobForm popTo về đây kèm timestamp mới.
  // fetchJobs identity ổn định (deps []) nên không double-fetch khi mount.
  useFocusEffect(
    React.useCallback(() => {
      fetchJobs(null, keywordRef.current, 'initial');
      return () => {
        requestId.current++;
        pending.current = false;
      };
    }, [fetchJobs, route.params?.updatedAt]),
  );

  /**
   * applyFilter — Áp dụng bộ lọc status mới: cập nhật ref + state mirror,
   * xoá list cũ và fetch lại từ trang đầu.
   *
   * @param next null = Tất cả | [] = bỏ Tất cả (chưa chọn) | ['ACTIVE',...] = đã chọn
   */
  const applyFilter = useCallback((next: string[] | null) => {
    statusesRef.current = next;
    setAllMode(next === null);
    setSelectedStatuses(next ?? []);
    setJobs([]);
    fetchJobs(null, appliedSearch, 'initial');   // đổi filter → bắt đầu lại từ đầu
  }, [fetchJobs, appliedSearch]);

  // ---- Handler: bấm chip "Tất cả" ----
  // Đang ALL → bỏ ALL (chips status mở khoá, hiện gợi ý chọn);
  // KHÔNG ALL → quay về ALL (fetch toàn bộ).
  const handleTapAll = useCallback(() => {
    applyFilter(allMode ? [] : null);
  }, [applyFilter, allMode]);

  // ---- Handler: bấm chip 1 status cụ thể ----
  // ⚠️ LUẬT: đang chọn "Tất cả" thì KHÔNG chọn được status khác (chips bị
  // khoá ở UI — handler này chỉ chạy khi đã bỏ "Tất cả").
  const handleToggleStatus = useCallback((status: string) => {
    if (allMode) return; // an toàn kép: UI đã disable, guard lại trong handler
    const next = selectedStatuses.includes(status)
      ? selectedStatuses.filter((s) => s !== status)
      : [...selectedStatuses, status];
    // Bỏ hết status đã chọn → quay về "Tất cả" (hợp lý: trống = xem hết)
    applyFilter(next.length === 0 ? null : next);
  }, [allMode, selectedStatuses, applyFilter]);

  // ---- Handler: bấm nút Tìm kiếm ----
  const handleSearch = () => {
    if (isWeb && search.trim() === appliedSearch && jobs.length) {
      fetchJobs(null, appliedSearch, 'refresh');
      return;
    }
    setJobs([]);          // Xoá list cũ để hiện spinner
    setAppliedSearch(search.trim());
    fetchJobs(null, search.trim(), 'initial');
  };

  // ---- Handler: xoá ô search (reset về toàn bộ) ----
  const handleClearSearch = () => {
    setSearch('');
    setAppliedSearch('');
    setJobs([]);
    fetchJobs(null, '', 'initial');
  };

  // ---- Handler: cuộn tới cuối list → load trang kế (keyset) ----
  // nextCursor = null → đã hết dữ liệu, không load thêm được nữa.
  const handleLoadMore = () => {
    if (!nextCursor || loadingMore || loading || refreshing) return;
    fetchJobs(nextCursor, appliedSearch, 'append');
  };

  // ---- Handler: xoá job (soft delete) — xác nhận trước khi gọi API ----
  const handleDeleteJob = useCallback((job: JobResponse) => {
    // Job đã xoá mềm → không cho xoá lại (BE cũng trả JOB_NOT_FOUND)
    if (job.deleted) return;
    Alert.alert(
      'Xoá tin tuyển dụng',
      `Bạn có chắc muốn xoá "${job.title}"? \n\nTin sẽ không còn hiển thị với ứng viên.`,
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Xoá',
          style: 'destructive',
          onPress: async () => {
            if (deleting.current !== null) return;
            deleting.current = job.id;
            setDeletingId(job.id);
            try {
              await deleteJob(job.id);
              if (isWeb) {
                setJobs(prev => prev.filter(item => item.id !== job.id));
                Alert.alert('Đã xoá tin tuyển dụng', job.title);
              }
              // Refetch list → job đã xoá biến mất (soft delete nên vẫn còn
              // trong DB nhưng không hiển thị ở list quản lý).
              // Dùng mode 'refresh' (thay vì 'initial') để KHÔNG che list bằng
              // spinner full-screen — list vẫn hiện, chỉ có indicator kéo-refresh.
              if (navigation.isFocused()) fetchJobs(null, keywordRef.current, 'refresh');
            } catch (err: any) {
              Alert.alert('Lỗi', err.response?.data?.message || 'Không thể xoá tin tuyển dụng');
            } finally {
              deleting.current = null;
              setDeletingId(null);
            }
          },
        },
      ],
    );
  }, [fetchJobs, navigation, isWeb]);

  const waitingForStatus = !allMode && selectedStatuses.length === 0;
  const busy = loading || refreshing || loadingMore;
  const searchDisabled = isWeb && (waitingForStatus || (busy && search.trim() === appliedSearch));
  const resetFilters = () => {
    statusesRef.current = null;
    setAllMode(true);
    setSelectedStatuses([]);
    handleClearSearch();
  };

  const renderJob = ({ item }: { item: JobResponse }) => {
    const actions = (
      <>
        <TouchableOpacity
          onPress={() => navigation.navigate('JobForm', { jobId: item.id })}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`Sửa tin ${item.title}`}
          style={[styles.jobEditBtn, isWeb && web.iconButton]}
        >
          <Ionicons name="create-outline" size={18} color="#4F46E5" />
        </TouchableOpacity>
        {!item.deleted && (
          <TouchableOpacity
            onPress={() => handleDeleteJob(item)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={`Xoá tin ${item.title}`}
            disabled={isWeb && deletingId !== null}
            style={[styles.jobDeleteBtn, isWeb && web.iconButton, isWeb && deletingId !== null && web.disabled]}
          >
            <Ionicons name={isWeb && deletingId === item.id ? 'hourglass-outline' : 'trash-outline'} size={18} color="#EF4444" />
          </TouchableOpacity>
        )}
      </>
    );
    const meta = (
      <View style={styles.jobMeta}>
        <View style={[styles.metaItem, isWeb && web.metaItem]}>
          <Ionicons name="location-outline" size={14} color="#6B7280" />
          <Text style={[styles.metaText, isWeb && web.metaText]}>{getCityLabel(item.city)}</Text>
        </View>
        {(item.salaryMin != null || isWeb) && (
          <View style={[styles.metaItem, isWeb && web.metaItem]}>
            <Ionicons name="cash-outline" size={14} color="#4F46E5" />
            <Text style={[styles.salaryText, isWeb && web.metaText]}>
              {isWeb && !item.salaryMin && !item.salaryMax ? 'Thoả thuận'
                : isWeb && !item.salaryMin ? `Đến ${formatSalary(item.salaryMax)} ${item.salaryCurrency ?? 'VND'}`
                : isWeb && !item.salaryMax ? `Từ ${formatSalary(item.salaryMin)} ${item.salaryCurrency ?? 'VND'}`
                : `${formatSalary(item.salaryMin)} - ${formatSalary(item.salaryMax)} ${item.salaryCurrency ?? ''}`}
            </Text>
          </View>
        )}
      </View>
    );
    const deadline = item.expiryDate?.split('-').reverse().join('/') || '—';
    const footer = (
      <View style={wide ? web.columns : styles.jobFooter}>
        <View style={[styles.metaItem, wide && web.applicants]}>
          <Ionicons name="people-outline" size={isWeb ? 17 : 14} color={isWeb ? '#4F46E5' : '#6B7280'} />
          {isWeb ? (
            <Link<RootStackParamList> screen="Applicants" params={{ jobId: item.id }}
              href={`/company/applicants/${item.id}`} style={web.link}
              accessibilityLabel={`Xem ứng viên của ${item.title}, ${item.applyCount} lượt ứng tuyển`}>
              {item.applyCount?.toLocaleString('vi-VN') ?? '—'}{!wide && ' lượt ứng tuyển'}
            </Link>
          ) : <Text style={styles.metaText}>{item.applyCount} lượt ứng tuyển</Text>}
        </View>
        <View style={[styles.metaItem, wide && web.deadline]}>
          {!wide && <Ionicons name="time-outline" size={14} color="#6B7280" />}
          <Text style={[styles.metaText, isWeb && web.metaText]}>{!wide && 'Hết hạn: '}{deadline}</Text>
        </View>
      </View>
    );

    const title = isWeb ? (
      <Link<RootStackParamList> screen="JobDetail" params={{ jobId: item.id }}
        href={`/company/jobs/${item.id}`} style={web.jobTitle}>{item.title}</Link>
    ) : <Text style={styles.jobTitle} numberOfLines={1}>{item.title}</Text>;

    const content = (
      <>
        <View style={wide ? web.position : [styles.jobHeader, isWeb && web.wrap]}>
          {title}
          {wide ? meta : (
            <View style={styles.jobHeaderRight}>
              <StatusBadge job={item} />
              {actions}
            </View>
          )}
        </View>
        {wide ? <View style={web.status}><StatusBadge job={item} /></View> : meta}
        {footer}
        {wide && <View style={web.actions}>{actions}</View>}
      </>
    );
    // Web uses separate links and buttons so row actions never trigger a second navigation.
    return isWeb ? (
      <View style={wide ? web.row : [styles.jobCard, web.card]}>{content}</View>
    ) : (
      <TouchableOpacity style={styles.jobCard} activeOpacity={0.7}
        onPress={() => navigation.navigate('JobDetail', { jobId: item.id })}>
        {content}
      </TouchableOpacity>
    );
  };

  const retry = isWeb && error && jobs.length > 0 ? (
    <View style={web.error}>
      <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
      <TouchableOpacity accessibilityRole="button" style={web.button}
        onPress={() => fetchJobs(failedCursor, appliedSearch, failedCursor ? 'append' : 'refresh')}>
        <Text style={web.buttonText}>Thử lại</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  const chips = (
    <>
      {/* Chip "Tất cả" — active khi allMode */}
      <TouchableOpacity
        accessibilityRole="button" accessibilityState={{ selected: allMode }}
        style={[styles.filterChip, isWeb && web.chip, allMode && styles.filterChipActive]}
        onPress={handleTapAll}
      >
        <Text style={[styles.filterChipText, allMode && styles.filterChipTextActive]}>
          Tất cả
        </Text>
      </TouchableOpacity>

      {/* Chips từng status — KHOÁ khi đang chọn "Tất cả" (theo yêu cầu) */}
      {STATUS_FILTERS.map((f) => {
        const active = !allMode && selectedStatuses.includes(f.value);
        return (
          <TouchableOpacity
            key={f.value}
            accessibilityRole="button" accessibilityState={{ selected: active, disabled: allMode }}
            style={[
              styles.filterChip, isWeb && web.chip,
              active && styles.filterChipActive,
              allMode && (isWeb ? web.inactive : styles.filterChipDisabled),   // mờ khi đang ALL
            ]}
            disabled={allMode}                        // không chọn được khi ALL
            onPress={() => handleToggleStatus(f.value)}
          >
            <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        );
      })}
      {isWeb && (appliedSearch || !allMode) && (
        <TouchableOpacity accessibilityRole="button" style={web.button} onPress={resetFilters}>
          <Text style={web.buttonText}>Xoá bộ lọc</Text>
        </TouchableOpacity>
      )}
    </>
  );

  const controls = (
    <>
      <View style={[styles.header, isWeb && web.header]}>
        {isTab ? (
          !isWeb && <View style={styles.backButton} />
        ) : (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại"
            onPress={() => navigation.goBack()} style={isWeb ? web.iconButton : styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={isWeb ? "#475569" : "#fff"} />
          </TouchableOpacity>
        )}
        <Text accessibilityRole="header" style={[styles.headerTitle, isWeb && web.heading]}>Quản lý tin tuyển dụng</Text>
        {isWeb && (
          <TouchableOpacity accessibilityRole="button" disabled={busy || waitingForStatus}
            style={[web.button, (busy || waitingForStatus) && web.disabled]}
            onPress={() => fetchJobs(null, appliedSearch, 'refresh')}>
            {refreshing ? <ActivityIndicator size="small" color="#4F46E5" /> : <Ionicons name="refresh-outline" size={18} color="#4F46E5" />}
            <Text style={web.buttonText}>Làm mới</Text>
          </TouchableOpacity>
        )}
        {/* Nút "+" → mở JobFormScreen (đăng tin tuyển dụng mới) */}
        <TouchableOpacity
          accessibilityRole="button" accessibilityLabel="Đăng tin mới"
          style={isWeb ? [web.button, web.primary] : styles.backButton}
          onPress={() => navigation.navigate('JobForm')}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="add" size={isWeb ? 21 : 26} color="#fff" />
          {isWeb && <Text style={styles.searchButtonText}>Đăng tin mới</Text>}
        </TouchableOpacity>
      </View>

      {/* ===== Search bar ===== */}
      <View style={[styles.searchBar, isWeb && web.search, isWeb && searchFocused && web.focused]}>
        <Ionicons name="search-outline" size={20} color="#9CA3AF" />
        <TextInput
          style={[styles.searchInput, isWeb && web.input]}
          accessibilityLabel="Tìm theo tiêu đề tin"
          onFocus={isWeb ? () => setSearchFocused(true) : undefined}
          onBlur={isWeb ? () => setSearchFocused(false) : undefined}
          placeholder={isWeb ? 'Tìm theo tiêu đề tin' : 'Tìm theo tên job...'}
          placeholderTextColor="#9CA3AF"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          onSubmitEditing={searchDisabled ? undefined : handleSearch}
        />
        {(search.length > 0 || (isWeb && !!appliedSearch)) && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Xoá từ khoá" onPress={handleClearSearch} hitSlop={8}>
            <Ionicons name="close-circle" size={20} color="#9CA3AF" />
          </TouchableOpacity>
        )}
        <TouchableOpacity accessibilityRole="button" disabled={searchDisabled}
          style={[styles.searchButton, isWeb && web.submit, searchDisabled && web.disabled]} onPress={handleSearch}>
          <Text style={styles.searchButtonText}>Tìm</Text>
        </TouchableOpacity>
      </View>

      {/* ===== Bộ lọc trạng thái ===== */}
      <View style={[styles.filterWrap, isWeb && web.filters]}>
        {isWeb ? (
          <View style={[styles.filterRow, web.wrap]}>{chips}</View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {chips}
          </ScrollView>
        )}
        {/* Gợi ý nhỏ dưới chips */}
        <Text style={[styles.filterHint, isWeb && web.hint]}>
          {waitingForStatus
            ? 'Chọn ít nhất 1 trạng thái để lọc'
            : allMode
              ? 'Bỏ chọn "Tất cả" để lọc theo trạng thái'
              : `Đang lọc: ${selectedStatuses.map((s) => STATUS_META[s]?.label ?? s).join(', ')}`}
        </Text>
      </View>
      {isWeb && !failedCursor && retry}
      {wide && jobs.length > 0 && !loading && (
        <View style={[web.row, web.legend]}>
          <Text style={[web.caption, web.position]}>Vị trí tuyển dụng</Text>
          <Text style={[web.caption, web.status]}>Trạng thái</Text>
          <Text style={[web.caption, web.applicants]}>Ứng tuyển</Text>
          <Text style={[web.caption, web.deadline]}>Hạn nộp</Text>
          <Text style={[web.caption, web.actions]}>Thao tác</Text>
        </View>
      )}
    </>
  );

  const empty = loading || (isWeb && refreshing && !jobs.length) ? (
    // Spinner khi load lần đầu
    <View style={[styles.centerBox, isWeb && web.empty]}>
      <ActivityIndicator size="large" color="#4F46E5" />
    </View>
  ) : error && jobs.length === 0 ? (
    // Lỗi (vd: chưa có công ty) → hiện message + nút thử lại
    // Chỉ hiện error view khi CHƯA có job nào trong list.
    // Nếu append/refresh bị lỗi mà list đã có data → vẫn giữ list
    // (error chỉ được xoá ở lần fetch thành công tiếp theo).
    <View style={[styles.centerBox, isWeb && web.empty]}>
      <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
      <Text style={styles.errorText}>{error}</Text>
      <TouchableOpacity style={styles.retryButton} onPress={() => fetchJobs(null, appliedSearch, 'initial')}>
        <Text style={styles.retryText}>Thử lại</Text>
      </TouchableOpacity>
    </View>
  ) : waitingForStatus ? (
    // Bỏ "Tất cả" nhưng chưa chọn status nào → gợi ý chọn
    <View style={[styles.centerBox, isWeb && web.empty]}>
      <Ionicons name="funnel-outline" size={64} color="#E5E7EB" />
      <Text style={styles.emptyTitle}>Chọn trạng thái để lọc</Text>
      <Text style={styles.emptySubtext}>Chọn ít nhất 1 trạng thái bên trên</Text>
    </View>
  ) : (
    // Không có job nào thoả mãn filter hiện tại
    <View style={[styles.centerBox, isWeb && web.empty]}>
      <Ionicons name="briefcase-outline" size={64} color="#E5E7EB" />
      <Text style={styles.emptyTitle}>Không có tin tuyển dụng</Text>
      <Text style={styles.emptySubtext}>
        {appliedSearch || !allMode
          ? 'Không tìm thấy tin phù hợp với bộ lọc'
          : 'Hãy đăng tin đầu tiên cho công ty của bạn'}
      </Text>
    </View>
  );

  return (
    <View style={[styles.container, isWeb && web.page]}>
      {!isWeb && controls}
      <FlatList
        data={loading ? [] : jobs}
        keyExtractor={item => String(item.id)}
        renderItem={renderJob}
        ListHeaderComponent={isWeb ? controls : null}
        ListEmptyComponent={empty}
        contentContainerStyle={[
          styles.listContent, { flexGrow: 1 }, isWeb && web.list,
          isWeb && width < webLayout.tablet && web.compact,
        ]}
        showsVerticalScrollIndicator={isWeb}
        refreshControl={isWeb ? undefined : (
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchJobs(null, appliedSearch, 'refresh')}
            colors={['#4F46E5']} tintColor="#4F46E5" />
        )}
        onEndReached={isWeb ? undefined : handleLoadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loading || !jobs.length ? null : isWeb ? (
          <>
            {!!failedCursor && retry}
            <View style={web.bottom}>
              <Text accessibilityLiveRegion="polite" style={web.hint}>
                Đã tải {jobs.length.toLocaleString('vi-VN')} tin{appliedSearch && ` cho “${appliedSearch}”`}
              </Text>
              {nextCursor && !error && (
                <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={handleLoadMore}
                  style={[web.button, busy && web.disabled]}>
                  {loadingMore ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="chevron-down" size={17} color="#4F46E5" />}
                  <Text style={web.buttonText}>{loadingMore ? 'Đang tải…' : 'Tải thêm'}</Text>
                </TouchableOpacity>
              )}
            </View>
          </>
        ) : loadingMore ? (
          <ActivityIndicator style={styles.footerLoader} color="#4F46E5" />
        ) : !nextCursor ? (
          <Text style={styles.endText}>Đã hiển thị toàn bộ tin tuyển dụng</Text>
        ) : null}
      />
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

  // Search bar (đè lên header, giống pattern SearchScreen)
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: -12,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#111827',
    paddingVertical: 10,
  },
  searchButton: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  searchButtonText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  // Bộ lọc trạng thái
  filterWrap: { marginHorizontal: 16, marginTop: 12 },
  filterRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  filterChip: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  filterChipActive: { backgroundColor: '#4F46E5' },
  filterChipDisabled: { opacity: 0.45 },
  filterChipText: { fontSize: 13, color: '#6B7280', fontWeight: '600' },
  filterChipTextActive: { color: '#fff' },
  filterHint: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 8,
    marginBottom: 2,
  },

  // List
  listContent: { padding: 16, paddingTop: 8, paddingBottom: 32 },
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
    justifyContent: 'space-between',
    gap: 10,
  },
  jobHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  jobEditBtn: {
    padding: 4,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
  },
  jobDeleteBtn: {
    padding: 4,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
  },
  jobTitle: { fontSize: 16, fontWeight: '700', color: '#111827', flex: 1 },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeText: { fontSize: 11, fontWeight: '700' },

  jobMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 10,
  },
  jobFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 13, color: '#6B7280' },
  salaryText: { fontSize: 13, color: '#4F46E5', fontWeight: '600' },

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
  page: { backgroundColor: '#F6F8FC' },
  list: { width: '100%', maxWidth: webLayout.dashboard, alignSelf: 'center', padding: webLayout.gutter, paddingTop: 28 },
  compact: { paddingHorizontal: 12, paddingTop: 18 },
  header: { backgroundColor: 'transparent', flexWrap: 'wrap', gap: 12, paddingHorizontal: 0, paddingTop: 0 },
  heading: { color: '#17223B', fontSize: 27, lineHeight: 35, flexGrow: 1, flexShrink: 1, flexBasis: 300 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 15,
    backgroundColor: '#fff', borderColor: '#DCE2EF', borderWidth: 1, borderRadius: 11, gap: 7 },
  buttonText: { color: '#4338CA', fontSize: 14, fontWeight: '600' },
  primary: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
  disabled: { opacity: 0.55 },
  search: { marginHorizontal: 0, marginTop: 0, paddingRight: 6, paddingVertical: 6,
    shadowOpacity: 0, borderWidth: 1, borderColor: '#D8DEEA' },
  focused: { borderColor: '#6366F1', shadowColor: '#4F46E5', shadowOpacity: 0.15 },
  input: { minWidth: 0, fontSize: webLayout.bodySize },
  submit: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18 },
  filters: { marginHorizontal: 0, marginVertical: 16 },
  wrap: { flexWrap: 'wrap' },
  chip: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: '#DEE4EF' },
  inactive: { backgroundColor: '#F1F5F9' },
  hint: { color: '#52617A', fontSize: 14, flexShrink: 1 },
  error: { backgroundColor: '#FFF1F2', padding: 14, borderRadius: 12, gap: 8, alignItems: 'center', marginVertical: 10 },
  empty: { minHeight: 220 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', gap: 14, paddingHorizontal: 20,
    paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: '#E4E9F2' },
  legend: { backgroundColor: '#EEF2FF', borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingVertical: 14 },
  caption: { color: '#475569', fontWeight: '700', fontSize: 13 },
  position: { flex: 1, minWidth: 0 },
  status: { width: 120, alignItems: 'flex-start' },
  columns: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  applicants: { width: 104 },
  deadline: { width: 115 },
  actions: { flexDirection: 'row', width: 98, gap: 10, alignItems: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  jobTitle: { fontSize: 16, lineHeight: 23, fontWeight: '700', color: '#17223B', flexShrink: 1, maxWidth: '100%' },
  link: { color: '#4338CA', fontSize: 14, fontWeight: '600', paddingVertical: 10, flexShrink: 1 },
  card: { borderWidth: 1, borderColor: '#E4E9F2', shadowOpacity: 0 },
  metaItem: { maxWidth: '100%', flexShrink: 1 },
  metaText: { flexShrink: 1, fontSize: 14 },
  bottom: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 16 },
});
