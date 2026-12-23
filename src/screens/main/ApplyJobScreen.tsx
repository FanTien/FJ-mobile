import { Alert } from '@/utils/feedback';

// ApplyJobScreen — Ứng tuyển việc làm (role USER)
import React, { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Platform,
  useWindowDimensions,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, JobResponse } from '@/types';
import { getJobById } from '@/services/jobService';
import { applyJob, getApplicationStatus } from '@/services/applicationService';
import { Ionicons } from '@expo/vector-icons';

import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

type ApplyNav = NativeStackNavigationProp<RootStackParamList, 'ApplyJob'>;

/** File CV đã chọn — format chuẩn để append vào FormData RN */
interface PickedFile {
  file?: File;
  uri: string;
  name: string;
  type: string;
}

export default function ApplyJobScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'ApplyJob'>>();
  const { jobId } = route.params;
  return <ApplyContent key={jobId} jobId={jobId} />;
}

function ApplyContent({ jobId }: { jobId: number }) {
  const navigation = useNavigation<ApplyNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const generation = useRef(0);
  const submitLock = useRef(false);
  const pickLock = useRef(false);
  const [error, setError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [alreadyApplied, setAlreadyApplied] = useState(false);
  const [ready, setReady] = useState(false);
  const [sent, setSent] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const back = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace('JobDetailUser', { jobId });
  };

  const [job, setJob] = useState<JobResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [coverLetter, setCoverLetter] = useState('');
  const [cv, setCv] = useState<PickedFile | null>(null);
  const [picking, setPicking] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    const version = ++generation.current;
    setLoading(true);
    setError('');
    setReady(false);
    try {
      const [data, status] = await Promise.all([
        getJobById(jobId),
        isWeb ? getApplicationStatus(jobId) : Promise.resolve(null),
      ]);
      if (version !== generation.current) return;
      setJob(data);
      setAlreadyApplied(status?.isApplied ?? false);
      setReady(true);
    } catch (err: any) {
      if (version !== generation.current) return;
      if (isWeb) {
        setError(err.response?.data?.message || 'Không thể tải thông tin ứng tuyển. Vui lòng thử lại.');
        if ([401, 403, 404].includes(err.response?.status)) setJob(null);
      } else {
        Alert.alert('Lỗi', 'Không thể tải thông tin để ứng tuyển');
        navigation.goBack();
      }
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [jobId, navigation]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { generation.current += 1; };
  }, [load]));

  const blocked = isWeb && (!ready || alreadyApplied || !job || job.status !== 'ACTIVE' || job.expired || sent);
  const disabled = submitting || picking || loading || blocked;

  /**
   * handlePickCv — Mở document picker, chỉ cho chọn PDF.
   *
   * getDocumentAsync trả về:
   *   - { canceled: true }              → user bỏ qua, giữ file cũ
   *   - { canceled: false, assets: [...] } → danh sách file đã chọn
   */
  const handlePickCv = async () => {
    if (pickLock.current || submitting || blocked) return;
    pickLock.current = true;
    setPicking(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',   // ⚠️ chỉ cho chọn PDF — khớp PDF_TYPE của BE
        copyToCacheDirectory: true, // iOS cần copy vào cache để FormData đọc được
        multiple: false,
      });

      if (result.canceled) return; // user huỷ → giữ file cũ (nếu có)

      const asset = result.assets[0];
      if (!asset) return;

      // Guard client-side: một số file manager Android có thể cho chọn
      // file KHÔNG phải PDF dù picker đã filter. BE (CloudinaryService.PDF_TYPE)
      // chỉ nhận application/pdf — chặn sớm để user đổi file thay vì gửi
      // lên mới bị reject BLANK_FIELD mơ hồ.
      const mimeType = asset.mimeType || asset.file?.type || 'application/pdf';
      if (mimeType !== 'application/pdf') {
        Alert.alert('Sai định dạng', 'Vui lòng chọn file CV định dạng PDF.');
        return;
      }

      // Guard kích thước: BE upload bằng getBytes() — phù hợp file < 5MB.
      // Chặn sớm file quá lớn để tránh lỗi phía server.
      const MAX_CV_SIZE_MB = 5;
      if (asset.size != null && asset.size > MAX_CV_SIZE_MB * 1024 * 1024) {
        Alert.alert('File quá lớn', `Vui lòng chọn file CV nhỏ hơn ${MAX_CV_SIZE_MB}MB.`);
        return;
      }

      if (isWeb) {
        if (!asset.file || asset.file.size === 0) {
          Alert.alert('File không hợp lệ', 'Vui lòng chọn file PDF có nội dung.');
          return;
        }
        if (asset.file.size > 5 * 1024 * 1024) {
          Alert.alert('File quá lớn', 'Vui lòng chọn file CV tối đa 5MB.');
          return;
        }
        if (await asset.file.slice(0, 5).text() !== '%PDF-') {
          Alert.alert('Sai định dạng', 'Nội dung file không phải PDF. Vui lòng chọn lại.');
          return;
        }
      }
      setSubmitError('');
      // map từ asset của document-picker sang format FormData RN
      setCv({
        uri: asset.uri,
        file: asset.file,
        name: asset.name,
        type: mimeType,
      });
    } catch {
      Alert.alert('Lỗi', 'Không thể mở bộ chọn file, vui lòng thử lại');
    } finally {
      pickLock.current = false;
      setPicking(false);
    }
  };

  /**
   * handleSubmit — Gửi đơn ứng tuyển.
   * BẮT BUỘC có file CV (không còn "CV từ profile"). Cover letter tuỳ chọn.
   */
  const handleSubmit = async () => {
    if (submitLock.current || disabled) return;

    if (!cv) {
      Alert.alert('Thiếu CV', 'Vui lòng chọn file CV (PDF) trước khi ứng tuyển.');
      return;
    }

    submitLock.current = true;
    setSubmitting(true);
    setSubmitError('');
    try {
      if (isWeb) {
        const [latest, status] = await Promise.all([getJobById(jobId), getApplicationStatus(jobId)]);
        setJob(latest);
        if (status.isApplied) { setAlreadyApplied(true); return; }
        if (latest.status !== 'ACTIVE' || latest.expired) return;
      }
      await applyJob(jobId, cv, coverLetter.trim() || undefined);
      if (isWeb) { setSent(true); return; }
      Alert.alert(
        'Ứng tuyển thành công',
        'Nhà tuyển dụng sẽ xem xét hồ sơ của bạn. Bạn có thể theo dõi trạng thái trong mục "Việc làm đã ứng tuyển".',
        [{ text: 'OK', onPress: () => navigation.goBack() }],
      );
    } catch (err: any) {
      const message = err.response?.data?.message || err.message || 'Đã có lỗi xảy ra, vui lòng thử lại';
      if (isWeb) setSubmitError(message);
      else Alert.alert('Ứng tuyển thất bại', message);
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  if (loading && (isWeb || !job)) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        <Header navigation={navigation} onBack={back} busy={submitting} />
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  if (isWeb && (!ready || sent)) return (
    <View style={[styles.container, web.page]}>
      <Header navigation={navigation} onBack={back} busy={submitting} />
      <View style={web.message}>
        <Ionicons name={sent ? 'checkmark-circle-outline' : 'alert-circle-outline'} size={48} color={sent ? '#059669' : '#DC2626'} />
        <Text accessibilityRole="header" style={styles.sectionTitle}>{sent ? 'Ứng tuyển thành công' : 'Chưa tải được thông tin'}</Text>
        <Text accessibilityRole={sent ? 'text' : 'alert'} style={styles.sectionHint}>
          {sent ? 'Đơn đã được gửi cho nhà tuyển dụng. Bạn có thể theo dõi kết quả trong mục đơn đã ứng tuyển.' : error}
        </Text>
        <TouchableOpacity accessibilityRole="button" style={styles.submitButton}
          onPress={sent ? () => navigation.replace('JobDetailUser', { jobId }) : () => void load()}>
          <Text style={styles.submitText}>{sent ? 'Về chi tiết việc làm' : 'Thử lại'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, isWeb && web.page]}>
      <Header navigation={navigation} onBack={back} busy={submitting} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.content]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={isWeb}
      >
        {isWeb && blocked && (
          <Text accessibilityRole="alert" style={web.notice}>
            {alreadyApplied ? 'Bạn đã ứng tuyển vị trí này. Vui lòng quay lại chi tiết việc làm để xem đơn đã gửi.'
              : 'Tin tuyển dụng này đã ngừng nhận hồ sơ.'}
          </Text>
        )}
        <View style={wide && web.columns}>
        <View style={wide && web.side}>
        {/* ===== Tóm tắt job ===== */}
        <View style={[styles.jobCard, isWeb && web.card]}>
          {job?.companyLogoUrl && !logoFailed ? (
            <Image source={{ uri: job.companyLogoUrl }} style={styles.logoImage} onError={() => setLogoFailed(true)} />
          ) : (
            <View style={styles.logoWrap}>
              <Text style={styles.logoText} numberOfLines={1}>{job?.companyName?.[0] ?? '?'}</Text>
            </View>
          )}
          <View style={styles.jobInfo}>
            <Text style={styles.jobTitle} numberOfLines={isWeb ? undefined : 2}>{job?.title}</Text>
            <Text style={styles.companyName} numberOfLines={isWeb ? undefined : 1}>{job?.companyName}</Text>
          </View>
        </View>

        {isWeb && <Text style={web.hint}>Chuẩn bị CV PDF tối đa 5MB. Thư xin việc không bắt buộc.</Text>}
        </View>
        <View style={wide && web.main}>
        {/* ===== CV (bắt buộc) ===== */}
        <View style={[styles.section, isWeb && web.card]}>
          <Text style={styles.sectionTitle}>
            CV của bạn <Text style={styles.required}>*</Text>
          </Text>
          <Text style={styles.sectionHint}>
            Chọn file CV định dạng PDF từ thiết bị. File sẽ được gửi cho nhà tuyển dụng khi bạn ứng tuyển.
          </Text>

          {/* Nút chọn file / tên file đã chọn */}
          <TouchableOpacity
            style={[styles.pickButton, cv && styles.pickButtonActive]}
            onPress={handlePickCv}
            accessibilityRole="button"
            disabled={picking || submitting || blocked}
            activeOpacity={0.8}
          >
            {picking ? (
              <ActivityIndicator size="small" color="#4F46E5" />
            ) : cv ? (
              <>
                <Ionicons name="document-attach" size={20} color="#4F46E5" />
                <View style={styles.pickedInfo}>
                  <Text style={styles.pickedName} numberOfLines={isWeb ? undefined : 1}>{cv.name}</Text>
                  <Text style={styles.pickedHint}>Bấm để chọn lại file khác</Text>
                </View>
                <Ionicons name="checkmark-circle" size={20} color="#059669" />
              </>
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={20} color="#4F46E5" />
                <Text style={styles.pickText}>Chọn file CV (PDF)</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* ===== Thư xin việc ===== */}
        <View style={[styles.section, isWeb && web.card]}>
          <Text style={styles.sectionTitle}>Thư xin việc</Text>
          <Text style={styles.sectionHint}>
            Giới thiệu ngắn về bản thân và lý do bạn phù hợp với vị trí này (không bắt buộc).
          </Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            accessibilityLabel="Thư xin việc"
            editable={!submitting && !blocked}
            value={coverLetter}
            onChangeText={setCoverLetter}
            placeholder="Viết thư xin việc của bạn..."
            placeholderTextColor="#D1D5DB"
            multiline
            textAlignVertical="top"
            maxLength={2000}
          />
          <Text style={styles.charCount}>{coverLetter.length}/2000</Text>
        </View>
        </View>
        </View>
      </ScrollView>

      {/* ===== Nút gửi cố định đáy màn ===== */}
      <View style={[styles.footer, isWeb && web.footer]}>
        {isWeb && !!submitError && <Text accessibilityRole="alert" style={web.error}>{submitError}</Text>}
        <TouchableOpacity
          style={[styles.submitButton, disabled && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          accessibilityRole="button"
          disabled={disabled}
          activeOpacity={0.8}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="paper-plane" size={18} color="#fff" />
              <Text style={styles.submitText}>Gửi đơn ứng tuyển</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** Header chung — nút back + title */
function Header({ navigation, onBack, busy }: { navigation: ApplyNav; onBack: () => void; busy: boolean }) {
  if (isWeb) return (
    <View style={web.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" disabled={busy} style={web.back} onPress={onBack}>
        <Ionicons name="arrow-back" size={24} color="#4F46E5" />
      </TouchableOpacity>
      <Text style={web.title}>Ứng tuyển việc làm</Text>
    </View>
  );
  return (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
        <Ionicons name="arrow-back" size={24} color="#fff" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Ứng tuyển</Text>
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
  scrollContent: { padding: 16, paddingBottom: 32 },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Job summary
  jobCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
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
  jobInfo: { flex: 1 },
  jobTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },
  companyName: { fontSize: 13, color: '#6B7280', marginTop: 4 },

  // Section
  section: {
    backgroundColor: '#fff',
    marginTop: 12,
    padding: 16,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#111827', marginBottom: 6 },
  required: { color: '#EF4444' },
  sectionHint: { fontSize: 13, color: '#9CA3AF', marginBottom: 12, lineHeight: 19 },

  // Pick CV button
  pickButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#C7D2FE',
    backgroundColor: '#EEF2FF',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 14,
  },
  pickButtonActive: {
    borderStyle: 'solid',
    borderColor: '#A7F3D0',
    backgroundColor: '#ECFDF5',
  },
  pickText: { fontSize: 15, fontWeight: '600', color: '#4F46E5' },
  pickedInfo: { flex: 1, alignItems: 'flex-start' },
  pickedName: { fontSize: 14, fontWeight: '600', color: '#374151' },
  pickedHint: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },

  input: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: '#111827',
    backgroundColor: '#F9FAFB',
  },
  textArea: { minHeight: 140 },
  charCount: { textAlign: 'right', fontSize: 12, color: '#9CA3AF', marginTop: 6 },

  // Footer
  footer: {
    padding: 16,
    paddingBottom: 24,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#4F46E5',
    paddingVertical: 14,
    borderRadius: 12,
  },
  submitButtonDisabled: { opacity: 0.6 },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});

const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: '#fff' },
  back: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 22, fontWeight: '700', color: '#17223B' },
  content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  side: { width: 330, minWidth: 0 },
  main: { flex: 1, minWidth: 0 },
  card: { marginTop: 0, marginBottom: 20, borderWidth: 1, borderColor: '#E2E8F0', padding: 20, shadowOpacity: 0, elevation: 0 },
  hint: { color: '#64748B', lineHeight: 22, marginBottom: 16 },
  notice: { color: '#92400E', backgroundColor: '#FFFBEB', padding: 16, borderRadius: 12, marginBottom: 16, lineHeight: 22 },
  footer: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center' },
  error: { color: '#B91C1C', lineHeight: 22, marginBottom: 12 },
  message: { width: '100%', maxWidth: 540, alignSelf: 'center', padding: 24, gap: 16 },
});
