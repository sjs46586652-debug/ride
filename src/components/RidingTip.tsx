'use client';

import { useMemo, useState } from 'react';

interface Tip {
  icon: string;
  title: string;
  body: string;
  tag: string;
}

/** 겨울 시즌 라이더에게 바로 쓸모 있는 짧은 팁 모음 (DB 없이 앱에 내장) */
const TIPS: Tip[] = [
  {
    icon: '🧊',
    title: '블랙아이스는 그늘에서 시작됩니다',
    body: '기온 0도 근처에서는 교량·터널 출구·고가 진입로의 그늘진 노면이 얼어 있습니다. 앞바퀴 브레이크를 급히 잡지 말고, 진입 전에 속도를 미리 줄여 곧게 통과하세요.',
    tag: '겨울',
  },
  {
    icon: '🌡️',
    title: '기온이 떨어지면 공기압도 떨어집니다',
    body: '기온이 10도 내려가면 타이어 공기압은 1~2psi 낮아집니다. 주 1회 공기압을 확인하고, 제조사 권장치보다 살짝 높게 맞추면 접지가 안정적입니다.',
    tag: '정비',
  },
  {
    icon: '🧤',
    title: '손끝이 얼면 브레이크가 늦습니다',
    body: '방한 장갑만 믿지 말고 손목까지 바람을 막아 주세요. 30분마다 손가락을 펴 주고, 핫팩은 장갑 안쪽 손등에 붙이면 레버 조작이 둔해지지 않습니다.',
    tag: '장비',
  },
  {
    icon: '🪖',
    title: '헬멧 김서림은 시야 사고입니다',
    body: '출발 전 김서림 방지 클리너와 핀락 실드를 확인하세요. 주행 중 시야가 뿌옇다면 억지로 달리지 말고 안전한 곳에 정차해 닦는 것이 가장 빠릅니다.',
    tag: '안전',
  },
  {
    icon: '🔧',
    title: '출발 전 5분 점검 습관',
    body: '타이어 마모와 이물질 · 체인 장력과 급유 · 브레이크 레버 유격 · 전조등과 깜빡이. 5분이면 충분하고, 이 습관이 장거리 사고를 가장 많이 줄입니다.',
    tag: '정비',
  },
  {
    icon: '🌙',
    title: '야간 라이딩은 보이는 것이 전부',
    body: '상향등은 마주 오는 차가 보이면 즉시 하향하세요. 리어박스와 헬멧 뒤에 반사 스티커를 붙이면 뒤차의 추돌 위험이 눈에 띄게 줄어듭니다.',
    tag: '야간',
  },
  {
    icon: '🅿️',
    title: '경사 주차가 전도의 절반입니다',
    body: '경사에서는 앞바퀴를 언덕 위쪽으로 두고 기어를 넣은 뒤, 사이드스탠드가 단단한 지면에 닿았는지 발로 확인하세요. 사진 인증하러 급히 내리다 넘어지는 경우가 많습니다.',
    tag: '주차',
  },
  {
    icon: '⛽',
    title: '장거리 투어는 1시간마다 5분',
    body: '1시간 라이딩마다 5분 휴식과 물 한 모금, 허리·손목 스트레칭. 연료는 절반 이하로 떨어지기 전에 채우면 산길에서 마음이 급해지지 않습니다.',
    tag: '투어',
  },
];

export function RidingTip() {
  const todayIndex = useMemo(() => Math.floor(Date.now() / 86400000) % TIPS.length, []);
  const [index, setIndex] = useState(todayIndex);
  const tip = TIPS[index];

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold tracking-[0.18em] text-ember-500/90">RIDER TIP</p>
        <button
          type="button"
          onClick={() => setIndex((prev) => (prev + 1) % TIPS.length)}
          className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-bold text-steel transition hover:text-white"
        >
          다른 팁 ↻
        </button>
      </div>
      <div className="mt-2.5 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ember-500/10 text-lg">
          {tip.icon}
        </span>
        <div className="min-w-0">
          <p className="text-[12.5px] font-extrabold text-white">
            {tip.title}
            <span className="ml-1.5 rounded-full border border-white/10 px-1.5 py-0.5 text-[9px] font-bold text-steel">
              {tip.tag}
            </span>
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-steel">{tip.body}</p>
        </div>
      </div>
    </section>
  );
}
