// =====================================================================
// AtsResultScreen — Kết quả chấm CV ATS
// =====================================================================
// Màn hình hiển thị kết quả sau khi AI chấm CV: điểm tổng thể,
// kỹ năng khớp/thiếu, lý do chấm điểm, và mẹo cải thiện.
//
// 📡 API: POST /api/v1/ats/scan (đã gọi trước khi navigate đến đây)
//   → Nhận AtsResultDto qua route params
//
// 🧩 UI:
//   - Card điểm lớn (0-100) với màu theo thang: đỏ < 40, vàng < 70, xanh >= 70
//   - Thanh điểm trực quan
//   - 2 danh sách chips: kỹ năng khớp (xanh) / thiếu (đỏ)
//   - Lý do chấm điểm (semantic reasoning)
//   - Tips cải thiện CV
//   - Badge cache (nếu kết quả từ cache)

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';
import { Ionicons } from '@expo/vector-icons';

type AtsResultNav = NativeStackNavigationProp<RootStackParamList, 'AtsResult'>;

/**
 * Lấy màu sắc theo thang điểm.
 * - < 40: đỏ (cần cải thiện nhiều)
 * - 40-69: vàng (tạm ổn, có thể cải thiện)
 * - >= 70: xanh (tốt)
 */
function getScoreColor(score: number): string {
  if (score < 40) return '#DC2626';
  if (score < 70) return '#D97706';
  return '#059669';
}

function getScoreBg(score: number): string {
  if (score < 40) return '#FEF2F2';
  if (score < 70) return '#FFFBEB';
  return '#ECFDF5';
}

function getScoreLabel(score: number): string {
  if (score < 40) return 'Cần cải thiện';
  if (score < 70) return 'Khá ổn';
  return 'Rất phù hợp';
}

export default function AtsResultScreen() {
  const navigation = useNavigation<AtsResultNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'AtsResult'>>();
  const { result } = route.params;

  const scoreColor = getScoreColor(result.overallScore);
  const scoreBg = getScoreBg(result.overallScore);
  const scoreLabel = getScoreLabel(result.overallScore);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Kết quả chấm CV</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ===== Card điểm ===== */}
        <View style={[styles.scoreCard, { backgroundColor: scoreBg }]}>
          {/* Vòng tròn điểm */}
          <View style={[styles.scoreCircle, { borderColor: scoreColor }]}>
            <Text style={[styles.scoreNumber, { color: scoreColor }]}>
              {result.overallScore}
            </Text>
            <Text style={[styles.scoreMax, { color: scoreColor }]}>/100</Text>
          </View>

          {/* Nhãn đánh giá */}
          <Text style={[styles.scoreLabel, { color: scoreColor }]}>{scoreLabel}</Text>

          {/* Thanh điểm */}
          <View style={styles.scoreBarBg}>
            <View
              style={[
                styles.scoreBarFill,
                {
                  width: `${Math.min(result.overallScore, 100)}%`,
                  backgroundColor: scoreColor,
                },
              ]}
            />
          </View>

          {/* Badge cache */}
          {result.cached && (
            <View style={styles.cacheBadge}>
              <Ionicons name="flash" size={12} color="#6B7280" />
              <Text style={styles.cacheBadgeText}>Kết quả từ bộ nhớ đệm</Text>
            </View>
          )}
        </View>

        {/* ===== Kỹ năng ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Kỹ năng khớp với JD</Text>
          {result.matchedSkills.length > 0 ? (
            <View style={styles.chipsWrap}>
              {result.matchedSkills.map((skill, index) => (
                <View key={index} style={[styles.chip, styles.chipMatch]}>
                  <Ionicons name="checkmark-circle" size={14} color="#059669" />
                  <Text style={[styles.chipText, styles.chipMatchText]}>{skill}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyPlaceholder}>Không có kỹ năng nào khớp</Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Kỹ năng còn thiếu</Text>
          {result.missingSkills.length > 0 ? (
            <View style={styles.chipsWrap}>
              {result.missingSkills.map((skill, index) => (
                <View key={index} style={[styles.chip, styles.chipMiss]}>
                  <Ionicons name="close-circle" size={14} color="#DC2626" />
                  <Text style={[styles.chipText, styles.chipMissText]}>{skill}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyPlaceholder}>Tất cả kỹ năng đều đã khớp!</Text>
          )}
        </View>

        {/* ===== Lý do chấm điểm ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Lý do chấm điểm</Text>
          {result.semanticReasoning ? (
            <Text style={styles.reasoningText}>{result.semanticReasoning}</Text>
          ) : (
            <Text style={styles.emptyPlaceholder}>Không có</Text>
          )}
        </View>

        {/* ===== Tips cải thiện ===== */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Mẹo cải thiện CV</Text>
          {result.tips.length > 0 ? (
            <View style={styles.tipsList}>
              {result.tips.map((tip, index) => (
                <View key={index} style={styles.tipItem}>
                  <View style={styles.tipBullet}>
                    <Text style={styles.tipBulletText}>{index + 1}</Text>
                  </View>
                  <Text style={styles.tipText}>{tip}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyPlaceholder}>Không có gợi ý cải thiện</Text>
          )}
        </View>

        {/* ===== Thông tin thêm ===== */}
        <View style={styles.footerInfo}>
          <Text style={styles.footerInfoText}>
            Độ dài CV: {result.cvTextLength.toLocaleString()} ký tự
          </Text>
          <Text style={styles.footerInfoText}>
            AI: {result.provider} · {result.model}
          </Text>
        </View>

        {/* Bottom spacing */}
        <View style={{ height: 32 }} />
      </ScrollView>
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

  // Score card
  scoreCard: {
    marginHorizontal: 16,
    marginTop: 16,
    padding: 24,
    borderRadius: 20,
    alignItems: 'center',
  },
  scoreCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 4,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  scoreNumber: { fontSize: 36, fontWeight: '800' },
  scoreMax: { fontSize: 12, fontWeight: '600', marginTop: -4 },
  scoreLabel: { fontSize: 16, fontWeight: '700', marginTop: 12 },
  scoreBarBg: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.08)',
    marginTop: 12,
    overflow: 'hidden',
  },
  scoreBarFill: { height: 8, borderRadius: 4 },
  cacheBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 10,
    backgroundColor: 'rgba(0,0,0,0.05)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  cacheBadgeText: { fontSize: 11, color: '#6B7280', fontWeight: '500' },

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
  emptyPlaceholder: { fontSize: 14, color: '#D1D5DB', fontStyle: 'italic' },

  // Chips
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  chipMatch: { backgroundColor: '#ECFDF5' },
  chipMatchText: { color: '#059669' },
  chipMiss: { backgroundColor: '#FEF2F2' },
  chipMissText: { color: '#DC2626' },
  chipText: { fontSize: 13, fontWeight: '600' },

  // Reasoning
  reasoningText: { fontSize: 14, color: '#6B7280', lineHeight: 22 },

  // Tips
  tipsList: { gap: 12 },
  tipItem: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  tipBullet: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 1,
  },
  tipBulletText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  tipText: { flex: 1, fontSize: 14, color: '#374151', lineHeight: 20 },

  // Footer
  footerInfo: {
    marginHorizontal: 16,
    marginTop: 16,
    alignItems: 'center',
    gap: 4,
  },
  footerInfoText: { fontSize: 12, color: '#9CA3AF' },
});