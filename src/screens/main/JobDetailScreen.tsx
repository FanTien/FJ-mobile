import { Alert } from '@/utils/feedback';
// =====================================================================
// JobDetailScreen — Xem chi tiết job (dành cho COMPANY chủ sở hữu)
// =====================================================================
// Màn hình xem chi tiết 1 job của công ty mình, mở từ JobManageScreen
// (tap vào job card). Chỉ COMPANY chủ sở hữu mới truy cập được.

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Modal,
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, JobResponse } from '@/types';
import { getMyJobDetail, deleteJob, updateJobStatus } from '@/services/jobService';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';
import { formatSalary, salaryRange } from '@/utils/format';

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
    <View style={[styles.badge, { backgroundColor: meta.bg }]}>
      <Text style={[styles.badgeText, { color: meta.text }]}>{meta.label}</Text>
    </View>
  );
}

export default function JobDetailScreen() {
  const navigation = useNavigation<JobDetailNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'JobDetail'>>();
  const { jobId } = route.params;

  const [job, setJob] = useState<JobResponse | null>(null);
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
    if (!job || job.status === newStatus) {
      setStatusModalVisible(false);
      return;
    }
    setStatusUpdating(true);
    try {
      const updated = await updateJobStatus(jobId, newStatus);
      setJob(updated);           // Cập nhật ngay trên màn hình (badge đổi màu)
      setStatusModalVisible(false);
      // ⚠️ Ghi chú: list "Quản lý tin tuyển dụng" (GET /api/v1/jobs/company/{id})
      // chỉ trả ACTIVE/EXPIRED → khi đổi sang DRAFT/CLOSED, job sẽ KHÔNG còn
      // xuất hiện trong list đó. Cảnh báo trước để user khỏi ngạc nhiên.
      const hiddenFromList = newStatus === 'DRAFT' || newStatus === 'CLOSED';
      Alert.alert(
        'Thành công',
        hiddenFromList
          ? 'Đã cập nhật trạng thái. Job sẽ không còn hiển thị trong danh sách quản lý.'
          : 'Đã cập nhật trạng thái tin tuyển dụng.',
      );
    } catch (err: any) {
      Alert.alert('Lỗi', err.response?.data?.message || 'Không thể cập nhật trạng thái');
    } finally {
      setStatusUpdating(false);
    }
  }, [job, jobId]);

  // ---- Xoá job (soft delete) — hiện xác nhận trước khi gọi API ----
  const confirmDelete = useCallback(() => {
    if (!job || job.deleted) return;
    Alert.alert(
      'Xoá tin tuyển dụng',
      `Bạn có chắc muốn xoá "${job.title}"? \n\nJob sẽ chuyển sang trạng thái đã xoá và không còn hiển thị với ứng viên.`,
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Xoá',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteJob(jobId);
              // Quay về JobManage — màn hình đó dùng useFocusEffect nên tự refetch
              // → job đã xoá biến mất khỏi list ngay lập tức.
              navigation.goBack();
            } catch (err: any) {
              Alert.alert('Lỗi', err.response?.data?.message || 'Không thể xoá tin tuyển dụng');
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  }, [job, jobId, navigation]);

  const fetchJob = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const data = await getMyJobDetail(jobId);
      setJob(data);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Không thể tải thông tin job');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [jobId]);

  // useFocusEffect: refetch khi quay về màn hình này (sau khi sửa job chẳng hạn).
  useFocusEffect(
    React.useCallback(() => {
      fetchJob();
    }, [fetchJob]),
  );

  // Loading
  if (loading && !job) {
    return (
      <View style={styles.container}>
        <Header navigation={navigation} onEdit={openEdit} onDelete={confirmDelete} deleting={deleting} canDelete={false} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // Error
  if (error && !job) {
    return (
      <View style={styles.container}>
        <Header navigation={navigation} onEdit={openEdit} onDelete={confirmDelete} deleting={deleting} canDelete={false} />
        <View style={styles.loadingContainer}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchJob()}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Header navigation={navigation} onEdit={openEdit} onDelete={confirmDelete} deleting={deleting} canDelete={job != null && !job.deleted} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchJob(true)} />
        }
      >
        {/* ===== Header job: title + status ===== */}
        <View style={styles.jobHeader}>
          <View style={styles.titleRow}>
            <Text style={styles.jobTitle}>{job?.title}</Text>
            {job ? <StatusBadge job={job} /> : null}
          </View>
          <Text style={styles.companyName}>{job?.companyName}</Text>

          {/* Các badge thông tin nhanh */}
          <View style={styles.badgeRow}>
            {job?.seniority && (
              <View style={styles.infoBadge}>
                <Ionicons name="bar-chart-outline" size={12} color="#4F46E5" />
                <Text style={styles.infoBadgeText}>{SENIORITY_LABELS[job.seniority] ?? job.seniority}</Text>
              </View>
            )}
            {job?.jobType && (
              <View style={styles.infoBadge}>
                <Ionicons name="time-outline" size={12} color="#4F46E5" />
                <Text style={styles.infoBadgeText}>{JOB_TYPE_LABELS[job.jobType] ?? job.jobType}</Text>
              </View>
            )}
            {job?.city && (
              <View style={styles.infoBadge}>
                <Ionicons name="location-outline" size={12} color="#4F46E5" />
                <Text style={styles.infoBadgeText}>{getCityLabel(job.city)}</Text>
              </View>
            )}
          </View>
        </View>

        {/* ===== Trạng thái tuyển dụng ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Trạng thái tuyển dụng</Text>
          {job ? <StatusBadge job={job} /> : null}
          {job && !job.deleted && (
            <TouchableOpacity
              style={styles.changeStatusBtn}
              onPress={() => setStatusModalVisible(true)}
              disabled={statusUpdating}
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
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Ứng viên</Text>
            <TouchableOpacity
              style={styles.applicantsBtn}
              onPress={() => navigation.navigate('Applicants', { jobId })}
              activeOpacity={0.7}
            >
              <View style={styles.applicantsBtnLeft}>
                <View style={styles.applicantsIconWrap}>
                  <Ionicons name="people-outline" size={20} color="#4F46E5" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.applicantsBtnTitle}>Xem ứng viên</Text>
                  <Text style={styles.applicantsBtnSub}>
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
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Thông tin chung</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="cash-outline" label="Mức lương" value={salaryRange(job)} />
            <InfoRow icon="briefcase-outline" label="Số năm kinh nghiệm" value={job?.yearsOfExperience != null ? `${job.yearsOfExperience} năm` : 'Không yêu cầu'} />
            <InfoRow icon="people-outline" label="Số lượt ứng tuyển" value={job ? `${job.applyCount} lượt` : ''} />
            <InfoRow icon="calendar-outline" label="Ngày hết hạn" value={job?.expiryDate ? job.expiryDate.split('-').reverse().join('/') : ''} />
            <InfoRow icon="location-outline" label="Địa điểm" value={job?.location || 'Chưa cập nhật'} />
          </View>
        </View>

        {/* ===== Mô tả công việc ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Mô tả công việc</Text>
          {job?.description ? (
            <Text style={styles.paragraph}>{job.description}</Text>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có mô tả</Text>
          )}
        </View>

        {/* ===== Yêu cầu ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Yêu cầu ứng viên</Text>
          {job?.requirements ? (
            <Text style={styles.paragraph}>{job.requirements}</Text>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có yêu cầu</Text>
          )}
        </View>

        {/* ===== Phúc lợi ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Phúc lợi</Text>
          {job?.benefits ? (
            <Text style={styles.paragraph}>{job.benefits}</Text>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có thông tin phúc lợi</Text>
          )}
        </View>

        {/* ===== Kỹ năng ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Kỹ năng yêu cầu</Text>
          {job?.skillsRequired && job.skillsRequired.length > 0 ? (
            <View style={styles.chipsWrap}>
              {job.skillsRequired.map((skill, index) => (
                <View key={index} style={styles.chip}>
                  <Text style={styles.chipText}>{skill}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa có kỹ năng yêu cầu</Text>
          )}
        </View>

        {/* ===== Danh mục ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Danh mục</Text>
          {job?.categoryNames && job.categoryNames.length > 0 ? (
            <View style={styles.chipsWrap}>
              {job.categoryNames.map((cat, index) => (
                <View key={index} style={[styles.chip, styles.chipCategory]}>
                  <Text style={[styles.chipText, styles.chipCategoryText]}>{cat}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyPlaceholder}>Chưa gắn danh mục</Text>
          )}
        </View>

        {/* ===== Slug — thông tin kỹ thuật ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Thông tin hệ thống</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="link-outline" label="Slug" value={job?.slug || 'Chưa có'} />
            <InfoRow icon="person-outline" label="Người tạo" value={job?.createdByName || 'Chưa cập nhật'} />
          </View>
        </View>

        {/* Bottom spacing */}
        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ===== Modal đổi trạng thái ===== */}
      <Modal
        visible={statusModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setStatusModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Đổi trạng thái tuyển dụng</Text>
              <TouchableOpacity
                onPress={() => setStatusModalVisible(false)}
                hitSlop={8}
                disabled={statusUpdating}
              >
                <Ionicons name="close" size={22} color="#6B7280" />
              </TouchableOpacity>
            </View>

            {/* 3 lựa chọn trạng thái — status hiện tại được đánh dấu */}
            {STATUS_OPTIONS.map((opt) => {
              const isCurrent = job?.status === opt.value;
              const isDisabled = statusUpdating;
              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[styles.statusOption, isCurrent && styles.statusOptionCurrent]}
                  disabled={isDisabled}
                  onPress={() => handleChangeStatus(opt.value)}
                >
                  <View style={[styles.statusDot, { backgroundColor: isCurrent ? opt.color : '#D1D5DB' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.statusOptionLabel, { color: isCurrent ? opt.color : '#374151' }]}>
                      {opt.label}
                    </Text>
                    <Text style={styles.statusOptionDesc}>{opt.desc}</Text>
                  </View>
                  {isCurrent ? (
                    <Ionicons name="checkmark-circle" size={22} color={opt.color} />
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color="#D1D5DB" />
                  )}
                </TouchableOpacity>
              );
            })}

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
  canDelete,
}: {
  navigation: JobDetailNav;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
  canDelete: boolean;
}) {
  return (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
        <Ionicons name="arrow-back" size={24} color="#fff" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Chi tiết tin tuyển dụng</Text>
      {/* Nhóm nút bên phải: xoá + sửa */}
      <View style={styles.headerActions}>
        {/* Nút thùng rác → xoá job (có hộp thoại xác nhận) */}
        <TouchableOpacity
          style={styles.headerActionBtn}
          onPress={onDelete}
          disabled={deleting || !canDelete}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          {deleting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Ionicons name="trash-outline" size={22} color={canDelete ? '#fff' : '#C7D2FE'} />
          )}
        </TouchableOpacity>
        {/* Nút bút chì → mở JobFormScreen (chế độ sửa) */}
        <TouchableOpacity
          style={styles.headerActionBtn}
          onPress={onEdit}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="create-outline" size={24} color="#fff" />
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
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue} numberOfLines={1}>{value}</Text>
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
