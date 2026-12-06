'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { Alert, EmptyState, ScreenLoader, SectionHeader } from '@/components/ui';
import { CameraIcon, RefreshIcon, XIcon } from '@/components/icons';
import { PostCard } from '@/components/feed/PostCard';
import { ReportModal, type ReportTarget } from '@/components/feed/ReportModal';
import { getSupabase, readableError, uploadFeedImage } from '@/lib/supabase';
import { compressImage, formatBytes } from '@/lib/compressImage';
import type { ActivityPost, PostComment } from '@/lib/types';
import type { MentionCandidate } from '@/components/feed/PostCard';

const PAGE_SIZE = 12;

export default function FeedPage() {
  return (
    <RequireAuth>
      <Feed />
    </RequireAuth>
  );
}

interface FeedRow extends ActivityPost {
  profile?: ActivityPost['profile'];
  likes?: Array<{ user_id: string }>;
}

function Feed() {
  const { profile } = useAuth();
  const [posts, setPosts] = useState<FeedRow[]>([]);
  const [comments, setComments] = useState<Record<string, PostComment[]>>({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [members, setMembers] = useState<MentionCandidate[]>([]);

  const [text, setText] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const attachComments = useCallback(async (rows: FeedRow[]): Promise<Record<string, PostComment[]>> => {
    if (rows.length === 0) return {};
    const supabase = getSupabase();
    const { data } = await supabase
      .from('post_comments')
      .select('*, profile:profiles(id, nickname, avatar_url, equipped_title)')
      .in('post_id', rows.map((row) => row.id))
      .order('created_at', { ascending: true });
    const map: Record<string, PostComment[]> = {};
    for (const item of (data ?? []) as PostComment[]) {
      map[item.post_id] = [...(map[item.post_id] ?? []), item];
    }
    return map;
  }, []);

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data, error: listError } = await supabase
        .from('activity_posts')
        .select(
          '*, profile:profiles!activity_posts_user_id_fkey(id, nickname, avatar_url, bike_model, equipped_title), likes:post_likes(user_id)'
        )
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);
      if (listError) throw listError;

      const rows = (data ?? []) as FeedRow[];
      setPosts(rows);
      setComments(await attachComments(rows));

      // @닉네임 자동완성용 회원 목록 (승인된 회원)
      const { data: memberRows } = await supabase
        .from('profiles')
        .select('id, nickname, equipped_title')
        .eq('status', 'approved')
        .order('nickname', { ascending: true })
        .limit(500);
      setMembers((memberRows ?? []) as MentionCandidate[]);
      setHasMore(rows.length === PAGE_SIZE);
      setError(null);
    } catch (err) {
      const message = readableError(err);
      // v2 DB 마이그레이션 전에는 테이블이 없을 수 있습니다 — 화면은 비워 두고 안내만 표시
      if (message.includes('activity_posts') || message.includes('schema cache') || message.includes('does not exist')) {
        setPosts([]);
        setNotice('활동 피드는 v2 DB 업데이트(migration_v2.sql) 후 사용할 수 있습니다.');
        setError(null);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, [profile, attachComments]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (loading || typeof window === 'undefined') return;
    const hash = window.location.hash;
    if (!hash.startsWith('#post-')) return;
    const element = document.getElementById(hash.slice(1));
    if (element) element.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [loading]);

  const loadMore = async () => {
    if (loadingMore || posts.length === 0) return;
    setLoadingMore(true);
    try {
      const supabase = getSupabase();
      const cursor = posts[posts.length - 1].created_at;
      const { data, error: listError } = await supabase
        .from('activity_posts')
        .select(
          '*, profile:profiles!activity_posts_user_id_fkey(id, nickname, avatar_url, bike_model, equipped_title), likes:post_likes(user_id)'
        )
        .lt('created_at', cursor)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);
      if (listError) throw listError;
      const rows = (data ?? []) as FeedRow[];
      const newComments = await attachComments(rows);
      setPosts((prev) => [...prev, ...rows]);
      setComments((prev) => ({ ...prev, ...newComments }));
      setHasMore(rows.length === PAGE_SIZE);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const pickImage = (file: File | null) => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(file ? URL.createObjectURL(file) : null);
  };

  const submitPost = async () => {
    if (!profile) return;
    const body = text.trim();
    if (!body && !imageFile) {
      setError('내용이나 사진을 하나 이상 올려 주세요.');
      return;
    }
    setPosting(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabase();
      let imageUrl: string | null = null;
      if (imageFile) {
        const compressed = await compressImage(imageFile, { maxBytes: 600 * 1024, maxDimension: 1600 });
        imageUrl = await uploadFeedImage(profile.id, compressed.file);
        setNotice(`사진을 ${formatBytes(compressed.compressedSize)}로 압축해 올렸습니다.`);
      }
      const title = body.split('\n')[0].slice(0, 40) || '라이딩 기록';
      const { error: insertError } = await supabase.from('activity_posts').insert({
        user_id: profile.id,
        type: 'manual',
        title,
        body: body || null,
        image_url: imageUrl,
        badge: '🏍️',
        is_auto: false,
      });
      if (insertError) throw insertError;
      setText('');
      pickImage(null);
      if (fileRef.current) fileRef.current.value = '';
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setPosting(false);
    }
  };

  const toggleLike = async (post: ActivityPost, liked: boolean) => {
    if (!profile || busyId) return;
    setBusyId(post.id);
    const delta = liked ? -1 : 1;
    setPosts((prev) =>
      prev.map((row) =>
        row.id === post.id
          ? {
              ...row,
              like_count: Math.max(0, (row.like_count ?? 0) + delta),
              likes: liked
                ? (row.likes ?? []).filter((like) => like.user_id !== profile.id)
                : [...(row.likes ?? []), { user_id: profile.id }],
            }
          : row
      )
    );
    try {
      const supabase = getSupabase();
      if (liked) {
        const { error: deleteError } = await supabase
          .from('post_likes')
          .delete()
          .eq('post_id', post.id)
          .eq('user_id', profile.id);
        if (deleteError) throw deleteError;
      } else {
        const { error: insertError } = await supabase
          .from('post_likes')
          .insert({ post_id: post.id, user_id: profile.id });
        if (insertError && insertError.code !== '23505') throw insertError;
      }
    } catch (err) {
      setError(readableError(err));
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const addComment = async (post: ActivityPost, content: string, parentId?: string | null) => {
    if (!profile) return;
    try {
      const supabase = getSupabase();
      const { error: insertError } = await supabase
        .from('post_comments')
        .insert({ post_id: post.id, user_id: profile.id, content, parent_id: parentId ?? null });
      if (insertError) throw insertError;
      const next = await attachComments([post as FeedRow]);
      setComments((prev) => ({ ...prev, ...next }));
      setPosts((prev) =>
        prev.map((row) => (row.id === post.id ? { ...row, comment_count: (row.comment_count ?? 0) + 1 } : row))
      );
    } catch (err) {
      setError(readableError(err));
    }
  };

  const deleteComment = async (post: ActivityPost, comment: PostComment) => {
    if (typeof window !== 'undefined' && !window.confirm('댓글을 삭제할까요?')) return;
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('post_comments').delete().eq('id', comment.id);
      if (deleteError) throw deleteError;
      setComments((prev) => ({
        ...prev,
        [post.id]: (prev[post.id] ?? []).filter((item) => item.id !== comment.id),
      }));
      setPosts((prev) =>
        prev.map((row) =>
          row.id === post.id ? { ...row, comment_count: Math.max(0, (row.comment_count ?? 0) - 1) } : row
        )
      );
    } catch (err) {
      setError(readableError(err));
    }
  };

  const deletePost = async (post: ActivityPost) => {
    if (!profile) return;
    if (typeof window !== 'undefined' && !window.confirm('이 게시물을 삭제할까요? 되돌릴 수 없습니다.')) return;
    setBusyId(post.id);
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('activity_posts').delete().eq('id', post.id);
      if (deleteError) throw deleteError;
      setPosts((prev) => prev.filter((row) => row.id !== post.id));
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <ScreenLoader label="활동 피드 불러오는 중…" />;

  const canPost = profile?.status === 'approved';

  return (
    <div className="animate-fade-up space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-[0.2em] text-ember-500/90">RIDER FEED</p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-white">활동 피드</h1>
          <p className="mt-1 text-[12px] text-steel">동호회 라이더들의 최근 라이딩과 업적</p>
        </div>
        <button type="button" onClick={() => void load()} className="btn-ghost px-2.5 py-2 text-[11px]" aria-label="새로고침">
          <RefreshIcon className="h-4 w-4" />
        </button>
      </header>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone={notice.includes('v2') ? 'warn' : 'success'}>{notice}</Alert> : null}

      {canPost ? (
        <section className="card-pad">
          <textarea
            className="input min-h-[86px] resize-none text-[13px]"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="오늘 라이딩은 어땠나요? 사진과 함께 남겨 보세요. (최대 500자)"
            maxLength={500}
            aria-label="게시물 내용"
          />
          {imagePreview ? (
            <div className="relative mt-2 inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imagePreview} alt="첨부 사진" className="max-h-44 rounded-xl object-cover" />
              <button
                type="button"
                onClick={() => pickImage(null)}
                className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-charcoal-950 bg-rose-500 text-white"
                aria-label="사진 첨부 취소"
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
          <div className="mt-3 flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                pickImage(file);
              }}
            />
            <button type="button" className="btn-ghost px-3 py-2 text-[11.5px]" onClick={() => fileRef.current?.click()}>
              <CameraIcon className="h-4 w-4" /> 사진
            </button>
            <span className="text-[10px] text-steel">{text.length}/500</span>
            <button
              type="button"
              className="btn-primary ml-auto px-4 py-2 text-[12px]"
              onClick={() => void submitPost()}
              disabled={posting}
            >
              {posting ? '올리는 중…' : '게시'}
            </button>
          </div>
        </section>
      ) : (
        <Alert tone="info">가입 승인 후 활동 피드에 글을 남길 수 있습니다.</Alert>
      )}

      <section>
        <SectionHeader title="최신 활동" subtitle="퀘스트 승인·업적은 자동으로 기록됩니다" />
        {posts.length === 0 ? (
          <EmptyState
            icon="📸"
            title="아직 피드가 비어 있습니다"
            description="첫 퀘스트를 완료하거나 라이딩 사진을 올리면 피드가 채워집니다."
            action={
              <Link href="/quests" className="btn-primary px-4 py-2 text-[12px]">
                퀘스트 보러 가기
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={{ ...post, comments: comments[post.id] ?? [] }}
                meId={profile?.id ?? ''}
                meRole={profile?.role ?? 'member'}
                members={members}
                busy={busyId === post.id}
                onToggleLike={(target, liked) => void toggleLike(target, liked)}
                onAddComment={addComment}
                onDeleteComment={(target, comment) => void deleteComment(target, comment)}
                onDeletePost={(target) => void deletePost(target)}
                onReport={setReportTarget}
              />
            ))}
            {hasMore ? (
              <button type="button" className="btn-ghost w-full text-[12px]" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? '불러오는 중…' : '이전 활동 더 보기'}
              </button>
            ) : null}
          </div>
        )}
      </section>

      <ReportModal
        open={Boolean(reportTarget)}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />
    </div>
  );
}
