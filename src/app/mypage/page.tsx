'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { ImageCropModal } from '@/components/ImageCropModal';
import { BikeModelFields } from '@/components/BikeModelFields';
import { joinBikeModel, splitBikeModel } from '@/lib/bikeModel';
import { TitleBadge } from '@/components/TitleBadge';
import { ImageViewer } from '@/components/ImageViewer';
import { FeedbackBox } from '@/components/FeedbackBox';
import { ReviewActorLine } from '@/components/ReviewActorLine';
import { GuideButton } from '@/components/AppGuide';
import { StreakBadge } from '@/components/StreakBadge';
import { CertCardButton } from '@/components/VerificationCard';
import { webPushPermission, requestWebPushPermission, type WebPushPermission } from '@/lib/webPush';
import { APP_VERSION } from '@/lib/patchNotes';
import {
  Alert,
  Avatar,
  Badge,
  EmptyState,
  ScreenLoader,
  SectionHeader,
  StatCard,
} from '@/components/ui';
import {
  CameraIcon,
  CheckIcon,
  DownloadIcon,
  LogOutIcon,
  ShieldIcon,
  TrophyIcon,
} from '@/components/icons';
import {
  AVATAR_BUCKET,
  createProofUrl,
  getSupabase,
  readableError,
} from '@/lib/supabase';
import { compressImage, formatBytes } from '@/lib/compressImage';
import {
  DEFAULT_TITLES,
  ROLE_LABEL,
  SUBMISSION_STATUS_LABEL,
  type AppNotification,
  type PointLog,
  type Quest,
  type StreakInfo,
  type Submission,
  type UserStamp,
} from '@/lib/types';
import { formatDate, formatDateTime, formatPoints, isAdmin, timeAgo } from '@/lib/utils';

export default function MyPage() {
  return (
    <RequireAuth>
      <MyPageInner />
    </RequireAuth>
  );
}

const NOTIFICATION_ICON: Record<string, string> = {
  mention: '📣',
  rival_chase: '🏍️',
  post_like: '❤️',
  post_comment: '💬',
  achievement: '🏅',
  ranking_finalized: '🏁',
  submission_approved: '✅',
  submission_rejected: '⚠️',
  submission_revoked: '↩️',
  member_approved: '🎉',
  member_rejected: '🚫',
  quest_completed: '🏍️',
  notice: '📢',
  system: '🔔',
};

function MyPageInner() {
  const { profile, refreshProfile, signOut } = useAuth();
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const [pointLogs, setPointLogs] = useState<PointLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [stampCount, setStampCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submissionFilter, setSubmissionFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [viewer, setViewer] = useState<{ src: string; title: string; subtitle?: string } | null>(null);
  const [availableTitles, setAvailableTitles] = useState<Array<{ title: string; source: string; icon: string }>>([]);
  const [equippedTitle, setEquippedTitle] = useState<string | null>(null);
  const [titleBusy, setTitleBusy] = useState<string | null>(null);
  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [pushPermission, setPushPermission] = useState<WebPushPermission>('default');

  const [nickname, setNickname] = useState('');
  const [bikeMake, setBikeMake] = useState('');
  const [bikeModelName, setBikeModelName] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarCropFile, setAvatarCropFile] = useState<File | null>(null);
  const [showAvatarFull, setShowAvatarFull] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    try {
      const supabase = getSupabase();
      const [subsRes, logsRes, notifRes, stampsRes] = await Promise.all([
        supabase
          .from('submissions')
          .select(
            '*, quest:quests(id, title, points, type, stamp_id), reviewer:profiles!submissions_reviewed_by_fkey(id, nickname, username), revoker:profiles!submissions_revoked_by_fkey(id, nickname, username)'
          )
          .eq('user_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('point_logs')
          .select('*')
          .eq('user_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('notifications')
          .select('*')
          .eq('user_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase.from('user_stamps').select('id', { count: 'exact', head: true }).eq('user_id', profile.id),
      ]);

      setSubmissions((subsRes.data ?? []) as Submission[]);
      setPointLogs((logsRes.data ?? []) as PointLog[]);

      // 칭호 (v1.2.0 · 9번)
      try {
        const { data: titleData, error: titleError } = await supabase.rpc('get_available_titles');
        if (!titleError && Array.isArray(titleData)) {
          setAvailableTitles(titleData as Array<{ title: string; source: string; icon: string }>);
        }
      } catch {
        /* 칭호 RPC 가 없으면 조용히 생략 */
      }
      setNotifications((notifRes.data ?? []) as AppNotification[]);
      setStampCount(stampsRes.count ?? 0);

      // 연속 인증 스트릭 (v1.3.0 · 14번)
      try {
        const { data: streakData, error: streakError } = await supabase.rpc('get_my_streak');
        if (!streakError && streakData) setStreak(streakData as StreakInfo);
      } catch {
        /* v1.3.0 DB 패치 전이면 조용히 생략 */
      }

      const pairs = await Promise.all(
        ((subsRes.data ?? []) as Submission[]).map(async (submission) => {
          const url = await createProofUrl(submission.image_path);
          return [submission.id, url] as const;
        })
      );
      setImages(Object.fromEntries(pairs.filter(([, url]) => Boolean(url)) as Array<[string, string]>));
      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPushPermission(webPushPermission());
  }, []);

  /**
   * 기능 검색(v1.3.3)에서 "건의함", "푸시 알림 설정" 등을 고르면
   * /mypage?section=feedback 처럼 들어와 해당 구역으로 자동 스크롤합니다.
   * 이미 마이페이지에 있어도(search 만 바뀌는 경우) rq:navigate 이벤트로 처리합니다.
   */
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const [arrival, setArrival] = useState<{ section: string; at: number } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const apply = (href?: string) => {
      const query = href ? href.split('?')[1] ?? '' : window.location.search.replace(/^\?/, '');
      const section = new URLSearchParams(query).get('section');
      if (section) setArrival({ section, at: Date.now() });
    };
    apply();
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ href?: string }>).detail;
      apply(detail?.href);
    };
    window.addEventListener('rq:navigate', handler);
    return () => window.removeEventListener('rq:navigate', handler);
  }, [loading]);

  useEffect(() => {
    if (!arrival) return;
    const scrollTimer = window.setTimeout(() => {
      const target = document.getElementById(arrival.section);
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setSpotlight(arrival.section);
    }, 280);
    const clearTimer = window.setTimeout(() => setSpotlight(null), 4200);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [arrival]);

  useEffect(() => {
    setNickname(profile?.nickname ?? '');
    const parts = splitBikeModel(profile?.bike_model);
    setBikeMake(parts.make);
    setBikeModelName(parts.model);
    setIsPublic(profile?.is_profile_public ?? true);
    setEquippedTitle(profile?.equipped_title ?? null);
  }, [profile?.nickname, profile?.bike_model, profile?.is_profile_public, profile?.equipped_title]);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read_at).length, [notifications]);

  const submissionCounts = useMemo(
    () => ({
      all: submissions.length,
      pending: submissions.filter((s) => s.status === 'pending').length,
      approved: submissions.filter((s) => s.status === 'approved').length,
      rejected: submissions.filter((s) => s.status === 'rejected').length,
    }),
    [submissions]
  );

  const filteredSubmissions = useMemo(
    () =>
      submissionFilter === 'all'
        ? submissions
        : submissions.filter((submission) => submission.status === submissionFilter),
    [submissions, submissionFilter]
  );

  // 언제 · 무슨 미션을 깨서 몇 점을 받았는지 (승인된 제출 + 실제 지급 로그 기준)
  const completedMissions = useMemo(() => {
    const sumBySubmission = new Map<string, number>();
    for (const log of pointLogs) {
      if (!log.submission_id) continue;
      if (log.type !== 'earn' && log.type !== 'adjust') continue;
      sumBySubmission.set(log.submission_id, (sumBySubmission.get(log.submission_id) ?? 0) + Number(log.amount ?? 0));
    }
    return submissions
      .filter((submission) => submission.status === 'approved')
      .map((submission) => {
        const quest = submission.quest as Quest | undefined;
        const points = sumBySubmission.has(submission.id)
          ? (sumBySubmission.get(submission.id) ?? 0)
          : Number(quest?.points ?? 0);
        return {
          id: submission.id,
          questId: submission.quest_id,
          title: quest?.title ?? '삭제된 퀘스트',
          points,
          completedAt: submission.reviewed_at ?? submission.created_at,
        };
      })
      .sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1));
  }, [submissions, pointLogs]);

  const saveProfile = async () => {
    if (!profile) return;
    if (nickname.trim().length < 2) {
      setError('닉네임은 2자 이상이어야 합니다.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const bikeModel = joinBikeModel(bikeMake, bikeModelName);
      const supabase = getSupabase();
      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          nickname: nickname.trim(),
          bike_model: bikeModel,
          is_profile_public: isPublic,
        })
        .eq('id', profile.id);

      if (updateError) {
        // v2 DB 마이그레이션 전(공개 범위 컬럼 없음)이라면 기존 항목만 저장합니다.
        if (`${updateError.message ?? ''}`.includes('is_profile_public') || updateError.code === 'PGRST204') {
          const { error: retryError } = await supabase
            .from('profiles')
            .update({ nickname: nickname.trim(), bike_model: bikeModel })
            .eq('id', profile.id);
          if (retryError) throw retryError;
          await refreshProfile();
          setNotice('프로필이 저장되었습니다. (프로필 공개 설정은 v2 DB 마이그레이션 후 사용할 수 있습니다)');
          return;
        }
        throw updateError;
      }
      await refreshProfile();
      setNotice('프로필이 저장되었습니다.');
    } catch (err) {
      setError(readableError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAvatarCropFile(file);
  };

  const uploadCroppedAvatar = async (file: File) => {
    setAvatarCropFile(null);
    if (!profile) return;
    setUploadingAvatar(true);
    setError(null);
    setNotice(null);
    try {
      const compressed = await compressImage(file, { maxBytes: 300 * 1024, maxDimension: 600 });
      const supabase = getSupabase();
      const path = `${profile.id}/avatar-${Date.now()}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(path, compressed.file, { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' });
      if (uploadError) throw uploadError;

      const { data: publicUrl } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path);
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl.publicUrl })
        .eq('id', profile.id);
      if (updateError) throw updateError;

      await refreshProfile();
      setNotice(`프로필 사진을 변경했습니다. (${formatBytes(compressed.compressedSize)})`);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const markAllRead = async () => {
    try {
      const supabase = getSupabase();
      const { error: rpcError } = await supabase.rpc('mark_notifications_read', { p_ids: null });
      if (rpcError) throw rpcError;
      setNotifications((prev) => prev.map((item) => ({ ...item, read_at: item.read_at ?? new Date().toISOString() })));
    } catch (err) {
      setError(readableError(err));
    }
  };

  const equipTitle = async (title: string | null) => {
    setTitleBusy(title ?? 'none');
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabase();
      const { data, error: rpcError } = await supabase.rpc('set_equipped_title', { p_title: title ?? '' });
      if (rpcError) throw rpcError;
      const result = data as { equipped_title?: string | null } | null;
      setEquippedTitle(result?.equipped_title ?? null);
      await refreshProfile();
      setNotice(
        result?.equipped_title
          ? `칭호 [${result.equipped_title}] 를 장착했습니다.`
          : '칭호를 해제했습니다.'
      );
    } catch (err) {
      setError(readableError(err));
    } finally {
      setTitleBusy(null);
    }
  };

  const signOutWithConfirm = async () => {
    if (!window.confirm('로그아웃할까요?')) return;
    await signOut();
    window.location.href = '/auth';
  };

  if (loading) return <ScreenLoader label="내 정보 불러오는 중…" />;

  const approvedCount = submissions.filter((s) => s.status === 'approved').length;
  const rejectedCount = submissions.filter((s) => s.status === 'rejected').length;

  // 기능 검색(v1.3.3)으로 도착한 구역을 잠깐 테두리로 강조합니다.
  const spot = (id: string) =>
    spotlight === id ? 'ring-2 ring-ember-500/60 ring-offset-2 ring-offset-charcoal-950' : '';
  const ARRIVED_LABEL: Record<string, string> = {
    profile: '내 프로필 · 프로필 수정',
    titles: '칭호 장착',
    push: '푸시 알림 설정',
    notifications: '알림 목록',
    submissions: '내 제출 내역',
    missions: '완료한 미션 · 획득 점수',
    points: '포인트 내역',
    feedback: '건의함',
    app: '앱 설치 · 로그아웃',
  };

  return (
    <div className="animate-fade-up space-y-5">
      <header className="flex items-end justify-between">
        <div>
          <p className="text-[11px] font-bold tracking-[0.2em] text-ember-500/90">MY GARAGE</p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-white">마이페이지</h1>
        </div>
        {profile ? (
          <div className="flex items-center gap-1.5">
            <Link href={`/members/${profile.id}`} className="btn-ghost px-3 py-2 text-[11.5px]">
              내 프로필
            </Link>
            {isAdmin(profile.role) ? (
              <Link href="/admin" className="btn-ghost px-3 py-2 text-[11.5px]">
                <ShieldIcon className="h-4 w-4" /> 관리자
              </Link>
            ) : null}
          </div>
        ) : null}
      </header>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {arrival ? (
        <Alert tone="info" className="flex items-center justify-between gap-2">
          <span>🔍 ‘{ARRIVED_LABEL[arrival.section] ?? arrival.section}’ 위치로 이동했습니다.</span>
          <button
            type="button"
            onClick={() => setArrival(null)}
            className="shrink-0 text-[10.5px] font-bold text-sky-200/80 hover:text-white"
          >
            닫기 ✕
          </button>
        </Alert>
      ) : null}

      <GuideButton />

      {/* 프로필 카드 */}
      <section id="profile" className={`relative scroll-mt-20 overflow-hidden rounded-3xl border border-white/[0.07] bg-charcoal-900 p-5 shadow-card transition ${spot('profile')}`}>
        <div className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full bg-ember-500/15 blur-3xl" />
        <div className="relative flex items-center gap-4">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (profile?.avatar_url) {
                  setShowAvatarFull(true);
                } else {
                  setNotice('먼저 오른쪽 아래 카메라 버튼을 눌러 프로필 사진을 등록해 주세요.');
                }
              }}
              className="block rounded-full"
              aria-label="프로필 사진 전체화면 보기"
            >
              <Avatar nickname={profile?.nickname} src={profile?.avatar_url} size={64} ring />
            </button>
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={uploadingAvatar}
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-charcoal-950 bg-ember-500 text-charcoal-950 shadow"
              aria-label="프로필 사진 변경"
            >
              <CameraIcon className="h-3.5 w-3.5" />
            </button>
            <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarPick} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-base font-extrabold text-white">{profile?.nickname}</p>
              <TitleBadge title={equippedTitle} tone="gold" />
              <Badge tone={profile?.role === 'member' ? 'gray' : 'ember'}>{ROLE_LABEL[profile?.role ?? 'member']}</Badge>
              <StreakBadge weeks={streak?.week_streak} months={streak?.month_streak} showMonths />
            </div>
            <p className="mt-0.5 truncate text-[11.5px] text-steel">@{profile?.username}</p>
            <p className="mt-1 truncate text-[11.5px] text-steel">🏍️ {profile?.bike_model ?? '기종 미등록'}</p>
            <p className="mt-1 text-[10.5px] text-steel/70">가입 {formatDate(profile?.created_at)}</p>
          </div>
        </div>

        {uploadingAvatar ? <p className="relative mt-3 text-[11px] text-ember-300">프로필 사진 업로드 중…</p> : null}

        <div className="relative mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2.5 text-center">
            <p className="text-[10px] text-steel">포인트</p>
            <p className="mt-0.5 text-[15px] font-extrabold text-ember-300">{formatPoints(profile?.points)}</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2.5 text-center">
            <p className="text-[10px] text-steel">스탬프</p>
            <p className="mt-0.5 text-[15px] font-extrabold text-white">{stampCount}</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2.5 text-center">
            <p className="text-[10px] text-steel">승인 인증</p>
            <p className="mt-0.5 text-[15px] font-extrabold text-white">{approvedCount}</p>
          </div>
        </div>
      </section>

      {/* 프로필 수정 */}
      <section className="card-pad">
        <SectionHeader title="프로필 수정" subtitle="닉네임과 기종은 언제든 바꿀 수 있어요" />
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="mypage-nickname">닉네임</label>
            <input
              id="mypage-nickname"
              className="input"
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              maxLength={20}
            />
          </div>
          <div>
            <BikeModelFields
              idPrefix="mypage-bike"
              make={bikeMake}
              model={bikeModelName}
              onChangeMake={setBikeMake}
              onChangeModel={setBikeModelName}
              hint="제조사를 바꾸거나 기종을 고쳐 저장하면 “제조사 / 기종” 형태로 다시 저장됩니다."
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-charcoal-950/40 px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[12px] font-bold text-white">프로필 공개</p>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-steel">
                다른 회원에게 보유 업적·포인트·랭킹을 보여줍니다.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isPublic}
              aria-label="프로필 공개 여부"
              onClick={() => setIsPublic((prev) => !prev)}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                isPublic ? 'bg-ember-500' : 'bg-white/15'
              }`}
            >
              <span
                className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
                  isPublic ? 'left-[22px]' : 'left-0.5'
                }`}
              />
            </button>
          </div>
          <button type="button" className="btn-primary w-full" onClick={saveProfile} disabled={saving}>
            {saving ? '저장 중…' : '저장'}
          </button>
        </div>
      </section>

      {/* 칭호 장착 (v1.2.0 · 9번) */}
      <section id="titles" className={`card-pad scroll-mt-20 transition ${spot('titles')}`}>
        <SectionHeader
          title="🏷️ 칭호 장착"
          subtitle="업적·기본 칭호 하나를 닉네임 옆에 붙일 수 있어요"
          action={<TitleBadge title={equippedTitle} tone="gold" />}
        />
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => void equipTitle(null)}
            disabled={Boolean(titleBusy)}
            aria-pressed={!equippedTitle}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
              !equippedTitle
                ? 'border-white/25 bg-white/[0.08] text-white'
                : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
            }`}
          >
            {titleBusy === 'none' ? '해제 중…' : '칭호 없음'}
          </button>
          {(availableTitles.length > 0
            ? availableTitles.map((item) => ({
                title: item.title,
                icon: item.icon ?? '',
                isAchievement: item.source === 'achievement',
              }))
            : DEFAULT_TITLES.map((title) => ({ title, icon: '', isAchievement: false }))
          ).map((item) => {
            const active = equippedTitle === item.title;
            const busy = titleBusy === item.title;
            return (
              <button
                key={`${item.isAchievement ? 'a' : 'd'}-${item.title}`}
                type="button"
                onClick={() => void equipTitle(item.title)}
                disabled={Boolean(titleBusy)}
                aria-pressed={active}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                  active
                    ? 'border-amber-400/45 bg-amber-400/15 text-amber-200'
                    : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                }`}
              >
                {item.icon ? `${item.icon} ` : ''}
                {busy ? '저장 중…' : item.title}
                {item.isAchievement ? ' 🏅' : ''}
                {active ? ' ✓' : ''}
              </button>
            );
          })}
        </div>
        <p className="mt-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[10.5px] leading-relaxed text-steel">
          {availableTitles.length > 0 ? (
            <>
              기본 칭호 {availableTitles.filter((item) => item.source !== 'achievement').length}개 ·{' '}
              업적 칭호 {availableTitles.filter((item) => item.source === 'achievement').length}개를 고를 수 있어요. 업적 칭호는
              <Link href="/achievements" className="mx-0.5 font-bold text-ember-300 hover:text-ember-200">
                내 업적
              </Link>
              에서 달성할 수 있습니다.
            </>
          ) : (
            '업적 칭호는 내 업적에서 달성할 수 있어요. 칭호를 고르면 홈 · 랭킹 · 피드의 닉네임 옆에 표시됩니다.'
          )}
        </p>
      </section>

      {/* 알림 설정 (v1.3.0 · 11번) */}
      <section id="push" className={`card-pad scroll-mt-20 transition ${spot('push')}`}>
        <SectionHeader title="🔔 알림 설정" subtitle="폰 상단 푸시 · 브라우저 알림" />
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-charcoal-950/40 px-3.5 py-3">
          <div className="min-w-0">
            <p className="text-[12px] font-bold text-white">
              {pushPermission === 'granted'
                ? '브라우저 알림 켜짐'
                : pushPermission === 'denied'
                  ? '브라우저 알림 차단됨'
                  : pushPermission === 'unsupported'
                    ? '이 브라우저는 알림을 지원하지 않습니다'
                    : '브라우저 알림 꺼짐'}
            </p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-steel">
              {pushPermission === 'granted'
                ? '앱을 켜 둔 동안 새 소식(승인·댓글·답변)이 시스템 알림으로 표시됩니다.'
                : pushPermission === 'denied'
                  ? '주소창 왼쪽 자물쇠 → 알림 → 허용으로 바꾸면 다시 받을 수 있어요.'
                  : '승인·반려·댓글·건의 답변을 놓치지 않게 알려 드립니다.'}
            </p>
          </div>
          <button
            type="button"
            disabled={pushPermission === 'granted' || pushPermission === 'unsupported'}
            onClick={async () => {
              const result = await requestWebPushPermission();
              setPushPermission(result);
              if (result === 'granted') setNotice('브라우저 알림을 켰습니다.');
              else if (result === 'denied') setError('브라우저에서 알림이 차단되었습니다. 사이트 설정에서 허용해 주세요.');
            }}
            className={`shrink-0 rounded-xl px-3 py-2 text-[11px] font-extrabold transition ${
              pushPermission === 'granted'
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-ember-500 text-charcoal-950 disabled:opacity-40'
            }`}
          >
            {pushPermission === 'granted' ? '켜짐 ✓' : '알림 켜기'}
          </button>
        </div>
        <p className="mt-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[10.5px] leading-relaxed text-steel">
          📱 Team Yuja 앱(APK)에서는 로그인하면 자동으로 등록되어 <span className="font-bold text-white/80">앱이 꺼져 있어도</span> 폰
          상단 알림을 받습니다 (v1.3.0 새 APK 필요 · OTA 패치만으로는 푸시 권한을 켤 수 없어요).
        </p>
      </section>

      {/* 새 기능 바로가기 */}
      <section className="grid grid-cols-3 gap-2">
        <Link href="/achievements" className="card-pad text-center transition active:scale-[0.99] hover:border-ember-500/30">
          <p className="text-base">🏅</p>
          <p className="mt-1 text-[11px] font-bold text-white">내 업적</p>
        </Link>
        <Link href="/feed" className="card-pad text-center transition active:scale-[0.99] hover:border-ember-500/30">
          <p className="text-base">📸</p>
          <p className="mt-1 text-[11px] font-bold text-white">활동 피드</p>
        </Link>
        <Link href="/hall-of-fame" className="card-pad text-center transition active:scale-[0.99] hover:border-ember-500/30">
          <p className="text-base">🏆</p>
          <p className="mt-1 text-[11px] font-bold text-white">명예의 전당</p>
        </Link>
      </section>

      {/* 내 제출 내역 */}
      <section id="submissions" className={`scroll-mt-20 rounded-2xl transition ${spot('submissions')}`}>
        <SectionHeader
          title="내 제출 내역"
          subtitle={`최근 ${submissions.length}건 · 검수중 ${submissionCounts.pending}건 · 반려 ${rejectedCount}건`}
          action={
            <Link href="/quests" className="text-[11px] font-semibold text-steel hover:text-white">
              퀘스트
            </Link>
          }
        />

        {submissions.length > 0 ? (
          <div className="no-scrollbar -mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4">
            {(
              [
                { value: 'all', label: '전체', count: submissionCounts.all },
                { value: 'pending', label: '검수중', count: submissionCounts.pending },
                { value: 'approved', label: '승인', count: submissionCounts.approved },
                { value: 'rejected', label: '반려', count: submissionCounts.rejected },
              ] as const
            ).map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setSubmissionFilter(item.value)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                  submissionFilter === item.value
                    ? item.value === 'rejected'
                      ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
                      : 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                    : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                }`}
              >
                {item.label} {item.count}
              </button>
            ))}
          </div>
        ) : null}

        {submissions.length === 0 ? (
          <EmptyState icon="📷" title="제출한 사진이 없습니다" description="퀘스트에 참여하면 이곳에 기록이 쌓입니다." />
        ) : filteredSubmissions.length === 0 ? (
          <div className="card px-4 py-6 text-center text-[11.5px] text-steel">
            해당 상태의 제출이 없습니다.
            <button
              type="button"
              onClick={() => setSubmissionFilter('all')}
              className="ml-2 text-[11px] font-bold text-ember-300"
            >
              전체 보기
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredSubmissions.map((submission) => {
              const quest = submission.quest as Quest | undefined;
              return (
                <div key={submission.id} className="card p-3">
                  <div className="flex items-start gap-3">
                    {images[submission.id] ? (
                      <button
                        type="button"
                        onClick={() =>
                          setViewer({
                            src: images[submission.id],
                            title: quest?.title ?? '제출 사진',
                            subtitle: `${SUBMISSION_STATUS_LABEL[submission.status]} · ${formatDateTime(submission.created_at)}`,
                          })
                        }
                        className="relative shrink-0 overflow-hidden rounded-lg"
                        aria-label="제출 사진 크게 보기"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={images[submission.id]} alt="제출 사진" className="h-16 w-16 object-cover" />
                        <span className="absolute bottom-0 right-0 rounded-tl bg-black/60 px-1 text-[8px] font-bold text-white/90">
                          ⤢
                        </span>
                      </button>
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-charcoal-800 text-[10px] text-steel">
                        사진
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-1 text-[12.5px] font-bold text-white">
                          {quest?.title ?? '삭제된 퀘스트'}
                        </p>
                        <Badge
                          tone={
                            submission.status === 'approved'
                              ? 'green'
                              : submission.status === 'pending'
                                ? 'blue'
                                : submission.status === 'rejected'
                                  ? 'red'
                                  : 'gray'
                          }
                        >
                          {SUBMISSION_STATUS_LABEL[submission.status]}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-steel">
                        {formatDateTime(submission.created_at)}
                        {quest ? ` · ${formatPoints(quest.points)}` : ''}
                      </p>
                      {submission.reject_reason ? (
                        <div className="mt-1.5 rounded-lg border border-rose-500/20 bg-rose-500/[0.08] px-2 py-1">
                          <p className="text-[10.5px] leading-relaxed text-rose-200">
                            {submission.status === 'revoked' ? '취소 사유' : '반려 사유'} · {submission.reject_reason}
                          </p>
                          <ReviewActorLine submission={submission} tone="rose" className="mt-0.5" />
                        </div>
                      ) : (
                        <ReviewActorLine submission={submission} className="mt-1" />
                      )}
                      {submission.status === 'rejected' && quest ? (
                        <Link
                          href={`/quests/${submission.quest_id}?resubmit=1`}
                          className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2 py-1 text-[10.5px] font-extrabold text-rose-200 hover:bg-rose-500/25"
                        >
                          📸 사진 바꿔 바로 재제출 →
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 완료한 미션 · 획득 점수 */}
      <section id="missions" className={`scroll-mt-20 rounded-2xl transition ${spot('missions')}`}>
        <SectionHeader
          title="완료한 미션 · 획득 점수"
          subtitle={`${completedMissions.length}건 · 합계 ${formatPoints(
            completedMissions.reduce((sum, mission) => sum + mission.points, 0)
          )}`}
        />
        {completedMissions.length === 0 ? (
          <EmptyState
            icon="✅"
            title="아직 완료한 미션이 없습니다"
            description="퀘스트에 참여해 사진을 올리면 운영진 승인 후 이곳에 기록됩니다."
          />
        ) : (
          <div className="card divide-y divide-white/[0.05] overflow-hidden p-0">
            {completedMissions.map((mission) => (
              <div
                key={mission.id}
                className="flex items-center gap-3 px-3.5 py-3 transition hover:bg-white/[0.03]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-base">
                  ✅
                </div>
                <div className="min-w-0 flex-1">
                  <Link href={`/quests/${mission.questId}`} className="block truncate text-[12.5px] font-bold text-white hover:text-ember-200">
                    {mission.title}
                  </Link>
                  <p className="mt-0.5 text-[10.5px] text-steel">{formatDateTime(mission.completedAt)} 완료</p>
                  <div className="mt-1.5">
                    <CertCardButton
                      data={{
                        nickname: profile?.nickname ?? '라이더',
                        title: equippedTitle,
                        questTitle: mission.title,
                        region: null,
                        points: mission.points,
                        completedAt: mission.completedAt,
                      }}
                      label="인증 카드 저장"
                    />
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-ember-500/25 bg-ember-500/10 px-2 py-0.5 text-[11.5px] font-extrabold text-ember-300">
                  +{formatPoints(mission.points)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 포인트 내역 */}
      <section id="points" className={`scroll-mt-20 rounded-2xl transition ${spot('points')}`}>
        <SectionHeader title="포인트 내역" subtitle="최근 30건" />
        {pointLogs.length === 0 ? (
          <div className="card px-4 py-6 text-center text-[11.5px] text-steel">포인트 변동 내역이 없습니다.</div>
        ) : (
          <div className="card divide-y divide-white/[0.05]">
            {pointLogs.map((log) => (
              <div key={log.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] ${
                    log.amount >= 0 ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {log.amount >= 0 ? '+' : '−'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-white/90">
                    {log.reason ?? (log.type === 'revoke' ? '포인트 회수' : '포인트 적립')}
                  </p>
                  <p className="text-[10px] text-steel">{formatDateTime(log.created_at)}</p>
                </div>
                <div className="text-right">
                  <p className={`text-[12.5px] font-extrabold ${log.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {log.amount >= 0 ? '+' : ''}
                    {log.amount}P
                  </p>
                  {log.balance_after !== null ? (
                    <p className="text-[9.5px] text-steel">잔액 {log.balance_after}P</p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 알림 */}
      <section id="notifications" className={`scroll-mt-20 rounded-2xl transition ${spot('notifications')}`}>
        <SectionHeader
          title="알림"
          subtitle={unreadCount > 0 ? `읽지 않은 알림 ${unreadCount}건` : '모두 읽었습니다'}
          action={
            unreadCount > 0 ? (
              <button
                type="button"
                onClick={markAllRead}
                className="flex items-center gap-1 text-[11px] font-semibold text-ember-300 hover:text-ember-200"
              >
                <CheckIcon className="h-3.5 w-3.5" /> 모두 읽음
              </button>
            ) : null
          }
        />
        {notifications.length === 0 ? (
          <div className="card px-4 py-6 text-center text-[11.5px] text-steel">알림이 없습니다.</div>
        ) : (
          <div className="space-y-2">
            {notifications.map((item) => (
              <div
                key={item.id}
                className={`rounded-2xl border p-3.5 ${
                  item.read_at
                    ? 'border-white/[0.05] bg-white/[0.015]'
                    : 'border-ember-500/25 bg-ember-500/[0.06]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[12px] font-bold text-white/90">
                    <span className="mr-1">{NOTIFICATION_ICON[item.type] ?? '🔔'}</span>
                    {item.title}
                  </p>
                  <span className="shrink-0 text-[10px] text-steel">{timeAgo(item.created_at)}</span>
                </div>
                {item.body ? <p className="mt-1 text-[11.5px] leading-relaxed text-steel">{item.body}</p> : null}
                {item.link ? (
                  <Link href={item.link} className="mt-1.5 inline-block text-[10.5px] font-bold text-ember-300">
                    확인하기 →
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 요약 + 앱 정보 */}
      <section className="grid grid-cols-2 gap-2">
        <StatCard label="총 제출" value={submissions.length} unit="건" />
        <StatCard label="반려" value={rejectedCount} unit="건" icon={<TrophyIcon className="h-4 w-4" />} />
      </section>

      {/* 건의함 (v1.3.0 · 20번) */}
      <div id="feedback" className={`scroll-mt-20 rounded-2xl transition ${spot('feedback')}`}>
        {profile ? <FeedbackBox userId={profile.id} /> : null}
      </div>

      <section id="app" className={`card-pad scroll-mt-20 space-y-3 transition ${spot('app')}`}>
        <p className="text-[12px] font-bold text-white">앱 설치</p>
        <p className="text-[11px] leading-relaxed text-steel">
          홈 화면에 추가하면 앱처럼 전체 화면으로 실행됩니다.
          <br />
          iPhone: 공유 → <span className="text-white/80">홈 화면에 추가</span> / Android: 메뉴 →{' '}
          <span className="text-white/80">앱 설치</span>
        </p>
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
          <p className="text-[10.5px] font-bold text-white/80">📍 위치·거리 안내</p>
          <p className="mt-1 text-[10px] leading-relaxed text-steel">
            거리 계산을 위해 현재 위치(약 100m 단위)가 카카오모빌리티 경로 API로 전송됩니다.
            경로 결과는 저장하지 않으며, 위치는 거리 표시와 즐겨찾기 미션 근접 알림에만 쓰입니다.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn-ghost flex-1 text-[12px]"
            onClick={() => {
              if (typeof window !== 'undefined') window.print();
            }}
          >
            <DownloadIcon className="h-4 w-4" /> 내 정보 인쇄
          </button>
          <button type="button" className="btn-danger flex-1 text-[12px]" onClick={signOutWithConfirm}>
            <LogOutIcon className="h-4 w-4" /> 로그아웃
          </button>
        </div>
      </section>

      <p className="pb-2 text-center text-[10px] leading-relaxed text-steel/70">
        Team Yuja v{APP_VERSION} · 안전 장비 착용, 안전 운전 🏍️
      </p>

      {viewer ? (
        <ImageViewer
          src={viewer.src}
          title={viewer.title}
          subtitle={viewer.subtitle}
          onClose={() => setViewer(null)}
        />
      ) : null}

      {showAvatarFull && profile?.avatar_url && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[9999] flex h-[100dvh] w-screen flex-col items-center justify-center overflow-hidden bg-black p-4"
              onClick={() => setShowAvatarFull(false)}
            >
              <button
                type="button"
                onClick={() => setShowAvatarFull(false)}
                className="mb-3 shrink-0 self-end rounded-xl border border-white/20 px-3 py-1.5 text-xs font-bold text-white"
              >
                닫기 ✕
              </button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={profile.avatar_url}
                alt="프로필 사진 전체화면"
                className="max-h-[78dvh] max-w-full rounded-xl object-contain"
              />
            </div>,
            document.body
          )
        : null}

      {avatarCropFile ? (
        <ImageCropModal
          file={avatarCropFile}
          defaultRatio="1:1"
          title="프로필 사진 범위 선택"
          onCancel={() => setAvatarCropFile(null)}
          onConfirm={(cropped) => void uploadCroppedAvatar(cropped)}
        />
      ) : null}
    </div>
  );
}
