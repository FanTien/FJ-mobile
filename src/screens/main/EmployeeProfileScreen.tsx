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
import type { EmployeeResponse } from '@/types';
import { getMyProfile } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

import { webLayout } from '@/config/layout';
import { getCityLabel } from '@/constants/cities';
import { downloadToDevice } from '@/utils/download';
const isWeb = Platform.OS === 'web';

type EmployeeProfileNav = NativeStackNavigationProp<RootStackParamList, 'EmployeeProfile'>;

/**
 * Employee Profile View — màn hình xem thông tin cá nhân.
 * Fetch từ GET /api/v1/employees/me, hiển thị toàn bộ profile.
 */
export default function EmployeeProfileScreen() {
  const navigation = useNavigation<EmployeeProfileNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const request = useRef(0);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  // route.params.updatedAt: EditProfileScreen truyền về sau khi lưu thành công.
  // Dùng làm dependency → khi param thay đổi, useFocusEffect chạy lại chắc chắn
  // (không chỉ phụ thuộc vào focus event).
  const route = useRoute<RouteProp<RootStackParamList, 'EmployeeProfile'>>();
  const [profile, setProfile] = useState<EmployeeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchProfile = useCallback(async (isRefresh = false) => {
    const id = ++request.current;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const data = await getMyProfile();
      if (id !== request.current) return;
      setProfile(data);
    } catch (err: any) {
      if (id !== request.current) return;
      if (isWeb && [401, 403, 404].includes(err.response?.status)) setProfile(null);
      setError(err.response?.data?.message || 'Không thể tải thông tin cá nhân');
    } finally {
      if (id === request.current) { setLoading(false); setRefreshing(false); }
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
      void fetchProfile();
      return () => { request.current += 1; };
    }, [fetchProfile, route.params?.updatedAt]),
  );

  const webHeader = (
    <View style={web.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" style={web.action}
        onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Profile')}>
        <Ionicons name="arrow-back" size={22} color="#4F46E5" />
      </TouchableOpacity>
      <Text accessibilityRole="header" style={web.headerTitle}>Hồ sơ cá nhân</Text>
      <TouchableOpacity accessibilityRole="button" style={web.action} disabled={loading || refreshing} onPress={() => fetchProfile(true)}>
        {loading || refreshing ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={20} color="#4F46E5" />}
        <Text style={web.link}>Làm mới</Text>
      </TouchableOpacity>
      {!!profile && <TouchableOpacity accessibilityRole="button" style={web.edit}
        onPress={() => navigation.navigate('EditProfile')}>
        <Ionicons name="create-outline" size={18} color="#fff" />
        <Text style={web.editText}>Sửa hồ sơ</Text>
      </TouchableOpacity>}
    </View>
  );

  // Loading
  if (loading && !profile) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        {isWeb ? webHeader : (
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Thông tin cá nhân</Text>
          <View style={styles.backButton} />
        </View>
        )}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // Error
  if (error && !profile) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        {isWeb ? webHeader : (
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Thông tin cá nhân</Text>
          <View style={styles.backButton} />
        </View>
        )}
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
    <View style={[styles.container, isWeb && web.page]}>
      {/* Header */}
      {isWeb ? webHeader : (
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
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.content]}
        showsVerticalScrollIndicator={isWeb}
        refreshControl={isWeb ? undefined : (
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchProfile(true)} />
        )}
      >
        {isWeb && error && (
          <View style={web.errorBox}>
            <Text accessibilityRole="alert" style={web.error}>{error}</Text>
            <TouchableOpacity accessibilityRole="button" disabled={loading || refreshing} style={web.action} onPress={() => fetchProfile(true)}>
              <Text style={web.link}>Thử lại</Text>
            </TouchableOpacity>
          </View>
        )}
        <View style={wide && web.columns}>
        <View style={wide && web.side}>
        {/* Avatar + Name Section */}
        <View style={[styles.profileHeader, isWeb && web.profileHeader]}>
          <View style={styles.avatarContainer}>
            {profile?.avatarUrl && failedAvatar !== profile.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} onError={() => setFailedAvatar(profile.avatarUrl)} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Ionicons name="person" size={36} color="#fff" />
              </View>
            )}
          </View>
          <Text style={styles.fullName}>{profile?.fullName ?? 'Chưa cập nhật'}</Text>
          <Text style={styles.title}>{profile?.title || 'Chưa có chức danh'}</Text>
          <View style={[styles.badgeRow, isWeb && web.wrap]}>
            {profile?.isOpenToWork ? (
              <View style={styles.badgeOpenToWork}>
                <Ionicons name="briefcase" size={12} color="#059669" />
                <Text style={styles.badgeOpenText}>Sẵn sàng làm việc</Text>
              </View>
            ) : null}
            {isWeb && profile?.isPublic === true && (
              <View style={styles.badgeOpenToWork}>
                <Ionicons name="eye-outline" size={12} color="#059669" />
                <Text style={styles.badgeOpenText}>Hồ sơ công khai</Text>
              </View>
            )}
            {profile?.isPublic === false ? (
              <View style={styles.badgePrivate}>
                <Ionicons name="eye-off" size={12} color="#DC2626" />
                <Text style={styles.badgePrivateText}>Hồ sơ riêng tư</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Bio */}
        <View style={[styles.section, isWeb && web.section]}>
          {profile?.bio ? (
            <Text style={styles.bioText}>{profile.bio}</Text>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có mô tả về bản thân</Text>
          )}
        </View>

        {/* Thông tin liên hệ */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Thông tin liên hệ</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="call-outline" label="Số điện thoại" value={profile?.phone || 'Chưa cập nhật'} />
            <InfoRow icon="male-female-outline" label="Giới tính" value={formatGender(profile?.gender)} />
            <InfoRow icon="calendar-outline" label="Ngày sinh" value={profile?.dateOfBirth ? formatDate(profile.dateOfBirth) : 'Chưa cập nhật'} />
            <InfoRow icon="location-outline" label="Thành phố" value={isWeb ? getCityLabel(profile?.city) : profile?.city || 'Chưa cập nhật'} />
            <InfoRow icon="home-outline" label="Địa chỉ" value={profile?.address || 'Chưa cập nhật'} />
          </View>
        </View>

        {/* Liên kết */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Liên kết</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="logo-github" label="GitHub" value={profile?.githubUrl || 'Chưa cập nhật'} isLink={!!profile?.githubUrl} />
            <InfoRow icon="logo-linkedin" label="LinkedIn" value={profile?.linkedinUrl || 'Chưa cập nhật'} isLink={!!profile?.linkedinUrl} />
            <InfoRow icon="globe-outline" label="Portfolio" value={profile?.portfolioUrl || 'Chưa cập nhật'} isLink={!!profile?.portfolioUrl} />
            {!isWeb && <InfoRow icon="document-text-outline" label="CV" value={profile?.cvUrl || 'Chưa cập nhật'} isLink={!!profile?.cvUrl} />}
          </View>
        </View>

        </View>
        <View style={wide && web.main}>
        {/* Kỹ năng */}
        <View style={[styles.section, isWeb && web.section]}>
          {/* Header row: title + nút edit (bút chì) → EditSkillsScreen */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInRow]}>Kỹ năng</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Sửa kỹ năng"
              onPress={() => navigation.navigate('EditSkills')}
              style={[styles.sectionEditBtn, isWeb && web.action]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="create-outline" size={18} color="#4F46E5" />
              {isWeb && <Text style={web.link}>Chỉnh sửa</Text>}
            </TouchableOpacity>
          </View>
          {profile?.skills && profile.skills.length > 0 ? (
            <View style={styles.skillsContainer}>
              {profile.skills.map((skill, index) => (
                <View key={index} style={[styles.skillTag, isWeb && web.chip]}>
                  <Text style={styles.skillText}>{skill}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có kỹ năng nào</Text>
          )}
        </View>

        {isWeb && (
          <View style={[styles.section, web.section]}>
            <Text style={styles.sectionTitle}>CV của bạn</Text>
            {profile?.cvUrl ? <ProfileCv key={profile.cvUrl} url={profile.cvUrl} /> : <Text style={styles.emptyPlaceholder}>Chưa cập nhật CV</Text>}
          </View>
        )}
        {/* Kinh nghiệm */}
        <View style={[styles.section, isWeb && web.section]}>
          {/* Header row: title + nút edit (bút chì) → EditExperiencesScreen */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInRow]}>Kinh nghiệm</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Sửa kinh nghiệm"
              onPress={() => navigation.navigate('EditExperiences')}
              style={[styles.sectionEditBtn, isWeb && web.action]}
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
                    <Text style={styles.expDesc} numberOfLines={isWeb ? undefined : 3}>{exp.description}</Text>
                  ) : null}
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có kinh nghiệm làm việc</Text>
          )}
        </View>

        {/* Học vấn */}
        <View style={[styles.section, isWeb && web.section]}>
          {/* Header row: title + nút edit (bút chì) → EditEducationScreen */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInRow]}>Học vấn</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Sửa học vấn"
              onPress={() => navigation.navigate('EditEducation')}
              style={[styles.sectionEditBtn, isWeb && web.action]}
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
        <View style={[styles.section, isWeb && web.section]}>
          {/* Header row: title + nút edit (bút chì) → ManageCertificatesScreen */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInRow]}>Chứng chỉ</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Quản lý chứng chỉ"
              onPress={() => navigation.navigate('ManageCertificates')}
              style={[styles.sectionEditBtn, isWeb && web.action]}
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
  let href: string | undefined;
  if (isWeb && isLink) {
    try {
      const url = new URL(value);
      if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) href = url.href;
    } catch { /* Liên kết không hợp lệ vẫn hiển thị dạng văn bản. */ }
  }
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={18} color="#6B7280" style={styles.infoIcon} />
      <View style={styles.infoContent}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={[styles.infoValue, (isWeb ? !!href : isLink) && styles.infoLink]}
          accessibilityRole={href ? 'link' : undefined}
          onPress={href ? () => { window.open(href, '_blank', 'noopener,noreferrer'); } : undefined}
          numberOfLines={isWeb ? undefined : 1}>
          {value}
        </Text>
      </View>
    </View>
  );
}

// ============================================================
//  HELPERS
// ============================================================

function ProfileCv({ url }: { url: string }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const downloadLock = useRef(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    let blobUrl = '';
    setSrc('');
    setFailed(false);
    void import('@/utils/download.web').then(({ fetchPdf }) => fetchPdf(url))
      .then(href => {
        if (!active) { URL.revokeObjectURL(href); return; }
        blobUrl = href;
        setSrc(href);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [url, retry]));
  const download = async () => {
    if (downloadLock.current) return;
    downloadLock.current = true;
    setDownloading(true);
    try { await downloadToDevice(url, 'CV_ca_nhan.pdf'); }
    finally { downloadLock.current = false; setDownloading(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      <TouchableOpacity accessibilityRole="button" style={web.action} disabled={downloading} onPress={download}>
        {downloading ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="download-outline" size={18} color="#4F46E5" />}
        <Text style={web.link}>Tải xuống CV</Text>
      </TouchableOpacity>
      {failed ? (
        <View>
          <Text accessibilityRole="alert" style={web.error}>Không tải được CV. Bạn có thể thử lại hoặc tải xuống.</Text>
          <TouchableOpacity accessibilityRole="button" style={web.action} onPress={() => setRetry(value => value + 1)}>
            <Text style={web.link}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : src ? (
        <iframe title="CV cá nhân" src={src + '#toolbar=0&view=FitH'}
          style={{ display: 'block', width: '100%', height: '70vh', minHeight: 400, border: 0 }} />
      ) : <ActivityIndicator accessibilityLabel="Đang tải CV" color="#4F46E5" />}
    </View>
  );
}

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

const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 16, backgroundColor: '#fff' },
  headerTitle: { flex: 1, minWidth: 160, fontSize: 22, fontWeight: '700', color: '#17223B' },
  action: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  link: { color: '#4F46E5', fontSize: 13, fontWeight: '600' },
  edit: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#4F46E5' },
  editText: { color: '#fff', fontWeight: '600' },
  content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  side: { width: 330, minWidth: 0 },
  main: { flex: 1, minWidth: 0 },
  profileHeader: { borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 16, shadowOpacity: 0, elevation: 0 },
  section: { marginHorizontal: 0, marginTop: 0, marginBottom: 16, padding: 20, borderWidth: 1, borderColor: '#E2E8F0', shadowOpacity: 0, elevation: 0 },
  wrap: { flexWrap: 'wrap', justifyContent: 'center' },
  chip: { maxWidth: '100%' },
  errorBox: { padding: 12, borderRadius: 12, backgroundColor: '#FEF2F2', marginBottom: 16 },
  error: { color: '#B91C1C', lineHeight: 21 },
});

