'use client';

import { BIKE_MAKES, BIKE_MAKE_DIRECT, isCustomMake } from '@/lib/bikeModel';

/**
 * 바이크 제조사 / 기종 입력 (v1.3.5)
 * 회원가입 · 마이페이지 프로필 수정에서 같이 씁니다.
 */
export function BikeModelFields({
  make,
  model,
  onChangeMake,
  onChangeModel,
  idPrefix = 'bike',
  hint,
}: {
  make: string;
  model: string;
  onChangeMake: (value: string) => void;
  onChangeModel: (value: string) => void;
  idPrefix?: string;
  hint?: string;
}) {
  const custom = isCustomMake(make);

  return (
    <div className="space-y-3">
      <div>
        <label className="label" htmlFor={`${idPrefix}-make`}>
          제조사
        </label>
        <div className="flex flex-wrap gap-1.5">
          {BIKE_MAKES.map((brand) => {
            const active = make.trim() === brand;
            return (
              <button
                key={brand}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeMake(active ? '' : brand)}
                className={`rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
                  active
                    ? 'border-ember-500 bg-ember-500 text-charcoal-950'
                    : 'border-white/10 bg-white/[0.04] text-steel hover:border-ember-500/40 hover:text-white'
                }`}
              >
                {brand}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={custom}
            onClick={() => {
              onChangeMake('');
              window.requestAnimationFrame(() => document.getElementById(`${idPrefix}-make`)?.focus());
            }}
            className={`rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
              custom
                ? 'border-ember-500 bg-ember-500 text-charcoal-950'
                : 'border-dashed border-white/15 bg-white/[0.02] text-steel hover:border-ember-500/40 hover:text-white'
            }`}
          >
            {BIKE_MAKE_DIRECT}
          </button>
        </div>
        <input
          id={`${idPrefix}-make`}
          className="input mt-2"
          value={make}
          onChange={(event) => onChangeMake(event.target.value)}
          placeholder="예: 스즈키 (칩을 누르거나 직접 입력)"
          maxLength={20}
        />
      </div>

      <div>
        <label className="label" htmlFor={`${idPrefix}-model`}>
          기종
        </label>
        <input
          id={`${idPrefix}-model`}
          className="input"
          value={model}
          onChange={(event) => onChangeModel(event.target.value)}
          placeholder="예: 하야부사 · R3 · 헌터커브"
          maxLength={30}
        />
      </div>

      <p className="text-[10.5px] leading-relaxed text-steel">
        {hint ?? '“제조사 / 기종” 형태로 저장되어 랭킹·도감에 표시됩니다. 둘 중 하나만 입력해도 됩니다.'}
      </p>
    </div>
  );
}
