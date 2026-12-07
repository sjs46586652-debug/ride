'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Avatar, Badge } from '@/components/ui';
import { TitleBadge } from '@/components/TitleBadge';
import { triggerPushDispatch } from '@/lib/pushClient';
import { ChatIcon, FlagIcon, HeartIcon, XIcon } from '@/components/icons';
import { cn, formatReviewTime, timeAgo } from '@/lib/utils';
import type { ActivityPost, PostComment, UserRole } from '@/lib/types';
import type { ReportTarget } from './ReportModal';

const TYPE_META: Record<ActivityPost['type'], { label: string; tone: 'ember' | 'purple' | 'green' | 'blue' | 'gray' }> = {
  manual: { label: '라이딩 기록', tone: 'gray' },
  quest_approved: { label: '퀘스트 완료', tone: 'ember' },
  achievement: { label: '업적 달성', tone: 'purple' },
  ranking: { label: '랭킹', tone: 'blue' },
  stamp: { label: '스탬프', tone: 'green' },
};

export interface MentionCandidate {
  id: string;
  nickname: string;
  equipped_title?: string | null;
}

export interface RevokeInfo {
  /** 회수된 포인트 */
  points: number;
  /** 회수 사유 (없으면 빈 문자열) */
  reason: string;
  /** v1.3.8 · 승인 취소를 처리한 운영진 (닉네임·아이디·시각) */
  actor: { nickname: string; username: string | null; at: string | null } | null;
}

/**
 * 승인 취소·포인트 회수로 바뀐 피드 글인지 확인합니다. (DB: revoke_submission)
 * metadata.revoked / revoked_points / revoked_reason 를 읽습니다.
 */
export function readRevoke(metadata?: Record<string, unknown> | null): RevokeInfo | null {
  if (!metadata) return null;
  const flag = metadata.revoked;
  if (!(flag === true || flag === 'true')) return null;
  const raw = metadata.revoked_points;
  const points = typeof raw === 'number' ? raw : Number(raw ?? 0);
  const reason = typeof metadata.revoked_reason === 'string' ? metadata.revoked_reason.trim() : '';

  // v1.3.8 · 취소 처리자 스냅샷 (metadata.revoked_by_nickname / _username / revoked_at)
  const nickname = typeof metadata.revoked_by_nickname === 'string' ? metadata.revoked_by_nickname.trim() : '';
  const username = typeof metadata.revoked_by_username === 'string' ? metadata.revoked_by_username.trim() : '';
  const at = typeof metadata.revoked_at === 'string' ? metadata.revoked_at : null;
  const actor = nickname || at ? { nickname: nickname || '운영진', username: username || null, at } : null;

  return { points: Number.isFinite(points) ? points : 0, reason, actor };
}

/** 댓글 내용에서 @닉네임 부분을 강조해서 보여줍니다. */
function CommentContent({ content }: { content: string }) {
  const parts = content.split(/(@[가-힣A-Za-z0-9_]{2,20})/g);
  return (
    <>
      {parts.map((part, index) =>
        /^@[가-힣A-Za-z0-9_]{2,20}$/.test(part) ? (
          <span key={index} className="rounded bg-ember-500/15 px-0.5 font-bold text-ember-300">
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  );
}

export function PostCard({
  post,
  meId,
  meRole,
  members = [],
  busy,
  onToggleLike,
  onAddComment,
  onDeleteComment,
  onDeletePost,
  onReport,
}: {
  post: ActivityPost;
  meId: string;
  meRole: UserRole;
  members?: MentionCandidate[];
  busy?: boolean;
  onToggleLike: (post: ActivityPost, liked: boolean) => void;
  onAddComment: (post: ActivityPost, content: string, parentId?: string | null) => Promise<void> | void;
  onDeleteComment: (post: ActivityPost, comment: PostComment) => void;
  onDeletePost: (post: ActivityPost) => void;
  onReport: (target: ReportTarget) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; nickname: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const comments = post.comments ?? [];
  const likes = post.likes ?? [];
  const liked = likes.some((like) => like.user_id === meId);
  const likeCount = post.like_count ?? likes.length;
  const isAdmin = meRole === 'admin' || meRole === 'super_admin' || meRole === 'staff';
  const mine = post.user_id === meId;
  const canDelete = mine ? !post.is_auto || isAdmin : isAdmin;
  const meta = TYPE_META[post.type] ?? TYPE_META.manual;
  const author = post.profile;
  const revoke = readRevoke(post.metadata);

  /** 대댓글은 부모 댓글 바로 아래에 들여쓰기해서 보여줍니다. */
  const threads = useMemo(() => {
    const roots = comments.filter((item) => !item.parent_id);
    const children = new Map<string, PostComment[]>();
    for (const item of comments) {
      if (!item.parent_id) continue;
      children.set(item.parent_id, [...(children.get(item.parent_id) ?? []), item]);
    }
    return roots.map((root) => ({ root, replies: children.get(root.id) ?? [] }));
  }, [comments]);

  const totalRows = threads.reduce((sum, thread) => sum + 1 + thread.replies.length, 0);
  const shownThreads = expanded ? threads : threads.slice(-2);

  /** 입력 중인 @단어로 회원을 찾아 자동완성 후보를 보여줍니다. */
  const mentionQuery = (() => {
    const match = comment.match(/(?:^|\s)@([가-힣A-Za-z0-9_]{0,20})$/);
    return match ? match[1] : null;
  })();
  const mentionCandidates =
    mentionQuery === null
      ? []
      : members
          .filter(
            (member) =>
              member.nickname.toLowerCase().includes(mentionQuery.toLowerCase()) && member.nickname.length >= 2
          )
          .slice(0, 5);

  const startReply = (item: PostComment) => {
    const nickname = item.profile?.nickname ?? '라이더';
    setReplyTo({ id: item.id, nickname });
    setComment(`@${nickname} `);
    setExpanded(true);
    inputRef.current?.focus();
  };

  const submitComment = async () => {
    const text = comment.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await onAddComment(post, text, replyTo?.id ?? null);
      triggerPushDispatch();
      setComment('');
      setReplyTo(null);
      setExpanded(true);
    } finally {
      setSending(false);
    }
  };

  const applyMention = (member: MentionCandidate) => {
    setComment((prev) => prev.replace(/@[가-힣A-Za-z0-9_]{0,20}$/, `@${member.nickname} `));
    inputRef.current?.focus();
  };

  const renderComment = (item: PostComment, isReply: boolean) => (
    <div
      key={item.id}
      className={cn(
        'flex items-start gap-2',
        isReply &&
          'ml-6 rounded-xl border-l-2 border-ember-500/60 bg-amber-300/[0.07] px-2.5 py-1.5'
      )}
    >
      <Link href={`/members/${item.user_id}`} className="mt-0.5 shrink-0">
        <Avatar nickname={item.profile?.nickname ?? '라이더'} src={item.profile?.avatar_url} size={isReply ? 22 : 26} zoomable={false} />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-[1.65] text-[#F5F5F7]">
          {isReply ? <span className="mr-1 text-[13px] font-bold text-ember-300">↳</span> : null}
          <Link
            href={`/members/${item.user_id}`}
            className={cn('mr-1.5 text-[14px] font-extrabold', isReply ? 'text-ember-300' : 'text-amber-300')}
          >
            {item.profile?.nickname ?? '라이더'}
          </Link>
          <TitleBadge title={item.profile?.equipped_title} className="mr-1 !text-[9.5px]" />
          <CommentContent content={item.content} />
        </p>
        <div className="mt-1 flex items-center gap-2.5">
          <p className="text-[11px] text-steel/90">{timeAgo(item.created_at)}</p>
          <button
            type="button"
            onClick={() => startReply(item)}
            className="text-[11px] font-bold text-ember-300/90 hover:text-ember-200"
          >
            답글
          </button>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() =>
            onReport({
              type: 'comment',
              id: item.id,
              postId: post.id,
              label: item.content,
            })
          }
          className="rounded p-1 text-steel/70 hover:text-white"
          aria-label="댓글 신고"
        >
          <FlagIcon className="h-3.5 w-3.5" />
        </button>
        {item.user_id === meId || isAdmin ? (
          <button
            type="button"
            onClick={() => onDeleteComment(post, item)}
            className="rounded p-1 text-steel/70 hover:text-rose-300"
            aria-label="댓글 삭제"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <article
      id={`post-${post.id}`}
      className={cn('card scroll-mt-20 overflow-hidden', revoke && 'border-rose-500/35 bg-rose-500/[0.05]')}
    >
      <div className="flex items-start gap-3 px-4 pt-3.5">
        <Link href={`/members/${post.user_id}`} className="shrink-0">
          <Avatar nickname={author?.nickname ?? '라이더'} src={author?.avatar_url} size={38} zoomable={false} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5">
            <Link href={`/members/${post.user_id}`} className="truncate text-[12.5px] font-extrabold text-white">
              {author?.nickname ?? '탈퇴한 라이더'}
            </Link>
            <TitleBadge title={author?.equipped_title} />
            {revoke ? (
              <Badge tone="red" className="!border-rose-400/50 !bg-rose-500/20 !text-rose-100">
                ↩️ 회수 -{revoke.points}P
              </Badge>
            ) : (
              <Badge tone={meta.tone}>{meta.label}</Badge>
            )}
            {post.is_hidden ? <Badge tone="red">숨김</Badge> : null}
          </p>
          <p className="mt-0.5 truncate text-[10px] text-steel">
            {author?.bike_model ? `${author.bike_model} · ` : ''}
            {timeAgo(post.created_at)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() =>
              onReport({
                type: 'post',
                id: post.id,
                postId: post.id,
                label: `${post.title}${post.body ? ` — ${post.body}` : ''}`,
              })
            }
            className="rounded-lg p-1.5 text-steel transition hover:bg-white/[0.06] hover:text-white"
            aria-label="게시물 신고"
          >
            <FlagIcon className="h-3.5 w-3.5" />
          </button>
          {canDelete ? (
            <button
              type="button"
              onClick={() => onDeletePost(post)}
              disabled={busy}
              className="rounded-lg p-1.5 text-steel transition hover:bg-rose-500/10 hover:text-rose-300"
              aria-label="게시물 삭제"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="px-4 pb-1 pt-2.5">
        <p
          className={cn(
            'flex items-center gap-1.5 text-[13px] font-bold',
            revoke ? 'text-rose-100' : 'text-white'
          )}
        >
          {post.badge ? <span className="text-[15px]">{post.badge}</span> : null}
          {post.title}
        </p>
        {revoke ? (
          <div className="mt-1.5 rounded-lg border border-rose-500/30 bg-rose-500/12 px-2.5 py-1.5 text-[12.5px] font-bold leading-relaxed text-rose-100">
            <p>
              승인 취소 · 포인트 회수 -{revoke.points}P
              {revoke.reason ? <span className="font-semibold text-rose-200/90"> · 사유: {revoke.reason}</span> : null}
            </p>
            {revoke.actor ? (
              <p className="mt-1 text-[10.5px] font-medium leading-relaxed text-rose-200/75">
                🖊️ 승인 취소 · <span className="font-bold text-rose-50/90">{revoke.actor.nickname}</span>
                {revoke.actor.username ? <span> (@{revoke.actor.username})</span> : null}
                {revoke.actor.at ? <span> · {formatReviewTime(revoke.actor.at)}</span> : null}
              </p>
            ) : null}
          </div>
        ) : post.body ? (
          <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-white/75">
            <CommentContent content={post.body} />
          </p>
        ) : null}
      </div>

      {post.image_url ? (
        <div className="px-4 pb-2 pt-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={post.image_url}
            alt={post.title}
            className="max-h-[420px] w-full rounded-xl border border-white/[0.06] object-cover"
            loading="lazy"
          />
        </div>
      ) : null}

      <div className="flex items-center gap-1 px-3 py-2">
        <button
          type="button"
          onClick={() => onToggleLike(post, liked)}
          disabled={busy}
          aria-pressed={liked}
          className={cn(
            'flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-bold transition',
            liked ? 'bg-rose-500/12 text-rose-300' : 'text-steel hover:bg-white/[0.05] hover:text-white'
          )}
        >
          <HeartIcon
            className={cn('h-4 w-4 transition', liked && 'fill-rose-400 text-rose-400')}
            strokeWidth={liked ? 2.4 : 1.8}
          />
          좋아요 {likeCount > 0 ? likeCount : ''}
        </button>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-bold text-steel transition hover:bg-white/[0.05] hover:text-white"
        >
          <ChatIcon className="h-4 w-4" />
          댓글 {post.comment_count > 0 ? post.comment_count : ''}
        </button>
      </div>

      {comments.length > 0 ? (
        <div className="space-y-2.5 border-t border-white/[0.06] bg-black/15 px-4 py-3">
          {!expanded && totalRows > 2 ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="text-[12px] font-bold text-steel hover:text-white"
            >
              댓글 {totalRows - 2}개 더 보기
            </button>
          ) : null}
          {shownThreads.map((thread) => (
            <div key={thread.root.id}>
              {renderComment(thread.root, false)}
              {thread.replies.map((reply) => renderComment(reply, true))}
            </div>
          ))}
        </div>
      ) : null}

      <div className="border-t border-white/[0.05] px-3 py-2.5">
        {replyTo ? (
          <div className="mb-1.5 flex items-center justify-between rounded-lg bg-ember-500/10 px-2 py-1">
            <span className="truncate text-[11.5px] font-bold text-ember-200">
              @{replyTo.nickname} 님에게 답글 남기는 중
            </span>
            <button
              type="button"
              onClick={() => {
                setReplyTo(null);
                setComment((prev) => prev.replace(/^@[가-힣A-Za-z0-9_]{2,20}\s/, ''));
              }}
              className="text-[10px] text-ember-200/70 hover:text-ember-100"
            >
              취소
            </button>
          </div>
        ) : null}

        {mentionCandidates.length > 0 ? (
          <div className="mb-1.5 flex flex-wrap gap-1 rounded-lg border border-white/[0.06] bg-charcoal-950/80 p-1.5">
            {mentionCandidates.map((member) => (
              <button
                key={member.id}
                type="button"
                onClick={() => applyMention(member)}
                className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-bold text-white/80 hover:border-ember-500/40 hover:text-ember-200"
              >
                @{member.nickname}
              </button>
            ))}
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            className="input-sm flex-1 text-[13.5px]"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void submitComment();
              }
            }}
            placeholder={replyTo ? `@${replyTo.nickname} 님에게 답글` : '댓글을 남겨 보세요 (@닉네임 으로 태그)'}
            maxLength={300}
            aria-label="댓글 입력"
          />
          <button
            type="button"
            onClick={() => void submitComment()}
            disabled={!comment.trim() || sending}
            className="shrink-0 rounded-lg bg-ember-500 px-3 py-2 text-[11.5px] font-extrabold text-charcoal-950 disabled:opacity-40"
          >
            {replyTo ? '답글' : '등록'}
          </button>
        </div>
      </div>
    </article>
  );
}
