import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Image,
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';
import type { CompanyResponse } from '@/types';
import { getMyCompany } from '@/services/companyService';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';

type CompanyProfileNav = NativeStackNavigationProp<RootStackParamList, 'CompanyProfile'>;

/**
 * Company Profile View — màn hình xem hồ sơ công ty của user hiện tại (role COMPANY).
 * Fetch từ GET /api/v1/companies/me, hiển thị toàn bộ thông tin công ty.
 */
export default function CompanyProfileScreen() {
  const navigation = useNavigation<CompanyProfileNav>();
  // route.params.updatedAt: EditCompanyScreen truyền về sau khi lưu thành công.
  // Dùng làm dependency → khi param thay đổi, useFocusEffect chạy lại chắc chắn.
  const route = useRoute<RouteProp<RootStackParamList, 'CompanyProfile'>>();
  const [company, setCompany] = useState<CompanyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchCompany = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const data = await getMyCompany();
      setCompany(data);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Không thể tải thông tin công ty');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // useFocusEffect (thay vì useEffect): refetch mỗi khi màn hình được focus.
  // → Sau khi sửa công ty trong EditCompanyScreen rồi quay về đây, màn hình
  //   vẫn mounted trong stack (useEffect không chạy lại) → phải dùng
  //   useFocusEffect để load data mới.
  // Dep thêm route.params?.updatedAt: đảm bảo refetch chắc chắn sau khi save.
  useFocusEffect(
    React.useCallback(() => {
      fetchCompany();
    }, [fetchCompany, route.params?.updatedAt]),
  );

  // Loading
  if (loading && !company) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Quản lý công ty</Text>
          <View style={styles.backButton} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // Error
  if (error && !company) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Quản lý công ty</Text>
          <View style={styles.backButton} />
        </View>
        <View style={styles.loadingContainer}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchCompany()}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Quản lý công ty</Text>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.navigate('EditCompany')}
        >
          <Ionicons name="create-outline" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchCompany(true)} />
        }
      >
        {/* Cover + Logo + Name Section */}
        <View style={styles.profileHeader}>
          {/* Ảnh bìa: nằm sau cùng, phía dưới logo/name; đổ gradient nền nếu không có */}
          {company?.coverUrl ? (
            <Image source={{ uri: company.coverUrl }} style={styles.coverImage} />
          ) : (
            <View style={styles.coverPlaceholder} />
          )}

          {/* Logo công ty */}
          <View style={styles.logoContainer}>
            {company?.logoUrl ? (
              <Image source={{ uri: company.logoUrl }} style={styles.logoImage} />
            ) : (
              <View style={styles.logoPlaceholder}>
                <Ionicons name="business" size={32} color="#fff" />
              </View>
            )}
          </View>

          <Text style={styles.companyName}>{company?.name ?? 'Chưa có tên công ty'}</Text>
          <Text style={styles.industry}>{company?.industry || 'Chưa có ngành nghề'}</Text>

          <View style={styles.badgeRow}>
            <View style={styles.badgeCity}>
              <Ionicons name="location-outline" size={12} color="#4F46E5" />
              <Text style={styles.badgeCityText}>{getCityLabel(company?.city)}</Text>
            </View>
            {company?.companySize ? (
              <View style={styles.badgeSize}>
                <Ionicons name="people-outline" size={12} color="#4F46E5" />
                <Text style={styles.badgeCityText}>{company.companySize}</Text>
              </View>
            ) : null}
          </View>

          {/* Follower count */}
          <View style={styles.followerRow}>
            <Ionicons name="heart-outline" size={14} color="#6B7280" />
            <Text style={styles.followerText}>{company?.followerCount ?? 0} người theo dõi</Text>
          </View>
        </View>

        {/* Giới thiệu công ty */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Giới thiệu</Text>
          {company?.description ? (
            <Text style={styles.bioText}>{company.description}</Text>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có mô tả về công ty</Text>
          )}
        </View>

        {/* Thông tin liên hệ */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Thông tin liên hệ</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="mail-outline" label="Email" value={company?.email || 'Chưa cập nhật'} isLink={!!company?.email} />
            <InfoRow icon="call-outline" label="Số điện thoại" value={company?.phone || 'Chưa cập nhật'} />
            <InfoRow icon="location-outline" label="Địa chỉ" value={company?.address || 'Chưa cập nhật'} />
            <InfoRow icon="person-outline" label="Người liên hệ" value={company?.contactPosition || 'Chưa cập nhật'} />
            <InfoRow icon="link-outline" label="Website" value={company?.website || 'Chưa cập nhật'} isLink={!!company?.website} />
            <InfoRow icon="logo-facebook" label="Facebook" value={company?.facebookUrl || 'Chưa cập nhật'} isLink={!!company?.facebookUrl} />
            <InfoRow icon="logo-linkedin" label="LinkedIn" value={company?.linkedinUrl || 'Chưa cập nhật'} isLink={!!company?.linkedinUrl} />
          </View>
        </View>

        {/* Slug — thông tin kỹ thuật */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Đường dẫn</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="at-outline" label="Slug" value={company?.slug || 'Chưa cập nhật'} />
            <InfoRow icon="business-outline" label="Chủ sở hữu" value={company?.ownerName || 'Chưa cập nhật'} />
          </View>
        </View>

        {/* Bottom spacing */}
        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

// ============================================================
//  HELPER COMPONENTS
// ============================================================

function InfoRow({ icon, label, value, isLink }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  isLink?: boolean;
}) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={18} color="#6B7280" style={styles.infoIcon} />
      <View style={styles.infoContent}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={[styles.infoValue, isLink && styles.infoLink]} numberOfLines={1}>
          {value}
        </Text>
      </View>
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
  scrollView: { flex: 1 },
  scrollContent: { paddingBottom: 32 },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  errorText: { color: '#EF4444', fontSize: 14, textAlign: 'center', paddingHorizontal: 24 },
  retryButton: {
    marginTop: 8,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  // Profile header
  profileHeader: {
    alignItems: 'center',
    paddingBottom: 20,
    backgroundColor: '#fff',
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
    overflow: 'hidden',
  },
  coverImage: { width: '100%', height: 120, backgroundColor: '#EEF2FF' },
  coverPlaceholder: { width: '100%', height: 120, backgroundColor: '#4F46E5' },
  logoContainer: {
    width: 80,
    height: 80,
    borderRadius: 20,
    marginTop: -40,
    borderWidth: 3,
    borderColor: '#fff',
    overflow: 'hidden',
    backgroundColor: '#fff',
  },
  logoImage: { width: 80, height: 80, backgroundColor: '#EEF2FF' },
  logoPlaceholder: {
    width: 80,
    height: 80,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  companyName: { fontSize: 22, fontWeight: '700', color: '#111827', marginTop: 12, textAlign: 'center' },
  industry: { fontSize: 14, color: '#6B7280', marginTop: 4, textAlign: 'center' },
  badgeRow: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' },
  badgeCity: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  badgeCityText: { fontSize: 12, color: '#4F46E5', fontWeight: '600' },
  badgeSize: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  followerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 },
  followerText: { fontSize: 13, color: '#6B7280' },

  // Sections
  section: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 16,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  emptyPlaceholder: { fontSize: 14, color: '#D1D5DB', fontStyle: 'italic' },
  bioText: { fontSize: 14, color: '#6B7280', lineHeight: 22 },

  // Info grid
  infoGrid: { gap: 12 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start' },
  infoIcon: { marginTop: 2, width: 24 },
  infoContent: { flex: 1, marginLeft: 4 },
  infoLabel: { fontSize: 12, color: '#9CA3AF', marginBottom: 2 },
  infoValue: { fontSize: 14, color: '#374151' },
  infoLink: { color: '#4F46E5', textDecorationLine: 'underline' },
});
