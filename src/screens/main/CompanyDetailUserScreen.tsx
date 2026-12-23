import { Alert } from '@/utils/feedback';
// =====================================================================
// CompanyDetailUserScreen — Chi tiết công ty (dành cho USER — public)
// =====================================================================
// Màn hình xem chi tiết 1 công ty khi tìm kiếm công ty, mở từ
// CompanySearchScreen (tap vào card công ty). Bất kỳ ai cũng xem được.
//
// 📡 API dùng (đều PUBLIC):
//   - GET /api/v1/companies/{id}            → getCompanyById()
//   - GET /api/v1/companies/{id}/ratings    → getCompanyRating()
//   - GET /api/v1/companies/{id}/reviews    → getCompanyReviews()
//   - GET /api/v1/jobs/company/{companyId}  → getJobsByCompany() (job của công ty)
//
// 🧱 Cấu trúc màn hình (ScrollView cuộn cả trang):
//   1. Header: logo + tên công ty + badge ngành + follower
//   2. Rating: điểm TB + số review + phân bố sao (1-5)
//   3. Thông tin chung: quy mô, thành phố, địa chỉ, website, email, phone
//   4. Mô tả công ty
//   5. Việc làm đang tuyển (danh sách job — tap mở JobDetailUser)
//   6. Đánh giá (danh sách review — phân trang, mới nhất trước)
//
// ⚠️ KHÁC VỚI CompanyProfileScreen (COMPANY — xem công ty CỦA MÌNH + sửa):
//   bản USER này chỉ XEM, không có quyền sửa.

import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Image,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type {
  CompanyResponse,
  CompanyRatingResponse,
  FollowStatusResponse,
  JobResponse,
  ReviewResponse,
  RootStackParamList,
} from '@/types';
import { getCompanyById, getFollowStatus, followCompany, unfollowCompany } from '@/services/companyService';
import { getCompanyRating, getCompanyReviews, deleteReview } from '@/services/reviewService';
import { getMyProfile } from '@/services/employeeService';
import { getJobsByCompany } from '@/services/jobService';
import { getCityLabel } from '@/constants/cities';
import { storage } from '@/services/storage';
import { Ionicons } from '@expo/vector-icons';
import { formatSalary } from '@/utils/format';

import { webLayout } from '@/config/layout';
const isWeb = Platform.OS === 'web';

type CompanyDetailNav = NativeStackNavigationProp<RootStackParamList, 'CompanyDetailUser'>;

/** Định dạng ngày: ISO instant → dd/MM/yyyy */
function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Lấy message lỗi từ API response (axios) — kèm fallback tiếng Việt */
function extractErrorMsg(reason: unknown, fallback: string): string {
  const err = reason as { response?: { data?: { message?: string } } } | undefined;
  return err?.response?.data?.message || fallback;
}

export default function CompanyDetailUserScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'CompanyDetailUser'>>();
  const { companyId } = route.params;
  return <CompanyDetailContent key={companyId} companyId={companyId} />;
}

function CompanyDetailContent({ companyId }: { companyId: number }) {
  const navigation = useNavigation<CompanyDetailNav>();
  const { width } = useWindowDimensions();
  const wide = isWeb && width >= webLayout.desktop;
  const generation = useRef(0);
  const jobsPending = useRef(false);
  const reviewsPending = useRef(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [followError, setFollowError] = useState(false);
  const [moreError, setMoreError] = useState({ jobs: '', reviews: '' });

  // ---- State: thông tin công ty + rating ----
  const [company, setCompany] = useState<CompanyResponse | null>(null);
  const [rating, setRating] = useState<CompanyRatingResponse | null>(null);

  // ---- State: danh sách job của công ty ----
  const [jobs, setJobs] = useState<JobResponse[]>([]);
  const [jobsPage, setJobsPage] = useState(0);
  const [jobsHasNext, setJobsHasNext] = useState(false);
  const [jobsLoadingMore, setJobsLoadingMore] = useState(false);

  // ---- State: danh sách review ----
  const [reviews, setReviews] = useState<ReviewResponse[]>([]);
  const [reviewsPage, setReviewsPage] = useState(0);
  const [reviewsHasNext, setReviewsHasNext] = useState(false);
  const [reviewsLoadingMore, setReviewsLoadingMore] = useState(false);

  // ---- State: trạng thái UI ----
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // ---- State: lỗi TỪNG PHẦN (dùng cho Promise.allSettled) ----
  // 1 API lỗi không làm trắng cả màn → mỗi section lỗi hiện ghi chú riêng.
  const [sectionErrors, setSectionErrors] = useState<{
    rating?: string;
    jobs?: string;
    reviews?: string;
  }>({});

  // Ref đánh dấu đã từng load được company 1 lần chưa.
  // Dùng để phân biệt: LẦN ĐẦU tải lỗi → màn hình lỗi (không có gì để show);
  // kéo REFRESH lỗi → giữ dữ liệu cũ, không trắng màn.
  const companyLoadedRef = useRef(false);

  // ---- State: FOLLOW công ty ----
  // followStatus: { followerCount, isFollowing } — từ GET /follows/companies/{id}/status
  // (public, không cần đăng nhập; isFollowing chỉ đúng với user role USER)
  const [followStatus, setFollowStatus] = useState<FollowStatusResponse | null>(null);
  const [followBusy, setFollowBusy] = useState(false); // Đang gọi API follow/unfollow?
  // User hiện tại có role USER không — CHỈ USER mới được follow + review (BE hasRole('USER'))
  const [isUserRole, setIsUserRole] = useState(false);
  // employeeId của user hiện tại — dùng để nhận diện review CỦA MÌNH trong list.
  // ⚠️ KHÔNG dùng storage.getUser().id (User.id) — BE ReviewResponse.employeeId
  // là Employee.id (ReviewService.toResponse dùng employee.getId()), KHÁC User.id.
  // Phải gọi GET /api/v1/employees/me (getMyProfile) để lấy employee.id.
  const [myEmployeeId, setMyEmployeeId] = useState<number | null>(null);
  // Đang xoá review không — khoá nút tránh bấm nhiều lần
  const [deletingReview, setDeletingReview] = useState(false);

  /**
   * fetchAll — Tải toàn bộ dữ liệu màn chi tiết (company + rating + jobs + reviews).
   * Dùng cho lần đầu + kéo refresh.
   *
   * ⚠️ Dùng Promise.allSettled thay Promise.all: 1 API lỗi KHÔNG làm trắng cả màn.
   *   - company           : dữ liệu CỐT LÕI → lỗi vẫn ra màn hình lỗi + nút Thử lại (UX cũ).
   *   - rating/jobs/reviews: dữ liệu PHỤ → lỗi chỉ để trống section đó + ghi chú inline,
   *                          các phần còn lại vẫn hiển thị bình thường.
   */
  const fetchAll = useCallback(async (isRefresh = false) => {
    const version = ++generation.current;
    if (isWeb) {
      setMoreError({ jobs: '', reviews: '' });
      setFollowStatus(null);
      setFollowError(false);
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    setSectionErrors({});

    const [companyRes, ratingRes, jobsRes, reviewsRes, followRes] = await Promise.allSettled([
      getCompanyById(companyId),
      getCompanyRating(companyId),
      getJobsByCompany(companyId, undefined, 0, 20),
      getCompanyReviews(companyId, { page: 0, size: 10 }),
      getFollowStatus(companyId),
    ]);

    if (isWeb && version !== generation.current) return;

    // ---- 1. Company lỗi -------------------------------------------------------------
    if (companyRes.status === 'rejected') {
      // Lần đầu tải (chưa từng load được) → không có gì để render → màn hình lỗi + Thử lại
      if (isWeb && [401, 403, 404].includes(companyRes.reason?.response?.status)) {
        setCompany(null);
        companyLoadedRef.current = false;
      }
      if (isWeb || !companyLoadedRef.current) {
        setError(extractErrorMsg(companyRes.reason, 'Không thể tải thông tin công ty'));
      }
      // Ngược lại (đang refresh mà company lỗi) → GIỮ dữ liệu cũ, không trắng màn
      setLoading(false);
      setRefreshing(false);
      return;
    }

    companyLoadedRef.current = true;
    setCompany(companyRes.value);

    // ---- 2. Rating (phụ) — lỗi thì hiện ghi chú inline, không giả số 0 ----------------
    if (ratingRes.status === 'fulfilled') {
      setRating(ratingRes.value);
    } else {
      setRating(null);
      setSectionErrors((prev) => ({
        ...prev,
        rating: extractErrorMsg(ratingRes.reason, 'Không tải được đánh giá'),
      }));
    }

    // ---- 3. Jobs (phụ) — lỗi thì để trống list + ghi chú inline ----------------------
    if (jobsRes.status === 'fulfilled') {
      const jobsData = jobsRes.value;
      setJobs(jobsData.items);
      setJobsPage(0);
      setJobsHasNext(jobsData.hasNext);
    } else {
      setJobs([]);
      setJobsPage(0);
      setJobsHasNext(false);
      setSectionErrors((prev) => ({
        ...prev,
        jobs: extractErrorMsg(jobsRes.reason, 'Không tải được việc làm'),
      }));
    }

    // ---- 4. Reviews (phụ) — lỗi thì để trống list + ghi chú inline -------------------
    if (reviewsRes.status === 'fulfilled') {
      const reviewsData = reviewsRes.value;
      setReviews(reviewsData.items);
      setReviewsPage(0);
      setReviewsHasNext(reviewsData.hasNext);
    } else {
      setReviews([]);
      setReviewsPage(0);
      setReviewsHasNext(false);
      setSectionErrors((prev) => ({
        ...prev,
        reviews: extractErrorMsg(reviewsRes.reason, 'Không tải được đánh giá'),
      }));
    }

    // ---- 5. Follow status (phụ) — lỗi thì bỏ qua, giữ state cũ (mặc định chưa follow) ----
    // Status là PUBLIC (không cần đăng nhập) nên rất hiếm khi fail;
    // nếu fail thì KHÔNG update → nút giữ trạng thái trước đó.
    if (followRes.status === 'fulfilled') {
      setFollowStatus(followRes.value);
    } else if (isWeb) setFollowError(true);

    setLoading(false);
    setRefreshing(false);
  }, [companyId]);

  // useFocusEffect: refetch khi quay về màn hình này
  useFocusEffect(
    React.useCallback(() => {
      void fetchAll();
      return () => { if (isWeb) generation.current += 1; };
    }, [fetchAll]),
  );

  // useEffect: đọc role + employee.id của user hiện tại (chạy 1 lần khi mount).
  // Chỉ user role USER mới hiển thị nút Follow/Unfollow/Review — BE chặn hasRole('USER').
  // Lấy employee.id qua getMyProfile (xem chú thích state myEmployeeId phía trên).
  useEffect(() => {
    storage.getUser().then((u) => {
      const isUser = u?.roles?.some((r) => r.name === 'USER') ?? false;
      setIsUserRole(isUser);
      if (isUser) {
        // User chưa có employee profile (hiếm) → catch → myEmployeeId = null
        // → không hiện nút Sửa/Xoá (POST review cũng sẽ fail EMPLOYEE_NOT_FOUND).
        getMyProfile()
          .then((p) => setMyEmployeeId(p.id))
          .catch(() => setMyEmployeeId(null));
      }
    });
  }, []);

  // ---- Handler: cuộn tới cuối danh sách JOB → load trang kế ----
  const handleLoadMoreJobs = async () => {
    if (!jobsHasNext || jobsLoadingMore || loading || refreshing || jobsPending.current) return;
    jobsPending.current = true;
    const version = generation.current;
    setMoreError(prev => ({ ...prev, jobs: '' }));
    setJobsLoadingMore(true);
    try {
      const data = await getJobsByCompany(companyId, undefined, jobsPage + 1, 20);
      if (isWeb && version !== generation.current) return;
      setJobs((prev) => [...prev, ...data.items.filter(item => !prev.some(old => old.id === item.id))]);
      setJobsPage(jobsPage + 1);
      setJobsHasNext(data.hasNext);
    } catch {
      if (isWeb && version === generation.current)
        setMoreError(prev => ({ ...prev, jobs: 'Không tải được trang tiếp theo. Bấm Xem thêm để thử lại.' }));
    } finally {
      jobsPending.current = false;
      setJobsLoadingMore(false);
    }
  };

  // ---- Handler: cuộn tới cuối danh sách REVIEW → load trang kế ----
  const handleLoadMoreReviews = async () => {
    if (!reviewsHasNext || reviewsLoadingMore || loading || refreshing || reviewsPending.current) return;
    reviewsPending.current = true;
    const version = generation.current;
    setMoreError(prev => ({ ...prev, reviews: '' }));
    setReviewsLoadingMore(true);
    try {
      const data = await getCompanyReviews(companyId, { page: reviewsPage + 1, size: 10 });
      if (isWeb && version !== generation.current) return;
      setReviews((prev) => [...prev, ...data.items.filter(item => !prev.some(old => old.id === item.id))]);
      setReviewsPage(reviewsPage + 1);
      setReviewsHasNext(data.hasNext);
    } catch {
      if (isWeb && version === generation.current)
        setMoreError(prev => ({ ...prev, reviews: 'Không tải được trang tiếp theo. Bấm Xem thêm để thử lại.' }));
    } finally {
      reviewsPending.current = false;
      setReviewsLoadingMore(false);
    }
  };

  // ---- Review CỦA user hiện tại trong danh sách đã tải (nếu có) ----
  // So sánh r.employeeId với myEmployeeId (Employee.id — khớp BE).
  // Lưu ý: chỉ tìm trong trang review đã load — nếu review của mình nằm
  // ở trang sau thì nút sẽ hiện "Viết đánh giá" (BE chặn trùng khi POST,
  // Alert sẽ hiện message lỗi — UX chấp nhận được).
  const myReview = myEmployeeId != null
    ? reviews.find((r) => r.employeeId === myEmployeeId) ?? null
    : null;

  // ---- Handler: bấm nút "Viết đánh giá" / "Sửa đánh giá" ----
  const handleOpenReviewForm = () => {
    navigation.navigate('ReviewForm', {
      companyId,
      // Có review của mình → truyền kèm để form pre-fill + chuyển sang chế độ SỬA
      review: myReview ?? undefined,
    });
  };

  // ---- Handler: bấm nút "Xoá đánh giá" (Alert xác nhận trước) ----
  const handleDeleteReview = () => {
    if (!myReview || deletingReview) return;
    Alert.alert(
      'Xoá đánh giá',
      'Bạn chắc chắn muốn xoá đánh giá của mình cho công ty này?',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Xoá',
          style: 'destructive',
          onPress: async () => {
            setDeletingReview(true);
            try {
              await deleteReview(myReview.id);
              // Xoá thành công → refetch lại rating + list review
              await fetchAll();
            } catch (err: any) {
              Alert.alert('Lỗi', err.response?.data?.message || 'Không thể xoá đánh giá.');
            } finally {
              setDeletingReview(false);
            }
          },
        },
      ],
    );
  };

  // ---- Handler: bấm nút Theo dõi / Bỏ theo dõi ----
  // Optimistic UI: đổi trạng thái hiển thị NGAY (isFollowing + followerCount ±1),
  // rồi mới gọi API. Nếu API lỗi → ROLLBACK về trạng thái cũ.
  // (Cách này làm nút phản hồi tức thì, không cần chờ mạng.)
  const handleToggleFollow = async () => {
    if (!company || followBusy || (isWeb && (!followStatus || loading || refreshing))) return; // Chưa có company hoặc đang xử lý → bỏ qua
    setFollowBusy(true);
    const wasFollowing = followStatus?.isFollowing ?? false;
    const baseCount = followStatus?.followerCount ?? company.followerCount;

    // 1. Đổi UI ngay (optimistic)
    setFollowStatus({
      isFollowing: !wasFollowing,
      followerCount: Math.max(0, baseCount + (wasFollowing ? -1 : 1)),
    });

    try {
      // 2. Gọi API thật
      if (wasFollowing) {
        await unfollowCompany(company.id);
      } else {
        await followCompany(company.id);
      }
    } catch {
      // 3. Lỗi → khôi phục trạng thái trước đó
      setFollowStatus({ isFollowing: wasFollowing, followerCount: baseCount });
      Alert.alert('Không thể cập nhật', 'Không lưu được trạng thái theo dõi. Vui lòng thử lại.');
    } finally {
      setFollowBusy(false);
    }
  };

  // Loading
  if (loading && !company) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        <Header navigation={navigation} onRefresh={() => fetchAll(true)} busy={loading || refreshing} />
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      </View>
    );
  }

  // Error
  if (error && !company) {
    return (
      <View style={[styles.container, isWeb && web.page]}>
        <Header navigation={navigation} onRefresh={() => fetchAll(true)} busy={loading || refreshing} />
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => fetchAll()}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, isWeb && web.page]}>
      <Header navigation={navigation} onRefresh={() => fetchAll(true)} busy={loading || refreshing} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, isWeb && web.content]}
        showsVerticalScrollIndicator={isWeb}
        refreshControl={isWeb ? undefined : (
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchAll(true)} />
        )}
      >
        {isWeb && error && <Text accessibilityRole="alert" style={web.error}>{error}</Text>}
        {isWeb && company?.coverUrl && !coverFailed && (
          <Image source={{ uri: company.coverUrl }} style={web.cover}
            resizeMode="cover" onError={() => setCoverFailed(true)} />
        )}
        {/* ===== Header công ty: logo + tên + follower ===== */}
        <View style={[styles.companyHeader, isWeb && web.overview]}>
          {company?.logoUrl && !logoFailed ? (
            <Image source={{ uri: company.logoUrl }} style={styles.logoImage} onError={() => setLogoFailed(true)} />
          ) : (
            <View style={styles.logoWrap}>
              <Text style={styles.logoText} numberOfLines={1}>{company?.name?.[0] ?? '?'}</Text>
            </View>
          )}
          <View style={styles.companyTitleInfo}>
            <Text style={styles.companyName}>{company?.name}</Text>
            {company?.industry ? (
              <View style={styles.industryBadge}>
                <Ionicons name="business-outline" size={12} color="#4F46E5" />
                <Text style={styles.industryBadgeText}>{company.industry}</Text>
              </View>
            ) : null}
            <View style={styles.metaRow}>
              <Ionicons name="people-outline" size={14} color="#6B7280" />
              <Text style={styles.metaRowText}>
                {followStatus?.followerCount ?? company?.followerCount ?? 0} theo dõi
              </Text>
            </View>

            {/* Nút Follow / Unfollow — CHỈ hiện với user role USER (BE chặn hasRole('USER')) */}
            {isUserRole && (
              <TouchableOpacity
                style={[
                  styles.followButton,
                  followStatus?.isFollowing && styles.followButtonActive,
                ]}
                onPress={handleToggleFollow}
                accessibilityRole="button"
                disabled={followBusy || (isWeb && (!followStatus || loading || refreshing))}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={followStatus?.isFollowing ? 'heart' : 'heart-outline'}
                  size={16}
                  color={followStatus?.isFollowing ? '#fff' : '#4F46E5'}
                />
                <Text
                  style={[
                    styles.followButtonText,
                    followStatus?.isFollowing && styles.followButtonTextActive,
                  ]}
                >
                  {isWeb && !followStatus ? (followError ? 'Chưa tải được' : 'Đang kiểm tra…') : followStatus?.isFollowing ? 'Đang theo dõi' : 'Theo dõi'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {isWeb && followError && <Text accessibilityRole="alert" style={web.error}>Chưa tải được trạng thái theo dõi. Hãy bấm Làm mới để thử lại.</Text>}
        <View style={wide && web.columns}>
        <View style={wide && web.side}>
        {/* ===== Rating tổng quan ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Đánh giá</Text>
          {sectionErrors.rating ? (
            <View style={styles.inlineErrorRow}>
              <Ionicons name="alert-circle-outline" size={16} color="#F59E0B" />
              <Text style={styles.inlineErrorText}>{sectionErrors.rating}</Text>
            </View>
          ) : (
          <View style={styles.ratingHeader}>
            <View style={styles.ratingBig}>
              <Text style={styles.ratingBigNumber}>{rating?.averageRating?.toFixed(1) ?? '0.0'}</Text>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Ionicons
                    key={s}
                    name={s <= Math.round(rating?.averageRating ?? 0) ? 'star' : 'star-outline'}
                    size={16}
                    color="#F59E0B"
                  />
                ))}
              </View>
              <Text style={styles.ratingTotalText}>{rating?.totalReviews ?? 0} đánh giá</Text>
            </View>

            {/* Phân bố sao */}
            <View style={styles.distribution}>
              {[5, 4, 3, 2, 1].map((star) => {
                const count = rating?.ratingDistribution?.[String(star)] ?? 0;
                const total = rating?.totalReviews ?? 0;
                const pct = total > 0 ? (count / total) * 100 : 0;
                return (
                  <View key={star} style={styles.distRow}>
                    <Text style={styles.distLabel}>{star}★</Text>
                    <View style={styles.distBarBg}>
                      <View style={[styles.distBarFill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={styles.distCount}>{count}</Text>
                  </View>
                );
              })}
            </View>
          </View>
          )}
        </View>

        {/* ===== Thông tin chung ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Thông tin công ty</Text>
          <View style={styles.infoGrid}>
            <InfoRow icon="business-outline" label="Quy mô" value={company?.companySize || 'Chưa cập nhật'} />
            <InfoRow icon="location-outline" label="Thành phố" value={getCityLabel(company?.city)} />
            <InfoRow icon="home-outline" label="Địa chỉ" value={company?.address || 'Chưa cập nhật'} />
            <InfoRow icon="globe-outline" label="Website" value={company?.website || 'Chưa cập nhật'} />
            <InfoRow icon="mail-outline" label="Email" value={company?.email || 'Chưa cập nhật'} />
            <InfoRow icon="call-outline" label="Điện thoại" value={company?.phone || 'Chưa cập nhật'} />
            <InfoRow icon="person-outline" label="Người liên hệ" value={company?.contactPosition || 'Chưa cập nhật'} />
          </View>
        </View>

        </View>
        <View style={wide && web.main}>
        {/* ===== Mô tả ===== */}
        {company?.description ? (
          <View style={[styles.section, isWeb && web.section]}>
            <Text style={styles.sectionTitle}>Giới thiệu</Text>
            <Text style={styles.paragraph}>{company.description}</Text>
          </View>
        ) : null}

        {/* ===== Việc làm của công ty ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>{isWeb ? 'Việc làm của công ty' : 'Việc làm đang tuyển'}</Text>
          {sectionErrors.jobs ? (
            <Text style={styles.sectionErrorText}>{sectionErrors.jobs}</Text>
          ) : jobs.length === 0 ? (
            <Text style={styles.emptyPlaceholder}>Công ty chưa đăng tin tuyển dụng</Text>
          ) : (
            <>
              {jobs.map((job) => (
                <TouchableOpacity
                  key={job.id}
                  style={styles.jobRow}
                  activeOpacity={0.7}
                  onPress={() => navigation.navigate('JobDetailUser', { jobId: job.id })}
                >
                  <View style={styles.jobRowInfo}>
                    <Text style={styles.jobRowTitle} numberOfLines={isWeb ? undefined : 1}>{job.title}</Text>
                    {isWeb && <Text style={styles.jobRowMetaText}>
                      {job.expired || job.status === 'EXPIRED' ? 'Hết hạn' : 'Đang tuyển'}
                    </Text>}
                    <View style={styles.jobRowMeta}>
                      <Ionicons name="location-outline" size={12} color="#9CA3AF" />
                      <Text style={styles.jobRowMetaText}>{getCityLabel(job.city)}</Text>
                      {job.salaryMin != null ? (
                        <>
                          <Ionicons name="cash-outline" size={12} color="#9CA3AF" />
                          <Text style={styles.jobRowMetaText}>
                            {formatSalary(job.salaryMin)} - {formatSalary(job.salaryMax)} {job.salaryCurrency}
                          </Text>
                        </>
                      ) : null}
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#D1D5DB" />
                </TouchableOpacity>
              ))}
              {isWeb && !!moreError.jobs && (
                <Text accessibilityRole="alert" style={web.error}>{moreError.jobs}</Text>
              )}
              {jobsLoadingMore && <ActivityIndicator style={styles.loadMoreLoader} color="#4F46E5" />}
              {!jobsHasNext && jobs.length > 0 && (
                <Text style={styles.endText}>Đã hiển thị toàn bộ việc làm</Text>
              )}
              {jobsHasNext && !jobsLoadingMore && (
                <TouchableOpacity accessibilityRole="button" disabled={loading || refreshing} style={styles.loadMoreBtn} onPress={handleLoadMoreJobs}>
                  <Text style={styles.loadMoreText}>Xem thêm việc làm</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>

        {/* ===== Đánh giá của người dùng ===== */}
        <View style={[styles.section, isWeb && web.section]}>
          <Text style={styles.sectionTitle}>Đánh giá từ người dùng</Text>

          {/* Nút Viết / Sửa / Xoá đánh giá — CHỈ hiện với user role USER
              (BE chặn hasRole('USER')). Nếu đã review của mình trong list →
              nút "Sửa đánh giá" + "Xoá đánh giá", ngược lại → "Viết đánh giá". */}
          {isUserRole && !sectionErrors.reviews && (
            <View style={[styles.reviewActionRow, isWeb && web.wrap]}>
              {myReview ? (
                <>
                  <TouchableOpacity
                    style={[styles.reviewActionBtn, styles.reviewActionEdit]}
                    onPress={handleOpenReviewForm}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="create-outline" size={16} color="#4F46E5" />
                    <Text style={styles.reviewActionEditText}>Sửa đánh giá của tôi</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.reviewActionBtn, styles.reviewActionDelete]}
                    onPress={handleDeleteReview}
                    disabled={deletingReview}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="trash-outline" size={16} color="#DC2626" />
                    <Text style={styles.reviewActionDeleteText}>
                      {deletingReview ? 'Đang xoá...' : 'Xoá'}
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity
                  style={[styles.reviewActionBtn, styles.reviewActionWrite]}
                  onPress={handleOpenReviewForm}
                  activeOpacity={0.7}
                >
                  <Ionicons name="star-outline" size={16} color="#fff" />
                  <Text style={styles.reviewActionWriteText}>Viết đánh giá</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {sectionErrors.reviews ? (
            <Text style={styles.sectionErrorText}>{sectionErrors.reviews}</Text>
          ) : reviews.length === 0 ? (
            <Text style={styles.emptyPlaceholder}>Chưa có đánh giá nào</Text>
          ) : (
            <>
              {reviews.map((review) => (
                <View key={review.id} style={styles.reviewItem}>
                  <View style={styles.reviewHeader}>
                    {/* Avatar người đánh giá */}
                    {review.avatarUrl ? (
                      <Image source={{ uri: review.avatarUrl }} style={styles.reviewAvatar} />
                    ) : (
                      <View style={styles.reviewAvatarPlaceholder}>
                        <Text style={styles.reviewAvatarText}>{review.employeeName?.[0] ?? '?'}</Text>
                      </View>
                    )}
                    <View style={styles.reviewHeaderInfo}>
                      <Text style={styles.reviewAuthor} numberOfLines={isWeb ? undefined : 1}>{review.employeeName}</Text>
                      <View style={styles.starsRow}>
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Ionicons
                            key={s}
                            name={s <= review.rating ? 'star' : 'star-outline'}
                            size={12}
                            color="#F59E0B"
                          />
                        ))}
                      </View>
                    </View>
                    <Text style={styles.reviewDate}>{formatDate(review.createdAt)}</Text>
                  </View>

                  {review.title ? <Text style={styles.reviewTitle}>{review.title}</Text> : null}
                  {review.content ? <Text style={styles.reviewContent}>{review.content}</Text> : null}
                  {review.pros ? (
                    <Text style={styles.reviewPros}>👍 {review.pros}</Text>
                  ) : null}
                  {review.cons ? (
                    <Text style={styles.reviewCons}>👎 {review.cons}</Text>
                  ) : null}
                </View>
              ))}
              {isWeb && !!moreError.reviews && (
                <Text accessibilityRole="alert" style={web.error}>{moreError.reviews}</Text>
              )}
              {reviewsLoadingMore && <ActivityIndicator style={styles.loadMoreLoader} color="#4F46E5" />}
              {!reviewsHasNext && reviews.length > 0 && (
                <Text style={styles.endText}>Đã hiển thị toàn bộ đánh giá</Text>
              )}
              {reviewsHasNext && !reviewsLoadingMore && (
                <TouchableOpacity accessibilityRole="button" disabled={loading || refreshing} style={styles.loadMoreBtn} onPress={handleLoadMoreReviews}>
                  <Text style={styles.loadMoreText}>Xem thêm đánh giá</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>

        </View>
        </View>
        {/* Bottom spacing */}
        {isWeb && Object.keys(sectionErrors).length > 0 && (
          <TouchableOpacity accessibilityRole="button" disabled={loading || refreshing}
            style={styles.loadMoreBtn} onPress={() => fetchAll(true)}>
            <Text style={styles.loadMoreText}>Thử tải lại phần bị lỗi</Text>
          </TouchableOpacity>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

// ============================================================
//  HELPER COMPONENTS
// ============================================================

/** Header chung — chỉ có nút back + title (USER không có quyền sửa/xoá) */
function Header({ navigation, onRefresh, busy }: {
  navigation: CompanyDetailNav; onRefresh: () => void; busy: boolean;
}) {
  if (isWeb) return (
    <View style={web.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" style={web.action}
        onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Search', { initialMode: 'company' })}>
        <Ionicons name="arrow-back" size={22} color="#4F46E5" />
      </TouchableOpacity>
      <Text style={web.title}>Chi tiết công ty</Text>
      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onRefresh} style={web.action}>
        {busy ? <ActivityIndicator color="#4F46E5" /> : <Ionicons name="refresh-outline" size={20} color="#4F46E5" />}
        <Text style={styles.loadMoreText}>Làm mới</Text>
      </TouchableOpacity>
    </View>
  );
  return (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
        <Ionicons name="arrow-back" size={24} color="#fff" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Chi tiết công ty</Text>
      <View style={styles.backButton} />
    </View>
  );
}

function InfoRow({ icon, label, value }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
}) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={18} color="#6B7280" style={styles.infoIcon} />
      <View style={styles.infoContent}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue} numberOfLines={isWeb ? undefined : 1}>{value}</Text>
      </View>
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
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 16,
    backgroundColor: '#4F46E5',
  },
  backButton: { width: 40, alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#fff' },
  scrollView: { flex: 1 },
  scrollContent: { paddingBottom: 32 },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  errorText: { color: '#EF4444', fontSize: 14, textAlign: 'center', paddingHorizontal: 24 },
  retryButton: {
    marginTop: 8,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  // Company header
  companyHeader: {
    backgroundColor: '#fff',
    padding: 20,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoWrap: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoImage: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#EEF2FF',
  },
  logoText: { color: '#fff', fontSize: 22, fontWeight: '700' },
  companyTitleInfo: { flex: 1 },
  companyName: { fontSize: 20, fontWeight: '700', color: '#111827' },
  industryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
    marginTop: 6,
  },
  industryBadgeText: { fontSize: 12, color: '#4F46E5', fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  metaRowText: { fontSize: 13, color: '#6B7280' },

  // Nút Follow / Unfollow
  followButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    alignSelf: 'flex-start',
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#4F46E5',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  followButtonActive: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
  followButtonText: { fontSize: 13, fontWeight: '600', color: '#4F46E5' },
  followButtonTextActive: { color: '#fff' },

  // Sections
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
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#111827', marginBottom: 12 },
  paragraph: { fontSize: 14, color: '#6B7280', lineHeight: 22 },
  emptyPlaceholder: { fontSize: 14, color: '#D1D5DB', fontStyle: 'italic' },
  sectionErrorText: { fontSize: 13, color: '#F59E0B', fontStyle: 'italic' },
  inlineErrorRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inlineErrorText: { fontSize: 13, color: '#F59E0B', fontStyle: 'italic' },

  // Rating
  ratingHeader: { flexDirection: 'row', gap: 16 },
  ratingBig: { alignItems: 'center', minWidth: 90 },
  ratingBigNumber: { fontSize: 36, fontWeight: '800', color: '#111827' },
  starsRow: { flexDirection: 'row', gap: 2, marginTop: 4 },
  ratingTotalText: { fontSize: 12, color: '#9CA3AF', marginTop: 4 },
  distribution: { flex: 1, gap: 6 },
  distRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  distLabel: { fontSize: 12, color: '#6B7280', width: 22 },
  distBarBg: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F3F4F6',
    overflow: 'hidden',
  },
  distBarFill: { height: '100%', borderRadius: 3, backgroundColor: '#F59E0B' },
  distCount: { fontSize: 12, color: '#9CA3AF', width: 22, textAlign: 'right' },

  // Info grid
  infoGrid: { gap: 12 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start' },
  infoIcon: { marginTop: 2, width: 24 },
  infoContent: { flex: 1, marginLeft: 4 },
  infoLabel: { fontSize: 12, color: '#9CA3AF', marginBottom: 2 },
  infoValue: { fontSize: 14, color: '#374151' },

  // Jobs
  jobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    gap: 8,
  },
  jobRowInfo: { flex: 1 },
  jobRowTitle: { fontSize: 15, fontWeight: '600', color: '#111827' },
  jobRowMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, flexWrap: 'wrap' },
  jobRowMetaText: { fontSize: 12, color: '#9CA3AF' },

  // Reviews
  // Hàng nút Viết / Sửa / Xoá đánh giá
  reviewActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 6,
  },
  reviewActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
  },
  reviewActionWrite: { backgroundColor: '#4F46E5' },
  reviewActionWriteText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  reviewActionEdit: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#4F46E5',
  },
  reviewActionEditText: { color: '#4F46E5', fontSize: 14, fontWeight: '600' },
  reviewActionDelete: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  reviewActionDeleteText: { color: '#DC2626', fontSize: 14, fontWeight: '600' },

  reviewItem: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#EEF2FF' },
  reviewAvatarPlaceholder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  reviewAvatarText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  reviewHeaderInfo: { flex: 1 },
  reviewAuthor: { fontSize: 14, fontWeight: '600', color: '#111827' },
  reviewDate: { fontSize: 11, color: '#9CA3AF' },
  reviewTitle: { fontSize: 15, fontWeight: '700', color: '#111827', marginTop: 10 },
  reviewContent: { fontSize: 14, color: '#6B7280', lineHeight: 21, marginTop: 4 },
  reviewPros: { fontSize: 13, color: '#059669', marginTop: 6 },
  reviewCons: { fontSize: 13, color: '#DC2626', marginTop: 4 },

  // Load more / end
  loadMoreBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: 6,
  },
  loadMoreText: { fontSize: 14, color: '#4F46E5', fontWeight: '600' },
  loadMoreLoader: { marginVertical: 12 },
  endText: {
    textAlign: 'center',
    color: '#9CA3AF',
    fontSize: 13,
    marginVertical: 12,
  },
});

const web = StyleSheet.create({
  page: { backgroundColor: '#F4F6FB' },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 16, backgroundColor: '#fff' },
  title: { flex: 1, minWidth: 140, fontSize: 22, fontWeight: '700', color: '#17223B' },
  action: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  content: { width: '100%', maxWidth: webLayout.form, alignSelf: 'center', padding: 16 },
  cover: { width: '100%', height: 200, borderRadius: 16, marginBottom: 16, backgroundColor: '#E2E8F0' },
  overview: { borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 20, flexWrap: 'wrap' },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  side: { width: 330, minWidth: 0 },
  main: { flex: 1, minWidth: 0 },
  section: { marginHorizontal: 0, marginTop: 0, marginBottom: 20, padding: 20, borderWidth: 1, borderColor: '#E2E8F0', shadowOpacity: 0, elevation: 0 },
  wrap: { flexWrap: 'wrap' },
  error: { color: '#B91C1C', lineHeight: 21, marginVertical: 12 },
});
