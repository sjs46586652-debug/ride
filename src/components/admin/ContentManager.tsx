'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Alert, Badge, EmptyState, SectionHeader } from '@/components/ui';
import { PlusIcon } from '@/components/icons';
import { QuestIcon } from '@/components/QuestIcon';
import { getSupabase, readableError } from '@/lib/supabase';
import { QUEST_ICON_KEYS, QUEST_ICON_LABEL, questIconSrc } from '@/lib/questIcon';
import {
  QUEST_REGIONS,
  QUEST_STATUS_LABEL,
  QUEST_THEMES,
  QUEST_TYPE_LABEL,
  type Notice,
  type Quest,
  type QuestStatus,
  type QuestType,
  type Season,
  type Stamp,
} from '@/lib/types';
import { formatDate, formatDateTime, formatPoints } from '@/lib/utils';
import {
  addDaysToDateInput,
  addMonthsToDateInput,
  isValidDateInput,
  kstDateInput,
  kstDayEndIso,
  kstDayStartIso,
  kstTodayInput,
  periodRangeLabel,
  previewQuestStatus,
} from '@/lib/questPeriod';

type Panel = 'seasons' | 'stamps' | 'quests' | 'notices';

const PANELS: Array<{ id: Panel; label: string }> = [
  { id: 'quests', label: '퀘스트' },
  { id: 'seasons', label: '시즌' },
  { id: 'stamps', label: '스탬프' },
  { id: 'notices', label: '공지' },
];

const QUEST_TYPES: QuestType[] = ['visit', 'special_photo', 'completion', 'cumulative', 'event'];
const QUEST_STATUSES: QuestStatus[] = ['upcoming', 'active', 'completed', 'ended'];

export function ContentManager() {
  const { profile } = useAuth();
  const [panel, setPanel] = useState<Panel>('quests');
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [stamps, setStamps] = useState<Stamp[]>([]);
  const [quests, setQuests] = useState<Quest[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const [seasonRes, stampRes, questRes, noticeRes] = await Promise.all([
        supabase.from('seasons').select('*').order('start_date', { ascending: false }),
        supabase.from('stamps').select('*').order('sort_order', { ascending: true }),
        supabase.from('quests').select('*, stamp:stamps(*)').order('sort_order', { ascending: true }),
        supabase.from('notices').select('*').order('created_at', { ascending: false }).limit(50),
      ]);
      setSeasons((seasonRes.data ?? []) as Season[]);
      setStamps((stampRes.data ?? []) as Stamp[]);
      setQuests((questRes.data ?? []) as Quest[]);
      setNotices((noticeRes.data ?? []) as Notice[]);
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

  const start = () => {
    setError(null);
    setNotice(null);
    setBusy(true);
  };
  const finish = async (message: string) => {
    setNotice(message);
    await load();
    setBusy(false);
  };
  const fail = (err: unknown) => {
    setError(readableError(err));
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {PANELS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPanel(item.id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
              panel === item.id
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
      ) : panel === 'quests' ? (
        <QuestPanel
          quests={quests}
          seasons={seasons}
          stamps={stamps}
          busy={busy}
          start={start}
          finish={finish}
          fail={fail}
          reload={load}
          createdBy={profile?.id ?? null}
        />
      ) : panel === 'seasons' ? (
        <SeasonPanel
          seasons={seasons}
          busy={busy}
          start={start}
          finish={finish}
          fail={fail}
          reload={load}
          createdBy={profile?.id ?? null}
        />
      ) : panel === 'stamps' ? (
        <StampPanel seasons={seasons} stamps={stamps} busy={busy} start={start} finish={finish} fail={fail} reload={load} />
      ) : (
        <NoticePanel
          notices={notices}
          busy={busy}
          start={start}
          finish={finish}
          fail={fail}
          reload={load}
          authorId={profile?.id ?? null}
        />
      )}
    </div>
  );
}

// ── 공통 ─────────────────────────────────────────────────────
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {hint ? <p className="mt-1 text-[10px] text-steel">{hint}</p> : null}
    </div>
  );
}

interface PanelProps {
  busy: boolean;
  start: () => void;
  finish: (message: string) => Promise<void>;
  fail: (err: unknown) => void;
  reload: () => Promise<void>;
}

function DeleteButton({ onClick, label = '삭제' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20"
    >
      {label}
    </button>
  );
}

// ── 시즌 ─────────────────────────────────────────────────────
function SeasonPanel({
  seasons,
  busy,
  start,
  finish,
  fail,
  reload,
  createdBy,
}: PanelProps & { seasons: Season[]; createdBy: string | null }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isCurrent, setIsCurrent] = useState(true);

  const create = async () => {
    if (!title.trim() || !startDate || !endDate) {
      fail(new Error('시즌명과 기간을 입력해 주세요.'));
      return;
    }
    if (new Date(endDate) < new Date(startDate)) {
      fail(new Error('종료일이 시작일보다 빠릅니다.'));
      return;
    }
    start();
    try {
      const supabase = getSupabase();
      const { data, error: insertError } = await supabase
        .from('seasons')
        .insert({
          title: title.trim(),
          description: description.trim() || null,
          start_date: startDate,
          end_date: endDate,
          is_current: false,
          created_by: createdBy,
        })
        .select('id')
        .single();
      if (insertError) throw insertError;

      if (isCurrent && data?.id) {
        await supabase.from('seasons').update({ is_current: false }).neq('id', data.id).eq('is_current', true);
        const { error: currentError } = await supabase
          .from('seasons')
          .update({ is_current: true })
          .eq('id', data.id);
        if (currentError) throw currentError;
      }

      setTitle('');
      setDescription('');
      setStartDate('');
      setEndDate('');
      await finish('시즌을 만들었습니다.');
    } catch (err) {
      fail(err);
    }
  };

  const setCurrent = async (season: Season) => {
    if (!window.confirm(`"${season.title}" 을(를) 현재 시즌으로 지정할까요?`)) return;
    start();
    try {
      const supabase = getSupabase();
      await supabase.from('seasons').update({ is_current: false }).eq('is_current', true);
      const { error: updateError } = await supabase.from('seasons').update({ is_current: true }).eq('id', season.id);
      if (updateError) throw updateError;
      await finish('현재 시즌을 변경했습니다.');
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (season: Season) => {
    if (!window.confirm(`"${season.title}" 시즌을 삭제할까요? 연결된 퀘스트는 시즌 없음으로 남습니다.`)) return;
    start();
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('seasons').delete().eq('id', season.id);
      if (deleteError) throw deleteError;
      await finish('시즌을 삭제했습니다.');
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div className="space-y-4">
      <section className="card-pad space-y-3">
        <SectionHeader title="새 시즌 만들기" subtitle="기간과 이름을 정해 주세요" />
        <Field label="시즌명">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="2027 스프링 라이딩" />
        </Field>
        <Field label="설명">
          <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="시즌 소개 문구" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="시작일">
            <input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="종료일">
            <input type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-[12px] text-white/80">
          <input
            type="checkbox"
            checked={isCurrent}
            onChange={(e) => setIsCurrent(e.target.checked)}
            className="h-4 w-4 rounded border-white/20 bg-charcoal-950 accent-ember-500"
          />
          만든 즉시 현재 시즌으로 지정
        </label>
        <button type="button" className="btn-primary w-full" onClick={() => void create()} disabled={busy}>
          <PlusIcon className="h-4 w-4" /> 시즌 만들기
        </button>
      </section>

      <section>
        <SectionHeader title="시즌 목록" subtitle={`${seasons.length}개`} />
        {seasons.length === 0 ? (
          <EmptyState icon="📅" title="시즌이 없습니다" description="첫 시즌을 만들어 퀘스트를 연결하세요." />
        ) : (
          <div className="space-y-2">
            {seasons.map((season) => (
              <div key={season.id} className="card flex items-center gap-3 p-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-[12.5px] font-bold text-white">{season.title}</p>
                    {season.is_current ? <Badge tone="ember">현재</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-steel">
                    {formatDate(season.start_date)} ~ {formatDate(season.end_date)}
                  </p>
                </div>
                {!season.is_current ? (
                  <button
                    type="button"
                    onClick={() => void setCurrent(season)}
                    className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-bold text-white/80 hover:bg-white/[0.07]"
                  >
                    현재로
                  </button>
                ) : null}
                <DeleteButton onClick={() => void remove(season)} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// ── 스탬프 ───────────────────────────────────────────────────
function StampPanel({
  seasons,
  stamps,
  busy,
  start,
  finish,
  fail,
  reload,
}: PanelProps & { seasons: Season[]; stamps: Stamp[] }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🏍️');
  const [rarity, setRarity] = useState<Stamp['rarity']>('common');
  const [seasonId, setSeasonId] = useState('');
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState('0');

  const create = async () => {
    if (!code.trim() || !name.trim()) {
      fail(new Error('스탬프 코드와 이름을 입력해 주세요.'));
      return;
    }
    start();
    try {
      const supabase = getSupabase();
      const { error: insertError } = await supabase.from('stamps').insert({
        code: code.trim().toLowerCase().replace(/\s+/g, '_'),
        name: name.trim(),
        description: description.trim() || null,
        icon: icon.trim() || '🏍️',
        rarity,
        season_id: seasonId || null,
        sort_order: Number(sortOrder) || 0,
      });
      if (insertError) throw insertError;
      setCode('');
      setName('');
      setDescription('');
      await finish('스탬프를 만들었습니다.');
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (stamp: Stamp) => {
    if (!window.confirm(`"${stamp.name}" 스탬프를 삭제할까요?`)) return;
    start();
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('stamps').delete().eq('id', stamp.id);
      if (deleteError) throw deleteError;
      await finish('스탬프를 삭제했습니다.');
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div className="space-y-4">
      <section className="card-pad space-y-3">
        <SectionHeader title="새 스탬프" subtitle="도감에 표시될 배지" />
        <div className="grid grid-cols-2 gap-2">
          <Field label="코드 (영문)">
            <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="stamp_haeundae" />
          </Field>
          <Field label="아이콘 (이모지)">
            <input className="input" value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={4} />
          </Field>
        </div>
        <Field label="이름">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="해운대 해변" />
        </Field>
        <Field label="설명">
          <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="인증 방법 안내" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="희귀도">
            <select className="input" value={rarity} onChange={(e) => setRarity(e.target.value as Stamp['rarity'])}>
              <option value="common">일반</option>
              <option value="rare">레어</option>
              <option value="epic">에픽</option>
              <option value="legendary">레전드</option>
            </select>
          </Field>
          <Field label="정렬 순서">
            <input type="number" className="input" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </Field>
        </div>
        <Field label="시즌">
          <select className="input" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
            <option value="">시즌 없음 (전체)</option>
            {seasons.map((season) => (
              <option key={season.id} value={season.id}>
                {season.title}
              </option>
            ))}
          </select>
        </Field>
        <button type="button" className="btn-primary w-full" onClick={() => void create()} disabled={busy}>
          <PlusIcon className="h-4 w-4" /> 스탬프 만들기
        </button>
      </section>

      <section>
        <SectionHeader title="스탬프 목록" subtitle={`${stamps.length}종`} />
        <div className="grid grid-cols-2 gap-2">
          {stamps.map((stamp) => (
            <div key={stamp.id} className="card flex items-center gap-2 p-3">
              <span className="text-xl">{stamp.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-bold text-white">{stamp.name}</p>
                <p className="truncate text-[9.5px] text-steel">{stamp.code}</p>
              </div>
              <button
                type="button"
                onClick={() => void remove(stamp)}
                className="text-[10px] font-bold text-rose-300/80 hover:text-rose-200"
              >
                삭제
              </button>
            </div>
          ))}
        </div>
        {stamps.length === 0 ? <EmptyState icon="🎫" title="스탬프가 없습니다" /> : null}
      </section>
    </div>
  );
}

// ── 퀘스트 ───────────────────────────────────────────────────
function QuestPanel({
  quests,
  seasons,
  stamps,
  busy,
  start,
  finish,
  fail,
  reload,
  createdBy,
}: PanelProps & { quests: Quest[]; seasons: Season[]; stamps: Stamp[]; createdBy: string | null }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<QuestType>('visit');
  const [status, setStatus] = useState<QuestStatus>('active');
  const [points, setPoints] = useState('100');
  const [stampId, setStampId] = useState('');
  const [seasonId, setSeasonId] = useState('');
  const [maxSubmissions, setMaxSubmissions] = useState('1');
  const [targetCount, setTargetCount] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [isPublic, setIsPublic] = useState(true);
  const [region, setRegion] = useState('');
  const [subRegion, setSubRegion] = useState('');
  const [theme, setTheme] = useState('');
  const [iconKey, setIconKey] = useState('');
  const [locationName, setLocationName] = useState('');
  const [editPoints, setEditPoints] = useState<Record<string, string>>({});
  const [periodOpen, setPeriodOpen] = useState<Record<string, boolean>>({});
  const [periodDraft, setPeriodDraft] = useState<
    Record<string, { starts: string; ends: string; sync: boolean }>
  >({});
  const [cardNotice, setCardNotice] = useState<
    Record<string, { tone: 'success' | 'error' | 'info'; text: string }>
  >({});
  const [pointBusy, setPointBusy] = useState<string | null>(null);

  const setNoticeFor = (questId: string, tone: 'success' | 'error' | 'info', text: string) => {
    setCardNotice((prev) => ({ ...prev, [questId]: { tone, text } }));
  };

  const changePoints = async (quest: Quest) => {
    const raw = (editPoints[quest.id] ?? '').trim();
    if (!raw) {
      setNoticeFor(quest.id, 'info', `바꿀 점수를 입력해 주세요. 지금은 ${quest.points}P입니다.`);
      return;
    }
    if (!/^\d+$/.test(raw)) {
      setNoticeFor(quest.id, 'error', '점수는 0 이상의 숫자로 입력해 주세요.');
      return;
    }
    const nextPoints = Number(raw);
    if (nextPoints > 100000) {
      setNoticeFor(quest.id, 'error', '점수는 100,000P 이하로 입력해 주세요.');
      return;
    }
    if (nextPoints === quest.points) {
      setNoticeFor(quest.id, 'info', `이미 ${quest.points}P입니다 — 다른 점수를 입력한 뒤 눌러 주세요.`);
      return;
    }

    start();
    setPointBusy(quest.id);
    setCardNotice((prev) => {
      const next = { ...prev };
      delete next[quest.id];
      return next;
    });
    try {
      const supabase = getSupabase();
      const { data, error: rpcError } = await supabase.rpc('update_quest_points', {
        p_quest_id: quest.id,
        p_new_points: nextPoints,
        p_reason: '관리자 콘텐츠 관리에서 점수 수정',
      });
      if (rpcError) throw rpcError;
      const result = data as { changed?: boolean; old_points?: number; new_points?: number; members?: number; total_applied?: number } | null;
      setEditPoints((prev) => ({ ...prev, [quest.id]: '' }));
      if (result?.changed === false) {
        setNoticeFor(quest.id, 'info', `이미 ${quest.points}P입니다 — 점수가 같아 바뀐 것이 없습니다.`);
        await finish('점수가 같아 변경하지 않았습니다.');
        return;
      }
      setNoticeFor(
        quest.id,
        'success',
        `✓ ${result?.old_points ?? quest.points}P → ${result?.new_points ?? nextPoints}P · 승인 회원 ${result?.members ?? 0}명 포인트 ${result?.total_applied ?? 0}P 조정`
      );
      await finish(`"${quest.title}" 점수를 ${result?.old_points ?? quest.points}P → ${result?.new_points ?? nextPoints}P 로 변경했습니다.`);
    } catch (err) {
      setNoticeFor(quest.id, 'error', `점수 변경 실패 · ${readableError(err)}`);
      fail(err);
    } finally {
      setPointBusy(null);
    }
  };

  const openPeriod = (quest: Quest, force?: boolean) => {
    const willOpen = force ?? !periodOpen[quest.id];
    setPeriodOpen((prev) => ({ ...prev, [quest.id]: willOpen }));
    if (willOpen) {
      setPeriodDraft((prev) => ({
        ...prev,
        [quest.id]: {
          starts: kstDateInput(quest.starts_at),
          ends: kstDateInput(quest.ends_at),
          sync: true,
        },
      }));
    }
  };

  const patchPeriodDraft = (id: string, patch: Partial<{ starts: string; ends: string; sync: boolean }>) => {
    setPeriodDraft((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? { starts: '', ends: '', sync: true }), ...patch },
    }));
    setCardNotice((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const applyPeriod = async (quest: Quest) => {
    const draft = periodDraft[quest.id] ?? {
      starts: kstDateInput(quest.starts_at),
      ends: kstDateInput(quest.ends_at),
      sync: true,
    };
    if (draft.starts && !isValidDateInput(draft.starts)) {
      setNoticeFor(quest.id, 'error', '시작일을 YYYY-MM-DD 형식으로 입력해 주세요.');
      return;
    }
    if (draft.ends && !isValidDateInput(draft.ends)) {
      setNoticeFor(quest.id, 'error', '종료일을 YYYY-MM-DD 형식으로 입력해 주세요.');
      return;
    }
    const startsIso = draft.starts ? kstDayStartIso(draft.starts) : null;
    const endsIso = draft.ends ? kstDayEndIso(draft.ends) : null;
    if (startsIso && endsIso && new Date(endsIso) <= new Date(startsIso)) {
      setNoticeFor(quest.id, 'error', '종료일이 시작일보다 빠릅니다. 기간을 다시 확인해 주세요.');
      return;
    }
    const samePeriod =
      periodRangeLabel(startsIso, endsIso) === periodRangeLabel(quest.starts_at, quest.ends_at) &&
      (!draft.sync || previewQuestStatus(startsIso, endsIso) === quest.status);
    if (samePeriod) {
      setNoticeFor(quest.id, 'info', '기간이 그대로입니다 — 날짜를 먼저 바꾼 뒤 저장해 주세요.');
      return;
    }

    start();
    try {
      const supabase = getSupabase();
      const { data, error: rpcError } = await supabase.rpc('update_quest_period', {
        p_quest_id: quest.id,
        p_starts_at: startsIso,
        p_ends_at: endsIso,
        p_reason: '관리자 콘텐츠 관리에서 미션 기간 수정',
        p_sync_status: draft.sync,
      });
      if (rpcError) throw rpcError;
      const result = data as
        | { changed?: boolean; status_old?: QuestStatus; status_new?: QuestStatus }
        | null;
      if (result?.changed === false && result.status_new === result.status_old) {
        setNoticeFor(quest.id, 'info', '기간이 그대로입니다 — 바뀐 내용이 없습니다.');
        await finish('기간이 같아 변경하지 않았습니다.');
        return;
      }
      const periodText = `${draft.starts ? formatDate(startsIso) : '제한 없음'} ~ ${
        draft.ends ? formatDate(endsIso) : '마감 없음'
      }`;
      const statusText =
        result?.status_new && result.status_new !== result.status_old
          ? ` · 상태 ${QUEST_STATUS_LABEL[result.status_old as QuestStatus]} → ${QUEST_STATUS_LABEL[result.status_new]}`
          : '';
      setPeriodOpen((prev) => ({ ...prev, [quest.id]: false }));
      setNoticeFor(quest.id, 'success', `✓ 기간 ${periodText}${statusText}`);
      await finish(`"${quest.title}" 기간을 ${periodText}(으)로 바꿨습니다${statusText}.`);
    } catch (err) {
      setNoticeFor(quest.id, 'error', `기간 변경 실패 · ${readableError(err)}`);
      fail(err);
    }
  };

  const create = async () => {
    if (!title.trim()) {
      fail(new Error('퀘스트 제목을 입력해 주세요.'));
      return;
    }
    start();
    try {
      const supabase = getSupabase();
      const { error: insertError } = await supabase.from('quests').insert({
        title: title.trim(),
        description: description.trim() || null,
        type,
        status,
        points: Math.max(0, Number(points) || 0),
        stamp_id: stampId || null,
        season_id: seasonId || null,
        max_submissions: Math.max(1, Number(maxSubmissions) || 1),
        target_count: targetCount ? Math.max(1, Number(targetCount)) : null,
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        ends_at: endsAt ? new Date(endsAt).toISOString() : null,
        sort_order: Number(sortOrder) || 0,
        is_public: isPublic,
        region: region || null,
        sub_region: subRegion.trim() || null,
        theme: theme || null,
        icon_key: iconKey || null,
        location_name: locationName.trim() || null,
        created_by: createdBy,
      });
      if (insertError) throw insertError;
      setTitle('');
      setDescription('');
      setTargetCount('');
      setLocationName('');
      await finish('퀘스트를 만들었습니다.');
    } catch (err) {
      fail(err);
    }
  };

  const updateMeta = async (
    quest: Quest,
    patch: Partial<Pick<Quest, 'region' | 'sub_region' | 'theme' | 'icon_key' | 'location_name'>>
  ) => {
    start();
    try {
      const supabase = getSupabase();
      const { error: updateError } = await supabase.from('quests').update(patch).eq('id', quest.id);
      if (updateError) throw updateError;
      await finish(`"${quest.title}" 지역·테마·아이콘 정보를 저장했습니다.`);
    } catch (err) {
      fail(err);
    }
  };

  const editLocation = (quest: Quest) => {
    if (typeof window === 'undefined') return;
    const next = window.prompt(
      '지도에 표시할 장소를 "시군 + 장소명" 형태로 입력해 주세요.\n예: 양산시 통도사',
      quest.location_name ?? ''
    );
    if (next === null) return;
    void updateMeta(quest, { location_name: next.trim() || null });
  };

  const changeStatus = async (quest: Quest, next: QuestStatus) => {
    start();
    try {
      const supabase = getSupabase();
      const { error: updateError } = await supabase.from('quests').update({ status: next }).eq('id', quest.id);
      if (updateError) throw updateError;
      await finish(`"${quest.title}" 상태를 ${QUEST_STATUS_LABEL[next]}(으)로 변경했습니다.`);
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (quest: Quest) => {
    if (!window.confirm(`"${quest.title}" 퀘스트를 삭제할까요? 관련 제출물도 함께 삭제됩니다.`)) return;
    start();
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('quests').delete().eq('id', quest.id);
      if (deleteError) throw deleteError;
      await finish('퀘스트를 삭제했습니다.');
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div className="space-y-4">
      <section className="card-pad space-y-3">
        <SectionHeader title="새 퀘스트" subtitle="유형·포인트·스탬프를 설정하세요" />
        <Field label="제목">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="해운대 야간 라이딩" />
        </Field>
        <Field label="설명">
          <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="인증 방법을 적어 주세요" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="유형">
            <select className="input" value={type} onChange={(e) => setType(e.target.value as QuestType)}>
              {QUEST_TYPES.map((value) => (
                <option key={value} value={value}>
                  {QUEST_TYPE_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="상태">
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as QuestStatus)}>
              {QUEST_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {QUEST_STATUS_LABEL[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="지역">
            <select className="input" value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">선택 안 함</option>
              {QUEST_REGIONS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </Field>
          <Field label="시·군·구">
            <input
              className="input"
              value={subRegion}
              onChange={(e) => setSubRegion(e.target.value)}
              placeholder="양산시 / 해운대구"
            />
          </Field>
          <Field label="테마">
            <select className="input" value={theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="">선택 안 함</option>
              {QUEST_THEMES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="아이콘" hint="카드에 표시될 아이콘 — 비워 두면 테마 기본 아이콘(명소=산, 맛집=그릇, 카페=커피, 체험=사찰, 라이딩=바이크)을 씁니다">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setIconKey('')}
              className={`h-11 shrink-0 rounded-xl border px-2.5 text-[10.5px] font-bold transition ${
                iconKey === ''
                  ? 'border-ember-500/50 bg-ember-500/15 text-ember-200'
                  : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
              }`}
            >
              테마 기본
            </button>
            {QUEST_ICON_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                title={QUEST_ICON_LABEL[key]}
                aria-label={QUEST_ICON_LABEL[key]}
                aria-pressed={iconKey === key}
                onClick={() => setIconKey(key)}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition ${
                  iconKey === key ? 'border-ember-500/60 bg-ember-500/15' : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={questIconSrc(key)} alt="" width={28} height={28} style={{ width: 28, height: 28 }} className="object-contain" />
              </button>
            ))}
          </div>
          <p className="mt-1 text-[10px] text-steel">{iconKey ? `선택: ${QUEST_ICON_LABEL[iconKey as keyof typeof QUEST_ICON_LABEL]}` : '테마 기본 아이콘 사용'}</p>
        </Field>
        <Field label="장소 (지도 검색용)" hint="입력하면 퀘스트 상세의 카카오맵·네이버지도가 이 장소로 바로 열립니다">
          <input
            className="input"
            value={locationName}
            onChange={(e) => setLocationName(e.target.value)}
            placeholder="양산시 통도사"
          />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="포인트">
            <input type="number" className="input" value={points} onChange={(e) => setPoints(e.target.value)} />
          </Field>
          <Field label="제출 한도">
            <input type="number" className="input" value={maxSubmissions} onChange={(e) => setMaxSubmissions(e.target.value)} />
          </Field>
          <Field label="누적 목표">
            <input type="number" className="input" value={targetCount} onChange={(e) => setTargetCount(e.target.value)} placeholder="-" />
          </Field>
        </div>
        <Field label="스탬프" hint="완료 시 지급할 스탬프 (없으면 포인트만)">
          <select className="input" value={stampId} onChange={(e) => setStampId(e.target.value)}>
            <option value="">지급 안 함</option>
            {stamps.map((stamp) => (
              <option key={stamp.id} value={stamp.id}>
                {stamp.icon} {stamp.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="시즌">
          <select className="input" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
            <option value="">시즌 없음</option>
            {seasons.map((season) => (
              <option key={season.id} value={season.id}>
                {season.title}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="시작 일시">
            <input type="datetime-local" className="input" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </Field>
          <Field label="마감 일시">
            <input type="datetime-local" className="input" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </Field>
        </div>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-[12px] text-white/80">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-charcoal-950 accent-ember-500"
            />
            회원에게 공개
          </label>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-steel">정렬</span>
            <input
              type="number"
              className="w-20 rounded-lg border border-white/10 bg-charcoal-950/60 px-2 py-1.5 text-[12px] text-white outline-none"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
          </div>
        </div>
        <button type="button" className="btn-primary w-full" onClick={() => void create()} disabled={busy}>
          <PlusIcon className="h-4 w-4" /> 퀘스트 만들기
        </button>
      </section>

      <section>
        <SectionHeader title="퀘스트 목록" subtitle={`${quests.length}개`} />
        <div className="space-y-2">
          {quests.map((quest) => (
            <div key={quest.id} className="card p-3">
              <div className="flex items-start gap-2">
                {quest.stamp?.icon ? (
                  <span className="text-lg leading-none">{quest.stamp.icon}</span>
                ) : (
                  <QuestIcon quest={quest} size={22} chip={34} radius={10} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-[12.5px] font-bold text-white">{quest.title}</p>
                    <Badge tone="gray">{QUEST_TYPE_LABEL[quest.type]}</Badge>
                    <Badge tone={quest.status === 'active' ? 'green' : quest.status === 'upcoming' ? 'blue' : 'gray'}>
                      {QUEST_STATUS_LABEL[quest.status]}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[10px] text-steel">
                    {formatPoints(quest.points)} · 한도 {quest.max_submissions}회
                    {quest.ends_at ? ` · 마감 ${formatDateTime(quest.ends_at)}` : ''}
                    {quest.is_public ? '' : ' · 비공개'}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-steel">
                    <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5">
                      {quest.region ?? '지역 미지정'}
                      {quest.sub_region ? ` · ${quest.sub_region}` : ''}
                    </span>
                    <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5">
                      {quest.theme ?? '테마 미지정'}
                    </span>
                    <button
                      type="button"
                      onClick={() => editLocation(quest)}
                      className="rounded-full border border-ember-500/25 bg-ember-500/10 px-2 py-0.5 font-bold text-ember-300 hover:bg-ember-500/20"
                    >
                      📍 {quest.location_name ?? '장소 등록'}
                    </button>
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <select
                      className="rounded-lg border border-white/10 bg-charcoal-950 px-1.5 py-1 text-[10px] text-white/80 outline-none"
                      value={quest.region ?? ''}
                      onChange={(e) => void updateMeta(quest, { region: e.target.value || null })}
                      disabled={busy}
                      aria-label="지역 변경"
                    >
                      <option value="">지역 선택</option>
                      {QUEST_REGIONS.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                    <select
                      className="rounded-lg border border-white/10 bg-charcoal-950 px-1.5 py-1 text-[10px] text-white/80 outline-none"
                      value={quest.theme ?? ''}
                      onChange={(e) => void updateMeta(quest, { theme: e.target.value || null })}
                      disabled={busy}
                      aria-label="테마 변경"
                    >
                      <option value="">테마 선택</option>
                      {QUEST_THEMES.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                    {quest.stamp ? null : (
                      <select
                        className="rounded-lg border border-white/10 bg-charcoal-950 px-1.5 py-1 text-[10px] text-white/80 outline-none"
                        value={quest.icon_key ?? ''}
                        onChange={(e) => void updateMeta(quest, { icon_key: e.target.value || null })}
                        disabled={busy}
                        aria-label="아이콘 변경"
                      >
                        <option value="">아이콘 · 테마 기본</option>
                        {QUEST_ICON_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {QUEST_ICON_LABEL[key]}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-1.5">
                <select
                  className="rounded-lg border border-white/10 bg-charcoal-950 px-2 py-1 text-[10.5px] text-white/80 outline-none"
                  value={quest.status}
                  onChange={(e) => void changeStatus(quest, e.target.value as QuestStatus)}
                  disabled={busy}
                >
                  {QUEST_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {QUEST_STATUS_LABEL[value]}
                    </option>
                  ))}
                </select>
                <DeleteButton onClick={() => void remove(quest)} />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
                <span className="text-[9.5px] font-semibold text-steel">점수 수정</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100000}
                  className="w-16 rounded border border-white/10 bg-charcoal-950 px-1.5 py-0.5 text-[10.5px] text-white outline-none"
                  value={editPoints[quest.id] ?? String(quest.points)}
                  onChange={(e) => {
                    setEditPoints((prev) => ({ ...prev, [quest.id]: e.target.value }));
                    setCardNotice((prev) => {
                      if (!prev[quest.id]) return prev;
                      const next = { ...prev };
                      delete next[quest.id];
                      return next;
                    });
                  }}
                  onFocus={(e) => e.currentTarget.select()}
                  disabled={busy}
                  aria-label={`${quest.title} 점수`}
                />
                <button
                  type="button"
                  className="rounded border border-ember-500/30 bg-ember-500/10 px-2 py-0.5 text-[10px] font-bold text-ember-300 hover:bg-ember-500/20 disabled:opacity-50"
                  onClick={() => void changePoints(quest)}
                  disabled={busy}
                >
                  {pointBusy === quest.id ? '변경 중…' : '점수 변경'}
                </button>
                <span className="text-[9px] leading-tight text-steel/80">
                  배포된 퀘스트도 가능 · 승인 회원 포인트가 차액만큼 자동 조정됩니다
                </span>
              </div>
              <QuestPeriodEditor
                quest={quest}
                open={Boolean(periodOpen[quest.id])}
                busy={busy}
                draft={
                  periodDraft[quest.id] ?? {
                    starts: kstDateInput(quest.starts_at),
                    ends: kstDateInput(quest.ends_at),
                    sync: true,
                  }
                }
                onToggle={() => openPeriod(quest)}
                onPatch={(patch) => patchPeriodDraft(quest.id, patch)}
                onApply={() => void applyPeriod(quest)}
              />
              {cardNotice[quest.id] ? (
                <p
                  className={`mt-1.5 rounded-lg border px-2 py-1 text-[10px] font-semibold leading-relaxed ${
                    cardNotice[quest.id].tone === 'success'
                      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                      : cardNotice[quest.id].tone === 'error'
                        ? 'border-rose-500/25 bg-rose-500/10 text-rose-300'
                        : 'border-amber-500/25 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {cardNotice[quest.id].text}
                </p>
              ) : null}
            </div>
          ))}
          {quests.length === 0 ? <EmptyState icon="🗺️" title="퀘스트가 없습니다" description="첫 퀘스트를 만들어 보세요." /> : null}
        </div>
      </section>
    </div>
  );
}

// ── 미션 기간 수정 (v1.3.10) ─────────────────────────────────
function QuestPeriodEditor({
  quest,
  open,
  busy,
  draft,
  onToggle,
  onPatch,
  onApply,
}: {
  quest: Quest;
  open: boolean;
  busy: boolean;
  draft: { starts: string; ends: string; sync: boolean };
  onToggle: () => void;
  onPatch: (patch: Partial<{ starts: string; ends: string; sync: boolean }>) => void;
  onApply: () => void;
}) {
  const startsIso = draft.starts && isValidDateInput(draft.starts) ? kstDayStartIso(draft.starts) : null;
  const endsIso = draft.ends && isValidDateInput(draft.ends) ? kstDayEndIso(draft.ends) : null;
  const preview = previewQuestStatus(startsIso, endsIso);
  const pastOrFuture = preview !== 'active';
  const dirty =
    periodRangeLabel(startsIso, endsIso) !== periodRangeLabel(quest.starts_at, quest.ends_at) ||
    (draft.sync && preview !== quest.status);
  const base = draft.ends && isValidDateInput(draft.ends) ? draft.ends : kstTodayInput();

  const hint =
    preview === 'ended'
      ? '종료일이 지났습니다 — 저장하면 상태가 “종료”로 바뀌고 회원 인증이 막힙니다.'
      : preview === 'upcoming'
        ? '시작일이 미래입니다 — 회원에게 “오픈 예정”으로 보이고 인증은 시작일부터 열립니다.'
        : quest.status !== 'active'
          ? '기간 안에 들어왔습니다 — 저장하면 회원 인증이 다시 열립니다.'
          : '회원 인증이 계속 열려 있습니다.';

  return (
    <div className="mt-1.5 rounded-lg border border-ember-500/20 bg-ember-500/[0.04] px-2 py-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[9.5px] font-semibold text-ember-300/90">🗓️ 미션 기간</span>
        <span className="text-[10px] text-steel">{periodRangeLabel(quest.starts_at, quest.ends_at)}</span>
        <Badge tone={quest.status === 'active' ? 'green' : quest.status === 'upcoming' ? 'blue' : 'gray'}>
          {QUEST_STATUS_LABEL[quest.status]}
        </Badge>
        <button
          type="button"
          className="ml-auto rounded border border-ember-500/30 bg-ember-500/10 px-2 py-0.5 text-[10px] font-bold text-ember-300 hover:bg-ember-500/20 disabled:opacity-50"
          onClick={onToggle}
          disabled={busy}
        >
          {open ? '닫기' : '기간 수정'}
        </button>
      </div>

      {open ? (
        <div className="mt-2 space-y-2 rounded-lg border border-white/[0.06] bg-charcoal-950/50 p-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">시작일</label>
              <input
                type="date"
                className="input !py-1.5 text-[11.5px]"
                value={draft.starts}
                onChange={(e) => onPatch({ starts: e.target.value })}
                disabled={busy}
              />
              <div className="mt-1 flex gap-1">
                <button
                  type="button"
                  className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[9.5px] text-white/70 hover:bg-white/[0.07]"
                  onClick={() => onPatch({ starts: kstTodayInput() })}
                  disabled={busy}
                >
                  오늘
                </button>
                <button
                  type="button"
                  className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[9.5px] text-white/70 hover:bg-white/[0.07]"
                  onClick={() => onPatch({ starts: '' })}
                  disabled={busy}
                >
                  제한 없음
                </button>
              </div>
            </div>
            <div>
              <label className="label">종료일</label>
              <input
                type="date"
                className="input !py-1.5 text-[11.5px]"
                value={draft.ends}
                onChange={(e) => onPatch({ ends: e.target.value })}
                disabled={busy}
              />
              <div className="mt-1 flex flex-wrap gap-1">
                <button
                  type="button"
                  className="rounded border border-ember-500/25 bg-ember-500/10 px-1.5 py-0.5 text-[9.5px] font-bold text-ember-300 hover:bg-ember-500/20"
                  onClick={() => onPatch({ ends: addDaysToDateInput(base, 7) })}
                  disabled={busy}
                >
                  +1주
                </button>
                <button
                  type="button"
                  className="rounded border border-ember-500/25 bg-ember-500/10 px-1.5 py-0.5 text-[9.5px] font-bold text-ember-300 hover:bg-ember-500/20"
                  onClick={() => onPatch({ ends: addMonthsToDateInput(base, 1) })}
                  disabled={busy}
                >
                  +1개월
                </button>
                <button
                  type="button"
                  className="rounded border border-ember-500/25 bg-ember-500/10 px-1.5 py-0.5 text-[9.5px] font-bold text-ember-300 hover:bg-ember-500/20"
                  onClick={() => onPatch({ ends: addMonthsToDateInput(base, 3) })}
                  disabled={busy}
                >
                  +3개월
                </button>
                <button
                  type="button"
                  className="rounded border border-ember-500/25 bg-ember-500/10 px-1.5 py-0.5 text-[9.5px] font-bold text-ember-300 hover:bg-ember-500/20"
                  onClick={() => onPatch({ ends: addMonthsToDateInput(base, 12) })}
                  disabled={busy}
                >
                  +1년
                </button>
                <button
                  type="button"
                  className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[9.5px] text-white/70 hover:bg-white/[0.07]"
                  onClick={() => onPatch({ ends: '' })}
                  disabled={busy}
                >
                  마감 없음
                </button>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-1.5 text-[10.5px] text-white/80">
            <input
              type="checkbox"
              checked={draft.sync}
              onChange={(e) => onPatch({ sync: e.target.checked })}
              disabled={busy}
              className="h-3.5 w-3.5 rounded border-white/20 bg-charcoal-950 accent-ember-500"
            />
            기간에 맞춰 상태 자동 변경 (오픈 예정 · 진행 중 · 종료)
          </label>

          <div className="rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1.5">
            <p className="text-[10px] font-semibold text-white/85">
              적용 후 ·{' '}
              <span className={preview === 'active' ? 'text-emerald-300' : preview === 'upcoming' ? 'text-sky-300' : 'text-steel'}>
                {QUEST_STATUS_LABEL[preview]}
              </span>{' '}
              <span className="text-steel">·</span> {draft.starts ? `시작 ${draft.starts.replace(/-/g, '.')}` : '시작 제한 없음'}{' '}
              <span className="text-steel">·</span> {draft.ends ? `마감 ${draft.ends.replace(/-/g, '.')} 23:59` : '마감 없음'}
            </p>
            <p className={`mt-0.5 text-[9.5px] leading-relaxed ${pastOrFuture ? 'text-amber-300/90' : 'text-steel'}`}>{hint}</p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="rounded-lg border border-ember-500/40 bg-ember-500/20 px-3 py-1 text-[10.5px] font-bold text-ember-200 hover:bg-ember-500/30 disabled:opacity-40"
              onClick={onApply}
              disabled={busy}
            >
              기간 저장
            </button>
            <button
              type="button"
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-bold text-white/70 hover:bg-white/[0.07] disabled:opacity-40"
              onClick={() => onPatch({ starts: kstDateInput(quest.starts_at), ends: kstDateInput(quest.ends_at), sync: true })}
              disabled={busy || !dirty}
            >
              되돌리기
            </button>
            <span className="text-[9px] leading-tight text-steel/80">
              이미 배포된 미션도 변경 가능 · 종료일은 그날 23:59까지
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ── 공지 ─────────────────────────────────────────────────────
function NoticePanel({
  notices,
  busy,
  start,
  finish,
  fail,
  reload,
  authorId,
}: PanelProps & { notices: Notice[]; authorId: string | null }) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [pinned, setPinned] = useState(false);

  const create = async () => {
    if (!title.trim() || !content.trim()) {
      fail(new Error('공지 제목과 내용을 입력해 주세요.'));
      return;
    }
    start();
    try {
      const supabase = getSupabase();
      const { error: insertError } = await supabase.from('notices').insert({
        title: title.trim(),
        content: content.trim(),
        is_pinned: pinned,
        author_id: authorId,
      });
      if (insertError) throw insertError;
      setTitle('');
      setContent('');
      setPinned(false);
      await finish('공지를 등록했습니다.');
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (notice: Notice) => {
    if (!window.confirm(`"${notice.title}" 공지를 삭제할까요?`)) return;
    start();
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('notices').delete().eq('id', notice.id);
      if (deleteError) throw deleteError;
      await finish('공지를 삭제했습니다.');
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div className="space-y-4">
      <section className="card-pad space-y-3">
        <SectionHeader title="새 공지" subtitle="홈 화면에 노출됩니다" />
        <Field label="제목">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="이번 주 라이딩 안내" />
        </Field>
        <Field label="내용">
          <textarea
            className="input min-h-[120px] resize-none"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="공지 내용을 입력하세요"
          />
        </Field>
        <label className="flex items-center gap-2 text-[12px] text-white/80">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(e) => setPinned(e.target.checked)}
            className="h-4 w-4 rounded border-white/20 bg-charcoal-950 accent-ember-500"
          />
          상단 고정
        </label>
        <button type="button" className="btn-primary w-full" onClick={() => void create()} disabled={busy}>
          <PlusIcon className="h-4 w-4" /> 공지 등록
        </button>
      </section>

      <section>
        <SectionHeader title="공지 목록" subtitle={`${notices.length}건`} />
        <div className="space-y-2">
          {notices.map((notice) => (
            <div key={notice.id} className="card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-white">
                    {notice.is_pinned ? <Badge tone="ember">고정</Badge> : null}
                    <span className="truncate">{notice.title}</span>
                  </p>
                  <p className="mt-1 line-clamp-2 text-[10.5px] leading-relaxed text-steel">{notice.content}</p>
                  <p className="mt-1 text-[9.5px] text-steel/70">{formatDateTime(notice.created_at)}</p>
                </div>
                <DeleteButton onClick={() => void remove(notice)} />
              </div>
            </div>
          ))}
          {notices.length === 0 ? <EmptyState icon="📢" title="공지가 없습니다" /> : null}
        </div>
      </section>
    </div>
  );
}
