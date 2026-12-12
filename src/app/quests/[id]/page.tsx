'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { ImageCropModal } from '@/components/ImageCropModal';
import { ImageViewer } from '@/components/ImageViewer';
import { QuestMapLinks } from '@/components/QuestMapLinks';
import { useFavorites } from '@/components/FavoritesProvider';
import { TitleBadge } from '@/components/TitleBadge';
import { QuestTips } from '@/components/QuestTips';
import { QuestIcon } from '@/components/QuestIcon';
import { CertCardButton } from '@/components/VerificationCard';
import { ReviewActorLine } from '@/components/ReviewActorLine';
import { Alert, Badge, EmptyState, ProgressBar, ScreenLoader, SectionHeader } from '@/components/ui';
import { CameraIcon, CheckIcon, ChevronLeftIcon, LockIcon, UploadIcon, XIcon } from '@/components/icons';
import { createProofUrl, getSupabase, PROOF_BUCKET, readableError } from '@/lib/supabase';
import { compressImage, formatBytes } from '@/lib/compressImage';
import {
  QUEST_TYPE_LABEL,
  SUBMISSION_STATUS_LABEL,
  type Quest,
  type Submission,
} from '@/lib/types';

interface GalleryItem {
  submission_id: string;
  user_id: string;
  nickname: string;
  avatar_url: string | null;
  equipped_title: string | null;
  image_path: string;
  memo: string | null;
  submitted_at: string;
  like_count: number;
  liked_by_me: boolean;
  is_mine: boolean;
}
import { copyText, ddayLabel, formatDate, formatDateTime, formatPoints, percent } from '@/lib/utils';

export default function QuestDetailPage() {
  return (
    <RequireAuth>
      <QuestDetail />
    </RequireAuth>
  );
}

interface SelectedPhoto {
  file: File;
  preview: string;
  originalSize: number;
  compressedSize: number;
}

function QuestDetail() {
  const params = useParams<{ id: string }>();
  const questId = params?.id;
  const { profile } = useAuth();
  const { isFavorite, toggle } = useFavorites();

  const [quest, setQuest] = useState<Quest | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedPhoto | null>(null);
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [autoCounts, setAutoCounts] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [viewer, setViewer] = useState<{ src: string; title: string; subtitle?: string } | null>(null);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [galleryUrls, setGalleryUrls] = useState<Record<string, string>>({});
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [likingId, setLikingId] = useState<string | null>(null);

  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!questId || !profile) return;
    try {
      const supabase = getSupabase();
      const [questRes, subsRes] = await Promise.all([
        supabase.from('quests').select('*, stamp:stamps(*), season:seasons(*)').eq('id', questId).maybeSingle(),
        supabase
          .from('submissions')
          .select(
            '*, reviewer:profiles!submissions_reviewed_by_fkey(id, nickname, username), revoker:profiles!submissions_revoked_by_fkey(id, nickname, username)'
          )
          .eq('user_id', profile.id)
          .eq('quest_id', questId)
          .order('created_at', { ascending: false }),
      ]);

      if (questRes.error) throw questRes.error;
      const loadedQuest = (questRes.data as Quest | null) ?? null;
      setQuest(loadedQuest);
      setSubmissions((subsRes.data ?? []) as Submission[]);

      const urlPairs = await Promise.all(
        ((subsRes.data ?? []) as Submission[]).map(async (submission) => {
          const url = await createProofUrl(submission.image_path);
          return [submission.id, url] as const;
        })
      );
      setImageUrls(Object.fromEntries(urlPairs.filter(([, url]) => Boolean(url)) as Array<[string, string]>));

      // 인증샷 갤러리 (승인된 다른 라이더들의 사진 · 좋아요)
      setGalleryLoading(true);
      try {
        const { data: galleryData, error: galleryError } = await supabase.rpc('get_quest_gallery', {
          p_quest_id: questId,
          p_limit: 30,
        });
        if (!galleryError && Array.isArray(galleryData)) {
          const rows = galleryData as GalleryItem[];
          setGallery(rows);
          const pairs = await Promise.all(
            rows.map(async (item) => [item.submission_id, await createProofUrl(item.image_path)] as const)
          );
          setGalleryUrls(Object.fromEntries(pairs.filter(([, url]) => Boolean(url)) as Array<[string, string]>));
        } else {
          setGallery([]);
        }
      } catch {
        setGallery([]);
      } finally {
        setGalleryLoading(false);
      }

      if (loadedQuest && (loadedQuest.type === 'completion' || loadedQuest.type === 'cumulative')) {
        const seasonId = loadedQuest.season_id;
        if (loadedQuest.type === 'completion') {
          const [stampsRes, ownedRes] = await Promise.all([
            supabase.from('stamps').select('id', { count: 'exact', head: true }).eq('season_id', seasonId ?? ''),
            supabase.from('user_stamps').select('id', { count: 'exact', head: true }).eq('user_id', profile.id),
          ]);
          setAutoCounts({ done: ownedRes.count ?? 0, total: stampsRes.count ?? 0 });
        } else {
          const { count } = await supabase
            .from('submissions')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', profile.id)
            .eq('status', 'approved');
          setAutoCounts({ done: count ?? 0, total: loadedQuest.target_count ?? 0 });
        }
      }

      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [questId, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  // 반려 알림·내 제출 내역의 "사진 바꿔 재제출" 링크(?resubmit=1)로 들어오면 제출 폼으로 바로 이동
  useEffect(() => {
    if (loading || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('resubmit') !== '1') return;
    setNotice('반려된 인증입니다. 아래에서 새 사진을 골라 바로 다시 제출해 주세요.');
    const timer = window.setTimeout(() => {
      document.getElementById('submit-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const toggleGalleryLike = async (item: GalleryItem) => {
    if (likingId || item.is_mine) return;
    setLikingId(item.submission_id);
    try {
      const { data, error: likeError } = await getSupabase().rpc('toggle_submission_like', {
        p_submission_id: item.submission_id,
      });
      if (likeError) throw likeError;
      const result = data as { liked?: boolean; like_count?: number } | null;
      setGallery((prev) =>
        prev.map((row) =>
          row.submission_id === item.submission_id
            ? { ...row, liked_by_me: Boolean(result?.liked), like_count: Number(result?.like_count ?? row.like_count) }
            : row
        )
      );
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLikingId(null);
    }
  };

  useEffect(() => {
    return () => {
      if (selected?.preview) URL.revokeObjectURL(selected.preview);
    };
  }, [selected]);

  const latest = submissions[0] ?? null;
  const pendingSubmission = useMemo(
    () => submissions.find((s) => s.status === 'pending') ?? null,
    [submissions]
  );
  const approvedSubmissions = useMemo(
    () => submissions.filter((s) => s.status === 'approved'),
    [submissions]
  );
  const maxSubmissions = quest?.max_submissions ?? 1;
  // 검수 중이거나, 승인 한도를 모두 채운 제출물만 '현재 상태'로 노출
  const activeSubmission = useMemo(
    () => pendingSubmission ?? (approvedSubmissions.length >= maxSubmissions ? approvedSubmissions[0] ?? null : null),
    [pendingSubmission, approvedSubmissions, maxSubmissions]
  );
  const rejectedSubmission = submissions.find((s) => s.status === 'rejected') ?? null;
  const [cropFile, setCropFile] = useState<File | null>(null);
  const canSubmitMore = !!quest && !pendingSubmission && approvedSubmissions.length < maxSubmissions;

  const handlePick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    setNotice(null);
    setCropFile(file);
  };

  const applyCroppedPhoto = async (file: File) => {
    setCropFile(null);
    setCompressing(true);
    try {
      const result = await compressImage(file, { maxBytes: 800 * 1024, maxDimension: 1600 });
      if (selected?.preview) URL.revokeObjectURL(selected.preview);
      setSelected({
        file: result.file,
        preview: URL.createObjectURL(result.file),
        originalSize: result.originalSize,
        compressedSize: result.compressedSize,
      });
    } catch (err) {
      setError(readableError(err));
    } finally {
      setCompressing(false);
    }
  };

  const submit = async () => {
    if (!selected || !quest || !profile) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    let uploadedPath: string | null = null;
    try {
      const supabase = getSupabase();
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) throw new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');

      const ext = selected.file.type === 'image/png' ? 'png' : 'jpg';
      const path = `${user.id}/${quest.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(PROOF_BUCKET)
        .upload(path, selected.file, { cacheControl: '3600', contentType: selected.file.type || 'image/jpeg', upsert: false });
      if (uploadError) throw new Error(`사진 업로드 실패: ${uploadError.message}`);
      uploadedPath = path;

      if (rejectedSubmission && !activeSubmission) {
        const { error: rpcError } = await supabase.rpc('resubmit_submission', {
          p_submission_id: rejectedSubmission.id,
          p_image_path: path,
        });
        if (rpcError) throw rpcError;
      } else {
        const { error: insertError } = await supabase.from('submissions').insert({
          user_id: user.id,
          quest_id: quest.id,
          image_path: path,
          memo: memo.trim() || null,
        });
        if (insertError) throw insertError;
      }

      if (selected.preview) URL.revokeObjectURL(selected.preview);
      setSelected(null);
      setMemo('');
      setNotice('사진이 제출되었습니다. 운영진 검수 후 승인되면 포인트가 지급됩니다.');
      await load();
    } catch (err) {
      if (uploadedPath) {
        try {
          await getSupabase().storage.from(PROOF_BUCKET).remove([uploadedPath]);
        } catch {
          /* 정리 실패는 무시 */
        }
      }
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const shareQuest = async () => {
    if (!quest || typeof window === 'undefined') return;
    const url = `${window.location.origin}/quests/${quest.id}`;
    const text = `${quest.title} · Team Yuja 스탬프투어`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: quest.title, text, url });
        return;
      } catch {
        return; // 사용자가 공유를 취소한 경우
      }
    }
    const ok = await copyText(url);
    setNotice(ok ? '퀘스트 링크를 복사했습니다. 동호회 단톡방에 붙여 넣어 보세요.' : '링크 복사에 실패했습니다.');
  };

  const cancelPending = async () => {
    if (!activeSubmission || activeSubmission.status !== 'pending') return;
    if (!window.confirm('제출한 사진을 취소할까요? 검수 전에는 다시 제출할 수 있습니다.')) return;
    setBusy(true);
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('submissions').delete().eq('id', activeSubmission.id);
      if (deleteError) throw deleteError;
      await supabase.storage.from(PROOF_BUCKET).remove([activeSubmission.image_path]);
      setNotice('제출을 취소했습니다.');
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <ScreenLoader label="퀘스트 정보 불러오는 중…" />;

  if (!quest) {
    return (
      <div className="py-10">
        <EmptyState
          icon="🤔"
          title="퀘스트를 찾을 수 없습니다"
          description="삭제되었거나 공개되지 않은 퀘스트입니다."
          action={
            <Link href="/quests" className="btn-ghost">
              목록으로
            </Link>
          }
        />
      </div>
    );
  }

  const isAuto = quest.type === 'completion' || quest.type === 'cumulative';
  const notStarted = Boolean(quest.starts_at && new Date(quest.starts_at) > new Date());
  const closed =
    quest.status !== 'active' ||
    Boolean(quest.ends_at && new Date(quest.ends_at) < new Date()) ||
    notStarted;

  return (
    <div className="animate-fade-up space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Link href="/quests" className="inline-flex items-center gap-1 text-[12px] font-semibold text-steel hover:text-white">
          <ChevronLeftIcon className="h-4 w-4" /> 퀘스트 목록
        </Link>
        <button
          type="button"
          onClick={() => void shareQuest()}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-bold text-white/80 transition hover:bg-white/[0.07]"
        >
          📤 공유
        </button>
      </div>

      {/* 헤더 */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.07] bg-charcoal-900 p-5 shadow-card">
        <div className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full bg-ember-500/20 blur-3xl" />
        <div className="relative flex items-start gap-4">
          {quest.stamp?.icon ? (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-ember-500/25 bg-ember-500/10 text-3xl">
              {quest.stamp.icon}
            </span>
          ) : (
            <QuestIcon quest={quest} size={46} chip={68} radius={20} />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={quest.status === 'active' ? 'ember' : 'gray'}>{QUEST_TYPE_LABEL[quest.type]}</Badge>
              {ddayLabel(quest.ends_at) ? (
                <Badge tone="red">{ddayLabel(quest.ends_at)}</Badge>
              ) : null}
              {notStarted ? <Badge tone="blue">오픈 예정</Badge> : null}
            </div>
            <div className="mt-1.5 flex items-start justify-between gap-2">
              <h1 className="text-lg font-extrabold leading-snug tracking-tight text-white">{quest.title}</h1>
              <button
                type="button"
                onClick={() => void toggle(quest).catch(() => undefined)}
                aria-label={isFavorite(quest.id) ? '즐겨찾기 해제' : '즐겨찾기 추가'}
                aria-pressed={isFavorite(quest.id)}
                className={`shrink-0 rounded-xl border px-2 py-1 text-[17px] leading-none transition ${
                  isFavorite(quest.id)
                    ? 'border-amber-300/40 bg-amber-300/10 text-amber-300'
                    : 'border-white/10 bg-white/[0.03] text-steel hover:text-amber-200'
                }`}
                title={isFavorite(quest.id) ? '즐겨찾기 해제' : '즐겨찾기 — 1km 안에 들어오면 알려 드려요'}
              >
                {isFavorite(quest.id) ? '★' : '☆'}
              </button>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-steel">
              {quest.description ?? '현장에서 사진을 남기고 인증해 주세요.'}
            </p>
          </div>
        </div>

        <div className="relative mt-4 grid grid-cols-3 divide-x divide-white/[0.06] rounded-2xl border border-white/[0.06] bg-charcoal-950/50 py-3">
          <div className="px-3 text-center">
            <p className="text-[10px] font-semibold text-steel">획득 포인트</p>
            <p className="mt-0.5 text-[15px] font-extrabold text-ember-300">{formatPoints(quest.points)}</p>
          </div>
          <div className="px-3 text-center">
            <p className="text-[10px] font-semibold text-steel">스탬프</p>
            <p className="mt-0.5 truncate text-[13px] font-extrabold text-white">{quest.stamp?.name ?? '없음'}</p>
          </div>
          <div className="px-3 text-center">
            <p className="text-[10px] font-semibold text-steel">제출 한도</p>
            <p className="mt-0.5 text-[15px] font-extrabold text-white">{quest.max_submissions}회</p>
          </div>
        </div>

        {quest.ends_at || quest.starts_at ? (
          <p className="relative mt-3 text-[11px] text-steel">
            {quest.starts_at ? `🗓️ ${formatDate(quest.starts_at)} 시작` : '🗓️ 시작일 제한 없음'}
            {' · '}
            {quest.ends_at ? `⏳ 마감 ${formatDateTime(quest.ends_at)}` : '마감 없음'}
          </p>
        ) : null}
      </section>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {/* 목적지 · 길찾기 */}
      {!isAuto ? <QuestMapLinks quest={quest} /> : null}

      {/* 자동 달성 퀘스트 */}
      {isAuto ? (
        <section className="card-pad">
          <div className="flex items-center gap-2">
            <span className="text-lg">{quest.type === 'completion' ? '🏁' : '🔥'}</span>
            <h2 className="text-[13.5px] font-bold text-white">
              {quest.type === 'completion' ? '시즌 완주 보너스' : '누적 달성 보너스'}
            </h2>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-steel">
            {quest.type === 'completion'
              ? '이번 시즌의 모든 스탬프를 모으면 자동으로 지급됩니다. 별도 제출이 필요 없습니다.'
              : `승인된 퀘스트 ${quest.target_count ?? 0}개를 달성하면 자동으로 지급됩니다.`}
          </p>
          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="text-steel">진행 상황</span>
              <span className="font-bold text-white">
                {autoCounts.done} / {autoCounts.total || quest.target_count || 0}
              </span>
            </div>
            <ProgressBar value={percent(autoCounts.done, autoCounts.total || quest.target_count || 0)} />
          </div>
        </section>
      ) : null}

      {/* 현재 제출 상태 */}
      {activeSubmission ? (
        <section className="card-pad">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {activeSubmission.status === 'approved' ? (
                <CheckIcon className="h-5 w-5 text-emerald-400" />
              ) : (
                <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />
              )}
              <h2 className="text-[13.5px] font-bold text-white">
                {activeSubmission.status === 'approved' ? '승인된 인증입니다' : '검수 대기 중입니다'}
              </h2>
            </div>
            <Badge tone={activeSubmission.status === 'approved' ? 'green' : 'blue'}>
              {SUBMISSION_STATUS_LABEL[activeSubmission.status]}
            </Badge>
          </div>

          {imageUrls[activeSubmission.id] ? (
            <button
              type="button"
              onClick={() =>
                setViewer({
                  src: imageUrls[activeSubmission.id],
                  title: quest.title,
                  subtitle: `${SUBMISSION_STATUS_LABEL[activeSubmission.status]} · ${formatDateTime(activeSubmission.created_at)}`,
                })
              }
              className="relative mt-3 block w-full overflow-hidden rounded-xl"
              aria-label="제출한 인증 사진 크게 보기"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrls[activeSubmission.id]} alt="제출한 인증 사진" className="max-h-80 w-full object-cover" />
              <span className="absolute bottom-2 right-2 rounded-lg bg-black/65 px-2 py-1 text-[10px] font-bold text-white/90">
                탭해서 크게 보기 ⤢
              </span>
            </button>
          ) : (
            <div className="mt-3 flex h-40 items-center justify-center rounded-xl bg-charcoal-950/60 text-[11px] text-steel">
              사진을 불러오는 중…
            </div>
          )}

          <p className="mt-2 text-[11px] text-steel">제출 {formatDateTime(activeSubmission.created_at)}</p>
          {activeSubmission.memo ? <p className="mt-1 text-[11.5px] text-white/70">메모 · {activeSubmission.memo}</p> : null}

          {activeSubmission.status === 'approved' ? (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-ember-500/25 bg-ember-500/[0.07] px-3 py-2.5">
              <p className="min-w-0 text-[11px] leading-relaxed text-ember-100/80">
                완료를 자랑할 <span className="font-bold text-white/90">인증 카드</span>를 만들어 보세요
              </p>
              <CertCardButton
                data={{
                  nickname: profile?.nickname ?? '라이더',
                  title: profile?.equipped_title,
                  questTitle: quest.title,
                  region: quest.region ?? null,
                  points: quest.points,
                  completedAt: activeSubmission.reviewed_at ?? activeSubmission.created_at,
                  stampName: quest.stamp?.name ?? null,
                }}
                className="shrink-0 rounded-lg bg-ember-500 px-3 py-1.5 text-[10.5px] font-extrabold text-charcoal-950"
                label="🖼️ 인증 카드 저장"
              />
            </div>
          ) : null}

          {activeSubmission.status === 'pending' ? (
            <button type="button" className="btn-ghost mt-3 w-full" onClick={cancelPending} disabled={busy}>
              <XIcon className="h-4 w-4" /> 제출 취소
            </button>
          ) : null}
        </section>
      ) : null}

      {/* 반려 안내 */}
      {!activeSubmission && rejectedSubmission ? (
        <section className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.07] p-4">
          <div className="flex items-center gap-2">
            <XIcon className="h-4 w-4 text-rose-400" />
            <h2 className="text-[13px] font-bold text-rose-200">사진이 반려되었습니다</h2>
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-rose-200/90">
            사유 · {rejectedSubmission.reject_reason ?? '운영진 판단으로 반려되었습니다.'}
          </p>
          <ReviewActorLine submission={rejectedSubmission} tone="rose" className="mt-1" />
          <p className="mt-1 text-[11px] text-rose-200/60">
            반려된 사진은 다시 제출할 수 있습니다. 아래에서 새 사진을 올려 주세요.
          </p>
          {closed ? null : (
            <button
              type="button"
              onClick={() =>
                document.getElementById('submit-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="mt-2.5 w-full rounded-xl bg-rose-500 py-2.5 text-[12px] font-extrabold text-white transition active:scale-[0.99]"
            >
              지금 다시 제출하기 ↓
            </button>
          )}
        </section>
      ) : null}

      {/* 제출 폼 */}
      {!isAuto && !activeSubmission ? (
        closed ? (
          <section className="card-pad text-center">
            <LockIcon className="mx-auto h-6 w-6 text-steel" />
            <p className="mt-2 text-[13px] font-bold text-white">지금은 제출할 수 없습니다</p>
            <p className="mt-1 text-[11.5px] text-steel">
              {notStarted
                ? `${formatDateTime(quest.starts_at)} 오픈 예정입니다. 기간이 되면 인증할 수 있어요.`
                : quest.status === 'upcoming'
                  ? '퀘스트 오픈을 기다려 주세요.'
                  : '종료되었거나 기간이 지난 퀘스트입니다.'}
            </p>
          </section>
        ) : canSubmitMore ? (
          <section className="card-pad scroll-mt-20" id="submit-form">
            <SectionHeader
              title={rejectedSubmission ? '사진 다시 제출' : '사진 인증하기'}
              subtitle="촬영한 사진은 800KB 이하로 자동 압축됩니다"
            />

            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handlePick}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePick}
            />

            {selected ? (
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={selected.preview} alt="선택한 사진" className="max-h-80 w-full object-contain" />
                <div className="flex items-center justify-between bg-charcoal-950/70 px-3 py-2">
                  <p className="text-[11px] text-steel">
                    {formatBytes(selected.originalSize)} → <span className="font-bold text-emerald-300">{formatBytes(selected.compressedSize)}</span>
                  </p>
                  <button
                    type="button"
                    className="text-[11px] font-semibold text-rose-300 hover:text-rose-200"
                    onClick={() => {
                      URL.revokeObjectURL(selected.preview);
                      setSelected(null);
                    }}
                  >
                    다시 선택
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.02] py-6 transition hover:border-ember-500/40 hover:bg-ember-500/[0.06]"
                  onClick={() => cameraRef.current?.click()}
                  disabled={compressing}
                >
                  <CameraIcon className="h-6 w-6 text-ember-400" />
                  <span className="text-[12px] font-bold text-white">사진 촬영</span>
                  <span className="text-[10px] text-steel">현장에서 바로</span>
                </button>
                <button
                  type="button"
                  className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.02] py-6 transition hover:border-ember-500/40 hover:bg-ember-500/[0.06]"
                  onClick={() => galleryRef.current?.click()}
                  disabled={compressing}
                >
                  <UploadIcon className="h-6 w-6 text-ember-400" />
                  <span className="text-[12px] font-bold text-white">앨범에서 선택</span>
                  <span className="text-[10px] text-steel">찍어 둔 사진</span>
                </button>
              </div>
            )}
            {!selected ? (
              <p className="mt-2 text-[10.5px] text-steel/80">
                💡 안드로이드에서 &apos;파일&apos;이 뜨면 상단 [≡ → 갤러리] 또는 [사진]을 누르면 사진첩이 바로 열려요.
              </p>
            ) : null}

            {compressing ? <p className="mt-2 text-[11px] text-ember-300">사진 최적화 중…</p> : null}

            <div className="mt-4">
              <label className="label" htmlFor="quest-memo">메모 (선택)</label>
              <input
                id="quest-memo"
                className="input"
                value={memo}
                onChange={(event) => setMemo(event.target.value)}
                placeholder="예: 12시쯤 도착, 날씨 맑음"
                maxLength={100}
              />
            </div>

            <button type="button" className="btn-primary mt-4 w-full" onClick={submit} disabled={!selected || busy}>
              {busy ? '제출 중…' : rejectedSubmission ? '다시 제출하기' : '인증 제출하기'}
            </button>
            <p className="mt-2 text-center text-[10.5px] leading-relaxed text-steel">
              제출한 사진은 운영진만 확인할 수 있으며, 승인 전에는 취소할 수 있습니다.
            </p>
          </section>
        ) : (
          <section className="card-pad text-center">
            <LockIcon className="mx-auto h-6 w-6 text-steel" />
            <p className="mt-2 text-[13px] font-bold text-white">제출 한도를 모두 사용했습니다</p>
            <p className="mt-1 text-[11.5px] text-steel">이 퀘스트는 최대 {quest.max_submissions}회까지 제출할 수 있습니다.</p>
          </section>
        )
      ) : null}

      {/* 인증샷 갤러리 (v1.2.0 · 1번) */}
      <section>
        <SectionHeader
          title="라이더 인증샷"
          subtitle={
            galleryLoading
              ? '불러오는 중…'
              : gallery.length > 0
                ? `이 퀘스트를 완료한 라이더 ${gallery.length}명 · 마음에 들면 좋아요`
                : '아직 공개된 인증샷이 없습니다'
          }
        />
        {galleryLoading ? (
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((key) => (
              <div key={key} className="skeleton aspect-square w-full rounded-xl" />
            ))}
          </div>
        ) : gallery.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-5 text-center text-[11.5px] leading-relaxed text-steel">
            첫 인증의 주인공이 되어 보세요. 승인된 인증샷은 이곳에 공개됩니다.
            <br />
            (프로필을 비공개로 둔 회원의 인증샷은 갤러리에 표시되지 않습니다)
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {gallery.map((item) => (
              <div
                key={item.submission_id}
                className="group relative overflow-hidden rounded-xl border border-white/[0.07] bg-charcoal-950"
              >
                <button
                  type="button"
                  onClick={() =>
                    galleryUrls[item.submission_id]
                      ? setViewer({
                          src: galleryUrls[item.submission_id],
                          title: `${item.nickname} 님의 인증샷`,
                          subtitle: `${formatDateTime(item.submitted_at)}${item.memo ? ` · ${item.memo}` : ''}`,
                        })
                      : undefined
                  }
                  className="block aspect-square w-full"
                  aria-label={`${item.nickname} 님의 인증샷 크게 보기`}
                >
                  {galleryUrls[item.submission_id] ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={galleryUrls[item.submission_id]}
                      alt={`${item.nickname} 님의 인증샷`}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[10px] text-steel">
                      사진 불러오는 중
                    </span>
                  )}
                </button>

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-2 pb-1.5 pt-4">
                  <div className="flex items-center gap-1">
                    <span className="truncate text-[10px] font-bold text-white">{item.nickname}</span>
                    {item.is_mine ? <span className="text-[9px] font-bold text-ember-300">나</span> : null}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between">
                    <TitleBadge title={item.equipped_title} className="!text-[8.5px]" />
                    <button
                      type="button"
                      disabled={item.is_mine || likingId === item.submission_id}
                      onClick={() => void toggleGalleryLike(item)}
                      aria-pressed={item.liked_by_me}
                      className={`ml-auto flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold transition ${
                        item.liked_by_me ? 'bg-rose-500/25 text-rose-200' : 'bg-black/50 text-white/80'
                      } ${item.is_mine ? 'opacity-40' : ''}`}
                    >
                      {item.liked_by_me ? '❤️' : '🤍'} {item.like_count}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 라이더 한줄 팁 (v1.3.0 · 12번) */}
      <QuestTips questId={quest.id} userId={profile?.id} />

      {/* 제출 이력 */}
      {submissions.length > 1 ? (
        <section>
          <SectionHeader title="내 제출 이력" subtitle={`총 ${submissions.length}건`} />
          <div className="space-y-2">
            {submissions.map((submission) => (
              <div key={submission.id} className="card flex items-center gap-3 p-3">
                {imageUrls[submission.id] ? (
                  <button
                    type="button"
                    onClick={() =>
                      setViewer({
                        src: imageUrls[submission.id],
                        title: quest.title,
                        subtitle: `${SUBMISSION_STATUS_LABEL[submission.status]} · ${formatDateTime(submission.created_at)}`,
                      })
                    }
                    className="relative shrink-0 overflow-hidden rounded-lg"
                    aria-label="제출 사진 크게 보기"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageUrls[submission.id]} alt="제출 사진" className="h-14 w-14 object-cover" />
                    <span className="absolute bottom-0 right-0 rounded-tl bg-black/60 px-1 text-[8px] font-bold text-white/90">
                      ⤢
                    </span>
                  </button>
                ) : (
                  <div className="h-14 w-14 shrink-0 rounded-lg bg-charcoal-800" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-white">
                    {SUBMISSION_STATUS_LABEL[submission.status]}
                    <span className="ml-2 text-[10.5px] font-normal text-steel">{formatDateTime(submission.created_at)}</span>
                  </p>
                  {submission.reject_reason ? (
                    <div className="mt-0.5">
                      <p className="line-clamp-1 text-[10.5px] text-rose-300">사유 · {submission.reject_reason}</p>
                      <ReviewActorLine submission={submission} tone="rose" showPreviousApprover={false} />
                    </div>
                  ) : (
                    <>
                      <ReviewActorLine
                        submission={submission}
                        className="mt-0.5"
                        showPreviousApprover={false}
                      />
                      <p className="mt-0.5 truncate text-[10.5px] text-steel">{submission.memo ?? '메모 없음'}</p>
                    </>
                  )}
                </div>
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
                  {submission.status === 'approved' ? '승인' : submission.status === 'pending' ? '대기' : submission.status === 'rejected' ? '반려' : '취소'}
                </Badge>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* 안내 */}
      <section className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
        <p className="text-[11px] font-bold text-white/80">인증 유의사항</p>
        <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-steel">
          <li>· 오토바이 번호판 또는 현장 표지판이 함께 나오면 승인이 빠릅니다.</li>
          <li>· 다른 사람의 사진, 인터넷 사진은 반려됩니다.</li>
          <li>· 승인 후 포인트와 스탬프가 자동 지급되며, 부정 인증 시 회수될 수 있습니다.</li>
          {latest?.status === 'revoked' ? <li className="text-rose-300">· 이전 승인이 취소된 이력이 있습니다.</li> : null}
        </ul>

        <details className="mt-3 rounded-xl border border-white/[0.06] bg-charcoal-950/40 px-3 py-2.5">
          <summary className="cursor-pointer list-none text-[11px] font-bold text-white/80">
            📸 한 번에 승인받는 인증 사진 팁 보기
          </summary>
          <ul className="mt-2 space-y-1 text-[10.5px] leading-relaxed text-steel">
            <li>· 오토바이 번호판이나 현장 표지판이 함께 나오면 확인이 빨라요.</li>
            <li>· 해 질 무렵에는 하늘 대신 지면에 초점을 맞추면 사진이 또렷합니다.</li>
            <li>· 흔들렸다 싶으면 그 자리에서 한 장 더! 반려보다 재촬영이 빠릅니다.</li>
            <li>· 야경은 손전등으로 번호판을 잠깐 비춰 찍으면 잘 보입니다.</li>
          </ul>
        </details>
      </section>
      {viewer ? (
        <ImageViewer
          src={viewer.src}
          title={viewer.title}
          subtitle={viewer.subtitle}
          onClose={() => setViewer(null)}
        />
      ) : null}

      {cropFile ? (
        <ImageCropModal
          file={cropFile}
          defaultRatio="free"
          title="인증 사진 범위 선택"
          onCancel={() => setCropFile(null)}
          onConfirm={(cropped) => void applyCroppedPhoto(cropped)}
        />
      ) : null}
    </div>
  );
}
