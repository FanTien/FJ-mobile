// =====================================================================
// ApplicantsScreen — Danh sách ứng viên của 1 job (role COMPANY)
import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  Pressable,
  TouchableOpacity,
  RefreshControl,
  Image,
  ScrollView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useLinkProps, useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, ApplicationSummaryResponse } from '@/types';
import { getApplicationsByJob } from '@/services/applicationService';
import { getMyJobDetail } from '@/services/jobService';
import { webLayout } from '@/config/layout';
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

type LoadMode = 'initial' | 'refresh' | 'append';
const isWeb = Platform.OS === 'web';

export default function ApplicantsScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'Applicants'>>();
  // Reset filters, pagination and private data if a browser navigation changes the job.
  return <ApplicantsList key={route.params.jobId} jobId={route.params.jobId} />;
}

function ApplicantsList({ jobId }: { jobId: number }) {
  const navigation = useNavigation<ApplicantsNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const compact = isWeb && width < webLayout.tablet;
  const [title, setTitle] = useState('');
  const titleRequest = useRef(0);
  const [applicants, setApplicants] = useState<ApplicationSummaryResponse[]>([]);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [mode, setMode] = useState<LoadMode | null>('initial');
  const [failure, setFailure] = useState<{ page: number; message: string } | null>(null);
  const requestId = useRef(0);
  const pending = useRef(false);
  const pageRef = useRef(0);

  // The applications endpoint has no job title. Filter changes only refetch the list.
  const loadTitle = useCallback(async () => {
    if (!isWeb) return;
    const id = ++titleRequest.current;
    try {
      const job = await getMyJobDetail(jobId);
      if (id === titleRequest.current) setTitle(job.title);
    } catch (err: any) {
      if (id === titleRequest.current && [401, 403, 404].includes(err.response?.status)) {
        setTitle('');
      }
    }
  }, [jobId]);

  useFocusEffect(useCallback(() => {
    void loadTitle();
    return () => { titleRequest.current++; };
  }, [loadTitle]));

  const fetchPage = useCallback(async (page: number, action: LoadMode) => {
    if (pending.current) return;
    pending.current = true;
    const id = ++requestId.current;
    setMode(action);
    setFailure(null);
    try {
      const result = await getApplicationsByJob({
        jobId, status: statusFilter ?? undefined, page, size: 20,
      });
      if (id !== requestId.current) return;
      setApplicants(previous => {
        if (action !== 'append') return result.items;
        // New submissions can shift the offset between two pages.
        const rows = new Map(previous.map(item => [item.id, item] as const));
        for (const item of result.items) rows.set(item.id, item);
        return Array.from(rows.values());
      });
      pageRef.current = page;
      setTotal(result.totalItems);
      setHasNext(result.hasNext);
    } catch (err: any) {
      if (id !== requestId.current) return;
      const denied = [401, 403, 404].includes(err.response?.status);
      if (denied) {
        titleRequest.current++;
        setTitle('');
        setApplicants([]);
        setTotal(null);
        setHasNext(false);
      }
      setFailure({
        page: denied ? 0 : page,
        message: err.response?.data?.message || 'Không thể tải danh sách ứng viên',
      });
    } finally {
      if (id === requestId.current) {
        pending.current = false;
        setMode(null);
      }
    }
  }, [jobId, statusFilter]);

  useFocusEffect(useCallback(() => {
    void fetchPage(0, 'initial');
    return () => {
      requestId.current++;
      pending.current = false;
    };
  }, [fetchPage]));

  const handleChangeFilter = (value: string | null) => {
    if (value === statusFilter) return;
    requestId.current++;
    setMode('initial');
    setFailure(null);
    setApplicants([]);
    setTotal(null);
    setHasNext(false);
    pageRef.current = 0;
    setStatusFilter(value);
  };

  const refresh = () => {
    if (pending.current) return;
    void loadTitle();
    void fetchPage(0, 'refresh');
  };
  const handleLoadMore = () => {
    if (hasNext && !mode && !failure) void fetchPage(pageRef.current + 1, 'append');
  };
  const retry = () => {
    if (failure?.page) void fetchPage(failure.page, 'append');
    else refresh();
  };

  const errorBanner = failure ? (
    <View style={web.error}>
      <Text accessibilityRole="alert" style={web.errorText}>{failure.message}</Text>
      <TouchableOpacity accessibilityRole="button" style={web.button} onPress={retry}>
        <Text style={web.action}>Thử lại</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  const chips = STATUS_FILTERS.map((f) => {
    const active = statusFilter === f.value;
    return (
      <TouchableOpacity
        key={f.label}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        style={[styles.filterChip, isWeb && web.chip, active && styles.filterChipActive]}
        onPress={() => handleChangeFilter(f.value)}
        activeOpacity={0.7}
      >
        <Text style={[styles.filterChipText, isWeb && web.chipText, active && styles.filterChipTextActive]}>
          {isWeb && f.value ? STATUS_META[f.value].label : f.label}
        </Text>
      </TouchableOpacity>
    );
  });
  const controls = (
    <>
      <View style={[styles.header, isWeb && web.header]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại"
          style={isWeb ? web.button : styles.backButton}
          onPress={() => navigation.goBack()} hitSlop={8}>
          <Ionicons name="arrow-back" size={24} color={isWeb ? '#475569' : '#fff'} />
        </TouchableOpacity>
        <View style={isWeb && web.heading}>
          <Text accessibilityRole="header" style={[styles.headerTitle, isWeb && web.title, compact && web.smallTitle]}>
            {isWeb ? 'Danh sách ứng viên' : 'Ứng viên'}
          </Text>
          {isWeb && <Text style={web.subtitle}>{title || `Tin tuyển dụng #${jobId}`}</Text>}
        </View>
        {isWeb ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Làm mới danh sách ứng viên"
            onPress={refresh} disabled={!!mode} style={[web.button, !!mode && web.disabled]}>
            {mode === 'refresh' ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={19} color="#4F46E5" />}
            {!compact && <Text style={web.action}>Làm mới</Text>}
          </TouchableOpacity>
        ) : <View style={styles.backButton} />}
      </View>

      <View style={[styles.filterWrap, isWeb && web.filters]}>
        {isWeb ? (
          <View style={web.filterRow}>{chips}</View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {chips}
          </ScrollView>
        )}
      </View>
      {isWeb && mode !== 'initial' && total != null && (
        <Text accessibilityLiveRegion="polite" style={web.summary}>
          {total.toLocaleString('vi-VN')} hồ sơ{statusFilter ? ' · ' + STATUS_META[statusFilter].label : ''}
        </Text>
      )}
      {failure?.page === 0 && applicants.length > 0 && errorBanner}
      {wide && mode !== 'initial' && applicants.length > 0 && (
        <View style={[web.row, web.legend]}>
          <Text style={[web.caption, web.identity]}>Ứng viên</Text>
          <Text style={[web.caption, web.status]}>Trạng thái</Text>
          <Text style={[web.caption, web.date]}>Ngày ứng tuyển</Text>
          <Text style={[web.caption, web.cv]}>CV đính kèm</Text>
          <View style={web.arrow} />
        </View>
      )}
    </>
  );

  const empty = mode ? (
    <View style={[styles.centerBox, isWeb && web.empty]}>
      <ActivityIndicator accessibilityLabel="Đang tải danh sách ứng viên" size="large" color="#4F46E5" />
    </View>
  ) : failure ? (
    <View style={[styles.centerBox, isWeb && web.empty]}>
      <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
      <Text accessibilityRole="alert" style={styles.errorText}>{failure.message}</Text>
      <TouchableOpacity accessibilityRole="button" style={styles.retryButton} onPress={retry}>
        <Text style={styles.retryText}>Thử lại</Text>
      </TouchableOpacity>
    </View>
  ) : (
    <View style={[styles.centerBox, isWeb && web.empty]}>
      <Ionicons name="people-outline" size={64} color={isWeb ? '#818CF8' : '#E5E7EB'} />
      <Text style={[styles.emptyTitle, isWeb && web.center]}>
        {statusFilter ? 'Không có ứng viên ở trạng thái này' : 'Chưa có ai ứng tuyển'}
      </Text>
      <Text style={[styles.emptySubtext, isWeb && web.secondary]}>
        {statusFilter ? 'Thử chuyển sang bộ lọc khác để xem thêm.' : 'Khi có ứng viên ứng tuyển, họ sẽ xuất hiện ở đây.'}
      </Text>
      {isWeb && statusFilter && (
        <TouchableOpacity accessibilityRole="button" style={web.button} onPress={() => handleChangeFilter(null)}>
          <Text style={web.action}>Xem tất cả</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <View style={[styles.container, isWeb && web.page]}>
      {!isWeb && controls}
      <FlatList
        data={mode === 'initial' ? [] : applicants}
        keyExtractor={item => String(item.id)}
        renderItem={({ item }) => <ApplicantRow item={item} wide={wide} />}
        ListHeaderComponent={isWeb ? controls : null}
        ListEmptyComponent={empty}
        contentContainerStyle={[styles.listContent, { flexGrow: 1 }, isWeb && web.list, compact && web.compact]}
        showsVerticalScrollIndicator={isWeb}
        refreshControl={isWeb ? undefined : (
          <RefreshControl refreshing={mode === 'refresh'} onRefresh={refresh}
            colors={['#4F46E5']} tintColor="#4F46E5" />
        )}
        onEndReached={isWeb ? undefined : handleLoadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={mode === 'initial' || !applicants.length ? null : failure ? (
          failure.page > 0 ? errorBanner : null
        ) : mode === 'append' ? (
          <ActivityIndicator style={styles.footerLoader} color="#4F46E5" />
        ) : isWeb && hasNext ? (
          <TouchableOpacity accessibilityRole="button" disabled={!!mode}
            style={[web.button, web.more, !!mode && web.disabled]} onPress={handleLoadMore}>
            <Text style={web.action}>Tải thêm ứng viên</Text>
            <Ionicons name="chevron-down" size={17} color="#4F46E5" />
          </TouchableOpacity>
        ) : !hasNext ? (
          <Text style={[styles.endText, isWeb && web.secondary]}>Đã hiển thị toàn bộ ứng viên</Text>
        ) : null}
      />
    </View>
  );
}

function ApplicantRow({ item, wide }: { item: ApplicationSummaryResponse; wide: boolean }) {
  const link = useLinkProps<RootStackParamList>({
    screen: 'ApplicantDetail', params: { applicationId: item.id },
  });
  const [brokenAvatar, setBrokenAvatar] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const privateProfile = !item.isPublic;
  const name = privateProfile ? 'Ẩn thông tin' : item.fullName?.trim() || 'Ứng viên';
  const status = STATUS_META[item.status] ?? { label: item.status, bg: '#F3F4F6', text: '#6B7280' };
  const date = formatAppliedAt(item.appliedAt) || '—';
  const badge = (
    <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
      <Text style={[styles.statusBadgeText, { color: status.text }, isWeb && web.statusText]}>{status.label}</Text>
    </View>
  );
  const arrow = <Ionicons name="chevron-forward" size={isWeb ? 19 : 16} color={isWeb ? '#4F46E5' : '#D1D5DB'} />;

  return (
    <Pressable
      {...link}
      accessibilityLabel={isWeb ? `Xem hồ sơ ${name}, ${status.label}, ứng tuyển lúc ${date}, ${item.cvUrl ? 'có CV' : 'không có CV'}` : undefined}
      onFocus={isWeb ? () => setFocused(true) : undefined}
      onBlur={isWeb ? () => setFocused(false) : undefined}
      onHoverIn={isWeb ? () => setHovered(true) : undefined}
      onHoverOut={isWeb ? () => setHovered(false) : undefined}
      style={({ pressed }) => [wide ? web.row : styles.card, isWeb && !wide && web.card,
        hovered && web.hovered, focused && web.focused, pressed && { opacity: 0.7 }]}
    >
      <View style={[styles.cardHeader, wide && web.identity]}>
        {!privateProfile && item.avatarUrl && brokenAvatar !== item.avatarUrl ? (
          <Image source={{ uri: item.avatarUrl }} style={styles.avatarImage}
            onError={() => setBrokenAvatar(item.avatarUrl)} />
        ) : (
          <View style={[styles.avatarWrap, privateProfile && styles.avatarPrivate]}>
            {privateProfile ? (
              <Ionicons name="eye-off-outline" size={18} color="#64748B" />
            ) : <Text style={styles.avatarText} numberOfLines={1}>{name[0]}</Text>}
          </View>
        )}
        <View style={[styles.cardInfo, isWeb && web.info]}>
          <Text style={styles.name} numberOfLines={isWeb ? undefined : 1}>{name}</Text>
          {privateProfile ? (
            <Text style={[styles.privateHint, isWeb && web.secondary]}>Ứng viên ẩn thông tin cá nhân</Text>
          ) : item.email ? (
            <Text style={[styles.email, isWeb && web.secondary]} numberOfLines={isWeb ? undefined : 1}>{item.email}</Text>
          ) : null}
        </View>
        {!isWeb && badge}
        {isWeb && !wide && arrow}
      </View>
      {!isWeb && <View style={styles.cardChevron}>{arrow}</View>}
      {wide && <View style={web.status}>{badge}</View>}
      <View style={wide ? web.columns : styles.cardFooter}>
        {isWeb && !wide && badge}
        <View style={[styles.metaItem, wide && web.date]}>
          <Ionicons name="time-outline" size={isWeb ? 16 : 13} color={isWeb ? '#64748B' : '#9CA3AF'} />
          <Text style={[styles.metaText, isWeb && web.secondary]}>{!wide && 'Ứng tuyển lúc '}{date}</Text>
        </View>
        <View style={[styles.metaItem, wide && web.cv]}>
          <Ionicons name={item.cvUrl ? 'document-attach' : 'document-outline'}
            size={isWeb ? 16 : 13} color={item.cvUrl ? '#4F46E5' : isWeb ? '#64748B' : '#D1D5DB'} />
          <Text style={[styles.metaText, isWeb && web.secondary, !!item.cvUrl && styles.metaTextHasCv]}>
            {item.cvUrl ? 'Có CV' : 'Không có CV'}
          </Text>
        </View>
      </View>
      {wide && <View style={web.arrow}>{arrow}</View>}
    </Pressable>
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

const web = StyleSheet.create({
  page: { backgroundColor: '#F6F8FC' },
  list: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: webLayout.gutter, paddingTop: 28 },
  compact: { paddingHorizontal: 12, paddingTop: 18 },
  header: { backgroundColor: 'transparent', gap: 14, paddingHorizontal: 0, paddingTop: 0, flexWrap: 'wrap' },
  heading: { flex: 1, minWidth: 0, gap: 5 },
  title: { color: '#17223B', fontSize: 27, lineHeight: 35 },
  smallTitle: { fontSize: 20, lineHeight: 27 },
  subtitle: { color: '#52617A', fontSize: 15, lineHeight: 22 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    minWidth: 44, minHeight: 44, paddingHorizontal: 11, backgroundColor: '#fff',
    borderColor: '#DCE2EF', borderWidth: 1, borderRadius: 11 },
  action: { fontSize: 14, fontWeight: '600', color: '#4338CA' },
  disabled: { opacity: 0.55 },
  filters: { marginHorizontal: 0, marginTop: 4, marginBottom: 18 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 22 },
  chipText: { fontSize: 14, color: '#475569' },
  summary: { fontSize: 14, lineHeight: 21, color: '#475569', fontWeight: '600', marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: '#fff',
    paddingHorizontal: 22, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: '#E4E9F2' },
  legend: { backgroundColor: '#EEF2FF', borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingVertical: 14 },
  caption: { color: '#475569', fontSize: 13, fontWeight: '700' },
  identity: { flex: 1, minWidth: 0 },
  info: { minWidth: 0 },
  status: { width: 148, alignItems: 'flex-start' },
  statusText: { color: '#25334A', fontSize: 13, lineHeight: 19 },
  columns: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  date: { width: 176 },
  cv: { width: 124 },
  arrow: { width: 20 },
  card: { borderColor: '#E4E9F2', borderWidth: 1, shadowOpacity: 0, elevation: 0 },
  hovered: { backgroundColor: '#F5F7FF' },
  focused: { backgroundColor: '#EEF2FF', borderColor: '#6366F1' },
  secondary: { color: '#52617A', fontSize: 14, lineHeight: 21, flexShrink: 1 },
  empty: { minHeight: 240 },
  center: { textAlign: 'center' },
  more: { alignSelf: 'center', marginVertical: 20, paddingHorizontal: 18 },
  error: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between',
    padding: 14, marginVertical: 12, gap: 10, borderRadius: 12, backgroundColor: '#FFF1F2' },
  errorText: { flexShrink: 1, color: '#B91C1C', fontSize: 14, lineHeight: 21 },
});
