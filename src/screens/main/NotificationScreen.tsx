import { webLayout } from '@/config/layout';
// =====================================================================
// NotificationScreen — Thông báo in-app (cả role USER lẫn COMPANY)
// =====================================================================
// Màn hình liệt kê các thông báo của user hiện tại (mở từ icon chuông
// trên HomeScreen header). Thông báo do BE sinh khi có sự kiện:
//   - Có ứng viên mới ứng tuyển vào job của công ty   → COMPANY nhận
//   - Công ty đổi trạng thái đơn ứng tuyển            → USER nhận
//
// 📡 API dùng (NotificationController BE):
//   - GET   /api/v1/notifications/me          → getMyNotifications() (phân trang)
//   - PATCH /api/v1/notifications/{id}/read   → markAsRead() (tap vào item)
//   - PATCH /api/v1/notifications/read-all    → markAllAsRead() (nút header)
//
// 🔑 PHÂN TRANG OFFSET: page/size, cuộn tới cuối → load trang kế nếu hasNext.
//
// 🧭 ĐIỀU HƯỚNG khi tap:
//   - link = jobId (dạng string, BE sinh) → navigate theo role:
//       USER    → JobDetailUser (xem chi tiết job + trạng thái đơn)
//       COMPANY → Applicants   (xem danh sách ứng viên của job)
//   - link null → chỉ đánh dấu đã đọc, không navigate.

import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Platform,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, NotificationResponse } from '@/types';
import { getMyNotifications, markAsRead, markAllAsRead } from '@/services/notificationService';
import { formatNotificationTime } from '@/utils/format';
import { Ionicons } from '@expo/vector-icons';

type NotificationNav = NativeStackNavigationProp<RootStackParamList>;

// Icon + màu theo loại thông báo (BE sinh type, app chỉ map sang UI)
const TYPE_META: Record<string, { icon: React.ComponentProps<typeof Ionicons>['name']; color: string; bg: string }> = {
  // Có ứng viên mới → icon người, tím (dành cho COMPANY)
  APPLICATION_NEW: { icon: 'person-add-outline', color: '#7C3AED', bg: '#EDE9FE' },
  // Đổi trạng thái đơn → icon hồ sơ, xanh dương (dành cho USER)
  APPLICATION_STATUS: { icon: 'document-text-outline', color: '#2563EB', bg: '#DBEAFE' },
};

/** Map type sang style mặc định nếu gặp type lạ (BE sau này thêm loại mới) */
function typeMeta(type: string) {
  return TYPE_META[type] ?? { icon: 'notifications-outline', color: '#4F46E5', bg: '#EEF2FF' };
}

export default function NotificationScreen() {
  const navigation = useNavigation<NotificationNav>();
  const isWeb = Platform.OS === 'web';

  // ---- State: dữ liệu ----
  const [notifications, setNotifications] = useState<NotificationResponse[]>([]);

  // ---- State: phân trang OFFSET ----
  const pageRef = useRef(0);
  const [hasNext, setHasNext] = useState(false);

  // ---- State: trạng thái UI ----
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [markingId, setMarkingId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  /** Có thông báo chưa đọc không → quyết định hiện nút "Đã đọc tất cả" */
  const hasUnread = notifications.some((n) => !n.isRead);

  /**
   * fetchPage — Tải 1 trang thông báo.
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
      const result = await getMyNotifications({ page, size: 20 });
      setNotifications((prev) => (mode === 'append' ? [...prev, ...result.items] : result.items));
      pageRef.current = page;
      setHasNext(result.hasNext);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Không thể tải thông báo');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, []);

  // ---- Mỗi khi focus: load trang đầu (role không cần — navigate theo type) ----
  useFocusEffect(
    React.useCallback(() => {
      fetchPage(0, 'initial');
    }, [fetchPage]),
  );

  /**
   * handlePress — Tap vào 1 thông báo:
   *   1. Đánh dấu đã đọc (nếu chưa) — cập nhật local state luôn cho mượt
   *   2. Parse link (jobId) → navigate theo role
   */
  const handlePress = (item: NotificationResponse) => {
    // ---- Đánh dấu đã đọc (fire-and-forget — fail cũng không chặn điều hướng) ----
    if (!item.isRead) {
      setMarkingId(item.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      );
      markAsRead(item.id)
        .catch(() => {
          // BE fail → trả lại trạng thái chưa đọc (UI không tự ý nói dối)
          setNotifications((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, isRead: false } : n)),
          );
        })
        .finally(() => setMarkingId(null));
    }

    // ---- Điều hướng theo link (jobId) + LOẠI thông báo ----
    // Dùng type thay vì role vì type đã thể hiện đúng đối tượng nhận:
    //   APPLICATION_NEW       (chủ công ty nhận)   → danh sách ứng viên của job
    //   APPLICATION_STATUS    (ứng viên nhận)      → chi tiết job + trạng thái đơn
    // Không cần đọc role từ storage → tránh race (nhấn khi role chưa load xong).
    if (!item.link) return;
    const jobId = Number(item.link);
    if (!Number.isInteger(jobId)) return;

    if (item.type === 'APPLICATION_NEW') {
      navigation.navigate('Applicants', { jobId });
    } else {
      navigation.navigate('JobDetailUser', { jobId });
    }
  };

  /** "Đánh dấu tất cả đã đọc" — cập nhật local + gọi API */
  const handleMarkAll = async () => {
    if (isWeb && markingAll) return;
    if (isWeb) setMarkingAll(true);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await markAllAsRead();
    } catch {
      // Fail thì reload lại từ đầu cho đúng trạng thái thật
      await fetchPage(0, 'refresh');
    } finally {
      if (isWeb) setMarkingAll(false);
    }
  };

  // ---- Handler: cuộn tới cuối → load trang kế ----
  const handleLoadMore = () => {
    if (!hasNext || loadingMore || loading || refreshing) return;
    fetchPage(pageRef.current + 1, 'append');
  };

  // ---- Render từng thông báo ----
  const renderItem = ({ item }: { item: NotificationResponse }) => {
    const meta = typeMeta(item.type);
    const unread = !item.isRead;

    return (
      <TouchableOpacity
        style={[styles.card, unread && styles.cardUnread, isWeb && web.card, isWeb && unread && web.cardUnread]}
        accessibilityRole="button"
        accessibilityLabel={`${unread ? 'Chưa đọc: ' : ''}${item.title}` }
        activeOpacity={0.7}
        onPress={() => handlePress(item)}
      >
        {/* Icon theo loại thông báo */}
        <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
          <Ionicons name={meta.icon} size={20} color={meta.color} />
        </View>

        {/* Nội dung */}
        <View style={styles.cardBody}>
          <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={isWeb ? undefined : 1}>
            {item.title}
          </Text>
          <Text style={[styles.content, unread && styles.contentUnread]} numberOfLines={isWeb ? undefined : 2}>
            {item.content}
          </Text>
          <Text style={styles.time}>{formatNotificationTime(item.createdAt)}</Text>
        </View>

        {/* Dấu chấm chưa đọc / spinner đang đánh dấu */}
        {markingId === item.id ? (
          <ActivityIndicator size="small" color="#4F46E5" />
        ) : unread ? (
          <View style={styles.unreadDot} />
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, isWeb && web.page]}>
      {/* ===== Header: nút back + title + đánh dấu đã đọc ===== */}
      {isWeb ? (
        <View style={web.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" style={web.back} onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={21} color="#475569" /></TouchableOpacity>
          <View style={web.heading}><Text style={web.eyebrow}>FINDJOB / HỘP THƯ</Text><Text accessibilityRole="header" style={web.title}>Thông báo</Text><Text style={web.subtitle}>Theo dõi những cập nhật về hoạt động tuyển dụng của bạn.</Text></View>
          <View style={web.actions}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Làm mới thông báo" disabled={loading || refreshing || loadingMore || markingAll} onPress={() => fetchPage(0, 'refresh')} style={web.refresh}>{refreshing ? <ActivityIndicator size="small" color="#4F46E5" /> : <Ionicons name="refresh-outline" size={18} color="#4F46E5" />}<Text style={web.actionText}>Làm mới</Text></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" disabled={!hasUnread || loading || refreshing || markingAll} onPress={handleMarkAll} style={[web.markAll, (!hasUnread || loading || refreshing || markingAll) && web.disabled]}>{markingAll ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="checkmark-done-outline" size={18} color="#fff" />}<Text style={web.markText}>Đánh dấu tất cả đã đọc</Text></TouchableOpacity>
          </View>
        </View>
      ) : <View style={styles.header}>
        {/* Nút back — goBack() về màn trước.
            headerShown: false toàn cục nên mọi màn tự vẽ nút back riêng
            (convention chung: Applicants/MyApplications/FollowedCompanies...) */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Thông báo</Text>
        {/* Bên phải: nút "Đã đọc tất cả" — khi không có unread thì dùng spacer
            cùng độ rộng nút back để title luôn nằm giữa, không bị nhảy vị trí */}
        {hasUnread && notifications.length > 0 ? (
          <TouchableOpacity style={styles.markAllButton} onPress={handleMarkAll} hitSlop={8}>
            <Ionicons name="checkmark-done-outline" size={16} color="#C7D2FE" />
            <Text style={styles.markAllText}>Đã đọc tất cả</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.backButton} />
        )}
      </View>}
      {isWeb && <View style={web.legend}><Ionicons name="notifications-outline" size={18} color="#4F46E5" /><Text style={web.legendText}>Tất cả thông báo</Text><View style={styles.unreadDot} /><Text style={web.subtitle}>Chấm tím: chưa đọc</Text></View>}
      {isWeb && error && notifications.length > 0 && <View style={web.error}><Ionicons name="alert-circle-outline" size={19} color="#B91C1C" /><Text accessibilityRole="alert" style={web.errorText}>{error}</Text></View>}

      {/* ===== Body ===== */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : error && notifications.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchPage(0, 'initial')}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : notifications.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="notifications-off-outline" size={64} color="#E5E7EB" />
          <Text style={styles.emptyTitle}>Chưa có thông báo nào</Text>
          <Text style={styles.emptySubtext}>
            Khi có ứng viên mới hoặc trạng thái đơn ứng tuyển thay đổi, bạn sẽ nhận được thông báo tại đây.
          </Text>
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={[styles.listContent, isWeb && web.list]}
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
            ) : isWeb && hasNext ? (
              <TouchableOpacity accessibilityRole="button" disabled={refreshing || markingAll} style={web.loadMore} onPress={handleLoadMore}><Text style={web.actionText}>Tải thêm thông báo</Text><Ionicons name="chevron-down" size={18} color="#4F46E5" /></TouchableOpacity>
            ) : !hasNext && notifications.length > 0 ? (
              <Text style={styles.endText}>Đã hiển thị toàn bộ thông báo</Text>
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
    paddingHorizontal: 24,
    paddingBottom: 20,
    backgroundColor: '#4F46E5',
  },
  // Nút back + spacer — cùng độ rộng để title nằm giữa (convention project)
  backButton: { width: 40, alignItems: 'center' },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#fff',
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  markAllText: { color: '#E0E7FF', fontSize: 12, fontWeight: '600' },

  // List
  listContent: { padding: 16, paddingBottom: 32 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  cardUnread: {
    backgroundColor: '#EEF2FF', // nền tím nhạt đánh dấu chưa đọc
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardBody: { flex: 1 },
  title: { fontSize: 14, fontWeight: '500', color: '#374151' },
  titleUnread: { fontWeight: '700', color: '#111827' },
  content: { fontSize: 13, color: '#6B7280', marginTop: 3, lineHeight: 19 },
  contentUnread: { color: '#4B5563' },
  time: { fontSize: 12, color: '#9CA3AF', marginTop: 6 },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#4F46E5',
    marginTop: 4,
  },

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
  emptySubtext: { fontSize: 14, color: '#9CA3AF', textAlign: 'center', lineHeight: 21 },

  footerLoader: { marginVertical: 16 },
  endText: {
    textAlign: 'center',
    color: '#9CA3AF',
    fontSize: 13,
    marginVertical: 16,
  },
});

// Web-only layout; native styles above remain unchanged.
const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { width: '100%', maxWidth: webLayout.list, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 24 },
  back: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  heading: { flex: 1, minWidth: 220 }, eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.1, color: '#64748B', marginBottom: 7 }, title: { color: '#17223B', fontSize: 28, fontWeight: '800', marginBottom: 6 }, subtitle: { color: '#64748B', fontSize: 12, lineHeight: 20 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }, refresh: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: 12 }, actionText: { color: '#4F46E5', fontSize: 13, fontWeight: '600' }, markAll: { backgroundColor: '#4F46E5', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16, minHeight: 44, borderRadius: 12 }, markText: { color: '#fff', fontSize: 13, fontWeight: '600' }, disabled: { opacity: 0.5 },
  legend: { width: '100%', maxWidth: webLayout.list - 2 * webLayout.gutter, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingHorizontal: 24, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }, legendText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#334155' },
  list: { width: '100%', maxWidth: webLayout.list, alignSelf: 'center', padding: 24, paddingBottom: 40 }, card: { borderWidth: 1, borderColor: '#E2E8F0', padding: 22, gap: 16, borderRadius: 16, marginBottom: 12, shadowOpacity: 0, elevation: 0 }, cardUnread: { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE', borderLeftWidth: 4, borderLeftColor: '#6366F1' },
  error: { width: '100%', maxWidth: webLayout.list - 2 * webLayout.gutter, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FEF2F2', padding: 14, borderRadius: 12 }, errorText: { flex: 1, color: '#B91C1C', fontSize: 13, lineHeight: 20 }, loadMore: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48 },
});
