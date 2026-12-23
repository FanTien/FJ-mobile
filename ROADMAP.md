# 📖 Lộ trình đọc hiểu dự án FINDJOB-ANDROID

> Dành cho người đã biết React (Web) — tập trung vào điểm khác biệt của React Native.

---

## 🧱 Tổng quan stack

| Công nghệ | Vai trò | Tương tự Web |
|---|---|---|
| **Expo** (SDK 54) | Build & run React Native app | CRA / Vite |
| **React Navigation** | Điều hướng màn hình | react-router-dom |
| **Axios** | Gọi API | fetch / axios (giống hệt) |
| **expo-secure-store** | Lưu token an toàn | localStorage (nhưng mã hoá) |
| **expo-auth-session** | OAuth2 / OIDC flow | Không có tương đương |

---

## 📂 Cấu trúc thư mục

```
FINDJOB-ANDROID/
├── App.tsx                    # Entry point
├── index.ts                   # Expo registerRootComponent
├── app.json                   # Cấu hình Expo build
├── package.json               # Dependencies
├── tsconfig.json              # TypeScript config
└── src/
    ├── types/index.ts         # ⭐ TẤT CẢ type định nghĩa
    ├── navigation/
    │   ├── AppNavigator.tsx   # ⭐ Stack navigator (xương sống app)
    │   └── MainTabs.tsx       # Bottom Tab navigator
    ├── screens/
    │   ├── auth/              # Màn hình đăng nhập/đăng ký
    │   │   ├── LoginScreen.tsx
    │   │   ├── RegisterScreen.tsx
    │   │   └── VerifyOtpScreen.tsx
    │   └── main/              # Màn hình chính (sau đăng nhập)
    │       ├── HomeScreen.tsx
    │       ├── ProfileScreen.tsx
    │       ├── EmployeeProfileScreen.tsx
    │       ├── EditProfileScreen.tsx
    │       └── ...
    ├── services/              # ⭐ Gọi API
    │   ├── api.ts             # Axios instance + interceptor (gắn JWT)
    │   ├── auth.ts            # Login, register, logout
    │   ├── storage.ts         # SecureStore (lưu token)
    │   └── employeeService.ts # Employee API calls
    ├── contexts/
    │   ├── AuthContext.tsx     # React Context cho auth state
    │   └── index.ts
    └── hooks/
        ├── useAuth.ts         # Hook tiện lợi lấy AuthContext
        └── index.ts
```

---

## 🗺️ Thứ tự đọc (từ tổng quan đến chi tiết)

### Bước 1: `package.json` + `tsconfig.json` ⏱ 2 phút

Hiểu project dùng thư viện gì, cách alias `@/` map vào `src/`.

### Bước 2: `App.tsx` ⏱ 2 phút

Entry point của app — nơi wrap `<SafeAreaProvider>` + `<AppNavigator />`.

```tsx
<SafeAreaProvider>
  <AuthProvider>
    <SafeAreaView edges={['top']}>
      <AppNavigator />
    </SafeAreaView>
  </AuthProvider>
</SafeAreaProvider>
```

- `SafeAreaProvider` → cho phép dùng hook `useSafeAreaInsets()` (lấy safe area của từng thiết bị)
- `SafeAreaView edges={['top']}` → tự động đẩy content xuống dưới notch iOS

### Bước 3: `src/types/index.ts` ⭐ 5 phút ⭐ **Quan trọng nhất**

Đây là "bản đồ" của toàn bộ app — định nghĩa tất cả các type dùng chung.

**Các type chính:**

```tsx
// Response wrapper từ BE
interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error?: { code: number; message: string };
}

// Danh sách tất cả màn hình + params của từng màn hình
type RootStackParamList = {
  Login: undefined;
  Register: undefined;
  VerifyOtp: { pendingToken: string; email: string };
  Home: undefined;                 // → MainTabs (Bottom Tab)
  EmployeeProfile: undefined;
  EditProfile: undefined;
  // ...
};

// 4 tab ở bottom
type MainTabParamList = {
  HomeTab: undefined;
  Search: undefined;
  Saved: undefined;
  Profile: undefined;
};

// Response từ API employees
interface EmployeeResponse {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  phone: string | null;
  title: string | null;
  bio: string | null;
  // ...
}
```

> **Mẹo:** Mở file này ở tab riêng, vừa đọc screen vừa tra type.

### Bước 4: `src/navigation/AppNavigator.tsx` ⭐ 10 phút ⭐

**Xương sống của toàn bộ app.** Đây là nơi định nghĩa cây điều hướng:

```
Stack.Navigator
├── Login              → LoginScreen
├── Register           → RegisterScreen
├── VerifyOtp          → VerifyOtpScreen
└── Home               → MainTabs (Bottom Tab Navigator)
    ├── HomeTab        → HomeScreen
    ├── Search         → SearchScreen
    ├── Saved          → SavedJobsScreen
    └── Profile        → ProfileScreen

Stack.Navigator (đè lên Tab)
├── EmployeeProfile    → EmployeeProfileScreen
└── EditProfile        → EditProfileScreen
```

**Cơ chế:**

- `navigation.navigate('EmployeeProfile')` → push màn hình mới **lên trên cùng** (đè lên Tab)
- `navigation.goBack()` → pop về màn hình trước đó
- Tab nằm bên trong Stack → Stack screen luôn đè lên Tab (giống modal Web)

#### Cùng xem: `MainTabs.tsx`

File này định nghĩa 4 tab ở bottom với icon + label:

```tsx
<Tab.Screen name="HomeTab" component={HomeScreen} />
<Tab.Screen name="Search" component={SearchScreen} />
<Tab.Screen name="Saved" component={SavedJobsScreen} />
<Tab.Screen name="Profile" component={ProfileScreen} />
```

### Bước 5: `src/services/` ⭐ 10 phút ⭐

Cách app gọi Backend:

| File | Chức năng |
|---|---|
| `api.ts` | Tạo Axios instance + **interceptor** tự động gắn JWT vào header |
| `auth.ts` | `login()`, `register()`, `verifyOtp()`, `exchangeTicket()`, `logout()` |
| `storage.ts` | Lưu/đọc `accessToken` + `refreshToken` từ `expo-secure-store` |
| `employeeService.ts` | `getMyProfile()`, `updateProfile()` |

**Cơ chế interceptor (api.ts):**

```tsx
// Tự động gắn token vào mọi request
api.interceptors.request.use(async (config) => {
  const token = await getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Tự động refresh token nếu 401
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    if (error.response?.status === 401) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        error.config.headers.Authorization = `Bearer ${newToken}`;
        return api(error.config);
      }
    }
    return Promise.reject(error);
  }
);
```

> **Giống:** Redux Toolkit Query / React Query nhưng viết tay = axios + interceptor.

### Bước 6: Màn hình cụ thể

#### 🔐 Auth Flow (3 màn hình)

```
LoginScreen → (nếu chưa active) → VerifyOtpScreen → (OTP đúng) → Home
    │                                      │
    └── (chưa có tài khoản) → RegisterScreen
```

1. **LoginScreen.tsx** — Form email + password → gọi `login()`
   - Nếu tài khoản chưa active → nhận `pendingToken` → navigate `VerifyOtp`
   - Nếu active rồi → nhận JWT → lưu SecureStore → navigate `Home`

2. **RegisterScreen.tsx** — Form đăng ký → gọi `register()` → nhận `pendingToken` → navigate `VerifyOtp`

3. **VerifyOtpScreen.tsx** — Nhập 6 số OTP → gọi `verifyOtp()` → JWT → Save → Home

> **Lưu ý:** `pendingToken` là tạm thời, được tạo sau register/login (khi tài khoản chưa active). Nó không phải JWT, chỉ là token để xác thực request verify OTP.

#### 🏠 Main Flow (4 tab)

**a) HomeScreen.tsx** — Màn hình chính

```tsx
// Header (màu xanh) hiển thị:
// - Lời chào + tên user
// - Badge role (USER / COMPANY)
// Body:
// - Danh sách job gợi ý (nếu có)
```

**b) EmployeeProfileScreen.tsx** — Xem hồ sơ cá nhân

Cấu trúc sections:
- Header: avatar + tên + badge + nút ✏️ edit
- Thông tin liên hệ (email, phone, ...)
- Liên kết (GitHub, LinkedIn, ...)
- Kỹ năng
- Kinh nghiệm
- Học vấn
- Chứng chỉ

> Nếu section trống → hiển thị text xám nghiêng "Chưa cập nhật"

**c) EditProfileScreen.tsx** — Form chỉnh sửa hồ sơ

- Load profile hiện tại để pre-fill form
- Fields: title, phone, dateOfBirth (masked DD/MM/YYYY), gender, city, address, bio, URLs
- Toggle switches: isPublic, isOpenToWork
- Nút Save → PUT `/api/v1/employees/me` → alert → goBack

### Bước 7: Context + Hooks ⏱ 5 phút

**AuthContext.tsx** — React Context chứa:
- `user` — thông tin user đang login
- `isAuthenticated` — boolean
- `login()`, `logout()`, `updateUser()` — methods

**useAuth.ts** — Hook tiện lợi:

```tsx
const { user, isAuthenticated, logout } = useAuth();
// Tương đương: const { user } = useContext(AuthContext)
```

---

## 🆚 React (Web) vs React Native (dự án này)

| React (Web) | React Native |
|---|---|
| `div`, `span`, `p`, `h1` | `View`, `Text` |
| `img src="..."` | `Image source={{ uri: '...' }}` |
| `input` | `TextInput` |
| `button onClick={...}` | `TouchableOpacity onPress={...}` |
| `<form onSubmit={...}>` | Form bằng `View` + state management |
| `className="foo"` | `style={styles.foo}` |
| CSS file (`.css`) | `StyleSheet.create({...})` |
| `flex-direction: row` (mặc định column) | `flexDirection: 'row'` (mặc định column giống) |
| `react-router-dom` | `@react-navigation/native` |
| `localStorage` | `expo-secure-store` (mã hoá) |
| `fetch` / `axios` | `axios` (giống hệt) |
| `onClick` | `onPress` |
| `hover`, `:focus` | Không có hover (mobile) |
| `<Link to="/path">` | `navigation.navigate('ScreenName')` |
| `npm run dev` | `npx expo start` |
| `width: 100%` | Cần `flex: 1` thay vì width |

### Các component React Native thường gặp

```tsx
// View = div (container)
<View style={styles.container}>
  <Text style={styles.title}>Hello</Text>
  
  {/* Image */}
  <Image source={{ uri: avatarUrl }} style={styles.avatar} />
  
  {/* Text Input */}
  <TextInput
    style={styles.input}
    value={name}
    onChangeText={setName}
    placeholder="Nhập tên"
  />
  
  {/* Touchable = button */}
  <TouchableOpacity style={styles.button} onPress={handleSave}>
    <Text style={styles.buttonText}>Lưu</Text>
  </TouchableOpacity>
  
  {/* FlatList = map + scroll */}
  <FlatList
    data={items}
    renderItem={({ item }) => <Text>{item.name}</Text>}
  />
</View>

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  title: { fontSize: 18, fontWeight: '700' },
  avatar: { width: 80, height: 80, borderRadius: 40 },
  input: { borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8 },
  button: { backgroundColor: '#4F46E5', padding: 14, borderRadius: 8 },
  buttonText: { color: '#fff', textAlign: 'center', fontWeight: '600' },
});
```

---

## 🧪 Tips debug cho người mới

1. **Expo Go** — scan QR code từ terminal để chạy app trên điện thoại thật
2. **`console.log()`** — output hiện trong terminal (không phải browser console)
3. **`npx expo start --tunnel`** — nếu cần chạy qua mạng 4G/5G (dùng ngrok)
4. **Reload** — shake phone → chọn Reload, hoặc gõ `r` trong terminal
5. **Error overlay** — lỗi hiện ngay trên màn hình điện thoại (giống Web)
6. **Network request** — debug bằng Expo Dev Tools (gõ `d` trong terminal → mở trình duyệt)

---

## 🎯 Tóm tắt workflow đọc code hàng ngày

```
1. Xác định màn hình cần sửa
   → Tìm trong src/types/index.ts (RootStackParamList)
   
2. Mở component trong src/screens/
   → Xem nó render component gì, gọi service nào
   
3. Tìm service tương ứng trong src/services/
   → Xem API path, method, request/response type
   
4. Kiểm tra BE controller/service
   → Đảm bảo API đã có endpoint tương ứng
   
5. Sửa code → reload app → kiểm tra
```

---

> **Mẹo cuối cùng:** Khi đọc một file, luôn check `import` ở đầu file để biết nó phụ thuộc vào file nào. Đây là cách nhanh nhất để hiểu luồng dữ liệu.
