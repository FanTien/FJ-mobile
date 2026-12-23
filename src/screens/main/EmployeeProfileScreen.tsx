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
import type { EmployeeResponse } from '@/types';
import { getMyProfile } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

type EmployeeProfileNav = NativeStackNavigationProp<RootStackParamList, 'EmployeeProfile'>;

/**
 * Employee Profile View — màn hình xem thông tin cá nhân.
 * Fetch từ GET /api/v1/employees/me, hiển thị toàn bộ profile.
 */
export default function EmployeeProfileScreen() {
  const navigation = useNavigation<EmployeeProfileNav>();
  // route.params.updatedAt: EditProfileScreen truyền về sau khi lưu thành công.
  // Dùng làm dependency → khi param thay đổi, useFocusEffect chạy lại chắc chắn
  // (không chỉ phụ thuộc vào focus event).
  const route = useRoute<RouteProp<RootStackParamList, 'EmployeeProfile'>>();
  const [profile, setProfile] = useState<EmployeeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchProfile = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const data = await getMyProfile();
      setProfile(data);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Không thể tải thông tin cá nhân');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // useFocusEffect (thay vì useEffect): refetch mỗi khi màn hình được focus.
  // → Sau khi user sửa profile trong EditProfileScreen rồi quay về đây,
  //   màn hình vẫn còn mounted trong stack (useEffect không chạy lại),
  //   nên phải dùng useFocusEffect để load lại data mới.
  //   Nếu dùng useEffect([]) → chỉ chạy 1 lần khi mount → hiện data CŨ.
  //
  // Dep thêm route.params?.updatedAt: EditProfileScreen navigate về đây kèm
  // timestamp mới sau khi save → dependency đổi → callback chạy lại CHẮC CHẮN
  // (đây là phần "đảm bảo" phòng khi focus event không trigger đúng lúc).
  useFocusEffect(
    React.useCallback(() => {
      fetchProfile();
    }, [fetchProfile, route.params?.updatedAt]),
  );

  // Loading
  if (loading && !profile) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Thông tin cá nhân</Text>
          <View style={styles.backButton} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // Error
  if (error && !profile) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Thông tin cá nhân</Text>
          <View style={styles.backButton} />
        </View>
        <View style={styles.loadingContainer}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchProfile()}>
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
        <Text style={styles.headerTitle}>Thông tin cá nhân</Text>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.navigate('EditProfile')}
        >
          <Ionicons name="create-outline" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchProfile(true)} />
        }
      >
        {/* Avatar + Name Section */}
        <View style={styles.profileHeader}>
          <View style={styles.avatarContainer}>
            {profile?.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Ionicons name="person" size={36} color="#fff" />
              </View>
            )}
          </View>
          <Text style={styles.fullName}>{profile?.fullName ?? 'Chưa cập nhật'}</Text>
          <Text style={styles.title}>{profile?.title || 'Chưa có chức danh'}</Text>
          <View style={styles.badgeRow}>
            {profile?.isOpenToWork ? (
              <View style={styles.badgeOpenToWork}>
                <Ionicons name="briefcase" size={12} color="#059669" />
                <Text style={styles.badgeOpenText}>Sẵn sàng làm việc</Text>
              </View>
            ) : null}
            {profile?.isPublic === false ? (
              <View style={styles.badgePrivate}>
                <Ionicons name="eye-off" size={12} color="#DC2626" />
                <Text style={styles.badgePrivateText}>Hồ sơ riêng tư</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Bio */}
        <View style={styles.section}>
          {profile?.bio ? (
            <Text style={styles.bioText}>{profile.bio}</Text>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có mô tả về bản thân</Text>
          )}
        </View>

        {/* Thông tin liên hệ */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Thông tin liên hệ</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="call-outline" label="Số điện thoại" value={profile?.phone || 'Chưa cập nhật'} />
            <InfoRow icon="male-female-outline" label="Giới tính" value={formatGender(profile?.gender)} />
            <InfoRow icon="calendar-outline" label="Ngày sinh" value={profile?.dateOfBirth ? formatDate(profile.dateOfBirth) : 'Chưa cập nhật'} />
            <InfoRow icon="location-outline" label="Thành phố" value={profile?.city || 'Chưa cập nhật'} />
            <InfoRow icon="home-outline" label="Địa chỉ" value={profile?.address || 'Chưa cập nhật'} />
          </View>
        </View>

        {/* Liên kết */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Liên kết</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="logo-github" label="GitHub" value={profile?.githubUrl || 'Chưa cập nhật'} isLink={!!profile?.githubUrl} />
            <InfoRow icon="logo-linkedin" label="LinkedIn" value={profile?.linkedinUrl || 'Chưa cập nhật'} isLink={!!profile?.linkedinUrl} />
            <InfoRow icon="globe-outline" label="Portfolio" value={profile?.portfolioUrl || 'Chưa cập nhật'} isLink={!!profile?.portfolioUrl} />
            <InfoRow icon="document-text-outline" label="CV" value={profile?.cvUrl || 'Chưa cập nhật'} isLink={!!profile?.cvUrl} />
          </View>
        </View>

        {/* Kỹ năng */}
        <View style={styles.section}>
          {/* Header row: title + nút edit (bút chì) → EditSkillsScreen */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInRow]}>Kỹ năng</Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('EditSkills')}
              style={styles.sectionEditBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="create-outline" size={18} color="#4F46E5" />
            </TouchableOpacity>
          </View>
          {profile?.skills && profile.skills.length > 0 ? (
            <View style={styles.skillsContainer}>
              {profile.skills.map((skill, index) => (
                <View key={index} style={styles.skillTag}>
                  <Text style={styles.skillText}>{skill}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có kỹ năng nào</Text>
          )}
        </View>

        {/* Kinh nghiệm */}
        <View style={styles.section}>
          {/* Header row: title + nút edit (bút chì) → EditExperiencesScreen */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInRow]}>Kinh nghiệm</Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('EditExperiences')}
              style={styles.sectionEditBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="create-outline" size={18} color="#4F46E5" />
            </TouchableOpacity>
          </View>
          {profile?.experiences && profile.experiences.length > 0 ? (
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
                    <Text style={styles.expDesc} numberOfLines={3}>{exp.description}</Text>
                  ) : null}
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có kinh nghiệm làm việc</Text>
          )}
        </View>

        {/* Học vấn */}
        <View style={styles.section}>
          {/* Header row: title + nút edit (bút chì) → EditEducationScreen */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInRow]}>Học vấn</Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('EditEducation')}
              style={styles.sectionEditBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="create-outline" size={18} color="#4F46E5" />
            </TouchableOpacity>
          </View>
          {profile?.education && profile.education.length > 0 ? (
            profile.education.map((edu, index) => (
              <View key={index} style={styles.expCard}>
                <View style={styles.expDot} />
                <View style={styles.expContent}>
                  <Text style={styles.expPosition}>{edu.school ?? 'Chưa có tên trường'}</Text>
                  <Text style={styles.expCompany}>{edu.major || 'Chưa có chuyên ngành'}</Text>
                  <Text style={styles.expDate}>
                    {formatDateRange(edu.startDate, edu.endDate, edu.isCurrent)}
                  </Text>
                  {edu.degree ? (
                    <Text style={styles.expDesc}>{edu.degree}</Text>
                  ) : null}
                  {edu.description ? (
                    <Text style={styles.expDesc}>{edu.description}</Text>
                  ) : null}
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có thông tin học vấn</Text>
          )}
        </View>

        {/* Chứng chỉ */}
        <View style={styles.section}>
          {/* Header row: title + nút edit (bút chì) → ManageCertificatesScreen */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInRow]}>Chứng chỉ</Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('ManageCertificates')}
              style={styles.sectionEditBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="create-outline" size={18} color="#4F46E5" />
            </TouchableOpacity>
          </View>
          {profile?.certificates && profile.certificates.length > 0 ? (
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
            <Text style={styles.emptyPlaceholder}>Chưa có chứng chỉ nào</Text>
          )}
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
//  HELPERS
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
  badgeRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  badgeOpenToWork: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  badgeOpenText: { fontSize: 12, color: '#059669', fontWeight: '600' },
  badgePrivate: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  badgePrivateText: { fontSize: 12, color: '#DC2626', fontWeight: '600' },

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
  // Header row của section: title bên trái, nút edit bên phải
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  // Trong header row, title không cần marginBottom nữa (row đã lo)
  sectionTitleInRow: { marginBottom: 0 },
  sectionEditBtn: {
    padding: 4,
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
  expCard: {
    flexDirection: 'row',
    marginBottom: 16,
  },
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
