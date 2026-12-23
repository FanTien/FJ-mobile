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
  Image,
  Modal,
  FlatList,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, UpdateCompanyRequest } from '@/types';
import {
  getMyCompany,
  updateCompany,
  uploadCompanyLogo,
  uploadCompanyCover,
} from '@/services/companyService';
import { CITIES, getCityLabel } from '@/constants/cities';
import { Ionicons } from '@expo/vector-icons';
import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

// expo-image-picker: chọn ảnh từ thư viện (logo + ảnh bìa).
// Đã cài qua `npx expo install expo-image-picker` (tương thích Expo 54).
import * as ImagePicker from 'expo-image-picker';

type EditCompanyNav = NativeStackNavigationProp<RootStackParamList, 'EditCompany'>;

/**
 * Edit Company Screen — Cập nhật thông tin công ty + upload logo/ảnh bìa.
 * PUT /api/v1/companies/{companyId} + POST /{id}/logo + POST /{id}/cover
 */
export default function EditCompanyScreen() {
  const navigation = useNavigation<EditCompanyNav>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const [loadError, setLoadError] = useState('');

  // Loading state
  const [initialLoading, setInitialLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Company id — cần cho mọi request (update/upload logo/cover)
  const [companyId, setCompanyId] = useState<number | null>(null);

  // Image states (logo + cover)
  const [logoUrl, setLogoUrl] = useState<string | null>(null); // URL hiện tại trên server
  const [coverUrl, setCoverUrl] = useState<string | null>(null); // URL hiện tại trên server
  const [uploadingLogo, setUploadingLogo] = useState(false);   // Cờ đang upload logo
  const [uploadingCover, setUploadingCover] = useState(false); // Cờ đang upload ảnh bìa

  // Form fields — khởi tạo rỗng, fill từ company khi load xong
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [industry, setIndustry] = useState('');
  const [city, setCity] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [contactPosition, setContactPosition] = useState('');

  // Modal chọn thành phố
  const [cityModalVisible, setCityModalVisible] = useState(false);

  // Load company để pre-fill form
  const loadCompany = useCallback(async () => {
    if (isWeb) { setInitialLoading(true); setLoadError(''); }
    try {
      const company = await getMyCompany();
      setCompanyId(company.id);
      setLogoUrl(company.logoUrl ?? null);
      setCoverUrl(company.coverUrl ?? null);
      setName(company.name ?? '');
      setDescription(company.description ?? '');
      setWebsite(company.website ?? '');
      setCompanySize(company.companySize ?? '');
      setIndustry(company.industry ?? '');
      setCity(company.city ?? null);
      setAddress(company.address ?? '');
      setEmail(company.email ?? '');
      setPhone(company.phone ?? '');
      setFacebookUrl(company.facebookUrl ?? '');
      setLinkedinUrl(company.linkedinUrl ?? '');
      setContactPosition(company.contactPosition ?? '');
    } catch (err: any) {
      if (isWeb) setLoadError(err.response?.data?.message || 'Không thể tải thông tin công ty');
      else { Alert.alert('Lỗi', 'Không thể tải thông tin công ty'); navigation.goBack(); }
    } finally {
      setInitialLoading(false);
    }
  }, [navigation]);

  useEffect(() => {
    loadCompany();
  }, [loadCompany]);

  // ============================================================
  // Upload ảnh (logo / cover) — chọn từ thư viện rồi upload ngay
  // ============================================================

  /**
   * Chọn ảnh từ thư viện rồi upload lên server.
   * Dùng chung cho logo (vuông, aspect 1:1) và cover (ngang, aspect 16:9).
   *
   * @param kind 'logo' | 'cover' — quyết định endpoint + kiểu crop
   */
  const handlePickImage = async (kind: 'logo' | 'cover') => {
    if (companyId == null || (isWeb && (saving || uploadingLogo || uploadingCover))) return;

    // Lưu URL hiện tại để restore nếu upload thất bại
    const previous = kind === 'logo' ? logoUrl : coverUrl;

    try {
      // --- Request quyền truy cập thư viện ảnh (iOS bắt buộc) ---
      const libPerm = Platform.OS === 'web' ? { granted: true } : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!libPerm.granted) {
        Alert.alert('Lỗi', 'Bạn cần cấp quyền truy cập thư viện ảnh');
        return;
      }

      // --- Mở picker ---
      // allowsEditing: cho phép crop trước khi upload
      // aspect: [1,1] vuông (logo) / [16,9] ngang (ảnh bìa)
      // quality 0.8: nén ảnh để giảm dung lượng upload
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: kind === 'logo' ? [1, 1] : [16, 9],
        quality: 0.8,
      });

      // User huỷ chọn ảnh → không làm gì
      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];

      // Hiển thị preview local ngay lập tức (trước khi upload xong)
      if (kind === 'logo') {
        setLogoUrl(asset.uri);
        setUploadingLogo(true);
      } else {
        setCoverUrl(asset.uri);
        setUploadingCover(true);
      }

      // --- Upload lên server ---
      // Object { uri, name, type } là format FormData chuẩn của React Native
      const file = {
        uri: asset.uri,
        file: asset.file,
        name: asset.fileName ?? `${kind}-${Date.now()}.jpg`,
        type: asset.mimeType ?? 'image/jpeg',
      };
      const updated = kind === 'logo'
        ? await uploadCompanyLogo(companyId, file)
        : await uploadCompanyCover(companyId, file);

      // Upload thành công → lấy URL chính thức từ server
      if (kind === 'logo') setLogoUrl(updated.logoUrl);
      else setCoverUrl(updated.coverUrl);
    } catch (err: any) {
      // Upload fail → trả về ảnh cũ (không giữ preview local chưa được lưu)
      if (kind === 'logo') setLogoUrl(previous);
      else setCoverUrl(previous);
      const message =
        err.response?.data?.message || err.message || 'Không thể tải ảnh lên. Vui lòng thử lại.';
      Alert.alert('Lỗi', message);
    } finally {
      setUploadingLogo(false);
      setUploadingCover(false);
    }
  };

  // Validate & Save
  const handleSave = async () => {
    if (companyId == null || (isWeb && (saving || uploadingLogo || uploadingCover))) return;

    // Tên công ty bắt buộc (BE: nếu name != null sẽ update — nếu rỗng sẽ lỗi trắng)
    if (!name.trim()) {
      Alert.alert('Lỗi', 'Vui lòng nhập tên công ty');
      return;
    }

    setSaving(true);

    // BE chỉ cập nhật field KHÁC null (request.field() != null mới set).
    //   - Gửi '' (rỗng)  → BE SET thành rỗng  = XOÁ dữ liệu cũ
    //   - Gửi null       → BE BỎ QUA          = GIỮ NGUYÊN dữ liệu cũ
    // Đây là form "sửa toàn bộ" (đã pre-fill hết) nên user xoá trắng ô nào
    // nghĩa là muốn XOÁ ô đó → gửi '' trực tiếp (KHÔNG dùng `|| null`,
    // vì `'' || null` = null → BE giữ nguyên → xoá không có tác dụng!).
    // Riêng city là enum (bắt buộc hợp lệ) → null = giữ nguyên giá trị cũ.
    const request: UpdateCompanyRequest = {
      name: name.trim(),
      description: description.trim(),
      website: website.trim(),
      companySize: companySize.trim(),
      industry: industry.trim(),
      city: city,
      address: address.trim(),
      email: email.trim(),
      phone: phone.trim(),
      facebookUrl: facebookUrl.trim(),
      linkedinUrl: linkedinUrl.trim(),
      contactPosition: contactPosition.trim(),
    };

    try {
      await updateCompany(companyId, request);
      // Quay về CompanyProfileScreen kèm param updatedAt (timestamp) để
      // màn hình đó refetch data mới chắc chắn.
      // ⚠️ DÙNG popTo() THAY VÌ navigate(): React Navigation v7 — navigate()
      // khi screen đã trong stack sẽ PUSH thêm instance MỚI → user phải back
      // nhiều lần. popTo() = pop về screen đã tồn tại + cập nhật params.
      Alert.alert('Thành công', 'Cập nhật thông tin công ty thành công', [
        {
          text: 'OK',
          onPress: () =>
            navigation.popTo('CompanyProfile', {
              updatedAt: Date.now(),
            }),
        },
      ]);
    } catch (err: any) {
      const message = err.response?.data?.message || 'Có lỗi xảy ra, vui lòng thử lại';
      Alert.alert('Lỗi', message);
    } finally {
      setSaving(false);
    }
  };

  const webBusy = saving || uploadingLogo || uploadingCover;
  const webHeader = <View style={web.header}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" disabled={webBusy} onPress={() => navigation.goBack()} style={web.back}><Ionicons name="arrow-back" size={22} color="#475569" /></TouchableOpacity>
    <View style={web.heading}><Text style={web.eyebrow}>FINDJOB / HỒ SƠ CÔNG TY</Text><Text accessibilityRole="header" style={web.title}>Chỉnh sửa công ty</Text></View>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: webBusy || initialLoading || !!loadError, busy: saving }} disabled={webBusy || initialLoading || !!loadError} style={[web.save, (webBusy || initialLoading || !!loadError) && web.disabled]} onPress={handleSave}>{saving ? <ActivityIndicator color="#fff" /> : <Ionicons name="checkmark-outline" size={20} color="#fff" />}<Text style={web.saveText}>{saving ? 'Đang lưu…' : uploadingLogo || uploadingCover ? 'Đang tải ảnh…' : 'Lưu thay đổi'}</Text></TouchableOpacity>
  </View>;
  if (isWeb && loadError) return <View style={web.page}>{webHeader}<View style={styles.loadingContainer}><Text accessibilityRole="alert" style={web.error}>{loadError}</Text><TouchableOpacity accessibilityRole="button" style={web.save} onPress={loadCompany}><Text style={web.saveText}>Thử lại</Text></TouchableOpacity></View></View>;

  // ===== Render =====
  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        {isWeb ? webHeader : <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Chỉnh sửa công ty</Text>
          <View style={styles.headerBtn} />
        </View>}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      {isWeb ? webHeader : <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Ionicons name="close" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Chỉnh sửa công ty</Text>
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
      </View>}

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
          {isWeb && <View style={web.intro}><Text style={web.introTitle}>Xây dựng hình ảnh doanh nghiệp</Text><Text style={web.hint}>Các trường có dấu * là bắt buộc. Ảnh được lưu ngay khi tải lên; nút Lưu thay đổi lưu các thông tin bên dưới.</Text></View>}
          <View style={wide && web.columns}>
          <View style={wide && web.side}>
          {/* ===== Logo + Cover — đặt ở đầu form ===== */}
          <View style={[styles.section, styles.imageSection, isWeb && web.section]}>
            {/* Ảnh bìa (ngang) */}
            <Text style={styles.sectionTitle}>Ảnh bìa</Text>
            <TouchableOpacity
              style={styles.coverWrapper}
              onPress={() => handlePickImage('cover')}
              disabled={isWeb ? webBusy : uploadingCover}
              accessibilityRole="button" accessibilityLabel="Chọn ảnh bìa công ty"
              activeOpacity={0.8}
            >
              {coverUrl ? (
                <Image source={{ uri: coverUrl }} style={styles.coverImage} />
              ) : (
                <View style={styles.coverPlaceholder}>
                  <Ionicons name="image-outline" size={32} color="#9CA3AF" />
                  <Text style={styles.imageHint}>{isWeb ? 'Chọn ảnh bìa' : 'Chạm để chọn ảnh bìa'}</Text>
                </View>
              )}
              {uploadingCover ? (
                <View style={styles.uploadingOverlay}>
                  <ActivityIndicator color="#fff" />
                </View>
              ) : null}
            </TouchableOpacity>

            {/* Logo (vuông) */}
            <Text style={[styles.sectionTitle, styles.logoTitle]}>Logo công ty</Text>
            <TouchableOpacity
              style={styles.logoWrapper}
              onPress={() => handlePickImage('logo')}
              disabled={isWeb ? webBusy : uploadingLogo}
              accessibilityRole="button" accessibilityLabel="Chọn logo công ty"
              activeOpacity={0.8}
            >
              {logoUrl ? (
                <Image source={{ uri: logoUrl }} style={styles.logoImage} />
              ) : (
                <View style={styles.logoPlaceholder}>
                  <Ionicons name="business-outline" size={36} color="#9CA3AF" />
                </View>
              )}
              {/* Badge icon camera nhỏ ở góc phải dưới logo */}
              <View style={styles.logoBadge}>
                {uploadingLogo ? (
                  <ActivityIndicator size="small" color="#4F46E5" />
                ) : (
                  <Ionicons name="camera" size={14} color="#4F46E5" />
                )}
              </View>
            </TouchableOpacity>
            <Text style={styles.logoHint}>{isWeb ? 'Chọn logo · gợi ý ảnh vuông' : 'Chạm để đổi logo (tỉ lệ vuông)'}</Text>
          </View>

          </View>
          <View style={wide && web.main}>
          {/* Thông tin cơ bản */}
          <View style={[styles.section, isWeb && web.section]}>
            <Text style={styles.sectionTitle}>Thông tin cơ bản</Text>

            <FormField label="Tên công ty *" icon="business-outline">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="VD: Công ty TNHH ABC"
                placeholderTextColor="#D1D5DB"
                maxLength={255}
              />
            </FormField>

            <FormField label="Ngành nghề" icon="pricetag-outline">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={industry}
                onChangeText={setIndustry}
                placeholder="VD: Công nghệ thông tin"
                placeholderTextColor="#D1D5DB"
                maxLength={100}
              />
            </FormField>

            <FormField label="Quy mô công ty" icon="people-outline">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={companySize}
                onChangeText={setCompanySize}
                placeholder="VD: 50-100 nhân viên"
                placeholderTextColor="#D1D5DB"
                maxLength={50}
              />
            </FormField>

            <FormField label="Thành phố" icon="location-outline">
              {/* Nút mở modal chọn thành phố — hiển thị tên tiếng Việt */}
              <TouchableOpacity
                style={styles.selectButton}
                disabled={isWeb && saving}
                accessibilityRole="button" accessibilityLabel="Chọn thành phố"
                onPress={() => setCityModalVisible(true)}
              >
                <Text style={city ? styles.selectText : styles.selectPlaceholder}>
                  {city ? getCityLabel(city) : 'Chọn thành phố'}
                </Text>
                <Ionicons name="chevron-down" size={18} color="#9CA3AF" />
              </TouchableOpacity>
            </FormField>

            <FormField label="Địa chỉ" icon="home-outline">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={address}
                onChangeText={setAddress}
                placeholder="VD: 123 Nguyễn Huệ, Quận 1, TP.HCM"
                placeholderTextColor="#D1D5DB"
                maxLength={500}
              />
            </FormField>
          </View>

          {/* Liên hệ */}
          <View style={[styles.section, isWeb && web.section]}>
            <Text style={styles.sectionTitle}>Liên hệ</Text>

            <FormField label="Email" icon="mail-outline">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="contact@company.com"
                placeholderTextColor="#D1D5DB"
                keyboardType="email-address"
                autoCapitalize="none"
                maxLength={255}
              />
            </FormField>

            <FormField label="Số điện thoại" icon="call-outline">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="VD: 028 1234 5678"
                placeholderTextColor="#D1D5DB"
                keyboardType="phone-pad"
                maxLength={20}
              />
            </FormField>

            <FormField label="Chức vụ người liên hệ" icon="person-outline">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={contactPosition}
                onChangeText={setContactPosition}
                placeholder="VD: Trưởng phòng Nhân sự"
                placeholderTextColor="#D1D5DB"
                maxLength={255}
              />
            </FormField>
          </View>

          {/* Mạng xã hội & website */}
          <View style={[styles.section, isWeb && web.section]}>
            <Text style={styles.sectionTitle}>Website & mạng xã hội</Text>

            <FormField label="Website" icon="link-outline">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={website}
                onChangeText={setWebsite}
                placeholder="https://company.com"
                placeholderTextColor="#D1D5DB"
                keyboardType="url"
                autoCapitalize="none"
                maxLength={255}
              />
            </FormField>

            <FormField label="Facebook" icon="logo-facebook">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={facebookUrl}
                onChangeText={setFacebookUrl}
                placeholder="https://facebook.com/company"
                placeholderTextColor="#D1D5DB"
                keyboardType="url"
                autoCapitalize="none"
                maxLength={255}
              />
            </FormField>

            <FormField label="LinkedIn" icon="logo-linkedin">
              <TextInput
                editable={!isWeb || !saving}
                style={styles.input}
                value={linkedinUrl}
                onChangeText={setLinkedinUrl}
                placeholder="https://linkedin.com/company/abc"
                placeholderTextColor="#D1D5DB"
                keyboardType="url"
                autoCapitalize="none"
                maxLength={255}
              />
            </FormField>
          </View>

          {/* Giới thiệu */}
          <View style={[styles.section, isWeb && web.section]}>
            <Text style={styles.sectionTitle}>Giới thiệu công ty</Text>

            <FormField label="Mô tả" icon="document-text-outline">
              <TextInput
                editable={!isWeb || !saving}
                style={[styles.input, styles.textArea]}
                value={description}
                onChangeText={setDescription}
                placeholder="Giới thiệu về công ty, sứ mệnh, văn hoá..."
                placeholderTextColor="#D1D5DB"
                multiline
                numberOfLines={5}
                textAlignVertical="top"
                maxLength={5000}
              />
            </FormField>
          </View>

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
        <View style={[styles.modalOverlay, isWeb && web.overlay]}>
          <View style={[styles.modalContent, isWeb && web.dialog]}>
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

  // Image section
  imageSection: { alignItems: 'center' },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
    alignSelf: 'flex-start',
  },
  logoTitle: { marginTop: 20 },
  coverWrapper: {
    width: '100%',
    height: 140,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
  },
  coverImage: { width: '100%', height: 140 },
  coverPlaceholder: {
    width: '100%',
    height: 140,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  imageHint: { fontSize: 13, color: '#9CA3AF' },
  uploadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoWrapper: {
    width: 96,
    height: 96,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
    marginTop: 8,
  },
  logoImage: { width: 96, height: 96 },
  logoPlaceholder: {
    width: 96,
    height: 96,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#E5E7EB',
  },
  logoHint: {
    marginTop: 10,
    fontSize: 13,
    color: '#6B7280',
  },

  // Section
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

  // Field
  fieldContainer: {
    marginBottom: 16,
    alignSelf: 'stretch',
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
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
  textArea: {
    minHeight: 110,
    paddingTop: 12,
  },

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

  // Modal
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

// Web-only overrides. Native keeps the existing form and image-picker behavior.
const web = StyleSheet.create({
 page: { flex: 1, backgroundColor: '#F4F6FB' }, header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14, paddingHorizontal: 24, paddingVertical: 18, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }, back: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#F8FAFC' }, heading: { flex: 1, minWidth: 180 }, eyebrow: { color: '#64748B', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 6 }, title: { fontSize: 23, color: '#17223B', fontWeight: '700' }, save: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderRadius: 12, paddingHorizontal: 18, backgroundColor: '#4F46E5' }, saveText: { color: '#fff', fontSize: 14, fontWeight: '600' }, disabled: { opacity: 0.55 },
 content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: 20 }, intro: { marginBottom: 24 }, introTitle: { fontSize: 21, fontWeight: '700', color: '#17223B', marginBottom: 8 }, hint: { color: '#64748B', fontSize: 13, lineHeight: 22 }, columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 }, side: { width: 330, minWidth: 0 }, main: { flex: 1, minWidth: 0 }, section: { marginHorizontal: 0, marginTop: 0, marginBottom: 20, padding: 22, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16, shadowOpacity: 0, elevation: 0 }, overlay: { justifyContent: 'center', alignItems: 'center', padding: 20 }, dialog: { width: '100%', maxWidth: 520, borderRadius: 18 }, error: { color: '#B91C1C', padding: 20, textAlign: 'center' },
});
