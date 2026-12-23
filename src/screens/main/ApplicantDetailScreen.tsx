import { Alert } from '@/utils/feedback';
import React, { useState, useCallback, useRef } from 'react';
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
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, ApplicationDetailResponse } from '@/types';
import { getApplicationDetail, updateApplicationStatus } from '@/services/applicationService';
import { downloadToDevice } from '@/utils/download';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { formatAppliedAt } from '@/utils/format';

import { webLayout } from '@/config/layout';

const isWeb = Platform.OS === 'web';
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
  const route = useRoute<RouteProp<RootStackParamList, 'ApplicantDetail'>>();
  const { applicationId } = route.params;
  return <ApplicationDetail key={applicationId} applicationId={applicationId} />;
}

function ApplicationDetail({ applicationId }: { applicationId: number }) {
  const navigation = useNavigation<ApplicantDetailNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const compact = isWeb && width < webLayout.tablet;
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const request = useRef(0);
  const saving = useRef(false);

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

  const [noteOnly, setNoteOnly] = useState(false);
  const [note, setNote] = useState('');
  const [saveError, setSaveError] = useState('');

  const fetchDetail = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setError('');
    try {
      const data = await getApplicationDetail(applicationId);
      if (id !== request.current) return;
      setDetail(data);
      // Mỗi lần fetch thành công (kể cả khi quay về từ màn khác):
      //   1. Reset webViewError → nếu lần trước bị lỗi preview, cho phép thử lại
      //   2. Tăng cvKey → WebView mount lại từ đầu, tránh trạng thái trắng/
      //      mất nội dung khi screen bị detach/reattach (react-native-screens)
      setWebViewError(false);
      setCvKey((k) => k + 1);
    } catch (err: any) {
      if (id !== request.current) return;
      if ([401, 403, 404].includes(err.response?.status)) {
        setDetail(null);
        setStatusModalVisible(false);
      }
      setError(err.response?.data?.message || 'Không thể tải thông tin ứng viên');
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [applicationId]);

  // Đọc lại quyền xem hồ sơ và trạng thái khi quay lại màn hình.
  useFocusEffect(
    useCallback(() => {
      void fetchDetail();
      return () => { request.current += 1; };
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
  const openStatusModal = (editNote = false) => {
    setNoteOnly(editNote);
    setSaveError('');
    setNote(detail?.recruiterNote ?? '');
    setSelectedStatus(detail?.status ?? null);
    setRejectedReason('');
    setStatusModalVisible(true);
  };

  const closeModal = () => {
    if (!saving.current) setStatusModalVisible(false);
  };
  const unchanged = noteOnly
    ? note.trim() === (detail?.recruiterNote ?? '').trim()
    : selectedStatus === detail?.status;
  const disabled = statusUpdating || unchanged || loading;

  /**
   * handleConfirmStatus — Xác nhận đổi trạng thái.
   * - REJECTED bắt buộc có lý do (BE cũng chặn REJECTED_REASON_REQUIRED)
   * - Gọi PATCH /applications/{id}/status → cập nhật detail ngay (badge đổi màu)
   */
  const handleConfirmStatus = async () => {
    if (!detail || !selectedStatus || disabled || saving.current) return;
    // Khi chỉ sửa ghi chú, API vẫn yêu cầu trạng thái và lý do từ chối cũ.
    const reason = noteOnly ? detail.rejectedReason : rejectedReason.trim();
    if (selectedStatus === 'REJECTED' && !reason?.trim()) {
      const message = 'Vui lòng nhập lý do từ chối trước khi xác nhận.';
      if (isWeb) setSaveError(message);
      else Alert.alert('Thiếu lý do', message);
      return;
    }

    saving.current = true;
    setStatusUpdating(true);
    setSaveError('');
    try {
      // API ghi chú cũng ghi trạng thái. Tránh gửi lại quyết định cũ từ tab khác.
      if (noteOnly) {
        const latest = await getApplicationDetail(applicationId);
        if (latest.status !== detail.status || latest.recruiterNote !== detail.recruiterNote ||
            latest.rejectedReason !== detail.rejectedReason) {
          setDetail(latest);
          setStatusModalVisible(false);
          Alert.alert('Đơn đã thay đổi', 'Ghi chú chưa được lưu. Hãy kiểm tra lại thông tin mới nhất.');
          return;
        }
      }
      const updated = await updateApplicationStatus(applicationId, {
        status: selectedStatus,
        rejectedReason: selectedStatus === 'REJECTED' ? reason ?? undefined : undefined,
        recruiterNote: noteOnly ? note.trim() : undefined,
      });
      setDetail(updated);
      setStatusModalVisible(false);
      Alert.alert('Thành công', noteOnly ? 'Đã lưu ghi chú.' : 'Đã cập nhật trạng thái ứng viên.');
    } catch (err: any) {
      const message = err.response?.data?.message || 'Không thể lưu thay đổi. Vui lòng thử lại.';
      if ([401, 403, 404].includes(err.response?.status)) {
        setStatusModalVisible(false);
        setDetail(null);
        setError(message);
      } else if (isWeb) setSaveError(message);
      else Alert.alert('Lỗi', message);
    } finally {
      saving.current = false;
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
  const displayName = isPrivate ? 'Ẩn thông tin' : detail.fullName || 'Ứng viên';
  const cardStyle = [styles.section, isWeb && web.card, compact && web.compactCard];
  const badge = (
    <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
      <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{statusMeta.label}</Text>
    </View>
  );

  const jobContext = (
    <View style={styles.employeeMeta}>
      <View style={styles.metaRow}>
        <Ionicons name="briefcase-outline" size={15} color="#9CA3AF" />
        <Text style={styles.metaValue}>
          Ứng tuyển: {detail.jobTitle} · {detail.companyName}
        </Text>
      </View>
      <View style={styles.metaRow}>
        <Ionicons name="time-outline" size={15} color="#9CA3AF" />
        <Text style={styles.metaValue}>{isWeb ? 'Ngày nộp' : 'Lúc'} {formatAppliedAt(detail.appliedAt)}</Text>
      </View>
      {isWeb && detail.reviewedAt && (
        <Text style={web.date}>Đã xem xét lúc {formatAppliedAt(detail.reviewedAt)}</Text>
      )}
      {isWeb && detail.respondedAt && (
        <Text style={web.date}>Đã phản hồi lúc {formatAppliedAt(detail.respondedAt)}</Text>
      )}
    </View>
  );

  const candidate = (
    <View style={[styles.employeeCard, isWeb && web.card, compact && web.compactCard]}>
      <View style={styles.employeeRow}>
        {/* Avatar */}
        {!isPrivate && detail.avatarUrl && failedAvatar !== detail.avatarUrl ? (
          <Image source={{ uri: detail.avatarUrl }} style={styles.avatarImage} onError={() => setFailedAvatar(detail.avatarUrl)} />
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
          <Text style={styles.employeeName} numberOfLines={isWeb ? undefined : 1}>{displayName}</Text>
          {!isPrivate && detail.title ? <Text style={styles.employeeTitle}>{detail.title}</Text> : null}
          {isPrivate && (
            <Text style={styles.privateHint}>Ứng viên ẩn thông tin cá nhân</Text>
          )}
        </View>

        {!isWeb && badge}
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

      {!isWeb && jobContext}

      {/* Nút xem hồ sơ đầy đủ — CHỈ hiện khi profile PUBLIC:
          GET /api/v1/employees/{id} trả 404 nếu ứng viên isPublic = false.
          Profile đầy đủ bổ sung phần Chứng chỉ (certificates) mà
          ApplicationDetailResponse không có. */}
      {!isPrivate && (
        <TouchableOpacity
          accessibilityRole="button"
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
  );

  const decision = (
    <View style={cardStyle}>
      <Text style={styles.sectionTitle}>Trạng thái đơn</Text>
      <View style={[styles.statusRow, isWeb && web.stack]}>
        {badge}
        {detail.status === 'REJECTED' && detail.rejectedReason ? (
          <Text style={[styles.rejectReason, isWeb && web.reason]} numberOfLines={isWeb ? undefined : 2}>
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
      ) : detail.status === 'CANCELLED' ? null : (
        <TouchableOpacity accessibilityRole="button" disabled={loading} style={styles.changeStatusBtn} onPress={() => openStatusModal()} activeOpacity={0.8}>
          <Ionicons name="swap-horizontal" size={16} color="#fff" />
          <Text style={styles.changeStatusBtnText}>Đổi trạng thái</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const review = (
    <>
      {isWeb && (
        <View style={cardStyle}>
          <Text style={web.cardTitle}>Thông tin ứng tuyển</Text>
          {jobContext}
        </View>
      )}
      {decision}
      {isWeb && detail.status !== 'CANCELLED' && (
        <View style={cardStyle}>
          <Text style={styles.sectionTitle}>Ghi chú nội bộ</Text>
          <Text style={styles.paragraph}>{detail.recruiterNote || 'Chưa có ghi chú.'}</Text>
          <TouchableOpacity accessibilityRole="button" style={styles.viewProfileBtn}
            disabled={loading} onPress={() => openStatusModal(true)}>
            <Ionicons name="create-outline" size={16} color="#4F46E5" />
            <Text style={styles.viewProfileBtnText}>{detail.recruiterNote ? 'Sửa ghi chú' : 'Thêm ghi chú'}</Text>
          </TouchableOpacity>
        </View>
      )}
    </>
  );

  const documents = (
    <>
      {/* ===== CV của ứng viên ===== */}
      <View style={cardStyle}>
        <View style={[styles.sectionHeader, isWeb && web.cvHeader]}>
          <Text style={styles.sectionTitle}>CV của ứng viên</Text>
          {!!detail.cvUrl && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Tải xuống CV"
              style={[styles.downloadBtn, isWeb && web.download]}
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
            {isWeb ? (
              <CvPreview key={detail.cvUrl} url={detail.cvUrl} />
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
        <View style={cardStyle}>
          <Text style={styles.sectionTitle}>Thư xin việc</Text>
          <Text style={styles.paragraph}>{detail.coverLetter}</Text>
        </View>
      ) : null}

      {/* ===== Kỹ năng (nếu public + có) ===== */}
      {!isPrivate && detail.skills && detail.skills.length > 0 && (
        <View style={cardStyle}>
          <Text style={styles.sectionTitle}>Kỹ năng</Text>
          <View style={styles.chipsWrap}>
            {detail.skills.map((skill, index) => (
              <View key={index} style={[styles.chip, isWeb && web.chip]}>
                <Text style={styles.chipText}>{skill}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      {!isWeb && <Header navigation={navigation} />}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.page, compact && web.compact]}
        showsVerticalScrollIndicator={isWeb}
      >
        {isWeb && (
          <>
            <Header navigation={navigation} jobId={detail.jobId}>
              {loading ? <ActivityIndicator color="#4F46E5" /> : badge}
            </Header>
            {!!error && (
              <TouchableOpacity accessibilityRole="button" onPress={fetchDetail}>
                <Text style={web.error}>{error} · Thử lại</Text>
              </TouchableOpacity>
            )}
          </>
        )}
        <View style={wide && web.columns}>
          <View style={wide && web.content}>
            {candidate}
            {!wide && review}
            {documents}
          </View>
          {wide && <View style={web.sidebar}>{review}</View>}
        </View>
      </ScrollView>

      {/* ===== Modal đổi trạng thái đơn ===== */}
      <Modal
        visible={statusModalVisible}
        transparent
        animationType={isWeb ? 'fade' : 'slide'}
        onRequestClose={closeModal}
      >
        <KeyboardAvoidingView
          style={[styles.modalOverlay, isWeb && web.overlay]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, isWeb && web.dialog]}>
            {/* Header modal */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{noteOnly ? 'Ghi chú nội bộ' : 'Đổi trạng thái đơn'}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Đóng" disabled={statusUpdating} onPress={closeModal} hitSlop={8}>
                <Ionicons name="close" size={22} color="#9CA3AF" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>
              Trạng thái hiện tại: <Text style={{ fontWeight: '700' }}>{statusMeta.label}</Text>
            </Text>

            <ScrollView style={styles.modalScroll} keyboardShouldPersistTaps="handled">
              {noteOnly ? (
                <TextInput
                  style={styles.reasonInput}
                  accessibilityLabel="Ghi chú nội bộ"
                  placeholder="Nhập ghi chú về hồ sơ"
                  value={note}
                  multiline
                  editable={!statusUpdating}
                  onChangeText={(value) => { setNote(value); setSaveError(''); }}
                />
              ) : (
                <>
                  {/* Danh sách trạng thái có thể chọn */}
                  <View style={styles.statusList}>
                    {STATUS_OPTIONS.map((opt) => {
                      const active = selectedStatus === opt.value;
                      const isCurrent = detail.status === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: active }}
                          disabled={statusUpdating}
                          style={[styles.statusOption, active && styles.statusOptionActive]}
                          onPress={() => { setSelectedStatus(opt.value); setSaveError(''); }}
                          activeOpacity={0.7}
                        >
                          <View style={[styles.statusRadio, active && { borderColor: opt.color }]}>
                            {active ? <View style={[styles.statusRadioDot, { backgroundColor: opt.color }]} /> : null}
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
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
                  {selectedStatus === 'REJECTED' && !unchanged && (
                    <View style={styles.reasonBox}>
                      <Text style={styles.reasonLabel}>Lý do từ chối <Text style={{ color: '#DC2626' }}>*</Text></Text>
                      <TextInput
                        style={styles.reasonInput}
                        value={rejectedReason}
                        editable={!statusUpdating}
                        accessibilityLabel="Lý do từ chối"
                        onChangeText={(value) => { setRejectedReason(value); setSaveError(''); }}
                        placeholder="Nhập lý do từ chối (ví dụ: Chưa phù hợp với yêu cầu vị trí)"
                        placeholderTextColor="#9CA3AF"
                        multiline
                        maxLength={500}
                      />
                    </View>
                  )}
                </>
              )}
            </ScrollView>
            {isWeb && !noteOnly && !unchanged && (selectedStatus === 'ACCEPTED' || selectedStatus === 'REJECTED') && (
              <Text style={web.warning}>
                {selectedStatus === 'ACCEPTED'
                  ? 'Xác nhận sẽ gửi email cho ứng viên. Sau khi nhận, bạn không thể đổi trạng thái.'
                  : 'Xác nhận sẽ gửi email từ chối cho ứng viên.'}
              </Text>
            )}
            {!!saveError && <Text accessibilityRole="alert" style={web.error}>{saveError}</Text>}

            {/* Nút hành động */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={statusUpdating}
                style={styles.modalCancelBtn}
                onPress={closeModal}
                activeOpacity={0.7}
              >
                <Text style={styles.modalCancelText}>Huỷ</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.modalConfirmBtn, disabled && styles.btnDisabled]}
                onPress={handleConfirmStatus}
                disabled={disabled}
                activeOpacity={0.8}
              >
                {statusUpdating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalConfirmText}>{noteOnly ? 'Lưu ghi chú' : 'Xác nhận'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function Header({ navigation, jobId, children }: {
  navigation: ApplicantDetailNav;
  jobId?: number;
  children?: React.ReactNode;
}) {
  const goBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else if (jobId) navigation.navigate('Applicants', { jobId });
    else navigation.navigate('JobManage');
  };

  return (
    <View style={[styles.header, isWeb && web.header]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại"
        onPress={goBack} style={[styles.backButton, isWeb && web.back]}>
        <Ionicons name="arrow-back" size={24} color={isWeb ? '#4F46E5' : '#fff'} />
      </TouchableOpacity>
      <Text style={[styles.headerTitle, isWeb && web.title]}>Hồ sơ ứng viên</Text>
      {isWeb ? children : <View style={styles.backButton} />}
    </View>
  );
}

// Chỉ mount trên web. Thu hồi URL cả khi người dùng rời màn hình lúc PDF đang tải.
function CvPreview({ url }: { url: string }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const supported = typeof navigator !== 'undefined' &&
    (!('pdfViewerEnabled' in navigator) || navigator.pdfViewerEnabled !== false);

  useFocusEffect(useCallback(() => {
    if (!supported) return;
    let active = true;
    let preview = '';
    setFailed(false);
    setSrc('');
    void import('@/utils/download.web')
      .then(({ fetchPdf }) => fetchPdf(url))
      .then((href) => {
        if (!active) {
          URL.revokeObjectURL(href);
          return;
        }
        preview = href;
        setSrc(href);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [url, retry, supported]));

  return (
    <View style={web.preview}>
      {!supported || failed ? (
        <View style={styles.noCvBox}>
          <Text style={styles.noCvText}>
            {supported
              ? 'Không tải được CV. Vui lòng kiểm tra kết nối và thử lại.'
              : 'Hãy bật tính năng xem PDF trong trình duyệt rồi tải lại trang.'}
          </Text>
          {failed && (
            <TouchableOpacity accessibilityRole="button" style={styles.retryButton} onPress={() => setRetry(n => n + 1)}>
              <Text style={styles.retryText}>Thử lại</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : src ? (
        <iframe title="Xem trước CV ứng viên" src={src + '#toolbar=0&view=FitH'}
          style={{ display: 'block', width: '100%', height: '75vh', minHeight: 420, border: 0 }} />
      ) : (
        <ActivityIndicator accessibilityLabel="Đang tải CV" color="#4F46E5" />
      )}
    </View>
  );
}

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
  modalScroll: { flexGrow: 0, flexShrink: 1 },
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

const web = StyleSheet.create({
  page: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: webLayout.gutter },
  compact: { padding: 12 },
  header: {
    backgroundColor: 'transparent', paddingHorizontal: 0, paddingTop: 4, paddingBottom: 0,
    gap: 12, flexWrap: 'wrap', justifyContent: 'flex-start', width: '100%',
    maxWidth: webLayout.form, alignSelf: 'center',
  },
  back: {
    width: 44, height: 44, justifyContent: 'center', borderRadius: 12,
    backgroundColor: '#fff', borderWidth: 1, borderColor: '#DBE2F3',
  },
  title: { flexGrow: 1, color: '#17213B', fontSize: 24, fontWeight: '700' },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
  content: { flex: 1, minWidth: 0 },
  sidebar: { width: '33%' },
  card: {
    marginHorizontal: 0, marginTop: 16, padding: 20,
    borderWidth: 1, borderColor: '#E1E7F2', shadowOpacity: 0,
  },
  compactCard: { padding: 14 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },
  date: { color: '#59647C', fontSize: 13, lineHeight: 20 },
  stack: { flexDirection: 'column', alignItems: 'flex-start' },
  reason: { flex: 0, fontSize: 14, lineHeight: 22, maxWidth: '100%' },
  chip: { maxWidth: '100%' },
  cvHeader: { flexWrap: 'wrap', rowGap: 0 },
  download: { minHeight: 44, minWidth: 120, justifyContent: 'center' },
  preview: { width: '100%', minHeight: 100, justifyContent: 'center' },
  overlay: { justifyContent: 'center', alignItems: 'center', padding: 12 },
  dialog: { width: '100%', maxWidth: 520, maxHeight: '95%', borderRadius: 20, paddingBottom: 20 },
  warning: { color: '#92400E', backgroundColor: '#FFFBEB', padding: 10, borderRadius: 8, marginTop: 10 },
  error: { color: '#B91C1C', marginTop: 12, lineHeight: 20 },
});
