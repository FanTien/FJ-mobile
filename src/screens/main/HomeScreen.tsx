// ================================================================
// HomeScreen — Màn hình Trang chủ
// ================================================================
// Đây là màn hình đầu tiên user nhìn thấy sau khi đăng nhập.
//
// ⚠️ TÁCH THEO ROLE:
//   - USER (người tìm việc)  → Header + 2 stat nhanh + card chào mừng
//                              + quick actions (UI cũ, giữ nguyên)
//   - COMPANY (nhà tuyển dụng) → Header + DASHBOARD THỐNG KÊ đầy đủ:
//                              4 chỉ số (tin tuyển dụng / đang tuyển /
//                              ứng viên / follower) + phân bố đơn theo
//                              trạng thái + 5 đơn gần nhất (tap → chi tiết)
//
// Dashboard lấy từ GET /api/v1/companies/me/stats — đưa thẳng lên
// trang chủ để nhà tuyển dụng thấy số liệu ngay khi mở app.

import React, { useState, useEffect, useCallback } from 'react';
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
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainTabParamList, RootStackParamList, CompanyStatsResponse } from '@/types';
import { storage } from '@/services/storage';
import { getCompanyStats } from '@/services/companyService';
import { getMyApplications } from '@/services/applicationService';
import { getSavedJobs } from '@/services/savedJobService';
import { getUnreadCount } from '@/services/notificationService';
import { formatAppliedAt } from '@/utils/format';
import { Ionicons } from '@expo/vector-icons';
import EmployerWebDashboard from './EmployerWebDashboard';
import JobSeekerWebHome from './JobSeekerWebHome';

// HomeScreen nằm trong Tab (HomeTab) nhưng navigate tới CẢ màn Tab lẫn màn
// Stack (MyApplications, FollowedCompanies...) → cần CompositeNavigationProp
// kết hợp 2 navigator (pattern giống SearchScreen/CompanySearchScreen).
//   - BottomTabNavigationProp<MainTabParamList, 'HomeTab'>: navigate sang tab khác
//     (Search / Saved)
//   - NativeStackNavigationProp<RootStackParamList>: navigate lên màn Stack
//     (MyApplications / FollowedCompanies)
type HomeNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'HomeTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

// Nhãn + màu cho từng trạng thái đơn (khớp STATUS_META các màn khác)
const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  PENDING:     { label: 'Chờ duyệt', bg: '#FEF3C7', text: '#D97706' },
  REVIEWING:   { label: 'Đang xem xét', bg: '#DBEAFE', text: '#2563EB' },
  SHORTLISTED: { label: 'Lọt danh sách', bg: '#EDE9FE', text: '#7C3AED' },
  ACCEPTED:    { label: 'Đã nhận', bg: '#D1FAE5', text: '#059669' },
  REJECTED:    { label: 'Đã từ chối', bg: '#FEE2E2', text: '#DC2626' },
  CANCELLED:   { label: 'Đã huỷ', bg: '#F3F4F6', text: '#6B7280' },
};

// 4 chỉ số chính trên dashboard COMPANY (lấy trực tiếp từ CompanyStatsResponse)
type StatKey = keyof Pick<CompanyStatsResponse, 'totalJobs' | 'activeJobs' | 'totalApplicants' | 'totalFollowers'>;
const STAT_CARDS: { key: StatKey; label: string; icon: React.ComponentProps<typeof Ionicons>['name']; color: string }[] = [
  { key: 'totalJobs',       label: 'Tổng tin tuyển dụng', icon: 'briefcase-outline', color: '#4F46E5' },
  { key: 'activeJobs',      label: 'Đang tuyển dụng',     icon: 'rocket-outline',    color: '#059669' },
  { key: 'totalApplicants', label: 'Tổng ứng viên',       icon: 'people-outline',    color: '#D97706' },
  { key: 'totalFollowers',  label: 'Người theo dõi',      icon: 'heart-outline',     color: '#DB2777' },
];

/**
 * HomeScreen — Component chính của Tab "Trang chủ".
 *
 * Cách hoạt động:
 *   - Đọc thông tin user từ storage (đã lưu lúc login) → hiển thị tên + role
 *   - Nếu là COMPANY → fetch /companies/me/stats (useFocusEffect) hiển thị dashboard
 *   - Nếu là USER → giữ nguyên UI cũ (2 stat nhanh cứng = 0)
 */
export default function HomeScreen() {
  const navigation = useNavigation<HomeNav>();

  // ---- State: thông tin user (từ storage) ----
  const [user, setUser] = useState<{ username: string; roles?: { id: number; name: string }[] } | null>(null);

  // ---- State: dashboard stats (chỉ dùng cho COMPANY) ----
  const [stats, setStats] = useState<CompanyStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState('');

  // ---- State: số liệu 2 stat card nhanh (chỉ dùng cho USER) ----
  // appliedCount: tổng số đơn đã ứng tuyển (GET /api/v1/applications/me → totalItems)
  // savedCount:    tổng số job đã lưu        (GET /api/v1/saved-jobs/me → totalItems)
  const [userCounts, setUserCounts] = useState<{ applied: number; saved: number }>({ applied: 0, saved: 0 });

  const [refreshing, setRefreshing] = useState(false);
  const [webCounts, setWebCounts] = useState<{ applied: number | null; saved: number | null }>({ applied: null, saved: null });
  const [countsLoading, setCountsLoading] = useState(true);
  const [countsError, setCountsError] = useState(false);

  // ---- State: số thông báo chưa đọc (badge trên icon chuông) ----
  // GET /api/v1/notifications/unread-count — cả USER lẫn COMPANY đều có.
  const [unreadCount, setUnreadCount] = useState(0);

  // ---- Load user khi mount ----
  useEffect(() => {
    storage.getUser().then(setUser);
  }, []);

  // ---- Xác định role ----
  // roles[0].name là RoleEnum BE: 'USER' | 'COMPANY' (KHÔNG có prefix 'ROLE_').
  const isCompany = user?.roles?.[0]?.name === 'COMPANY';
  const roleName = isCompany ? 'Nhà tuyển dụng' : 'Người tìm việc';

  // ---- Fetch dashboard stats (COMPANY) ----
  const fetchStats = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setStatsLoading(true);
    setStatsError('');

    try {
      const data = await getCompanyStats();
      setStats(data);
    } catch (err: any) {
      setStatsError(err.response?.data?.message || 'Không thể tải thống kê');
    } finally {
      setStatsLoading(false);
      setRefreshing(false);
    }
  }, []);

  // ---- Fetch 2 số liệu nhanh cho USER (chỉ gọi khi role USER) ----
  // Dùng size=1: không cần tải toàn bộ list, chỉ cần đọc totalItems của
  // PaginatedResult để lấy tổng. Cả 2 API yêu cầu hasRole('USER') —
  // nên chỉ gọi khi chắc chắn là USER (user đã load + !isCompany).
  const fetchUserCounts = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    if (Platform.OS === 'web') { setCountsLoading(true); setCountsError(false); }

    try {
      // Promise.allSettled: 1 API lỗi không làm hỏng cái còn lại
      const [appliedRes, savedRes] = await Promise.allSettled([
        getMyApplications({ page: 0, size: 1 }),
        getSavedJobs({ page: 0, size: 1 }),
      ]);

      if (Platform.OS === 'web') {
        setCountsError(appliedRes.status === 'rejected' || savedRes.status === 'rejected');
        setWebCounts((previous) => ({
          applied: appliedRes.status === 'fulfilled' ? appliedRes.value.totalItems : previous.applied,
          saved: savedRes.status === 'fulfilled' ? savedRes.value.totalItems : previous.saved,
        }));
      }
      setUserCounts({
        applied: appliedRes.status === 'fulfilled' ? appliedRes.value.totalItems : 0,
        saved: savedRes.status === 'fulfilled' ? savedRes.value.totalItems : 0,
      });
    } finally {
      setRefreshing(false);
      if (Platform.OS === 'web') setCountsLoading(false);
    }
  }, []);

  // ---- Fetch số thông báo chưa đọc (badge chuông) — chạy riêng, 1 API nhẹ ----
  // Cả USER lẫn COMPANY đều nhận thông báo nên không cần check role.
  const fetchUnread = useCallback(async () => {
    try {
      const count = await getUnreadCount();
      setUnreadCount(count);
    } catch {
      // Lỗi thì giữ nguyên badge cũ — không ảnh hưởng phần còn lại của màn
    }
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      fetchUnread();
    }, [fetchUnread]),
  );

  // Refetch mỗi khi màn hình focus (quay về từ màn khác → số liệu mới)
  // Phân theo role:
  //   - COMPANY → fetchStats (dashboard)
  //   - USER    → fetchUserCounts (2 stat nhanh)
  // ⚠️ Chỉ gọi khi user ĐÃ load: khi user = null thì isCompany = false →
  // nhánh USER sẽ chạy nhầm cho COMPANY (403) nếu không check user.
  useFocusEffect(
    React.useCallback(() => {
      if (!user) return;
      if (isCompany) {
        fetchStats();
      } else {
        fetchUserCounts();
      }
    }, [user, isCompany, fetchStats, fetchUserCounts]),
  );

  // ---- Phân bố trạng thái đơn (chỉ hiện count > 0, giữ thứ tự STATUS_META) ----
  const statusEntries = Object.keys(STATUS_META)
    .filter((s) => (stats?.applicationsByStatus?.[s] ?? 0) > 0)
    .map((s) => ({
      status: s,
      meta: STATUS_META[s],
      count: stats?.applicationsByStatus?.[s] ?? 0,
    }));

  const recent = stats?.recentApplications ?? [];

  if (Platform.OS === 'web' && isCompany) {
    return (
      <EmployerWebDashboard
        username={user?.username ?? 'Nhà tuyển dụng'}
        stats={stats}
        loading={statsLoading || refreshing}
        error={statsError}
        unreadCount={unreadCount}
        onRefresh={() => { fetchStats(true); fetchUnread(); }}
        onNotifications={() => navigation.navigate('Notification')}
        onCreateJob={() => navigation.navigate('JobForm', {})}
        onManageJobs={() => navigation.navigate('JobManageTab')}
        onFindCandidates={() => navigation.navigate('CandidateSearch')}
        onCompanyProfile={() => navigation.navigate('CompanyProfile')}
        onApplicant={(applicationId) => navigation.navigate('ApplicantDetail', { applicationId })}
      />
    );
  }

  if (Platform.OS === 'web' && !user) return <View style={[styles.container, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color="#4F46E5" /></View>;
  if (Platform.OS === 'web' && user?.roles?.some((role) => role.name === 'USER') && !isCompany) {
    return <JobSeekerWebHome
      username={user.username} applied={webCounts.applied} saved={webCounts.saved}
      loading={countsLoading} error={countsError} unreadCount={unreadCount}
      onRefresh={() => { if (!countsLoading) { fetchUserCounts(true); fetchUnread(); } }}
      onSearch={() => navigation.navigate('Search', { initialMode: 'job' })}
      onCompanies={() => navigation.navigate('Search', { initialMode: 'company' })}
      onApplied={() => navigation.navigate('MyApplications')}
      onSaved={() => navigation.navigate('Saved')}
      onFollowing={() => navigation.navigate('FollowedCompanies')}
      onProfile={() => navigation.navigate('EmployeeProfile')}
      onNotifications={() => navigation.navigate('Notification')}
    />;
  }

  return (
    <View style={styles.container}>
      {/* ================================================================ */}
      {/* HEADER — nền tím, tên user + badge role                          */}
      {/* ================================================================ */}
      <View style={styles.header}>
        <Text style={styles.greeting}>Xin chào,</Text>
        <Text style={styles.username} numberOfLines={1}>{user?.username ?? 'Người dùng'}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{roleName}</Text>
        </View>

        {/* ---- Icon chuông thông báo (góc phải header) — cả 2 role ----
            Badge đỏ hiện số thông báo chưa đọc (fetch qua fetchUnread khi focus).
            Tap → mở NotificationScreen (danh sách thông báo in-app). */}
        <TouchableOpacity
          style={styles.bellButton}
          onPress={() => navigation.navigate('Notification')}
          activeOpacity={0.7}
          hitSlop={8}
        >
          <Ionicons name="notifications-outline" size={24} color="#fff" />
          {unreadCount > 0 && (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          // Pull-to-refresh dùng chung: reload đúng dữ liệu theo role
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              if (isCompany) fetchStats(true);
              else fetchUserCounts(true);
            }}
          />
        }
      >
        {isCompany ? (
          /* ================================================================
             COMPANY — DASHBOARD THỐNG KÊ (GET /api/v1/companies/me/stats)
             ================================================================ */
          <>
            {/* ---- Loading lần đầu ---- */}
            {statsLoading && !stats ? (
              <View style={styles.statsLoadingBox}>
                <ActivityIndicator size="large" color="#4F46E5" />
              </View>
            ) : statsError && !stats ? (
              /* ---- Lỗi lần đầu ---- */
              <View style={styles.statsLoadingBox}>
                <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
                <Text style={styles.statsErrorText}>{statsError}</Text>
                <TouchableOpacity style={styles.retryButton} onPress={() => fetchStats()}>
                  <Text style={styles.retryText}>Thử lại</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {/* ===== 4 Stat Cards ===== */}
                <View style={styles.cardsGrid}>
                  {STAT_CARDS.map((card) => (
                    <View key={card.key} style={styles.dashStatCard}>
                      <View style={[styles.statIconBox, { backgroundColor: `${card.color}1A` }]}>
                        <Ionicons name={card.icon} size={20} color={card.color} />
                      </View>
                      <Text style={styles.statValue}>{stats?.[card.key] ?? 0}</Text>
                      <Text style={styles.statLabel}>{card.label}</Text>
                    </View>
                  ))}
                </View>

                {/* ===== Phân bố đơn theo trạng thái ===== */}
                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Đơn ứng tuyển theo trạng thái</Text>
                    <Text style={styles.sectionCount}>Tổng {stats?.totalApplicants ?? 0}</Text>
                  </View>

                  {statusEntries.length === 0 ? (
                    <Text style={styles.emptyText}>Chưa có ứng viên nào ứng tuyển.</Text>
                  ) : (
                    <View style={styles.statusList}>
                      {statusEntries.map(({ status, meta, count }) => (
                        <View key={status} style={styles.statusRow}>
                          <View style={[styles.statusDot, { backgroundColor: meta.text }]} />
                          <Text style={styles.statusLabel}>{meta.label}</Text>
                          <View style={[styles.statusCountBadge, { backgroundColor: meta.bg }]}>
                            <Text style={[styles.statusCountText, { color: meta.text }]}>{count}</Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </View>

                {/* ===== Đơn ứng tuyển gần nhất ===== */}
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Đơn ứng tuyển gần nhất</Text>

                  {recent.length === 0 ? (
                    <Text style={styles.emptyText}>Chưa có đơn ứng tuyển nào.</Text>
                  ) : (
                    recent.map((app) => (
                      <TouchableOpacity
                        key={app.applicationId}
                        style={styles.appRow}
                        activeOpacity={0.7}
                        onPress={() =>
                          navigation.navigate('ApplicantDetail', { applicationId: app.applicationId })
                        }
                      >
                        {app.avatarUrl ? (
                          <Image source={{ uri: app.avatarUrl }} style={styles.avatar} />
                        ) : (
                          <View style={[styles.avatar, styles.avatarPlaceholder]}>
                            <Ionicons name="person" size={18} color="#fff" />
                          </View>
                        )}
                        <View style={styles.appInfo}>
                          <Text style={styles.appName} numberOfLines={1}>{app.employeeName}</Text>
                          <Text style={styles.appJob} numberOfLines={1}>{app.jobTitle}</Text>
                          <Text style={styles.appTime}>Ứng tuyển lúc {formatAppliedAt(app.appliedAt)}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color="#D1D5DB" />
                      </TouchableOpacity>
                    ))
                  )}
                </View>

                {/* ===== Card chào mừng ===== */}
                <View style={styles.welcomeCard}>
                  <Ionicons name="rocket-outline" size={48} color="#4F46E5" />
                  <Text style={styles.welcomeTitle}>Chào mừng đến với FindJob!</Text>
                  <Text style={styles.welcomeSubtext}>
                    Nền tảng kết nối ứng viên IT với nhà tuyển dụng hàng đầu.
                    {'\n'}Quản lý tin tuyển dụng và theo dõi ứng viên ngay tại đây.
                  </Text>
                </View>
              </>
            )}
          </>
        ) : (
          /* ================================================================
             USER — UI cũ: 2 stat nhanh + card chào mừng + quick actions
             ================================================================ */
          <>
            {/* ---- Stats nhanh: số THẬT từ API, bấm vào để đi tới list ----
                Đã ứng tuyển → GET /api/v1/applications/me (totalItems)
                              → bấm mở MyApplicationsScreen (danh sách đơn)
                Đã lưu       → GET /api/v1/saved-jobs/me   (totalItems)
                              → bấm đổi sang tab Saved (SavedJobsScreen)
                Fetch qua fetchUserCounts (useFocusEffect + pull-to-refresh). */}
            <View style={styles.statsRow}>
              <TouchableOpacity
                style={[styles.statCard, { backgroundColor: '#EEF2FF' }]}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('MyApplications')}
              >
                <Ionicons name="briefcase-outline" size={24} color="#4F46E5" />
                <Text style={styles.statNumber}>{userCounts.applied}</Text>
                <Text style={styles.statLabel}>Đã ứng tuyển</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.statCard, { backgroundColor: '#FEF3C7' }]}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('Saved')}
              >
                <Ionicons name="bookmark-outline" size={24} color="#D97706" />
                <Text style={styles.statNumber}>{userCounts.saved}</Text>
                <Text style={styles.statLabel}>Đã lưu</Text>
              </TouchableOpacity>
            </View>

            {/* ---- Welcome card ---- */}
            <View style={styles.welcomeCard}>
              <Ionicons name="rocket-outline" size={48} color="#4F46E5" />
              <Text style={styles.welcomeTitle}>Chào mừng đến với FindJob!</Text>
              <Text style={styles.welcomeSubtext}>
                Nền tảng kết nối ứng viên IT với nhà tuyển dụng hàng đầu.
                {'\n'}Bắt đầu khám phá cơ hội việc làm phù hợp với bạn.
              </Text>
            </View>

            {/* ---- Quick actions — bấm để đi tới màn tương ứng ----
                Tìm việc   → đổi tab Search (chế độ 'job' mặc định)
                Công ty    → đổi tab Search + mở thẳng chế độ 'company'
                             (SearchScreen đọc route.params.initialMode)
                Yêu thích  → mở FollowedCompaniesScreen (công ty đã follow) */}
            <Text style={styles.sectionTitle}>Khám phá</Text>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.actionCard}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('Search')}
              >
                <View style={[styles.actionIcon, { backgroundColor: '#EEF2FF' }]}>
                  <Ionicons name="search" size={24} color="#4F46E5" />
                </View>
                <Text style={styles.actionLabel}>Tìm việc</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionCard}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('Search', { initialMode: 'company' })}
              >
                <View style={[styles.actionIcon, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="business-outline" size={24} color="#D97706" />
                </View>
                <Text style={styles.actionLabel}>Công ty</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionCard}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('FollowedCompanies')}
              >
                <View style={[styles.actionIcon, { backgroundColor: '#D1FAE5' }]}>
                  <Ionicons name="heart-outline" size={24} color="#059669" />
                </View>
                <Text style={styles.actionLabel}>Yêu thích</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* ================================================================ */}
        {/* COMING SOON — cuối màn (dùng chung cả 2 role)                    */}
        {/* ================================================================ */}
        <View style={styles.comingSoon}>
          <Ionicons name="construct-outline" size={20} color="#9CA3AF" />
          <Text style={styles.comingSoonText}>
            Các tính năng đang được phát triển...
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

// ================================================================
// STYLES
// ================================================================
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },

  // ---- Header (nền tím) ----
  header: {
    paddingTop: 16,
    paddingHorizontal: 24,
    paddingBottom: 20,
    backgroundColor: '#4F46E5',
  },
  greeting: { fontSize: 15, color: '#C7D2FE' },
  username: { fontSize: 20, fontWeight: '700', color: '#fff', marginTop: 6, flexShrink: 1 },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 8,
    borderRadius: 20,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '600' },

  // ---- Icon chuông thông báo (absolute góc phải header) ----
  bellButton: {
    position: 'absolute',
    top: 16,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: '#4F46E5',
  },
  bellBadgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },

  // ---- ScrollView ----
  scrollView: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32 },

  // ===================== USER (cũ — giữ nguyên UI) =====================
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  // ⚠️ ĐÂY LÀ STYLE USER — KHÔNG ĐƯỢC ĐỔI (UI cũ): flex: 1 chia đều 2 card,
  // alignItems center căn giữa, KHÔNG shadow. Company dùng dashStatCard riêng.
  statCard: {
    flex: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
  },
  statNumber: { fontSize: 28, fontWeight: '700', color: '#111827', marginTop: 8 },
  statLabel: { fontSize: 12, color: '#6B7280', marginTop: 4 },

  welcomeCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  welcomeTitle: { fontSize: 20, fontWeight: '700', color: '#111827', marginTop: 12 },
  welcomeSubtext: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 22,
  },

  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#111827', marginBottom: 12 },

  actionsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  actionCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  actionIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  actionLabel: { fontSize: 13, fontWeight: '600', color: '#374151', marginTop: 4 },

  comingSoon: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 8,
  },
  comingSoonText: { fontSize: 14, color: '#9CA3AF' },

  // ===================== COMPANY (dashboard) =====================
  // Loading / error
  statsLoadingBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 12,
  },
  statsErrorText: { color: '#EF4444', fontSize: 14, textAlign: 'center', paddingHorizontal: 24 },
  retryButton: {
    marginTop: 8,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  // ===== Dashboard COMPANY — card riêng (không đụng statCard của USER) =====
  cardsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 4 },
  dashStatCard: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  statIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  statValue: { fontSize: 26, fontWeight: '800', color: '#111827' },

  // Sections
  section: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginTop: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionCount: { fontSize: 13, color: '#9CA3AF', fontWeight: '600' },
  emptyText: { fontSize: 14, color: '#9CA3AF', fontStyle: 'italic' },

  // Status breakdown
  statusList: { gap: 10 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusLabel: { flex: 1, fontSize: 14, color: '#374151' },
  statusCountBadge: {
    minWidth: 28,
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  statusCountText: { fontSize: 13, fontWeight: '700' },

  // Recent applications
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#EEF2FF' },
  avatarPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#4F46E5',
  },
  appInfo: { flex: 1 },
  appName: { fontSize: 14, fontWeight: '600', color: '#111827' },
  appJob: { fontSize: 13, color: '#4F46E5', marginTop: 1 },
  appTime: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },
});
