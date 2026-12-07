'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/ui';
import { ChatIcon, ChevronRightIcon, HeartIcon, XIcon } from '@/components/icons';
import { ImageViewer } from '@/components/ImageViewer';
import { TitleBadge } from '@/components/TitleBadge';
import { createProofUrl, getSupabase, readableError } from '@/lib/supabase';
import { triggerPushDispatch } from '@/lib/pushClient';
import { cn, formatDateTime, formatNumber, timeAgo } from '@/lib/utils';
import type { CompletedMission, UserRole } from '@/lib/types';

export interface MissionComment {
  id: string;
  submission_id: string;
  user_id: string;
  content: string;
  parent_id: string | null;
  created_at: string;
  profile?: {
    id: string;
    nickname: string;
    avatar_url: string | null;
    equipped_title?: string | null;
  } | null;
}

/**
 * 완료한 미션 한 줄 — 터치하면 아래로 인증 사진이 펼쳐지고,
 * 그 사진에 좋아요 · 댓글을 남길 수 있습니다. (v1.3.7)
 */
export function MissionPhotoAccordion({
  mission,
  viewerIsSelf,
  meId,
  meRole,
  defaultOpen = false,
}: {
  mission: CompletedMission;
  viewerIsSelf: boolean;
  meId: string;
  meRole: UserRole;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [liked, setLiked] = useState(Boolean(mission.liked_by_me));
  const [likeCount, setLikeCount] = useState(Number(mission.like_count ?? 0));
  const [commentCount, setCommentCount] = useState(Number(mission.comment_count ?? 0));
  const [comments, setComments] = useState<MissionComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [liking, setLiking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isAdmin = meRole === 'admin' || meRole === 'super_admin' || meRole === 'staff';

  const loadPhoto = useCallback(async () => {
    if (!mission.image_path) {
      setPhotoError('인증 사진 경로가 없습니다.');
      return;
    }
    setPhotoLoading(true);
    setPhotoError(null);
    const url = await createProofUrl(mission.image_path);
    if (url) {
      setPhotoUrl(url);
    } else {
      setPhotoError('사진을 불러오지 못했습니다.');
    }
    setPhotoLoading(false);
  }, [mission.image_path]);

  const loadComments = useCallback(async () => {
    setCommentsLoading(true);
    try {
      const supabase = getSupabase();
      const { data, error: listError } = await supabase
        .from('submission_comments')
        .select('*, profile:profiles(id, nickname, avatar_url, equipped_title)')
        .eq('submission_id', mission.submission_id)
        .order('created_at', { ascending: true });
      if (listError) throw listError;
      const rows = (data ?? []) as MissionComment[];
      setComments(rows);
      setCommentCount(rows.length);
      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setCommentsLoading(false);
    }
  }, [mission.submission_id]);

  useEffect(() => {
    if (!open) return;
    if (!photoUrl) void loadPhoto();
    void loadComments();
    // 열 때 한 번만 불러옵니다 (사진 서명 URL 은 1시간 유효).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggleLike = async () => {
    if (viewerIsSelf || liking) return;
    if (!meId) return;
    setLiking(true);
    setError(null);
    // 먼저 화면을 바꾸고 실패하면 되돌립니다.
    const previous = { liked, likeCount };
    setLiked(!liked);
    setLikeCount(Math.max(0, likeCount + (liked ? -1 : 1)));
    try {
      const supabase = getSupabase();
      const { data, error: rpcError } = await supabase.rpc('toggle_submission_like', {
        p_submission_id: mission.submission_id,
      });
      if (rpcError) throw rpcError;
      const result = data as { liked?: boolean; like_count?: number } | null;
      setLiked(Boolean(result?.liked));
      setLikeCount(Number(result?.like_count ?? 0));
    } catch (err) {
      setLiked(previous.liked);
      setLikeCount(previous.likeCount);
      setError(readableError(err));
    } finally {
      setLiking(false);
    }
  };

  const submitComment = async () => {
    const content = text.trim();
    if (!content || sending || !meId) return;
    if (content.length > 300) {
      setError('댓글은 300자까지 남길 수 있습니다.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { error: insertError } = await supabase.from('submission_comments').insert({
        submission_id: mission.submission_id,
        user_id: meId,
        content,
      });
      if (insertError) throw insertError;
      setText('');
      await loadComments();
      triggerPushDispatch();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setSending(false);
    }
  };

  const deleteComment = async (comment: MissionComment) => {
    if (typeof window !== 'undefined' && !window.confirm('댓글을 삭제할까요?')) return;
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('submission_comments').delete().eq('id', comment.id);
      if (deleteError) throw deleteError;
      await loadComments();
    } catch (err) {
      setError(readableError(err));
    }
  };

  return (
    <div id={`mission-${mission.submission_id}`} className="scroll-mt-20">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={cn(
          'flex w-full items-center gap-3 px-3.5 py-3 text-left transition',
          open ? 'bg-white/[0.04]' : 'hover:bg-white/[0.03]'
        )}
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-base">
          ✅
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-bold text-white">{mission.quest_title}</p>
          <p className="mt-0.5 flex items-center gap-2 text-[10.5px] text-steel">
            <span>{formatDateTime(mission.completed_at)} 완료</span>
            {commentCount > 0 ? (
              <span className="inline-flex items-center gap-0.5 text-steel/90">
                <ChatIcon className="h-3 w-3" /> {formatNumber(commentCount)}
              </span>
            ) : null}
            {likeCount > 0 ? (
              <span className="inline-flex items-center gap-0.5 text-rose-300/90">
                <HeartIcon className="h-3 w-3" /> {formatNumber(likeCount)}
              </span>
            ) : null}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-ember-500/25 bg-ember-500/10 px-2 py-0.5 text-[11.5px] font-extrabold text-ember-300">
          +{formatNumber(mission.points_earned ?? 0)}P
        </span>
        <ChevronRightIcon
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-steel transition-transform',
            open && 'rotate-90 text-ember-300'
          )}
        />
      </button>

      {open ? (
        <div className="space-y-3 border-t border-white/[0.06] bg-black/20 px-3.5 py-3">
          {photoLoading ? (
            <div className="flex h-40 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-[11.5px] text-steel">
              인증 사진 불러오는 중…
            </div>
          ) : photoUrl ? (
            <button
              type="button"
              onClick={() => setViewerOpen(true)}
              className="block w-full overflow-hidden rounded-xl border border-white/[0.07]"
              aria-label="인증 사진 크게 보기"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoUrl}
                alt={`${mission.quest_title} 인증 사진`}
                className="max-h-[360px] w-full object-cover"
                loading="lazy"
              />
            </button>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-8 text-center">
              <span className="text-lg">🖼️</span>
              <p className="text-[11.5px] text-steel">{photoError ?? '인증 사진이 없습니다.'}</p>
              <button
                type="button"
                onClick={() => void loadPhoto()}
                className="btn-ghost px-3 py-1.5 text-[11px]"
              >
                다시 불러오기
              </button>
            </div>
          )}

          {mission.memo ? (
            <p className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5 text-[11.5px] leading-relaxed text-white/75">
              📝 {mission.memo}
            </p>
          ) : null}

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void toggleLike()}
              disabled={viewerIsSelf || liking}
              aria-pressed={liked}
              title={viewerIsSelf ? '내 인증 사진에는 좋아요를 누를 수 없습니다' : undefined}
              className={cn(
                'flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-bold transition',
                liked ? 'bg-rose-500/12 text-rose-300' : 'text-steel hover:bg-white/[0.05] hover:text-white',
                viewerIsSelf && 'cursor-default opacity-70'
              )}
            >
              <HeartIcon
                className={cn('h-4 w-4 transition', liked && 'fill-rose-400 text-rose-400')}
                strokeWidth={liked ? 2.4 : 1.8}
              />
              좋아요 {likeCount > 0 ? formatNumber(likeCount) : ''}
            </button>
            <span className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-bold text-steel">
              <ChatIcon className="h-4 w-4" /> 댓글 {commentCount > 0 ? formatNumber(commentCount) : ''}
            </span>
            <Link
              href={`/quests/${mission.quest_id}`}
              className="ml-auto rounded-full px-2.5 py-1.5 text-[11px] font-bold text-steel transition hover:bg-white/[0.05] hover:text-white"
            >
              퀘스트 보기 →
            </Link>
          </div>

          {error ? (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200">
              {error}
            </p>
          ) : null}

          {commentsLoading ? (
            <p className="text-[11px] text-steel">댓글 불러오는 중…</p>
          ) : comments.length === 0 ? (
            <p className="text-[11px] text-steel">아직 댓글이 없습니다. 첫 댓글을 남겨 보세요.</p>
          ) : (
            <div className="space-y-2.5">
              {comments.map((comment) => (
                <div key={comment.id} className="flex items-start gap-2">
                  <Link href={`/members/${comment.user_id}`} className="mt-0.5 shrink-0">
                    <Avatar
                      nickname={comment.profile?.nickname ?? '라이더'}
                      src={comment.profile?.avatar_url}
                      size={26}
                      zoomable={false}
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] leading-[1.65] text-[#F5F5F7]">
                      <Link
                        href={`/members/${comment.user_id}`}
                        className="mr-1.5 text-[14px] font-extrabold text-amber-300"
                      >
                        {comment.profile?.nickname ?? '라이더'}
                      </Link>
                      <TitleBadge title={comment.profile?.equipped_title} className="mr-1 !text-[9.5px]" />
                      {comment.content}
                    </p>
                    <p className="mt-1 text-[11px] text-steel/90">{timeAgo(comment.created_at)}</p>
                  </div>
                  {comment.user_id === meId || isAdmin ? (
                    <button
                      type="button"
                      onClick={() => void deleteComment(comment)}
                      className="shrink-0 rounded p-1 text-steel/70 hover:text-rose-300"
                      aria-label="댓글 삭제"
                    >
                      <XIcon className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              className="input-sm flex-1 text-[13.5px]"
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void submitComment();
                }
              }}
              placeholder={viewerIsSelf ? '내 인증 사진에 한마디 남겨 보세요' : '이 사진에 댓글을 남겨 보세요'}
              maxLength={300}
              aria-label="인증 사진 댓글 입력"
            />
            <button
              type="button"
              onClick={() => void submitComment()}
              disabled={!text.trim() || sending}
              className="shrink-0 rounded-lg bg-ember-500 px-3 py-2 text-[11.5px] font-extrabold text-charcoal-950 disabled:opacity-40"
            >
              {sending ? '등록 중…' : '등록'}
            </button>
          </div>
        </div>
      ) : null}

      <ImageViewer
        src={viewerOpen ? photoUrl : null}
        title={mission.quest_title}
        subtitle={`${formatDateTime(mission.completed_at)} 완료`}
        onClose={() => setViewerOpen(false)}
      />
    </div>
  );
}
