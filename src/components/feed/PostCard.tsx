'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Avatar, Badge } from '@/components/ui';
import { ChatIcon, FlagIcon, HeartIcon, XIcon } from '@/components/icons';
import { cn, timeAgo } from '@/lib/utils';
import type { ActivityPost, PostComment, UserRole } from '@/lib/types';
import type { ReportTarget } from './ReportModal';

const TYPE_META: Record<ActivityPost['type'], { label: string; tone: 'ember' | 'purple' | 'green' | 'blue' | 'gray' }> = {
  manual: { label: '라이딩 기록', tone: 'gray' },
  quest_approved: { label: '퀘스트 완료', tone: 'ember' },
  achievement: { label: '업적 달성', tone: 'purple' },
  ranking: { label: '랭킹', tone: 'blue' },
  stamp: { label: '스탬프', tone: 'green' },
};

export function PostCard({
  post,
  meId,
  meRole,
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
  busy?: boolean;
  onToggleLike: (post: ActivityPost, liked: boolean) => void;
  onAddComment: (post: ActivityPost, content: string) => Promise<void> | void;
  onDeleteComment: (post: ActivityPost, comment: PostComment) => void;
  onDeletePost: (post: ActivityPost) => void;
  onReport: (target: ReportTarget) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);

  const comments = post.comments ?? [];
  const likes = post.likes ?? [];
  const liked = likes.some((like) => like.user_id === meId);
  const likeCount = post.like_count ?? likes.length;
  const isAdmin = meRole === 'admin' || meRole === 'super_admin';
  const mine = post.user_id === meId;
  const canDelete = mine ? !post.is_auto || isAdmin : isAdmin;
  const meta = TYPE_META[post.type] ?? TYPE_META.manual;
  const author = post.profile;
  const shownComments = expanded ? comments : comments.slice(-2);

  const submitComment = async () => {
    const text = comment.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await onAddComment(post, text);
      setComment('');
      setExpanded(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <article id={`post-${post.id}`} className="card scroll-mt-20 overflow-hidden">
      <div className="flex items-start gap-3 px-4 pt-3.5">
        <Link href={`/members/${post.user_id}`} className="shrink-0">
          <Avatar nickname={author?.nickname ?? '라이더'} src={author?.avatar_url} size={38} zoomable={false} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5">
            <Link href={`/members/${post.user_id}`} className="truncate text-[12.5px] font-extrabold text-white">
              {author?.nickname ?? '탈퇴한 라이더'}
            </Link>
            <Badge tone={meta.tone}>{meta.label}</Badge>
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
        <p className="flex items-center gap-1.5 text-[13px] font-bold text-white">
          {post.badge ? <span className="text-[15px]">{post.badge}</span> : null}
          {post.title}
        </p>
        {post.body ? (
          <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-white/75">{post.body}</p>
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
        <div className="space-y-2 border-t border-white/[0.05] px-4 py-3">
          {!expanded && comments.length > 2 ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="text-[10.5px] font-semibold text-steel hover:text-white"
            >
              댓글 {comments.length - 2}개 더 보기
            </button>
          ) : null}
          {shownComments.map((item) => (
            <div key={item.id} className="flex items-start gap-2">
              <Link href={`/members/${item.user_id}`} className="mt-0.5 shrink-0">
                <Avatar nickname={item.profile?.nickname ?? '라이더'} src={item.profile?.avatar_url} size={24} zoomable={false} />
              </Link>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] leading-relaxed text-white/80">
                  <Link href={`/members/${item.user_id}`} className="mr-1 font-bold text-white">
                    {item.profile?.nickname ?? '라이더'}
                  </Link>
                  {item.content}
                </p>
                <p className="mt-0.5 text-[9px] text-steel">{timeAgo(item.created_at)}</p>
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
                  <FlagIcon className="h-3 w-3" />
                </button>
                {item.user_id === meId || isAdmin ? (
                  <button
                    type="button"
                    onClick={() => onDeleteComment(post, item)}
                    className="rounded p-1 text-steel/70 hover:text-rose-300"
                    aria-label="댓글 삭제"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex items-center gap-2 border-t border-white/[0.05] px-3 py-2.5">
        <input
          className="input-sm flex-1 text-[12px]"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void submitComment();
            }
          }}
          placeholder="댓글을 남겨 보세요"
          maxLength={300}
          aria-label="댓글 입력"
        />
        <button
          type="button"
          onClick={() => void submitComment()}
          disabled={!comment.trim() || sending}
          className="shrink-0 rounded-lg bg-ember-500 px-3 py-2 text-[11.5px] font-extrabold text-charcoal-950 disabled:opacity-40"
        >
          등록
        </button>
      </div>
    </article>
  );
}
