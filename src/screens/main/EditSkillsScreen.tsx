import { Alert } from '@/utils/feedback';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';
import { getMyProfile, updateSkills } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

type EditSkillsNav = NativeStackNavigationProp<RootStackParamList, 'EditSkills'>;

// Gợi ý kỹ năng phổ biến — tap để thêm nhanh (không cần gõ)
const SUGGESTED_SKILLS = [
  'Java',
  'Spring Boot',
  'React',
  'React Native',
  'TypeScript',
  'JavaScript',
  'Node.js',
  'Python',
  'SQL',
  'PostgreSQL',
  'MySQL',
  'Docker',
  'Kubernetes',
  'Redis',
  'Git',
  'AWS',
  'Figma',
  'Flutter',
];

// Giới hạn số kỹ năng tối đa để tránh spam
const MAX_SKILLS = 30;

/**
 * EditSkillsScreen — Chỉnh sửa danh sách kỹ năng (Employee).
 *
 * API: PUT /api/v1/employees/me/skills
 *   - Body: JSON array thuần: ["Java", "Spring Boot", ...]
 *   - Ghi đè TOÀN BỘ danh sách (không phải thêm từng cái)
 *   - Response: EmployeeResponse mới nhất
 *
 * UX:
 *   - Load kỹ năng hiện tại (getMyProfile) → hiển thị dạng chip
 *   - Nhập kỹ năng mới + nút Add (hoặc phím enter)
 *   - Tap chip gợi ý để thêm nhanh, tap X để xoá
 *   - Save → quay về EmployeeProfile kèm updatedAt để refetch data mới
 */
export default function EditSkillsScreen() {
  const navigation = useNavigation<EditSkillsNav>();
  const insets = useSafeAreaInsets();

  // ---- State ----
  const [initialLoading, setInitialLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [skills, setSkills] = useState<string[]>([]);   // Danh sách kỹ năng hiện tại
  const [input, setInput] = useState('');               // Ô nhập kỹ năng mới

  // ---- Load kỹ năng hiện tại để pre-fill ----
  const loadSkills = useCallback(async () => {
    try {
      const profile = await getMyProfile();
      setSkills(profile.skills ?? []);
    } catch (err: any) {
      Alert.alert('Lỗi', 'Không thể tải danh sách kỹ năng');
      navigation.goBack();
    } finally {
      setInitialLoading(false);
    }
  }, [navigation]);

  useEffect(() => {
    loadSkills();
  }, [loadSkills]);

  // ---- Thêm kỹ năng từ ô nhập ----
  const handleAdd = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    if (skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      Alert.alert('Trùng lặp', 'Kỹ năng này đã có trong danh sách');
      return;
    }
    if (skills.length >= MAX_SKILLS) {
      Alert.alert('Giới hạn', `Tối đa ${MAX_SKILLS} kỹ năng`);
      return;
    }
    setSkills([...skills, trimmed]);
    setInput('');
  };

  // ---- Xoá kỹ năng khỏi danh sách ----
  // So sánh KHÔNG phân biệt hoa/thường, khớp với check trùng lặp ở handleAdd.
  // (VD: list đang có "react native", tap suggestion "React Native" → vẫn xoá được)
  const handleRemove = (skillToRemove: string) => {
    setSkills(skills.filter((s) => s.toLowerCase() !== skillToRemove.toLowerCase()));
  };

  // ---- Tap gợi ý: đã có thì xoá, chưa có thì thêm ----
  const handleToggleSuggested = (skill: string) => {
    if (skills.some((s) => s.toLowerCase() === skill.toLowerCase())) {
      handleRemove(skill);
    } else {
      if (skills.length >= MAX_SKILLS) {
        Alert.alert('Giới hạn', `Tối đa ${MAX_SKILLS} kỹ năng`);
        return;
      }
      setSkills([...skills, skill]);
    }
  };

  // ---- Save ----
  const handleSave = async () => {
    setSaving(true);
    try {
      await updateSkills(skills);
      // Quay về EmployeeProfile kèm updatedAt → EmployeeProfile refetch chắc chắn
      // ⚠️ DÙNG popTo() THAY VÌ navigate(): React Navigation v7 sẽ PUSH instance
      // MỚI nếu navigate() tới screen đã có trong stack → user phải back nhiều lần.
      // popTo() = pop về screen đã tồn tại + cập nhật params (đúng ý muốn).
      Alert.alert('Thành công', 'Đã cập nhật kỹ năng', [
        {
          text: 'OK',
          onPress: () =>
            navigation.popTo('EmployeeProfile', {
              updatedAt: Date.now(),
            }),
        },
      ]);
    } catch (err: any) {
      const message =
        err.response?.data?.message || 'Có lỗi xảy ra, vui lòng thử lại';
      Alert.alert('Lỗi', message);
    } finally {
      setSaving(false);
    }
  };

  // ===== Render: Loading =====
  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Kỹ năng</Text>
          <View style={styles.headerBtn} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Ionicons name="close" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Kỹ năng</Text>
        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          style={styles.headerBtn}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Ionicons name="checkmark" size={26} color="#fff" />
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ===== Ô nhập kỹ năng ===== */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Thêm kỹ năng</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={input}
                onChangeText={setInput}
                placeholder="VD: React Native, Docker, SQL..."
                placeholderTextColor="#D1D5DB"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={handleAdd}
              />
              <TouchableOpacity
                style={[styles.addButton, !input.trim() && styles.addButtonDisabled]}
                onPress={handleAdd}
                disabled={!input.trim()}
              >
                <Ionicons name="add" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>

          {/* ===== Danh sách kỹ năng hiện tại ===== */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Kỹ năng của bạn ({skills.length}/{MAX_SKILLS})
            </Text>
            {skills.length === 0 ? (
              <Text style={styles.emptyPlaceholder}>
                Chưa có kỹ năng nào. Thêm kỹ năng để nhà tuyển dụng tìm thấy bạn!
              </Text>
            ) : (
              <View style={styles.chipsWrap}>
                {skills.map((skill, index) => (
                  <View key={`${skill}-${index}`} style={styles.chip}>
                    <Text style={styles.chipText}>{skill}</Text>
                    <TouchableOpacity
                      onPress={() => handleRemove(skill)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Ionicons name="close-circle" size={16} color="#C7D2FE" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* ===== Gợi ý nhanh ===== */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Gợi ý nhanh</Text>
            <View style={styles.chipsWrap}>
              {SUGGESTED_SKILLS.map((skill) => {
                const exists = skills.some(
                  (s) => s.toLowerCase() === skill.toLowerCase(),
                );
                return (
                  <TouchableOpacity
                    key={skill}
                    style={[styles.suggestChip, exists && styles.suggestChipActive]}
                    onPress={() => handleToggleSuggested(skill)}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.suggestChipText,
                        exists && styles.suggestChipTextActive,
                      ]}
                    >
                      {exists ? '✓ ' : '+ '}{skill}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Bottom spacing với safe area */}
          <View style={{ height: 40 + insets.bottom }} />
        </ScrollView>
      </KeyboardAvoidingView>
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
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#4F46E5',
  },
  headerBtn: { width: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#fff' },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },

  scrollView: { flex: 1 },
  scrollContent: { paddingTop: 8, paddingBottom: 40 },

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
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 14,
  },
  emptyPlaceholder: {
    fontSize: 14,
    color: '#D1D5DB',
    fontStyle: 'italic',
    lineHeight: 20,
  },

  // Input row
  inputRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
  },
  addButton: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addButtonDisabled: { backgroundColor: '#C7D2FE' },

  // Chips
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  chipText: { fontSize: 13, color: '#4F46E5', fontWeight: '500' },

  // Suggested chips
  suggestChip: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  suggestChipActive: { backgroundColor: '#EEF2FF' },
  suggestChipText: { fontSize: 13, color: '#6B7280', fontWeight: '500' },
  suggestChipTextActive: { color: '#4F46E5', fontWeight: '600' },
});
