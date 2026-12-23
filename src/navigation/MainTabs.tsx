import { webLayout } from '@/config/layout';
// MainTabs - Thanh tab dưới cùng (Bottom Tab Navigator)
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import type { MainTabParamList } from '@/types';
import HomeScreen from '@/screens/main/HomeScreen';
import SearchScreen from '@/screens/main/SearchScreen';
import SavedJobsScreen from '@/screens/main/SavedJobsScreen';
import ProfileScreen from '@/screens/main/ProfileScreen';
import CandidateSearchScreen from '@/screens/main/CandidateSearchScreen';
import JobManageScreen from '@/screens/main/JobManageScreen';
import { storage } from '@/services/storage';

// TẠO TAB NAVIGATOR
// Generic <MainTabParamList> truyền vào để TypeScript tự động kiểm tra
// tên tab khi gọi navigation.navigate(...).
// Sai tên -> báo lỗi ngay khi code (compile time).
const Tab = createBottomTabNavigator<MainTabParamList>();

// KIỂU ICON - lấy danh sách tên icon hợp lệ từ Ionicons
// React.ComponentProps<typeof Ionicons>['name'] = union type của tất
// cả tên icon có sẵn trong Ionicons (hàng nghìn icon).
// Dùng kiểu này -> TypeScript tự động gợi ý (autocomplete) và kiểm
// tra lỗi nếu gõ sai tên icon - không cần nhớ tên icon thủ công.
type TabIconName = React.ComponentProps<typeof Ionicons>['name'];

// ĐỊNH NGHĨA ICON CHO TỪNG TAB
// Ionicons có 2 phiên bản cho mỗi icon:
//   - "home" (filled - đậm)    -> dùng khi tab đang được chọn (focused)
//   - "home-outline" (outline) -> dùng khi tab không được chọn
//
// Record<keyof MainTabParamList, { focused: string; default: string }>
// = object với key là tên tab, value là object chứa 2 icon.
const TAB_ICONS: Record<keyof MainTabParamList, { focused: TabIconName; default: TabIconName }> = {
  HomeTab:         { focused: 'home',         default: 'home-outline' },         // 🏠 Trang chủ
  Search:          { focused: 'search',       default: 'search-outline' },       // 🔍 Tìm kiếm (USER)
  Saved:           { focused: 'bookmark',     default: 'bookmark-outline' },     // 🔖 Đã lưu (USER)
  Profile:         { focused: 'person',       default: 'person-outline' },       // 👤 Cá nhân
  CandidateSearch: { focused: 'people',       default: 'people-outline' },       // 👥 Tìm ứng viên (COMPANY)
  JobManageTab:    { focused: 'briefcase',    default: 'briefcase-outline' },    // 💼 Quản lý tin (COMPANY)
};

// NHÃN (LABEL) HIỂN THỊ DƯỚI ICON
const TAB_LABELS: Record<keyof MainTabParamList, string> = {
  HomeTab: 'Trang chủ',
  Search: 'Tìm kiếm',
  Saved: 'Đã lưu',
  Profile: 'Cá nhân',
  CandidateSearch: 'Tìm ứng viên',
  JobManageTab: 'Quản lý tin',
};  

  
  export default function MainTabs() {
    // ---- Role của user hiện tại ----
    // Đọc từ storage (lưu lúc login) — quyết định hiển thị tab nào.
    // null = chưa đọc xong → hiện spinner (tránh flash tab sai role).
    const [role, setRole] = useState<string | null>(null);
    const { width } = useWindowDimensions();

    useEffect(() => {
      storage.getUser()
        .then((u) => setRole(u?.roles?.[0]?.name ?? null))
        .catch(() => setRole(null));
    }, []);

    // Chưa biết role → spinner ngắn (đọc storage rất nhanh)
    if (role === null) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F9FAFB' }}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      );
    }

    const isCompany = role === 'COMPANY';
    const employerWeb = Platform.OS === 'web' && isCompany;
    const responsiveWeb = Platform.OS === 'web' && (isCompany || role === 'USER');
    const sidebar = responsiveWeb && width >= webLayout.desktop;

    return (
    // ---- Tab.Navigator ----
    // screenOptions: Cấu hình chung cho TẤT CẢ các tab (đỡ phải
    // viết lại cho từng tab). Nhận 1 function với tham số { route }.
    //
    // route: object chứa thông tin về tab hiện tại
    //   route.name = 'HomeTab' | 'Search' | 'Saved' | 'Profile'
    <Tab.Navigator
      screenOptions={({ route }) => ({
        // headerShown: false — Ẩn header mặc định của Tab.
        // Mỗi màn hình tự quản lý header riêng (giống AppNavigator).
        headerShown: false,

        // ---- Icon cho tab ----
        // tabBarIcon: Hàm render icon. React Navigation tự động gọi
        // với các tham số:
        //   focused: boolean — tab này đang được chọn?
        //   color: màu sắc (active hoặc inactive)
        //   size: kích thước icon (mặc định ~24)
        tabBarIcon: ({ focused, color, size }) => {
          // Lấy cặp icon ứng với tên tab hiện tại
          const icons = TAB_ICONS[route.name as keyof MainTabParamList];
          return (
            <Ionicons
              // focused ? icon đậm : icon outline
              name={focused ? icons.focused : icons.default}
              size={size}
              color={color}
            />
          );
        },

        // ---- Nhãn dưới icon ----
        tabBarLabel: employerWeb && route.name === 'HomeTab' ? 'Tổng quan' : responsiveWeb && !isCompany && route.name === 'Search' ? 'Tìm việc / Công ty' : TAB_LABELS[route.name as keyof MainTabParamList],
        tabBarPosition: responsiveWeb ? (sidebar ? 'left' : 'top') : 'bottom',
        ...(responsiveWeb ? {
          tabBarLabelPosition: sidebar || width >= webLayout.tablet ? 'beside-icon' as const : 'below-icon' as const,
          tabBarActiveBackgroundColor: '#EEF2FF',
          tabBarItemStyle: {
            borderRadius: 12,
            minHeight: 48,
            marginVertical: sidebar ? 5 : 0,
          },
        } : {}),

        // ---- Màu sắc ----
        // active tint: tab đang chọn → màu indigo (#4F46E5)
        // inactive tint: tab không chọn → màu xám (#9CA3AF)
        tabBarActiveTintColor: '#4F46E5',
        tabBarInactiveTintColor: responsiveWeb ? '#64748B' : '#9CA3AF',

        // ---- Style thanh tab ----
        tabBarStyle: responsiveWeb ? {
          backgroundColor: '#fff',
          borderTopWidth: 0,
          borderBottomWidth: sidebar ? 0 : 1,
          borderBottomColor: '#E2E8F0',
          borderRightWidth: sidebar ? 1 : 0,
          borderRightColor: '#E2E8F0',
          paddingHorizontal: sidebar ? 14 : 8,
          paddingTop: sidebar ? 28 : 8,
          paddingBottom: 8,
          // Override the library's responsive minWidth, which can exceed width.
          ...(sidebar ? { width: webLayout.sidebar, minWidth: webLayout.sidebar, maxWidth: webLayout.sidebar } : { height: 68 }),
        } : {
          backgroundColor: '#fff',                     // Nền trắng
          borderTopWidth: 1,                           // Viền mỏng phía trên
          borderTopColor: '#F3F4F6',                   // Màu viền xám nhạt
          paddingBottom: 8,                            // Đệm dưới (tránh sát cạnh)
          paddingTop: 8,                               // Đệm trên
          height: 60,                                  // Chiều cao thanh tab
        },

        // ---- Style chữ label ----
        tabBarLabelStyle: {
          fontSize: responsiveWeb ? (sidebar || width >= webLayout.tablet ? 13 : 11) : 11,
          fontWeight: '600',                           // Hơi đậm
        },
      })}
    >
      {/* ===== Tab.Screen theo ROLE =====
          Mỗi Tab.Screen = 1 tab trong bottom bar.
          name: phải khớp với key trong MainTabParamList
          component: màn hình sẽ render khi tab được chọn
        */}
      <Tab.Screen name="HomeTab" component={HomeScreen} />
      {isCompany ? (
        <>
          <Tab.Screen name="CandidateSearch" component={CandidateSearchScreen} />
          <Tab.Screen name="JobManageTab" component={JobManageScreen} />
        </>
      ) : (
        <>
          <Tab.Screen name="Search" component={SearchScreen} />
          <Tab.Screen name="Saved" component={SavedJobsScreen} />
        </>
      )}
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}
