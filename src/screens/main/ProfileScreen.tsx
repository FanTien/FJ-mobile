import { Alert } from '@/utils/feedback';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types';
import { storage } from '@/services/storage';
import { logout } from '@/services/auth';
import { getMyProfile } from '@/services/employeeService';
import { getMyCompany } from '@/services/companyService';
import { Ionicons } from '@expo/vector-icons';

type ProfileNav = NativeStackNavigationProp<RootStackParamList, 'Login'>;

export default function ProfileScreen() {
  const navigation = useNavigation<ProfileNav>();
  const [user, setUser] = useState<{ username: string; roles?: { id: number; name: string }[] } | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    storage.getUser().then(setUser);
  }, []);

  // Load avatar theo ROLE:
  //   - USER    → getMyProfile() (employee profile) lấy avatarUrl thật
  //   - COMPANY → getMyCompany() lấy logoUrl của công ty (giống màn Quản lý công ty)
  // Trước đây chỉ load cho USER → tài khoản COMPANY luôn hiện icon mặc định.
  // Đã fix: COMPANY giờ hiển thị logo công ty làm avatar.
  //
  // Lưu ý: getMyProfile yêu cầu hasRole('USER'), getMyCompany yêu cầu hasRole('COMPANY')
  // — mỗi role chỉ gọi đúng API của mình, tránh 403.
  //
  // useFocusEffect (thay vì useEffect): reload mỗi khi màn hình được focus.
  // → Sau khi user upload avatar trong EditProfileScreen rồi quay lại,
  //   avatar ở đây tự động cập nhật (không cần thoát app).
  //
  // ⚠️ QUAN TRỌNG: roles trong response login là RoleEnum ("USER"/"COMPANY"),
  // KHÔNG có prefix "ROLE_". Prefix "ROLE_" chỉ xuất hiện trong JWT claim.
  // So sánh 'ROLE_USER' sẽ luôn false → avatar không bao giờ load. Đã fix!
  useFocusEffect(
    React.useCallback(() => {
      const roleName = user?.roles?.[0]?.name;

      if (roleName === 'USER') {
        getMyProfile()
          .then((profile) => setAvatarUrl(profile.avatarUrl ?? null))
          .catch(() => {}); // Lỗi thì giữ avatar placeholder, không crash
      } else if (roleName === 'COMPANY') {
        getMyCompany()
          .then((company) => setAvatarUrl(company.logoUrl ?? null))
          .catch(() => {}); // Lỗi thì giữ avatar placeholder, không crash
      }
    }, [user]),
  );

  const isCompany = user?.roles?.[0]?.name === 'COMPANY';
  const roleName = isCompany ? 'Nhà tuyển dụng' : 'Người tìm việc';

  const handleLogout = () => {
    Alert.alert('Đăng xuất', 'Bạn có chắc muốn đăng xuất?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: async () => {
          await logout();
          // ProfileScreen nằm trong Tab.Navigator
          // Cần reset parent Stack (chứa Login) chứ không phải Tab
          navigation.getParent()?.reset({
            index: 0,
            routes: [{ name: 'Login' }],
          });
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Tài khoản</Text>
      </View>

      {/* Profile card */}
      <View style={styles.profileCard}>
        {/* Avatar: hiện ảnh thật nếu có, ngược lại icon mặc định */}
        {avatarUrl ? (
          <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
        ) : (
          <View style={styles.avatar}>
            <Ionicons name="person" size={40} color="#fff" />
          </View>
        )}
        <View style={styles.profileInfo}>
          <Text style={styles.username}>{user?.username ?? 'Người dùng'}</Text>
          <Text style={styles.role}>{roleName}</Text>
        </View>
      </View>

      {/* Menu items */}
      <View style={styles.menuSection}>
        {isCompany ? (
          // Menu "Quản lý công ty" — chỉ hiện cho role COMPANY.
          // Điều hướng tới CompanyProfileScreen (xem hồ sơ công ty của mình).
          // Dashboard thống kê nằm ngay trên màn Trang chủ (HomeScreen).
          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => navigation.navigate('CompanyProfile')}
          >
            <Ionicons name="business-outline" size={22} color="#4F46E5" />
            <Text style={styles.menuText}>Quản lý công ty</Text>
            <Ionicons name="chevron-forward" size={20} color="#D1D5DB" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('EmployeeProfile')}>
            <Ionicons name="person-outline" size={22} color="#4F46E5" />
            <Text style={styles.menuText}>Thông tin cá nhân</Text>
            <Ionicons name="chevron-forward" size={20} color="#D1D5DB" />
          </TouchableOpacity>
        )}

        {/* Menu "Công ty đã theo dõi" — CHỈ hiện cho role USER (employee).
            Mở màn danh sách công ty đang follow (GET /api/v1/follows/companies). */}
        {!isCompany && (
          <>
            <View style={styles.menuDivider} />
            <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('FollowedCompanies')}>
              <Ionicons name="heart-outline" size={22} color="#4F46E5" />
              <Text style={styles.menuText}>Công ty đã theo dõi</Text>
              <Ionicons name="chevron-forward" size={20} color="#D1D5DB" />
            </TouchableOpacity>
          </>
        )}

        <View style={styles.menuDivider} />

        {/* Menu "Quản lý tin tuyển dụng" — COMPANY: list job của công ty mình.
            USER: "Việc làm đã ứng tuyển" — danh sách đơn đã apply (GET /api/v1/applications/me). */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={isCompany ? () => navigation.navigate('JobManage') : () => navigation.navigate('MyApplications')}
        >
          <Ionicons name={isCompany ? "briefcase" : "briefcase-outline"} size={22} color="#4F46E5" />
          <Text style={styles.menuText}>{isCompany ? 'Quản lý tin tuyển dụng' : 'Việc làm đã ứng tuyển'}</Text>
          <Ionicons name="chevron-forward" size={20} color="#D1D5DB" />
        </TouchableOpacity>

        <View style={styles.menuDivider} />

        {/* Menu "Đổi mật khẩu" — push màn hình ChangePassword (dùng chung cho cả USER và COMPANY).
            BE: POST /api/v1/auth/change-password — yêu cầu đã đăng nhập. */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => navigation.navigate('ChangePassword')}
        >
          <Ionicons name="lock-closed-outline" size={22} color="#4F46E5" />
          <Text style={styles.menuText}>Đổi mật khẩu</Text>
          <Ionicons name="chevron-forward" size={20} color="#D1D5DB" />
        </TouchableOpacity>
      </View>

      {/* Logout */}
      <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
        <Ionicons name="log-out-outline" size={22} color="#EF4444" />
        <Text style={styles.logoutText}>Đăng xuất</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  header: {
    paddingTop: 16,
    paddingHorizontal: 24,
    paddingBottom: 20,
    backgroundColor: '#4F46E5',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#fff',
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: -20,
    padding: 20,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarImage: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EEF2FF',
  },
  profileInfo: {
    marginLeft: 16,
    flex: 1,
  },
  username: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111827',
  },
  role: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 4,
  },
  menuSection: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 24,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
  },
  menuText: {
    flex: 1,
    fontSize: 15,
    color: '#374151',
    marginLeft: 14,
  },
  menuDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginHorizontal: 16,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 16,
    paddingVertical: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  logoutText: {
    color: '#EF4444',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
});
