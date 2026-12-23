import { Alert } from '@/utils/feedback';
import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';
import { getMyProfile, updateSkills } from '@/services/employeeService';
import { Ionicons } from '@expo/vector-icons';

import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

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
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const requestId = useRef(0);
  const saveLock = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const back = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace('EmployeeProfile');
  };
  const showError = (title: string, message: string) => {
    if (isWeb) {
      setError(message);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    } else Alert.alert(title, message);
  };

  // ---- State ----
  const [initialLoading, setInitialLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [skills, setSkills] = useState<string[]>([]);   // Danh sách kỹ năng hiện tại
  const [input, setInput] = useState('');               // Ô nhập kỹ năng mới

  // ---- Load kỹ năng hiện tại để pre-fill ----
  const loadSkills = useCallback(async () => {
    const id = ++requestId.current;
    setInitialLoading(true);
    setLoadError('');
    try {
      const profile = await getMyProfile();
      if (id !== requestId.current) return;
      setSkills(profile.skills ?? []);
    } catch (err: any) {
      if (id !== requestId.current) return;
      if (isWeb) setLoadError(err.response?.data?.message || 'Không thể tải danh sách kỹ năng.');
      else {
        Alert.alert('Lỗi', 'Không thể tải danh sách kỹ năng');
        navigation.goBack();
      }
    } finally {
      if (id === requestId.current) setInitialLoading(false);
    }
  }, [navigation]);

  useEffect(() => {
    void loadSkills();
    return () => { requestId.current += 1; };
  }, [loadSkills]);

  // ---- Thêm kỹ năng từ ô nhập ----
  const handleAdd = () => {
    if (saveLock.current || initialLoading || loadError) return;
    const trimmed = input.trim();
    if (!trimmed) return;
    if (skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      showError('Trùng lặp', 'Kỹ năng này đã có trong danh sách');
      return;
    }
    if (skills.length >= MAX_SKILLS) {
      showError('Giới hạn', `Tối đa ${MAX_SKILLS} kỹ năng`);
      return;
    }
    setSkills(prev => prev.length >= MAX_SKILLS || prev.some(skill => skill.toLowerCase() === trimmed.toLowerCase()) ? prev : [...prev, trimmed]);
    setInput('');
    setError('');
    if (isWeb) inputRef.current?.focus();
  };

  // ---- Xoá kỹ năng khỏi danh sách ----
  // So sánh KHÔNG phân biệt hoa/thường, khớp với check trùng lặp ở handleAdd.
  // (VD: list đang có "react native", tap suggestion "React Native" → vẫn xoá được)
  const handleRemove = (skillToRemove: string) => {
    if (saveLock.current || initialLoading || loadError) return;
    setSkills(prev => prev.filter(skill => skill.toLowerCase() !== skillToRemove.toLowerCase()));
    setError('');
  };

  // ---- Tap gợi ý: đã có thì xoá, chưa có thì thêm ----
  const handleToggleSuggested = (skill: string) => {
    if (saveLock.current || initialLoading || loadError) return;
    if (skills.some((s) => s.toLowerCase() === skill.toLowerCase())) {
      handleRemove(skill);
    } else {
      if (skills.length >= MAX_SKILLS) {
        showError('Giới hạn', `Tối đa ${MAX_SKILLS} kỹ năng`);
        return;
      }
      setSkills(prev => prev.length >= MAX_SKILLS || prev.some(value => value.toLowerCase() === skill.toLowerCase()) ? prev : [...prev, skill]);
      setError('');
    }
  };

  // ---- Save ----
  const handleSave = async () => {
    if (saveLock.current || initialLoading || loadError) return;
    if (isWeb && input.trim()) {
      showError('Chưa thêm kỹ năng', 'Bạn còn kỹ năng trong ô nhập. Bấm dấu cộng hoặc Enter để thêm, hoặc xóa ô nhập trước khi lưu.');
      inputRef.current?.focus();
      return;
    }
    saveLock.current = true;
    setError('');
    setSaving(true);
    try {
      await updateSkills(skills);
      if (isWeb) {
        navigation.popTo('EmployeeProfile', { updatedAt: Date.now() });
        return;
      }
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
      showError('Lỗi', message);
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const webHeader = (
    <View style={web.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" style={web.action} disabled={saving} onPress={back}>
        <Ionicons name="arrow-back" size={24} color="#4F46E5" />
      </TouchableOpacity>
      <Text accessibilityRole="header" style={web.title}>Chỉnh sửa kỹ năng</Text>
      <TouchableOpacity accessibilityRole="button" style={[web.save, (saving || initialLoading || !!loadError) && web.disabled]}
        disabled={saving || initialLoading || !!loadError} onPress={handleSave}>
        {saving && <ActivityIndicator color="#fff" />}
        <Text style={web.saveText}>{saving ? 'Đang lưu…' : 'Lưu kỹ năng'}</Text>
      </TouchableOpacity>
    </View>
  );

  // ===== Render: Loading =====
  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: isWeb ? 0 : insets.top }, isWeb && web.page]}>
        {isWeb ? webHeader : (
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Kỹ năng</Text>
          <View style={styles.headerBtn} />
        </View>
        )}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  if (isWeb && loadError) return (
    <View style={[styles.container, web.page]}>
      {webHeader}
      <View style={styles.loadingContainer}>
        <Text accessibilityRole="alert" style={web.error}>{loadError}</Text>
        <TouchableOpacity accessibilityRole="button" style={web.action} onPress={() => void loadSkills()}>
          <Text style={web.link}>Thử lại</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: isWeb ? 0 : insets.top }, isWeb && web.page]}>
      {/* Header */}
      {isWeb ? webHeader : (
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
      )}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, isWeb && web.content]}
          showsVerticalScrollIndicator={isWeb}
          keyboardShouldPersistTaps="handled"
        >
          {isWeb && !!error && <Text accessibilityRole="alert" style={web.error}>{error}</Text>}
          {isWeb && <Text style={web.hint}>Nhập từng kỹ năng rồi bấm dấu cộng hoặc Enter. Các thay đổi chỉ được lưu khi bấm Lưu kỹ năng.</Text>}
          <View style={wide && web.columns}>
          <View style={wide && web.main}>
          {/* ===== Ô nhập kỹ năng ===== */}
          <View style={[styles.section, isWeb && web.section]}>
            <Text style={styles.sectionTitle}>Thêm kỹ năng</Text>
            <View style={styles.inputRow}>
              <TextInput
                ref={inputRef}
                accessibilityLabel="Kỹ năng mới"
                editable={!saving}
                style={styles.input}
                value={input}
                onChangeText={value => { setInput(value); setError(''); }}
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
                accessibilityRole="button"
                accessibilityLabel="Thêm kỹ năng"
                disabled={!input.trim() || saving}
              >
                <Ionicons name="add" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>

          {/* ===== Danh sách kỹ năng hiện tại ===== */}
          <View style={[styles.section, isWeb && web.section]}>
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
                  <View key={`${skill}-${index}`} style={[styles.chip, isWeb && web.chip]}>
                    <Text style={[styles.chipText, isWeb && web.chipText]}>{skill}</Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Xóa kỹ năng ${skill}`}
                      disabled={saving}
                      style={isWeb && web.remove}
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

          </View>
          <View style={wide && web.side}>
          {/* ===== Gợi ý nhanh ===== */}
          <View style={[styles.section, isWeb && web.section]}>
            <Text style={styles.sectionTitle}>Gợi ý nhanh</Text>
            <View style={styles.chipsWrap}>
              {SUGGESTED_SKILLS.map((skill) => {
                const exists = skills.some(
                  (s) => s.toLowerCase() === skill.toLowerCase(),
                );
                return (
                  <TouchableOpacity
                    key={skill}
                    accessibilityRole="button"
                    accessibilityState={{ selected: exists }}
                    disabled={saving}
                    style={[styles.suggestChip, isWeb && web.suggestion, exists && styles.suggestChipActive]}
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

const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 16, backgroundColor: '#fff' },
  title: { flex: 1, minWidth: 160, fontSize: 22, fontWeight: '700', color: '#17223B' },
  action: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  save: { minHeight: 44, paddingHorizontal: 16, backgroundColor: '#4F46E5', borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  saveText: { color: '#fff', fontWeight: '600' },
  disabled: { opacity: 0.5 },
  content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  main: { flex: 1, minWidth: 0 },
  side: { width: 330, minWidth: 0 },
  section: { marginHorizontal: 0, marginTop: 0, marginBottom: 16, padding: 20, borderWidth: 1, borderColor: '#E2E8F0', shadowOpacity: 0, elevation: 0 },
  hint: { color: '#64748B', lineHeight: 22, marginBottom: 16 },
  error: { color: '#B91C1C', lineHeight: 22, padding: 12 },
  link: { color: '#4F46E5', fontWeight: '600' },
  chip: { maxWidth: '100%', paddingVertical: 0, paddingRight: 0 },
  chipText: { flexShrink: 1, paddingVertical: 8 },
  remove: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  suggestion: { maxWidth: '100%', minHeight: 44, justifyContent: 'center' },
});
