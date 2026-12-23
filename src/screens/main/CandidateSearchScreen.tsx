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
  Modal,
  Image,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainTabParamList, RootStackParamList, CandidateSummaryResponse } from '@/types';
import { searchCandidates } from '@/services/employeeService';
import { CITIES, getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';
import { webLayout } from '@/config/layout';

// Kỹ năng phổ biến cho modal lọc (preset tiện lợi — BE match theo tên chính xác)
const SKILL_OPTIONS: string[] = [
  'Java', 'Spring Boot', 'React', 'React Native', 'TypeScript',
  'Node.js', 'Python', 'Go', 'PostgreSQL', 'MySQL', 'Docker', 'AWS',
  'Flutter', '.NET', 'PHP', 'Kotlin', 'Swift', 'Kubernetes',
];

/** Loại modal đang mở */
type PickerKind = 'city' | 'skills' | null;

// CandidateSearchScreen là TAB (MainTabParamList) nhưng navigate tới màn Stack
// (EmployeePublicProfile) → cần CompositeNavigationProp kết hợp 2 navigator.
type CandidateSearchNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'CandidateSearch'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export default function CandidateSearchScreen() {
  const navigation = useNavigation<CandidateSearchNav>();
  const { width } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const wide = isWeb && width >= webLayout.desktop;
  const compact = isWeb && width < webLayout.tablet;

  // ---- State: dữ liệu list ----
  const [candidates, setCandidates] = useState<CandidateSummaryResponse[]>([]);

  // ---- State: ô tìm kiếm ----
  const [search, setSearch] = useState('');
  const appliedSearchRef = useRef('');   // Search đã áp dụng (sau khi bấm Tìm)

  // ---- State: bộ lọc ----
  const cityRef = useRef<string | null>(null);
  const skillsRef = useRef<string[]>([]);
  const openToWorkRef = useRef(false);
  const [city, setCity] = useState<string | null>(null);      // mirror UI
  const [skills, setSkills] = useState<string[]>([]);          // mirror UI
  const [openToWork, setOpenToWork] = useState(false);         // mirror UI

  // ---- State: phân trang OFFSET ----
  const pageRef = useRef(0);
  const [hasNext, setHasNext] = useState(false);

  // ---- State: trạng thái UI ----
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [picker, setPicker] = useState<PickerKind>(null);
  const requestId = useRef(0);
  const pendingPage = useRef(false);
  const failedPage = useRef<{ page: number; mode: 'initial' | 'refresh' | 'append' } | null>(null);
  const [total, setTotal] = useState<number | null>(null);

  /**
   * fetchCandidates — Tải 1 trang ứng viên (OFFSET pagination).
   *
   * @param page  Số trang cần tải (0 = trang đầu)
   * @param mode  'initial'/'refresh' (thay toàn bộ) | 'append' (thêm vào cuối)
   */
  const fetchCandidates = useCallback(async (page: number, mode: 'initial' | 'refresh' | 'append') => {
    if (isWeb && mode === 'append' && pendingPage.current) return;
    const request = ++requestId.current;
    pendingPage.current = true;
    failedPage.current = null;
    if (isWeb) { setLoading(false); setRefreshing(false); setLoadingMore(false); }
    if (mode === 'append') setLoadingMore(true);
    else if (mode === 'refresh') setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const result = await searchCandidates({
        search: appliedSearchRef.current || undefined,
        skills: skillsRef.current.length > 0 ? skillsRef.current.join(',') : undefined,
        city: cityRef.current || undefined,
        isOpenToWork: openToWorkRef.current || undefined,
        page,
        size: 20,
      });

      if (isWeb && request !== requestId.current) return;
      setTotal(result.totalItems);
      setCandidates((prev) => (mode === 'append' ? [...prev, ...result.items.filter((item) => !prev.some((existing) => existing.id === item.id))] : result.items));
      pageRef.current = page;
      setHasNext(result.hasNext);
    } catch (err: any) {
      if (isWeb && request !== requestId.current) return;
      failedPage.current = { page, mode };
      if (isWeb && [401, 403].includes(err.response?.status)) {
        setCandidates([]);
        setTotal(null);
        setHasNext(false);
      }
      setError(err.response?.data?.message || 'Không thể tải danh sách ứng viên');
    } finally {
      if (!isWeb || request === requestId.current) {
        pendingPage.current = false;
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [isWeb]);

  // ---- Load trang đầu mỗi khi màn hình được focus ----
  useFocusEffect(
    React.useCallback(() => {
      fetchCandidates(0, 'initial');
      return () => { if (isWeb) { requestId.current += 1; pendingPage.current = false; } };
    }, [fetchCandidates, isWeb]),
  );

  /** resetAndFetch — Xoá list cũ rồi tải lại từ trang đầu (khi đổi filter). */
  const resetAndFetch = useCallback((next: {
    search?: string;
    city?: string | null;
    skills?: string[];
    openToWork?: boolean;
  }) => {
    if (next.search !== undefined) appliedSearchRef.current = next.search;
    if (next.city !== undefined) { cityRef.current = next.city; setCity(next.city); }
    if (next.skills !== undefined) { skillsRef.current = next.skills; setSkills(next.skills); }
    if (next.openToWork !== undefined) { openToWorkRef.current = next.openToWork; setOpenToWork(next.openToWork); }
    setCandidates([]);
    setTotal(null);
    fetchCandidates(0, 'initial');
  }, [fetchCandidates]);

  // ---- Handler: bấm nút Tìm kiếm ----
  const handleSearch = () => {
    resetAndFetch({ search: search.trim() });
  };

  // ---- Handler: bật/tắt "Sẵn sàng làm việc" ----
  const handleToggleOpenToWork = () => {
    resetAndFetch({ openToWork: !openToWorkRef.current });
  };

  // ---- Handler: xoá toàn bộ bộ lọc ----
  const handleClearAll = () => {
    setSearch('');
    resetAndFetch({ search: '', city: null, skills: [], openToWork: false });
  };

  // ---- Handler: cuộn tới cuối → load trang kế ----
  const handleLoadMore = () => {
    if (isWeb && (pendingPage.current || failedPage.current)) return;
    if (!hasNext || loadingMore || loading || refreshing) return;
    fetchCandidates(pageRef.current + 1, 'append');
  };

  const hasActiveFilter = !!(appliedSearchRef.current || city || skills.length > 0 || openToWork);

  // ---- Render từng ứng viên card ----
  const renderCandidate = ({ item }: { item: CandidateSummaryResponse }) => {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${item.fullName || 'Ứng viên'}, ${item.title || 'Chưa có chức danh'}${item.isOpenToWork ? ', sẵn sàng làm việc' : ''}`}
        style={[styles.candidateCard, isWeb && web.candidateCard, compact && web.compactCard]}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('EmployeePublicProfile', { employeeId: item.id })}
      >
        <View style={styles.cardHeader}>
          {/* Avatar — ảnh thật nếu có, ngược lại ô chữ cái đầu */}
          {item.avatarUrl ? (
            <Image source={{ uri: item.avatarUrl }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarWrap}>
              <Text style={styles.avatarText} numberOfLines={1}>
                {item.fullName?.[0] ?? '?'}
              </Text>
            </View>
          )}

          <View style={styles.cardHeaderInfo}>
            <View style={[styles.nameRow, isWeb && web.nameRow]}>
              <Text style={[styles.candidateName, isWeb && web.candidateName]} numberOfLines={isWeb ? undefined : 1}>
                {item.fullName ?? 'Ứng viên'}
              </Text>
              {/* Badge "Sẵn sàng làm việc" */}
              {item.isOpenToWork && (
                <View style={styles.openToWorkBadge}>
                  <Ionicons name="briefcase" size={11} color="#059669" />
                  <Text style={styles.openToWorkText}>Sẵn sàng</Text>
                </View>
              )}
            </View>
            <Text style={[styles.candidateTitle, isWeb && web.secondary]} numberOfLines={isWeb ? undefined : 1}>
              {item.title || 'Chưa có chức danh'}
            </Text>
            {item.city ? (
              <View style={styles.metaRow}>
                <Ionicons name="location-outline" size={13} color="#9CA3AF" />
                <Text style={styles.metaText}>{getCityLabel(item.city)}</Text>
              </View>
            ) : null}
          </View>

          {/* Chevron báo hiệu xem chi tiết */}
          <Ionicons name="chevron-forward" size={18} color="#D1D5DB" />
        </View>

        {/* Kỹ năng — hiện tối đa 3 chip */}
        {item.skills && item.skills.length > 0 && (
          <View style={styles.skillsWrap}>
            {item.skills.slice(0, 3).map((skill, index) => (
              <View key={index} style={styles.skillTag}>
                <Text style={styles.skillText} numberOfLines={1}>{skill}</Text>
              </View>
            ))}
            {item.skills.length > 3 ? (
              <Text style={styles.moreSkills}>+{item.skills.length - 3}</Text>
            ) : null}
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const retryWeb = () => {
    const failed = failedPage.current;
    if (failed) void fetchCandidates(failed.page, failed.mode);
    else void fetchCandidates(0, 'refresh');
  };

  if (isWeb) {
    return (
      <View style={web.page}>
        <View style={[web.shell, compact && web.compact]}>
          <View style={web.header}>
            <View style={web.heading}>
              <Text style={web.eyebrow}>FINDJOB / NHÀ TUYỂN DỤNG</Text>
              <Text accessibilityRole="header" style={web.title}>Tìm kiếm ứng viên</Text>
              <Text style={web.subtitle}>Khám phá những hồ sơ công khai phù hợp với đội ngũ của bạn.</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Làm mới danh sách ứng viên" disabled={loading || refreshing || loadingMore} style={web.secondaryButton} onPress={() => fetchCandidates(0, 'refresh')}>
              {refreshing ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={19} color="#4F46E5" />}
              <Text style={web.actionText}>Làm mới</Text>
            </TouchableOpacity>
          </View>
          <View style={web.searchRow}>
            <Ionicons name="search-outline" size={21} color="#64748B" />
            <TextInput accessibilityLabel="Tìm ứng viên theo tên, chức danh hoặc kỹ năng" style={web.searchInput} placeholder="Tên, chức danh hoặc kỹ năng…" placeholderTextColor="#64748B" value={search} onChangeText={setSearch} autoCorrect={false} returnKeyType="search" onSubmitEditing={handleSearch} />
            <TouchableOpacity accessibilityRole="button" onPress={handleSearch} style={web.primary}><Text style={web.primaryText}>Tìm kiếm</Text></TouchableOpacity>
          </View>
          <View style={[web.body, !wide && web.stacked]}>
            <ScrollView style={[web.filters, !wide && web.filtersNarrow]} contentContainerStyle={web.filterContent}>
              <View style={web.filterHeading}><Text accessibilityRole="header" style={web.panelTitle}>Bộ lọc ứng viên</Text><Ionicons name="options-outline" size={20} color="#4F46E5" /></View>
              <Text style={web.label}>Thành phố</Text>
              <ScrollView style={web.cityList} nestedScrollEnabled>
                {[{ value: '', label: 'Tất cả thành phố' }, ...CITIES].map((entry) => {
                  const selected = (city ?? '') === entry.value;
                  return <TouchableOpacity key={entry.value} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => resetAndFetch({ city: entry.value || null })} style={[web.cityOption, selected && web.selected]}><Text style={[web.optionText, selected && web.actionText]}>{entry.label}</Text>{selected && <Ionicons name="checkmark" size={16} color="#4F46E5" />}</TouchableOpacity>;
                })}
              </ScrollView>
              <Text style={web.label}>Kỹ năng</Text>
              <Text style={web.help}>Hồ sơ phải có tất cả kỹ năng đã chọn.</Text>
              <View style={web.skillOptions}>{SKILL_OPTIONS.map((skill) => {
                const selected = skills.includes(skill);
                return <TouchableOpacity key={skill} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => resetAndFetch({ skills: selected ? skills.filter((value) => value !== skill) : [...skills, skill] })} style={[web.skillOption, selected && web.selected]}><Text style={[web.optionText, selected && web.actionText]}>{selected ? '✓ ' : ''}{skill}</Text></TouchableOpacity>;
              })}</View>
              <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: openToWork }} style={[web.availableOption, openToWork && web.selected]} onPress={handleToggleOpenToWork}><Ionicons name={openToWork ? 'checkbox' : 'square-outline'} size={22} color="#4F46E5" /><Text style={web.optionText}>Sẵn sàng làm việc</Text></TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" disabled={!hasActiveFilter && !search} onPress={handleClearAll} style={web.secondaryButton}><Ionicons name="close-circle-outline" size={18} color="#4F46E5" /><Text style={web.actionText}>Xoá từ khoá và bộ lọc</Text></TouchableOpacity>
            </ScrollView>
            <View style={web.results}>
              <View style={web.resultHeading}><Text accessibilityRole="header" style={web.panelTitle}>Kết quả tìm kiếm</Text><Text accessibilityLiveRegion="polite" style={web.help}>{total == null ? (loading ? 'Đang tải…' : 'Chưa có số liệu') : total + ' hồ sơ phù hợp'}</Text></View>
              {appliedSearchRef.current ? <Text style={web.query}>Từ khoá: “{appliedSearchRef.current}”</Text> : null}
              {error ? <View style={web.error}><Text accessibilityRole="alert" style={web.errorText}>{error}</Text><TouchableOpacity accessibilityRole="button" disabled={loading || refreshing || loadingMore} onPress={retryWeb} style={web.secondaryButton}><Text style={web.actionText}>Thử lại</Text></TouchableOpacity></View> : null}
              {loading ? <View style={web.empty}><ActivityIndicator size="large" color="#4F46E5" /><Text style={web.subtitle}>Đang tìm ứng viên…</Text></View> : (
                <FlatList
                  data={candidates}
                  keyExtractor={(item) => String(item.id)}
                  renderItem={renderCandidate}
                  contentContainerStyle={web.resultList}
                  ListEmptyComponent={!error ? <View style={web.empty}><Ionicons name="people-outline" size={44} color="#818CF8" /><Text style={web.panelTitle}>Không tìm thấy ứng viên</Text><Text style={web.subtitle}>Thử thay đổi từ khoá hoặc giảm số điều kiện lọc.</Text>{hasActiveFilter && <TouchableOpacity accessibilityRole="button" style={web.secondaryButton} onPress={handleClearAll}><Text style={web.actionText}>Xoá bộ lọc</Text></TouchableOpacity>}</View> : null}
                  ListFooterComponent={loadingMore ? <ActivityIndicator color="#4F46E5" style={web.loader} /> : hasNext ? <TouchableOpacity accessibilityRole="button" disabled={refreshing || !!error} onPress={handleLoadMore} style={web.secondaryButton}><Text style={web.actionText}>Tải thêm ứng viên</Text><Ionicons name="chevron-down" size={17} color="#4F46E5" /></TouchableOpacity> : candidates.length > 0 ? <Text style={web.endText}>Đã hiển thị toàn bộ kết quả</Text> : null}
                />
              )}
            </View>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* ===== Search bar ===== */}
      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={20} color="#9CA3AF" />
        <TextInput
          style={styles.searchInput}
          placeholder="Tìm theo tên, chức danh, kỹ năng..."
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

      {/* ===== Bộ lọc ===== */}
      <View style={styles.filterWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {/* Thành phố */}
          <FilterChip
            active={city != null}
            icon="location-outline"
            label={city ? getCityLabel(city) : 'Thành phố'}
            onPress={() => setPicker('city')}
            onClear={city ? () => resetAndFetch({ city: null }) : undefined}
          />

          {/* Kỹ năng (multi-select) */}
          <FilterChip
            active={skills.length > 0}
            icon="code-slash-outline"
            label={skills.length > 0 ? `Kỹ năng (${skills.length})` : 'Kỹ năng'}
            onPress={() => setPicker('skills')}
            onClear={skills.length > 0 ? () => resetAndFetch({ skills: [] }) : undefined}
          />

          {/* Sẵn sàng làm việc — toggle đơn giản */}
          <FilterChip
            active={openToWork}
            icon="briefcase-outline"
            label={openToWork ? 'Sẵn sàng làm việc' : 'Trạng thái'}
            onPress={handleToggleOpenToWork}
            onClear={openToWork ? () => resetAndFetch({ openToWork: false }) : undefined}
          />
        </ScrollView>

        {/* Nút xoá toàn bộ bộ lọc (chỉ hiện khi có ít nhất 1 filter) */}
        {hasActiveFilter && (
          <TouchableOpacity style={styles.clearAllBtn} onPress={handleClearAll}>
            <Ionicons name="refresh-outline" size={14} color="#4F46E5" />
            <Text style={styles.clearAllText}>Xoá bộ lọc</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ===== Body ===== */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : error && candidates.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchCandidates(0, 'initial')}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : candidates.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="people-outline" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>Không tìm thấy ứng viên</Text>
          <Text style={styles.emptySubtext}>
            {hasActiveFilter
              ? 'Không có hồ sơ phù hợp với bộ lọc. Hãy thử từ khoá khác.'
              : 'Hãy bắt đầu tìm kiếm ứng viên phù hợp với công ty bạn.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={candidates}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderCandidate}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchCandidates(0, 'refresh')}
              colors={['#4F46E5']}
              tintColor="#4F46E5"
            />
          }
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={styles.footerLoader} color="#4F46E5" />
            ) : !hasNext && candidates.length > 0 ? (
              <Text style={styles.endText}>Đã hiển thị toàn bộ ứng viên</Text>
            ) : null
          }
        />
      )}

      {/* ===== Modal chọn bộ lọc ===== */}
      <Modal
        visible={picker !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setPicker(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {picker === 'city' ? 'Chọn thành phố' : 'Chọn kỹ năng (nhiều)'}
              </Text>
              <TouchableOpacity onPress={() => setPicker(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color="#6B7280" />
              </TouchableOpacity>
            </View>

            {/* Nút "Tất cả" — bỏ lọc */}
            <TouchableOpacity
              style={[styles.optionItem, styles.optionAll]}
              onPress={() => {
                if (picker === 'city') resetAndFetch({ city: null });
                else if (picker === 'skills') resetAndFetch({ skills: [] });
                setPicker(null);
              }}
            >
              <Text style={styles.optionLabel}>Tất cả</Text>
            </TouchableOpacity>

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
              {picker === 'skills' &&
                SKILL_OPTIONS.map((skill) => {
                  const active = skills.includes(skill);
                  return (
                    <TouchableOpacity
                      key={skill}
                      style={[styles.optionItem, active && styles.optionItemActive]}
                      onPress={() => {
                        // Multi-select: toggle skill rồi tải lại ngay (không đóng modal)
                        const next = active
                          ? skills.filter((s) => s !== skill)
                          : [...skills, skill];
                        resetAndFetch({ skills: next });
                      }}
                    >
                      <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{skill}</Text>
                      {active && <Ionicons name="checkmark-circle" size={20} color="#4F46E5" />}
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/**
 * FilterChip — Chip lọc có nút X (xóa filter) riêng biệt.
 * Nút X là SIBLING (không lồng Touchable) — tránh double-fire khi tap X.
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

  // Search bar
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 16,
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
  filterRow: { flexDirection: 'row', gap: 8, paddingVertical: 2, alignItems: 'center' },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 4,
  },
  clearAllText: { fontSize: 13, color: '#4F46E5', fontWeight: '600' },

  // Filter chip
  filterChipWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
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

  // List
  listContent: { padding: 16, paddingTop: 8, paddingBottom: 32 },
  candidateCard: {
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
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatarWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EEF2FF',
  },
  avatarText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  cardHeaderInfo: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  candidateName: { fontSize: 16, fontWeight: '700', color: '#111827', flexShrink: 1 },
  openToWorkBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  openToWorkText: { fontSize: 10, color: '#059669', fontWeight: '600' },
  candidateTitle: { fontSize: 13, color: '#6B7280', marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  metaText: { fontSize: 12, color: '#9CA3AF' },

  skillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    alignItems: 'center',
  },
  skillTag: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  skillText: { fontSize: 12, color: '#4F46E5', fontWeight: '500', maxWidth: 140 },
  moreSkills: { fontSize: 12, color: '#9CA3AF', fontWeight: '600' },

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

// Web presentation only. Native retains the original chips, picker and FlatList.
const web = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F4F6FB' },
  shell: { flex: 1, width: '100%', maxWidth: webLayout.dashboard, alignSelf: 'center', padding: webLayout.gutter, minHeight: 0 },
  compact: { padding: 14 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14, marginBottom: 24 },
  heading: { flex: 1, minWidth: 220 }, eyebrow: { fontSize: 10, letterSpacing: 1.2, fontWeight: '700', color: '#64748B', marginBottom: 8 },
  title: { fontSize: 28, fontWeight: '800', color: '#17223B' }, subtitle: { fontSize: 14, lineHeight: 22, color: '#64748B', marginTop: 7 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#fff', borderRadius: 14, padding: 10, marginBottom: 22 },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 12, fontSize: 15, color: '#17223B' },
  primary: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#4F46E5' }, primaryText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  secondaryButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: 10 }, actionText: { color: '#4F46E5', fontSize: 13, fontWeight: '600' },
  body: { flex: 1, flexDirection: 'row', gap: 24, minHeight: 0 }, stacked: { flexDirection: 'column' },
  filters: { width: 270, flexGrow: 0, flexShrink: 0, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16, backgroundColor: '#fff' }, filtersNarrow: { width: '100%', maxHeight: 260, flexShrink: 1 },
  filterContent: { padding: 18 }, filterHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 20 }, panelTitle: { fontSize: 16, fontWeight: '700', color: '#17223B' },
  label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 8 }, help: { fontSize: 12, color: '#64748B', lineHeight: 19 },
  cityList: { maxHeight: 190, marginBottom: 20 }, cityOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44, paddingHorizontal: 10, borderRadius: 8 }, optionText: { flexShrink: 1, fontSize: 13, color: '#475569' }, selected: { backgroundColor: '#EEF2FF' },
  skillOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10, marginBottom: 20 }, skillOption: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0' }, availableOption: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 10, marginBottom: 12 },
  results: { flex: 1, minWidth: 0, minHeight: 150 }, resultHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 14 }, query: { color: '#64748B', fontSize: 13, marginBottom: 14 }, resultList: { paddingBottom: 28 },
  candidateCard: { padding: 22, borderWidth: 1, borderColor: '#E2E8F0', shadowOpacity: 0, elevation: 0 }, compactCard: { padding: 16 }, candidateName: { fontSize: 17, lineHeight: 24 }, secondary: { fontSize: 14, color: '#64748B', lineHeight: 22 }, nameRow: { flexWrap: 'wrap' },
  error: { backgroundColor: '#FEF2F2', padding: 14, borderRadius: 12, marginBottom: 14 }, errorText: { color: '#B91C1C', fontSize: 13, lineHeight: 20 }, empty: { minHeight: 200, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 20 }, loader: { marginVertical: 20 }, endText: { color: '#64748B', fontSize: 12, textAlign: 'center', paddingVertical: 16 },
});
