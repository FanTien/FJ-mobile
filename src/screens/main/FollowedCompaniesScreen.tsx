import { Alert } from '@/utils/feedback';
// =====================================================================
// FollowedCompaniesScreen — Công ty đã theo dõi (role USER)
// =====================================================================
// Màn hình liệt kê các công ty mà employee đang follow, mở từ Profile
// (menu "Công ty đã theo dõi").
//
// 📡 API dùng (FollowController BE):
//   - GET    /api/v1/follows/companies?page&size → getFollowedCompanies() (ROLE_USER)
//   - DELETE /api/v1/follows/companies/{companyId} → unfollowCompany()    (ROLE_USER)
//   - Mở chi tiết công ty → navigate CompanyDetailUser (GET /api/v1/companies/{id})
//
// 🔑 PHÂN TRANG OFFSET: page/size, cuộn tới cuối → load trang kế nếu hasNext.
//
// ⚠️ LƯU Ý ROLE: API chỉ cho USER (employee). Nếu đăng nhập bằng COMPANY
// thì không gọi API — hiển thị thông báo "chỉ người tìm việc mới theo dõi".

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
import type { RootStackParamList, FollowedCompanyResponse } from '@/types';
import { getFollowedCompanies, unfollowCompany } from '@/services/companyService';
import { storage } from '@/services/storage';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';

import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

type FollowedNav = NativeStackNavigationProp<RootStackParamList, 'FollowedCompanies'>;

export default function FollowedCompaniesScreen() {
  const navigation = useNavigation<FollowedNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const requestId = useRef(0);
  const pending = useRef(false);
  const mutation = useRef(false);
  const focused = useRef(false);
  const [failedPage, setFailedPage] = useState<number | null>(null);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  // ---- State: dữ liệu ----
  const [companies, setCompanies] = useState<FollowedCompanyResponse[]>([]);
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
  const [unfollowingId, setUnfollowingId] = useState<number | null>(null);

  /**
   * fetchPage — Tải 1 trang công ty đang follow.
   *
   * @param page  Số trang cần tải
   * @param mode  'initial'/'refresh' (thay toàn bộ) | 'append' (thêm vào cuối)
   */
  const fetchPage = useCallback(async (page: number, mode: 'initial' | 'refresh' | 'append') => {
    if (mode === 'append' && (pending.current || mutation.current)) return;
    const id = ++requestId.current;
    pending.current = true;
    setFailedPage(null);
    if (mode === 'append') setLoadingMore(true);
    else if (mode === 'refresh') setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const result = await getFollowedCompanies({ page, size: 20 });
      if (id !== requestId.current) return;
      setCompanies((prev) => (mode === 'append' ? [...prev, ...result.items.filter(item => !prev.some(old => old.companyId === item.companyId))] : result.items));
      pageRef.current = page;
      setHasNext(result.hasNext);
    } catch (err: any) {
      if (id !== requestId.current) return;
      if ([401, 403, 404].includes(err.response?.status)) {
        setCompanies([]);
        pageRef.current = 0;
        setHasNext(false);
      }
      setFailedPage(page);
      setError(err.response?.data?.message || 'Không thể tải danh sách công ty đã theo dõi');
    } finally {
      if (id === requestId.current) {
        pending.current = false;
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, []);

  // ---- Mỗi khi màn hình được focus: đọc role (1 lần) + load trang đầu ----
  // useFocusEffect (thay vì useEffect): sau khi bỏ follow 1 công ty ở màn
  // chi tiết (CompanyDetailUser) rồi quay lại → tự refetch để list đúng.
  useFocusEffect(
    React.useCallback(() => {
      let active = true;
      focused.current = true;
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
          setCompanies([]);
          pageRef.current = 0;
          setHasNext(false);
        }
      }).catch(() => {
        if (!active) return;
        setRoleChecked(true);
        setIsEmployee(false);
        setCompanies([]);
        setLoading(false);
      });
      return () => {
        active = false;
        focused.current = false;
        requestId.current += 1;
        pending.current = false;
      };
    }, [fetchPage]),
  );

  /**
   * handleUnfollow — Bỏ follow 1 công ty.
   * Xác nhận trước (thao tác xoá), gọi API, xoá khỏi list ngay khi thành công.
   */
  const handleUnfollow = (item: FollowedCompanyResponse) => {
    if (mutation.current || pending.current || !isEmployee) return;
    Alert.alert('Bỏ theo dõi công ty', `Bạn có chắc muốn bỏ theo dõi "${item.companyName}"?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Bỏ theo dõi',
        style: 'destructive',
        onPress: async () => {
          if (mutation.current || pending.current || !focused.current) return;
          mutation.current = true;
          setUnfollowingId(item.companyId);
          try {
            await unfollowCompany(item.companyId);
            if (!focused.current) return;
            setCompanies((prev) => prev.filter((c) => c.companyId !== item.companyId));
            // Xóa một dòng làm lệch offset. Đọc lại trang đầu trước khi tải tiếp.
            pageRef.current = 0;
            setHasNext(false);
            await fetchPage(0, 'refresh');
          } catch (err: any) {
            Alert.alert('Lỗi', err.response?.data?.message || 'Không thể bỏ theo dõi, vui lòng thử lại');
          } finally {
            mutation.current = false;
            setUnfollowingId(null);
          }
        },
      },
    ]);
  };

  // ---- Handler: cuộn tới cuối → load trang kế ----
  const handleLoadMore = () => {
    if (!hasNext || loadingMore || loading || refreshing || pending.current || mutation.current || error) return;
    fetchPage(pageRef.current + 1, 'append');
  };

  // ---- Render từng công ty card ----
  const renderCompany = ({ item }: { item: FollowedCompanyResponse }) => {
    // Dòng meta: "Ngành · Thành phố" — chỉ hiện khi có ít nhất 1 trong 2.
    // ⚠️ getCityLabel(null) trả 'Chưa cập nhật' (không bao giờ falsy) nên
    // phải guard item.city trước, tránh subtitle hiện "Chưa cập nhật"
    // khi công ty chưa có cả ngành lẫn thành phố.
    const meta = [item.industry, item.city ? getCityLabel(item.city) : null].filter(Boolean).join(' · ');
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Xem công ty ${item.companyName}`}
        style={[styles.companyCard, isWeb && web.card, wide && web.cardWide]}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('CompanyDetailUser', { companyId: item.companyId })}
      >
        <View style={[styles.cardHeader, isWeb && web.cardHeader]}>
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
            <Text style={styles.companyName} numberOfLines={isWeb ? undefined : 1}>{item.companyName}</Text>
            {meta ? <Text style={styles.companyMeta} numberOfLines={isWeb ? undefined : 1}>{meta}</Text> : null}
          </View>

          {/* Nút bỏ follow — trái tim đậm (đang follow) → tap để unfollow */}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Bỏ theo dõi ${item.companyName}`}
            style={[styles.unfollowButton, isWeb && web.unfollow]}
            onPress={(event) => { event.stopPropagation(); handleUnfollow(item); }}
            disabled={unfollowingId !== null || loading || refreshing || loadingMore}
            hitSlop={8}
          >
            {unfollowingId === item.companyId ? (
              <ActivityIndicator size="small" color="#EF4444" />
            ) : (
              <>
                <Ionicons name="heart" size={20} color="#EF4444" />
                {isWeb && <Text style={web.unfollowText}>Bỏ theo dõi</Text>}
              </>
            )}
          </TouchableOpacity>
        </View>

        <View style={[styles.cardFooter, wide && web.cardFooter]}>
          <Ionicons name="people-outline" size={13} color="#9CA3AF" />
          <Text style={styles.footerText}>{item.followerCount} người theo dõi</Text>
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
            onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Search', { initialMode: 'company' })}>
            <Ionicons name="arrow-back" size={22} color="#4F46E5" />
          </TouchableOpacity>
          <Text accessibilityRole="header" style={web.title}>Công ty đã theo dõi</Text>
          {roleChecked && isEmployee && <TouchableOpacity accessibilityRole="button" style={web.action}
            disabled={loading || refreshing || unfollowingId !== null} onPress={() => fetchPage(0, 'refresh')}>
            {loading || refreshing ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={20} color="#4F46E5" />}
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
        <Text style={styles.headerTitle}>Công ty đã theo dõi</Text>
        {/* Spacer cân xứng với nút back bên trái để title nằm giữa */}
        <View style={styles.backButton} />
      </View>}

      {/* ===== Body ===== */}
      {!roleChecked || (roleChecked && isEmployee && loading) ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : !isEmployee ? (
        // COMPANY đăng nhập → không có quyền follow công ty
        <View style={styles.centerBox}>
          <Ionicons name="business-outline" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>Chỉ tài khoản người tìm việc mới theo dõi công ty</Text>
          <Text style={styles.emptySubtext}>
            Đăng nhập bằng tài khoản ứng viên để theo dõi công ty bạn quan tâm.
          </Text>
        </View>
      ) : error && companies.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchPage(0, 'initial')}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : companies.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="heart-outline" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>Chưa theo dõi công ty nào</Text>
          <Text style={styles.emptySubtext}>
            Tìm công ty bạn quan tâm và bấm nút "Theo dõi" để cập nhật tin tức.
          </Text>
          {isWeb && <TouchableOpacity accessibilityRole="button" style={styles.retryButton}
            onPress={() => navigation.navigate('Search', { initialMode: 'company' })}>
            <Text style={styles.retryText}>Tìm công ty</Text>
          </TouchableOpacity>}
        </View>
      ) : (
        <FlatList
          data={companies}
          keyExtractor={(item) => String(item.companyId)}
          renderItem={renderCompany}
          contentContainerStyle={[styles.listContent, isWeb && web.list]}
          showsVerticalScrollIndicator={isWeb}
          refreshControl={isWeb ? undefined : (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { if (!mutation.current) void fetchPage(0, 'refresh'); }}
              colors={['#4F46E5']}
              tintColor="#4F46E5"
            />
          )}
          onEndReached={isWeb ? undefined : handleLoadMore}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={error ? (
            <View style={web.errorBox}>
              <Text accessibilityRole="alert" style={web.error}>{error}</Text>
              <TouchableOpacity accessibilityRole="button" disabled={refreshing || loadingMore || unfollowingId !== null}
                style={web.action} onPress={retry}><Text style={web.actionText}>Thử lại</Text></TouchableOpacity>
            </View>
          ) : null}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={styles.footerLoader} color="#4F46E5" />
            ) : !hasNext && companies.length > 0 ? (
              <Text style={styles.endText}>Đã hiển thị toàn bộ công ty đang theo dõi</Text>
            ) : isWeb && hasNext && !error ? (
              <TouchableOpacity accessibilityRole="button" style={web.more}
                disabled={refreshing || unfollowingId !== null} onPress={handleLoadMore}>
                <Text style={web.actionText}>Tải thêm công ty</Text>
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

  // List
  listContent: { padding: 16, paddingBottom: 32 },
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
  cardInfo: { flex: 1 },
  companyName: { fontSize: 16, fontWeight: '700', color: '#111827' },
  companyMeta: { fontSize: 13, color: '#6B7280', marginTop: 3 },
  unfollowButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },

  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  footerText: { fontSize: 12, color: '#9CA3AF' },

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
  title: { flex: 1, minWidth: 180, fontSize: 22, fontWeight: '700', color: '#17223B' },
  action: { minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  actionText: { color: '#4F46E5', fontSize: 14, fontWeight: '600' },
  list: { width: '100%', maxWidth: webLayout.list, alignSelf: 'center' },
  card: { borderWidth: 1, borderColor: '#E2E8F0', padding: 20, shadowOpacity: 0, elevation: 0 },
  cardWide: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  cardHeader: { flex: 1, minWidth: 0, flexWrap: 'wrap' },
  cardFooter: { marginTop: 0, paddingTop: 0, borderTopWidth: 0 },
  unfollow: { width: 'auto', minWidth: 44, minHeight: 44, height: 'auto', paddingHorizontal: 12, flexDirection: 'row', gap: 6 },
  unfollowText: { color: '#DC2626', fontSize: 13, fontWeight: '600' },
  more: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginVertical: 12 },
  errorBox: { padding: 12, backgroundColor: '#FEF2F2', borderRadius: 12, marginBottom: 16 },
  error: { color: '#B91C1C', lineHeight: 21 },
});
