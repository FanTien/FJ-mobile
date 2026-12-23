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
  ScrollView,
  Keyboard,
  Platform,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';
import { login, exchangeTicket } from '@/services/auth';
import { storage } from '@/services/storage';
import { navigateToOtp } from '@/services/otpNavigation';
import type { LoginInactiveResponse } from '@/types';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';

/**
 * Hoàn tất OAuth authentication session nếu app vừa được mở lại
 * từ OAuth redirect/callback.
 *
 * Ví dụ:
 * 1. App mở trình duyệt để đăng nhập Google.
 * 2. Google redirect về app thông qua redirect URI.
 * 3. App được mở lại → gọi hàm này để Expo xử lý
 *    authentication session đang chờ.
 */
if (Platform.OS !== 'web') WebBrowser.maybeCompleteAuthSession();

/**
 * Khai báo Navigation object đang ở màn hình Login, và nó chỉ được phép navigate 
 * tới những route được khai báo trong RootStackParamList.
 */
type LoginNav = NativeStackNavigationProp<RootStackParamList, 'Login'>;

/**
 * LoginScreen — Component đăng nhập chính.
 *
 * State quản lý:
 *   - email / password: dữ liệu form
 *   - error: thông báo lỗi (hiển thị dưới input)
 *   - loading: trạng thái đang gọi API (hiển thị spinner)
 */
export default function LoginScreen() {
  const navigation = useNavigation<LoginNav>();

  // ---- State form ----
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<'email' | 'password' | null>(null);
  const passwordInput = useRef<TextInput>(null);

  const handleGoogleLogin = async () => {
    Keyboard.dismiss();
    setLoading(true);
    setError('');
    try {
      // Lấy API URL từ env (EXPO_PUBLIC_API_URL)
      const apiUrl = oauthOrigin;

      // Web dùng đúng path backend mặc định redirect về (APP_OAUTH2_REDIRECT_URL
      // = http://localhost:5173/oauth-callback) để popup expo-web-browser nhận
      // được ticket. Native vẫn dùng deep link findjob://oauth/callback.
      const redirectUrl = Platform.OS === 'web'
        ? window.location.origin + '/oauth-callback'
        : Linking.createURL('oauth/callback');

      // URL đầy đủ để mở browser:
      //   BE/oauth2/authorization/google?return_url=findjob%3A%2F%2Foauth%2Fcallback
      const authUrl = `${apiUrl}/oauth2/authorization/google?return_url=${encodeURIComponent(redirectUrl)}`;

      // Mở system browser (Safari / Chrome Custom Tab): Mở authUrl trong trình duyệt để user 
      // đăng nhập/authorize, sau đó chờ đến khi OAuth redirect về redirectUrl, rồi trả kết 
      // quả về cho app.

      // openAuthSessionAsync() trả về kết quả khi user:
      //   - Đăng nhập thành công → result.type === 'success'
      //   - Tự đóng browser → result.type === 'cancel' / 'dismiss'
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);

      // ---- Xử lý kết quả từ browser ----
      if (result.type === 'success' && result.url) {
        // Parse URL để lấy query params
        // Ví dụ: findjob://oauth/callback?ticket=abc123
        const { queryParams } = Linking.parse(result.url);
        const ticket = queryParams?.ticket as string | undefined;
        const oauthError = queryParams?.error as string | undefined;

        if (ticket) {
          // Có ticket -> exchange lấy JWT
          // exchangeTicket: gọi API /api/v1/auth/exchange-ticket
          // -> nhận accessToken + refreshToken
          // -> tự động lưu vào memory + SecureStore
          await exchangeTicket(ticket);

          // Reset navigation stack: chỉ còn màn Home
          // (user KHÔNG THỂ bấm back để quay lại Login)
          if (Platform.OS === 'web' && resumeAfterLogin()) return;
          navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
          return;
        }

        // Có URL nhưng không có ticket → lỗi
        setError(oauthError
          ? `Đăng nhập Google thất bại (mã ${oauthError})`
          : 'Không nhận được ticket từ server');
      }
      // result.type === 'cancel' / 'dismiss':
      //   User tự đóng browser → không báo lỗi, chỉ bỏ qua
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Đăng nhập Google thất bại');
    } finally {
      setLoading(false);
    }
  };

  // ================================================================
  // handleLogin — Đăng nhập bằng form (email + password)
  // ================================================================
  // Cách hoạt động:
  //   1. Validate: email và password không được để trống
  //   2. Tạo/tái sử dụng deviceId (UUID duy nhất cho thiết bị)
  //   3. Gọi API login(email, password, deviceId, 'Android')
  //   4. Xử lý kết quả:
  //      a. Nếu tài khoản chưa active → navigate sang VerifyOtp
  //      b. Nếu active → lưu token → reset về Home
  const handleLogin = async () => {
    Keyboard.dismiss();
    setError('');

    // ---- Validate cơ bản ----
    if (!email || !password) {
      setError('Vui lòng nhập email và mật khẩu');
      return;
    }

    setLoading(true);
    try {
      // ---- Tạo / lấy deviceId ----
      // deviceId là UUID duy nhất cho mỗi thiết bị.
      // Dùng để:
      //   - BE phân biệt các thiết bị của cùng 1 user
      //   - Hỗ trợ force logout thiết bị khác
      // Lưu trong SecureStore (mã hoá), persist giữa các lần mở app.
      let deviceId = await storage.getDeviceId();
      if (!deviceId) {
        // Tạo UUID v4 mới nếu chưa có
        deviceId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = Math.random() * 16 | 0;
          return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
        });
        await storage.setDeviceId(deviceId);
      }

      // ---- Gọi API login ----
      // res có thể là:
      //   1. AuthResponse (có accessToken + refreshToken) — tài khoản active
      //   2. LoginInactiveResponse (có pendingToken) — chưa verify OTP
      const deviceName = Platform.OS === 'web' ? 'Web' : Platform.OS === 'ios' ? 'iOS' : 'Android';
      const res = await login(email, password, deviceId, deviceName);

      // ---- Trường hợp: tài khoản chưa active ----
      // Nếu response có pendingToken → user chưa verify OTP
      // Chuyển sang màn hình VerifyOtp với pendingToken
      if ('pendingToken' in res && res.pendingToken) {
        const inactive = res as LoginInactiveResponse;
        navigateToOtp(navigation, {
          pendingToken: inactive.pendingToken!,
          otpExpiresIn: inactive.otpExpiresIn ?? 300,        // Mặc định 5 phút
          cooldownRemaining: inactive.cooldownRemaining ?? 0,  // Thời gian chờ giữa các lần gửi OTP
          wrongRemaining: inactive.wrongRemaining ?? 5,       // Số lần nhập sai còn lại
        });
        return;
      }

      // ---- Trường hợp: login thành công ----
      // AuthService.login() đã tự động lưu accessToken vào memory
      // và refreshToken vào SecureStore bên trong.
      if (Platform.OS === 'web' && resumeAfterLogin()) return;
      navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
    } catch (err: any) {
      // Lỗi từ API (401, 400, 500, ...)
      // Ưu tiên lấy message từ response body
      // Nếu không có thì dùng message mặc định
      setError(err.response?.data?.message || 'Đăng nhập thất bại. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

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
            <Ionicons name="log-in-outline" size={26} color="#4F46E5" />
          </View>
          <Text accessibilityRole="header" style={styles.title}>Chào mừng trở lại!</Text>
          <Text style={styles.subtitle}>Đăng nhập để tiếp tục hành trình của bạn.</Text>

          <Text style={styles.label}>Email</Text>
          <View style={[styles.inputRow, focusedField === 'email' && styles.inputFocused]}>
            <Ionicons name="mail-outline" size={20} color={focusedField === 'email' ? '#4F46E5' : '#94A3B8'} />
            <TextInput
              style={styles.input}
              accessibilityLabel="Email"
              placeholder="ban@example.com"
              placeholderTextColor="#94A3B8"
              value={email}
              onChangeText={setEmail}
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField(null)}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              returnKeyType="next"
              onSubmitEditing={() => passwordInput.current?.focus()}
              editable={!loading}
            />
          </View>

          <Text style={styles.label}>Mật khẩu</Text>
          <View style={[styles.inputRow, focusedField === 'password' && styles.inputFocused]}>
            <Ionicons name="lock-closed-outline" size={20} color={focusedField === 'password' ? '#4F46E5' : '#94A3B8'} />
            <TextInput
              ref={passwordInput}
              style={styles.input}
              accessibilityLabel="Mật khẩu"
              placeholder="Nhập mật khẩu của bạn"
              placeholderTextColor="#94A3B8"
              value={password}
              onChangeText={setPassword}
              onFocus={() => setFocusedField('password')}
              onBlur={() => setFocusedField(null)}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="password"
              returnKeyType="done"
              onSubmitEditing={() => { if (!loading) handleLogin(); }}
              editable={!loading}
            />
            <TouchableOpacity
              style={styles.eyeButton}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              onPress={() => setShowPassword((value) => !value)}
              disabled={loading}
            >
              <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={21} color="#64748B" />
            </TouchableOpacity>
          </View>

          {error ? (
            <View style={styles.errorBox} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={20} color="#B91C1C" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Đăng nhập"
            accessibilityState={{ disabled: loading, busy: loading }}
            style={[styles.button, loading && styles.buttonDisabled]}
            activeOpacity={0.85}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : (
              <>
                <Text style={styles.buttonText}>Đăng nhập</Text>
                <Ionicons name="arrow-forward" size={19} color="#fff" />
              </>
            )}
          </TouchableOpacity>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>hoặc tiếp tục với</Text>
            <View style={styles.dividerLine} />
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Đăng nhập với Google"
            accessibilityState={{ disabled: loading }}
            style={[styles.googleButton, loading && styles.buttonDisabled]}
            activeOpacity={0.7}
            onPress={handleGoogleLogin}
            disabled={loading}
          >
            <Ionicons name="logo-google" size={20} color="#4285F4" />
            <Text style={styles.googleButtonText}>Đăng nhập với Google</Text>
          </TouchableOpacity>

          <View style={styles.registerRow}>
            <Text style={styles.linkText}>Chưa có tài khoản?</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Đăng ký ngay"
              style={styles.linkButton}
              onPress={() => navigation.navigate('Register')}
              disabled={loading}
            >
              <Text style={styles.linkHighlight}>Đăng ký ngay</Text>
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
  inner: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 32,
    width: '100%',
    maxWidth: 500,
    alignSelf: 'center',
  },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  brandIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 30, fontWeight: '800', letterSpacing: -1, color: '#18223B' },
  brandDot: { color: '#4F46E5' },
  tagline: { color: '#64748B', fontSize: 14, textAlign: 'center', marginTop: 10, marginBottom: 28 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E4E7F4',
    padding: 24,
    shadowColor: '#273267',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 24,
    elevation: 3,
  },
  welcomeIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  title: { fontSize: 25, fontWeight: '700', letterSpacing: -0.6, color: '#17223B', marginBottom: 8 },
  subtitle: { fontSize: 14, lineHeight: 22, color: '#64748B', marginBottom: 26 },
  label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#DDE3EE', backgroundColor: '#F8FAFC', borderRadius: 12, paddingLeft: 14, marginBottom: 18, minHeight: 54 },
  inputFocused: { borderColor: '#6366F1', backgroundColor: '#fff' },
  input: { flex: 1, minWidth: 0, minHeight: 52, paddingVertical: 14, paddingHorizontal: 12, fontSize: 15, color: '#17223B', ...Platform.select({ web: { outlineWidth: 0 } }) },
  eyeButton: { minWidth: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#FEF2F2', borderRadius: 10, padding: 12, marginBottom: 14 },
  errorText: { flex: 1, color: '#B91C1C', fontSize: 13, lineHeight: 20 },
  button: { flexDirection: 'row', gap: 10, backgroundColor: '#4F46E5', borderRadius: 12, minHeight: 54, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: 22 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#E8ECF3' },
  dividerText: { marginHorizontal: 12, color: '#64748B', fontSize: 12 },
  googleButton: { flexDirection: 'row', gap: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#DDE3EE', borderRadius: 12, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  googleButtonText: { color: '#334155', fontSize: 14, fontWeight: '600' },
  registerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', marginTop: 20, columnGap: 4 },
  linkButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  linkText: { color: '#64748B', fontSize: 13 },
  linkHighlight: { color: '#4F46E5', fontSize: 13, fontWeight: '700' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 24 },
  footerText: { flexShrink: 1, color: '#64748B', fontSize: 12, textAlign: 'center' },
});
