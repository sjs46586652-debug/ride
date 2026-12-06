'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, SectionHeader } from './ui';
import { TitleBadge } from './TitleBadge';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  QUEST_TIP_ICON,
  QUEST_TIP_LABEL,
  type QuestTip,
  type QuestTipType,
} from '@/lib/types';
import { timeAgo } from '@/lib/utils';

/**
 * 라이더 한줄 팁 (v1.3.0 · 12번)
 * 같은 퀘스트를 다녀온 라이더가 주차·휴무·노면·기타 정보를 한 줄로 남깁니다.
 */
const TYPES: QuestTipType[] = ['parking', 'holiday', 'route', 'general'];

export function QuestTips({ questId, userId }: { questId: string; userId?: string }) {
  const [tips, setTips] = useState<QuestTip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [type, setType] = useState<QuestTipType>('parking');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(async () => {
    if (!questId) return;
    try {
      const { data, error: rpcError } = await getSupabase().rpc('get_quest_tips', {
        p_quest_id: questId,
        p_limit: 50,
      });
      if (rpcError) throw rpcError;
      setTips((data ?? []) as QuestTip[]);
      setUnavailable(false);
      setError(null);
    } catch (err) {
      const message = readableError(err);
      // v1.3.0 DB 패치 전이면 조용히 안내만
      if (message.includes('get_quest_tips') || message.toLowerCase().includes('could not find the function')) {
        setUnavailable(true);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, [questId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    const text = content.trim();
    if (text.length < 2) {
      setError('팁 내용을 2자 이상 적어 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: rpcError } = await getSupabase().rpc('add_quest_tip', {
        p_quest_id: questId,
        p_tip_type: type,
        p_content: text,
      });
      if (rpcError) throw rpcError;
      setContent('');
      setNotice('팁을 남겼습니다. 다음 라이더에게 큰 도움이 됩니다!');
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (tip: QuestTip) => {
    if (!window.confirm('이 팁을 삭제할까요?')) return;
    setBusy(true);
    try {
      const { error: rpcError } = await getSupabase().rpc('delete_quest_tip', { p_tip_id: tip.id });
      if (rpcError) throw rpcError;
      setTips((prev) => prev.filter((item) => item.id !== tip.id));
      setNotice('팁을 삭제했습니다.');
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <SectionHeader
        title="💡 라이더 한줄 팁"
        subtitle={
          loading
            ? '불러오는 중…'
            : tips.length > 0
              ? `${tips.length}명의 라이더가 남긴 현장 정보`
              : '주차·휴무·노면 정보를 한 줄로 남겨 주세요'
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {unavailable ? (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-4 text-[11.5px] leading-relaxed text-steel">
          한줄 팁은 DB 업데이트(v1.3.0 패치) 후 사용할 수 있습니다.
        </div>
      ) : (
        <>
          <div className="card-pad">
            <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
              {TYPES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setType(item)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                    type === item
                      ? 'border-ember-500/50 bg-ember-500/20 text-ember-200'
                      : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                  }`}
                >
                  {QUEST_TIP_ICON[item]} {QUEST_TIP_LABEL[item]}
                </button>
              ))}
            </div>
            <textarea
              className="input mt-2.5 min-h-[64px] resize-none"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="예: 주차장은 건물 뒤쪽이 넓고 무료예요 / 매월 첫째 주 월요일 휴무"
              maxLength={200}
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[10px] text-steel">{content.length} / 200</span>
              <button
                type="button"
                onClick={() => void submit()}
                disabled={busy || content.trim().length < 2}
                className="btn-primary px-4 py-2 text-[11.5px] disabled:opacity-40"
              >
                {busy ? '등록 중…' : '팁 남기기'}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="mt-2 space-y-2">
              {[0, 1].map((key) => (
                <div key={key} className="skeleton h-14 w-full" />
              ))}
            </div>
          ) : tips.length === 0 ? (
            <p className="mt-2 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-4 text-center text-[11.5px] leading-relaxed text-steel">
              아직 팁이 없습니다. 다녀오셨다면 첫 팁을 남겨 주세요.
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {tips.map((tip) => (
                <div
                  key={tip.id}
                  className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full border border-ember-500/25 bg-ember-500/10 px-2 py-0.5 text-[10px] font-extrabold text-ember-300">
                      {QUEST_TIP_ICON[tip.tip_type]} {QUEST_TIP_LABEL[tip.tip_type]}
                    </span>
                    <span className="truncate text-[11.5px] font-bold text-white/85">{tip.nickname}</span>
                    <TitleBadge title={tip.equipped_title} className="!text-[9px]" />
                    {tip.is_mine ? <span className="text-[9.5px] font-bold text-ember-300">나</span> : null}
                    <span className="ml-auto shrink-0 text-[10px] text-steel">{timeAgo(tip.created_at)}</span>
                    {tip.is_mine || tip.user_id === userId ? (
                      <button
                        type="button"
                        onClick={() => void remove(tip)}
                        className="shrink-0 rounded px-1 text-[10px] font-bold text-rose-300/80 hover:text-rose-200"
                      >
                        삭제
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-[12px] leading-relaxed text-white/75">{tip.content}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
