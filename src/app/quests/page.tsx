'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { EmptyState, ProgressBar, ScreenLoader, SectionHeader } from '@/components/ui';
import { QuestCard } from '@/components/QuestCard';
import { getSupabase, readableError } from '@/lib/supabase';
import { QUEST_THEMES, type Quest, type QuestType, type Season, type Submission } from '@/lib/types';
import { questPlace } from '@/lib/place';
import { distanceToQuest, timeAgoLabel } from '@/lib/geo';
import { THEME_ICON, questIconSrc, themeColor, withAlpha } from '@/lib/questIcon';
import { useGeo } from '@/components/GeoProvider';
import { useFavorites } from '@/components/FavoritesProvider';
import { useMotoRoutes, type MotoRoutePoint } from '@/lib/motoRoute';
import { percent } from '@/lib/utils';

type TypeFilter = 'all' | QuestType;
type StatusFilter = 'all' | 'todo' | 'pending' | 'approved' | 'rejected';
type SortKey = 'default' | 'near' | 'deadline' | 'points';

const TYPE_FILTERS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: '전체' },
  { value: 'visit', label: '방문 인증' },
  { value: 'special_photo', label: '특별 사진' },
  { value: 'cumulative', label: '누적 달성' },
  { value: 'completion', label: '완주 보너스' },
  { value: 'event', label: '이벤트' },
];

const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: '전체' },
  { value: 'todo', label: '미완료' },
  { value: 'pending', label: '검수중' },
  { value: 'approved', label: '완료' },
  { value: 'rejected', label: '반려' },
];

const STATUS_PRIORITY: Record<string, number> = {
  approved: 4,
  pending: 3,
  rejected: 2,
  revoked: 1,
};

export default function QuestsPage() {
  return (
    <RequireAuth>
      <QuestList />
    </RequireAuth>
  );
}

function QuestList() {
  const { profile } = useAuth();
  const { coords, request: requestLocation, status: geoStatus, updatedAt, refreshing, refresh } = useGeo();
  const { ids: favoriteIds, set: favoriteSet, count: favoriteCount } = useFavorites();
  const [quests, setQuests] = useState<Quest[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [season, setSeason] = useState<Season | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [themeFilter, setThemeFilter] = useState<string>('all');
  const [subRegionFilter, setSubRegionFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<SortKey>('default');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    if (!profile) return;
    try {
      const supabase = getSupabase();
      const [seasonRes, questsRes, subsRes] = await Promise.all([
        supabase.from('seasons').select('*').eq('is_current', true).maybeSingle(),
        supabase
          .from('quests')
          .select('*, stamp:stamps(*)')
          .eq('is_public', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('submissions')
          .select(
            'id, quest_id, status, reject_reason, created_at, reviewed_by, reviewed_at, revoked_by, revoked_at, reviewer:profiles!submissions_reviewed_by_fkey(id, nickname, username), revoker:profiles!submissions_revoked_by_fkey(id, nickname, username)'
          )
          .eq('user_id', profile.id)
          .order('created_at', { ascending: false }),
      ]);
      setSeason((seasonRes.data as Season | null) ?? null);
      setQuests((questsRes.data ?? []) as Quest[]);
      setSubmissions((subsRes.data ?? []) as unknown as Submission[]);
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

  /** 퀘스트별 대표 제출 상태 — 승인 > 검수중 > 반려 > 취소 순으로 우선 */
  const progressByQuest = useMemo(() => {
    const map = new Map<string, Submission>();
    for (const submission of submissions) {
      const previous = map.get(submission.quest_id);
      if (!previous) {
        map.set(submission.quest_id, submission);
        continue;
      }
      const nextScore = STATUS_PRIORITY[submission.status] ?? 0;
      const prevScore = STATUS_PRIORITY[previous.status] ?? 0;
      if (nextScore > prevScore) map.set(submission.quest_id, submission);
    }
    return map;
  }, [submissions]);

  const statusOf = useCallback(
    (questId: string) => progressByQuest.get(questId)?.status ?? 'none',
    [progressByQuest]
  );

  const counts = useMemo(() => {
    let todo = 0;
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const quest of quests) {
      const status = statusOf(quest.id);
      if (status === 'approved') approved += 1;
      else todo += 1;
      if (status === 'pending') pending += 1;
      if (status === 'rejected') rejected += 1;
    }
    return { todo, pending, approved, rejected };
  }, [quests, statusOf]);

  const normalizedQuery = query.trim().toLowerCase();

  const matchesSearch = useCallback(
    (quest: Quest) => {
      if (!normalizedQuery) return true;
      const place = questPlace(quest)?.name ?? '';
      const haystack = [quest.title, quest.description ?? '', quest.stamp?.name ?? '', place]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    },
    [normalizedQuery]
  );

  const matchesStatus = useCallback(
    (quest: Quest) => {
      const status = statusOf(quest.id);
      switch (statusFilter) {
        case 'todo':
          return status !== 'approved';
        case 'pending':
          return status === 'pending';
        case 'approved':
          return status === 'approved';
        case 'rejected':
          return status === 'rejected';
        default:
          return true;
      }
    },
    [statusFilter, statusOf]
  );

  /** 지역 · 테마 칩 (실제 등록된 값만 노출) */
  const regions = useMemo(() => {
    const counter = new Map<string, number>();
    for (const quest of quests) {
      if (!quest.region) continue;
      counter.set(quest.region, (counter.get(quest.region) ?? 0) + 1);
    }
    return [...counter.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
  }, [quests]);

  const subRegions = useMemo(() => {
    if (regionFilter === 'all') return [] as Array<[string, number]>;
    const counter = new Map<string, number>();
    for (const quest of quests) {
      if (quest.region !== regionFilter || !quest.sub_region) continue;
      counter.set(quest.sub_region, (counter.get(quest.sub_region) ?? 0) + 1);
    }
    return [...counter.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko'));
  }, [quests, regionFilter]);

  const themes = useMemo(() => {
    const counter = new Map<string, number>();
    for (const quest of quests) {
      if (!quest.theme) continue;
      counter.set(quest.theme, (counter.get(quest.theme) ?? 0) + 1);
    }
    return QUEST_THEMES.filter((theme) => counter.has(theme)).map((theme) => [theme, counter.get(theme) ?? 0] as const);
  }, [quests]);

  const filteredBase = useMemo(() => {
    return quests.filter(
      (quest) =>
        (typeFilter === 'all' || quest.type === typeFilter) &&
        (regionFilter === 'all' || quest.region === regionFilter) &&
        (subRegionFilter === 'all' || quest.sub_region === subRegionFilter) &&
        (themeFilter === 'all' || quest.theme === themeFilter) &&
        (!favoriteOnly || favoriteSet.has(quest.id)) &&
        matchesSearch(quest) &&
        matchesStatus(quest)
    );
  }, [
    quests,
    typeFilter,
    regionFilter,
    subRegionFilter,
    themeFilter,
    favoriteOnly,
    favoriteSet,
    matchesSearch,
    matchesStatus,
  ]);

  /** v1.4.0 · 화면이 열려 있는 동안만 쓰는 도로거리(메모리) — 30곳 초과 시 가까운 30곳 + 즐겨찾기 */
  const { routes: motoRoutes } = useMotoRoutes({
    origin: coords,
    quests: filteredBase,
    favoriteIds,
    enabled: Boolean(coords),
  });

  /** 정렬 — 도로거리 응답이 있으면 도로거리 기준 */
  const filtered = useMemo(() => {
    const list = filteredBase;
    const kmOf = (quest: Quest): number | null => {
      const route = motoRoutes[quest.id];
      if (route) return route.distanceM / 1000;
      return distanceToQuest(coords, quest);
    };
    if (sortKey === 'near') {
      return [...list].sort((a, b) => {
        const da = kmOf(a);
        const db = kmOf(b);
        if (da === null && db === null) return a.sort_order - b.sort_order;
        if (da === null) return 1;
        if (db === null) return -1;
        return da - db || a.sort_order - b.sort_order;
      });
    }
    if (sortKey === 'points') {
      return [...list].sort((a, b) => b.points - a.points || a.sort_order - b.sort_order);
    }
    if (sortKey === 'deadline') {
      return [...list].sort((a, b) => {
        const aTime = a.ends_at ? new Date(a.ends_at).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = b.ends_at ? new Date(b.ends_at).getTime() : Number.MAX_SAFE_INTEGER;
        return aTime - bTime || a.sort_order - b.sort_order;
      });
    }
    return list;
  }, [filteredBase, motoRoutes, coords, sortKey]);

  /** 필터와 무관한 내 시즌 진행률 */
  const seasonProgress = useMemo(() => {
    const active = quests.filter((q) => q.status === 'active');
    const done = active.filter((q) => statusOf(q.id) === 'approved').length;
    return { done, total: active.length, value: percent(done, active.length) };
  }, [quests, statusOf]);

  const groups = useMemo(() => {
    const active = filtered.filter((q) => q.status === 'active');
    const upcoming = filtered.filter((q) => q.status === 'upcoming');
    const ended = filtered.filter((q) => q.status === 'completed' || q.status === 'ended');
    return { active, upcoming, ended };
  }, [filtered]);

  const isFiltering =
    Boolean(normalizedQuery) ||
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    regionFilter !== 'all' ||
    themeFilter !== 'all' ||
    subRegionFilter !== 'all' ||
    favoriteOnly;
  const resetFilters = () => {
    setQuery('');
    setStatusFilter('all');
    setTypeFilter('all');
    setRegionFilter('all');
    setThemeFilter('all');
    setSubRegionFilter('all');
    setSortKey('default');
    setFavoriteOnly(false);
  };

  const handleRefreshLocation = async () => {
    const ok = await refresh();
    setLocationError(ok ? null : '위치를 못 받았어요 · 권한·GPS를 확인해 주세요');
    if (!ok) window.setTimeout(() => setLocationError(null), 4000);
  };

  if (loading) return <ScreenLoader label="퀘스트 불러오는 중…" />;

  return (
    <div className="animate-fade-up space-y-5">
      <header>
        <p className="text-[11px] font-bold tracking-[0.2em] text-ember-500/90">QUESTS</p>
        <h1 className="mt-1 text-xl font-extrabold tracking-tight text-white">퀘스트</h1>
        <p className="mt-1 text-[12px] text-steel">
          {season ? season.title : '진행 중인 시즌이 없습니다'} · 사진 한 장으로 포인트와 스탬프를 획득하세요
        </p>
      </header>

      {error ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-200">
          {error}
        </div>
      ) : null}

      <section className="card-pad">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[12.5px] font-bold text-white">내 시즌 진행률</p>
            <p className="mt-0.5 text-[11px] text-steel">
              진행 중 퀘스트 {seasonProgress.done}/{seasonProgress.total} 완료
            </p>
          </div>
          <span className="text-xl font-extrabold text-ember-400">{seasonProgress.value}%</span>
        </div>
        <ProgressBar value={seasonProgress.value} className="mt-3" />

        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {[
            { label: '미완료', value: counts.todo, tone: 'text-white' },
            { label: '검수중', value: counts.pending, tone: 'text-sky-300' },
            { label: '완료', value: counts.approved, tone: 'text-emerald-300' },
            { label: '반려', value: counts.rejected, tone: 'text-rose-300' },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-2 py-1.5 text-center">
              <p className="text-[9.5px] font-semibold text-steel">{item.label}</p>
              <p className={`text-[14px] font-extrabold ${item.tone}`}>{item.value}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 반려 퀘스트 빠른 확인 */}
      {counts.rejected > 0 ? (
        <button
          type="button"
          onClick={() => {
            setStatusFilter('rejected');
            setTypeFilter('all');
            setQuery('');
          }}
          className="flex w-full items-center justify-between gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/[0.09] px-4 py-3 text-left transition active:scale-[0.99]"
        >
          <div className="min-w-0">
            <p className="text-[12.5px] font-extrabold text-rose-100">반려된 인증 {counts.rejected}건</p>
            <p className="mt-0.5 text-[10.5px] text-rose-200/80">사유를 확인하고 사진만 바꿔 다시 제출하세요</p>
          </div>
          <span className="shrink-0 rounded-lg bg-rose-500 px-2.5 py-1.5 text-[10.5px] font-extrabold text-white">
            모아 보기
          </span>
        </button>
      ) : null}

      {/* 검색 */}
      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] text-steel">🔍</span>
        <input
          className="input pl-9 pr-10 text-[13px]"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="퀘스트명 · 장소 · 설명 검색"
          aria-label="퀘스트 검색"
          maxLength={40}
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-[11px] text-steel hover:text-white"
            aria-label="검색어 지우기"
          >
            ✕
          </button>
        ) : null}
      </div>

      {/* 상태 필터 */}
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {STATUS_FILTERS.map((item) => {
          const active = statusFilter === item.value;
          const isRejected = item.value === 'rejected';
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setStatusFilter(item.value)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
                active
                  ? isRejected
                    ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
                    : 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                  : isRejected && counts.rejected > 0
                    ? 'border-rose-500/30 bg-rose-500/[0.06] text-rose-300'
                    : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
              }`}
            >
              {item.label}
              {item.value === 'pending' && counts.pending > 0 ? ` ${counts.pending}` : null}
              {item.value === 'rejected' && counts.rejected > 0 ? ` ${counts.rejected}` : null}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setFavoriteOnly((prev) => !prev)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
            favoriteOnly
              ? 'border-amber-300/50 bg-amber-300/15 text-amber-200'
              : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
          }`}
          aria-pressed={favoriteOnly}
        >
          ⭐ 즐겨찾기{favoriteCount > 0 ? ` (${favoriteCount})` : ''}
        </button>
      </div>

      {/* 지역 · 테마 필터 (v1.2.0) */}
      {regions.length > 0 ? (
        <div className="space-y-1.5">
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            <button
              type="button"
              onClick={() => {
                setRegionFilter('all');
                setSubRegionFilter('all');
              }}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
                regionFilter === 'all'
                  ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                  : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
              }`}
            >
              전체 지역
            </button>
            {regions.map(([region, count]) => (
              <button
                key={region}
                type="button"
                onClick={() => {
                  setRegionFilter(regionFilter === region ? 'all' : region);
                  setSubRegionFilter('all');
                }}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
                  regionFilter === region
                    ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                    : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                }`}
              >
                {region} <span className="text-[9.5px] font-semibold opacity-70">{count}</span>
              </button>
            ))}
          </div>

          {subRegions.length > 0 ? (
            <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
              <button
                type="button"
                onClick={() => setSubRegionFilter('all')}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[10.5px] font-bold transition ${
                  subRegionFilter === 'all'
                    ? 'border-white/25 bg-white/[0.08] text-white'
                    : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                }`}
              >
                {regionFilter} 전체
              </button>
              {subRegions.map(([name, count]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSubRegionFilter(subRegionFilter === name ? 'all' : name)}
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-[10.5px] font-bold transition ${
                    subRegionFilter === name
                      ? 'border-white/25 bg-white/[0.08] text-white'
                      : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                  }`}
                >
                  {name} <span className="text-[9px] font-semibold opacity-70">{count}</span>
                </button>
              ))}
            </div>
          ) : null}

          {themes.length > 0 ? (
            <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
              <button
                type="button"
                onClick={() => setThemeFilter('all')}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[10.5px] font-bold transition ${
                  themeFilter === 'all'
                    ? 'border-emerald-400/40 bg-emerald-400/12 text-emerald-200'
                    : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                }`}
              >
                전체 테마
              </button>
              {themes.map(([theme, count]) => {
                const color = themeColor(theme);
                const selected = themeFilter === theme;
                return (
                  <button
                    key={theme}
                    type="button"
                    onClick={() => setThemeFilter(themeFilter === theme ? 'all' : theme)}
                    className="flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10.5px] font-bold transition"
                    style={
                      selected
                        ? { borderColor: withAlpha(color, 0.55), backgroundColor: withAlpha(color, 0.16), color }
                        : { borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.02)', color: '#8B93A1' }
                    }
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={questIconSrc(THEME_ICON[theme] ?? 'peak')}
                      alt=""
                      width={16}
                      height={16}
                      style={{ width: 16, height: 16 }}
                      className="object-contain"
                      draggable={false}
                    />
                    {theme} <span className="text-[9px] font-semibold opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 유형 필터 + 정렬 */}
      <div className="space-y-2">
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
          {TYPE_FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setTypeFilter(item.value)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
                typeFilter === item.value
                  ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                  : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] text-steel">
            {isFiltering ? `검색 결과 ${filtered.length}개` : `전체 ${quests.length}개`}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRefreshLocation()}
              disabled={refreshing}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 text-[10.5px] font-bold text-white/70 transition hover:border-ember-500/30 hover:text-white disabled:opacity-60"
              title="캐시를 무시하고 현재 위치를 다시 받습니다 (고정밀 1회)"
            >
              <span className={refreshing ? 'inline-block animate-spin' : ''}>🔄</span>
              {refreshing ? '확인 중' : '위치 새로고침'}
            </button>
            <select
              value={sortKey}
              onChange={(event) => setSortKey(event.target.value as SortKey)}
              className="rounded-lg border border-white/10 bg-charcoal-950/60 px-2 py-1.5 text-[11px] font-semibold text-white/80 outline-none"
              aria-label="퀘스트 정렬"
            >
              <option value="default">기본 순서</option>
              <option value="near">📍 가까운 순</option>
              <option value="deadline">마감 임박순</option>
              <option value="points">포인트 높은순</option>
            </select>
          </div>
        </div>

        {coords ? (
          <p className="text-right text-[10px] text-steel/80">
            {timeAgoLabel(updatedAt)}
            {motoRoutes && Object.keys(motoRoutes).length > 0
              ? ' · 🏍️ 이륜차 도로거리(고속도로·자동차전용도로 제외)'
              : ' · 📍 직선거리 기준'}
          </p>
        ) : null}
        {locationError ? (
          <p className="text-right text-[10px] font-semibold text-rose-300">{locationError}</p>
        ) : null}

        {sortKey === 'near' && !coords ? (
          <button
            type="button"
            onClick={requestLocation}
            className="w-full rounded-lg border border-ember-500/20 bg-ember-500/[0.06] px-3 py-2 text-left text-[10.5px] leading-relaxed text-ember-200/90"
          >
            {geoStatus === 'denied' || geoStatus === 'unavailable'
              ? '📍 위치 권한이 꺼져 있어 거리를 표시할 수 없습니다 — 눌러서 다시 허용해 주세요'
              : '📍 내 위치를 확인하는 중…'}
          </button>
        ) : null}
      </div>

      <Group title="진행 중" subtitle="지금 바로 참여할 수 있어요" quests={groups.active} progressByQuest={progressByQuest} motoRoutes={motoRoutes} />
      <Group title="오픈 예정" subtitle="곧 열리는 퀘스트" quests={groups.upcoming} progressByQuest={progressByQuest} motoRoutes={motoRoutes} />
      <Group title="지난 퀘스트" subtitle="종료된 퀘스트" quests={groups.ended} progressByQuest={progressByQuest} motoRoutes={motoRoutes} muted />

      {filtered.length === 0 ? (
        <EmptyState
          icon="🔍"
          title="조건에 맞는 퀘스트가 없습니다"
          description={
            normalizedQuery
              ? `'${query.trim()}' 로는 찾지 못했습니다. 장소 이름이나 다른 검색어로 시도해 보세요.`
              : '다른 상태·유형을 선택해 보세요.'
          }
          action={
            isFiltering ? (
              <button type="button" className="btn-ghost px-4 py-2 text-[12px]" onClick={resetFilters}>
                필터 초기화
              </button>
            ) : null
          }
        />
      ) : null}
    </div>
  );
}

function Group({
  title,
  subtitle,
  quests,
  progressByQuest,
  motoRoutes,
  muted = false,
}: {
  title: string;
  subtitle: string;
  quests: Quest[];
  progressByQuest: Map<string, Submission>;
  motoRoutes: Record<string, MotoRoutePoint>;
  muted?: boolean;
}) {
  if (quests.length === 0) return null;
  return (
    <section>
      <SectionHeader title={title} subtitle={subtitle} />
      <div className="space-y-2">
        {quests.map((quest) => (
          <QuestCard
            key={quest.id}
            quest={quest}
            submission={progressByQuest.get(quest.id)}
            muted={muted}
            motoKm={motoRoutes[quest.id] ? motoRoutes[quest.id].distanceM / 1000 : null}
          />
        ))}
      </div>
    </section>
  );
}
