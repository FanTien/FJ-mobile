import { Alert } from '@/utils/feedback';
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  Image,
  Platform,
  Modal,
  TextInput,
  KeyboardAvoidingView,
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, ApplicationDetailResponse } from '@/types';
import { getApplicationDetail, updateApplicationStatus } from '@/services/applicationService';
import { downloadToDevice, openCv } from '@/utils/download';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { formatAppliedAt } from '@/utils/format';

type ApplicantDetailNav = NativeStackNavigationProp<RootStackParamList, 'ApplicantDetail'>;

// Nhãn + màu cho từng trạng thái đơn (khớp ApplicationStatus BE)
const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  PENDING:     { label: 'Chờ duyệt', bg: '#FEF3C7', text: '#D97706' },
  REVIEWING:   { label: 'Đang xem xét', bg: '#DBEAFE', text: '#2563EB' },
  SHORTLISTED: { label: 'Lọt danh sách', bg: '#EDE9FE', text: '#7C3AED' },
  ACCEPTED:    { label: 'Đã nhận', bg: '#D1FAE5', text: '#059669' },
  REJECTED:    { label: 'Đã từ chối', bg: '#FEE2E2', text: '#DC2626' },
  CANCELLED:   { label: 'Đã huỷ', bg: '#F3F4F6', text: '#6B7280' },
};

// Các trạng thái COMPANY có thể CHỦ ĐỘNG đặt (khớp luật BE):
//   - KHÔNG có CANCELLED (dành riêng employee)
//   - ACCEPTED là quyết định cuối — sau khi đặt KHÔNG đổi được nữa
//   - REJECTED bắt buộc kèm rejectedReason
const STATUS_OPTIONS: { value: string; label: string; desc: string; color: string }[] = [
  { value: 'PENDING', label: 'Chờ duyệt', desc: 'Mới nhận — chưa xem xét', color: '#D97706' },
  { value: 'REVIEWING', label: 'Đang xem xét', desc: 'Đang duyệt hồ sơ', color: '#2563EB' },
  { value: 'SHORTLISTED', label: 'Lọt danh sách', desc: 'Vào vòng xem xét tiếp theo', color: '#7C3AED' },
  { value: 'ACCEPTED', label: 'Đã nhận', desc: 'Tuyển — quyết định cuối, không đổi được', color: '#059669' },
  { value: 'REJECTED', label: 'Đã từ chối', desc: 'Từ chối — bắt buộc nhập lý do', color: '#DC2626' },
];

/**
 * buildCvPreviewUri — URL hiển thị PDF trong WebView theo platform.
 * - iOS:  WKWebView render PDF native → trả thẳng URL Cloudinary
 * - Android: WebView không render PDF → bọc qua Google Docs viewer
 */
function buildCvPreviewUri(cvUrl: string): string {
  if (Platform.OS === 'ios') return cvUrl;
  return `https://docs.google.com/viewer?embedded=true&url=${encodeURIComponent(cvUrl)}`;
}

export default function ApplicantDetailScreen() {
  const navigation = useNavigation<ApplicantDetailNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'ApplicantDetail'>>();
  const { applicationId } = route.params;

  const [detail, setDetail] = useState<ApplicationDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  // webViewError: WebView không load được CV (Android hay bị Google Docs viewer
  // chặn/slow) → hiện fallback thay vì khung trắng
  const [webViewError, setWebViewError] = useState(false);

  // cvKey: tăng mỗi lần fetch → dùng làm key WebView để ép MOUNT LẠI.
  // Lý do: khi chuyển sang màn khác (vd: Hồ sơ ứng viên) rồi quay về,
  // react-native-screens detach/reattach view — WebView có thể bị mất nội
  // dung hoặc fire onError → nếu không remount, preview CV sẽ không hiển thị lại.
  const [cvKey, setCvKey] = useState(0);

  // ---- State: modal đổi trạng thái ----
  const [statusModalVisible, setStatusModalVisible] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null);
  const [rejectedReason, setRejectedReason] = useState('');

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getApplicationDetail(applicationId);
      setDetail(data);
      // Mỗi lần fetch thành công (kể cả khi quay về từ màn khác):
      //   1. Reset webViewError → nếu lần trước bị lỗi preview, cho phép thử lại
      //   2. Tăng cvKey → WebView mount lại từ đầu, tránh trạng thái trắng/
      //      mất nội dung khi screen bị detach/reattach (react-native-screens)
      setWebViewError(false);
      setCvKey((k) => k + 1);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Không thể tải thông tin ứng viên');
    } finally {
      setLoading(false);
    }
  }, [applicationId]);

  // useFocusEffect: refetch mỗi khi quay về (sau khi đổi trạng thái đơn sau này)
  useFocusEffect(
    React.useCallback(() => {
      fetchDetail();
    }, [fetchDetail]),
  );

  const handleDownloadCv = async () => {
    if (!detail?.cvUrl || downloading) return;
    setDownloading(true);
    try {
      await downloadToDevice(detail.cvUrl, `CV_ungvien_${detail.employeeId}.pdf`);
    } finally {
      setDownloading(false);
    }
  };

  /** Mở modal đổi trạng thái — reset lựa chọn cũ (nếu có). */
  const openStatusModal = () => {
    setSelectedStatus(detail?.status ?? null);
    setRejectedReason('');
    setStatusModalVisible(true);
  };

  /**
   * handleConfirmStatus — Xác nhận đổi trạng thái.
   * - REJECTED bắt buộc có lý do (BE cũng chặn REJECTED_REASON_REQUIRED)
   * - Gọi PATCH /applications/{id}/status → cập nhật detail ngay (badge đổi màu)
   */
  const handleConfirmStatus = async () => {
    if (!detail || !selectedStatus || statusUpdating) return;
    // REJECTED bắt buộc lý do — chặn client trước, BE chặn lần nữa
    if (selectedStatus === 'REJECTED' && !rejectedReason.trim()) {
      Alert.alert('Thiếu lý do', 'Vui lòng nhập lý do từ chối trước khi xác nhận.');
      return;
    }
    if (selectedStatus === detail.status) {
      setStatusModalVisible(false);
      return;
    }

    setStatusUpdating(true);
    try {
      // Dùng applicationId từ route (an toàn hơn detail.id — tránh detail stale)
      const updated = await updateApplicationStatus(applicationId, {
        status: selectedStatus,
        rejectedReason: selectedStatus === 'REJECTED' ? rejectedReason.trim() : undefined,
      });
      setDetail(updated);        // badge trạng thái trên màn đổi ngay
      setStatusModalVisible(false);
      Alert.alert('Thành công', 'Đã cập nhật trạng thái ứng viên.');
    } catch (err: any) {
      Alert.alert('Lỗi', err.response?.data?.message || 'Không thể cập nhật trạng thái');
    } finally {
      setStatusUpdating(false);
    }
  };

  // ===== Loading =====
  if (loading && !detail) {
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
  if (error && !detail) {
    return (
      <View style={styles.container}>
        <Header navigation={navigation} />
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={fetchDetail}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!detail) return null;

  const statusMeta = STATUS_META[detail.status] ?? { label: detail.status, bg: '#F3F4F6', text: '#6B7280' };
  const isPrivate = !detail.isPublic;
  const displayName = detail.fullName || (isPrivate ? 'Ẩn thông tin' : 'Ứng viên');

  return (
    <View style={styles.container}>
      <Header navigation={navigation} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ===== Thông tin ứng viên ===== */}
        <View style={styles.employeeCard}>
          <View style={styles.employeeRow}>
            {/* Avatar */}
            {detail.avatarUrl ? (
              <Image source={{ uri: detail.avatarUrl }} style={styles.avatarImage} />
            ) : (
              <View style={[styles.avatarWrap, isPrivate && styles.avatarPrivate]}>
                {isPrivate ? (
                  <Ionicons name="eye-off-outline" size={22} color="#9CA3AF" />
                ) : (
                  <Text style={styles.avatarText} numberOfLines={1}>{displayName[0] ?? '?'}</Text>
                )}
              </View>
            )}

            <View style={styles.employeeInfo}>
              <Text style={styles.employeeName} numberOfLines={1}>{displayName}</Text>
              {detail.title ? <Text style={styles.employeeTitle}>{detail.title}</Text> : null}
              {isPrivate && (
                <Text style={styles.privateHint}>Ứng viên ẩn thông tin cá nhân</Text>
              )}
            </View>

            {/* Badge trạng thái đơn */}
            <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
              <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{statusMeta.label}</Text>
            </View>
          </View>

          {/* Thông tin liên hệ — Ẩn toàn bộ nếu profile private */}
          {!isPrivate && (
            <View style={styles.employeeMeta}>
              {detail.email ? (
                <View style={styles.metaRow}>
                  <Ionicons name="mail-outline" size={15} color="#9CA3AF" />
                  <Text style={styles.metaValue}>{detail.email}</Text>
                </View>
              ) : null}
              {detail.phone ? (
                <View style={styles.metaRow}>
                  <Ionicons name="call-outline" size={15} color="#9CA3AF" />
                  <Text style={styles.metaValue}>{detail.phone}</Text>
                </View>
              ) : null}
              {detail.city ? (
                <View style={styles.metaRow}>
                  <Ionicons name="location-outline" size={15} color="#9CA3AF" />
                  <Text style={styles.metaValue}>{getCityLabel(detail.city)}</Text>
                </View>
              ) : null}
            </View>
          )}

          {/* Job context + thời gian - KHÔNG phải thông tin cá nhân nên hiển thị
              CẢ khi profile private (BE trả job context không filter privacy) */}
          <View style={styles.employeeMeta}>
            <View style={styles.metaRow}>
              <Ionicons name="briefcase-outline" size={15} color="#9CA3AF" />
              <Text style={styles.metaValue}>
                Ứng tuyển: {detail.jobTitle} · {detail.companyName}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Ionicons name="time-outline" size={15} color="#9CA3AF" />
              <Text style={styles.metaValue}>Lúc {formatAppliedAt(detail.appliedAt)}</Text>
            </View>
          </View>

          {/* Nút xem hồ sơ đầy đủ — CHỈ hiện khi profile PUBLIC:
              GET /api/v1/employees/{id} trả 404 nếu ứng viên isPublic = false.
              Profile đầy đủ bổ sung phần Chứng chỉ (certificates) mà
              ApplicationDetailResponse không có. */}
          {!isPrivate && (
            <TouchableOpacity
              style={styles.viewProfileBtn}
              onPress={() => navigation.navigate('EmployeePublicProfile', {
                employeeId: detail.employeeId,
              })}
              activeOpacity={0.8}
            >
              <Ionicons name="person-outline" size={16} color="#4F46E5" />
              <Text style={styles.viewProfileBtnText}>Xem hồ sơ đầy đủ</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* ===== Trạng thái đơn — COMPANY đổi trạng thái ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Trạng thái đơn</Text>
          <View style={styles.statusRow}>
            <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
              <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{statusMeta.label}</Text>
            </View>
            {detail.status === 'REJECTED' && detail.rejectedReason ? (
              <Text style={styles.rejectReason} numberOfLines={2}>
                Lý do: {detail.rejectedReason}
              </Text>
            ) : null}
          </View>

          {detail.status === 'ACCEPTED' ? (
            // ACCEPTED là quyết định cuối — BE chặn đổi trạng thái, UI cũng khoá
            <View style={styles.finalNoteBox}>
              <Ionicons name="checkmark-circle" size={16} color="#059669" />
              <Text style={styles.finalNoteText}>
                Ứng viên đã được chấp nhận — không thể thay đổi trạng thái.
              </Text>
            </View>
          ) : (
            <TouchableOpacity style={styles.changeStatusBtn} onPress={openStatusModal} activeOpacity={0.8}>
              <Ionicons name="swap-horizontal" size={16} color="#fff" />
              <Text style={styles.changeStatusBtnText}>Đổi trạng thái</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* ===== CV của ứng viên ===== */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>CV của ứng viên</Text>
            {detail.cvUrl && (
              <TouchableOpacity
                style={styles.downloadBtn}
                onPress={handleDownloadCv}
                disabled={downloading}
                activeOpacity={0.7}
              >
                {downloading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons name="download-outline" size={15} color="#fff" />
                    <Text style={styles.downloadBtnText}>Tải xuống</Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>

          {detail.cvUrl ? (
            <>
              {/* Preview PDF ngay trong app:
                  - iOS: WebView render PDF trực tiếp
                  - Android: Google Docs viewer (WebView không render PDF native) */}
              {Platform.OS === 'web' ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Mở CV PDF trong tab mới"
                  style={[styles.downloadBtn, { alignSelf: 'flex-start', minHeight: 44 }]}
                  onPress={() => {
                    if (detail.cvUrl) {
                      void openCv(detail.cvUrl).catch(() =>
                        Alert.alert('Không thể mở CV', 'Vui lòng kiểm tra liên kết hoặc thử tải xuống.'));
                    }
                  }}
                >
                  <Ionicons name="open-outline" size={18} color="#fff" />
                  <Text style={styles.downloadBtnText}>Xem CV trong tab mới</Text>
                </TouchableOpacity>
              ) : webViewError ? (
                <View style={styles.noCvBox}>
                  <Ionicons name="cloud-offline-outline" size={40} color="#D1D5DB" />
                  <Text style={styles.noCvText}>Không thể hiển thị preview CV</Text>
                  <Text style={styles.noCvSubText}>
                    Hãy dùng nút "Tải xuống" để mở CV trên thiết bị.
                  </Text>
                </View>
              ) : (
                <>
                  <View style={styles.webViewWrap}>
                    <WebView
                      key={`${detail.cvUrl}-${cvKey}`}
                      source={{ uri: buildCvPreviewUri(detail.cvUrl) }}
                      style={styles.webView}
                      startInLoadingState
                      renderLoading={() => (
                        <View style={styles.webViewLoading}>
                          <ActivityIndicator size="large" color="#4F46E5" />
                          <Text style={styles.webViewLoadingText}>Đang tải CV...</Text>
                        </View>
                      )}
                      onError={() => setWebViewError(true)}
                    />
                  </View>
                  <Text style={styles.webViewHint}>
                    {Platform.OS === 'android'
                      ? 'Preview qua Google Docs — nếu không hiển thị, hãy dùng nút Tải xuống.'
                      : 'Vuốt để xem toàn bộ CV.'}
                  </Text>
                </>
              )}
            </>
          ) : (
            <View style={styles.noCvBox}>
              <Ionicons name="document-outline" size={40} color="#D1D5DB" />
              <Text style={styles.noCvText}>Ứng viên này không đính kèm CV trong đơn</Text>
            </View>
          )}
        </View>

        {/* ===== Thư xin việc (nếu có) ===== */}
        {detail.coverLetter ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Thư xin việc</Text>
            <Text style={styles.paragraph}>{detail.coverLetter}</Text>
          </View>
        ) : null}

        {/* ===== Kỹ năng (nếu public + có) ===== */}
        {!isPrivate && detail.skills && detail.skills.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Kỹ năng</Text>
            <View style={styles.chipsWrap}>
              {detail.skills.map((skill, index) => (
                <View key={index} style={styles.chip}>
                  <Text style={styles.chipText}>{skill}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Bottom spacing */}
        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ===== Modal đổi trạng thái đơn ===== */}
      <Modal
        visible={statusModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setStatusModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            {/* Header modal */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Đổi trạng thái đơn</Text>
              <TouchableOpacity onPress={() => setStatusModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color="#9CA3AF" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>
              Trạng thái hiện tại: <Text style={{ fontWeight: '700' }}>{statusMeta.label}</Text>
            </Text>

            {/* Danh sách trạng thái có thể chọn */}
            <View style={styles.statusList}>
              {STATUS_OPTIONS.map((opt) => {
                const active = selectedStatus === opt.value;
                const isCurrent = detail.status === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.statusOption, active && styles.statusOptionActive]}
                    onPress={() => setSelectedStatus(opt.value)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.statusRadio, active && { borderColor: opt.color }]}>
                      {active ? <View style={[styles.statusRadioDot, { backgroundColor: opt.color }]} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.statusOptionLabel, active && { color: opt.color }]}>
                          {opt.label}
                        </Text>
                        {isCurrent && (
                          <Text style={[styles.statusCurrentTag, { color: opt.color, borderColor: opt.color }]}>
                            hiện tại
                          </Text>
                        )}
                      </View>
                      <Text style={styles.statusOptionDesc}>{opt.desc}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Chọn REJECTED → bắt buộc nhập lý do */}
            {selectedStatus === 'REJECTED' && (
              <View style={styles.reasonBox}>
                <Text style={styles.reasonLabel}>Lý do từ chối <Text style={{ color: '#DC2626' }}>*</Text></Text>
                <TextInput
                  style={styles.reasonInput}
                  value={rejectedReason}
                  onChangeText={setRejectedReason}
                  placeholder="Nhập lý do từ chối (ví dụ: Chưa phù hợp với yêu cầu vị trí)"
                  placeholderTextColor="#9CA3AF"
                  multiline
                  maxLength={500}
                />
              </View>
            )}

            {/* Nút hành động */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setStatusModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modalCancelText}>Huỷ</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtn, statusUpdating && styles.btnDisabled]}
                onPress={handleConfirmStatus}
                disabled={statusUpdating}
                activeOpacity={0.8}
              >
                {statusUpdating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalConfirmText}>Xác nhận</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

/** Header chung — nút back + title */
function Header({ navigation }: { navigation: ApplicantDetailNav }) {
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
  retryButton: {
    marginTop: 8,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  // Thông tin ứng viên
  employeeCard: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  employeeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarPrivate: { backgroundColor: '#F3F4F6' },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#EEF2FF',
  },
  avatarText: { color: '#fff', fontSize: 20, fontWeight: '700' },
  employeeInfo: { flex: 1 },
  employeeName: { fontSize: 17, fontWeight: '700', color: '#111827' },
  employeeTitle: { fontSize: 13, color: '#6B7280', marginTop: 3 },
  privateHint: { fontSize: 12, color: '#9CA3AF', fontStyle: 'italic', marginTop: 3 },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },

  employeeMeta: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    gap: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaValue: { fontSize: 13, color: '#374151', flex: 1 },

  // Nút xem hồ sơ đầy đủ
  viewProfileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    backgroundColor: '#EEF2FF',
    borderRadius: 10,
    paddingVertical: 11,
  },
  viewProfileBtnText: { color: '#4F46E5', fontSize: 14, fontWeight: '600' },

  // Sections chung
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
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#111827', marginBottom: 12 },
  paragraph: { fontSize: 14, color: '#6B7280', lineHeight: 22 },

  // Nút tải CV
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 12,
  },
  downloadBtnText: { color: '#fff', fontSize: 13, fontWeight: '600' },

  // WebView preview CV
  webViewWrap: {
    height: 420,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#F3F4F6',
    backgroundColor: '#fff',
  },
  webView: { flex: 1, backgroundColor: '#fff' },
  webViewLoading: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
  },
  webViewLoadingText: { fontSize: 13, color: '#9CA3AF' },
  webViewHint: { fontSize: 12, color: '#9CA3AF', marginTop: 8 },

  noCvBox: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 24,
  },
  noCvText: { fontSize: 14, color: '#9CA3AF' },
  noCvSubText: { fontSize: 12, color: '#D1D5DB', textAlign: 'center' },

  // Chips kỹ năng
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  chipText: { fontSize: 13, color: '#4F46E5', fontWeight: '500' },

  // ===== Section trạng thái đơn =====
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  rejectReason: { fontSize: 12, color: '#DC2626', flex: 1 },
  finalNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  finalNoteText: { fontSize: 13, color: '#059669', flex: 1 },
  changeStatusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#4F46E5',
    borderRadius: 10,
    paddingVertical: 12,
  },
  changeStatusBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  // ===== Modal đổi trạng thái =====
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 32,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#111827' },
  modalSubtitle: { fontSize: 13, color: '#6B7280', marginTop: 4, marginBottom: 16 },
  statusList: { gap: 10 },
  statusOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#F3F4F6',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#F9FAFB',
  },
  statusOptionActive: {
    borderColor: '#C7D2FE',
    backgroundColor: '#EEF2FF',
  },
  statusRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#D1D5DB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusRadioDot: { width: 10, height: 10, borderRadius: 5 },
  statusOptionLabel: { fontSize: 15, fontWeight: '600', color: '#111827' },
  statusCurrentTag: {
    fontSize: 10,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  statusOptionDesc: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },

  // Lý do từ chối
  reasonBox: { marginTop: 16 },
  reasonLabel: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 6 },
  reasonInput: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
    minHeight: 80,
    textAlignVertical: 'top',
    backgroundColor: '#F9FAFB',
  },

  // Nút modal
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  modalCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalCancelText: { fontSize: 14, fontWeight: '600', color: '#6B7280' },
  modalConfirmBtn: {
    flex: 1,
    backgroundColor: '#4F46E5',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalConfirmText: { fontSize: 14, fontWeight: '600', color: '#fff' },
  btnDisabled: { opacity: 0.6 },
});
