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

import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  Image,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, EmployeeResponse } from '@/types';
import { getPublicEmployeeProfile } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

type EmployeePublicProfileNav = NativeStackNavigationProp<RootStackParamList, 'EmployeePublicProfile'>;

export default function EmployeePublicProfileScreen() {
  const navigation = useNavigation<EmployeePublicProfileNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'EmployeePublicProfile'>>();
  const { employeeId } = route.params;

  const [profile, setProfile] = useState<EmployeeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getPublicEmployeeProfile(employeeId);
      setProfile(data);
    } catch (err: any) {
      // 404 khi ứng viên đổi isPublic sang false sau khi ứng tuyển
      // → hiển thị thông báo rõ ràng thay vì màn hình lỗi chung
      if (err.response?.status === 404) {
        setError('Ứng viên đã ẩn hồ sơ cá nhân');
      } else {
        setError(err.response?.data?.message || 'Không thể tải hồ sơ ứng viên');
      }
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  // Mở màn → fetch 1 lần (useEffect thường; không cần refetch khi focus lại
  // vì đây là hồ sơ người khác, không thay đổi trong phiên làm việc này)
  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // ===== Loading =====
  if (loading && !profile) {
    return (
      <View style={styles.container}>
        <Header navigation={navigation} />
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // ===== Error =====
  if (error && !profile) {
    return (
      <View style={styles.container}>
        <Header navigation={navigation} />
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
    <View style={styles.container}>
      <Header navigation={navigation} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ===== Avatar + Tên ===== */}
        <View style={styles.profileHeader}>
          <View style={styles.avatarContainer}>
            {profile.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Ionicons name="person" size={36} color="#fff" />
              </View>
            )}
          </View>
          <Text style={styles.fullName}>{profile.fullName ?? 'Chưa cập nhật'}</Text>
          <Text style={styles.title}>{profile.title || 'Chưa có chức danh'}</Text>
          {profile.isOpenToWork ? (
            <View style={styles.badgeOpenToWork}>
              <Ionicons name="briefcase" size={12} color="#059669" />
              <Text style={styles.badgeOpenText}>Sẵn sàng làm việc</Text>
            </View>
          ) : null}
        </View>

        {/* ===== Bio ===== */}
        <View style={styles.section}>
          {profile.bio ? (
            <Text style={styles.bioText}>{profile.bio}</Text>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có mô tả về bản thân</Text>
          )}
        </View>

        {/* ===== Thông tin liên hệ ===== */}
        <View style={styles.section}>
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
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Liên kết</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="logo-github" label="GitHub" value={profile.githubUrl || 'Chưa cập nhật'} isLink={!!profile.githubUrl} />
            <InfoRow icon="logo-linkedin" label="LinkedIn" value={profile.linkedinUrl || 'Chưa cập nhật'} isLink={!!profile.linkedinUrl} />
            <InfoRow icon="globe-outline" label="Portfolio" value={profile.portfolioUrl || 'Chưa cập nhật'} isLink={!!profile.portfolioUrl} />
          </View>
        </View>

        {/* ===== Kỹ năng ===== */}
        <View style={styles.section}>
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
            <Text style={styles.emptyPlaceholder}>Chưa có kỹ năng nào</Text>
          )}
        </View>

        {/* ===== Kinh nghiệm ===== */}
        <View style={styles.section}>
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
                    <Text style={styles.expDesc} numberOfLines={3}>{exp.description}</Text>
                  ) : null}
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có kinh nghiệm làm việc</Text>
          )}
        </View>

        {/* ===== Học vấn ===== */}
        <View style={styles.section}>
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
                  {edu.degree ? <Text style={styles.expDesc}>{edu.degree}</Text> : null}
                  {edu.description ? <Text style={styles.expDesc}>{edu.description}</Text> : null}
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có thông tin học vấn</Text>
          )}
        </View>

        {/* ===== Chứng chỉ ===== */}
        <View style={styles.section}>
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

/** Header chung — nút back + title */
function Header({ navigation }: { navigation: EmployeePublicProfileNav }) {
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
