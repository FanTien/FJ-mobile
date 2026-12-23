import { Alert } from '@/utils/feedback';
// =====================================================================
// ReviewFormScreen — Viết / Sửa đánh giá công ty (role USER)
// =====================================================================
// Mở từ CompanyDetailUserScreen:
//   - KHÔNG có review param → TẠO MỚI: POST /api/v1/companies/{id}/reviews
//   - CÓ review param        → SỬA:     PUT /api/v1/reviews/{reviewId}
//
// 📡 API dùng (role USER — interceptor api.ts tự gắn token):
//   - POST   /api/v1/companies/{companyId}/reviews
//   - PUT    /api/v1/reviews/{reviewId}
//
// ⚠️ Ràng buộc BE (CreateReviewRequest.java / UpdateReviewRequest.java):
//   - rating : bắt buộc (1-5) — chọn bằng cách bấm sao
//   - content: bắt buộc, MIN 10 ký tự (form validate trước khi gửi)
//   - title  : tuỳ chọn (max 255)
//   - pros/cons: tuỳ chọn (max 2000)
//   Mỗi employee chỉ review 1 lần/công ty — tạo trùng → BE báo lỗi.

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, ReviewResponse, CompanyResponse } from '@/types';
import { createReview, updateReview } from '@/services/reviewService';
import { Ionicons } from '@expo/vector-icons';

import { webLayout } from '@/config/layout';
import { getCompanyById } from '@/services/companyService';
const isWeb = Platform.OS === 'web';

type ReviewFormNav = NativeStackNavigationProp<RootStackParamList, 'ReviewForm'>;

export default function ReviewFormScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'ReviewForm'>>();
  const { companyId, review } = route.params;
  return <ReviewContent key={`${companyId}-${review?.id ?? 'new'}`} companyId={companyId} review={review} />;
}

function ReviewContent({ companyId, review }: { companyId: number; review?: ReviewResponse }) {
  const navigation = useNavigation<ReviewFormNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const lock = useRef(false);
  const request = useRef(0);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [company, setCompany] = useState<CompanyResponse | null>(null);
  const [companyError, setCompanyError] = useState('');
  const [companyLoading, setCompanyLoading] = useState(isWeb);
  const back = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace('CompanyDetailUser', { companyId });
  };
  const loadCompany = useCallback(async () => {
    const id = ++request.current;
    setCompanyLoading(true);
    setCompanyError('');
    try {
      const value = await getCompanyById(companyId);
      if (id === request.current) setCompany(value);
    } catch (err: any) {
      if (id === request.current) {
        setCompany(null);
        setCompanyError(err.response?.data?.message || 'Không tải được thông tin công ty.');
      }
    } finally {
      if (id === request.current) setCompanyLoading(false);
    }
  }, [companyId]);
  useEffect(() => {
    if (!isWeb) return;
    void loadCompany();
    return () => { request.current += 1; };
  }, [loadCompany]);
  const isEdit = !!review; // Có review param → chế độ SỬA

  // ---- State form ----
  const [rating, setRating] = useState(review?.rating ?? 5);   // Mặc định 5 sao
  const [title, setTitle] = useState(review?.title ?? '');
  const [content, setContent] = useState(review?.content ?? '');
  const [pros, setPros] = useState(review?.pros ?? '');
  const [cons, setCons] = useState(review?.cons ?? '');

  // ---- State UI ----
  const [submitting, setSubmitting] = useState(false);

  /** Validate form trước khi gửi (khớp ràng buộc BE). */
  const validate = (): string | null => {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return 'Vui lòng chọn số sao đánh giá.';
    if (content.trim().length > 5000) return 'Nội dung đánh giá tối đa 5000 ký tự.';
    if (content.trim().length < 10) return 'Nội dung đánh giá phải có ít nhất 10 ký tự.';
    return null;
  };

  /** Lưu: gọi POST (tạo mới) hoặc PUT (sửa) → thành công thì quay về. */
  const handleSubmit = async () => {
    if (lock.current || saved || (isWeb && (companyLoading || !company))) return;
    const invalidMsg = validate();
    if (invalidMsg) {
      if (isWeb) setError(invalidMsg);
      else Alert.alert('Chưa hợp lệ', invalidMsg);
      return;
    }
    if (submitting) return;
    lock.current = true;
    setError('');
    setSubmitting(true);

    try {
      if (isEdit && review) {
        // Chuỗi rỗng xóa nội dung cũ. null được backend hiểu là giữ nguyên.
        await updateReview(review.id, {
          rating,
          title: title.trim(),
          content: content.trim(),
          pros: pros.trim(),
          cons: cons.trim(),
        });
      } else {
        // ---- Tạo mới: POST ----
        await createReview(companyId, {
          rating,
          title: title.trim() || null,
          content: content.trim(),
          pros: pros.trim() || null,
          cons: cons.trim() || null,
        });
      }

      if (isWeb) { setSaved(true); return; }
      Alert.alert('Thành công', isEdit ? 'Đã cập nhật đánh giá.' : 'Đã gửi đánh giá của bạn.');
      // Quay về CompanyDetailUserScreen — useFocusEffect ở đó tự refetch
      navigation.goBack();
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Không thể lưu đánh giá. Vui lòng thử lại.';
      if (isWeb) setError(msg);
      else Alert.alert('Lỗi', msg);
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  };

  if (isWeb && saved) return (
    <View style={[styles.container, web.page]}>
      <View style={web.success}>
        <Ionicons name="checkmark-circle-outline" size={48} color="#059669" />
        <Text style={web.title}>{isEdit ? 'Đã cập nhật đánh giá' : 'Đã gửi đánh giá'}</Text>
        <Text style={web.hint}>Bạn có thể xem đánh giá và điểm tổng hợp tại trang công ty.</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.submitButton}
          onPress={() => navigation.replace('CompanyDetailUser', { companyId })}>
          <Text style={styles.submitText}>Về trang công ty</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const disabled = submitting || (isWeb && (companyLoading || !company));
  return (
    <KeyboardAvoidingView
      style={[styles.container, isWeb && web.page]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header */}
      {isWeb ? (
        <View style={web.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" disabled={submitting}
            style={web.back} onPress={back}>
            <Ionicons name="arrow-back" size={24} color="#4F46E5" />
          </TouchableOpacity>
          <Text accessibilityRole="header" style={web.title}>{isEdit ? 'Sửa đánh giá công ty' : 'Viết đánh giá công ty'}</Text>
        </View>
      ) : <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{isEdit ? 'Sửa đánh giá' : 'Viết đánh giá'}</Text>
        <View style={styles.backButton} />
      </View>}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.content]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={isWeb}
      >
        <View style={wide && web.columns}>
        <View style={wide && web.side}>
        {isWeb && (
          <View style={[styles.section, web.card]}>
            <Text style={styles.label}>Công ty được đánh giá</Text>
            {companyLoading ? <ActivityIndicator color="#4F46E5" /> : companyError ? (
              <>
                <Text accessibilityRole="alert" style={web.error}>{companyError}</Text>
                <TouchableOpacity accessibilityRole="button" style={web.retry} onPress={loadCompany}>
                  <Text style={web.link}>Thử lại</Text>
                </TouchableOpacity>
              </>
            ) : <Text style={web.companyName}>{company?.name}</Text>}
            <Text style={web.hint}>Nội dung cần ít nhất 10 ký tự. Tiêu đề, điểm mạnh và điểm cần cải thiện không bắt buộc.</Text>
          </View>
        )}
        {/* ===== Chọn số sao ===== */}
        <View style={[styles.section, isWeb && web.card]}>
          <Text style={styles.label}>Đánh giá của bạn <Text style={styles.required}>*</Text></Text>
          <View style={[styles.starsRow, isWeb && web.stars]}>
            {[1, 2, 3, 4, 5].map((s) => (
              <TouchableOpacity key={s} onPress={() => { setRating(s); setError(''); }}
                disabled={submitting} accessibilityRole="button" accessibilityLabel={`${s} sao`}
                accessibilityState={{ selected: s === rating }}
                style={isWeb && web.star} hitSlop={isWeb ? undefined : 6} activeOpacity={0.7}>
                <Ionicons
                  name={s <= rating ? 'star' : 'star-outline'}
                  size={36}
                  color="#F59E0B"
                />
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.ratingHint}>
            {rating === 1 ? 'Rất tệ' : rating === 2 ? 'Tệ' : rating === 3 ? 'Bình thường' : rating === 4 ? 'Tốt' : 'Rất tốt'}
          </Text>
        </View>

        </View>
        <View style={wide && web.main}>
        {/* ===== Tiêu đề (tuỳ chọn) ===== */}
        <View style={[styles.section, isWeb && web.card]}>
          <Text style={styles.label}>Tiêu đề</Text>
          <TextInput
            style={styles.input}
            placeholder="Tóm tắt ngắn về trải nghiệm (vd: Môi trường tốt, sếp dễ chịu)"
            placeholderTextColor="#9CA3AF"
            accessibilityLabel="Tiêu đề đánh giá"
            editable={!submitting}
            value={title}
            onChangeText={setTitle}
            maxLength={255}
          />
        </View>

        {/* ===== Nội dung (bắt buộc) ===== */}
        <View style={[styles.section, isWeb && web.card]}>
          <Text style={styles.label}>
            Nội dung <Text style={styles.required}>*</Text>
            <Text style={styles.counter}> ({content.trim().length}/10 tối thiểu)</Text>
          </Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Chia sẻ trải nghiệm làm việc, phỏng vấn, văn hoá công ty..."
            placeholderTextColor="#9CA3AF"
            accessibilityLabel="Nội dung đánh giá, tối thiểu 10 ký tự"
            editable={!submitting}
            value={content}
            onChangeText={setContent}
            multiline
            textAlignVertical="top"
            maxLength={5000}
          />
        </View>

        {/* ===== Điểm mạnh (tuỳ chọn) ===== */}
        <View style={[styles.section, isWeb && web.card]}>
          <Text style={styles.label}>👍 Điểm mạnh</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Điều bạn thích ở công ty..."
            placeholderTextColor="#9CA3AF"
            accessibilityLabel="Điểm mạnh"
            editable={!submitting}
            value={pros}
            onChangeText={setPros}
            multiline
            textAlignVertical="top"
            maxLength={2000}
          />
        </View>

        {/* ===== Điểm yếu (tuỳ chọn) ===== */}
        <View style={[styles.section, isWeb && web.card]}>
          <Text style={styles.label}>👎 Điểm cần cải thiện</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Điều bạn không thích..."
            placeholderTextColor="#9CA3AF"
            accessibilityLabel="Điểm cần cải thiện"
            editable={!submitting}
            value={cons}
            onChangeText={setCons}
            multiline
            textAlignVertical="top"
            maxLength={2000}
          />
        </View>

        {isWeb && <Text style={web.hint}>Nội dung {content.length}/5000 · Điểm mạnh {pros.length}/2000 · Điểm cần cải thiện {cons.length}/2000</Text>}
        {isWeb && !!error && <Text accessibilityRole="alert" style={web.error}>{error}</Text>}
        {/* ===== Nút lưu ===== */}
        <TouchableOpacity
          style={[styles.submitButton, disabled && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          accessibilityRole="button"
          disabled={disabled}
          activeOpacity={0.8}
        >
          {submitting ? (
            <Text style={styles.submitText}>Đang lưu...</Text>
          ) : (
            <Text style={styles.submitText}>{isEdit ? 'Cập nhật đánh giá' : 'Gửi đánh giá'}</Text>
          )}
        </TouchableOpacity>
        </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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
  scrollContent: { padding: 16, paddingBottom: 40 },

  section: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  label: { fontSize: 14, fontWeight: '600', color: '#374151', marginBottom: 10 },
  required: { color: '#DC2626' },
  counter: { fontSize: 12, color: '#9CA3AF', fontWeight: '400' },

  // Star picker
  starsRow: { flexDirection: 'row', gap: 10 },
  ratingHint: { fontSize: 13, color: '#F59E0B', fontWeight: '600', marginTop: 8 },

  // Inputs
  input: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
  },
  textArea: { minHeight: 100 },

  // Submit
  submitButton: {
    backgroundColor: '#4F46E5',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  submitButtonDisabled: { opacity: 0.6 },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});

const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: '#fff' },
  back: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  title: { flexShrink: 1, color: '#17223B', fontSize: 22, fontWeight: '700' },
  content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  side: { width: 330, minWidth: 0 },
  main: { flex: 1, minWidth: 0 },
  card: { padding: 20, borderWidth: 1, borderColor: '#E2E8F0', shadowOpacity: 0, elevation: 0, marginBottom: 16 },
  companyName: { fontSize: 18, fontWeight: '700', color: '#17223B' },
  hint: { fontSize: 13, color: '#64748B', lineHeight: 22, marginVertical: 12 },
  error: { color: '#B91C1C', lineHeight: 22, marginBottom: 12 },
  stars: { flexWrap: 'wrap', gap: 6 },
  star: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  retry: { minHeight: 44, justifyContent: 'center' },
  link: { color: '#4F46E5', fontWeight: '600' },
  success: { width: '100%', maxWidth: 540, alignSelf: 'center', padding: 24, gap: 12 },
});
