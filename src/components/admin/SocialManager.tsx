'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Avatar, Badge, EmptyState, SectionHeader } from '@/components/ui';
import { TitleBadge } from '@/components/TitleBadge';
import { getSupabase, readableError } from '@/lib/supabase';
import type { ActivityPost, ContentReport, PostComment } from '@/lib/types';
import { formatDateTime, timeAgo } from '@/lib/utils';

type Panel = 'reports' | 'posts' | 'comments';

const REASON_TONE: Record<ContentReport['status'], 'red' | 'blue' | 'green' | 'gray'> = {
  pending: 'red',
  reviewed: 'blue',
  actioned: 'green',
  dismissed: 'gray',
};

const STATUS_LABEL: Record<ContentReport['status'], string> = {
  pending: '접수',
  reviewed: '검토중',
  actioned: '조치 완료',
  dismissed: '기각',
};

export function SocialManager() {
  const [panel, setPanel] = useState<Panel>('reports');
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [posts, setPosts] = useState<ActivityPost[]>([]);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const [reportRes, postRes, commentRes] = await Promise.all([
        supabase
          .from('content_reports')
          .select('*, reporter:profiles!content_reports_reporter_id_fkey(id, nickname, avatar_url)')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('activity_posts')
          .select('*, profile:profiles!activity_posts_user_id_fkey(id, nickname, avatar_url, bike_model, equipped_title)')
          .order('created_at', { ascending: false })
          .limit(60),
        supabase
          .from('post_comments')
          .select('*, profile:profiles!post_comments_user_id_fkey(id, nickname, avatar_url, equipped_title), post:activity_posts(id, title)')
          .order('created_at', { ascending: false })
          .limit(80),
      ]);
      if (reportRes.error) throw reportRes.error;
      if (postRes.error) throw postRes.error;
      if (commentRes.error) throw commentRes.error;
      setReports((reportRes.data ?? []) as unknown as ContentReport[]);
      setPosts((postRes.data ?? []) as unknown as ActivityPost[]);
      setComments((commentRes.data ?? []) as unknown as PostComment[]);
      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const postTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const post of posts) map.set(post.id, post.title);
    return map;
  }, [posts]);

  const commentText = useMemo(() => {
    const map = new Map<string, string>();
    for (const comment of comments) map.set(comment.id, comment.content);
    return map;
  }, [comments]);

  const handleReport = async (
    report: ContentReport,
    status: 'reviewed' | 'actioned' | 'dismissed',
    action: string,
    deleteTarget = false
  ) => {
    if (deleteTarget && typeof window !== 'undefined' && !window.confirm('대상 게시물·댓글을 완전히 삭제할까요?')) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabase();
      const { error: rpcError } = await supabase.rpc('handle_content_report', {
        p_report_id: report.id,
        p_status: status,
        p_action: action,
        p_delete_target: deleteTarget,
      });
      if (rpcError) throw rpcError;
      setNotice(
        deleteTarget
          ? '신고 대상을 삭제하고 이력을 기록했습니다.'
          : status === 'dismissed'
            ? '신고를 기각했습니다.'
            : '신고를 처리했습니다. (게시물은 숨김 처리)'
      );
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const setPostHidden = async (post: ActivityPost, hidden: boolean) => {
    setBusy(true);
    try {
      const supabase = getSupabase();
      const { error: updateError } = await supabase
        .from('activity_posts')
        .update({ is_hidden: hidden, hidden_reason: hidden ? '운영진 숨김' : null })
        .eq('id', post.id);
      if (updateError) throw updateError;
      setNotice(hidden ? '게시물을 숨겼습니다.' : '게시물을 다시 공개했습니다.');
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const removePost = async (post: ActivityPost) => {
    if (typeof window !== 'undefined' && !window.confirm(`'${post.title}' 게시물을 삭제할까요?`)) return;
    setBusy(true);
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('activity_posts').delete().eq('id', post.id);
      if (deleteError) throw deleteError;
      setNotice('게시물을 삭제했습니다.');
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const removeComment = async (comment: PostComment) => {
    if (typeof window !== 'undefined' && !window.confirm('댓글을 삭제할까요?')) return;
    setBusy(true);
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('post_comments').delete().eq('id', comment.id);
      if (deleteError) throw deleteError;
      setNotice('댓글을 삭제했습니다.');
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = reports.filter((report) => report.status === 'pending').length;

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {(
          [
            { value: 'reports', label: `신고 ${pendingCount > 0 ? `(${pendingCount})` : ''}` },
            { value: 'posts', label: '게시물' },
            { value: 'comments', label: '댓글' },
          ] as const
        ).map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setPanel(item.value)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
              panel === item.value
                ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="skeleton h-40 w-full" />
      ) : panel === 'reports' ? (
        <section>
          <SectionHeader title="신고 내역" subtitle={`접수 ${pendingCount}건 · 전체 ${reports.length}건`} />
          {reports.length === 0 ? (
            <EmptyState icon="🛡️" title="신고 내역이 없습니다" description="회원이 게시물·댓글을 신고하면 이곳에 모입니다." />
          ) : (
            <div className="space-y-2">
              {reports.map((report) => {
                const targetLabel =
                  report.target_type === 'post'
                    ? postTitle.get(report.target_id) ?? '삭제되었거나 찾을 수 없는 게시물'
                    : commentText.get(report.target_id) ?? '삭제되었거나 찾을 수 없는 댓글';
                return (
                  <div key={report.id} className="card p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={REASON_TONE[report.status]}>{STATUS_LABEL[report.status]}</Badge>
                          <Badge tone="gray">{report.target_type === 'post' ? '게시물' : '댓글'}</Badge>
                          <span className="text-[11.5px] font-bold text-white">{report.reason}</span>
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] text-white/70">{targetLabel}</p>
                        {report.detail ? (
                          <p className="mt-0.5 line-clamp-2 text-[10.5px] text-steel">사유 상세 · {report.detail}</p>
                        ) : null}
                        <div className="mt-1 flex items-center gap-1.5 text-[9.5px] text-steel">
                          <Avatar nickname={report.reporter?.nickname ?? '회원'} src={report.reporter?.avatar_url} size={16} zoomable={false} />
                          <span>
                            {report.reporter?.nickname ?? '알 수 없음'} · {timeAgo(report.created_at)}
                            {report.action_taken ? ` · 조치: ${report.action_taken}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    {report.status === 'pending' || report.status === 'reviewed' ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-200"
                          onClick={() => void handleReport(report, 'actioned', '게시물 숨김 처리')}
                          disabled={busy}
                        >
                          숨김 처리
                        </button>
                        <button
                          type="button"
                          className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[10.5px] font-bold text-rose-300"
                          onClick={() => void handleReport(report, 'actioned', '신고 대상 삭제', true)}
                          disabled={busy}
                        >
                          삭제
                        </button>
                        <button
                          type="button"
                          className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10.5px] font-bold text-white/70"
                          onClick={() => void handleReport(report, 'dismissed', '문제 없음')}
                          disabled={busy}
                        >
                          기각
                        </button>
                      </div>
                    ) : (
                      <p className="mt-2 text-[9.5px] text-steel">
                        처리 {formatDateTime(report.handled_at ?? report.created_at)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : panel === 'posts' ? (
        <section>
          <SectionHeader title="게시물 관리" subtitle={`최근 ${posts.length}건 (자동 기록 포함)`} />
          {posts.length === 0 ? (
            <EmptyState icon="📸" title="게시물이 없습니다" />
          ) : (
            <div className="space-y-2">
              {posts.map((post) => (
                <div key={post.id} className={`card p-3 ${post.is_hidden ? 'border-rose-500/25' : ''}`}>
                  <div className="flex items-start gap-2">
                    <Avatar nickname={post.profile?.nickname ?? '라이더'} src={post.profile?.avatar_url} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[11.5px] font-bold text-white">{post.title}</span>
                        <Badge tone={post.type === 'manual' ? 'gray' : 'ember'}>
                          {post.type === 'manual' ? '회원 작성' : '자동 기록'}
                        </Badge>
                        {post.is_hidden ? <Badge tone="red">숨김</Badge> : null}
                      </p>
                      <p className="truncate text-[10px] text-steel">
                        <span className="font-bold text-white">{post.profile?.nickname ?? '탈퇴한 라이더'}</span>
                        <TitleBadge title={post.profile?.equipped_title} /> · {formatDateTime(post.created_at)} · 좋아요{' '}
                        {post.like_count} · 댓글 {post.comment_count}
                      </p>
                      {post.body ? <p className="mt-0.5 line-clamp-2 text-[10.5px] text-white/70">{post.body}</p> : null}
                    </div>
                  </div>
                  <div className="mt-2 flex justify-end gap-1.5">
                    <button
                      type="button"
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10.5px] font-bold text-white/80"
                      onClick={() => void setPostHidden(post, !post.is_hidden)}
                      disabled={busy}
                    >
                      {post.is_hidden ? '다시 공개' : '숨기기'}
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[10.5px] font-bold text-rose-300"
                      onClick={() => void removePost(post)}
                      disabled={busy}
                    >
                      삭제
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section>
          <SectionHeader title="댓글 관리" subtitle={`최근 ${comments.length}건`} />
          {comments.length === 0 ? (
            <EmptyState icon="💬" title="댓글이 없습니다" />
          ) : (
            <div className="card divide-y divide-white/[0.05]">
              {comments.map((comment) => (
                <div key={comment.id} className="flex items-start gap-2 px-3 py-2.5">
                  <Avatar nickname={comment.profile?.nickname ?? '라이더'} src={comment.profile?.avatar_url} size={26} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] leading-relaxed text-white/85">
                      <span className="mr-1 font-bold text-white">{comment.profile?.nickname ?? '라이더'}</span>
                      <TitleBadge title={comment.profile?.equipped_title} className="mr-1" />
                      {comment.content}
                    </p>
                    <p className="mt-0.5 truncate text-[9.5px] text-steel">
                      {timeAgo(comment.created_at)}
                      {comment.post?.title ? ` · ${comment.post.title}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-300"
                    onClick={() => void removeComment(comment)}
                    disabled={busy}
                  >
                    삭제
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <p className="pb-2 text-[10.5px] leading-relaxed text-steel">
        숨김 처리한 게시물은 작성자와 관리자에게만 보입니다. 신고 처리·삭제는 관리자 로그와 신고 이력에 자동 기록됩니다.
        회원 이용 정지는 [회원] 탭에서 처리할 수 있습니다.
      </p>
    </div>
  );
}
