import { useRef, useState } from 'react';
import FormStepProgress from '~/components/interactive/FormStepProgress';
import { trackGaEvent } from '~/utils/analytics';

const CATEGORY_OPTIONS = [
  { value: 'hair-removal', label: '脱毛' },
  { value: 'pico', label: 'ピコ' },
  { value: 'yag', label: 'YAG・Qスイッチ' },
  { value: 'co2', label: 'CO2レーザー' },
  { value: 'ipl', label: 'IPL' },
  { value: 'hifu', label: 'HIFU' },
  { value: 'rf', label: 'RF' },
  { value: 'body', label: '痩身' },
  { value: 'facial-care', label: 'ピーリング・導入' },
  { value: 'diagnostics', label: '診断・測定' },
  { value: 'others', label: 'その他' },
];

const BUDGET_OPTIONS = [
  { value: 'under-3', label: '〜300万' },
  { value: '3-5', label: '300〜500万' },
  { value: '5-8', label: '500〜800万' },
  { value: '8-12', label: '800〜1200万' },
  { value: 'over-12', label: '1200万〜' },
  { value: 'undecided', label: '未定' },
];

const TIMING_OPTIONS = [
  { value: 'soon', label: 'すぐに' },
  { value: '1month', label: '1ヶ月以内' },
  { value: '3months', label: '3ヶ月以内' },
  { value: '6months', label: '半年以内' },
  { value: 'researching', label: '情報収集中' },
];

export interface BuyFormData {
  categories: string[];
  modelDetail: string;
  budgetRange: string;
  timing: string;
  notes: string;
  name: string;
  clinicName: string;
  email: string;
  phone: string;
}

const initialData: BuyFormData = {
  categories: [],
  modelDetail: '',
  budgetRange: '',
  timing: '',
  notes: '',
  name: '',
  clinicName: '',
  email: '',
  phone: '',
};

// 見た目は Clinical Spec の部品クラス（tailwind.css の cm-input / cm-label）と Tailwind の色名で組む
const inputBase = 'cm-input';
const textareaClass = 'cm-input min-h-[120px] leading-relaxed';
const labelClass = 'cm-label';
const hintClass = '-mt-0.5 mb-1.5 text-[13px] text-ink-soft';
const errorClass = 'mt-1.5 text-[13px] font-bold leading-relaxed text-dangerDeep';
const stepTitleClass = 'text-lg font-bold leading-snug text-ink';
const chipBase =
  'inline-flex min-h-[40px] items-center justify-center rounded-input border px-3.5 text-sm font-bold transition-colors duration-150';
const chipActive = 'border-ink bg-ink text-white';
const chipIdle = 'border-line-strong bg-surface text-ink hover:border-ink-soft';

function Required() {
  return <span className="ml-1.5 text-xs font-bold text-beam-deep">必須</span>;
}

export default function BuyForm() {
  const [step, setStep] = useState(1);
  const [data, setData] = useState<BuyFormData>(initialData);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const submissionKey = useRef<string | null>(null);
  const submitting = useRef(false);

  const update = (key: keyof BuyFormData, value: string | string[]) => {
    setData((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: '' }));
  };

  const toggleCategory = (value: string) => {
    setData((prev) => ({
      ...prev,
      categories: prev.categories.includes(value)
        ? prev.categories.filter((c) => c !== value)
        : [...prev.categories, value],
    }));
  };

  const validateStep1 = () => {
    const e: Record<string, string> = {};
    if (data.budgetRange === '') e.budgetRange = '希望予算を選択してください';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const validateStep3 = () => {
    const e: Record<string, string> = {};
    if (!data.name.trim()) e.name = 'お名前を入力してください';
    if (!data.email.trim()) e.email = 'メールアドレスを入力してください';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) e.email = '有効なメールアドレスを入力してください';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleNext = () => {
    if (step === 1 && !validateStep1()) return;
    setStep((s) => Math.min(3, s + 1));
  };

  const handleBack = () => setStep((s) => Math.max(1, s - 1));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current || !validateStep3()) return;
    submitting.current = true;
    submissionKey.current ??= crypto.randomUUID();
    setSending(true);
    setErrors({});

    const payload = {
      formType: 'buy' as const,
      ...data,
    };

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': submissionKey.current! },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error((errData as { error?: string })?.error || '送信に失敗しました');
      }
      trackGaEvent('buy_form_submit', {
        form_type: 'buy',
        categories_count: data.categories.length,
      });
      window.location.assign('/contact/buy/thanks');
    } catch (err) {
      console.error(err);
      setErrors({
        submit: err instanceof Error ? err.message : '送信に失敗しました。しばらくしてから再度お試しください。',
      });
    } finally {
      setSending(false);
      submitting.current = false;
    }
  };

  const invalid = (key: string) => (errors[key] ? { 'aria-invalid': true, 'aria-describedby': `buy-${key}-error` } : {});
  const errorText = (key: string) =>
    errors[key] ? (
      <p id={`buy-${key}-error`} className={errorClass}>
        {errors[key]}
      </p>
    ) : null;

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <FormStepProgress step={step} />

      {/* Step 1: 機器について */}
      {step === 1 && (
        <div className="space-y-6">
          <h2 className={stepTitleClass}>探している機器</h2>
          <div>
            <p id="buy-categories-label" className={labelClass}>
              検討中のカテゴリ（複数選択できます）
            </p>
            <div role="group" aria-labelledby="buy-categories-label" className="mt-2 flex flex-wrap gap-2">
              {CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={data.categories.includes(opt.value)}
                  onClick={() => toggleCategory(opt.value)}
                  className={`${chipBase} ${data.categories.includes(opt.value) ? chipActive : chipIdle}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="buy-modelDetail" className={labelClass}>
              具体的な機種名（任意）
            </label>
            <input
              id="buy-modelDetail"
              type="text"
              value={data.modelDetail}
              onChange={(e) => update('modelDetail', e.target.value)}
              className={inputBase}
              placeholder="例：ジェントルマックスプロ"
            />
          </div>
          <div>
            <p id="buy-budgetRange-label" className={labelClass}>
              希望予算
              <Required />
            </p>
            <div
              role="group"
              aria-labelledby="buy-budgetRange-label"
              aria-describedby={errors.budgetRange ? 'buy-budgetRange-error' : undefined}
              className="mt-2 flex flex-wrap gap-2"
            >
              {BUDGET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={data.budgetRange === opt.value}
                  onClick={() => update('budgetRange', opt.value)}
                  className={`${chipBase} ${data.budgetRange === opt.value ? chipActive : chipIdle}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {errorText('budgetRange')}
          </div>
        </div>
      )}

      {/* Step 2: 導入について */}
      {step === 2 && (
        <div className="space-y-6">
          <h2 className={stepTitleClass}>導入の時期</h2>
          <div>
            <p id="buy-timing-label" className={labelClass}>
              導入予定時期
            </p>
            <div role="group" aria-labelledby="buy-timing-label" className="mt-2 flex flex-wrap gap-2">
              {TIMING_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={data.timing === opt.value}
                  onClick={() => update('timing', opt.value)}
                  className={`${chipBase} ${data.timing === opt.value ? chipActive : chipIdle}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="buy-notes" className={labelClass}>
              備考・希望条件（任意）
            </label>
            <textarea
              id="buy-notes"
              value={data.notes}
              onChange={(e) => update('notes', e.target.value)}
              rows={4}
              className={textareaClass}
              placeholder="保守の希望、設置場所、付属品の希望など"
            />
          </div>
        </div>
      )}

      {/* Step 3: ご連絡先 */}
      {step === 3 && (
        <div className="space-y-5">
          <div>
            <h2 className={stepTitleClass}>連絡先</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              <span className="nb">入力した連絡先は公開されません。</span>
              <span className="nb">運営からの連絡にだけ使います。</span>
            </p>
          </div>
          <div>
            <label htmlFor="buy-name" className={labelClass}>
              お名前
              <Required />
            </label>
            <input
              id="buy-name"
              type="text"
              value={data.name}
              onChange={(e) => update('name', e.target.value)}
              className={inputBase}
              placeholder="山田 太郎"
              autoComplete="name"
              required
              {...invalid('name')}
            />
            {errorText('name')}
          </div>
          <div>
            <label htmlFor="buy-clinic" className={labelClass}>
              クリニック名（任意）
            </label>
            <p id="buy-clinic-hint" className={hintClass}>
              空欄のままでも相談できます。
            </p>
            <input
              id="buy-clinic"
              type="text"
              value={data.clinicName}
              onChange={(e) => update('clinicName', e.target.value)}
              className={inputBase}
              placeholder="〇〇クリニック"
              autoComplete="organization"
              aria-describedby="buy-clinic-hint"
            />
          </div>
          <div>
            <label htmlFor="buy-email" className={labelClass}>
              メールアドレス
              <Required />
            </label>
            <input
              id="buy-email"
              type="email"
              value={data.email}
              onChange={(e) => update('email', e.target.value)}
              className={inputBase}
              placeholder="example@clinic.jp"
              autoComplete="email"
              required
              {...invalid('email')}
            />
            {errorText('email')}
          </div>
          <div>
            <label htmlFor="buy-phone" className={labelClass}>
              電話番号（任意）
            </label>
            <input
              id="buy-phone"
              type="tel"
              value={data.phone}
              onChange={(e) => update('phone', e.target.value)}
              className={inputBase}
              placeholder="03-1234-5678"
              autoComplete="tel"
            />
          </div>
          {errors.submit && (
            <p
              role="alert"
              className="rounded-input border border-dangerDeep bg-dangerBg px-3.5 py-3 text-sm font-bold leading-relaxed text-dangerDeep"
            >
              {errors.submit}
            </p>
          )}
        </div>
      )}

      {/* 次へ／戻る：SP は画面下（下部バーの上）に固定、PC はフォームの末尾 */}
      <div className="sticky bottom-[calc(64px_+_env(safe-area-inset-bottom))] z-10 -mx-5 flex gap-3 border-t border-line bg-surface px-5 py-3 sm:-mx-8 sm:px-8 lg:static lg:mx-0 lg:px-0 lg:pb-0 lg:pt-6">
        {step > 1 && (
          <button type="button" onClick={handleBack} className="cm-btn-secondary min-w-[96px]">
            戻る
          </button>
        )}
        {step < 3 ? (
          <button type="button" onClick={handleNext} className="cm-btn-primary flex-1">
            次へ
          </button>
        ) : (
          <button type="submit" disabled={sending} className="cm-btn-primary flex-1">
            {sending ? '送信中…' : '相談を送る'}
          </button>
        )}
      </div>
    </form>
  );
}
