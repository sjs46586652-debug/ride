'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, EmptyState, SectionHeader } from '@/components/ui';
import { DownloadIcon, RefreshIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import type { Season } from '@/lib/types';
import { downloadCsv, formatDate, formatNumber, todayStamp } from '@/lib/utils';

interface SummaryRow {
  rank_no: number;
  username: string;
  nickname: string;
  equipped_title: string | null;
  bike_model: string | null;
  points: number;
  quest_count: number;
  stamp_count: number;
  joined_at: string;
  status: string;
}

/**
 * 시즌 결산 CSV 내려받기 (v1.2.0 · 20번)
 * UTF-8 BOM 을 붙여 엑셀에서 한글이 깨지지 않게 저장합니다.
 */
export function SeasonSettlement() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState<string>('');
  const [rows, setRows] = useState<SummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const supabase = getSupabase();
        const { data } = await supabase.from('seasons').select('*').order('start_date', { ascending: false });
        setSeasons((data ?? []) as Season[]);
      } catch (err) {
        setError(readableError(err));
      }
    })();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data, error: rpcError } = await supabase.rpc('get_season_summary', {
        p_season_id: seasonId || null,
      });
      if (rpcError) throw rpcError;
      setRows((data ?? []) as SummaryRow[]);
      setError(null);
    } catch (err) {
      const message = readableError(err);
      setError(
        message.includes('function') || message.includes('Could not find')
          ? '시즌 결산 기능은 v1.2.0 DB 패치(ride-quest-fix-patch.sql)를 실행하면 사용할 수 있습니다.'
          : message
      );
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [seasonId]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = useMemo(
    () => ({
      members: rows.length,
      points: rows.reduce((sum, row) => sum + Number(row.points ?? 0), 0),
      quests: rows.reduce((sum, row) => sum + Number(row.quest_count ?? 0), 0),
      stamps: rows.reduce((sum, row) => sum + Number(row.stamp_count ?? 0), 0),
    }),
    [rows]
  );

  const download = () => {
    if (rows.length === 0) {
      setNotice('내려받을 데이터가 없습니다.');
      return;
    }
    const season = seasons.find((item) => item.id === seasonId);
    const label = season ? season.title.replace(/[\\/:*?"<>|]/g, '') : '전체누적';
    downloadCsv(
      `ride-quest-시즌결산-${label}-${todayStamp()}.csv`,
      ['순위', '아이디', '닉네임', '칭호', '기종', '총 포인트', '완료 퀘스트 수', '스탬프 수', '가입일', '상태'],
      rows.map((row) => [
        row.rank_no,
        row.username,
        row.nickname,
        row.equipped_title ?? '',
        row.bike_model ?? '',
        row.points,
        row.quest_count,
        row.stamp_count,
        formatDate(row.joined_at),
        row.status === 'approved' ? '승인' : row.status,
      ])
    );
    setNotice(
      `${label} 결산 ${formatNumber(rows.length)}명을 CSV 로 내려받았습니다. 엑셀에서 바로 열립니다. (UTF-8 BOM)`
    );
  };

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <section className="card-pad space-y-3">
        <SectionHeader
          title="시즌 결산 CSV"
          subtitle="회원별 순위 · 칭호 · 포인트 · 완료 퀘스트 · 스탬프를 한 번에 내려받습니다"
          action={
            <button type="button" onClick={() => void load()} className="btn-ghost px-2.5 py-1.5 text-[11px]" aria-label="새로고침">
              <RefreshIcon className="h-3.5 w-3.5" />
            </button>
          }
        />

        <label className="block text-[11px] font-semibold text-steel" htmlFor="settle-season">
          시즌 선택
        </label>
        <select
          id="settle-season"
          className="input text-[12.5px]"
          value={seasonId}
          onChange={(event) => setSeasonId(event.target.value)}
        >
          <option value="">전체 누적 (모든 시즌)</option>
          {seasons.map((season) => (
            <option key={season.id} value={season.id}>
              {season.title} ({formatDate(season.start_date)} ~ {formatDate(season.end_date)})
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: '회원', value: totals.members, unit: '명' },
            { label: '포인트 합', value: totals.points, unit: 'P' },
            { label: '완료 퀘스트', value: totals.quests, unit: '건' },
            { label: '스탬프', value: totals.stamps, unit: '개' },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-center">
              <p className="text-[10px] text-steel">{item.label}</p>
              <p className="mt-0.5 text-[15px] font-extrabold text-white">
                {formatNumber(item.value)}
                <span className="ml-0.5 text-[10px] font-semibold text-steel">{item.unit}</span>
              </p>
            </div>
          ))}
        </div>

        <button type="button" className="btn-primary w-full" onClick={download} disabled={loading || rows.length === 0}>
          <DownloadIcon className="h-4 w-4" />
          {loading ? '집계 중…' : '시즌 결산 CSV 내려받기'}
        </button>
        <p className="text-[10.5px] leading-relaxed text-steel/80">
          · 엑셀에서 한글이 깨지지 않도록 UTF-8 BOM 을 포함해 저장합니다.
          <br />· 승인된 회원만 포함되며, 시즌을 고르면 그 시즌에 쌓인 포인트·스탬프·완료 퀘스트로 집계합니다.
        </p>
      </section>

      <section>
        <SectionHeader title="미리보기" subtitle={loading ? '불러오는 중…' : `${rows.length}명`} />
        {rows.length === 0 ? (
          <EmptyState icon="📄" title="집계된 데이터가 없습니다" description="승인된 회원과 퀘스트 승인 기록이 쌓이면 여기에 표시됩니다." />
        ) : (
          <div className="card divide-y divide-white/[0.05]">
            {rows.slice(0, 20).map((row) => (
              <div key={`${row.rank_no}-${row.username}`} className="flex items-center gap-3 px-4 py-2.5">
                <span className="w-7 shrink-0 text-[11.5px] font-extrabold text-steel">{row.rank_no}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-bold text-white">
                    {row.nickname}
                    {row.equipped_title ? (
                      <span className="ml-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 py-[1px] text-[9px] font-extrabold text-amber-200">
                        {row.equipped_title}
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-[10px] text-steel">
                    @{row.username} · {row.bike_model ?? '기종 미등록'} · 퀘스트 {row.quest_count} · 스탬프 {row.stamp_count}
                  </p>
                </div>
                <span className="shrink-0 text-[12px] font-extrabold text-ember-300">{formatNumber(row.points)}P</span>
              </div>
            ))}
            {rows.length > 20 ? (
              <p className="px-4 py-2 text-center text-[10.5px] text-steel">
                … 외 {rows.length - 20}명은 CSV 파일에 모두 담깁니다.
              </p>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
