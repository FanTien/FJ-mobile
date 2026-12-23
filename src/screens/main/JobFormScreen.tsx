import { webLayout } from '@/config/layout';
import { Alert } from '@/utils/feedback';
// =====================================================================
// JobFormScreen — Đăng tin tuyển dụng mới (role COMPANY)
// =====================================================================
// Màn hình form tạo job mới, mở từ JobManageScreen (nút "+" ở header).
//
// 📡 API dùng (ĐỀU ĐÃ TỒN TẠI SẴN, không đụng BE):
//   1. GET /api/v1/categories        → danh sách danh mục (chips chọn)
//   2. POST /api/v1/jobs             → tạo job (role COMPANY)
//
// 📝 Contract BE (CreateJobRequest.java):
//   BẮT BUỘC:  title, description, requirements, seniority, jobType,
//              city, expiryDate (@NotNull/@NotBlank)
//   TÙY CHỌN:  benefits, salaryMin/Max, salaryCurrency, yearsOfExperience,
//              location, skillsRequired, categoryIds
//   - expiryDate phải ở TƯƠNG LAI (BE trả EXPIRY_DATE_IN_PAST nếu ở quá khứ)
//   - seniority/jobType/city là enum name (vd: 'MIDDLE', 'FULL_TIME', 'HA_NOI')
//
// ⚠️ Sau khi tạo thành công: popTo('JobManage', { updatedAt }) → màn hình
//    list refetch (JobManage dùng useFocusEffect + dep updatedAt).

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
  Modal,
  FlatList,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, CreateJobRequest, UpdateJobRequest, CategoryResponse } from '@/types';
import { createJob, updateJob, getCategories, getMyJobDetail } from '@/services/jobService';
import { CITIES, getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';

type JobFormNav = NativeStackNavigationProp<RootStackParamList, 'JobForm'>;

// ---- Enum seniority (khớp Seniority.java BE) ----
const SENIORITIES = ['INTERN', 'FRESHER', 'JUNIOR', 'MIDDLE', 'SENIOR', 'LEAD', 'MANAGER'] as const;
const SENIORITY_LABELS: Record<string, string> = {
  INTERN: 'Intern',
  FRESHER: 'Fresher',
  JUNIOR: 'Junior',
  MIDDLE: 'Middle',
  SENIOR: 'Senior',
  LEAD: 'Lead',
  MANAGER: 'Manager',
};

// ---- Enum jobType (khớp JobType.java BE) ----
const JOB_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'REMOTE', 'HYBRID'] as const;
const JOB_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: 'Toàn thời gian',
  PART_TIME: 'Bán thời gian',
  CONTRACT: 'Hợp đồng',
  INTERNSHIP: 'Thực tập',
  REMOTE: 'Remote',
  HYBRID: 'Hybrid',
};

const CURRENCIES = ['VND', 'USD'];

// Giới hạn số kỹ năng / danh mục tối đa
const MAX_SKILLS = 20;

export default function JobFormScreen() {
  const navigation = useNavigation<JobFormNav>();
  // route.params.jobId: undefined = TẠO MỚI (POST) | có giá trị = SỬA (PUT)
  const route = useRoute<RouteProp<RootStackParamList, 'JobForm'>>();
  const jobId = route.params?.jobId;
  const isEdit = jobId != null;
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === 'web';
  const { width } = useWindowDimensions();
  const [webNotice, setWebNotice] = useState<{ title: string; message: string; success?: boolean } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  // Native keeps Alert callbacks; web displays feedback without relying on no-op Alert.
  const notify = (title: string, message: string, buttons?: Parameters<typeof Alert.alert>[2]) => {
    if (isWeb) setWebNotice({ title, message, success: title === 'Thành công' });
    else Alert.alert(title, message, buttons);
  };

  // ---- State: loading categories + saving ----
  const [initialLoading, setInitialLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  // Cờ đánh dấu categories đã load THÀNH CÔNG — dùng ở chế độ sửa:
  // nếu categories fail, không được gửi categoryIds: [] (sẽ XOÁ hết danh
  // mục của job) → gửi undefined để BE giữ nguyên dữ liệu cũ.
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);

  // ---- Form fields ----
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [requirements, setRequirements] = useState('');
  const [benefits, setBenefits] = useState('');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [salaryCurrency, setSalaryCurrency] = useState('VND');
  const [yearsOfExperience, setYearsOfExperience] = useState('');
  const [seniority, setSeniority] = useState<string>('MIDDLE');
  const [jobType, setJobType] = useState<string>('FULL_TIME');
  const [location, setLocation] = useState('');
  const [city, setCity] = useState<string | null>(null);
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState('');
  const [displayExpiryDate, setDisplayExpiryDate] = useState(''); // DD/MM/YYYY
  // Ngày hết hạn GỐC của job (chỉ dùng khi SỬA) — để phân biệt "người dùng chủ
  // động đổi ngày" với "giữ nguyên ngày cũ đã hết hạn" (xem handleSave).
  const [originalExpiryDate, setOriginalExpiryDate] = useState<string | null>(null);
  const [categoryIds, setCategoryIds] = useState<number[]>([]);
  const [jobCategoryNames, setJobCategoryNames] = useState<string[]>([]); // Chỉ dùng khi sửa

  // Modal chọn thành phố
  const [cityModalVisible, setCityModalVisible] = useState(false);

  // ---- Load categories lần đầu ----
  const loadCategories = useCallback(async () => {
    try {
      const cats = await getCategories();
      setCategories(cats);
      setCategoriesLoaded(true);
    } catch {
      // Không bắt buộc phải có category — để trống vẫn tạo được job
      // (nhưng categoriesLoaded vẫn false → edit không gửi categoryIds để
      //  tránh xoá nhầm danh mục của job khi không load được danh sách)
    }
  }, []);

  // ---- Load job cũ để pre-fill (chỉ khi SỬA) ----
  const loadJob = useCallback(async () => {
    if (jobId == null) return;
    try {
      const job = await getMyJobDetail(jobId);
      setTitle(job.title ?? '');
      setDescription(job.description ?? '');
      setRequirements(job.requirements ?? '');
      setBenefits(job.benefits ?? '');
      setSalaryMin(job.salaryMin != null ? String(job.salaryMin) : '');
      setSalaryMax(job.salaryMax != null ? String(job.salaryMax) : '');
      setSalaryCurrency(job.salaryCurrency ?? 'VND');
      setYearsOfExperience(job.yearsOfExperience != null ? String(job.yearsOfExperience) : '');
      setSeniority(job.seniority ?? 'MIDDLE');
      setJobType(job.jobType ?? 'FULL_TIME');
      setLocation(job.location ?? '');
      setCity(job.city ?? null);
      setSkills(job.skillsRequired ?? []);
      setDisplayExpiryDate(job.expiryDate ? convertApiDateToDisplay(job.expiryDate) : '');
      setOriginalExpiryDate(job.expiryDate ?? null);
      // ⚠️ JobResponse chỉ có categoryNames (string[]) — KHÔNG có categoryIds.
      // Phải map ngược: lấy id từ categories (đã load) theo tên khớp.
      // Lưu vào state riêng, chờ categories load xong mới tính được id.
      setJobCategoryNames(job.categoryNames ?? []);
    } catch (err: any) {
      if (Platform.OS === 'web') {
        setLoadFailed(true);
        setWebNotice({ title: 'Không thể tải tin', message: 'Vui lòng quay lại và mở tin tuyển dụng một lần nữa.' });
      } else {
        Alert.alert('Lỗi', 'Không thể tải thông tin job');
        navigation.goBack();
      }
    }
  }, [jobId, navigation]);

  useEffect(() => {
    (async () => {
      // Promise.allSettled: loadCategories + loadJob là 2 API ĐỘC LẬP.
      // Cả 2 đã tự catch lỗi bên trong (không throw), nhưng dùng allSettled để
      // chắc chắn 1 bên fail KHÔNG kéo theo bên kia và không kẹt spinner
      // (setInitialLoading(false) luôn chạy).
      await Promise.allSettled([loadCategories(), isEdit ? loadJob() : Promise.resolve()]);
      setInitialLoading(false);
    })();
  }, [loadCategories, loadJob, isEdit]);

  // ---- Khi SỬA: map categoryNames → categoryIds sau khi đã có cả 2 ----
  useEffect(() => {
    if (!isEdit || jobCategoryNames.length === 0 || categories.length === 0) return;
    const ids = categories
      .filter((c) => jobCategoryNames.includes(c.name))
      .map((c) => c.id);
    setCategoryIds(ids);
  }, [isEdit, jobCategoryNames, categories]);

  // ---- Thêm kỹ năng vào danh sách ----
  const handleAddSkill = () => {
    const trimmed = skillInput.trim();
    if (!trimmed) return;
    if (skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      notify('Trùng lặp', 'Kỹ năng này đã có trong danh sách');
      return;
    }
    if (skills.length >= MAX_SKILLS) {
      notify('Giới hạn', `Tối đa ${MAX_SKILLS} kỹ năng`);
      return;
    }
    setSkills([...skills, trimmed]);
    setSkillInput('');
  };

  // ---- Xoá kỹ năng ----
  const handleRemoveSkill = (skill: string) => {
    setSkills(skills.filter((s) => s.toLowerCase() !== skill.toLowerCase()));
  };

  // ---- Toggle danh mục (chips) ----
  const handleToggleCategory = (id: number) => {
    setCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id],
    );
  };

  // ---- Validate + Save ----
  const handleSave = async () => {
    if (saving || (isWeb && (saved || loadFailed))) return;
    if (isWeb) setWebNotice(null);
    // 1. Các trường bắt buộc
    if (!title.trim()) return notify('Thiếu thông tin', 'Vui lòng nhập tiêu đề công việc');
    if (!description.trim()) return notify('Thiếu thông tin', 'Vui lòng nhập mô tả công việc');
    if (!requirements.trim()) return notify('Thiếu thông tin', 'Vui lòng nhập yêu cầu ứng viên');
    if (!city) return notify('Thiếu thông tin', 'Vui lòng chọn thành phố');

    // 2. Ngày hết hạn — hợp lệ (DD/MM/YYYY) + (TẠO MỚI) bắt buộc
    const expiry = convertDisplayToApiDate(displayExpiryDate);
    // - TẠO MỚI: bắt buộc nhập đủ
    // - SỬA: job có thể chưa có ngày (DRAFT) → cho phép bỏ trống, gửi undefined
    //   để BE giữ nguyên (UpdateJobRequest.expiryDate là optional)
    if (!isEdit && (!displayExpiryDate || !expiry)) {
      return notify('Thiếu thông tin', 'Vui lòng nhập đủ ngày hết hạn (DD/MM/YYYY)');
    }
    // BE từ chối expiryDate ở quá khứ → validate sớm ở client.
    // ⚠️ NGOẠI LỆ (SỬA): job EXPIRED có ngày gốc ĐÃ ở quá khứ — nếu người dùng
    // GIỮ NGUYÊN ngày cũ thì không chặn (payload gửi undefined để BE giữ nguyên);
    // chỉ chặn khi họ CHỦ ĐỘNG đổi sang 1 ngày quá khứ KHÁC ngày gốc.
    if (expiry && expiry < todayApiDate() && !(isEdit && expiry === originalExpiryDate)) {
      return notify('Ngày không hợp lệ', 'Ngày hết hạn phải từ hôm nay trở đi');
    }

    // 3. Lương: nếu có min thì max phải >= min (nếu cả 2 có)
    const min = salaryMin ? Number(salaryMin) : null;
    const max = salaryMax ? Number(salaryMax) : null;
    if (min != null && max != null && max < min) {
      return notify('Lương không hợp lệ', 'Lương tối đa phải lớn hơn hoặc bằng lương tối thiểu');
    }
    if (min != null && min < 0) {
      return notify('Lương không hợp lệ', 'Lương tối thiểu phải là số dương');
    }

    // 4. Kinh nghiệm (nếu có) phải là số >= 0
    const yoe = yearsOfExperience ? Number(yearsOfExperience) : undefined;
    if (yoe != null && (isNaN(yoe) || yoe < 0)) {
      return notify('Sai định dạng', 'Số năm kinh nghiệm phải là số không âm');
    }

    // Build payload — field tùy chọn gửi undefined (Jackson đọc như null)
    // ⚠️ KHÁC NHAU GIỮA TẠO MỚI / SỬA (đối chiếu BE):
    //   - Tạo mới: skills/categories rỗng → gửi undefined (BE để trống)
    //   - Sửa: BE chỉ update field != null → gửi [] ĐỂ XOÁ hết kỹ năng/danh
    //     mục; gửi undefined = GIỮ NGUYÊN dữ liệu cũ.
    const payload: CreateJobRequest | UpdateJobRequest = {
      title: title.trim(),
      description: description.trim(),
      requirements: requirements.trim(),
      benefits: isEdit ? benefits.trim() : (benefits.trim() || undefined),
      salaryMin: min,
      salaryMax: max,
      salaryCurrency,
      yearsOfExperience: yoe,
      seniority,
      jobType,
      location: isEdit ? location.trim() : (location.trim() || undefined),
      city,
      skillsRequired: isEdit ? skills : (skills.length > 0 ? skills : undefined),
      // SỬA: chỉ gửi expiryDate khi người dùng ĐỔI ngày (khác ngày gốc) — giữ
      // nguyên ngày cũ (kể cả đã hết hạn) thì gửi undefined để BE không đụng
      // tới (BE từ chối ngày quá khứ bằng EXPIRY_DATE_IN_PAST).
      // (dùng `!= null` thay vì truthy để tránh type `string | null` rò vào payload)
      expiryDate: isEdit
        ? (expiry != null && expiry !== originalExpiryDate ? expiry : undefined)
        : (expiry ?? undefined),
      // Sửa: chỉ gửi categoryIds khi categories đã load thành công
      // (categoriesLoaded) — nếu fail thì gửi undefined để BE giữ nguyên,
      // tránh categoryIds=[] làm XOÁ hết danh mục của job.
      categoryIds: isEdit
        ? (categoriesLoaded ? categoryIds : undefined)
        : (categoryIds.length > 0 ? categoryIds : undefined),
    };

    setSaving(true);
    try {
      if (isEdit && jobId != null) {
        // ---- SỬA: PUT /api/v1/jobs/{id} ----
        // payload là union (CreateJobRequest | UpdateJobRequest) nhưng trong
        // nhánh sửa nó luôn thoả UpdateJobRequest → ép kiểu an toàn
        await updateJob(jobId, payload as UpdateJobRequest);
        if (isWeb) setSaved(true);
        // Quay về màn hình trước (JobDetail hoặc JobManage) — màn hình đó
        // dùng useFocusEffect nên tự refetch data mới khi được focus lại.
        notify('Thành công', 'Cập nhật tin tuyển dụng thành công', [
          {
            text: 'OK',
            onPress: () => navigation.goBack(),
          },
        ]);
      } else {
        // ---- TẠO MỚI: POST /api/v1/jobs ----
        // Trong nhánh tạo, payload luôn thoả CreateJobRequest (các field bắt
        // buộc đã validate không rỗng) → ép kiểu an toàn
        await createJob(payload as CreateJobRequest);
        if (isWeb) setSaved(true);
        // Quay về JobManage kèm updatedAt → màn hình list refetch chắc chắn
        // ⚠️ DÙNG popTo() THAY VÌ navigate(): v7 sẽ PUSH instance mới nếu dùng
        // navigate() khi screen đã có trong stack → user phải back nhiều lần.
        notify('Thành công', 'Đăng tin tuyển dụng thành công', [
          {
            text: 'OK',
            onPress: () => navigation.popTo('JobManage', { updatedAt: Date.now() }),
          },
        ]);
      }
    } catch (err: any) {
      const message = err.response?.data?.message || 'Có lỗi xảy ra, vui lòng thử lại';
      notify('Lỗi', message);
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
          <Text style={styles.headerTitle}>{isEdit ? 'Sửa tin tuyển dụng' : 'Đăng tin tuyển dụng'}</Text>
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
      {isWeb ? (
        <View style={web.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" disabled={saving} style={web.back} onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={21} color="#475569" /></TouchableOpacity>
          <View style={web.headerCopy}><Text style={web.eyebrow}>FINDJOB / TUYỂN DỤNG</Text><Text accessibilityRole="header" style={web.title}>{isEdit ? 'Chỉnh sửa tin tuyển dụng' : 'Đăng tin tuyển dụng'}</Text></View>
          <TouchableOpacity accessibilityRole="button" disabled={saving || saved || loadFailed} style={[web.save, (saving || saved || loadFailed) && web.disabled]} onPress={handleSave}>
            {saving ? <ActivityIndicator color="#fff" /> : <Ionicons name={saved ? 'checkmark-circle-outline' : 'checkmark-outline'} size={20} color="#fff" />}<Text style={web.saveText}>{saving ? 'Đang lưu…' : saved ? 'Đã lưu' : isEdit ? 'Lưu thay đổi' : 'Tạo tin tuyển dụng'}</Text>
          </TouchableOpacity>
        </View>
      ) : (<View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Ionicons name="close" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{isEdit ? 'Sửa tin tuyển dụng' : 'Đăng tin tuyển dụng'}</Text>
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
      </View>)}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, isWeb && web.content]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {isWeb && <View style={web.intro}><Text style={web.introTitle}>{isEdit ? 'Hoàn thiện thông tin tuyển dụng' : 'Tìm đồng đội tiếp theo của bạn'}</Text><Text style={web.subtitle}>Thông tin rõ ràng giúp ứng viên hiểu đúng vị trí. Các trường có dấu * là bắt buộc.</Text></View>}
          {isWeb && webNotice && <View accessibilityRole="alert" style={[web.notice, webNotice.success && web.noticeSuccess]}><Ionicons name={webNotice.success ? 'checkmark-circle-outline' : 'alert-circle-outline'} size={22} color={webNotice.success ? '#15803D' : '#B91C1C'} /><View style={{ flex: 1 }}><Text style={web.noticeTitle}>{webNotice.title}</Text><Text style={web.subtitle}>{webNotice.message}</Text></View></View>}
          {isWeb && saved && <TouchableOpacity accessibilityRole="button" style={web.returnButton} onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={18} color="#4F46E5" /><Text style={web.returnText}>Quay lại</Text></TouchableOpacity>}
          <View pointerEvents={isWeb && (saving || saved || loadFailed) ? 'none' : 'auto'} style={isWeb && web.grid}>
          {/* ===== Thông tin chính ===== */}
          <View style={[styles.section, isWeb && web.section, isWeb && web.fullSection]}>
            <Text style={styles.sectionTitle}>Thông tin chính</Text>

            <FormField label="Tiêu đề *" icon="briefcase-outline">
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                placeholder="VD: Senior Java Developer"
                placeholderTextColor="#D1D5DB"
                maxLength={255}
              />
            </FormField>

            <FormField label="Mô tả công việc *" icon="document-text-outline">
              <TextInput
                style={[styles.input, styles.textArea]}
                value={description}
                onChangeText={setDescription}
                placeholder="Mô tả chi tiết về vị trí tuyển dụng..."
                placeholderTextColor="#D1D5DB"
                multiline
                numberOfLines={5}
                textAlignVertical="top"
              />
            </FormField>

            <FormField label="Yêu cầu ứng viên *" icon="list-outline">
              <TextInput
                style={[styles.input, styles.textArea]}
                value={requirements}
                onChangeText={setRequirements}
                placeholder="Yêu cầu về kinh nghiệm, kỹ năng, bằng cấp..."
                placeholderTextColor="#D1D5DB"
                multiline
                numberOfLines={4}
                textAlignVertical="top"
              />
            </FormField>

            <FormField label="Phúc lợi" icon="gift-outline">
              <TextInput
                style={[styles.input, styles.textArea]}
                value={benefits}
                onChangeText={setBenefits}
                placeholder="Lương thưởng, bảo hiểm, du lịch..."
                placeholderTextColor="#D1D5DB"
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />
            </FormField>
          </View>

          {/* ===== Lương & kinh nghiệm ===== */}
          <View style={[styles.section, isWeb && web.section, isWeb && width >= webLayout.desktop && web.halfSection]}>
            <Text style={styles.sectionTitle}>Lương & kinh nghiệm</Text>

            <View style={styles.row}>
              <View style={styles.col}>
                <FormField label="Lương tối thiểu" icon="cash-outline">
                  <TextInput
                    style={styles.input}
                    value={salaryMin}
                    onChangeText={setSalaryMin}
                    placeholder="VD: 10000000"
                    placeholderTextColor="#D1D5DB"
                    keyboardType="number-pad"
                  />
                </FormField>
              </View>
              <View style={styles.col}>
                <FormField label="Lương tối đa" icon="cash-outline">
                  <TextInput
                    style={styles.input}
                    value={salaryMax}
                    onChangeText={setSalaryMax}
                    placeholder="VD: 30000000"
                    placeholderTextColor="#D1D5DB"
                    keyboardType="number-pad"
                  />
                </FormField>
              </View>
            </View>

            <FormField label="Đơn vị tiền tệ" icon="wallet-outline">
              <View style={styles.chipsWrap}>
                {CURRENCIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.chip, salaryCurrency === c && styles.chipActive]}
                    onPress={() => setSalaryCurrency(c)}
                  >
                    <Text style={[styles.chipText, salaryCurrency === c && styles.chipTextActive]}>
                      {c}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </FormField>

            <FormField label="Số năm kinh nghiệm" icon="trending-up-outline">
              <TextInput
                style={styles.input}
                value={yearsOfExperience}
                onChangeText={setYearsOfExperience}
                placeholder="VD: 3"
                placeholderTextColor="#D1D5DB"
                keyboardType="number-pad"
              />
            </FormField>
          </View>

          {/* ===== Cấp bậc & hình thức ===== */}
          <View style={[styles.section, isWeb && web.section, isWeb && width >= webLayout.desktop && web.halfSection]}>
            <Text style={styles.sectionTitle}>Cấp bậc & hình thức</Text>

            <FormField label="Cấp bậc (seniority) *" icon="bar-chart-outline">
              <View style={styles.chipsWrap}>
                {SENIORITIES.map((s) => (
                  <TouchableOpacity
                    key={s}
                    style={[styles.chip, seniority === s && styles.chipActive]}
                    onPress={() => setSeniority(s)}
                  >
                    <Text style={[styles.chipText, seniority === s && styles.chipTextActive]}>
                      {SENIORITY_LABELS[s]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </FormField>

            <FormField label="Hình thức làm việc *" icon="time-outline">
              <View style={styles.chipsWrap}>
                {JOB_TYPES.map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.chip, jobType === t && styles.chipActive]}
                    onPress={() => setJobType(t)}
                  >
                    <Text style={[styles.chipText, jobType === t && styles.chipTextActive]}>
                      {JOB_TYPE_LABELS[t]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </FormField>
          </View>

          {/* ===== Địa điểm ===== */}
          <View style={[styles.section, isWeb && web.section, isWeb && width >= webLayout.desktop && web.halfSection]}>
            <Text style={styles.sectionTitle}>Địa điểm</Text>

            <FormField label="Thành phố *" icon="location-outline">
              <TouchableOpacity
                style={styles.selectButton}
                onPress={() => setCityModalVisible(true)}
              >
                <Text style={city ? styles.selectText : styles.selectPlaceholder}>
                  {city ? getCityLabel(city) : 'Chọn thành phố'}
                </Text>
                <Ionicons name="chevron-down" size={18} color="#9CA3AF" />
              </TouchableOpacity>
            </FormField>

            <FormField label="Địa điểm chi tiết" icon="map-outline">
              <TextInput
                style={styles.input}
                value={location}
                onChangeText={setLocation}
                placeholder="VD: Quận 1, TP.HCM"
                placeholderTextColor="#D1D5DB"
                maxLength={255}
              />
            </FormField>
          </View>

          {/* ===== Kỹ năng & danh mục ===== */}
          <View style={[styles.section, isWeb && web.section, isWeb && width >= webLayout.desktop && web.halfSection]}>
            <Text style={styles.sectionTitle}>Kỹ năng & danh mục</Text>

            <FormField label="Kỹ năng yêu cầu" icon="construct-outline">
              <View style={styles.inputRow}>
                <TextInput
                  style={[styles.input, isWeb && { flex: 1, minWidth: 0 }]}
                  value={skillInput}
                  onChangeText={setSkillInput}
                  placeholder="VD: Java, Spring Boot..."
                  placeholderTextColor="#D1D5DB"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={handleAddSkill}
                />
                <TouchableOpacity
                  style={[styles.addButton, !skillInput.trim() && styles.addButtonDisabled]}
                  onPress={handleAddSkill}
                  disabled={!skillInput.trim()}
                >
                  <Ionicons name="add" size={24} color="#fff" />
                </TouchableOpacity>
              </View>
              {skills.length > 0 && (
                <View style={[styles.chipsWrap, styles.chipsMarginTop]}>
                  {skills.map((skill) => (
                    <View key={skill} style={styles.chip}>
                      <Text style={styles.chipText}>{skill}</Text>
                      <TouchableOpacity
                        onPress={() => handleRemoveSkill(skill)}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <Ionicons name="close-circle" size={16} color="#C7D2FE" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </FormField>

            <FormField label="Danh mục" icon="pricetag-outline">
              {categories.length > 0 ? (
                <View style={styles.chipsWrap}>
                  {categories.map((cat) => {
                    const selected = categoryIds.includes(cat.id);
                    return (
                      <TouchableOpacity
                        key={cat.id}
                        style={[styles.chip, selected && styles.chipActive]}
                        onPress={() => handleToggleCategory(cat.id)}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                          {selected ? '✓ ' : ''}{cat.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : (
                <Text style={styles.emptyPlaceholder}>Chưa có danh mục nào</Text>
              )}
            </FormField>
          </View>

          {/* ===== Ngày hết hạn ===== */}
          <View style={[styles.section, isWeb && web.section, isWeb && width >= webLayout.desktop && web.halfSection]}>
            <Text style={styles.sectionTitle}>Hạn nhận hồ sơ</Text>

            <FormField label="Ngày hết hạn *" icon="calendar-outline">
              <DateInput
                value={displayExpiryDate}
                onChangeText={setDisplayExpiryDate}
              />
            </FormField>
            <Text style={styles.hintText}>
              Job sẽ tự chuyển sang trạng thái hết hạn sau ngày này
            </Text>
            {isEdit &&
              originalExpiryDate != null &&
              originalExpiryDate < todayApiDate() &&
              convertDisplayToApiDate(displayExpiryDate) === originalExpiryDate && (
                <Text style={styles.warningText}>
                  Job này đã hết hạn — chọn ngày mới từ hôm nay trở đi để mở lại tuyển dụng
                </Text>
              )}
          </View>

          </View>
          {/* Bottom spacing với safe area */}
          <View style={{ height: 40 + insets.bottom }} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* ===== Modal chọn thành phố ===== */}
      <Modal
        visible={cityModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCityModalVisible(false)}
      >
        <View style={[styles.modalOverlay, isWeb && web.modalOverlay]}>
          <View style={[styles.modalContent, isWeb && web.modalContent]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn thành phố</Text>
              <TouchableOpacity onPress={() => setCityModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color="#6B7280" />
              </TouchableOpacity>
            </View>
            <FlatList
              data={CITIES}
              keyExtractor={(item) => item.value}
              contentContainerStyle={styles.modalList}
              renderItem={({ item }) => {
                const selected = city === item.value;
                return (
                  <TouchableOpacity
                    style={[styles.cityItem, selected && styles.cityItemActive]}
                    onPress={() => {
                      setCity(item.value);
                      setCityModalVisible(false);
                    }}
                  >
                    <Text style={[styles.cityItemText, selected && styles.cityItemTextActive]}>
                      {item.label}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark" size={18} color="#4F46E5" />
                    ) : null}
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ============================================================
//  DATE INPUT — Masked input DD/MM/YYYY
// ============================================================

/**
 * DateInput — Ô nhập ngày có mask DD/MM/YYYY.
 * - Chỉ cho nhập số
 * - Tự động thêm '/' sau 2 và 4 ký tự
 */
function DateInput({
  value,
  onChangeText,
}: {
  value: string;
  onChangeText: (text: string) => void;
}) {
  const handleChange = (text: string) => {
    const digits = text.replace(/\D/g, '');
    let formatted = '';
    for (let i = 0; i < digits.length && i < 8; i++) {
      if (i === 2 || i === 4) formatted += '/';
      formatted += digits[i];
    }
    onChangeText(formatted);
  };

  return (
    <TextInput
      style={styles.dateInput}
      value={value}
      onChangeText={handleChange}
      placeholder="DD / MM / YYYY"
      placeholderTextColor="#D1D5DB"
      keyboardType="number-pad"
      maxLength={10}
    />
  );
}

// ============================================================
//  DATE CONVERSION HELPERS
// ============================================================

/** Chuyển YYYY-MM-DD (API) → DD/MM/YYYY (hiển thị) */
function convertApiDateToDisplay(apiDate: string): string {
  if (!apiDate) return '';
  const parts = apiDate.split('-');
  if (parts.length !== 3) return apiDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/** Chuyển DD/MM/YYYY (hiển thị) → YYYY-MM-DD (API). Trả về null nếu chưa nhập đủ */
function convertDisplayToApiDate(display: string): string | null {
  if (!display || display.length < 10) return null;
  const parts = display.split('/');
  if (parts.length !== 3) return null;
  const [dd, mm, yyyy] = parts;
  if (dd.length !== 2 || mm.length !== 2 || yyyy.length !== 4) return null;
  return `${yyyy}-${mm}-${dd}`;
}

/** Ngày hôm nay dạng YYYY-MM-DD (so sánh chuỗi với expiryDate) */
function todayApiDate(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// ============================================================
//  HELPER COMPONENTS
// ============================================================

/** Form field wrapper — icon + label + children */
function FormField({
  label,
  icon,
  children,
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  children: React.ReactNode;
}) {
  return (
    <View style={styles.fieldContainer}>
      <View style={styles.fieldLabelRow}>
        <Ionicons name={icon} size={16} color="#6B7280" />
        <Text style={styles.fieldLabel}>{label}</Text>
      </View>
      {children}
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
    marginBottom: 16,
  },
  emptyPlaceholder: {
    fontSize: 14,
    color: '#D1D5DB',
    fontStyle: 'italic',
  },
  hintText: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: -6,
  },
  warningText: {
    fontSize: 12,
    color: '#DC2626',
    marginTop: 8,
  },

  // Field
  fieldContainer: { marginBottom: 16 },
  fieldLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: '#374151' },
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
  textArea: { minHeight: 90, paddingTop: 12 },

  // Row / col (lương min-max)
  row: { flexDirection: 'row', gap: 10 },
  col: { flex: 1 },

  // Chips (seniority, jobType, currency, categories)
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipsMarginTop: { marginTop: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  chipActive: { backgroundColor: '#EEF2FF' },
  chipText: { fontSize: 13, color: '#6B7280', fontWeight: '500' },
  chipTextActive: { color: '#4F46E5', fontWeight: '600' },

  // Input row (thêm kỹ năng)
  inputRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  addButton: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addButtonDisabled: { backgroundColor: '#C7D2FE' },

  // Select (city)
  selectButton: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectText: { fontSize: 15, color: '#111827' },
  selectPlaceholder: { fontSize: 15, color: '#D1D5DB' },

  // Date input
  dateInput: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#111827',
    letterSpacing: 2,
    fontVariant: ['tabular-nums'],
  },

  // Modal chọn thành phố
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '70%',
    paddingTop: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#111827' },
  modalList: { paddingVertical: 8 },
  cityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  cityItemActive: { backgroundColor: '#EEF2FF' },
  cityItemText: { fontSize: 15, color: '#374151' },
  cityItemTextActive: { color: '#4F46E5', fontWeight: '600' },
});

// Web-only overrides; original mobile styles and field order are retained.
const web = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14, paddingHorizontal: 28, paddingVertical: 18, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  back: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1, minWidth: 180 }, eyebrow: { color: '#64748B', fontSize: 10, fontWeight: '700', letterSpacing: 1.1, marginBottom: 6 }, title: { fontSize: 23, fontWeight: '700', color: '#17223B' },
  save: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46, paddingHorizontal: 18, backgroundColor: '#4F46E5', borderRadius: 12 }, saveText: { color: '#fff', fontSize: 14, fontWeight: '600' }, disabled: { opacity: 0.55 },
  content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 28 },
  intro: { marginBottom: 24 }, introTitle: { color: '#17223B', fontSize: 21, fontWeight: '700', marginBottom: 6 }, subtitle: { color: '#64748B', fontSize: 13, lineHeight: 21 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 20 }, section: { marginHorizontal: 0, marginTop: 0, padding: 24, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 18, width: '100%', shadowOpacity: 0, elevation: 0 }, halfSection: { flexBasis: '46%', flexGrow: 1 }, fullSection: { flexBasis: '100%' },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#FEF2F2', padding: 16, borderRadius: 12, marginBottom: 20 }, noticeSuccess: { backgroundColor: '#F0FDF4' }, noticeTitle: { color: '#334155', fontSize: 14, fontWeight: '700', marginBottom: 4 },
  returnButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginBottom: 16 }, returnText: { color: '#4F46E5', fontSize: 14, fontWeight: '600' },
  modalOverlay: { justifyContent: 'center', alignItems: 'center', padding: 20 }, modalContent: { width: '100%', maxWidth: 520, borderRadius: 20, maxHeight: '75%' },
});
