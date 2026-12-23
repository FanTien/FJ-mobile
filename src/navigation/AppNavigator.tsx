import { clearFeedback } from '@/utils/feedback';
// =====================================================================
// 🧭 AppNavigator — Bộ điều phối toàn bộ màn hình ứng dụng
//
// File QUAN TRỌNG NHẤT trong app — nó quyết định:
//   1. Người dùng sẽ thấy màn hình nào đầu tiên (Login hay Home)
//   2. Các màn hình xếp chồng lên nhau như thế nào (Stack)
//   3. Xử lý deep link từ OAuth Google (exchange ticket)
//   4. Kiểm tra token còn hạn hay không khi mở app
// =====================================================================

import React, { useState, useEffect } from 'react';

// NavigationContainer: Component bọc toàn bộ navigation — giống
// <BrowserRouter> của React Web. BẮT BUỘC phải có.
import { NavigationContainer } from '@react-navigation/native';

// createNativeStackNavigator: Tạo Stack Navigator.
// Stack = chồng màn hình, màn hình mới đè lên màn hình cũ
// (giống như iOS UINavigationController).
// Khác với Tab Navigator (các tab chuyển qua lại, không chồng).
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { ActivityIndicator, Platform, View } from 'react-native';

// expo-linking: Xử lý deep link — cho phép app phản hồi khi user
// mở URL dạng "findjob://..." từ bên ngoài (vd: redirect từ Google OAuth).
// Tương tự: deep linking trong Web (URL scheme).
import * as Linking from 'expo-linking';

import { storage, watchWebAccount } from '@/services/storage';
import { webLinking } from './webLinking';
import * as WebBrowser from 'expo-web-browser';
import { navigationRef } from '@/utils/navigationRef';
import LoginScreen from '@/screens/auth/LoginScreen';
import RegisterScreen from '@/screens/auth/RegisterScreen';
import VerifyOtpScreen from '@/screens/auth/VerifyOtpScreen';
import MainTabs from '@/navigation/MainTabs';
import EmployeeProfileScreen from '@/screens/main/EmployeeProfileScreen';
import EditProfileScreen from '@/screens/main/EditProfileScreen';
import EditSkillsScreen from '@/screens/main/EditSkillsScreen';
import EditExperiencesScreen from '@/screens/main/EditExperiencesScreen';
import EditEducationScreen from '@/screens/main/EditEducationScreen';
import ManageCertificatesScreen from '@/screens/main/ManageCertificatesScreen';
import CertificateFormScreen from '@/screens/main/CertificateFormScreen';
import CompanyProfileScreen from '@/screens/main/CompanyProfileScreen';
import EditCompanyScreen from '@/screens/main/EditCompanyScreen';
import JobManageScreen from '@/screens/main/JobManageScreen';
import JobFormScreen from '@/screens/main/JobFormScreen';
import JobDetailScreen from '@/screens/main/JobDetailScreen';
import ApplicantsScreen from '@/screens/main/ApplicantsScreen';
import ApplicantDetailScreen from '@/screens/main/ApplicantDetailScreen';
import EmployeePublicProfileScreen from '@/screens/main/EmployeePublicProfileScreen';
import JobDetailUserScreen from '@/screens/main/JobDetailUserScreen';
import CompanyDetailUserScreen from '@/screens/main/CompanyDetailUserScreen';
import FollowedCompaniesScreen from '@/screens/main/FollowedCompaniesScreen';
import ApplyJobScreen from '@/screens/main/ApplyJobScreen';
import ReviewFormScreen from '@/screens/main/ReviewFormScreen';
import MyApplicationsScreen from '@/screens/main/MyApplicationsScreen';
import AtsResultScreen from '@/screens/main/AtsResultScreen';
import ChangePasswordScreen from '@/screens/main/ChangePasswordScreen';
import NotificationScreen from '@/screens/main/NotificationScreen';
import { exchangeTicket, refreshToken as refreshAuthToken } from '@/services/auth';
import type { RootStackParamList } from '@/types';

// Tạo Native Stack Navigator cho toàn bộ app.
//
// RootStackParamList định nghĩa:
// - Các màn hình có trong Stack.
// - Params mà từng màn hình nhận.
//
// Truyền RootStackParamList vào đây để React Navigation
// có thể kiểm tra type khi navigate giữa các màn hình.
const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Cấu hình Deep Linking cho React Navigation.
 *
 * Deep Link là URL có thể mở trực tiếp ứng dụng, ví dụ:
 *
 *   findjob://callback?ticket=abc
 *
 * Trong OAuth flow:
 *
 *   Browser
 *      ↓
 *   Google Login
 *      ↓
 *   Backend
 *      ↓
 *   findjob://callback?ticket=abc
 *      ↓
 *   Android / iOS mở app
 *      ↓
 *   React Native nhận URL
 *
 * `getInitialURL()` xử lý trường hợp app được mở từ Deep Link
 * khi app chưa chạy.
 *
 * `subscribe()` xử lý trường hợp app đang chạy và nhận Deep Link mới.
 */
const linking = {
  /**
   * Các URL scheme thuộc về ứng dụng.
   *
   * Khi hệ điều hành nhận URL bắt đầu bằng `findjob://`,
   * nó có thể mở ứng dụng này.
   */
  prefixes: ['findjob://'],

  /**
   * Mapping giữa URL path và screen của React Navigation.
   *
   * Không khai báo screen ở đây vì OAuth callback được xử lý
   * thủ công trong `subscribe()` thay vì để React Navigation
   * tự điều hướng đến một screen.
   */
  config: {
    screens: {
      // OAuth callback được handle qua Linking.subscribe bên dưới,
      // không cần map screen cụ thể.
    },
  },

  /**
   * Lấy Deep Link khi app được mở từ trạng thái chưa chạy.
   *
   * Ví dụ:
   * User đăng nhập Google -> Backend redirect đến
   * `findjob://callback?ticket=abc` -> hệ điều hành mở app.
   *
   * `Linking.getInitialURL()` trả về URL Deep Link đó.
   */
  async getInitialURL(): Promise<string | null> {
    // Khi app mở từ cold start qua deep link
    const url = await Linking.getInitialURL();
    return url;
  },

  /**
   * Lắng nghe Deep Link khi app đang chạy.
   *
   * Ví dụ:
   * App đang mở → user chuyển sang Browser -> đăng nhập Google
   * -> Backend redirect về `findjob://callback?ticket=abc`
   * -> listener nhận được URL này.
   *
   * Hàm trả về cleanup function để hủy listener khi không còn cần.
   */
  subscribe(listener: (url: string) => void) {
    // Lắng nghe deep link khi app đang chạy
    const onReceiveURL = ({ url }: { url: string }) => listener(url);
    const subscription = Linking.addEventListener('url', onReceiveURL);
    return () => {
      subscription.remove();
    };
  },
};


export default function AppNavigator() {
  // ---- State: Loading ----
  // isLoading = true: Hiển thị spinner trong lúc kiểm tra token
  // isLoading = false: Hiển thị màn hình chính (Login hoặc Home)
  const [isLoading, setIsLoading] = useState(true);

  // ---- State: Auth ----
  // isAuthenticated = true: Đã có token hợp lệ → vào Home
  // isAuthenticated = false: Chưa đăng nhập → vào Login
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // useEffect kiểm tra token khi app khởi động
  // [] (dependency rỗng) -> chỉ chạy 1 lần khi component mount.
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.location.pathname === '/oauth-callback') {
        // Only the opener exchanges the one-time ticket.
        try {
          if (window.opener && WebBrowser.maybeCompleteAuthSession().type === 'success') return;
        } catch {
          // No opener or expired session. Fall through to the normal sign-in screen.
        } finally {
          window.history.replaceState(null, '', '/login');
        }
      }
      void checkAuth();
      return watchWebAccount();
    }
    void checkAuth();
  }, []);

  /**
   * checkAuth: Kiểm tra xem user đã đăng nhập chưa.
   */
  const checkAuth = async () => {
    try {
      // accessToken chỉ giữ trong memory nên sau khi reload/mở lại app sẽ mất.
      // Cookie HttpOnly trên web, SecureStore trên native → đổi lấy
      // accessToken mới trước khi vào màn hình cần xác thực.
      if (!storage.getAccessToken()) {
        const session = Platform.OS === 'web' ? await storage.getUser() : await storage.getRefreshToken();
        if (!session) {
          setIsAuthenticated(false);
          return;
        }
        await refreshAuthToken();
      }
      setIsAuthenticated(true);
    } catch (err: any) {
      // Server từ chối refresh token (401/400...) → xoá session hỏng.
      // Lỗi mạng tạm thời thì giữ refreshToken để lần mở sau thử lại.
      if (err?.response && (Platform.OS !== 'web' || [400, 401, 403].includes(err.response.status))) {
        await storage.clearAll();
      }
      setIsAuthenticated(false);
    } finally {
      // Kết thúc loading -> cho phép render UI
      setIsLoading(false);
    }
  };


  /**
   * handleDeepLink -> Xử lý khi app nhận được deep link.
   *
   * OAuth Flow:
   *   1. User đăng nhập Google trên in-app browser
   *   2. Backend tạo ticket (token 1 lần) rồi redirect về:
   *      findjob://callback?ticket=xxx
   *   3. App bắt được URL này
   *   4. Gọi API exchangeTicket(ticket) để đổi lấy JWT
   *   5. Lưu JWT vào SecureStore
   *   6. Reset navigator về màn hình Home
   *
   * @param url - URL deep link nhận được (vd: "findjob://callback?ticket=abc123")
   */
  const handleDeepLink = async (url: string | null) => {
    // Không có URL -> bỏ qua
    if (!url) return;

    // Web OAuth dùng popup (expo-web-browser): popup chỉ cần gọi
    // maybeCompleteAuthSession() để gửi URL kèm ticket về cửa sổ cha;
    // cửa sổ cha mới là nơi exchange ticket (ticket one-time, không được
    // tiêu thụ 2 lần). Bỏ qua xử lý deep link trong popup.
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.opener) {
      return;
    }

    // Parse URL để lấy query params
    // Linking.parse("findjob://callback?ticket=abc123")
    // -> { queryParams: { ticket: "abc123" }, ... }
    const { queryParams } = Linking.parse(url);
    const ticket = queryParams?.ticket as string | undefined;

    // Nếu có ticket và navigator đã sẵn sàng -> exchange
    if (ticket && navigationRef.isReady()) {
      try {
        // Gọi API: gửi ticket -> nhận JWT -> lưu vào SecureStore
        await exchangeTicket(ticket);

        // Reset stack về Home: không cho phép user quay lại
        // trang OAuth (nút back sẽ không đưa về URL redirect)
        navigationRef.reset({
          index: 0, // Vị trí của Screen trên stack
          routes: [{ name: 'Home' }], // Stack chỉ còn 1 màn hình Home
        });
      } catch {
        // Exchange thất bại -> user ở lại màn hình hiện tại
        // (thường là Login) -> không cần xử lý gì thêm
      }
    }
  };

  // useEffect 2: Lắng nghe deep link
  // Cái useEffect này nó làm 2 việc:
  //   1. Check xem app có được mở từ deep link không (cold start)
  //   2. Nếu app đã mở rồi, vẫn tiếp tục canh deep link mới (warm start)
  useEffect(() => {

    if (Platform.OS === 'web') return;
    // ---- 1. Cold start: app vừa được mở từ deep link ----
    // Khi app chưa chạy, user click vào link "findjob://callback?ticket=xxx"
    // -> hệ thống mở app -> Linking.getInitialURL() trả về URL đó.
    //
    // Nếu app mở bình thường (không qua deep link) -> trả về null.
    // handleDeepLink sẽ tự bỏ qua nếu url là null.
    Linking.getInitialURL().then(handleDeepLink);

    // ---- 2. Warm start - app đang chạy, có deep link mới ----
    // Đăng ký listener kiểu "gọi tôi khi có deep link".
    // Giống như addEventListener('click') trong Web.
    // 
    // Khi nào xảy ra?
    //   User đang dùng app -> chuyển sang Safari/Chrome để đăng nhập
    //   Google → đăng nhập xong -> Google redirect về "findjob://..."
    //   -> iOS/Android nhận ra scheme này thuộc app -> gửi URL cho app
    //   -> listener này chạy -> gọi handleDeepLink(event.url).
    const subscription = Linking.addEventListener('url', (event) => {
      handleDeepLink(event.url);
    });

    // ---- 3. Dọn dẹp khi component unmount ----
    // React tự động gọi hàm này khi component bị xoá khỏi màn hình.
    // Nếu không gỡ listener, component cũ vẫn nằm trong bộ nhớ
    // và listener vẫn chạy -> memory leak (rò rỉ bộ nhớ).
    // pattern này giống như removeEventListener trong Web.
    return () => {
      subscription.remove();
    };
  }, []);

  // RENDER: Loading Screen (Spinner)
  // Khi đang kiểm tra token -> hiển thị spinner ở giữa màn hình
  if (isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        {/* ActivityIndicator = Spinner mặc định của React Native */}
        {/* size="large": spinner to; color: màu xanh indigo của app */}
        <ActivityIndicator size="large" color="#4F46E5" />
      </View>
    );
  }

  // ================================================================
  // RENDER: Main Navigation (Login hoặc Home)
  // ================================================================
  return (
    // ---- NavigationContainer ----
    // BẮT BUỘC: bọc toàn bộ navigation.
    // Nếu không có component này, navigation.navigate() sẽ crash.
    //
    // ref: navigationRef, cho phép gọi navigate từ bất kỳ đâu
    //   (không chỉ trong React component). Dùng trong api.ts
    //   khi refresh token thất bại -> redirect về Login.
    //
    // linking: Cấu hình deep linking — xử lý URL từ bên ngoài.
    <NavigationContainer
      ref={navigationRef}
      onStateChange={Platform.OS === 'web' ? clearFeedback : undefined}
      linking={Platform.OS === 'web' ? webLinking : linking}
    >
      {/* ---- Stack.Navigator ----
          Quản lý chồng màn hình (Stack).
          
          initialRouteName: Màn hình đầu tiên khi app mở.
            - Nếu đã login → Home (vào trang chủ)
            - Nếu chưa login → Login (màn hình đăng nhập)
          
          screenOptions: Cấu hình mặc định cho tất cả màn hình.
            - headerShown: false - Ẩn header mặc định của Stack,
              mỗi màn hình tự quản lý header riêng
            - animation: 'slide_from_right' - Hiệu ứng chuyển màn
              hình: màn hình mới trượt từ phải sang (giống iOS)
           */}
      <Stack.Navigator
        initialRouteName={isAuthenticated ? 'Home' : 'Login'}
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
        }}
      >
        {/* Auth Screens (chưa đăng nhập) */}
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="VerifyOtp" component={VerifyOtpScreen} />

        {/* Main Screen — Bottom Tab (đã đăng nhập) */}
        <Stack.Screen name="Home" component={MainTabs} />

        {/* Full-screen Screens (đè lên Tab) */}
        <Stack.Screen name="EmployeeProfile" component={EmployeeProfileScreen} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} />
        <Stack.Screen name="EditSkills" component={EditSkillsScreen} />
        <Stack.Screen name="EditExperiences" component={EditExperiencesScreen} />
        <Stack.Screen name="EditEducation" component={EditEducationScreen} />
        <Stack.Screen name="ManageCertificates" component={ManageCertificatesScreen} />
        <Stack.Screen name="CertificateForm" component={CertificateFormScreen} />

        {/* Company Screens (role COMPANY) */}
        <Stack.Screen name="CompanyProfile" component={CompanyProfileScreen} />
        <Stack.Screen name="EditCompany" component={EditCompanyScreen} />
        <Stack.Screen name="JobManage" component={JobManageScreen} />
        <Stack.Screen name="JobForm" component={JobFormScreen} />
        <Stack.Screen name="JobDetail" component={JobDetailScreen} />
        <Stack.Screen name="Applicants" component={ApplicantsScreen} />
        <Stack.Screen name="ApplicantDetail" component={ApplicantDetailScreen} />
        <Stack.Screen name="EmployeePublicProfile" component={EmployeePublicProfileScreen} />
        <Stack.Screen name="JobDetailUser" component={JobDetailUserScreen} />
        <Stack.Screen name="CompanyDetailUser" component={CompanyDetailUserScreen} />
        <Stack.Screen name="FollowedCompanies" component={FollowedCompaniesScreen} />
        <Stack.Screen name="ApplyJob" component={ApplyJobScreen} />
        <Stack.Screen name="ReviewForm" component={ReviewFormScreen} />
        <Stack.Screen name="MyApplications" component={MyApplicationsScreen} />
        <Stack.Screen name="AtsResult" component={AtsResultScreen} />

        {/* Thông báo in-app (cả USER lẫn COMPANY) */}
        <Stack.Screen name="Notification" component={NotificationScreen} />

        {/* Cài đặt tài khoản */}
        <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
