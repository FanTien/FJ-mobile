import { Alert } from '@/utils/feedback';

// ApplyJobScreen — Ứng tuyển việc làm (role USER)
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Image,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, JobResponse } from '@/types';
import { getJobById } from '@/services/jobService';
import { applyJob } from '@/services/applicationService';
import { Ionicons } from '@expo/vector-icons';

type ApplyNav = NativeStackNavigationProp<RootStackParamList, 'ApplyJob'>;

/** File CV đã chọn — format chuẩn để append vào FormData RN */
interface PickedFile {
  file?: File;
  uri: string;
  name: string;
  type: string;
}

export default function ApplyJobScreen() {
  const navigation = useNavigation<ApplyNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'ApplyJob'>>();
  const { jobId } = route.params;

  const [job, setJob] = useState<JobResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [coverLetter, setCoverLetter] = useState('');
  const [cv, setCv] = useState<PickedFile | null>(null);
  const [picking, setPicking] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // useFocusEffect: tải job mỗi khi mở màn hình (dữ liệu CHÍNH cho form)
  useFocusEffect(
    React.useCallback(() => {
      let cancelled = false;

      (async () => {
        try {
          const jobData = await getJobById(jobId);
          if (!cancelled) setJob(jobData);
        } catch {
          if (cancelled) return;
          Alert.alert('Lỗi', 'Không thể tải thông tin để ứng tuyển');
          navigation.goBack();
          return;
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();

      return () => {
        cancelled = true;
      };
    }, [jobId, navigation]),
  );

  /**
   * handlePickCv — Mở document picker, chỉ cho chọn PDF.
   *
   * getDocumentAsync trả về:
   *   - { canceled: true }              → user bỏ qua, giữ file cũ
   *   - { canceled: false, assets: [...] } → danh sách file đã chọn
   */
  const handlePickCv = async () => {
    if (picking) return;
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
      const mimeType = asset.mimeType ?? 'application/pdf';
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
      setPicking(false);
    }
  };

  /**
   * handleSubmit — Gửi đơn ứng tuyển.
   * BẮT BUỘC có file CV (không còn "CV từ profile"). Cover letter tuỳ chọn.
   */
  const handleSubmit = async () => {
    if (submitting) return;

    if (!cv) {
      Alert.alert('Thiếu CV', 'Vui lòng chọn file CV (PDF) trước khi ứng tuyển.');
      return;
    }

    setSubmitting(true);
    try {
      await applyJob(jobId, cv, coverLetter.trim() || undefined);
      Alert.alert(
        'Ứng tuyển thành công',
        'Nhà tuyển dụng sẽ xem xét hồ sơ của bạn. Bạn có thể theo dõi trạng thái trong mục "Việc làm đã ứng tuyển".',
        [{ text: 'OK', onPress: () => navigation.goBack() }],
      );
    } catch (err: any) {
      Alert.alert('Ứng tuyển thất bại', err.response?.data?.message || err.message || 'Đã có lỗi xảy ra, vui lòng thử lại');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <Header navigation={navigation} />
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Header navigation={navigation} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ===== Tóm tắt job ===== */}
        <View style={styles.jobCard}>
          {job?.companyLogoUrl ? (
            <Image source={{ uri: job.companyLogoUrl }} style={styles.logoImage} />
          ) : (
            <View style={styles.logoWrap}>
              <Text style={styles.logoText} numberOfLines={1}>{job?.companyName?.[0] ?? '?'}</Text>
            </View>
          )}
          <View style={styles.jobInfo}>
            <Text style={styles.jobTitle} numberOfLines={2}>{job?.title}</Text>
            <Text style={styles.companyName} numberOfLines={1}>{job?.companyName}</Text>
          </View>
        </View>

        {/* ===== CV (bắt buộc) ===== */}
        <View style={styles.section}>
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
            disabled={picking}
            activeOpacity={0.8}
          >
            {picking ? (
              <ActivityIndicator size="small" color="#4F46E5" />
            ) : cv ? (
              <>
                <Ionicons name="document-attach" size={20} color="#4F46E5" />
                <View style={styles.pickedInfo}>
                  <Text style={styles.pickedName} numberOfLines={1}>{cv.name}</Text>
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
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Thư xin việc</Text>
          <Text style={styles.sectionHint}>
            Giới thiệu ngắn về bản thân và lý do bạn phù hợp với vị trí này (không bắt buộc).
          </Text>
          <TextInput
            style={[styles.input, styles.textArea]}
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
      </ScrollView>

      {/* ===== Nút gửi cố định đáy màn ===== */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          disabled={submitting}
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
function Header({ navigation }: { navigation: ApplyNav }) {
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
