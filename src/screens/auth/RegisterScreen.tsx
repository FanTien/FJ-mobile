import { resumeAfterLogin } from '@/navigation/webLinking';
import { oauthOrigin } from '@/config/environment';
import React, { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useNavigation } from '@react-navigation/native'; 
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types'; 
import { register, exchangeTicket } from '@/services/auth';
import { navigateToOtp } from '@/services/otpNavigation';
import { OTP_SUCCESS_CODES } from '@/config/otpCodes';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';

/**
 * Kiểm tra và hoàn tất OAuth authentication session đang chờ
 * khi app được mở lại từ OAuth redirect.
 *
 * Ví dụ:
 * App → Google Login → Google redirect về app
 * → hàm này xử lý session OAuth đang chờ.
 *
 * Gọi ở module scope để chạy ngay khi module được load,
 * trước khi React render UI.
 */
if (Platform.OS !== 'web') WebBrowser.maybeCompleteAuthSession();

// Type của navigation dùng riêng cho màn hình Register (giúp TS biết được
// màn hình này có thể navigate tới những màn hình nào trong RootStackParamList).
type RegisterNav = NativeStackNavigationProp<RootStackParamList, 'Register'>;

// Loại tài khoản khi đăng ký: USER = Người tìm việc, EMPLOYER = Nhà tuyển dụng.
type AccountType = 'USER' | 'EMPLOYER';

export default function RegisterScreen() {
  const navigation = useNavigation<RegisterNav>();

  /**
   * State của form
   */
  const [form, setForm] = useState({
    fullName: '',          // Họ và tên
    username: '',          // Tên đăng nhập (unique)
    email: '',             // Email nhận OTP
    password: '',          // Mật khẩu
    confirmPassword: '',   // Nhập lại mật khẩu (để chắc chắn không gõ nhầm)
    accountType: 'USER' as AccountType, // Loại tài khoản: mặc định là Người tìm việc
    companyName: '',       // Chỉ dùng khi chọn EMPLOYER (tên công ty sẽ đăng ký)
  });
  const [error, setError] = useState(''); // Chuỗi lỗi hiển thị dưới form (rỗng = không có lỗi)
  const [loading, setLoading] = useState(false); // Cờ đang gọi API → hiện spinner + khoá nút

  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [visiblePasswords, setVisiblePasswords] = useState({ password: false, confirmPassword: false });
  const inputs = useRef<Partial<Record<string, TextInput | null>>>({});

  //  Đăng ký bằng GOOGLE — luồng backend-driven (giống hệt LoginScreen)
  const handleGoogleRegister = async () => {
    setLoading(true);
    setError('');
    try {
      const apiUrl = oauthOrigin;
      // Web dùng đúng path backend mặc định redirect về (oauth-callback);
      // native vẫn dùng deep link findjob://oauth/callback.
      const redirectUrl = Platform.OS === 'web'
        ? window.location.origin + '/oauth-callback'
        : Linking.createURL('oauth/callback');

      // URL của backend để bắt đầu OAuth. Truyền kèm return_url để BACKEND biết
      // phải quay về deep link nào của app sau khi xong (backend không đoán được
      // URL của app đang chạy trên Expo Go nên app phải tự khai báo).
      const authUrl = `${apiUrl}/oauth2/authorization/google?return_url=${encodeURIComponent(redirectUrl)}`;

      // Mở trình duyệt (in-app browser) đến trang Google của backend.
      // await: chờ user đăng nhập xong thì browser mới đóng và trả về kết quả.
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);

      // result.type === 'success' → backend đã redirect về đúng deep link của app.
      if (result.type === 'success' && result.url) {
        // Bẻ URL thành các query params — backend gắn ticket (hoặc error) vào đây.
        const { queryParams } = Linking.parse(result.url);
        const ticket = queryParams?.ticket as string | undefined;
        const oauthError = queryParams?.error as string | undefined;

        if (ticket) {
          // Gửi ticket lên backend để đổi lấy accessToken + refreshToken
          // (hàm này tự lưu token vào bộ nhớ của app).
          await exchangeTicket(ticket);
          // Đăng nhập thành công → reset toàn bộ stack về màn hình Home
          // (reset thay vì navigate để user không bấm Back quay lại màn hình đăng ký).
          if (Platform.OS === 'web' && resumeAfterLogin()) return;
          navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
          return;
        }

        // Không có ticket → Google thất bại (backend trả error code) hoặc lỗi lạ.
        setError(oauthError
          ? `Đăng ký Google thất bại (mã ${oauthError})`
          : 'Không nhận được ticket từ server');
      }
    } catch (err: any) {
      // Lỗi mạng / backend 4xx-5xx → ưu tiên lấy message từ response của backend.
      setError(err.response?.data?.message || 'Đăng ký Google thất bại');
    } finally {
      setLoading(false); // Luôn tắt spinner dù thành công hay thất bại
    }
  };

  // Hàm dùng chung để cập nhật 1 trường bất kỳ trong object form.
  // field = tên trường (vd: 'email'), value = giá trị mới user vừa gõ.
  // setForm((prev) => ({ ...prev, [field]: value })): giữ nguyên các trường khác,
  // chỉ thay đổi đúng trường được chỉ định (spread ...prev rồi ghi đè 1 key).
  const updateField = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  //  Đăng ký bằng FORM
  const handleRegister = async () => {
    setError('');

    // --- Validate 1: đủ các trường bắt buộc? ---
    if (!form.fullName || !form.username || !form.email || !form.password || !form.confirmPassword) {
      setError('Vui lòng điền đầy đủ thông tin');
      return; // return sớm -> không gửi request
    }

    // --- Validate 2: mật khẩu nhập 2 lần phải khớp nhau ---
    if (form.password !== form.confirmPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }

    // --- Validate 3: nếu là Nhà tuyển dụng thì bắt buộc có tên công ty ---
    // .trim() để loại bỏ khoảng trắng thừa 2 đầu (vd: user gõ "  ABC  " -> "ABC").
    if (form.accountType === 'EMPLOYER' && !form.companyName.trim()) {
      setError('Vui lòng nhập tên công ty');
      return;
    }

    // Vượt qua hết validate -> bật spinner và gọi API đăng ký.
    setLoading(true);
    try {
      // Gọi API /api/v1/auth/register.
      // Lưu ý: companyName chỉ gửi khi là EMPLOYER, còn USER thì gửi undefined
      const res = await register(
        form.email, form.username, form.password, form.confirmPassword,
        form.fullName, form.accountType,
        form.accountType === 'EMPLOYER' ? form.companyName.trim() : undefined,
      );

      // Backend dùng các mã code khác nhau để phân biệt trạng thái OTP.
      // Đăng ký xong chưa active: user PHẢI verify OTP gửi về email.
      const code = res.code;

      // Nhóm mã "OTP CÒN HẠN" -> đưa sang màn hình VerifyOtp để nhập mã.
      // (Các hằng số này nằm trong config/otpCodes.ts — đọc comment ở đó để
      //  hiểu từng mã nói lên điều gì: mới tạo OTP / đang trong cooldown / ...)
      if (
        code === OTP_SUCCESS_CODES.NEW_OTP_CREATED ||
        code === OTP_SUCCESS_CODES.OTP_ATTEMPTS_LIMIT_NOT_REACHED_COOLDOWN_ACTIVE ||
        code === OTP_SUCCESS_CODES.OTP_ATTEMPTS_LIMIT_NOT_REACHED_OTP_NOT_EXPIRED ||
        code === OTP_SUCCESS_CODES.OTP_ATTEMPTS_LIMIT_REACHED_COOLDOWN_ACTIVE ||
        code === OTP_SUCCESS_CODES.OTP_ATTEMPTS_LIMIT_REACHED_AND_WRONG_NOT_REACHED ||
        code === OTP_SUCCESS_CODES.OTP_ATTEMPTS_LIMIT_NOT_REACHED_AND_WRONG_LIMIT_REACHED
      ) {
        // Truyền các thông số OTP xuống màn hình VerifyOtp qua route params,
        // để màn hình đó hiển thị đếm ngược + giới hạn nhập sai cho đúng.
        // ?? là fallback: nếu backend không trả thì dùng giá trị mặc định.
        navigateToOtp(navigation, {
          pendingToken: res.pendingToken ?? '',  // Token tạm để chứng minh "đúng người" khi gửi mã OTP
          otpExpiresIn: res.otpExpiresIn ?? 300, // Số giây OTP còn sống (mặc định 5 phút)
          cooldownRemaining: res.cooldownRemaining ?? 0, // Giây phải chờ trước khi gửi lại OTP
          wrongRemaining: res.wrongRemaining ?? 5,       // Số lần nhập sai còn lại trước khi bị khoá
        });
      } else {
        // Nhóm mã "BỊ CHẶN" (vd: hết lượt nhập sai / hết thời gian) — vẫn điều
        // hướng sang VerifyOtp nhưng truyền giá trị 0 để màn hình đó biết tài
        // khoản đang bị chặn và hiển thị thông báo tương ứng.
        navigateToOtp(navigation, {
          pendingToken: res.pendingToken ?? '',
          otpExpiresIn: res.otpExpiresIn ?? 0,
          cooldownRemaining: res.cooldownRemaining ?? 0,
          wrongRemaining: res.wrongRemaining ?? 0,
        });
      }
    } catch (err: any) {
      const errData = err.response?.data;
      if (errData?.errors) {
        // Backend validate bean (vd: email sai format) → trả về object errors:
        // { "email": ["..."], "password": ["..."] }. Ta gộp tất cả các chuỗi
        // lỗi lại thành 1 chuỗi dài, ngăn cách bởi "; " để hiển thị 1 lần.
        const messages = Object.values(errData.errors).flat().join('; ');
        setError(messages);
      } else {
        // Lỗi khác (vd: username đã tồn tại) → lấy message chung của backend.
        setError(errData?.message || 'Đăng ký thất bại. Vui lòng thử lại.');
      }
    } finally {
      setLoading(false); // Tắt spinner dù thành công hay lỗi
    }
  };

  const fields: {
    key: 'companyName' | 'fullName' | 'username' | 'email' | 'password' | 'confirmPassword';
    label: string;
    placeholder: string;
    icon: React.ComponentProps<typeof Ionicons>['name'];
  }[] = [
    ...(form.accountType === 'EMPLOYER'
      ? [{ key: 'companyName' as const, label: 'Tên công ty', placeholder: 'Nhập tên công ty của bạn', icon: 'business-outline' as const }]
      : []),
    { key: 'fullName', label: 'Họ và tên', placeholder: 'Nhập họ và tên của bạn', icon: 'person-outline' },
    { key: 'username', label: 'Tên đăng nhập', placeholder: 'Chọn tên đăng nhập', icon: 'at-outline' },
    { key: 'email', label: 'Email', placeholder: 'ban@example.com', icon: 'mail-outline' },
    { key: 'password', label: 'Mật khẩu', placeholder: 'Tối thiểu 8 ký tự', icon: 'lock-closed-outline' },
    { key: 'confirmPassword', label: 'Xác nhận mật khẩu', placeholder: 'Nhập lại mật khẩu', icon: 'shield-checkmark-outline' },
  ];

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.inner}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.brand}>
          <View style={styles.brandIcon}>
            <Ionicons name="briefcase-outline" size={26} color="#fff" />
          </View>
          <Text style={styles.brandName}>FindJob<Text style={styles.brandDot}>.</Text></Text>
        </View>
        <Text style={styles.tagline}>Cơ hội mới, khởi đầu mới.</Text>

        <View style={styles.card}>
          <View style={styles.welcomeIcon}>
            <Ionicons name="person-add-outline" size={25} color="#4F46E5" />
          </View>
          <Text accessibilityRole="header" style={styles.title}>Tạo tài khoản mới</Text>
          <Text style={styles.subtitle}>Bắt đầu hành trình của bạn cùng FindJob.</Text>

          <Text style={styles.label}>Bạn đang tìm kiếm điều gì?</Text>
          <View style={styles.accountChoices}>
            {([
              { type: 'USER', label: 'Tìm việc làm', icon: 'search-outline' },
              { type: 'EMPLOYER', label: 'Tuyển nhân tài', icon: 'business-outline' },
            ] as const).map((option) => {
              const selected = form.accountType === option.type;
              return (
                <TouchableOpacity
                  key={option.type}
                  accessibilityRole="radio"
                  accessibilityLabel={option.type === 'USER' ? 'Người tìm việc' : 'Nhà tuyển dụng'}
                  accessibilityState={{ checked: selected, disabled: loading }}
                  style={[styles.typeButton, selected && styles.typeButtonActive]}
                  onPress={() => updateField('accountType', option.type)}
                  disabled={loading}
                  activeOpacity={0.75}
                >
                  <Ionicons name={option.icon} size={23} color={selected ? '#4F46E5' : '#64748B'} />
                  <Text style={[styles.typeText, selected && styles.typeTextActive]}>{option.label}</Text>
                  {selected && <Ionicons name="checkmark-circle" size={16} color="#4F46E5" style={styles.selectedMark} />}
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.accountHint}>
            {form.accountType === 'USER'
              ? 'Khám phá công việc phù hợp với bạn.'
              : 'Kết nối công ty của bạn với ứng viên phù hợp.'}
          </Text>

          {fields.map((field, index) => {
            const secret = field.key === 'password' || field.key === 'confirmPassword';
            const passwordKey = field.key === 'confirmPassword' ? 'confirmPassword' : 'password';
            const isVisible = secret && visiblePasswords[passwordKey];
            const focused = focusedField === field.key;
            const last = index === fields.length - 1;
            return (
              <View key={field.key}>
                <Text style={styles.label}>{field.label}</Text>
                <View style={[styles.inputRow, focused && styles.inputFocused]}>
                  <Ionicons name={field.icon} size={20} color={focused ? '#4F46E5' : '#94A3B8'} />
                  <TextInput
                    ref={(input) => { inputs.current[field.key] = input; }}
                    style={styles.input}
                    accessibilityLabel={field.label}
                    placeholder={field.placeholder}
                    placeholderTextColor="#94A3B8"
                    value={form[field.key]}
                    onChangeText={(value) => updateField(field.key, value)}
                    onFocus={() => setFocusedField(field.key)}
                    onBlur={() => setFocusedField(null)}
                    autoCapitalize={field.key === 'fullName' || field.key === 'companyName' ? 'words' : 'none'}
                    autoCorrect={false}
                    keyboardType={field.key === 'email' ? 'email-address' : 'default'}
                    autoComplete={secret ? 'new-password' : field.key === 'email' ? 'email' : field.key === 'fullName' ? 'name' : field.key === 'username' ? 'username-new' : 'off'}
                    secureTextEntry={secret && !isVisible}
                    editable={!loading}
                    returnKeyType={last ? 'done' : 'next'}
                    onSubmitEditing={() => {
                      if (loading) return;
                      if (last) handleRegister();
                      else inputs.current[fields[index + 1].key]?.focus();
                    }}
                  />
                  {secret && (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={isVisible ? 'Ẩn ' + field.label.toLowerCase() : 'Hiện ' + field.label.toLowerCase()}
                      style={styles.eyeButton}
                      onPress={() => setVisiblePasswords((previous) => ({ ...previous, [passwordKey]: !previous[passwordKey] }))}
                      disabled={loading}
                    >
                      <Ionicons name={isVisible ? 'eye-off-outline' : 'eye-outline'} size={21} color="#64748B" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}

          {error ? (
            <View style={styles.errorBox} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={20} color="#B91C1C" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleRegister}
            disabled={loading}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Đăng ký tài khoản"
            accessibilityState={{ disabled: loading, busy: loading }}
          >
            {loading ? <ActivityIndicator color="#fff" /> : (
              <>
                <Text style={styles.buttonText}>Tạo tài khoản</Text>
                <Ionicons name="arrow-forward" size={19} color="#fff" />
              </>
            )}
          </TouchableOpacity>
          <Text style={styles.otpHint}>Bạn sẽ nhận mã xác thực qua email sau khi đăng ký.</Text>

          {form.accountType === 'USER' && (
            <>
              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>hoặc tiếp tục với</Text>
                <View style={styles.dividerLine} />
              </View>
              <TouchableOpacity
                style={[styles.googleButton, loading && styles.buttonDisabled]}
                onPress={handleGoogleRegister}
                disabled={loading}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Đăng ký với Google"
                accessibilityState={{ disabled: loading }}
              >
                <Ionicons name="logo-google" size={20} color="#4285F4" />
                <Text style={styles.googleButtonText}>Đăng ký với Google</Text>
              </TouchableOpacity>
            </>
          )}
          <View style={styles.loginRow}>
            <Text style={styles.linkText}>Đã có tài khoản?</Text>
            <TouchableOpacity
              style={styles.linkButton}
              onPress={() => navigation.goBack()}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Quay lại đăng nhập"
            >
              <Text style={styles.linkHighlight}>Đăng nhập</Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.footer}>
          <Ionicons name="compass-outline" size={16} color="#64748B" />
          <Text style={styles.footerText}>Kết nối hôm nay. Vững bước ngày mai.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F3FC' },
  inner: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 32, width: '100%', maxWidth: 540, alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  brandIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 30, fontWeight: '800', letterSpacing: -1, color: '#18223B' },
  brandDot: { color: '#4F46E5' },
  tagline: { color: '#64748B', fontSize: 14, textAlign: 'center', marginTop: 10, marginBottom: 28 },
  card: { backgroundColor: '#fff', borderRadius: 24, borderWidth: 1, borderColor: '#E4E7F4', padding: 24, shadowColor: '#273267', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.06, shadowRadius: 24, elevation: 3 },
  welcomeIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  title: { fontSize: 25, fontWeight: '700', letterSpacing: -0.6, color: '#17223B', marginBottom: 8 },
  subtitle: { fontSize: 14, lineHeight: 22, color: '#64748B', marginBottom: 26 },
  label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 8 },
  accountChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  typeButton: { flexGrow: 1, flexBasis: 140, alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 92, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: '#DDE3EE', backgroundColor: '#F8FAFC' },
  typeButtonActive: { borderColor: '#6366F1', backgroundColor: '#EEF2FF' },
  typeText: { fontSize: 13, fontWeight: '600', color: '#64748B', textAlign: 'center' },
  typeTextActive: { color: '#4F46E5' },
  selectedMark: { position: 'absolute', top: 8, right: 8 },
  accountHint: { fontSize: 12, lineHeight: 18, color: '#64748B', marginTop: 10, marginBottom: 24 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#DDE3EE', backgroundColor: '#F8FAFC', borderRadius: 12, paddingLeft: 14, marginBottom: 18, minHeight: 54 },
  inputFocused: { borderColor: '#6366F1', backgroundColor: '#fff' },
  input: { flex: 1, minWidth: 0, minHeight: 52, paddingVertical: 14, paddingHorizontal: 12, fontSize: 15, color: '#17223B', ...Platform.select({ web: { outlineWidth: 0 } }) },
  eyeButton: { minWidth: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#FEF2F2', borderRadius: 10, padding: 12, marginBottom: 14 },
  errorText: { flex: 1, color: '#B91C1C', fontSize: 13, lineHeight: 20 },
  button: { flexDirection: 'row', gap: 10, backgroundColor: '#4F46E5', borderRadius: 12, minHeight: 54, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  otpHint: { fontSize: 12, lineHeight: 18, textAlign: 'center', color: '#64748B', marginTop: 12 },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: 22 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#E8ECF3' },
  dividerText: { marginHorizontal: 12, color: '#64748B', fontSize: 12 },
  googleButton: { flexDirection: 'row', gap: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#DDE3EE', borderRadius: 12, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  googleButtonText: { color: '#334155', fontSize: 14, fontWeight: '600' },
  loginRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', marginTop: 20, columnGap: 4 },
  linkButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  linkText: { color: '#64748B', fontSize: 13 },
  linkHighlight: { color: '#4F46E5', fontSize: 13, fontWeight: '700' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 24 },
  footerText: { flexShrink: 1, color: '#64748B', fontSize: 12, textAlign: 'center' },
});
