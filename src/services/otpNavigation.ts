import { Platform } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';

/** Web dùng cookie HttpOnly; chỉ metadata hiển thị được truyền qua navigation. */
export function navigateToOtp(
  navigation: Pick<NativeStackNavigationProp<RootStackParamList>, 'navigate'>,
  session: NonNullable<RootStackParamList['VerifyOtp']>,
): void {
  if (Platform.OS === 'web') {
    const { pendingToken: _pendingToken, ...metadata } = session;
    navigation.navigate('VerifyOtp', metadata);
  } else {
    navigation.navigate('VerifyOtp', session);
  }
}

const key = 'findjob.mobile.otpTiming';
type Timing = Omit<NonNullable<RootStackParamList['VerifyOtp']>, 'pendingToken'>;

export function saveTiming(value?: Timing) {
  if (Platform.OS !== 'web') return;
  try {
    if (!value) return sessionStorage.removeItem(key);
    const { otpExpiresIn, cooldownRemaining, wrongRemaining } = value;
    sessionStorage.setItem(key, JSON.stringify({
      savedAt: Date.now(), otpExpiresIn, cooldownRemaining, wrongRemaining,
    }));
  } catch { /* Storage may be disabled. The server enforces expiry. */ }
}

export function readTiming(): Timing | undefined {
  if (Platform.OS !== 'web') return;
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!data || ![data.savedAt, data.otpExpiresIn, data.cooldownRemaining, data.wrongRemaining]
      .every(n => Number.isSafeInteger(n) && n >= 0)) return;
    const elapsed = Math.floor((Date.now() - data.savedAt) / 1000);
    if (elapsed < 0 || elapsed > 3600) return;
    return {
      otpExpiresIn: Math.max(0, data.otpExpiresIn - elapsed),
      cooldownRemaining: Math.max(0, data.cooldownRemaining - elapsed),
      wrongRemaining: data.wrongRemaining,
    };
  } catch { return; }
}