import { Alert } from '@/utils/feedback';
// =====================================================================
// JobDetailUserScreen — Xem chi tiết job (dành cho USER — public)
// =====================================================================
// Màn hình xem chi tiết 1 job khi tìm kiếm việc làm, mở từ SearchScreen
// (tap vào job card). Bất kỳ ai cũng truy cập được — KHÔNG cần đăng nhập.
//
// 📡 API dùng: GET /api/v1/jobs/{id} (public)
//   - Chỉ trả job ACTIVE / EXPIRED, chưa bị xoá mềm
//   - DRAFT / CLOSED → BE trả JOB_NOT_FOUND
//
// ⚠️ KHÁC VỚI JobDetailScreen (COMPANY):
//   - Bản COMPANY dùng GET /api/v1/jobs/{id}/owner → xem được DRAFT/CLOSED
//     của chính mình + có nút Sửa/Xoá/Đổi trạng thái
//   - Bản USER này chỉ XEM — không có quyền quản lý job

import React, { useState, useCallback, useEffect, useRef } from 'react';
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
import type { RootStackParamList, JobResponse, ApplicationStatusResponse } from '@/types';
import { getJobById } from '@/services/jobService';
import { getSaveStatus, saveJob, unsaveJob } from '@/services/savedJobService';
import { getApplicationStatus, cancelApplication } from '@/services/applicationService';
import { scanCv } from '@/services/atsService';
import { storage } from '@/services/storage';
import { getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';
import { formatSalary, salaryRange } from '@/utils/format';
import { downloadToDevice } from '@/utils/download';
import { openCv } from '@/utils/download';
import * as DocumentPicker from 'expo-document-picker';
import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

type JobDetailUserNav = NativeStackNavigationProp<RootStackParamList, 'JobDetailUser'>;

// Nhãn + màu cho trạng thái job mà USER thấy (chỉ ACTIVE/EXPIRED hiển thị)
const STATUS_META: Record<string, { label: string; bg: string; text: string }> = {
  ACTIVE: { label: 'Đang tuyển', bg: '#D1FAE5', text: '#059669' },
  EXPIRED: { label: 'Hết hạn', bg: '#FEE2E2', text: '#DC2626' },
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

// Nhãn trạng thái đơn ứng tuyển (khớp ApplicationStatus BE) — dùng cho nút "Đã ứng tuyển"
const APPLY_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Chờ duyệt', REVIEWING: 'Đang xem xét', SHORTLISTED: 'Lọt danh sách',
  ACCEPTED: 'Đã nhận', REJECTED: 'Đã từ chối', CANCELLED: 'Đã huỷ',
};

export default function JobDetailUserScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'JobDetailUser'>>();
  const { jobId } = route.params;
  return <JobDetailContent key={jobId} jobId={jobId} />;
}

function JobDetailContent({ jobId }: { jobId: number }) {
  const navigation = useNavigation<JobDetailUserNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const request = useRef(0);

  const [job, setJob] = useState<JobResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // ---- Trạng thái LƯU JOB ----
  // isEmployee: role hiện tại có phải USER (người tìm việc) không?
  //   → Chỉ USER mới được save/unsave (BE @PreAuthorize hasRole('USER')),
  //     COMPANY nhìn nút sẽ bị 403 → phải ẩn nút.
  // isSaved: job này đã được lưu chưa (query từ GET .../status)
  // saving: đang gọi API → khoá nút (tránh bấm liên tục)
  const [isEmployee, setIsEmployee] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveReady, setSaveReady] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [failedLogo, setFailedLogo] = useState<string | null>(null);

  // ---- Trạng thái ỨNG TUYỂN ----
  // applyStatus: user đã apply job này chưa (query từ GET /api/v1/applications/jobs/{id}/status)
  //   - null → chưa load xong (coi như chưa apply, không chặn UI)
  //   - isApplied=true + status PENDING → hiện nút "Huỷ ứng tuyển"
  //     (chỉ đơn PENDING mới huỷ được — BE chặn APPLICATION_CANNOT_CANCEL
  //      nếu đơn đã REVIEWING/SHORTLISTED/ACCEPTED/REJECTED)
  //   - isApplied=true + status khác → hiện dải "Đã ứng tuyển · <status>" (disabled)
  //   - isApplied=false → hiện nút "Ứng tuyển ngay"
  const [applyStatus, setApplyStatus] = useState<ApplicationStatusResponse | null>(null);
  const [applicationError, setApplicationError] = useState(false);
  // cancelling: đang gọi API huỷ đơn → khoá nút, tránh bấm liên tục
  const [cancelling, setCancelling] = useState(false);
  // downloading: đang tải CV về máy → hiện spinner trên nút Tải xuống
  const [downloading, setDownloading] = useState(false);
  // ---- Trạng thái ATS ----
  // atsScanning: đang gọi API chấm CV → khoá nút, hiện spinner
  const [atsScanning, setAtsScanning] = useState(false);

  const fetchJob = useCallback(async (isRefresh = false) => {
    const id = ++request.current;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const data = await getJobById(jobId);
      if (isWeb && id !== request.current) return;
      setJob(data);
    } catch (err: any) {
      if (isWeb && id !== request.current) return;
      if (isWeb && [401, 403, 404].includes(err.response?.status)) setJob(null);
      setError(err.response?.data?.message || 'Không thể tải thông tin job');
    } finally {
      if (!isWeb || id === request.current) { setLoading(false); setRefreshing(false); }
    }
  }, [jobId]);

  // useFocusEffect: refetch khi quay về màn hình này
  useFocusEffect(
    React.useCallback(() => {
      fetchJob();
      return () => { if (isWeb) request.current += 1; };
    }, [fetchJob]),
  );

  // Kiểm tra role 1 lần khi mở màn hình — quyết định có hiện nút Lưu không
  useEffect(() => {
    storage.getUser().then((u) => {
      // Role lưu trong storage là RoleEnum ('USER'/'COMPANY') — KHÔNG có tiền tố ROLE_
      setIsEmployee(u?.roles?.[0]?.name === 'USER');
    });
  }, []);

  // Khi role là USER và đã có job → query trạng thái đã lưu chưa
  useEffect(() => {
    if (!isEmployee || !job) return;
    let active = true;
    if (isWeb) { setSaveReady(false); setSaveError(false); }
    getSaveStatus(jobId)
      .then((s) => {
        if (!active) return;
        setIsSaved(s.isSaved);
        setSaveReady(true);
      })
      .catch(() => {
        if (active) setSaveError(true);
      });
    return () => { active = false; };
  }, [isEmployee, job, jobId]);

  // Khi role là USER và đã có job → query trạng thái đã ứng tuyển chưa
  useEffect(() => {
    if (!isEmployee || !job) {
      setApplyStatus(null);
      return;
    }
    let active = true;
    if (isWeb) { setApplyStatus(null); setApplicationError(false); }
    getApplicationStatus(jobId)
      .then((value) => { if (!isWeb || active) setApplyStatus(value); })
      .catch(() => {
        if (isWeb && active) setApplicationError(true);
        // Lỗi query status → mặc định coi như chưa apply (không chặn UI)
      });
    return () => { active = false; };
  }, [isEmployee, job, jobId]);

  /**
   * handleCancelApplication — Huỷ ứng tuyển (chỉ khi đơn còn PENDING).
   *
   * - Bắt buộc xác nhận qua Alert (hành động phá huỷ, không undo được)
   * - Gọi POST /api/v1/applications/{id}/cancel → BE xoá hẳn đơn + giảm apply_count
   * - Thành công → setApplyStatus(null) → footer đổi lại thành "Ứng tuyển ngay"
   * - BE chặn huỷ nếu đơn không còn PENDING (APPLICATION_CANNOT_CANCEL) —
   *   nút này chỉ hiện khi PENDING nên hiếm xảy ra, nhưng vẫn bắt lỗi để an toàn.
   */
  const handleCancelApplication = () => {
    // Capture id vào biến ngay khi bấm — tránh dùng non-null assertion (!)
    // trong closure async (applyStatus có thể được re-create giữa chừng).
    const appId = applyStatus?.applicationId;
    if (!applyStatus?.isApplied || !appId || cancelling) return;

    Alert.alert('Huỷ ứng tuyển', 'Bạn có chắc muốn huỷ đơn ứng tuyển này?', [
      { text: 'Không', style: 'cancel' },
      {
        text: 'Huỷ đơn',
        style: 'destructive',
        onPress: async () => {
          setCancelling(true);
          try {
            await cancelApplication(appId);
            // Đơn đã bị xoá hẳn → coi như chưa apply → footer hiện "Ứng tuyển ngay"
            setApplyStatus(null);
            if (isWeb) fetchJob(true);
          } catch (err: any) {
            Alert.alert('Không thể huỷ', err.response?.data?.message || err.message || 'Đã có lỗi xảy ra, vui lòng thử lại');
          } finally {
            setCancelling(false);
          }
        },
      },
    ]);
  };

  /**
   * handleViewCv — Mở CV trong in-app browser (exp-web-browser).
   * Không cần tải về — xem nhanh trực tiếp từ link Cloudinary.
   */
  const handleViewCv = async () => {
    const cvUrl = applyStatus?.cvUrl;
    if (!cvUrl) return;
    try {
      await openCv(cvUrl);
    } catch {
      Alert.alert('Lỗi', 'Không thể mở CV, vui lòng thử lại');
    }
  };

  /**
   * handleDownloadCv — Tải CV về máy ngay trong app.
   * Gom logic vào utils/download.ts (downloadToDevice) — dùng chung
   * với ApplicantDetailScreen (COMPANY tải CV ứng viên).
   */
  const handleDownloadCv = async () => {
    const cvUrl = applyStatus?.cvUrl;
    if (!cvUrl || downloading) return;
    setDownloading(true);
    try {
      await downloadToDevice(cvUrl, `CV_${jobId}.pdf`);
    } finally {
      setDownloading(false);
    }
  };

  /**
   * handleToggleSave — Lưu / bỏ lưu job (optimistic update).
   *
   * Optimistic: đổi UI ngay lập tức (nhanh, mượt), gọi API sau;
   * nếu API fail → revert lại trạng thái cũ + báo lỗi.
   */
  const handleToggleSave = async () => {
    if (!isEmployee || saving || (isWeb && !saveReady)) return;

    const prev = isSaved;
    setSaving(true);
    setIsSaved(!prev); // optimistic

    try {
      if (prev) {
        await unsaveJob(jobId);
      } else {
        await saveJob(jobId);
      }
    } catch (err: any) {
      setIsSaved(prev); // revert
      Alert.alert('Không thể cập nhật', err.response?.data?.message || err.message || 'Đã có lỗi xảy ra, vui lòng thử lại');
    } finally {
      setSaving(false);
    }
  };

  /**
   * handleAtsScan — Chấm CV bằng AI (ATS).
   * Cho phép USER test CV của mình so với JD của job này trước khi nộp.
   * Chọn file PDF/DOCX → gọi API → navigate sang AtsResultScreen.
   */
  const handleAtsScan = async () => {
    if (atsScanning || !job) return;

    try {
      const pickResult = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
        copyToCacheDirectory: true,
      });

      if (pickResult.canceled || !pickResult.assets?.[0]) return;

      const file = pickResult.assets[0];

      setAtsScanning(true);
      const result = await scanCv(
        {
          uri: file.uri,
          file: file.file,
          name: file.name,
          type: file.mimeType || 'application/pdf',
        },
        job.id,
      );

      navigation.navigate('AtsResult', { result, jobId: job.id });
    } catch (err: any) {
      const message =
        err.response?.data?.message || err.message || 'Đã có lỗi xảy ra, vui lòng thử lại';
      Alert.alert('Lỗi chấm CV', message);
    } finally {
      setAtsScanning(false);
    }
  };

  // Loading
  if (loading && !job) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        <Header navigation={navigation} onRefresh={() => fetchJob(true)} busy={loading || refreshing} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // Error
  if (error && !job) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        <Header navigation={navigation} onRefresh={() => fetchJob(true)} busy={loading || refreshing} />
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

  // Badge trạng thái (USER chỉ thấy Đang tuyển / Hết hạn)
  const statusMeta = STATUS_META[job?.status ?? ''] ?? { label: job?.status ?? '', bg: '#F3F4F6', text: '#6B7280' };

  return (
    <View style={[styles.container, isWeb && web.page]}>
      <Header navigation={navigation} onRefresh={() => fetchJob(true)} busy={loading || refreshing} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.content]}
        showsVerticalScrollIndicator={isWeb}
        refreshControl={isWeb ? undefined : (
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchJob(true)} />
        )}
      >
        {isWeb && error && <Text accessibilityRole="alert" style={web.error}>{error} — Đang hiển thị dữ liệu tải lần trước.</Text>}
        {/* ===== Header job: logo công ty + title + status ===== */}
        <View style={[styles.jobHeader, isWeb && web.overview]}>
          <View style={[styles.titleRow, isWeb && web.wrap]}>
            {/* Logo công ty — ảnh thật nếu có, ngược lại ô chữ cái đầu */}
            {job?.companyLogoUrl && failedLogo !== job.companyLogoUrl ? (
              <Image source={{ uri: job.companyLogoUrl }} style={styles.logoImage}
                onError={() => setFailedLogo(job.companyLogoUrl)} />
            ) : (
              <View style={styles.logoWrap}>
                <Text style={styles.logoText} numberOfLines={1}>
                  {job?.companyName?.[0] ?? '?'}
                </Text>
              </View>
            )}
            <View style={styles.titleInfo}>
              <Text accessibilityRole="header" style={[styles.jobTitle, isWeb && web.jobTitle]}>{job?.title}</Text>
              <Text style={styles.companyName}>{job?.companyName}</Text>
            </View>

            {/* Nút Lưu tin — chỉ hiện cho role USER.
                Đã lưu → nền indigo + icon bookmark đậm + "Đã lưu"
                Chưa lưu → nền nhạt + icon outline + "Lưu tin" */}
            {isEmployee && (
              <TouchableOpacity
                style={[styles.saveButton, isSaved && styles.saveButtonActive]}
                onPress={handleToggleSave}
                accessibilityRole="button"
                disabled={saving || (isWeb && !saveReady)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={isSaved ? 'bookmark' : 'bookmark-outline'}
                  size={18}
                  color={isSaved ? '#fff' : '#4F46E5'}
                />
                <Text style={[styles.saveButtonText, isSaved && styles.saveButtonTextActive]}>
                  {isWeb && !saveReady ? (saveError ? 'Chưa tải được' : 'Đang kiểm tra…') : isSaved ? 'Đã lưu' : 'Lưu tin'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {isWeb && saveError && (
            <TouchableOpacity accessibilityRole="button" onPress={() => fetchJob(true)}>
              <Text style={web.errorText}>Chưa kiểm tra được tin đã lưu. Bấm để thử lại.</Text>
            </TouchableOpacity>
          )}
          {/* Badge trạng thái + các badge thông tin nhanh */}
          <View style={styles.badgeRow}>
            <View style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}>
              <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>{statusMeta.label}</Text>
            </View>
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

        <View style={wide && web.columns}>
        <View style={wide && web.side}>
        {/* ===== Card công ty tuyển dụng — tap sang màn chi tiết công ty =====
            Hiển thị logo + tên + follower nhanh từ dữ liệu job đã có (không cần
            gọi thêm API). Tap → CompanyDetailUserScreen (GET /companies/{id}
            + jobs + review — public, ai cũng xem được). */}
        {job && (
          <TouchableOpacity
            style={[styles.companyCard, isWeb && web.companyCard]}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('CompanyDetailUser', { companyId: job.companyId })}
          >
            {/* Logo công ty */}
            {job.companyLogoUrl && failedLogo !== job.companyLogoUrl ? (
              <Image source={{ uri: job.companyLogoUrl }} style={styles.companyCardLogo}
                onError={() => setFailedLogo(job.companyLogoUrl)} />
            ) : (
              <View style={styles.companyCardLogoWrap}>
                <Text style={styles.companyCardLogoText} numberOfLines={1}>
                  {job.companyName?.[0] ?? '?'}
                </Text>
              </View>
            )}

            <View style={styles.companyCardInfo}>
              <Text style={styles.companyCardLabel}>Công ty tuyển dụng</Text>
              <Text style={styles.companyCardName} numberOfLines={isWeb ? undefined : 1}>{job.companyName}</Text>
            </View>

            {/* Chevron sang phải → gợi ý có thể bấm */}
            <View style={[styles.companyCardArrow, isWeb && web.wrap]}>
              <Text style={styles.companyCardArrowText}>Xem công ty</Text>
              <Ionicons name="chevron-forward" size={18} color="#4F46E5" />
            </View>
          </TouchableOpacity>
        )}

        {/* ===== Nút Test ATS — chỉ hiện cho role USER =====
            Cho phép user test CV của mình so với JD trước khi nộp.
            Nút nằm riêng giữa card công ty và thông tin chung. */}
        {isEmployee && job && (
          <View style={[styles.atsSection, isWeb && web.ats]}>
            <TouchableOpacity
              style={styles.atsButton}
              onPress={handleAtsScan}
              disabled={atsScanning || !job}
              activeOpacity={0.7}
            >
              {atsScanning ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Ionicons name="analytics" size={20} color="#fff" />
                  <View style={styles.atsButtonTextWrap}>
                    <Text style={styles.atsButtonText}>Test CV với AI</Text>
                    <Text style={styles.atsButtonSubtext}>
                      Chấm CV của bạn so với JD này
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.7)" />
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* ===== Thông tin chung ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Thông tin chung</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="cash-outline" label="Mức lương" value={salaryRange(job)} />
            <InfoRow icon="briefcase-outline" label="Số năm kinh nghiệm" value={job?.yearsOfExperience != null ? `${job.yearsOfExperience} năm` : 'Không yêu cầu'} />
            <InfoRow icon="people-outline" label="Số lượt ứng tuyển" value={job ? `${job.applyCount} lượt` : ''} />
            <InfoRow icon="calendar-outline" label="Ngày hết hạn" value={job?.expiryDate ? job.expiryDate.split('-').reverse().join('/') : ''} />
            <InfoRow icon="location-outline" label="Địa điểm" value={job?.location || 'Chưa cập nhật'} />
          </View>
        </View>

        </View>
        <View style={wide && web.main}>
        {/* ===== Mô tả công việc ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Mô tả công việc</Text>
          {job?.description ? (
            <Text style={[styles.paragraph, isWeb && web.paragraph]}>{job.description}</Text>
          ) : (
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có mô tả</Text>
          )}
        </View>

        {/* ===== Yêu cầu ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Yêu cầu ứng viên</Text>
          {job?.requirements ? (
            <Text style={[styles.paragraph, isWeb && web.paragraph]}>{job.requirements}</Text>
          ) : (
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có yêu cầu</Text>
          )}
        </View>

        {/* ===== Phúc lợi ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Phúc lợi</Text>
          {job?.benefits ? (
            <Text style={[styles.paragraph, isWeb && web.paragraph]}>{job.benefits}</Text>
          ) : (
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có thông tin phúc lợi</Text>
          )}
        </View>

        {/* ===== Kỹ năng ===== */}
        <View style={[styles.section, isWeb && web.section]}>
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
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa có kỹ năng yêu cầu</Text>
          )}
        </View>

        {/* ===== Danh mục ===== */}
        <View style={[styles.section, isWeb && web.section]}>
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
            <Text style={[styles.emptyPlaceholder, isWeb && web.secondary]}>Chưa gắn danh mục</Text>
          )}
        </View>

        {/* ===== CV của bạn (chỉ khi đã ứng tuyển + đơn có CV) =====
            Hiện cả khi job hết hạn (người dùng vẫn cần xem lại CV mình đã gửi).
            - Xem CV: mở PDF trong in-app browser (expo-web-browser)
            - Tải xuống: tải về bộ nhớ máy qua share sheet (expo-file-system + expo-sharing) */}
        {isEmployee && applyStatus?.isApplied && applyStatus.cvUrl && (
          <View style={[styles.section, isWeb && web.section]}>
            <Text style={styles.sectionTitle}>CV của bạn</Text>
            <View style={styles.cvRow}>
              <View style={styles.cvIconWrap}>
                <Ionicons name="document-attach" size={20} color="#4F46E5" />
              </View>
              <View style={styles.cvInfo}>
                <Text style={styles.cvName} numberOfLines={1}>CV ứng tuyển</Text>
                <Text style={styles.cvHint}>File PDF đã đính kèm trong đơn</Text>
              </View>
            </View>
            <View style={styles.cvActions}>
              {!isWeb && <TouchableOpacity
                style={[styles.cvButton, styles.cvViewButton]}
                onPress={handleViewCv}
                activeOpacity={0.7}
              >
                <Ionicons name="eye-outline" size={16} color="#4F46E5" />
                <Text style={styles.cvViewText}>Xem CV</Text>
              </TouchableOpacity>}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Tải xuống CV đã ứng tuyển"
                style={[styles.cvButton, styles.cvDownloadButton]}
                onPress={handleDownloadCv}
                disabled={downloading}
                activeOpacity={0.7}
              >
                {downloading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons name="download-outline" size={16} color="#fff" />
                    <Text style={styles.cvDownloadText}>Tải xuống</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
            {isWeb && <InlineCv key={applyStatus.cvUrl} url={applyStatus.cvUrl} />}
          </View>
        )}

        </View>
        </View>
        {/* Bottom spacing — chừa chỗ cho footer nút Ứng tuyển nổi */}
        {!isWeb && <View style={{ height: 88 }} />}
      </ScrollView>

      {/* ===== Footer nổi (chỉ USER + job đang tuyển) =====
          Điều kiện hiện:
            - isEmployee (role USER) — BE @PreAuthorize hasRole('USER')
            - job.status === 'ACTIVE' && !job.expired — BE findActiveJobOrThrow
              chặn DRAFT/CLOSED/EXPIRED → ẩn sớm cho UX đỡ bấm vào mới lỗi.
          Trạng thái (dựa vào applyStatus — trạng thái ĐƠN ứng tuyển):
            - Chưa apply            → nút "Ứng tuyển ngay" màu indigo
            - Đã apply + PENDING    → nút đỏ "Huỷ ứng tuyển" (Alert xác nhận)
            - Đã apply + khác       → dải xanh "Đã ứng tuyển · <status>" (disabled,
              đơn đã được công ty xử lý thì không huỷ được — BE chặn) */}
      {isEmployee && job && job.status === 'ACTIVE' && !job.expired && (
        <View style={[styles.applyFooter, isWeb && web.footer]}>
          {isWeb && !applyStatus ? <View style={web.applicationState}>{applicationError ? <Text accessibilityRole="alert" style={web.errorText}>Chưa kiểm tra được trạng thái ứng tuyển. Hãy làm mới trang trước khi ứng tuyển.</Text> : <><ActivityIndicator color="#4F46E5" /><Text style={web.secondary}>Đang kiểm tra đơn ứng tuyển…</Text></>}</View> : applyStatus?.isApplied ? (
            applyStatus.status === 'PENDING' ? (
              <TouchableOpacity
                style={styles.cancelApplyButton}
                onPress={handleCancelApplication}
                disabled={cancelling}
                activeOpacity={0.8}
              >
                {cancelling ? (
                  <ActivityIndicator size="small" color="#DC2626" />
                ) : (
                  <>
                    <Ionicons name="close-circle" size={18} color="#DC2626" />
                    <Text style={styles.cancelApplyText}>Huỷ ứng tuyển</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <View style={styles.appliedBar}>
                <Ionicons name="checkmark-circle" size={18} color="#059669" />
                <Text style={styles.appliedText}>
                  Đã ứng tuyển{applyStatus.status ? ` · ${APPLY_STATUS_LABELS[applyStatus.status] ?? applyStatus.status}` : ''}
                </Text>
              </View>
            )
          ) : (
            <TouchableOpacity
              style={styles.applyButton}
              onPress={() => navigation.navigate('ApplyJob', { jobId })}
              activeOpacity={0.8}
            >
              <Ionicons name="paper-plane" size={18} color="#fff" />
              <Text style={styles.applyButtonText}>Ứng tuyển ngay</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

// ============================================================
//  HELPER COMPONENTS
// ============================================================

/** Header chung — chỉ có nút back + title (USER không có quyền sửa/xoá) */
function Header({ navigation, onRefresh, busy }: { navigation: JobDetailUserNav; onRefresh: () => void; busy: boolean }) {
  if (isWeb) return (
    <View style={web.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" style={web.action}
        onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Search', { initialMode: 'job' })}>
        <Ionicons name="arrow-back" size={22} color="#475569" />
      </TouchableOpacity>
      <Text accessibilityRole="header" style={web.headerTitle}>Chi tiết việc làm</Text>
      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onRefresh} style={web.action}>
        {busy ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={20} color="#4F46E5" />}
        <Text style={web.actionText}>Làm mới</Text>
      </TouchableOpacity>
    </View>
  );
  return (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
        <Ionicons name="arrow-back" size={24} color="#fff" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Chi tiết tin tuyển dụng</Text>
      <View style={styles.backButton} />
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
        <Text style={styles.infoValue} numberOfLines={isWeb ? undefined : 1}>{value}</Text>
      </View>
    </View>
  );
}

// Tải PDF bằng cùng bộ tải web dùng cho nút tải xuống.
function InlineCv({ url }: { url: string }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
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
  return (
    <View style={{ marginTop: 16, minHeight: 80 }}>
      {failed ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => setRetry(value => value + 1)}>
          <Text style={web.errorText}>Không tải được CV. Bấm để thử lại hoặc dùng nút Tải xuống.</Text>
        </TouchableOpacity>
      ) : src ? (
        <iframe title="CV đã ứng tuyển" src={src + '#toolbar=0&view=FitH'}
          style={{ display: 'block', width: '100%', height: '70vh', minHeight: 400, border: 0 }} />
      ) : <ActivityIndicator accessibilityLabel="Đang tải CV" color="#4F46E5" />}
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
    gap: 12,
  },
  logoWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoImage: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
  },
  logoText: { color: '#fff', fontSize: 20, fontWeight: '700' },
  titleInfo: { flex: 1 },
  jobTitle: { fontSize: 20, fontWeight: '700', color: '#111827' },
  companyName: { fontSize: 14, color: '#6B7280', marginTop: 4 },

  // Nút Lưu tin (bookmark)
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  saveButtonActive: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
  saveButtonText: { fontSize: 13, fontWeight: '600', color: '#4F46E5' },
  saveButtonTextActive: { color: '#fff' },
  badgeRow: { flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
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

  // Card công ty tuyển dụng (tap → CompanyDetailUser)
  companyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
  companyCardLogo: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
  },
  companyCardLogoWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  companyCardLogoText: { color: '#fff', fontSize: 20, fontWeight: '700' },
  companyCardInfo: { flex: 1 },
  companyCardLabel: { fontSize: 12, color: '#9CA3AF' },
  companyCardName: { fontSize: 16, fontWeight: '700', color: '#111827', marginTop: 2 },
  companyCardArrow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  companyCardArrowText: { fontSize: 13, color: '#4F46E5', fontWeight: '600' },

  // ATS button
  atsSection: {
    marginHorizontal: 16,
    marginTop: 12,
  },
  atsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#7C3AED',
    padding: 16,
    borderRadius: 16,
  },
  atsButtonTextWrap: { flex: 1 },
  atsButtonText: { fontSize: 15, fontWeight: '700', color: '#fff' },
  atsButtonSubtext: { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },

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

  // CV của bạn
  cvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  cvIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cvInfo: { flex: 1 },
  cvName: { fontSize: 14, fontWeight: '700', color: '#111827' },
  cvHint: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },
  cvActions: { flexDirection: 'row', gap: 10 },
  cvButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
  },
  cvViewButton: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  cvViewText: { fontSize: 14, fontWeight: '600', color: '#4F46E5' },
  cvDownloadButton: { backgroundColor: '#4F46E5' },
  cvDownloadText: { fontSize: 14, fontWeight: '600', color: '#fff' },

  // Footer Ứng tuyển
  applyFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    paddingBottom: 24,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  applyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#4F46E5',
    paddingVertical: 14,
    borderRadius: 12,
  },
  applyButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  // Nút "Huỷ ứng tuyển" — viền đỏ + chữ đỏ (kiểu destructive, không nền đậm)
  cancelApplyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
    paddingVertical: 14,
    borderRadius: 12,
  },
  cancelApplyText: { color: '#DC2626', fontSize: 16, fontWeight: '700' },
  appliedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingVertical: 14,
    borderRadius: 12,
  },
  appliedText: { color: '#059669', fontSize: 15, fontWeight: '600' },
});

const web = StyleSheet.create({
 page: { backgroundColor: '#F4F6FB' }, header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, backgroundColor: '#fff', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }, headerTitle: { flex: 1, minWidth: 160, color: '#17223B', fontSize: 21, fontWeight: '700' }, action: { minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, actionText: { color: '#4F46E5', fontSize: 13, fontWeight: '600' }, content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: 18 }, overview: { marginHorizontal: 0, marginTop: 0, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 18, padding: 24, marginBottom: 22 }, wrap: { flexWrap: 'wrap' }, jobTitle: { fontSize: 25, lineHeight: 34 }, columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 }, side: { width: 330, minWidth: 0 }, main: { flex: 1, minWidth: 0 }, section: { marginHorizontal: 0, marginTop: 0, marginBottom: 20, padding: 22, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16, shadowOpacity: 0, elevation: 0 }, companyCard: { marginHorizontal: 0, marginTop: 0, marginBottom: 20, padding: 18, flexWrap: 'wrap' }, ats: { marginHorizontal: 0, marginTop: 0, marginBottom: 20 }, paragraph: { fontSize: 15, lineHeight: 26, color: '#475569' }, secondary: { color: '#64748B', fontSize: 13, lineHeight: 21 }, footer: { position: 'relative', width: '100%', maxWidth: webLayout.form, alignSelf: 'center', paddingHorizontal: 20, borderTopWidth: 1, borderTopColor: '#E2E8F0' }, applicationState: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }, error: { color: '#B91C1C', fontSize: 13, lineHeight: 21, padding: 14, backgroundColor: '#FEF2F2', borderRadius: 12, marginBottom: 16 }, errorText: { flexShrink: 1, color: '#B91C1C', fontSize: 13, lineHeight: 21 },
});
