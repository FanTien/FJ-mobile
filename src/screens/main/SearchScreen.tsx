import { Platform } from 'react-native';
// =====================================================================
// SearchScreen — Tìm kiếm việc làm (dành cho USER)
// =====================================================================
// Màn hình tab "Tìm kiếm" — cho phép user tìm việc theo từ khoá,
// lọc theo thành phố / cấp bậc / loại hình, và cuộn xem danh sách
// job có phân trang (page/size — OFFSET pagination).
//
// 📡 API dùng:
//   GET /api/v1/jobs   → searchJobs() (public — không cần token)
//     Params: search, city, seniority, jobType, page, size
//     - Chỉ trả job ACTIVE/EXPIRED chưa xoá
//     - Sort cố định createdAt DESC (BE tự quyết)
//     - Phân trang OFFSET: page bắt đầu 0, size mặc định 20
//
// 🎛️ Bộ lọc:
//   - search: từ khoá theo title (ô tìm kiếm, bấm Tìm mới áp dụng)
//   - city: dropdown chọn 1 trong 63 tỉnh/thành (enum name)
//   - seniority: dropdown chọn cấp bậc (INTERN...MANAGER)
//   - jobType: dropdown chọn loại hình (FULL_TIME...HYBRID)
//   Mỗi bộ lọc có thể "Tất cả" (= không lọc).
//
// 🔍 Cách hoạt động phân trang:
//   - Load trang đầu (page=0) khi màn hình focus / đổi filter
//   - Cuộn tới cuối list → load trang kế (page+1) nếu hasNext
//   - Refresh (kéo xuống) → load lại trang đầu

import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  Modal,
  Image,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { CompositeNavigationProp, RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainTabParamList, RootStackParamList, JobResponse } from '@/types';
import { searchJobs } from '@/services/jobService';
import { CITIES, getCityLabel } from '@/constants/cities';
import CompanySearchScreen from '@/screens/main/CompanySearchScreen';
import { Ionicons } from '@expo/vector-icons';
import { formatSalary } from '@/utils/format';
import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

// SearchScreen nằm trong Tab (MainTabParamList) nhưng navigate tới màn Stack
// (JobDetailUser) → cần CompositeNavigationProp kết hợp cả 2 navigator.
// Nếu chỉ dùng NativeStackNavigationProp<RootStackParamList, 'Search'> sẽ lỗi
// vì 'Search' không phải key của RootStackParamList.
type SearchNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Search'>,
  NativeStackNavigationProp<RootStackParamList>
>;

// Nhãn enum — khớp Seniority.java / JobType.java BE
const SENIORITY_OPTIONS: { value: string; label: string }[] = [
  { value: 'INTERN', label: 'Intern' },
  { value: 'FRESHER', label: 'Fresher' },
  { value: 'JUNIOR', label: 'Junior' },
  { value: 'MIDDLE', label: 'Middle' },
  { value: 'SENIOR', label: 'Senior' },
  { value: 'LEAD', label: 'Lead' },
  { value: 'MANAGER', label: 'Manager' },
];

const JOB_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'FULL_TIME', label: 'Toàn thời gian' },
  { value: 'PART_TIME', label: 'Bán thời gian' },
  { value: 'CONTRACT', label: 'Hợp đồng' },
  { value: 'INTERNSHIP', label: 'Thực tập' },
  { value: 'REMOTE', label: 'Remote' },
  { value: 'HYBRID', label: 'Hybrid' },
];

// Khoảng lương (VND) — preset cho filter Mức lương.
// BE lọc: job.salaryMax >= salaryMin AND job.salaryMin <= salaryMax.
const SALARY_OPTIONS: { label: string; min?: number; max?: number }[] = [
  { label: 'Dưới 10 triệu', max: 10_000_000 },
  { label: '10 - 20 triệu', min: 10_000_000, max: 20_000_000 },
  { label: '20 - 30 triệu', min: 20_000_000, max: 30_000_000 },
  { label: 'Trên 30 triệu', min: 30_000_000 },
];

// Tuỳ chọn sắp xếp — field phải nằm trong WHITELIST BE (JobQueryDSL.buildOrderSpecifiers).
const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: 'createdAt,desc', label: 'Mới nhất' },
  { value: 'salaryMax,desc', label: 'Lương cao nhất' },
  { value: 'salaryMin,asc', label: 'Lương thấp nhất' },
  { value: 'expiryDate,asc', label: 'Hết hạn sớm nhất' },
  { value: 'title,asc', label: 'Tên A-Z' },
];

// Badge trạng thái job (USER chỉ thấy Đang tuyển / Hết hạn)
const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  ACTIVE: { label: 'Đang tuyển', bg: '#D1FAE5', text: '#059669' },
  EXPIRED: { label: 'Hết hạn', bg: '#FEE2E2', text: '#DC2626' },
};

/** Loại dropdown đang mở */
type PickerKind = 'city' | 'seniority' | 'jobType' | 'salary' | 'sort' | null;

export default function SearchScreen() {
  const navigation = useNavigation<SearchNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;

  // route.params.initialMode: khi từ Trang chủ bấm card "Công ty" → mở thẳng
  // chế độ tìm công ty (navigate('Search', { initialMode: 'company' })).
  // Nếu undefined → mặc định tìm việc làm.
  const route = useRoute<RouteProp<MainTabParamList, 'Search'>>();

  // ---- State: dữ liệu list ----
  const [jobs, setJobs] = useState<JobResponse[]>([]);

  // ---- State: ô tìm kiếm ----
  const [search, setSearch] = useState('');           // Text đang gõ
  const appliedSearchRef = useRef('');                 // Search đã áp dụng

  // ---- State: bộ lọc ----
  const cityRef = useRef<string | null>(null);
  const seniorityRef = useRef<string | null>(null);
  const jobTypeRef = useRef<string | null>(null);
  // salaryRange: { label, min?, max? } — min/max gửi lên API (VND)
  const salaryRef = useRef<{ label: string; min?: number; max?: number } | null>(null);
  // sort: 'field,direction' (vd 'salaryMax,desc') — null = mặc định createdAt DESC
  const sortRef = useRef<string | null>(null);
  const [city, setCity] = useState<string | null>(null);          // mirror cho UI
  const [seniority, setSeniority] = useState<string | null>(null);
  const [jobType, setJobType] = useState<string | null>(null);
  const [salaryRange, setSalaryRange] = useState<{ label: string; min?: number; max?: number } | null>(null);
  const [sortOpt, setSortOpt] = useState<string | null>(null);

  // ---- State: phân trang OFFSET ----
  const pageRef = useRef(0);
  const [hasNext, setHasNext] = useState(false);

  // ---- State: trạng thái UI ----
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [picker, setPicker] = useState<PickerKind>(null);
  const request = useRef(0);
  const pending = useRef(false);
  const failed = useRef<{ page: number; mode: 'initial' | 'refresh' | 'append' } | null>(null);
  const [total, setTotal] = useState<number | null>(null);

  // mode: 'job' — tìm việc làm (mặc định) | 'company' — tìm công ty
  // Khi chuyển sang 'company' → render CompanySearchScreen thay toàn bộ nội dung job
  // Khởi tạo từ route.params?.initialMode (vd bấm card "Công ty" trên Trang chủ).
  const [mode, setMode] = useState<'job' | 'company'>(
    route.params?.initialMode === 'company' ? 'company' : 'job',
  );

  // ⚠️ Quan trọng: tab Search có thể ĐÃ MOUNT (user từng vào) khi navigate lại
  // từ Trang chủ → useState initializer KHÔNG chạy lại → phải useEffect lắng nghe
  // param. Sau khi áp dụng thì setParams xoá param để lần sau navigate('Search')
  // không bị param cũ 'company' mắc kẹt (quay lại nhầm chế độ).
  useEffect(() => {
    if (route.params?.initialMode) {
      setMode(route.params.initialMode);
      if (Platform.OS !== 'web') navigation.setParams({ initialMode: undefined });
    }
  }, [route.params?.initialMode, navigation]);

  /**
   * fetchJobs — Tải 1 trang job (OFFSET pagination).
   *
   * @param page  Số trang cần tải (0 = trang đầu)
   * @param mode  'initial'/'refresh' (thay toàn bộ) | 'append' (thêm vào cuối)
   *
   * Bộ lọc đọc từ refs (identity ổn định → useFocusEffect không double-fetch).
   */
  const fetchJobs = useCallback(async (page: number, mode: 'initial' | 'refresh' | 'append') => {
    if (isWeb && mode === 'append' && pending.current) return;
    const id = ++request.current; pending.current = true; failed.current = null;
    if (isWeb) { setLoading(false); setRefreshing(false); setLoadingMore(false); }
    if (mode === 'append') setLoadingMore(true);
    else if (mode === 'refresh') setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const result = await searchJobs({
        search: appliedSearchRef.current || undefined,
        city: cityRef.current || undefined,
        seniority: seniorityRef.current || undefined,
        jobType: jobTypeRef.current || undefined,
        salaryMin: salaryRef.current?.min,
        salaryMax: salaryRef.current?.max,
        sort: sortRef.current || undefined,
        page,
        size: 20,
      });

      // append: nối vào cuối list cũ; initial/refresh: thay toàn bộ
      if (isWeb && id !== request.current) return;
      setTotal(result.totalItems);
      setJobs((prev) => (mode === 'append' ? [...prev, ...(isWeb ? result.items.filter(item => !prev.some(old => old.id === item.id)) : result.items)] : result.items));
      pageRef.current = page;
      setHasNext(result.hasNext);
    } catch (err: any) {
      if (isWeb && id !== request.current) return;
      failed.current = { page, mode };
      setError(err.response?.data?.message || 'Không thể tải danh sách việc làm');
    } finally {
      if (!isWeb || id === request.current) {
        pending.current = false; setLoading(false); setRefreshing(false); setLoadingMore(false);
      }
    }
  }, []);

  // ---- Load trang đầu mỗi khi màn hình được focus ----
  useFocusEffect(
    React.useCallback(() => {
      if (!isWeb || mode === 'job') fetchJobs(0, 'initial');
      return () => { if (isWeb) { request.current += 1; pending.current = false; } };
    }, [fetchJobs, ...(isWeb ? [mode] : [])]),
  );

  /** resetVàFetch — Xoá list cũ rồi tải lại từ trang đầu (khi đổi filter). */
  const resetAndFetch = useCallback((next: {
    search?: string;
    city?: string | null;
    seniority?: string | null;
    jobType?: string | null;
    salary?: { label: string; min?: number; max?: number } | null;
    sort?: string | null;
  }) => {
    if (next.search !== undefined) appliedSearchRef.current = next.search;
    if (next.city !== undefined) { cityRef.current = next.city; setCity(next.city); }
    if (next.seniority !== undefined) { seniorityRef.current = next.seniority; setSeniority(next.seniority); }
    if (next.jobType !== undefined) { jobTypeRef.current = next.jobType; setJobType(next.jobType); }
    if (next.salary !== undefined) { salaryRef.current = next.salary; setSalaryRange(next.salary); }
    if (next.sort !== undefined) { sortRef.current = next.sort; setSortOpt(next.sort); }
    setJobs([]); setTotal(null);
    fetchJobs(0, 'initial');
  }, [fetchJobs]);

  // ---- Handler: bấm nút Tìm kiếm ----
  const handleSearch = () => {
    resetAndFetch({ search: search.trim() });
  };

  // ---- Handler: xoá toàn bộ bộ lọc ----
  const handleClearAll = () => {
    setSearch('');
    resetAndFetch({ search: '', city: null, seniority: null, jobType: null, salary: null, sort: null });
  };

  // ---- Handler: cuộn tới cuối → load trang kế ----
  const handleLoadMore = () => {
    if (!hasNext || loadingMore || loading || refreshing || (isWeb && (pending.current || failed.current))) return;
    fetchJobs(pageRef.current + 1, 'append');
  };

  // ---- Render từng job card ----
  const renderJob = ({ item }: { item: JobResponse }) => {
    const statusMeta = STATUS_META[item.status] ?? { label: item.status, bg: '#F3F4F6', text: '#6B7280' };
    return (
      <TouchableOpacity
        style={[styles.jobCard, isWeb && web.card]} accessibilityRole="button" accessibilityLabel={`Xem ${item.title} tại ${item.companyName}`}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('JobDetailUser', { jobId: item.id })}
      >
        <View style={[styles.jobHeader, isWeb && web.wrap]}>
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
            <Text style={styles.jobTitle} numberOfLines={isWeb ? undefined : 2}>{item.title}</Text>
            <Text style={styles.companyName} numberOfLines={isWeb ? undefined : 1}>{item.companyName}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
            <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{statusMeta.label}</Text>
          </View>
        </View>

        <View style={styles.jobMeta}>
          <View style={styles.metaItem}>
            <Ionicons name="location-outline" size={14} color="#6B7280" />
            <Text style={styles.metaText}>{getCityLabel(item.city)}</Text>
          </View>
          {item.salaryMin != null && (
            <View style={styles.metaItem}>
              <Ionicons name="cash-outline" size={14} color="#4F46E5" />
              <Text style={styles.salaryText}>
                {formatSalary(item.salaryMin)} - {formatSalary(item.salaryMax)} {item.salaryCurrency}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.jobFooter}>
          <View style={styles.metaItem}>
            <Ionicons name="time-outline" size={14} color="#6B7280" />
            <Text style={styles.metaText}>
              Hết hạn: {item.expiryDate ? item.expiryDate.split('-').reverse().join('/') : '-'}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons name="people-outline" size={14} color="#6B7280" />
            <Text style={styles.metaText}>{item.applyCount} lượt ứng tuyển</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* ===== Header + Segment toggle (Việc làm | Công ty) ===== */}
      <View style={[styles.header, isWeb && web.header]}>
        <Text accessibilityRole="header" style={[styles.headerTitle, isWeb && web.title]}>Tìm kiếm</Text>
        <View style={[styles.segmentWrap, isWeb && web.segmentWrap]}>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'job' }}
            style={[styles.segmentBtn, mode === 'job' && styles.segmentBtnActive, isWeb && web.segmentBtn, isWeb && mode === 'job' && web.segmentActive]}
            onPress={() => Platform.OS === 'web' ? navigation.setParams({ initialMode: 'job' }) : setMode('job')}
          >
            <Ionicons name="briefcase-outline" size={isWeb ? 18 : 15} color={isWeb ? (mode === 'job' ? '#fff' : '#475569') : mode === 'job' ? '#fff' : '#C7D2FE'} />
            <Text style={[styles.segmentText, mode === 'job' && styles.segmentTextActive, isWeb && web.segmentText, isWeb && mode === 'job' && web.segmentTextActive]}>Việc làm</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'company' }}
            style={[styles.segmentBtn, mode === 'company' && styles.segmentBtnActive, isWeb && web.segmentBtn, isWeb && mode === 'company' && web.segmentActive]}
            onPress={() => Platform.OS === 'web' ? navigation.setParams({ initialMode: 'company' }) : setMode('company')}
          >
            <Ionicons name="business-outline" size={isWeb ? 18 : 15} color={isWeb ? (mode === 'company' ? '#fff' : '#475569') : mode === 'company' ? '#fff' : '#C7D2FE'} />
            <Text style={[styles.segmentText, mode === 'company' && styles.segmentTextActive, isWeb && web.segmentText, isWeb && mode === 'company' && web.segmentTextActive]}>Công ty</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ===== Nội dung: việc làm (mặc định) / công ty ===== */}
      {mode === 'company' ? (
        <CompanySearchScreen />
      ) : (
        <>
      <View style={[{ flex: 1 }, isWeb && web.shell]}>
       {/* ===== Search bar ===== */}
      <View style={[styles.searchBar, isWeb && web.search]}>
        <Ionicons name="search-outline" size={20} color="#9CA3AF" />
        <TextInput
          style={styles.searchInput}
          accessibilityLabel="Từ khoá tìm việc" placeholder="Tìm kiếm theo tên job, công ty..."
          placeholderTextColor="#9CA3AF"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          onSubmitEditing={handleSearch}
        />
        <TouchableOpacity style={styles.searchButton} onPress={handleSearch}>
          <Text style={styles.searchButtonText}>Tìm</Text>
        </TouchableOpacity>
      </View>

      <View style={isWeb ? [web.columns, !wide && web.stacked] : { flex: 1 }}>
       {/* ===== Bộ lọc ===== */}
      <View style={[styles.filterWrap, isWeb && web.filters, isWeb && !wide && web.filtersNarrow]}>
        <ScrollView
          horizontal={!wide}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.filterRow, wide && web.filterColumn]}
        >
          {/* Thành phố */}
          <FilterChip
            active={city != null}
            icon="location-outline"
            label={city ? getCityLabel(city) : 'Thành phố'}
            onPress={() => setPicker('city')}
            onClear={city ? () => resetAndFetch({ city: null }) : undefined}
          />

          {/* Cấp bậc */}
          <FilterChip
            active={seniority != null}
            icon="bar-chart-outline"
            label={seniority ? SENIORITY_OPTIONS.find((o) => o.value === seniority)?.label ?? 'Cấp bậc' : 'Cấp bậc'}
            onPress={() => setPicker('seniority')}
            onClear={seniority ? () => resetAndFetch({ seniority: null }) : undefined}
          />

          {/* Loại hình */}
          <FilterChip
            active={jobType != null}
            icon="time-outline"
            label={jobType ? JOB_TYPE_OPTIONS.find((o) => o.value === jobType)?.label ?? 'Loại hình' : 'Loại hình'}
            onPress={() => setPicker('jobType')}
            onClear={jobType ? () => resetAndFetch({ jobType: null }) : undefined}
          />

          {/* Mức lương */}
          <FilterChip
            active={salaryRange != null}
            icon="cash-outline"
            label={salaryRange?.label ?? 'Mức lương'}
            onPress={() => setPicker('salary')}
            onClear={salaryRange ? () => resetAndFetch({ salary: null }) : undefined}
          />

          {/* Sắp xếp */}
          <FilterChip
            active={sortOpt != null}
            icon="swap-vertical-outline"
            label={sortOpt ? SORT_OPTIONS.find((o) => o.value === sortOpt)?.label ?? 'Sắp xếp' : 'Sắp xếp'}
            onPress={() => setPicker('sort')}
            onClear={sortOpt ? () => resetAndFetch({ sort: null }) : undefined}
          />
        </ScrollView>

        {/* Nút xoá toàn bộ bộ lọc (chỉ hiện khi có ít nhất 1 filter đang bật) */}
        {(city || seniority || jobType || salaryRange || sortOpt || appliedSearchRef.current) && (
          <TouchableOpacity style={styles.clearAllBtn} onPress={handleClearAll}>
            <Ionicons name="refresh-outline" size={14} color="#4F46E5" />
            <Text style={styles.clearAllText}>Xoá bộ lọc</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={{ flex: 1, minWidth: 0, minHeight: 160 }}>
       {isWeb && <View style={web.resultHeader}><Text style={web.resultCount}>{total == null ? 'Kết quả tìm việc' : total + ' việc làm phù hợp'}</Text><TouchableOpacity accessibilityRole="button" disabled={loading || refreshing || loadingMore} style={web.action} onPress={() => fetchJobs(0, 'refresh')}><Text style={web.actionText}>{refreshing ? 'Đang tải…' : 'Làm mới'}</Text></TouchableOpacity></View>}
       {isWeb && error && <View style={web.error}><Text accessibilityRole="alert" style={web.errorText}>{error}</Text><TouchableOpacity accessibilityRole="button" disabled={loading || refreshing || loadingMore} style={web.action} onPress={() => { const retry = failed.current; if (retry) fetchJobs(retry.page, retry.mode); }}><Text style={web.actionText}>Thử lại</Text></TouchableOpacity></View>}
       {/* ===== Body ===== */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : error && jobs.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchJobs(0, 'initial')}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : jobs.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="search" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>Không tìm thấy việc làm</Text>
          <Text style={styles.emptySubtext}>
            {search || city || seniority || jobType || salaryRange || sortOpt
              ? 'Không có job nào phù hợp với bộ lọc. Hãy thử từ khoá khác.'
              : 'Hãy bắt đầu tìm kiếm cơ hội việc làm phù hợp với bạn.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderJob}
          contentContainerStyle={[styles.listContent, isWeb && web.list]}
          showsVerticalScrollIndicator={false}
          refreshControl={isWeb ? undefined : (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchJobs(0, 'refresh')}
              colors={['#4F46E5']}
              tintColor="#4F46E5"
            />
          )}
          onEndReached={isWeb ? undefined : handleLoadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={styles.footerLoader} color="#4F46E5" />
            ) : isWeb && hasNext ? <TouchableOpacity accessibilityRole="button" disabled={refreshing || !!error} style={web.action} onPress={handleLoadMore}><Text style={web.actionText}>Tải thêm việc làm</Text></TouchableOpacity> : !hasNext && jobs.length > 0 ? (
              <Text style={styles.endText}>Đã hiển thị toàn bộ việc làm</Text>
            ) : null
          }
        />
      )}

      </View>
       </View>
       </View>
       {/* ===== Modal chọn bộ lọc ===== */}
      <Modal
        visible={picker !== null}
        transparent
        animationType={isWeb ? 'fade' : 'slide'}
        onRequestClose={() => setPicker(null)}
      >
        <View style={[styles.modalOverlay, isWeb && web.overlay]}>
          <View style={[styles.modalContent, isWeb && web.dialog]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {picker === 'city' ? 'Chọn thành phố' : picker === 'seniority' ? 'Chọn cấp bậc' : picker === 'jobType' ? 'Chọn loại hình' : picker === 'salary' ? 'Chọn mức lương' : 'Sắp xếp theo'}
              </Text>
              <TouchableOpacity onPress={() => setPicker(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color="#6B7280" />
              </TouchableOpacity>
            </View>

            {/* Nút "Tất cả" — bỏ lọc hiện tại */}
            <TouchableOpacity
              style={[styles.optionItem, styles.optionAll]}
              onPress={() => {
                if (picker === 'city') resetAndFetch({ city: null });
                else if (picker === 'seniority') resetAndFetch({ seniority: null });
                else if (picker === 'jobType') resetAndFetch({ jobType: null });
                else if (picker === 'salary') resetAndFetch({ salary: null });
                else if (picker === 'sort') resetAndFetch({ sort: null });
                setPicker(null);
              }}
            >
              <Text style={styles.optionLabel}>Tất cả</Text>
            </TouchableOpacity>

            {/* Danh sách option — cuộn dọc nếu dài (vd: 63 tỉnh/thành) */}
            <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>
              {picker === 'city' &&
                CITIES.map((c) => {
                  const active = city === c.value;
                  return (
                    <TouchableOpacity
                      key={c.value}
                      style={[styles.optionItem, active && styles.optionItemActive]}
                      onPress={() => {
                        resetAndFetch({ city: c.value });
                        setPicker(null);
                      }}
                    >
                      <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{c.label}</Text>
                      {active && <Ionicons name="checkmark-circle" size={20} color="#4F46E5" />}
                    </TouchableOpacity>
                  );
                })}
              {picker === 'seniority' &&
                SENIORITY_OPTIONS.map((o) => {
                  const active = seniority === o.value;
                  return (
                    <TouchableOpacity
                      key={o.value}
                      style={[styles.optionItem, active && styles.optionItemActive]}
                      onPress={() => {
                        resetAndFetch({ seniority: o.value });
                        setPicker(null);
                      }}
                    >
                      <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{o.label}</Text>
                      {active && <Ionicons name="checkmark-circle" size={20} color="#4F46E5" />}
                    </TouchableOpacity>
                  );
                })}
              {picker === 'jobType' &&
                JOB_TYPE_OPTIONS.map((o) => {
                  const active = jobType === o.value;
                  return (
                    <TouchableOpacity
                      key={o.value}
                      style={[styles.optionItem, active && styles.optionItemActive]}
                      onPress={() => {
                        resetAndFetch({ jobType: o.value });
                        setPicker(null);
                      }}
                    >
                      <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{o.label}</Text>
                      {active && <Ionicons name="checkmark-circle" size={20} color="#4F46E5" />}
                    </TouchableOpacity>
                  );
                })}
              {picker === 'salary' &&
                SALARY_OPTIONS.map((s) => {
                  const active = salaryRange?.label === s.label;
                  return (
                    <TouchableOpacity
                      key={s.label}
                      style={[styles.optionItem, active && styles.optionItemActive]}
                      onPress={() => {
                        resetAndFetch({ salary: s });
                        setPicker(null);
                      }}
                    >
                      <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{s.label}</Text>
                      {active && <Ionicons name="checkmark-circle" size={20} color="#4F46E5" />}
                    </TouchableOpacity>
                  );
                })}
              {picker === 'sort' &&
                SORT_OPTIONS.map((o) => {
                  const active = sortOpt === o.value;
                  return (
                    <TouchableOpacity
                      key={o.value}
                      style={[styles.optionItem, active && styles.optionItemActive]}
                      onPress={() => {
                        resetAndFetch({ sort: o.value });
                        setPicker(null);
                      }}
                    >
                      <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{o.label}</Text>
                      {active && <Ionicons name="checkmark-circle" size={20} color="#4F46E5" />}
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>
          </View>
        </View>
      </Modal>
        </>
      )}
    </View>
  );
}

// ============================================================
//  HELPER COMPONENTS
// ============================================================

/**
 * FilterChip — Chip lọc có nút X (xóa filter) riêng biệt.
 *
 * ⚠️ KHÔNG lồng TouchableOpacity: nút X và vùng bấm chính là 2 sibling
 * (View bọc ngoài + 2 TouchableOpacity riêng). Lồng 2 Touchable vào nhau
 * sẽ gây lỗi "tap X cũng kích hoạt onPress của chip" (double-fire).
 */
function FilterChip({
  active,
  icon,
  label,
  onPress,
  onClear,
}: {
  active: boolean;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  onClear?: () => void;
}) {
  return (
    <View style={styles.filterChipWrap}>
      <TouchableOpacity
        style={[styles.filterChip, active && styles.filterChipActive]}
        onPress={onPress}
      >
        <Ionicons name={icon} size={14} color={active ? '#fff' : '#6B7280'} />
        <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text>
      </TouchableOpacity>
      {onClear && (
        // ⚠️ Màu X KHÔNG dùng trắng khi active: X nằm NGOÀI chip (trên nền sáng)
        // → trắng sẽ vô hình. Dùng indigo khi active cho nổi trên nền #F9FAFB.
        <TouchableOpacity onPress={onClear} hitSlop={8} style={styles.filterChipClear}>
          <Ionicons name="close-circle" size={16} color={active ? '#4F46E5' : '#9CA3AF'} />
        </TouchableOpacity>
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

  // Segment toggle Việc làm | Công ty
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 12,
    padding: 3,
    marginTop: 14,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 9,
  },
  segmentBtnActive: { backgroundColor: '#fff' },
  segmentText: { fontSize: 14, fontWeight: '600', color: '#C7D2FE' },
  segmentTextActive: { color: '#4F46E5' },

  // Search bar — KHÔNG còn đè lên header như trước (trước dùng marginTop: -20
  // để chồng lên header cũ). Giờ header đã có segment toggle Việc làm | Công ty
  // (cao hơn) → dùng marginTop dương để tránh che mất phần dưới của toggle.
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 16,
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

  // Bộ lọc
  filterWrap: { marginHorizontal: 16, marginTop: 12 },
  filterRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 4,
  },
  clearAllText: { fontSize: 13, color: '#4F46E5', fontWeight: '600' },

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
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },

  // Filter chip (X tách riêng — không lồng Touchable)
  filterChipWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  filterChipActive: { backgroundColor: '#4F46E5' },
  filterChipText: { fontSize: 13, color: '#6B7280', fontWeight: '600' },
  filterChipTextActive: { color: '#fff' },
  filterChipClear: { padding: 2 },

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

  // Modal picker
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 16,
    paddingBottom: 32,
    paddingHorizontal: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#111827' },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginTop: 6,
    backgroundColor: '#F9FAFB',
  },
  optionAll: { marginTop: 12 },
  optionItemActive: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  optionLabel: { fontSize: 15, color: '#374151' },
  optionLabelActive: { color: '#4F46E5', fontWeight: '600' },
});

const web = StyleSheet.create({
  segmentWrap: { backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#CBD5E1', padding: 4, gap: 4 },
  segmentBtn: { minHeight: 44 },
  segmentActive: { backgroundColor: '#4F46E5' },
  segmentText: { color: '#475569', fontSize: 15, fontWeight: '600' },
  segmentTextActive: { color: '#fff', fontWeight: '700' },
 header: { backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }, title: { color: '#17223B' }, shell: { width: '100%', maxWidth: webLayout.dashboard, alignSelf: 'center', padding: 18 }, search: { marginHorizontal: 0, marginTop: 0, marginBottom: 20, shadowOpacity: 0, elevation: 0 }, columns: { flex: 1, flexDirection: 'row', gap: 22, minHeight: 0 }, stacked: { flexDirection: 'column' }, filters: { width: 240, marginHorizontal: 0, marginTop: 0, padding: 16, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', maxHeight: 500 }, filtersNarrow: { width: '100%', maxHeight: 145 }, filterColumn: { flexDirection: 'column', alignItems: 'flex-start', gap: 14 }, card: { padding: 22, borderWidth: 1, borderColor: '#E2E8F0', shadowOpacity: 0, elevation: 0 }, wrap: { flexWrap: 'wrap' }, list: { paddingHorizontal: 0, paddingTop: 0 }, resultHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 }, resultCount: { color: '#334155', fontSize: 14, fontWeight: '600' }, action: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 }, actionText: { color: '#4F46E5', fontSize: 13, fontWeight: '600' }, error: { backgroundColor: '#FEF2F2', borderRadius: 12, padding: 12, marginBottom: 14 }, errorText: { color: '#B91C1C', fontSize: 13, lineHeight: 21 }, overlay: { justifyContent: 'center', alignItems: 'center', padding: 20 }, dialog: { width: '100%', maxWidth: 520, maxHeight: '85%', borderRadius: 18 },
});
