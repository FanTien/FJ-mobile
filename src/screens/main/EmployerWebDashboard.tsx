import { webLayout } from '@/config/layout';
import React from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CompanyStatsResponse } from '@/types';
import { formatAppliedAt } from '@/utils/format';

type Icon = React.ComponentProps<typeof Ionicons>['name'];
type Props = {
  username: string;
  stats: CompanyStatsResponse | null;
  loading: boolean;
  error: string;
  unreadCount: number;
  onRefresh: () => void;
  onNotifications: () => void;
  onCreateJob: () => void;
  onManageJobs: () => void;
  onFindCandidates: () => void;
  onCompanyProfile: () => void;
  onApplicant: (id: number) => void;
};
const cards: { key: 'totalJobs' | 'activeJobs' | 'totalApplicants' | 'totalFollowers'; label: string; icon: Icon; color: string; bg: string }[] = [
  { key: 'totalJobs', label: 'Tin tuyển dụng', icon: 'briefcase-outline', color: '#4F46E5', bg: '#EEF2FF' },
  { key: 'activeJobs', label: 'Đang tuyển dụng', icon: 'rocket-outline', color: '#047857', bg: '#ECFDF5' },
  { key: 'totalApplicants', label: 'Đơn ứng tuyển', icon: 'people-outline', color: '#B45309', bg: '#FFFBEB' },
  { key: 'totalFollowers', label: 'Người theo dõi', icon: 'heart-outline', color: '#BE185D', bg: '#FDF2F8' },
];
const statuses = [
  { key: 'PENDING', label: 'Chờ duyệt', color: '#D97706' },
  { key: 'REVIEWING', label: 'Đang xem xét', color: '#2563EB' },
  { key: 'SHORTLISTED', label: 'Lọt danh sách', color: '#7C3AED' },
  { key: 'ACCEPTED', label: 'Đã nhận', color: '#059669' },
  { key: 'REJECTED', label: 'Đã từ chối', color: '#DC2626' },
  { key: 'CANCELLED', label: 'Đã huỷ', color: '#64748B' },
];

/** Web-only presentation. Data loading and navigation remain owned by HomeScreen. */
export default function EmployerWebDashboard(props: Props) {
  const { width } = useWindowDimensions();
  const wide = width >= webLayout.dashboardWide;
  const compact = width < webLayout.tablet;
  const busy = props.loading;
  const recent = props.stats?.recentApplications ?? [];
  const statusTotal = statuses.reduce((sum, item) => sum + (props.stats?.applicationsByStatus?.[item.key] ?? 0), 0);
  const actions: { label: string; detail: string; icon: Icon; onPress: () => void }[] = [
    { label: 'Quản lý tin tuyển dụng', detail: 'Xem tin và hồ sơ ứng tuyển', icon: 'briefcase-outline', onPress: props.onManageJobs },
    { label: 'Tìm kiếm ứng viên', detail: 'Khám phá hồ sơ phù hợp', icon: 'search-outline', onPress: props.onFindCandidates },
    { label: 'Hồ sơ công ty', detail: 'Cập nhật thương hiệu tuyển dụng', icon: 'business-outline', onPress: props.onCompanyProfile },
  ];
  return (
    <ScrollView style={s.page} contentContainerStyle={[s.content, compact && s.compact]}>
      <View style={s.topbar}>
        <View style={s.brand}><View style={s.brandIcon}><Ionicons name="briefcase-outline" size={21} color="#fff" /></View><Text style={s.brandText}>FindJob<Text style={s.brandDot}>.</Text></Text><Text style={s.portal}>NHÀ TUYỂN DỤNG</Text></View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Thông báo, ${props.unreadCount} chưa đọc`} style={s.notification} onPress={props.onNotifications}>
          <Ionicons name="notifications-outline" size={22} color="#475569" />
          {props.unreadCount > 0 && <View style={s.badge}><Text style={s.badgeText}>{props.unreadCount > 99 ? '99+' : props.unreadCount}</Text></View>}
        </TouchableOpacity>
      </View>
      <View style={s.headingRow}>
        <View style={s.headingCopy}><Text style={s.eyebrow}>KHÔNG GIAN TUYỂN DỤNG</Text><Text accessibilityRole="header" style={[s.title, compact && { fontSize: 25 }]}>Tổng quan tuyển dụng</Text><Text style={s.subtitle}>Chào {props.username}, cùng kết nối với những ứng viên tiếp theo.</Text></View>
        <TouchableOpacity accessibilityRole="button" style={s.primary} onPress={props.onCreateJob}><Ionicons name="add" size={20} color="#fff" /><Text style={s.primaryText}>Đăng tin mới</Text></TouchableOpacity>
      </View>
      <View style={s.toolbar}><Text style={s.sectionHint}>Số liệu từ hoạt động tuyển dụng của bạn</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Làm mới thống kê" disabled={busy} onPress={props.onRefresh} style={[s.refresh, busy && s.disabled]}>{busy ? <ActivityIndicator size="small" color="#4F46E5" /> : <Ionicons name="refresh-outline" size={17} color="#4F46E5" />}<Text style={s.refreshText}>{busy ? 'Đang tải' : 'Làm mới'}</Text></TouchableOpacity></View>
      {props.error ? <View style={s.error}><Ionicons name="alert-circle-outline" size={20} color="#B91C1C" /><Text accessibilityRole="alert" style={s.errorText}>{props.error}{props.stats ? ' — Đang hiển thị dữ liệu tải lần trước.' : ''}</Text><TouchableOpacity accessibilityRole="button" disabled={busy} onPress={props.onRefresh}><Text style={s.refreshText}>Thử lại</Text></TouchableOpacity></View> : null}
      {!props.stats ? <View style={s.initial}><Ionicons name={props.error ? 'cloud-offline-outline' : 'stats-chart-outline'} size={40} color="#818CF8" />{busy ? <ActivityIndicator color="#4F46E5" /> : null}<Text style={s.subtitle}>{props.error ? 'Chưa thể tải dashboard. Hãy thử làm mới.' : 'Đang tải số liệu tuyển dụng…'}</Text></View> : (
        <>
          <View style={s.metrics}>{cards.map((card) => <View key={card.key} style={[s.metric, { flexBasis: wide ? '22%' : compact ? '100%' : '45%' }]}><View style={s.metricTop}><Text style={s.metricLabel}>{card.label}</Text><View style={[s.metricIcon, { backgroundColor: card.bg }]}><Ionicons name={card.icon} size={21} color={card.color} /></View></View><Text style={s.metricValue}>{props.stats?.[card.key] ?? 0}</Text><View style={[s.metricAccent, { backgroundColor: card.color }]} /></View>)}</View>
          <View style={[s.columns, !wide && s.stacked]}>
            <View style={[s.panel, s.applications]}>
              <View style={s.panelHeader}><View><Text accessibilityRole="header" style={s.panelTitle}>Ứng tuyển gần nhất</Text><Text style={s.sectionHint}>Theo dõi những hồ sơ vừa được gửi đến</Text></View><View style={s.countPill}><Text style={s.countText}>{recent.length} hồ sơ</Text></View></View>
              {recent.length === 0 ? <View style={s.empty}><Ionicons name="file-tray-outline" size={36} color="#94A3B8" /><Text style={s.emptyTitle}>Chưa có đơn ứng tuyển</Text><Text style={s.emptyText}>Đăng tin tuyển dụng để bắt đầu nhận hồ sơ.</Text><TouchableOpacity accessibilityRole="button" onPress={props.onCreateJob} style={s.refresh}><Text style={s.refreshText}>Đăng tin đầu tiên</Text><Ionicons name="arrow-forward" size={16} color="#4F46E5" /></TouchableOpacity></View> : recent.map((app) => <TouchableOpacity key={app.applicationId} accessibilityRole="button" accessibilityLabel={`Xem hồ sơ ${app.employeeName}, ${app.jobTitle}`} style={s.applicationRow} onPress={() => props.onApplicant(app.applicationId)}>{app.avatarUrl ? <Image source={{ uri: app.avatarUrl }} style={s.avatar} /> : <View style={[s.avatar, s.avatarFallback]}><Ionicons name="person-outline" size={22} color="#4F46E5" /></View>}<View style={s.appInfo}><Text numberOfLines={1} style={s.appName}>{app.employeeName}</Text><Text numberOfLines={1} style={s.appJob}>{app.jobTitle}</Text><Text style={s.appTime}>{formatAppliedAt(app.appliedAt)}</Text></View><Ionicons name="chevron-forward" size={19} color="#94A3B8" /></TouchableOpacity>)}
              <TouchableOpacity accessibilityRole="button" onPress={props.onManageJobs} style={s.panelFooter}><Text style={s.refreshText}>Quản lý tin và ứng viên</Text><Ionicons name="arrow-forward" size={17} color="#4F46E5" /></TouchableOpacity>
            </View>
            <View style={[s.sideColumn, wide && { maxWidth: 360 }]}>
              <View style={s.panel}><View style={s.panelHeader}><Text accessibilityRole="header" style={s.panelTitle}>Trạng thái hồ sơ</Text><Ionicons name="pie-chart-outline" size={21} color="#64748B" /></View><Text style={s.statusTotal}>{statusTotal}<Text style={s.statusSuffix}> đơn ứng tuyển</Text></Text>
                {statusTotal === 0 ? <Text style={s.emptyText}>Phân bố sẽ xuất hiện khi có đơn ứng tuyển.</Text> : statuses.filter((item) => (props.stats?.applicationsByStatus?.[item.key] ?? 0) > 0).map((item) => { const count = props.stats?.applicationsByStatus?.[item.key] ?? 0; return <View key={item.key} style={s.statusItem}><View style={s.statusLine}><View style={[s.dot, { backgroundColor: item.color }]} /><Text style={s.statusLabel}>{item.label}</Text><Text style={s.statusCount}>{count}</Text></View><View style={s.track}><View style={[s.fill, { backgroundColor: item.color, width: `${Math.min(100, count / statusTotal * 100)}%` }]} /></View></View>; })}
              </View>
              <View style={s.panel}><Text accessibilityRole="header" style={s.panelTitle}>Thao tác nhanh</Text>{actions.map((action) => <TouchableOpacity key={action.label} accessibilityRole="button" style={s.action} onPress={action.onPress}><View style={s.actionIcon}><Ionicons name={action.icon} size={20} color="#4F46E5" /></View><View style={s.appInfo}><Text style={s.actionLabel}>{action.label}</Text><Text style={s.actionDetail}>{action.detail}</Text></View><Ionicons name="chevron-forward" size={16} color="#94A3B8" /></TouchableOpacity>)}</View>
            </View>
          </View>
        </>
      )}
      <Text style={s.footer}>FindJob · Kết nối nhân tài, phát triển đội ngũ.</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F4F6FB' },
  content: { width: '100%', maxWidth: webLayout.dashboard, alignSelf: 'center', paddingHorizontal: 36, paddingBottom: 28 },
  compact: { paddingHorizontal: 16 },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 22, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', marginBottom: 30 },
  brand: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, flex: 1 },
  brandIcon: { width: 38, height: 38, backgroundColor: '#4F46E5', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  brandText: { fontSize: 24, fontWeight: '800', color: '#17223B', letterSpacing: -0.7 }, brandDot: { color: '#4F46E5' },
  portal: { color: '#64748B', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginLeft: 6 },
  notification: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  badge: { position: 'absolute', top: -5, right: -5, minWidth: 19, borderRadius: 10, backgroundColor: '#DC2626', paddingHorizontal: 5, paddingVertical: 2 }, badgeText: { color: '#fff', fontWeight: '700', fontSize: 10 },
  headingRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 20, justifyContent: 'space-between', marginBottom: 24 }, headingCopy: { flexGrow: 1, flexBasis: 260 },
  eyebrow: { color: '#4F46E5', fontSize: 11, fontWeight: '700', letterSpacing: 1.3, marginBottom: 9 }, title: { color: '#17223B', fontSize: 32, fontWeight: '800', letterSpacing: -0.8 }, subtitle: { fontSize: 14, lineHeight: 22, color: '#64748B', marginTop: 8 },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#4F46E5', paddingHorizontal: 20, minHeight: 46, borderRadius: 12 }, primaryText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }, sectionHint: { color: '#64748B', fontSize: 12, lineHeight: 20, marginTop: 4 }, refresh: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44 }, refreshText: { color: '#4F46E5', fontSize: 13, fontWeight: '600' }, disabled: { opacity: 0.55 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, padding: 14, backgroundColor: '#FEF2F2', marginBottom: 16 }, errorText: { flex: 1, color: '#B91C1C', fontSize: 13, lineHeight: 20 }, initial: { minHeight: 250, alignItems: 'center', justifyContent: 'center', gap: 14 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: 24 }, metric: { flexGrow: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E4E9F2', borderRadius: 18, padding: 22, overflow: 'hidden' }, metricTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, metricLabel: { flex: 1, color: '#64748B', fontSize: 13, fontWeight: '500' }, metricIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, metricValue: { fontSize: 34, fontWeight: '800', color: '#17223B', marginTop: 12 }, metricAccent: { position: 'absolute', width: 36, height: 3, bottom: 0, left: 22, borderRadius: 2 },
  columns: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' }, stacked: { flexDirection: 'column', alignItems: 'stretch' }, panel: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E4E9F2', borderRadius: 18, padding: 22 }, applications: { flex: 1, alignSelf: 'stretch', minWidth: 0 }, sideColumn: { flex: 1, gap: 20, width: '100%' }, panelHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 18 }, panelTitle: { color: '#17223B', fontSize: 17, fontWeight: '700' }, countPill: { paddingHorizontal: 10, paddingVertical: 5, backgroundColor: '#EEF2FF', borderRadius: 8 }, countText: { color: '#4F46E5', fontSize: 12, fontWeight: '600' },
  applicationRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 19, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }, avatar: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#EEF2FF' }, avatarFallback: { alignItems: 'center', justifyContent: 'center' }, appInfo: { flex: 1, minWidth: 0 }, appName: { fontSize: 14, fontWeight: '700', color: '#334155' }, appJob: { fontSize: 13, color: '#4F46E5', marginTop: 4 }, appTime: { fontSize: 11, color: '#64748B', marginTop: 5 }, panelFooter: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 },
  empty: { paddingVertical: 38, alignItems: 'center', gap: 12 }, emptyTitle: { fontSize: 15, fontWeight: '600', color: '#475569' }, emptyText: { color: '#64748B', fontSize: 13, lineHeight: 21, textAlign: 'center' },
  statusTotal: { fontSize: 30, fontWeight: '800', color: '#17223B', marginBottom: 22 }, statusSuffix: { fontSize: 12, fontWeight: '400', color: '#64748B' }, statusItem: { marginBottom: 16 }, statusLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }, dot: { width: 7, height: 7, borderRadius: 4 }, statusLabel: { flex: 1, fontSize: 13, color: '#475569' }, statusCount: { fontSize: 13, fontWeight: '700', color: '#334155' }, track: { height: 6, backgroundColor: '#F1F5F9', borderRadius: 4, overflow: 'hidden' }, fill: { height: 6, borderRadius: 4 },
  action: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }, actionIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#EEF2FF' }, actionLabel: { fontSize: 13, fontWeight: '600', color: '#334155' }, actionDetail: { fontSize: 11, lineHeight: 17, color: '#64748B', marginTop: 4 }, footer: { color: '#64748B', fontSize: 12, textAlign: 'center', marginTop: 28 },
});
