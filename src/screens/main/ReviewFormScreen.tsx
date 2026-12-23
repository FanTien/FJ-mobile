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

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';
import { createReview, updateReview } from '@/services/reviewService';
import { Ionicons } from '@expo/vector-icons';

type ReviewFormNav = NativeStackNavigationProp<RootStackParamList, 'ReviewForm'>;

export default function ReviewFormScreen() {
  const navigation = useNavigation<ReviewFormNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'ReviewForm'>>();
  const { companyId, review } = route.params;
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
    if (!rating) return 'Vui lòng chọn số sao đánh giá.';
    if (content.trim().length < 10) return 'Nội dung đánh giá phải có ít nhất 10 ký tự.';
    return null;
  };

  /** Lưu: gọi POST (tạo mới) hoặc PUT (sửa) → thành công thì quay về. */
  const handleSubmit = async () => {
    const invalidMsg = validate();
    if (invalidMsg) {
      Alert.alert('Chưa hợp lệ', invalidMsg);
      return;
    }
    if (submitting) return;
    setSubmitting(true);

    try {
      if (isEdit && review) {
        // ---- Sửa: PUT — chỉ gửi field có giá trị (BE cập nhật field != null) ----
        await updateReview(review.id, {
          rating,
          title: title.trim() || null,
          content: content.trim(),
          pros: pros.trim() || null,
          cons: cons.trim() || null,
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

      Alert.alert('Thành công', isEdit ? 'Đã cập nhật đánh giá.' : 'Đã gửi đánh giá của bạn.');
      // Quay về CompanyDetailUserScreen — useFocusEffect ở đó tự refetch
      navigation.goBack();
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Không thể lưu đánh giá. Vui lòng thử lại.';
      Alert.alert('Lỗi', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{isEdit ? 'Sửa đánh giá' : 'Viết đánh giá'}</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ===== Chọn số sao ===== */}
        <View style={styles.section}>
          <Text style={styles.label}>Đánh giá của bạn <Text style={styles.required}>*</Text></Text>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((s) => (
              <TouchableOpacity key={s} onPress={() => setRating(s)} hitSlop={6} activeOpacity={0.7}>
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

        {/* ===== Tiêu đề (tuỳ chọn) ===== */}
        <View style={styles.section}>
          <Text style={styles.label}>Tiêu đề</Text>
          <TextInput
            style={styles.input}
            placeholder="Tóm tắt ngắn về trải nghiệm (vd: Môi trường tốt, sếp dễ chịu)"
            placeholderTextColor="#9CA3AF"
            value={title}
            onChangeText={setTitle}
            maxLength={255}
          />
        </View>

        {/* ===== Nội dung (bắt buộc) ===== */}
        <View style={styles.section}>
          <Text style={styles.label}>
            Nội dung <Text style={styles.required}>*</Text>
            <Text style={styles.counter}> ({content.trim().length}/10 tối thiểu)</Text>
          </Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Chia sẻ trải nghiệm làm việc, phỏng vấn, văn hoá công ty..."
            placeholderTextColor="#9CA3AF"
            value={content}
            onChangeText={setContent}
            multiline
            textAlignVertical="top"
            maxLength={5000}
          />
        </View>

        {/* ===== Điểm mạnh (tuỳ chọn) ===== */}
        <View style={styles.section}>
          <Text style={styles.label}>👍 Điểm mạnh</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Điều bạn thích ở công ty..."
            placeholderTextColor="#9CA3AF"
            value={pros}
            onChangeText={setPros}
            multiline
            textAlignVertical="top"
            maxLength={2000}
          />
        </View>

        {/* ===== Điểm yếu (tuỳ chọn) ===== */}
        <View style={styles.section}>
          <Text style={styles.label}>👎 Điểm cần cải thiện</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Điều bạn không thích..."
            placeholderTextColor="#9CA3AF"
            value={cons}
            onChangeText={setCons}
            multiline
            textAlignVertical="top"
            maxLength={2000}
          />
        </View>

        {/* ===== Nút lưu ===== */}
        <TouchableOpacity
          style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          disabled={submitting}
          activeOpacity={0.8}
        >
          {submitting ? (
            <Text style={styles.submitText}>Đang lưu...</Text>
          ) : (
            <Text style={styles.submitText}>{isEdit ? 'Cập nhật đánh giá' : 'Gửi đánh giá'}</Text>
          )}
        </TouchableOpacity>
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
