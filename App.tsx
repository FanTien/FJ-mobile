import { StatusBar } from 'expo-status-bar';


import { SafeAreaView } from 'react-native-safe-area-context';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// AppNavigator: Bộ điều phối tất cả các màn hình (Stack + Tab).
// Đây là trái tim của app — nó quyết định:
//   - Người dùng chưa đăng nhập → show LoginScreen
//   - Người dùng đã đăng nhập → show MainTabs (Bottom Tab)
//   - Khi navigate → push/pop màn hình lên Stack
import AppNavigator from '@/navigation/AppNavigator';

/**
 * Component gốc của toàn bộ ứng dụng.
 * 
 * Sơ đồ cây component:
 * ```
 * SafeAreaProvider                    ← Cấp thông tin safe area
 * └── SafeAreaView edges={['top']}    ← Đẩy content xuống dưới notch
 *     ├── StatusBar                   ← Thanh trạng thái (pin/giờ/wifi)
 *     └── AppNavigator                ← Toàn bộ routing & screens
 * ```
 */
export default function App() {
  return (
    /**
     * SafeAreaProvider: Component cung cấp thông tin về vùng an toàn
     * của màn hình cho toàn bộ app.
     * Các component/hook như useSafeAreaInsets() sẽ lấy thông tin này
     * từ SafeAreaProvider.
     * 
     * Ví dụ:
     * - insets.top    → khoảng cách cần chừa ở phía trên màn hình
     * - insets.bottom → khoảng cách cần chừa ở phía dưới màn hình
     */
    <SafeAreaProvider>

      {/* =============================================================
          SafeAreaView
          
          Tự động thêm khoảng cách (padding) để nội dung không bị che
          bởi các vùng đặc biệt của màn hình như notch hoặc status bar.

          - Status bar: thanh trạng thái của điện thoại, thường nằm ở phía trên màn hình.
          - Notch = phần bị khoét trên màn hình để chứa camera trước, loa, cảm biến...

          style={{ flex: 1 }}
          → Cho SafeAreaView chiếm toàn bộ màn hình.
          
          edges={['top']}
          → Chỉ áp dụng safe area cho cạnh trên.
          → Nội dung sẽ được đẩy xuống để tránh status bar / notch.
          ============================================================= */}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>

        {/* ============================================================
            StatusBar — Thanh trạng thái (pin, sóng, giờ, wifi)
            
            style="dark" → Chữ/icon màu tối (phù hợp nền sáng)
            style="light" → Chữ/icon màu sáng (phù hợp nền tối)
            
            Ở đây dùng "dark" vì header bên trong các screen có nền trắng
            hoặc màu xanh đậm — style="dark" là mặc định an toàn.
            ============================================================ */}
        <StatusBar style="light" />

        {/* ============================================================
            AppNavigator — THÀNH PHẦN CHÍNH CỦA APP
            
            File này quản lý:
            1. Stack Navigator — chồng màn hình (giống stack iOS)
            2. Bottom Tab — 4 tab chính (Home, Search, Saved, Profile)
            3. Deep Link — xử lý redirect OAuth từ Google
            4. Auth state — kiểm tra token → quyết định màn hình đầu tiên
            
            Xem file @/navigation/AppNavigator.tsx để biết chi tiết.
            ============================================================ */}
        <AppNavigator />

      </SafeAreaView>
    </SafeAreaProvider>
  );
}
