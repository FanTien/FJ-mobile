import { Alert } from '@/utils/feedback';
// =====================================================================
// JobDetailScreen — Xem chi tiết job (dành cho COMPANY chủ sở hữu)
// =====================================================================
// Màn hình xem chi tiết 1 job của công ty mình, mở từ JobManageScreen
// (tap vào job card). Chỉ COMPANY chủ sở hữu mới truy cập được.

import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Modal,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, JobResponse } from '@/types';
import { getMyJobDetail, deleteJob, updateJobStatus } from '@/services/jobService';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';
import { webLayout } from '@/config/layout';
import { formatSalary, salaryRange } from '@/utils/format';

const isWeb = Platform.OS === 'web';

const OptionsContainer = isWeb ? ScrollView : View;

type JobDetailNav = NativeStackNavigationProp<RootStackParamList, 'JobDetail'>;

// Nhãn + màu cho từng trạng thái job (khớp JobManageScreen)
const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  ACTIVE: { label: 'Đang tuyển', bg: '#D1FAE5', text: '#059669' },
  EXPIRED: { label: 'Hết hạn', bg: '#FEE2E2', text: '#DC2626' },
  DRAFT: { label: 'Nháp', bg: '#FEF3C7', text: '#D97706' },
  CLOSED: { label: 'Đã đóng', bg: '#F3F4F6', text: '#6B7280' },
};

// Nhãn enum — khớp Seniority.java / JobType.java BE
const SENIORITY_LABELS: Record<string, string> = {
  INTERN: 'Intern', FRESHER: 'Fresher', JUNIOR: 'Junior', MIDDLE: 'Middle',
  SENIOR: 'Senior', LEAD: 'Lead', MANAGER: 'Manager',
};
const JOB_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: 'Toàn thời gian', PART_TIME: 'Bán thời gian', CONTRACT: 'Hợp đồng',
  INTERNSHIP: 'Thực tập', REMOTE: 'Remote', HYBRID: 'Hybrid',
};

// ---- Các trạng thái công ty có thể CHỦ ĐỘNG chọn (khớp JobStatus.java BE) ----
// EXPIRED KHÔNG nằm ở đây: BE tự set khi job quá hạn (JobExpiryScheduler),
// không phải trạng thái công ty bấm chọn.
const STATUS_OPTIONS: { value: string; label: string; desc: string; color: string }[] = [
  { value: 'ACTIVE', label: 'Đang tuyển', desc: 'Hiển thị với ứng viên, nhận hồ sơ', color: '#059669' },
  { value: 'DRAFT', label: 'Nháp', desc: 'Ẩn với ứng viên — lưu tạm, chưa tuyển', color: '#D97706' },
  { value: 'CLOSED', label: 'Đã đóng', desc: 'Dừng nhận hồ sơ — không còn hiển thị', color: '#6B7280' },
];

/** Badge trạng thái job */
function StatusBadge({ job }: { job: JobResponse }) {
  if (job.deleted) {
    return (
      <View style={[styles.badge, { backgroundColor: '#FEE2E2' }]}>
        <Text style={[styles.badgeText, { color: '#DC2626', textDecorationLine: 'line-through' }]}>
          Đã xoá
        </Text>
      </View>
    );
  }
  const meta = STATUS_META[job.status] ?? { label: job.status, bg: '#F3F4F6', text: '#6B7280' };
  return (
    <View style={[styles.badge, isWeb && web.badge, { backgroundColor: meta.bg }]}>
      <Text style={[styles.badgeText, { color: meta.text }, isWeb && web.badgeText]}>{meta.label}</Text>
    </View>
  );
}

export default function JobDetailScreen() {
  const navigation = useNavigation<JobDetailNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'JobDetail'>>();
  const { jobId } = route.params;
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const compact = isWeb && width < webLayout.tablet;
  const requestId = useRef(0);
  const saving = useRef(false);
  const [statusError, setStatusError] = useState('');

  const [loadedJob, setJob] = useState<JobResponse | null>(null);
  const job = loadedJob?.id === jobId ? loadedJob : null;
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusModalVisible, setStatusModalVisible] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [error, setError] = useState('');

  // ---- Mở màn hình SỬA job (JobFormScreen ở chế độ edit) ----
  const openEdit = useCallback(() => {
    navigation.navigate('JobForm', { jobId });
  }, [navigation, jobId]);

  // ---- Đổi trạng thái job (ACTIVE/DRAFT/CLOSED) ----
  const handleChangeStatus = useCallback(async (newStatus: string) => {
    if (saving.current) return;
    if (!job || job.status === newStatus) {
      setStatusModalVisible(false);
      return;
    }
    saving.current = true;
    setStatusError('');
    setStatusUpdating(true);
    try {
      const updated = await updateJobStatus(jobId, newStatus);
      if (!navigation.isFocused()) return;
      setJob(updated);
      setStatusModalVisible(false);
      const hidden = updated.status === 'DRAFT' || updated.status === 'CLOSED';
      Alert.alert('Đã cập nhật trạng thái', hidden
        ? 'Tin đã ẩn với ứng viên. Bạn vẫn có thể xem tin trong mục Quản lý tin tuyển dụng.'
        : 'Đã cập nhật trạng thái tin tuyển dụng.');
    } catch (err: any) {
      const message = err.response?.data?.message || 'Không thể cập nhật trạng thái';
      if (isWeb) setStatusError(message);
      else Alert.alert('Lỗi', message);
    } finally {
      saving.current = false;
      setStatusUpdating(false);
    }
  }, [job, jobId, navigation]);

  // ---- Xoá job (soft delete) — hiện xác nhận trước khi gọi API ----
  const confirmDelete = useCallback(() => {
    if (!job || job.deleted) return;
    Alert.alert(
      'Xoá tin tuyển dụng',
      `Bạn có chắc muốn xoá "${job.title}"? \n\nTin sẽ không còn hiển thị với ứng viên.`,
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Xoá',
          style: 'destructive',
          onPress: async () => {
            if (saving.current) return;
            saving.current = true;
            setDeleting(true);
            try {
              await deleteJob(jobId);
              if (navigation.isFocused()) {
                if (isWeb) Alert.alert('Đã xoá tin tuyển dụng', job.title);
                navigation.goBack();
              }
            } catch (err: any) {
              Alert.alert('Lỗi', err.response?.data?.message || 'Không thể xoá tin tuyển dụng');
            } finally {
              saving.current = false;
              setDeleting(false);
            }
          },
        },
      ],
    );
  }, [job, jobId, navigation]);

  const fetchJob = useCallback(async (isRefresh = false) => {
    const id = ++requestId.current;
    setRefreshing(isRefresh);
    setLoading(!isRefresh);
    setError('');

    try {
      const data = await getMyJobDetail(jobId);
      if (id === requestId.current) setJob(data);
    } catch (err: any) {
      if (id !== requestId.current) return;
      if ([401, 403, 404].includes(err.response?.status)) setJob(null);
      setError(err.response?.data?.message || 'Không thể tải tin tuyển dụng');
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [jobId]);

  // useFocusEffect: refetch khi quay về màn hình này (sau khi sửa job chẳng hạn).
  useFocusEffect(
    React.useCallback(() => {
      fetchJob();
      return () => {
        requestId.current++;
        if (isWeb) setStatusModalVisible(false);
      };
    }, [fetchJob]),
  );

  const busy = loading || refreshing || statusUpdating || deleting;
  const header = (
    <Header navigation={navigation} onEdit={openEdit} onDelete={confirmDelete}
      deleting={deleting} actionsEnabled={!!job && !job.deleted && (!isWeb || !busy)}
      refreshing={refreshing || loading} onRefresh={() => fetchJob(true)} />
  );

  if (!job) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        <View style={isWeb && web.placeholderHeader}>{header}</View>
        <View style={styles.loadingContainer}>
          {error ? (
            <>
              <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
              <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
              <TouchableOpacity accessibilityRole="button" style={styles.retryButton} onPress={() => fetchJob()}>
                <Text style={styles.retryText}>Thử lại</Text>
              </TouchableOpacity>
            </>
          ) : <ActivityIndicator size="large" color="#4F46E5" />}
        </View>
      </View>
    );
  }

  const salary = isWeb && !job.salaryMin && !job.salaryMax ? 'Thoả thuận'
    : isWeb && !job.salaryMin && job.salaryMax
    ? `Đến ${formatSalary(job.salaryMax)} ${job.salaryCurrency ?? 'VND'}`
    : isWeb && job.salaryMin && !job.salaryMax
      ? `Từ ${formatSalary(job.salaryMin)} ${job.salaryCurrency ?? 'VND'}`
      : salaryRange(job);

  return (
    <View style={[styles.container, isWeb && web.page]}>
      {!isWeb && header}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.content, compact && web.compact]}
        showsVerticalScrollIndicator={isWeb}
        refreshControl={isWeb ? undefined : (
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchJob(true)} />
        )}
      >
        {isWeb && header}
        {isWeb && !!error && (
          <View style={web.error}>
            <Text accessibilityRole="alert" style={web.errorText}>{error}</Text>
            <TouchableOpacity accessibilityRole="button" style={web.button} onPress={() => fetchJob(true)}>
              <Text style={web.buttonText}>Thử lại</Text>
            </TouchableOpacity>
          </View>
        )}
        {/* ===== Header job: title + status ===== */}
        <View style={[styles.jobHeader, isWeb && web.overview]}>
          <View style={[styles.titleRow, isWeb && web.wrap]}>
            <Text accessibilityRole="header" style={[styles.jobTitle, isWeb && web.title, compact && web.smallTitle]}>{job?.title}</Text>
            {!isWeb && job && <StatusBadge job={job} />}
          </View>
          <Text style={styles.companyName}>{job?.companyName}</Text>

          {/* Các badge thông tin nhanh */}
          <View style={styles.badgeRow}>
            {job?.seniority && (
              <View style={[styles.infoBadge, isWeb && web.tag]}>
                <Ionicons name="bar-chart-outline" size={12} color="#4F46E5" />
                <Text style={styles.infoBadgeText}>{SENIORITY_LABELS[job.seniority] ?? job.seniority}</Text>
              </View>
            )}
            {job?.jobType && (
              <View style={[styles.infoBadge, isWeb && web.tag]}>
                <Ionicons name="time-outline" size={12} color="#4F46E5" />
                <Text style={styles.infoBadgeText}>{JOB_TYPE_LABELS[job.jobType] ?? job.jobType}</Text>
              </View>
            )}
            {job?.city && (
              <View style={[styles.infoBadge, isWeb && web.tag]}>
                <Ionicons name="location-outline" size={12} color="#4F46E5" />
                <Text style={styles.infoBadgeText}>{getCityLabel(job.city)}</Text>
              </View>
            )}
          </View>
        </View>

        <View style={wide && web.columns}>
          <View style={wide && web.sidebar}>
            {/* ===== Trạng thái tuyển dụng ===== */}
            <View style={[styles.section, isWeb && web.section]}>
              <Text style={[styles.sectionTitle, isWeb && web.sectionTitle]}>Trạng thái tuyển dụng</Text>
              <StatusBadge job={job} />
              {isWeb && job.expired && (
                <Text style={web.expiryNote}>Đã quá hạn nộp hồ sơ. Chọn “Sửa tin” để gia hạn.</Text>
              )}
              {job && !job.deleted && (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.changeStatusBtn, isWeb && web.change, isWeb && busy && web.disabled]}
                  onPress={() => {
                    setStatusError('');
                    setStatusModalVisible(true);
                  }}
                  disabled={isWeb ? busy : statusUpdating}
                >
                  <Ionicons name="swap-horizontal" size={16} color="#4F46E5" />
                  <Text style={styles.changeStatusText}>Đổi trạng thái</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* ===== Ứng viên — mở danh sách người đã ứng tuyển vào job này =====
                Luôn hiện (kể cả job DRAFT/CLOSED — đã có đơn từ trước thì vẫn xem được).
                Số lượt hiển thị lấy từ job.applyCount (cache counter của BE). */}
            {job && (
              <View style={[styles.section, isWeb && web.section]}>
                <Text style={[styles.sectionTitle, isWeb && web.sectionTitle]}>Ứng viên</Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Xem ứng viên, ${job.applyCount} lượt ứng tuyển`}
                  disabled={isWeb && deleting}
                  style={[styles.applicantsBtn, isWeb && web.applicants]}
                  onPress={() => navigation.navigate('Applicants', { jobId })}
                  activeOpacity={0.7}
                >
                  <View style={styles.applicantsBtnLeft}>
                    <View style={styles.applicantsIconWrap}>
                      <Ionicons name="people-outline" size={20} color="#4F46E5" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.applicantsBtnTitle}>Xem ứng viên</Text>
                      <Text style={[styles.applicantsBtnSub, isWeb && web.secondary]}>
                        {job.applyCount > 0
                          ? `${job.applyCount} người đã ứng tuyển`
                          : 'Chưa có ai ứng tuyển'}
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
                </TouchableOpacity>
              </View>
            )}

            {/* ===== Thông tin chung ===== */}
            <View style={[styles.section, isWeb && web.section]}>
              <Text style={[styles.sectionTitle, isWeb && web.sectionTitle]}>Thông tin chung</Text>
              <View style={styles.infoGrid}>
                <InfoRow icon="cash-outline" label="Mức lương" value={salary} />
                <InfoRow icon="briefcase-outline" label="Số năm kinh nghiệm" value={job?.yearsOfExperience != null ? `${job.yearsOfExperience} năm` : 'Không yêu cầu'} />
                {!isWeb && <InfoRow icon="people-outline" label="Số lượt ứng tuyển" value={job ? `${job.applyCount} lượt` : ''} />}
                <InfoRow icon="calendar-outline" label="Ngày hết hạn" value={job?.expiryDate ? job.expiryDate.split('-').reverse().join('/') : ''} />
                <InfoRow icon="location-outline" label="Địa điểm" value={job?.location || 'Chưa cập nhật'} />
              </View>
            </View>

          </View>
          <View style={wide && web.body}>
            {/* ===== Mô tả công việc ===== */}
            <View style={[styles.section, isWeb && web.section]}>
              <Text style={[styles.sectionTitle, isWeb && web.sectionTitle]}>Mô tả công việc</Text>
              {job?.description ? (
                <Text style={[styles.paragraph, isWeb && web.paragraph]}>{job.description}</Text>
              ) : (
                <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có mô tả</Text>
              )}
            </View>

            {/* ===== Yêu cầu ===== */}
            <View style={[styles.section, isWeb && web.section]}>
              <Text style={[styles.sectionTitle, isWeb && web.sectionTitle]}>Yêu cầu ứng viên</Text>
              {job?.requirements ? (
                <Text style={[styles.paragraph, isWeb && web.paragraph]}>{job.requirements}</Text>
              ) : (
                <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có yêu cầu</Text>
              )}
            </View>

            {/* ===== Phúc lợi ===== */}
            <View style={[styles.section, isWeb && web.section]}>
              <Text style={[styles.sectionTitle, isWeb && web.sectionTitle]}>Phúc lợi</Text>
              {job?.benefits ? (
                <Text style={[styles.paragraph, isWeb && web.paragraph]}>{job.benefits}</Text>
              ) : (
                <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có thông tin phúc lợi</Text>
              )}
            </View>

            {/* ===== Kỹ năng ===== */}
            <View style={[styles.section, isWeb && web.section]}>
              <Text style={[styles.sectionTitle, isWeb && web.sectionTitle]}>Kỹ năng yêu cầu</Text>
              {job?.skillsRequired && job.skillsRequired.length > 0 ? (
                <View style={styles.chipsWrap}>
                  {job.skillsRequired.map((skill, index) => (
                    <View key={index} style={[styles.chip, isWeb && web.tag]}>
                      <Text style={styles.chipText}>{skill}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có kỹ năng yêu cầu</Text>
              )}
            </View>

            {/* ===== Danh mục ===== */}
            <View style={[styles.section, isWeb && web.section]}>
              <Text style={[styles.sectionTitle, isWeb && web.sectionTitle]}>Danh mục</Text>
              {job?.categoryNames && job.categoryNames.length > 0 ? (
                <View style={styles.chipsWrap}>
                  {job.categoryNames.map((cat, index) => (
                    <View key={index} style={[styles.chip, styles.chipCategory, isWeb && web.tag]}>
                      <Text style={[styles.chipText, styles.chipCategoryText]}>{cat}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa gắn danh mục</Text>
              )}
            </View>

          </View>
        </View>

        {/* ===== Slug — thông tin kỹ thuật ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={[styles.sectionTitle, isWeb && web.sectionTitle]}>Thông tin hệ thống</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="link-outline" label="Slug" value={job?.slug || 'Chưa có'} />
            <InfoRow icon="person-outline" label="Người tạo" value={job?.createdByName || 'Chưa cập nhật'} />
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ===== Modal đổi trạng thái ===== */}
      <Modal
        visible={statusModalVisible}
        transparent
        animationType={isWeb ? 'fade' : 'slide'}
        onRequestClose={() => { if (!isWeb || !statusUpdating) setStatusModalVisible(false); }}
      >
        <View style={[styles.modalOverlay, isWeb && web.overlay]}>
          <View style={[styles.modalContent, isWeb && web.dialog]}>
            <View style={styles.modalHeader}>
              <Text accessibilityRole="header" style={[styles.modalTitle, isWeb && web.shrink]}>Đổi trạng thái tuyển dụng</Text>
              <TouchableOpacity
                accessibilityRole="button" accessibilityLabel="Đóng"
                style={isWeb && web.close}
                onPress={() => setStatusModalVisible(false)}
                hitSlop={8}
                disabled={statusUpdating}
              >
                <Ionicons name="close" size={22} color="#6B7280" />
              </TouchableOpacity>
            </View>

            <OptionsContainer style={isWeb && web.options}>
              {/* 3 lựa chọn trạng thái — status hiện tại được đánh dấu */}
              {STATUS_OPTIONS.map((opt) => {
                const isCurrent = job?.status === opt.value;
                const isDisabled = statusUpdating;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    accessibilityRole="button" accessibilityState={{ selected: isCurrent, disabled: isDisabled }}
                    style={[styles.statusOption, isCurrent && styles.statusOptionCurrent]}
                    disabled={isDisabled}
                    onPress={() => handleChangeStatus(opt.value)}
                  >
                    <View style={[styles.statusDot, { backgroundColor: isCurrent ? opt.color : '#D1D5DB' }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.statusOptionLabel, { color: isCurrent ? opt.color : '#374151' }]}>
                        {opt.label}
                      </Text>
                      <Text style={[styles.statusOptionDesc, isWeb && web.secondary]}>{opt.desc}</Text>
                    </View>
                    {isCurrent ? (
                      <Ionicons name="checkmark-circle" size={22} color={opt.color} />
                    ) : (
                      <Ionicons name="chevron-forward" size={18} color="#D1D5DB" />
                    )}
                  </TouchableOpacity>
                );
              })}

              {isWeb && !!statusError && <Text accessibilityRole="alert" style={web.errorText}>{statusError}</Text>}
            </OptionsContainer>
            {/* Spinner khi đang lưu */}
            {statusUpdating && (
              <ActivityIndicator style={styles.modalSpinner} color="#4F46E5" />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ============================================================
//  HELPER COMPONENTS
// ============================================================

/** Header chung — nút back + title + nút sửa (bút chì) + nút xoá (thùng rác) */
function Header({
  navigation,
  onEdit,
  onDelete,
  deleting,
  actionsEnabled,
  onRefresh,
  refreshing,
}: {
  navigation: JobDetailNav;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
  actionsEnabled: boolean;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <View style={[styles.header, isWeb && web.header]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại"
        onPress={() => navigation.goBack()} style={isWeb ? web.button : styles.backButton}>
        <Ionicons name="arrow-back" size={24} color={isWeb ? '#475569' : '#fff'} />
      </TouchableOpacity>
      <Text accessibilityRole="header" style={[styles.headerTitle, isWeb && web.heading]}>Chi tiết tin tuyển dụng</Text>
      {/* Nhóm nút bên phải: xoá + sửa */}
      <View style={[styles.headerActions, isWeb && web.actions]}>
        {isWeb && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Làm mới tin tuyển dụng"
            disabled={!actionsEnabled} style={[web.button, !actionsEnabled && web.disabled]} onPress={onRefresh}>
            {refreshing ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={19} color="#4F46E5" />}
          </TouchableOpacity>
        )}
        {/* Nút thùng rác → xoá job (có hộp thoại xác nhận) */}
        <TouchableOpacity
          accessibilityRole="button" accessibilityLabel="Xoá tin"
          style={isWeb ? [web.button, !actionsEnabled && web.disabled] : styles.headerActionBtn}
          onPress={onDelete}
          disabled={deleting || !actionsEnabled}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          {deleting ? (
            <ActivityIndicator size="small" color={isWeb ? '#BE123C' : '#fff'} />
          ) : (
            <Ionicons name="trash-outline" size={22} color={isWeb ? '#BE123C' : actionsEnabled ? '#fff' : '#C7D2FE'} />
          )}
          {isWeb && <Text style={web.deleteLabel}>Xoá tin</Text>}
        </TouchableOpacity>
        {/* Nút bút chì → mở JobFormScreen (chế độ sửa) */}
        <TouchableOpacity
          accessibilityRole="button" accessibilityLabel="Sửa tin"
          disabled={isWeb && !actionsEnabled}
          style={isWeb ? [web.button, web.primary, !actionsEnabled && web.disabled] : styles.headerActionBtn}
          onPress={onEdit}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="create-outline" size={isWeb ? 19 : 24} color="#fff" />
          {isWeb && <Text style={web.editLabel}>Sửa tin</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

function InfoRow({ icon, label, value }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
}) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={18} color="#6B7280" style={styles.infoIcon} />
      <View style={styles.infoContent}>
        <Text style={[styles.infoLabel, isWeb && web.secondary]}>{label}</Text>
        <Text style={[styles.infoValue, isWeb && web.value]} numberOfLines={isWeb ? undefined : 1}>{value}</Text>
      </View>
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
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerActionBtn: {
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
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

  // Job header
  jobHeader: {
    backgroundColor: '#fff',
    padding: 20,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  jobTitle: { fontSize: 20, fontWeight: '700', color: '#111827', flex: 1 },
  companyName: { fontSize: 14, color: '#6B7280', marginTop: 6 },
  badgeRow: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  infoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  infoBadgeText: { fontSize: 12, color: '#4F46E5', fontWeight: '600' },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeText: { fontSize: 11, fontWeight: '700' },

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
  paragraph: { fontSize: 14, color: '#6B7280', lineHeight: 22 },
  emptyPlaceholder: { fontSize: 14, color: '#D1D5DB', fontStyle: 'italic' },

  // Info grid
  infoGrid: { gap: 12 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start' },
  infoIcon: { marginTop: 2, width: 24 },
  infoContent: { flex: 1, marginLeft: 4 },
  infoLabel: { fontSize: 12, color: '#9CA3AF', marginBottom: 2 },
  infoValue: { fontSize: 14, color: '#374151' },

  // Chips
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  chipText: { fontSize: 13, color: '#4F46E5', fontWeight: '500' },
  chipCategory: { backgroundColor: '#F3F4F6' },
  chipCategoryText: { color: '#6B7280' },

  // Trạng thái tuyển dụng
  changeStatusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    backgroundColor: '#EEF2FF',
    paddingVertical: 10,
    borderRadius: 10,
  },
  changeStatusText: { fontSize: 14, color: '#4F46E5', fontWeight: '600' },

  // Nút Xem ứng viên
  applicantsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#EEF2FF',
  },
  applicantsBtnLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  applicantsIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  applicantsBtnTitle: { fontSize: 15, fontWeight: '600', color: '#111827' },
  applicantsBtnSub: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },

  // Modal đổi trạng thái
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 16,
    paddingBottom: 32,
    paddingHorizontal: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#111827' },
  statusOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginTop: 10,
    backgroundColor: '#F9FAFB',
  },
  statusOptionCurrent: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusOptionLabel: { fontSize: 15, fontWeight: '600' },
  statusOptionDesc: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },
  modalSpinner: { marginTop: 16 },
});

const web = StyleSheet.create({
  placeholderHeader: { paddingHorizontal: 16 },
  page: { backgroundColor: '#F6F8FC' },
  content: { width: '100%', alignSelf: 'center', maxWidth: webLayout.form, paddingHorizontal: webLayout.gutter },
  compact: { paddingHorizontal: 12 },
  header: {
    width: '100%', alignSelf: 'center', maxWidth: webLayout.form, flexWrap: 'wrap',
    backgroundColor: 'transparent', paddingHorizontal: 0, paddingTop: 24, paddingBottom: 18, gap: 12,
  },
  heading: { color: '#17223B', fontSize: 23, lineHeight: 30, flexGrow: 1, flexShrink: 1, flexBasis: 220 },
  actions: { flexWrap: 'wrap', gap: 8, maxWidth: '100%' },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 44, minHeight: 44,
    paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: '#DCE2EF', backgroundColor: '#fff',
  },
  primary: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
  buttonText: { fontWeight: '600', color: '#4338CA' },
  deleteLabel: { fontWeight: '600', color: '#BE123C' },
  editLabel: { fontWeight: '600', color: '#fff' },
  disabled: { opacity: 0.5 },
  overview: {
    padding: 24, borderRadius: 18, borderWidth: 1, borderColor: '#E0E5F5',
    shadowOpacity: 0, elevation: 0, backgroundColor: '#fff',
  },
  wrap: { flexWrap: 'wrap' },
  title: { color: '#17223B', fontSize: 28, lineHeight: 36, minWidth: 0 },
  smallTitle: { fontSize: 22, lineHeight: 29 },
  tag: { maxWidth: '100%' },
  columns: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 20 },
  sidebar: { width: '34%', minWidth: 320 },
  body: { flex: 1, minWidth: 0 },
  section: {
    marginHorizontal: 0, marginTop: 16, padding: 20, borderWidth: 1, borderColor: '#E4E9F2',
    shadowOpacity: 0, elevation: 0, borderRadius: 16,
  },
  sectionTitle: { fontSize: 17, lineHeight: 24, color: '#17223B' },
  paragraph: { color: '#3F4C63', fontSize: webLayout.bodySize, lineHeight: 26 },
  secondary: { fontSize: 13, color: '#58677E', lineHeight: 20 },
  value: { fontSize: 15, lineHeight: 22, color: '#24324A' },
  expiryNote: { color: '#9F1239', lineHeight: 21, marginTop: 10 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6 },
  badgeText: { fontSize: 13, color: '#24324A' },
  change: { minHeight: 44 },
  applicants: { backgroundColor: '#F5F6FF', borderColor: '#DDE3FD' },
  error: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center',
    padding: 14, backgroundColor: '#FFF1F2', borderRadius: 12, marginBottom: 16,
  },
  errorText: { flexShrink: 1, color: '#B91C1C', fontSize: 14, lineHeight: 21, paddingVertical: 8 },
  overlay: { justifyContent: 'center', alignItems: 'center', padding: 16, backgroundColor: 'rgba(15,23,42,0.48)' },
  dialog: { width: '100%', maxWidth: 480, maxHeight: '100%', borderRadius: 20, paddingBottom: 20 },
  options: { flexGrow: 0, flexShrink: 1 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
});
