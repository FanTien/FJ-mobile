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
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, FollowedCompanyResponse } from '@/types';
import { getFollowedCompanies, unfollowCompany } from '@/services/companyService';
import { storage } from '@/services/storage';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';

type FollowedNav = NativeStackNavigationProp<RootStackParamList, 'FollowedCompanies'>;

export default function FollowedCompaniesScreen() {
  const navigation = useNavigation<FollowedNav>();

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
    if (mode === 'append') setLoadingMore(true);
    else if (mode === 'refresh') setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const result = await getFollowedCompanies({ page, size: 20 });
      setCompanies((prev) => (mode === 'append' ? [...prev, ...result.items] : result.items));
      pageRef.current = page;
      setHasNext(result.hasNext);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Không thể tải danh sách công ty đã theo dõi');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, []);

  // ---- Mỗi khi màn hình được focus: đọc role (1 lần) + load trang đầu ----
  // useFocusEffect (thay vì useEffect): sau khi bỏ follow 1 công ty ở màn
  // chi tiết (CompanyDetailUser) rồi quay lại → tự refetch để list đúng.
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
          setCompanies([]);
          pageRef.current = 0;
          setHasNext(false);
        }
      });
    }, [fetchPage]),
  );

  /**
   * handleUnfollow — Bỏ follow 1 công ty.
   * Xác nhận trước (thao tác xoá), gọi API, xoá khỏi list ngay khi thành công.
   */
  const handleUnfollow = (item: FollowedCompanyResponse) => {
    Alert.alert('Bỏ theo dõi công ty', `Bạn có chắc muốn bỏ theo dõi "${item.companyName}"?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Bỏ theo dõi',
        style: 'destructive',
        onPress: async () => {
          setUnfollowingId(item.companyId);
          try {
            await unfollowCompany(item.companyId);
            setCompanies((prev) => prev.filter((c) => c.companyId !== item.companyId));
          } catch (err: any) {
            Alert.alert('Lỗi', err.response?.data?.message || 'Không thể bỏ theo dõi, vui lòng thử lại');
          } finally {
            setUnfollowingId(null);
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

  // ---- Render từng công ty card ----
  const renderCompany = ({ item }: { item: FollowedCompanyResponse }) => {
    // Dòng meta: "Ngành · Thành phố" — chỉ hiện khi có ít nhất 1 trong 2.
    // ⚠️ getCityLabel(null) trả 'Chưa cập nhật' (không bao giờ falsy) nên
    // phải guard item.city trước, tránh subtitle hiện "Chưa cập nhật"
    // khi công ty chưa có cả ngành lẫn thành phố.
    const meta = [item.industry, item.city ? getCityLabel(item.city) : null].filter(Boolean).join(' · ');
    return (
      <TouchableOpacity
        style={styles.companyCard}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('CompanyDetailUser', { companyId: item.companyId })}
      >
        <View style={styles.cardHeader}>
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
          <View style={styles.cardInfo}>
            <Text style={styles.companyName} numberOfLines={1}>{item.companyName}</Text>
            {meta ? <Text style={styles.companyMeta} numberOfLines={1}>{meta}</Text> : null}
          </View>

          {/* Nút bỏ follow — trái tim đậm (đang follow) → tap để unfollow */}
          <TouchableOpacity
            style={styles.unfollowButton}
            onPress={() => handleUnfollow(item)}
            disabled={unfollowingId === item.companyId}
            hitSlop={8}
          >
            {unfollowingId === item.companyId ? (
              <ActivityIndicator size="small" color="#EF4444" />
            ) : (
              <Ionicons name="heart" size={20} color="#EF4444" />
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.cardFooter}>
          <Ionicons name="people-outline" size={13} color="#9CA3AF" />
          <Text style={styles.footerText}>{item.followerCount} người theo dõi</Text>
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
        <Text style={styles.headerTitle}>Công ty đã theo dõi</Text>
        {/* Spacer cân xứng với nút back bên trái để title nằm giữa */}
        <View style={styles.backButton} />
      </View>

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
        </View>
      ) : (
        <FlatList
          data={companies}
          keyExtractor={(item) => String(item.companyId)}
          renderItem={renderCompany}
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
            ) : !hasNext && companies.length > 0 ? (
              <Text style={styles.endText}>Đã hiển thị toàn bộ công ty đang theo dõi</Text>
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
