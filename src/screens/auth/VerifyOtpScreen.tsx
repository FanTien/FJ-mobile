import { readTiming, saveTiming } from '@/services/otpNavigation';
// ============================================================================
//  VerifyOtpScreen — Màn hình NHẬP MÃ OTP để xác thực tài khoản
// ============================================================================
//  Được điều hướng tới từ: RegisterScreen (sau khi đăng ký) hoặc LoginScreen
//  (khi tài khoản chưa active). Nhiệm vụ:
//    1. Người dùng nhập mã 6 chữ số gửi về email
//    2. Gọi API verify-otp để kiểm tra mã
//    3. Gửi lại mã mới nếu mã cũ hết hạn / nhập sai
//  Sau khi xác thực thành công → quay về màn hình Login để đăng nhập
//  (vì lúc này tài khoản mới active xong, cần đăng nhập lần đầu).
//
//  LƯU Ý: màn hình này cần route params truyền từ màn hình trước:
//  pendingToken, otpExpiresIn, cooldownRemaining, wrongRemaining
//  (xem RegisterScreen.tsx để biết vì sao truyền các tham số này).
// ============================================================================

import React, { useState, useEffect, useRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
// useState: state (otp, loading, đếm ngược...)
// useEffect: chạy hiệu ứng sau khi render (đếm ngược, dọn dẹp timer)
// useRef: giữ tham chiếu tới timer (setInterval/setTimeout) để có thể clear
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
import { useRoute, useNavigation } from '@react-navigation/native'; // Lấy route params + điều hướng
import type { RouteProp } from '@react-navigation/native'; // Type của route (để TS biết params có gì)
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'; // Type của navigation
import type { RootStackParamList } from '@/types'; // Danh sách màn hình trong stack
import { verifyOtp, resendOtp } from '@/services/auth'; // Hàm gọi API xác thực + gửi lại OTP
import { OTP_SUCCESS_CODES } from '@/config/otpCodes'; // Các mã code backend trả về (đọc comment ở file đó)

// Type riêng cho route + navigation của màn hình này (TS check tên màn hình, params)
type VerifyOtpRoute = RouteProp<RootStackParamList, 'VerifyOtp'>;
type VerifyOtpNav = NativeStackNavigationProp<RootStackParamList, 'VerifyOtp'>;

export default function VerifyOtpScreen() {
  const route = useRoute<VerifyOtpRoute>(); // Đọc params được truyền từ màn hình trước
  const navigation = useNavigation<VerifyOtpNav>();
  // pendingToken = "giấy thông hành" tạm thời, chứng minh request này đúng người
  // (không cần đăng nhập). Nó được gửi lên qua header X-Pending-Token trong mọi API ở đây.
  // Web không đọc token từ URL/state: browser gửi cookie HttpOnly tự động.
  const pendingToken = Platform.OS === 'web' ? undefined : route.params?.pendingToken;

  const [otpFocused, setOtpFocused] = useState(false);
  const [otp, setOtp] = useState(''); // Mã OTP user đang gõ
  const [loading, setLoading] = useState(false); // Đang gọi API xác thực?
  const [resending, setResending] = useState(false); // Đang gọi API gửi lại mã?
  const [error, setError] = useState(''); // Thông báo lỗi
  const [successMsg, setSuccessMsg] = useState(''); // Thông báo thành công
  // --- Các state hiển thị đếm ngược, khởi tạo TỪ route.params (giá trị backend trả lúc đăng ký) ---
  const [initial] = useState(() => route.params ?? readTiming());
  const [cooldown, setCooldown] = useState(initial?.cooldownRemaining ?? 0); // Giây còn phải chờ trước khi gửi lại mã
  const [otpExpiresIn, setOtpExpiresIn] = useState(initial?.otpExpiresIn ?? 0); // Giây còn lại trước khi mã OTP hết hạn
  const [wrongRemaining, setWrongRemaining] = useState(initial?.wrongRemaining ?? 0); // Số lần nhập sai còn lại
  // pendingToken có thể bị backend cấp MỚI khi gửi lại mã → lưu vào state để dùng dần
  const completed = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || completed.current) return;
    saveTiming({ cooldownRemaining: cooldown, otpExpiresIn, wrongRemaining });
  }, [cooldown, otpExpiresIn, wrongRemaining]);

  useEffect(() => {
    if (Platform.OS !== 'web' || otpExpiresIn <= 0) return;
    const timer = setTimeout(() => setOtpExpiresIn(n => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [otpExpiresIn]);

  const [currentPendingToken, setCurrentPendingToken] = useState(pendingToken);
  // useRef lưu tham chiếu timer — quan trọng: ref KHÔNG bị reset khi component render lại,
  // và KHÔNG gây render lại (khác useState). Ta cần nó để clearInterval/clearTimeout đúng timer.
  const timerRef = useRef<ReturnType<typeof setInterval>>(null as any); // Timer đếm ngược cooldown
  const successTimerRef = useRef<ReturnType<typeof setTimeout>>(null as any); // Timer chờ 1.5s rồi chuyển màn hình

  // ========================================================================
  //  useEffect 1: Đếm ngược thời gian chờ (cooldown) — mỗi giây trừ 1
  // ========================================================================
  //  Mỗi khi cooldown > 0, tạo 1 interval trừ dần cooldown xuống 0.
  //  Mẹo dọn dẹp: return một hàm CLEANUP — React sẽ gọi hàm này khi:
  //    (a) dependency cooldown thay đổi → clear interval cũ, tạo interval mới
  //    (b) component bị unmount (rời màn hình) → clear hẳn, tránh memory leak.
  //  Nhờ vậy luôn chỉ có ĐÚNG 1 interval chạy tại 1 thời điểm.
  useEffect(() => {
    if (cooldown > 0) {
      timerRef.current = setInterval(() => {
        // Math.max(0, prev - 1): trừ 1 nhưng không bao giờ xuống âm
        setCooldown((prev) => Math.max(0, prev - 1));
      }, 1000); // 1000ms = 1 giây
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [cooldown]); // Chỉ chạy lại khi cooldown đổi

  // ========================================================================
  //  useEffect 2: Dọn dẹp timer "thành công" khi rời màn hình
  // ========================================================================
  //  Ở handleVerifyOtp, sau khi thành công ta setTimeout 1.5s rồi chuyển màn hình.
  //  Nếu user rời màn hình trước khi timer chạy, ta phải clear nó đi — nếu không
  //  timer vẫn tồn tại và có thể gọi navigation trên màn hình đã bị unmount.
  //  [] = chỉ chạy cleanup khi component unmount (không chạy lại lần nào khác).
  useEffect(() => {
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, []);

  // ========================================================================
  //  XÁC THỰC OTP — gọi API /api/v1/auth/verify-otp
  // ========================================================================
  //  Backend không trả lỗi HTTP cho "sai mã" mà trả về các CODE khác nhau
  //  trong response (xem config/otpCodes.ts). Nên ở đây phải if-else theo code.
  const handleVerifyOtp = async () => {
    Keyboard.dismiss();
    setError('');
    setSuccessMsg('');

    // Validate nhanh: ô trống thì chặn ngay, không gọi API
    if (!otp.trim()) {
      setError('Vui lòng nhập mã OTP');
      return;
    }

    setLoading(true);
    try {
      const res = await verifyOtp(otp.trim(), currentPendingToken);
      const code = res.code;

      if (code === OTP_SUCCESS_CODES.OTP_NOT_MATCH) {
        // (3006) Nhập SAI mã — hiện lỗi + cập nhật lại số lần còn lại &
        // thời gian hết hạn theo con số backend trả về (chính xác hơn đoán).
        setError('Mã OTP không đúng');
        if (res.wrongRemaining != null) setWrongRemaining(res.wrongRemaining);
        if (res.otpExpiresIn != null) setOtpExpiresIn(res.otpExpiresIn);
      } else if (
        code === OTP_SUCCESS_CODES.OTP_ATTEMPTS_LIMIT_REACHED_AND_WRONG_LIMIT_REACHED ||
        code === OTP_SUCCESS_CODES.OTP_ATTEMPTS_LIMIT_REACHED_AND_OTP_EXPIRED
      ) {
        // (1010/1011) Nghiêm trọng: hết cả LƯỢT THỬ lẫn LƯỢT SAI / mã hết hạn
        // → phiên xác thực coi như chết, không gỡ được → buộc đăng ký lại.
        // Hiện lỗi 2 giây rồi tự đẩy về màn hình Login.
        setError('Phiên xác thực đã hết hạn hoặc bị khóa. Vui lòng đăng ký lại.');
        setTimeout(() => navigation.reset({ index: 0, routes: [{ name: 'Login' }] }), 2000);
      } else if (
        code === OTP_SUCCESS_CODES.OTP_ATTEMPTS_LIMIT_NOT_REACHED_AND_OTP_EXPIRED ||
        code === OTP_SUCCESS_CODES.OTP_ATTEMPTS_LIMIT_NOT_REACHED_AND_WRONG_LIMIT_REACHED
      ) {
        // (1007/1006) Nhẹ hơn: còn lượt thử nhưng mã hết hạn / hết lượt sai
        // → vẫn ở lại màn hình, chỉ bảo user bấm "Gửi lại mã" là xong.
        setError('Mã OTP đã hết hạn. Vui lòng nhấn "Gửi lại mã" để nhận mã mới.');
      } else {
        // Các mã còn lại (đặc biệt 3001 VERIFY_OTP_SUCCESS) = XÁC THỰC THÀNH CÔNG.
        // Hiện chữ xanh "Xác thực thành công!" 1.5s rồi đưa về Login để user đăng nhập.
        // Lưu timer vào ref để cleanup nếu user rời màn hình sớm.
        completed.current = true;
        saveTiming();
        setSuccessMsg('Xác thực thành công!');
        successTimerRef.current = setTimeout(() => {
          // reset (không phải navigate): thay toàn bộ stack chỉ còn Login,
          // user không bấm Back quay lại màn hình OTP được nữa.
          navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
        }, 1500);
      }
    } catch (err: any) {
      // Lỗi mạng / 4xx-5xx thật sự (vd: pendingToken hết hạn) → báo lỗi từ backend
      setError(err.response?.data?.message || 'Xác thực thất bại.');
    } finally {
      setLoading(false); // Luôn tắt spinner dù thành công hay thất bại
    }
  };

  // ========================================================================
  //  GỬI LẠI MÃ OTP — gọi API /api/v1/auth/resend-otp
  // ========================================================================
  //  Dùng khi: user nhập sai quá nhiều lần, mã hết hạn, hoặc chưa nhận được email.
  const handleResendOtp = async () => {
    Keyboard.dismiss();
    setError('');
    setSuccessMsg('');
    setResending(true); // Bật spinner trên nút "Gửi lại mã"

    try {
      const res = await resendOtp(currentPendingToken);

      // Mỗi lần gửi lại, backend có thể cấp pendingToken MỚI (phiên mới)
      // → phải cập nhật lại, nếu không request sau sẽ dùng token cũ hết hạn.
      if (Platform.OS !== 'web' && res.pendingToken) {
        setCurrentPendingToken(res.pendingToken);
      }

      if (res.code === OTP_SUCCESS_CODES.COOLDOWN_ACTIVE && res.cooldownRemaining) {
        // (1012) Backend báo vẫn đang trong thời gian chờ (cooldown)
        // → cập nhật đúng số giây còn lại để hiển thị đếm ngược.
        setCooldown(res.cooldownRemaining);
      } else {
        // Gửi lại THÀNH CÔNG → reset các giới hạn về mặc định.
        // ⚠️ QUAN TRỌNG: ở nhánh thành công (code 1009), backend KHÔNG trả
        // cooldownRemaining/otpExpiresIn/wrongRemaining (chỉ trả khi bị chặn
        // bởi COOLDOWN_ACTIVE 1012). Vì vậy dùng FALLBACK khớp hằng số BE:
        //   - cooldown mới = 60s  (BE: otpService.setCooldown → TTL 60s)
        //   - wrong reset = 0     → còn 5 lần nhập sai (BE: otpService.resetWrong)
        //   - OTP mới sống 300s   (5 phút — BE: otpService.saveOtp TTL 5 phút)
        // Nếu BE có trả số thật thì ưu tiên dùng số của BE (chống lệch hằng số).
        setSuccessMsg('Mã OTP mới đã được gửi đến email của bạn.');
        setWrongRemaining(res.wrongRemaining ?? 5);
        setCooldown(res.cooldownRemaining ?? 60);
        setOtpExpiresIn(res.otpExpiresIn ?? 300);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Gửi lại mã thất bại.');
    } finally {
      setResending(false);
    }
  };

  // ========================================================================
  //  GIAO DIỆN — bố cục dọc: tiêu đề → ô nhập OTP → thông tin/đếm ngược →
  //  thông báo → nút Xác thực → nút Gửi lại mã.
  // ========================================================================
  const busy = loading || resending;
  const remainingTime = Math.floor(otpExpiresIn / 60) + ':' + String(otpExpiresIn % 60).padStart(2, '0');

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
    >
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.brand}>
          <View style={styles.brandIcon}><Ionicons name="briefcase-outline" size={26} color="#fff" /></View>
          <Text style={styles.brandName}>FindJob<Text style={styles.brandDot}>.</Text></Text>
        </View>
        <Text style={styles.tagline}>Cơ hội mới, khởi đầu mới.</Text>

        <View style={styles.card}>
          <View style={styles.mailIcon}><Ionicons name="mail-open-outline" size={34} color="#4F46E5" /></View>
          <Text accessibilityRole="header" style={styles.title}>Kiểm tra email của bạn</Text>
          <Text style={styles.subtitle}>Nhập mã xác thực 6 chữ số trong email để hoàn tất xác thực tài khoản.</Text>

          <Text style={styles.label}>Mã xác thực</Text>
          <TextInput
            style={[styles.input, otpFocused && styles.inputFocused]}
            accessibilityLabel="Mã xác thực gồm 6 chữ số"
            placeholder="000000"
            placeholderTextColor="#B5BED2"
            value={otp}
            onChangeText={(value) => setOtp(value.replace(/[^0-9]/g, '').slice(0, 6))}
            onFocus={() => setOtpFocused(true)}
            onBlur={() => setOtpFocused(false)}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            autoCorrect={false}
            maxLength={6}
            editable={!busy}
            returnKeyType="done"
            onSubmitEditing={() => { if (!busy) handleVerifyOtp(); }}
          />

          <View style={styles.timerRow}>
            <Ionicons name="time-outline" size={17} color={otpExpiresIn > 0 ? '#4F46E5' : '#64748B'} />
            <Text style={styles.timerText}>
              {otpExpiresIn > 0 ? 'Mã hết hạn sau ' : 'Mã đã hết hạn hoặc chưa có thời gian hiệu lực.'}
              {otpExpiresIn > 0 && <Text style={styles.timerValue}>{remainingTime}</Text>}
            </Text>
          </View>
          {wrongRemaining < 5 && <Text style={styles.attemptText}>Còn {wrongRemaining} lần nhập mã.</Text>}

          {error ? (
            <View style={[styles.messageBox, styles.errorBox]} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={20} color="#B91C1C" />
              <Text style={[styles.messageText, styles.errorText]}>{error}</Text>
            </View>
          ) : null}
          {successMsg ? (
            <View style={[styles.messageBox, styles.successBox]} accessibilityLiveRegion="polite">
              <Ionicons name="checkmark-circle-outline" size={20} color="#15803D" />
              <Text style={[styles.messageText, styles.successText]}>{successMsg}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.button, busy && styles.disabled]}
            onPress={handleVerifyOtp}
            disabled={busy}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Xác thực tài khoản"
            accessibilityState={{ disabled: busy, busy: loading }}
          >
            {loading ? <ActivityIndicator color="#fff" /> : (
              <><Text style={styles.buttonText}>Xác thực tài khoản</Text><Ionicons name="arrow-forward" size={19} color="#fff" /></>
            )}
          </TouchableOpacity>

          <View style={styles.resendArea}>
            <Text style={styles.resendHint}>Bạn chưa nhận được mã?</Text>
            <TouchableOpacity
              style={[styles.resendButton, (busy || cooldown > 0) && styles.disabled]}
              onPress={handleResendOtp}
              disabled={busy || cooldown > 0}
              accessibilityRole="button"
              accessibilityLabel={cooldown > 0 ? 'Gửi lại mã sau ' + cooldown + ' giây' : 'Gửi lại mã OTP'}
              accessibilityState={{ disabled: busy || cooldown > 0, busy: resending }}
            >
              {resending ? <ActivityIndicator color="#4F46E5" size="small" /> : (
                <><Ionicons name="refresh-outline" size={16} color="#4F46E5" /><Text style={styles.resendText}>{cooldown > 0 ? 'Gửi lại mã sau ' + cooldown + 's' : 'Gửi lại mã OTP'}</Text></>
              )}
            </TouchableOpacity>
          </View>
          <View style={styles.tipBox}>
            <Ionicons name="information-circle-outline" size={18} color="#64748B" />
            <Text style={styles.tipText}>Nếu chưa thấy email, hãy kiểm tra mục thư rác hoặc spam.</Text>
          </View>
        </View>
        <View style={styles.footer}>
          <Ionicons name="shield-checkmark-outline" size={16} color="#64748B" />
          <Text style={styles.footerText}>Không chia sẻ mã xác thực với người khác.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F3FC' },
  inner: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 32, width: '100%', maxWidth: 500, alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  brandIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 30, fontWeight: '800', letterSpacing: -1, color: '#18223B' },
  brandDot: { color: '#4F46E5' },
  tagline: { color: '#64748B', fontSize: 14, textAlign: 'center', marginTop: 10, marginBottom: 28 },
  card: { backgroundColor: '#fff', borderRadius: 24, borderWidth: 1, borderColor: '#E4E7F4', padding: 24, shadowColor: '#273267', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.06, shadowRadius: 24, elevation: 3 },
  mailIcon: { width: 72, height: 72, borderRadius: 24, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 22 },
  title: { fontSize: 25, fontWeight: '700', letterSpacing: -0.6, color: '#17223B', marginBottom: 10, textAlign: 'center' },
  subtitle: { fontSize: 14, lineHeight: 22, color: '#64748B', marginBottom: 28, textAlign: 'center' },
  label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 10 },
  input: { minHeight: 68, borderWidth: 1, borderColor: '#DDE3EE', backgroundColor: '#F8FAFC', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 8, fontSize: 28, fontWeight: '600', color: '#17223B', textAlign: 'center', letterSpacing: 8, ...Platform.select({ web: { outlineWidth: 0 } }) },
  inputFocused: { borderColor: '#6366F1', backgroundColor: '#fff' },
  timerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14 },
  timerText: { flexShrink: 1, color: '#64748B', fontSize: 13, lineHeight: 20, textAlign: 'center' },
  timerValue: { fontWeight: '700', color: '#4F46E5' },
  attemptText: { color: '#B45309', fontSize: 13, textAlign: 'center', marginTop: 8 },
  messageBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 10, padding: 12, marginTop: 16 },
  messageText: { flex: 1, fontSize: 13, lineHeight: 20 },
  errorBox: { backgroundColor: '#FEF2F2' },
  errorText: { color: '#B91C1C' },
  successBox: { backgroundColor: '#F0FDF4' },
  successText: { color: '#15803D' },
  button: { flexDirection: 'row', gap: 10, backgroundColor: '#4F46E5', borderRadius: 12, minHeight: 54, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
  disabled: { opacity: 0.55 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  resendArea: { alignItems: 'center', marginTop: 24 },
  resendHint: { fontSize: 13, color: '#64748B' },
  resendButton: { flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  resendText: { color: '#4F46E5', fontSize: 13, fontWeight: '600' },
  tipBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#F8FAFC', borderRadius: 12, padding: 12, marginTop: 12 },
  tipText: { flex: 1, color: '#64748B', fontSize: 12, lineHeight: 18 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 24 },
  footerText: { flexShrink: 1, color: '#64748B', fontSize: 12, textAlign: 'center' },
});
