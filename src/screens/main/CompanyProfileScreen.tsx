import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Image,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';
import type { CompanyResponse } from '@/types';
import { getMyCompany } from '@/services/companyService';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';
import { webLayout } from '@/config/layout';

const isWeb = Platform.OS === 'web';

function isSafeWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

type CompanyProfileNav = NativeStackNavigationProp<RootStackParamList, 'CompanyProfile'>;

/**
 * Company Profile View — màn hình xem hồ sơ công ty của user hiện tại (role COMPANY).
 * Fetch từ GET /api/v1/companies/me, hiển thị toàn bộ thông tin công ty.
 */
export default function CompanyProfileScreen() {
  const navigation = useNavigation<CompanyProfileNav>();
  const { width } = useWindowDimensions();
  const compact = isWeb && width < webLayout.tablet;
  const wide = isWeb && width >= webLayout.desktop;
  const request = useRef(0);
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const [failedCover, setFailedCover] = useState<string | null>(null);
  // route.params.updatedAt: EditCompanyScreen truyền về sau khi lưu thành công.
  // Dùng làm dependency → khi param thay đổi, useFocusEffect chạy lại chắc chắn.
  const route = useRoute<RouteProp<RootStackParamList, 'CompanyProfile'>>();
  const [company, setCompany] = useState<CompanyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchCompany = useCallback(async (isRefresh = false) => {
    const id = ++request.current;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const data = await getMyCompany();
      if (isWeb && id !== request.current) return;
      setCompany(data);
    } catch (err: any) {
      if (isWeb && id !== request.current) return;
      if (isWeb && [401, 403, 404].includes(err.response?.status)) setCompany(null);
      setError(err.response?.data?.message || 'Không thể tải thông tin công ty');
    } finally {
      if (!isWeb || id === request.current) {
        setLoading(false);
        setRefreshing(false);
      }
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
      return () => { if (isWeb) request.current += 1; };
    }, [fetchCompany, route.params?.updatedAt]),
  );

  // Loading
  if (loading && !company) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        {isWeb ? (
          <View style={web.header}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => navigation.goBack()} style={web.headerButton}><Ionicons name="arrow-back" size={21} color="#475569" /></TouchableOpacity>
            <View style={web.heading}><Text style={web.eyebrow}>FINDJOB / NHÀ TUYỂN DỤNG</Text><Text accessibilityRole="header" style={web.headerTitle}>Hồ sơ công ty</Text></View>
            <View style={web.headerButton} />
          </View>
        ) : (
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}><Ionicons name="arrow-back" size={24} color="#fff" /></TouchableOpacity>
            <Text style={styles.headerTitle}>Quản lý công ty</Text>
            <View style={styles.backButton} />
          </View>
        )}
        <View style={[styles.loadingContainer, isWeb && web.center]}><ActivityIndicator size="large" color="#4F46E5" /></View>
      </View>
    );
  }

  // Error
  if (error && !company) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        {isWeb ? (
          <View style={web.header}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => navigation.goBack()} style={web.headerButton}><Ionicons name="arrow-back" size={21} color="#475569" /></TouchableOpacity>
            <View style={web.heading}><Text style={web.eyebrow}>FINDJOB / NHÀ TUYỂN DỤNG</Text><Text accessibilityRole="header" style={web.headerTitle}>Hồ sơ công ty</Text></View>
            <View style={web.headerButton} />
          </View>
        ) : (
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}><Ionicons name="arrow-back" size={24} color="#fff" /></TouchableOpacity>
            <Text style={styles.headerTitle}>Quản lý công ty</Text>
            <View style={styles.backButton} />
          </View>
        )}
        <View style={[styles.loadingContainer, isWeb && web.center]}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchCompany()}><Text style={styles.retryText}>Thử lại</Text></TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, isWeb && web.page]}>
      {/* Header */}
      {isWeb ? (
        <View style={web.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => navigation.goBack()} style={web.headerButton}>
            <Ionicons name="arrow-back" size={21} color="#475569" />
          </TouchableOpacity>
          <View style={web.heading}>
            <Text style={web.eyebrow}>FINDJOB / NHÀ TUYỂN DỤNG</Text>
            <Text accessibilityRole="header" style={web.headerTitle}>Hồ sơ công ty</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('EditCompany')} style={web.editButton}>
            <Ionicons name="create-outline" size={18} color="#fff" />
            <Text style={web.editText}>Chỉnh sửa hồ sơ</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Quản lý công ty</Text>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.navigate('EditCompany')}>
            <Ionicons name="create-outline" size={24} color="#fff" />
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.content, compact && web.compact]}
        showsVerticalScrollIndicator={isWeb}
        refreshControl={isWeb ? undefined : (
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchCompany(true)} />
        )}
      >
        {isWeb && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Làm mới hồ sơ công ty" disabled={loading || refreshing} onPress={() => fetchCompany(true)} style={web.refresh}>{refreshing ? <ActivityIndicator size="small" color="#4F46E5" /> : <Ionicons name="refresh-outline" size={17} color="#4F46E5" />}<Text style={web.refreshText}>Làm mới hồ sơ</Text></TouchableOpacity>}
        {isWeb && error && <View style={web.errorBox}><Ionicons name="alert-circle-outline" size={20} color="#B91C1C" /><Text accessibilityRole="alert" style={web.errorText}>{error} — Đang hiển thị dữ liệu tải lần trước.</Text></View>}
        {/* Cover + Logo + Name Section */}
        <View style={[styles.profileHeader, isWeb && web.hero]}>
          {/* Ảnh bìa: nằm sau cùng, phía dưới logo/name; đổ gradient nền nếu không có */}
          {company?.coverUrl && (!isWeb || failedCover !== company.coverUrl) ? (
            <Image source={{ uri: company.coverUrl }} style={[styles.coverImage, isWeb && web.cover]} onError={isWeb ? () => setFailedCover(company.coverUrl) : undefined} />
          ) : (
            <View style={[styles.coverPlaceholder, isWeb && web.cover]} />
          )}

          {/* Logo công ty */}
          <View style={styles.logoContainer}>
            {company?.logoUrl && (!isWeb || failedLogo !== company.logoUrl) ? (
              <Image source={{ uri: company.logoUrl }} style={styles.logoImage} onError={isWeb ? () => setFailedLogo(company.logoUrl) : undefined} />
            ) : (
              <View style={styles.logoPlaceholder}>
                <Ionicons name="business" size={32} color="#fff" />
              </View>
            )}
          </View>

          <Text accessibilityRole="header" style={[styles.companyName, isWeb && web.companyName]}>{company?.name ?? 'Chưa có tên công ty'}</Text>
          <Text style={[styles.industry, isWeb && web.industry]}>{company?.industry || 'Chưa có ngành nghề'}</Text>

          <View style={styles.badgeRow}>
            {company?.city ? <View style={styles.badgeCity}>
              <Ionicons name="location-outline" size={12} color="#4F46E5" />
              <Text style={styles.badgeCityText}>{getCityLabel(company.city)}</Text>
            </View> : null}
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

        <View style={wide && web.columns}>
        <View style={wide && web.main}>
        {/* Giới thiệu công ty */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Giới thiệu</Text>
          {company?.description ? (
            <Text style={[styles.bioText, isWeb && web.paragraph]}>{company.description}</Text>
          ) : (
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có mô tả về công ty</Text>
          )}
        </View>

        </View>
        <View style={wide && web.side}>
        {/* Thông tin liên hệ */}
        <View style={[styles.section, isWeb && web.section]}>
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
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Đường dẫn</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="at-outline" label="Slug" value={company?.slug || 'Chưa cập nhật'} />
            <InfoRow icon="business-outline" label="Chủ sở hữu" value={company?.ownerName || 'Chưa cập nhật'} />
          </View>
        </View>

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
  const href = isWeb && isLink
    ? (icon === 'mail-outline' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
      ? 'mailto:' + encodeURIComponent(value)
      : isSafeWebUrl(value) ? value : undefined)
    : undefined;
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={18} color="#6B7280" style={styles.infoIcon} />
      <View style={styles.infoContent}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text
          accessibilityRole={href ? 'link' : undefined}
          {...(href ? { href, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } : {})}
          style={[styles.infoValue, isLink && styles.infoLink, isWeb && web.value]}
          numberOfLines={isWeb ? undefined : 1}>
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

// Only applied on web; mobile keeps the original profile and pull-to-refresh.
const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, paddingHorizontal: 24, paddingVertical: 18, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  headerButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#F8FAFC' }, heading: { flex: 1, minWidth: 180 }, eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.1, color: '#64748B', marginBottom: 5 }, headerTitle: { color: '#17223B', fontSize: 23, fontWeight: '700' },
  editButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#4F46E5', borderRadius: 12, paddingHorizontal: 16, minHeight: 44 }, editText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  center: { padding: 24 }, content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: webLayout.gutter }, compact: { padding: 14 },
  refresh: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 10, marginBottom: 12 }, refreshText: { color: '#4F46E5', fontSize: 13, fontWeight: '600' },
  hero: { borderRadius: 20, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 24, paddingBottom: 28, shadowOpacity: 0, elevation: 0 }, cover: { height: 190 }, companyName: { fontSize: 28, lineHeight: 36, paddingHorizontal: 24 }, industry: { fontSize: 15, lineHeight: 23, paddingHorizontal: 24 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 }, main: { flex: 1, minWidth: 0 }, side: { width: 350, minWidth: 0 },
  section: { marginHorizontal: 0, marginTop: 0, marginBottom: 20, padding: 24, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16, shadowOpacity: 0, elevation: 0 }, paragraph: { fontSize: 16, lineHeight: 27, color: '#475569' }, secondary: { color: '#64748B', fontStyle: 'normal' }, value: { fontSize: 14, lineHeight: 22, flexShrink: 1 },
  errorBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#FEF2F2', borderRadius: 12, padding: 16, marginBottom: 20 }, errorText: { flex: 1, color: '#B91C1C', fontSize: 13, lineHeight: 21 },
});
