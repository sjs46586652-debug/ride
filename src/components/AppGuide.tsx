'use client';

import { useEffect, useState } from 'react';
import { Modal } from './ui';
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from './icons';

/**
 * 초보자용 앱 사용 가이드 (v1.3.0 · 19번)
 *   - 홈/마이페이지의 "❓ 이용 가이드" 버튼으로 언제든 다시 열기
 *   - 첫 방문(저장된 기록 없음)이면 홈에서 한 번 자동으로 열림
 *   - "다시 보지 않기"를 누르면 다음부터 자동으로 열리지 않음
 */

const SEEN_KEY = 'rq_guide_seen_v130';

const STEPS = [
  {
    icon: '🗺️',
    title: '① 퀘스트 고르기',
    body: '퀘스트 탭에서 지역·테마로 골라 보세요. 부산·울산·대구·경남·경북 124개 미션이 열려 있습니다.',
    hint: '마감 임박(D-day) 배지가 붙은 미션부터 도전하면 놓치지 않아요. ⭐ 별을 누르면 즐겨찾기 — 반경 1km 안에 들어오면 화면 위에 알려 드립니다.',
  },
  {
    icon: '📸',
    title: '② 사진 인증 올리기',
    body: '현장에 도착해 오토바이 번호판이나 표지판이 함께 나오게 찍고 업로드하면 끝. 사진은 자동으로 압축됩니다.',
    hint: '같은 퀘스트 상세 화면 아래에서 다른 라이더의 인증샷과 한줄 팁(주차·휴무·노면)도 볼 수 있어요.',
  },
  {
    icon: '✅',
    title: '③ 검수 후 포인트·스탬프 적립',
    body: '운영진이 확인해 승인하면 포인트와 스탬프가 자동 지급됩니다. 반려되면 사진만 바꿔 바로 다시 올릴 수 있어요.',
    hint: '승인되면 🔥 연속 인증 스트릭도 함께 올라갑니다. 매주 한 번씩 인증하면 끊기지 않아요.',
  },
  {
    icon: '🏆',
    title: '④ 랭킹·업적·피드 즐기기',
    body: '랭킹에서 라이벌을 지정하고, 업적 배지와 칭호를 모으고, 활동 피드에 라이딩 소식을 남겨 보세요.',
    hint: '완료한 미션은 🖼️ 인증 카드로 저장해 단톡방·인스타에 자랑할 수 있습니다.',
  },
];

export function GuideButton({ autoOpen = false }: { autoOpen?: boolean }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  // 기능 검색(v1.3.3)에서 "이용 가이드"를 고르면 바로 열립니다.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('open') === 'guide') {
      setStep(0);
      setOpen(true);
    }
    const handler = () => {
      setStep(0);
      setOpen(true);
    };
    window.addEventListener('rq:open-guide', handler);
    return () => window.removeEventListener('rq:open-guide', handler);
  }, []);

  useEffect(() => {
    if (!autoOpen || typeof window === 'undefined') return;
    try {
      if (!window.localStorage.getItem(SEEN_KEY)) setOpen(true);
    } catch {
      /* 저장소를 못 쓰면 자동으로 열지 않습니다 */
    }
  }, [autoOpen]);

  const close = () => {
    setOpen(false);
    try {
      window.localStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* 무시 */
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setStep(0);
          setOpen(true);
        }}
        className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] py-2.5 text-[11.5px] font-bold text-white/70 transition hover:border-ember-500/30 hover:text-white"
      >
        ❓ 이용 가이드 <span className="text-[10px] font-semibold text-steel">처음이세요? 4단계면 끝</span>
      </button>

      <GuideModal
        open={open}
        step={step}
        onStep={setStep}
        onClose={() => setOpen(false)}
        onNeverAgain={close}
      />
    </>
  );
}

export function GuideModal({
  open,
  step,
  onStep,
  onClose,
  onNeverAgain,
}: {
  open: boolean;
  step: number;
  onStep: (step: number) => void;
  onClose: () => void;
  onNeverAgain?: () => void;
}) {
  const current = STEPS[Math.max(0, Math.min(step, STEPS.length - 1))];
  const last = step >= STEPS.length - 1;

  return (
    <Modal open={open} onClose={onClose} title="Team Yuja 이용 가이드" size="md">
      <div className="flex gap-1.5">
        {STEPS.map((item, index) => (
          <button
            key={item.title}
            type="button"
            onClick={() => onStep(index)}
            aria-label={`${index + 1}단계 보기`}
            className={`h-1.5 flex-1 rounded-full transition ${
              index === step ? 'bg-ember-500' : index < step ? 'bg-ember-500/40' : 'bg-white/10'
            }`}
          />
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-ember-500/25 bg-gradient-to-b from-ember-500/10 to-transparent p-5 text-center">
        <span className="text-4xl">{current.icon}</span>
        <h4 className="mt-3 text-[15px] font-extrabold text-white">{current.title}</h4>
        <p className="mt-2 text-[12.5px] leading-relaxed text-white/75">{current.body}</p>
      </div>

      <p className="mt-3 rounded-xl border border-white/[0.06] bg-charcoal-950/50 px-3 py-2.5 text-[11px] leading-relaxed text-steel">
        💡 {current.hint}
      </p>

      <p className="mt-2 px-1 text-[10px] leading-relaxed text-steel/70">
        📍 거리 계산을 위해 현재 위치(약 100m 단위)가 카카오모빌리티 경로 API로 전송됩니다. 경로 결과는 저장하지 않습니다.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-2 text-[10.5px] text-steel">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
          🔔 <span className="font-bold text-white/80">폰 상단 알림</span>
          <br />
          마이페이지 → 알림 설정
        </div>
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
          🐞 <span className="font-bold text-white/80">불편·건의</span>
          <br />
          마이페이지 → 건의함
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onStep(Math.max(0, step - 1))}
          disabled={step === 0}
          className="btn-ghost flex items-center gap-1 px-3 py-2.5 text-[12px] disabled:opacity-40"
        >
          <ChevronLeftIcon className="h-3.5 w-3.5" /> 이전
        </button>
        {last ? (
          <button type="button" onClick={onNeverAgain ?? onClose} className="btn-primary flex-1 py-2.5 text-[12.5px]">
            확인했어요, 시작하기 🏍️
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onStep(Math.min(STEPS.length - 1, step + 1))}
            className="btn-primary flex flex-1 items-center justify-center gap-1 py-2.5 text-[12.5px]"
          >
            다음 <ChevronRightIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onNeverAgain ?? onClose}
        className="mt-2 flex w-full items-center justify-center gap-1 py-1.5 text-[10.5px] font-semibold text-steel hover:text-white/70"
      >
        <XIcon className="h-3 w-3" /> 다시 보지 않기
      </button>
    </Modal>
  );
}
