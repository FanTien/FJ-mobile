// =====================================================================
// CompanySearchScreen — Tìm kiếm công ty (dành cho USER)
// =====================================================================
// Màn hình tìm kiếm / duyệt danh sách công ty — public API, ai cũng xem được.
//
// 📡 API dùng: GET /api/v1/companies → searchCompanies()
//   Params: search (tên, containsIgnoreCase), industry, city (enum name),
//           sort, page, size — luôn loại công ty đã xoá mềm
//
// 🎛️ Bộ lọc:
//   - search: tìm theo TÊN công ty (bấm Tìm mới áp dụng)
//   - Ngành nghề: lọc theo industry (containsIgnoreCase — chọn 1 ngành)
//   - Thành phố: lọc theo city (enum name — chọn 1 trong 63 tỉnh/thành)
//
// 🔍 Cách hoạt động phân trang (giống SearchScreen — OFFSET):
//   - Load trang đầu (page=0) khi màn hình focus / đổi filter
//   - Cuộn tới cuối list → load trang kế (page+1) nếu hasNext
//   - Refresh (kéo xuống) → load lại trang đầu
//
// ⚠️ LƯU Ý: item trả về là CompanySummaryResponse (tóm tắt — không có
// mô tả/email/phone...). Muốn xem chi tiết → gọi GET /companies/{id} riêng.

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
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainTabParamList, RootStackParamList, CompanySummaryResponse } from '@/types';
import { searchCompanies } from '@/services/companyService';
import { CITIES, getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';

// Danh sách ngành nghề phổ biến cho chip lọc.
// BE filter bằng containsIgnoreCase → gửi 1 ngành bất kỳ cũng được,
// đây chỉ là preset tiện lợi cho UI (user có thể chọn "Tất cả" để bỏ lọc).
const INDUSTRY_OPTIONS: string[] = [
  'Công nghệ thông tin',
  'Tài chính',
  'Ngân hàng',
  'Bất động sản',
  'Giáo dục',
  'Y tế',
  'Sản xuất',
  'Marketing',
  'Xây dựng',
  'Dịch vụ',
  'Vận tải',
  'Thương mại điện tử',
];

/** Loại dropdown đang mở */
type PickerKind = 'industry' | 'city' | null;

// CompanySearchScreen được render TRONG tab Search (SearchScreen), nhưng navigate
// tới màn Stack (CompanyDetailUser) → cần CompositeNavigationProp kết hợp 2 navigator
// (giống SearchScreen — tab điều hướng lên stack screen).
type CompanySearchNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Search'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export default function CompanySearchScreen() {
  const navigation = useNavigation<CompanySearchNav>();

  // ---- State: dữ liệu list ----
  const [companies, setCompanies] = useState<CompanySummaryResponse[]>([]);

  // ---- State: ô tìm kiếm ----
  const [search, setSearch] = useState('');
  const appliedSearchRef = useRef('');       // Search đã áp dụng

  // ---- State: bộ lọc ----
  const industryRef = useRef<string | null>(null);
  const cityRef = useRef<string | null>(null);
  const [industry, setIndustry] = useState<string | null>(null);   // mirror UI
  const [city, setCity] = useState<string | null>(null);           // mirror UI

  // ---- State: phân trang OFFSET ----
  const pageRef = useRef(0);
  const [hasNext, setHasNext] = useState(false);

  // ---- State: trạng thái UI ----
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [picker, setPicker] = useState<PickerKind>(null);

  /**
   * fetchCompanies — Tải 1 trang công ty (OFFSET pagination).
   *
   * @param page  Số trang cần tải (0 = trang đầu)
   * @param mode  'initial'/'refresh' (thay toàn bộ) | 'append' (thêm vào cuối)
   */
  const fetchCompanies = useCallback(async (page: number, mode: 'initial' | 'refresh' | 'append') => {
    if (mode === 'append') setLoadingMore(true);
    else if (mode === 'refresh') setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const result = await searchCompanies({
        search: appliedSearchRef.current || undefined,
        industry: industryRef.current || undefined,
        city: cityRef.current || undefined,
        page,
        size: 20,
      });

      setCompanies((prev) => (mode === 'append' ? [...prev, ...result.items] : result.items));
      pageRef.current = page;
      setHasNext(result.hasNext);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Không thể tải danh sách công ty');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, []);

  // ---- Load trang đầu mỗi khi màn hình được focus ----
  useFocusEffect(
    React.useCallback(() => {
      fetchCompanies(0, 'initial');
    }, [fetchCompanies]),
  );

  /** resetVàFetch — Xoá list cũ rồi tải lại từ trang đầu (khi đổi filter). */
  const resetAndFetch = useCallback((next: {
    search?: string;
    industry?: string | null;
    city?: string | null;
  }) => {
    if (next.search !== undefined) appliedSearchRef.current = next.search;
    if (next.industry !== undefined) { industryRef.current = next.industry; setIndustry(next.industry); }
    if (next.city !== undefined) { cityRef.current = next.city; setCity(next.city); }
    setCompanies([]);
    fetchCompanies(0, 'initial');
  }, [fetchCompanies]);

  // ---- Handler: bấm nút Tìm kiếm ----
  const handleSearch = () => {
    resetAndFetch({ search: search.trim() });
  };

  // ---- Handler: xoá toàn bộ bộ lọc ----
  const handleClearAll = () => {
    setSearch('');
    resetAndFetch({ search: '', industry: null, city: null });
  };

  // ---- Handler: cuộn tới cuối → load trang kế ----
  const handleLoadMore = () => {
    if (!hasNext || loadingMore || loading || refreshing) return;
    fetchCompanies(pageRef.current + 1, 'append');
  };

  // ---- Render từng công ty card ----
  const renderCompany = ({ item }: { item: CompanySummaryResponse }) => {
    return (
      <TouchableOpacity
        style={styles.companyCard}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('CompanyDetailUser', { companyId: item.id })}
      >
        <View style={styles.cardHeader}>
          {/* Logo công ty — ảnh thật nếu có, ngược lại ô chữ cái đầu */}
          {item.logoUrl ? (
            <Image source={{ uri: item.logoUrl }} style={styles.logoImage} />
          ) : (
            <View style={styles.logoWrap}>
              <Text style={styles.logoText} numberOfLines={1}>{item.name?.[0] ?? '?'}</Text>
            </View>
          )}
          <View style={styles.cardHeaderInfo}>
            <Text style={styles.companyName} numberOfLines={1}>{item.name}</Text>
            <View style={styles.metaRow}>
              <Ionicons name="business-outline" size={13} color="#9CA3AF" />
              <Text style={styles.metaText} numberOfLines={1}>
                {item.industry || 'Chưa cập nhật ngành'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <View style={styles.metaItem}>
            <Ionicons name="location-outline" size={14} color="#6B7280" />
            <Text style={styles.footerText}>{getCityLabel(item.city)}</Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons name="briefcase-outline" size={14} color="#6B7280" />
            <Text style={styles.footerText}>{item.jobCount || 0} việc đang tuyển</Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons name="people-outline" size={14} color="#6B7280" />
            <Text style={styles.footerText}>{item.followerCount} theo dõi</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* ===== Search bar ===== */}
      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={20} color="#9CA3AF" />
        <TextInput
          style={styles.searchInput}
          placeholder="Tìm kiếm theo tên công ty..."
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
          {/* Ngành nghề */}
          <FilterChip
            active={industry != null}
            icon="business-outline"
            label={industry ?? 'Ngành nghề'}
            onPress={() => setPicker('industry')}
            onClear={industry ? () => resetAndFetch({ industry: null }) : undefined}
          />

          {/* Thành phố */}
          <FilterChip
            active={city != null}
            icon="location-outline"
            label={city ? getCityLabel(city) : 'Thành phố'}
            onPress={() => setPicker('city')}
            onClear={city ? () => resetAndFetch({ city: null }) : undefined}
          />
        </ScrollView>

        {/* Nút xoá toàn bộ bộ lọc (chỉ hiện khi có ít nhất 1 filter đang bật) */}
        {(industry || city || appliedSearchRef.current) && (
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
      ) : error && companies.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchCompanies(0, 'initial')}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : companies.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="business-outline" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>Không tìm thấy công ty</Text>
          <Text style={styles.emptySubtext}>
            {search || industry || city
              ? 'Không có công ty nào phù hợp với bộ lọc. Hãy thử từ khoá khác.'
              : 'Hãy bắt đầu tìm kiếm công ty phù hợp với bạn.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={companies}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderCompany}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchCompanies(0, 'refresh')}
              colors={['#4F46E5']}
              tintColor="#4F46E5"
            />
          }
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={styles.footerLoader} color="#4F46E5" />
            ) : !hasNext && companies.length > 0 ? (
              <Text style={styles.endText}>Đã hiển thị toàn bộ công ty</Text>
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
                {picker === 'industry' ? 'Chọn ngành nghề' : 'Chọn thành phố'}
              </Text>
              <TouchableOpacity onPress={() => setPicker(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color="#6B7280" />
              </TouchableOpacity>
            </View>

            {/* Nút "Tất cả" — bỏ lọc hiện tại */}
            <TouchableOpacity
              style={[styles.optionItem, styles.optionAll]}
              onPress={() => {
                if (picker === 'industry') resetAndFetch({ industry: null });
                else if (picker === 'city') resetAndFetch({ city: null });
                setPicker(null);
              }}
            >
              <Text style={styles.optionLabel}>Tất cả</Text>
            </TouchableOpacity>

            {/* Danh sách option */}
            <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>
              {picker === 'industry' &&
                INDUSTRY_OPTIONS.map((ind) => {
                  const active = industry === ind;
                  return (
                    <TouchableOpacity
                      key={ind}
                      style={[styles.optionItem, active && styles.optionItemActive]}
                      onPress={() => {
                        resetAndFetch({ industry: ind });
                        setPicker(null);
                      }}
                    >
                      <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{ind}</Text>
                      {active && <Ionicons name="checkmark-circle" size={20} color="#4F46E5" />}
                    </TouchableOpacity>
                  );
                })}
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
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ============================================================
//  HELPER COMPONENTS
// ============================================================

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
  companyCard: {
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
  cardHeaderInfo: { flex: 1 },
  companyName: { fontSize: 16, fontWeight: '700', color: '#111827' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  metaText: { fontSize: 13, color: '#6B7280', flexShrink: 1 },

  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  footerText: { fontSize: 13, color: '#6B7280' },

  // Filter chip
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
