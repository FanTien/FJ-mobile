import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { webLayout } from '@/config/layout';

type Props = {
  username: string; applied: number | null; saved: number | null;
  loading: boolean; error: boolean; unreadCount: number;
  onRefresh: () => void; onSearch: () => void; onCompanies: () => void;
  onApplied: () => void; onSaved: () => void; onFollowing: () => void;
  onProfile: () => void; onNotifications: () => void;
};
/** Presentation only: HomeScreen owns API calls and navigation. */
export default function JobSeekerWebHome(p: Props) {
  const actions: { label: string; detail: string; icon: React.ComponentProps<typeof Ionicons>['name']; onPress: () => void }[] = [
    { label: 'Khám phá công ty', detail: 'Tìm hiểu doanh nghiệp và cơ hội tuyển dụng.', icon: 'business-outline', onPress: p.onCompanies },
    { label: 'Công ty đã theo dõi', detail: 'Quay lại các doanh nghiệp bạn quan tâm.', icon: 'heart-outline', onPress: p.onFollowing },
    { label: 'Hồ sơ của tôi', detail: 'Cập nhật thông tin, kỹ năng và kinh nghiệm.', icon: 'person-outline', onPress: p.onProfile },
  ];
  return <ScrollView style={s.page} contentContainerStyle={s.content}>
    <View style={s.header}><View style={s.brand}><View style={s.brandIcon}><Ionicons name="briefcase-outline" size={23} color="#fff" /></View><Text style={s.brandText}>FindJob.</Text></View><TouchableOpacity accessibilityRole="button" accessibilityLabel={`Thông báo, ${p.unreadCount} chưa đọc`} style={s.bell} onPress={p.onNotifications}><Ionicons name="notifications-outline" size={23} color="#475569" />{p.unreadCount > 0 && <View style={s.badge}><Text style={s.badgeText}>{p.unreadCount > 99 ? '99+' : p.unreadCount}</Text></View>}</TouchableOpacity></View>
    <View style={s.hero}>
      <Text style={s.eyebrow}>HÀNH TRÌNH NGHỀ NGHIỆP CỦA BẠN</Text>
      <Text accessibilityRole="header" style={s.title}>Chào {p.username},</Text><Text style={s.title}>sẵn sàng cho cơ hội mới?</Text>
      <Text style={s.heroCopy}>Khám phá việc làm phù hợp và chủ động theo dõi hành trình ứng tuyển của bạn.</Text>
      <TouchableOpacity accessibilityRole="button" style={s.primary} onPress={p.onSearch}><Ionicons name="search-outline" size={20} color="#4F46E5" /><Text style={s.primaryText}>Khám phá việc làm</Text><Ionicons name="arrow-forward" size={18} color="#4F46E5" /></TouchableOpacity>
    </View>
    <View style={s.sectionHeader}><Text accessibilityRole="header" style={s.sectionTitle}>Hoạt động của bạn</Text><TouchableOpacity accessibilityRole="button" disabled={p.loading} onPress={p.onRefresh} style={s.refresh}>{p.loading ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={18} color="#4F46E5" />}<Text style={s.link}>{p.loading ? 'Đang tải…' : 'Làm mới'}</Text></TouchableOpacity></View>
    {p.error && <Text accessibilityRole="alert" style={s.error}>Chưa tải được một số số liệu. Bấm Làm mới để thử lại; bạn vẫn có thể mở danh sách.</Text>}
    <View style={s.metrics}>{([
      { label: 'Đơn đã ứng tuyển', value: p.applied, icon: 'document-text-outline', action: p.onApplied },
      { label: 'Việc làm đã lưu', value: p.saved, icon: 'bookmark-outline', action: p.onSaved },
    ] as const).map((item) => <TouchableOpacity key={item.label} accessibilityRole="button" accessibilityLabel={`Xem ${item.label.toLowerCase()}`} style={s.metric} onPress={item.action}><View style={s.metricTop}><Ionicons name={item.icon} size={25} color="#4F46E5" /><Ionicons name="arrow-forward" size={19} color="#94A3B8" /></View><Text style={s.value}>{item.value ?? '—'}</Text><Text style={s.metricLabel}>{item.label}</Text></TouchableOpacity>)}</View>
    <Text accessibilityRole="header" style={s.sectionTitle}>Bước tiếp theo của bạn</Text>
    <View style={s.actions}>{actions.map((action) => <TouchableOpacity key={action.label} accessibilityRole="button" style={s.action} onPress={action.onPress}><View style={s.actionIcon}><Ionicons name={action.icon} size={24} color="#4F46E5" /></View><Text style={s.actionTitle}>{action.label}</Text><Text style={s.description}>{action.detail}</Text><View style={s.actionFooter}><Text style={s.link}>Khám phá</Text><Ionicons name="arrow-forward" size={18} color="#4F46E5" /></View></TouchableOpacity>)}</View>
    <Text style={s.footer}>FindJob · Kết nối hôm nay. Vững bước ngày mai.</Text>
  </ScrollView>;
}
const s = StyleSheet.create({
 page: { flex: 1, backgroundColor: '#F4F6FB' }, content: { width: '100%', maxWidth: webLayout.dashboard, alignSelf: 'center', padding: 20, paddingBottom: 36 },
 header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }, brand: { flexDirection: 'row', alignItems: 'center', gap: 10 }, brandIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center' }, brandText: { color: '#17223B', fontSize: 25, fontWeight: '800' }, bell: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E2E8F0' }, badge: { position: 'absolute', right: -4, top: -4, backgroundColor: '#DC2626', borderRadius: 10, paddingHorizontal: 5, minWidth: 18 }, badgeText: { color: '#fff', fontSize: 11, fontWeight: '700', textAlign: 'center' },
 hero: { backgroundColor: '#4F46E5', borderRadius: 22, padding: 28, marginBottom: 24 }, eyebrow: { color: '#E0E7FF', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 16 }, title: { color: '#fff', fontSize: 28, lineHeight: 38, fontWeight: '800' }, heroCopy: { color: '#E0E7FF', fontSize: 15, lineHeight: 25, marginTop: 14, maxWidth: 600 }, primary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12, marginTop: 24 }, primaryText: { color: '#4F46E5', fontSize: 14, fontWeight: '700', flexShrink: 1 },
 sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, sectionTitle: { fontSize: 19, fontWeight: '700', color: '#17223B', marginBottom: 14 }, refresh: { minHeight: 44, flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 14 }, link: { fontSize: 13, fontWeight: '600', color: '#4F46E5' }, error: { color: '#B91C1C', backgroundColor: '#FEF2F2', padding: 14, borderRadius: 12, marginBottom: 14, lineHeight: 21 },
 metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginBottom: 28 }, metric: { flexGrow: 1, flexBasis: 230, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E2E8F0', padding: 22, borderRadius: 16 }, metricTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, value: { color: '#17223B', fontSize: 34, fontWeight: '800', marginTop: 16 }, metricLabel: { color: '#64748B', fontSize: 14, marginTop: 6 },
 actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 }, action: { flexGrow: 1, flexBasis: 230, minWidth: 0, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E2E8F0', padding: 22, borderRadius: 16 }, actionIcon: { width: 46, height: 46, borderRadius: 13, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center', marginBottom: 18 }, actionTitle: { color: '#17223B', fontSize: 16, fontWeight: '700' }, description: { color: '#64748B', fontSize: 14, lineHeight: 23, marginTop: 8 }, actionFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20 }, footer: { color: '#64748B', fontSize: 12, textAlign: 'center', marginTop: 30 },
});
