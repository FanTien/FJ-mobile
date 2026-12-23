// =====================================================================
// EmployeePublicProfileScreen — Hồ sơ CÔNG KHAI của 1 ứng viên (role COMPANY)
// =====================================================================
// Màn hình xem profile đầy đủ của 1 employee, mở từ ApplicantDetailScreen
// qua nút "Xem hồ sơ đầy đủ".
//
// 📡 API dùng (EmployeeController BE):
//   - GET /api/v1/employees/{employeeId} → getPublicEmployeeProfile()
//     Public endpoint — ai cũng xem được (kể cả COMPANY).
//     Nếu employee isPublic = false HOẶC user bị ban → 404 EMPLOYEE_NOT_FOUND.
//
// 🔒 Vì endpoint chỉ trả data khi isPublic = true, nên toàn bộ thông tin
// hiển thị ở đây là data công khai — không cần xử lý privacy như
// ApplicantDetailScreen (nơi ứng viên có thể ẩn thông tin).
//
// 👁️ KHÁC EmployeeProfileScreen (xem profile CỦA MÌNH):
//   - Không có nút edit (bút chì) — đây là chế độ XEM (view-only)
//   - Fetch theo employeeId từ route (không phải /me)
//   - Bổ sung section Chứng chỉ (certificates) — thứ mà
//     ApplicationDetailResponse KHÔNG có, chỉ profile đầy đủ mới có

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  Image,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, EmployeeResponse } from '@/types';
import { getPublicEmployeeProfile } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';
import { webLayout } from '@/config/layout';

const isWeb = Platform.OS === 'web';

type EmployeePublicProfileNav = NativeStackNavigationProp<RootStackParamList, 'EmployeePublicProfile'>;

export default function EmployeePublicProfileScreen() {
  const navigation = useNavigation<EmployeePublicProfileNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'EmployeePublicProfile'>>();
  const { employeeId } = route.params;

  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const request = useRef(0);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const [profile, setProfile] = useState<EmployeeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchProfile = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setError('');
    if (isWeb) setProfile(null);
    try {
      const data = await getPublicEmployeeProfile(employeeId);
      if (isWeb && id !== request.current) return;
      setProfile(data);
    } catch (err: any) {
      if (isWeb && id !== request.current) return;
      if (isWeb) setProfile(null);
      // 404 khi ứng viên đổi isPublic sang false sau khi ứng tuyển
      // → hiển thị thông báo rõ ràng thay vì màn hình lỗi chung
      if (err.response?.status === 404) {
        setError(isWeb ? 'Hồ sơ không tồn tại hoặc không còn được công khai.' : 'Ứng viên đã ẩn hồ sơ cá nhân');
      } else {
        setError(err.response?.data?.message || 'Không thể tải hồ sơ ứng viên');
      }
    } finally {
      if (!isWeb || id === request.current) setLoading(false);
    }
  }, [employeeId]);

  // Mở màn → fetch 1 lần (useEffect thường; không cần refetch khi focus lại
  // vì đây là hồ sơ người khác, không thay đổi trong phiên làm việc này)
  useEffect(() => {
    fetchProfile();
    return () => { if (isWeb) request.current += 1; };
  }, [fetchProfile]);

  // ===== Loading =====
  if (loading && !profile) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        <Header navigation={navigation} onRefresh={fetchProfile} loading={loading} />
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // ===== Error =====
  if (error && !profile) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        <Header navigation={navigation} onRefresh={fetchProfile} loading={loading} />
        <View style={styles.centerBox}>
          <Ionicons name="eye-off-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <Text style={styles.errorHint}>
            Ứng viên có thể đã đổi hồ sơ sang chế độ riêng tư.
          </Text>
          <TouchableOpacity style={styles.retryButton} onPress={fetchProfile}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!profile) return null;

  return (
    <View style={[styles.container, isWeb && web.page]}>
      <Header navigation={navigation} onRefresh={fetchProfile} loading={loading} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.content, isWeb && width < webLayout.tablet && web.compact]}
        showsVerticalScrollIndicator={isWeb}
      >
        {/* ===== Avatar + Tên ===== */}
        <View style={[styles.profileHeader, isWeb && web.hero]}>
          <View style={styles.avatarContainer}>
            {profile.avatarUrl && (!isWeb || failedAvatar !== profile.avatarUrl) ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} onError={isWeb ? () => setFailedAvatar(profile.avatarUrl) : undefined} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Ionicons name="person" size={36} color="#fff" />
              </View>
            )}
          </View>
          <Text accessibilityRole="header" style={[styles.fullName, isWeb && web.name]}>{profile.fullName ?? 'Chưa cập nhật'}</Text>
          <Text style={styles.title}>{profile.title || 'Chưa có chức danh'}</Text>
          {profile.isOpenToWork ? (
            <View style={styles.badgeOpenToWork}>
              <Ionicons name="briefcase" size={12} color="#059669" />
              <Text style={styles.badgeOpenText}>Sẵn sàng làm việc</Text>
            </View>
          ) : null}
        </View>

        <View style={wide && web.columns}>
        <View style={wide && web.sidebar}>
        {/* ===== Bio ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          {isWeb && <Text accessibilityRole="header" style={styles.sectionTitle}>Giới thiệu</Text>}
          {profile.bio ? (
            <Text style={[styles.bioText, isWeb && web.paragraph]}>{profile.bio}</Text>
          ) : (
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có mô tả về bản thân</Text>
          )}
        </View>

        {/* ===== Thông tin liên hệ ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Thông tin liên hệ</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="call-outline" label="Số điện thoại" value={profile.phone || 'Chưa cập nhật'} />
            <InfoRow icon="male-female-outline" label="Giới tính" value={formatGender(profile.gender)} />
            <InfoRow icon="calendar-outline" label="Ngày sinh" value={profile.dateOfBirth ? formatDate(profile.dateOfBirth) : 'Chưa cập nhật'} />
            <InfoRow icon="location-outline" label="Thành phố" value={profile.city || 'Chưa cập nhật'} />
            <InfoRow icon="home-outline" label="Địa chỉ" value={profile.address || 'Chưa cập nhật'} />
          </View>
        </View>

        {/* ===== Liên kết ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Liên kết</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="logo-github" label="GitHub" value={profile.githubUrl || 'Chưa cập nhật'} isLink={!!profile.githubUrl} />
            <InfoRow icon="logo-linkedin" label="LinkedIn" value={profile.linkedinUrl || 'Chưa cập nhật'} isLink={!!profile.linkedinUrl} />
            <InfoRow icon="globe-outline" label="Portfolio" value={profile.portfolioUrl || 'Chưa cập nhật'} isLink={!!profile.portfolioUrl} />
          </View>
        </View>

        {/* ===== Kỹ năng ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Kỹ năng</Text>
          {profile.skills && profile.skills.length > 0 ? (
            <View style={styles.skillsContainer}>
              {profile.skills.map((skill, index) => (
                <View key={index} style={styles.skillTag}>
                  <Text style={styles.skillText}>{skill}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có kỹ năng nào</Text>
          )}
        </View>

        </View>
        <View style={wide && web.main}>
        {/* ===== Kinh nghiệm ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Kinh nghiệm</Text>
          {profile.experiences && profile.experiences.length > 0 ? (
            profile.experiences.map((exp, index) => (
              <View key={index} style={styles.expCard}>
                <View style={styles.expDot} />
                <View style={styles.expContent}>
                  <Text style={styles.expPosition}>{exp.position ?? 'Chưa có chức danh'}</Text>
                  <Text style={styles.expCompany}>{exp.company || 'Chưa có tên công ty'}</Text>
                  <Text style={styles.expDate}>
                    {formatDateRange(exp.startDate, exp.endDate, exp.isCurrent)}
                  </Text>
                  {exp.description ? (
                    <Text style={[styles.expDesc, isWeb && web.paragraph]} numberOfLines={isWeb ? undefined : 3}>{exp.description}</Text>
                  ) : null}
                </View>
              </View>
            ))
          ) : (
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có kinh nghiệm làm việc</Text>
          )}
        </View>

        {/* ===== Học vấn ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Học vấn</Text>
          {profile.education && profile.education.length > 0 ? (
            profile.education.map((edu, index) => (
              <View key={index} style={styles.expCard}>
                <View style={styles.expDot} />
                <View style={styles.expContent}>
                  <Text style={styles.expPosition}>{edu.school ?? 'Chưa có tên trường'}</Text>
                  <Text style={styles.expCompany}>{edu.major || 'Chưa có chuyên ngành'}</Text>
                  <Text style={styles.expDate}>
                    {formatDateRange(edu.startDate, edu.endDate, edu.isCurrent)}
                  </Text>
                  {edu.degree ? <Text style={[styles.expDesc, isWeb && web.paragraph]}>{edu.degree}</Text> : null}
                  {edu.description ? <Text style={[styles.expDesc, isWeb && web.paragraph]}>{edu.description}</Text> : null}
                </View>
              </View>
            ))
          ) : (
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có thông tin học vấn</Text>
          )}
        </View>

        {/* ===== Chứng chỉ ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Chứng chỉ</Text>
          {profile.certificates && profile.certificates.length > 0 ? (
            profile.certificates.map((cert, index) => (
              <View key={cert.id ?? index} style={styles.expCard}>
                <View style={styles.certIcon}>
                  <Ionicons name="ribbon" size={16} color="#4F46E5" />
                </View>
                <View style={styles.expContent}>
                  <Text style={styles.expPosition}>{cert.name}</Text>
                  <Text style={styles.expCompany}>{cert.issuer || 'Chưa có tổ chức cấp'}</Text>
                  <Text style={styles.expDate}>
                    {cert.issueDate ? formatDate(cert.issueDate) : 'Chưa có ngày cấp'}
                    {cert.expiryDate ? ` - ${formatDate(cert.expiryDate)}` : ''}
                  </Text>
                </View>
              </View>
            ))
          ) : (
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có chứng chỉ nào</Text>
          )}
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

/** Header chung — nút back + title */
function Header({ navigation, onRefresh, loading }: { navigation: EmployeePublicProfileNav; onRefresh: () => void; loading: boolean }) {
  if (isWeb) return <View style={web.header}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" style={web.button} onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={22} color="#475569" /></TouchableOpacity>
    <View style={web.heading}><Text style={web.eyebrow}>FINDJOB / ỨNG VIÊN</Text><Text accessibilityRole="header" style={web.headerTitle}>Hồ sơ ứng viên công khai</Text></View>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Làm mới hồ sơ" disabled={loading} style={web.button} onPress={onRefresh}>{loading ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={21} color="#4F46E5" />}<Text style={web.action}>Làm mới</Text></TouchableOpacity>
  </View>;
  return (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
        <Ionicons name="arrow-back" size={24} color="#fff" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Hồ sơ ứng viên</Text>
      <View style={styles.backButton} />
    </View>
  );
}

function InfoRow({ icon, label, value, isLink }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  isLink?: boolean;
}) {
  let href: string | undefined;
  if (isWeb && isLink) {
    try { const url = new URL(value); if (url.protocol === 'https:' || url.protocol === 'http:') href = url.href; } catch { /* Invalid URLs remain plain text. */ }
  }
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={18} color="#6B7280" style={styles.infoIcon} />
      <View style={styles.infoContent}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text
          accessibilityRole={href ? 'link' : undefined}
          onPress={href ? () => { window.open(href, '_blank', 'noopener,noreferrer'); } : undefined}
          style={[styles.infoValue, isLink && styles.infoLink, isWeb && web.value]}
          numberOfLines={isWeb ? undefined : 1}
        >{value}</Text>
      </View>
    </View>
  );
}

// ============================================================
//  HELPERS (giống EmployeeProfileScreen — giữ local cho nhất quán)
// ============================================================

function formatDate(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString('vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

function formatDateRange(start?: string, end?: string, isCurrent?: boolean): string {
  const startStr = start ? formatDate(start) : '???';
  const endStr = isCurrent ? 'Hiện tại' : end ? formatDate(end) : '???';
  return `${startStr} - ${endStr}`;
}

function formatGender(gender?: string | null): string {
  if (!gender) return 'Chưa cập nhật';
  if (gender === 'MALE') return 'Nam';
  if (gender === 'FEMALE') return 'Nữ';
  return gender;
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

  // Trạng thái UI chung
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  errorText: { color: '#EF4444', fontSize: 14, textAlign: 'center' },
  errorHint: { color: '#9CA3AF', fontSize: 13, textAlign: 'center' },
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
    paddingVertical: 24,
    paddingHorizontal: 24,
    backgroundColor: '#fff',
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  avatarContainer: {
    width: 88,
    height: 88,
    borderRadius: 44,
    marginBottom: 12,
    overflow: 'hidden',
  },
  avatarImage: { width: 88, height: 88, borderRadius: 44 },
  avatarPlaceholder: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullName: { fontSize: 22, fontWeight: '700', color: '#111827', textAlign: 'center' },
  title: { fontSize: 14, color: '#6B7280', marginTop: 4, textAlign: 'center' },
  badgeOpenToWork: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
    marginTop: 10,
  },
  badgeOpenText: { fontSize: 12, color: '#059669', fontWeight: '600' },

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
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#111827', marginBottom: 12 },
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

  // Skills
  skillsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skillTag: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  skillText: { fontSize: 13, color: '#4F46E5', fontWeight: '500' },

  // Experience / Education / Certificates
  expCard: { flexDirection: 'row', marginBottom: 16 },
  expDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#4F46E5',
    marginTop: 6,
    marginRight: 12,
  },
  certIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
    marginTop: 2,
  },
  expContent: { flex: 1 },
  expPosition: { fontSize: 15, fontWeight: '600', color: '#111827' },
  expCompany: { fontSize: 13, color: '#6B7280', marginTop: 2 },
  expDate: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },
  expDesc: { fontSize: 13, color: '#6B7280', marginTop: 6, lineHeight: 20 },
});

// Web-only layout; native retains the original section order and styles.
const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingVertical: 18, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  heading: { flex: 1, minWidth: 200 }, eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.1, color: '#64748B', marginBottom: 5 }, headerTitle: { fontSize: 20, fontWeight: '700', color: '#17223B' },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#F8FAFC' }, action: { color: '#4F46E5', fontSize: 13, fontWeight: '600' },
  content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: webLayout.gutter }, compact: { padding: 14 },
  hero: { borderRadius: 20, borderWidth: 1, borderColor: '#E2E8F0', paddingVertical: 32, marginBottom: 22, shadowOpacity: 0, elevation: 0 }, name: { fontSize: 28, lineHeight: 36 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 }, sidebar: { width: 320, minWidth: 0 }, main: { flex: 1, minWidth: 0 },
  section: { marginHorizontal: 0, marginTop: 0, marginBottom: 20, padding: 22, borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', shadowOpacity: 0, elevation: 0 },
  secondary: { color: '#64748B', fontStyle: 'normal', lineHeight: 22 }, paragraph: { fontSize: 15, lineHeight: 25, color: '#475569' }, value: { fontSize: 14, lineHeight: 22, flexShrink: 1 },
});
