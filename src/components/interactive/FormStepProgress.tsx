interface Props {
  step: number;
  total?: number;
  duration?: string;
}

/** 入力ステップの進み具合（大きな数字 ＋ / 03 ＋ 細いセグメントバー ＋ 所要時間） */
export default function FormStepProgress({ step, total = 3, duration = '約2分' }: Props) {
  const current = String(step).padStart(2, '0');
  const max = String(total).padStart(2, '0');

  return (
    <div className="flex items-center gap-4">
      <p className="flex shrink-0 items-baseline gap-1.5 leading-none" aria-hidden="true">
        <span className="num text-[34px] font-semibold leading-none text-ink">{current}</span>
        <span className="num text-sm font-medium text-ink-mute">/ {max}</span>
      </p>
      <div
        className="flex min-w-0 flex-1 gap-1.5"
        role="progressbar"
        aria-label="入力の進み具合"
        aria-valuenow={step}
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuetext={`${total}ステップ中${step}ステップ目`}
      >
        {Array.from({ length: total }, (_, i) => (
          <div
            key={i}
            className={`h-[3px] flex-1 rounded-[2px] transition-colors duration-300 ${i < step ? 'bg-beam' : 'bg-line'}`}
          />
        ))}
      </div>
      <span className="shrink-0 text-[13px] text-ink-soft">
        所要時間 <span className="num">{duration}</span>
      </span>
    </div>
  );
}
