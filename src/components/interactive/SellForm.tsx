import { useRef, useState } from 'react';
import FormStepProgress from '~/components/interactive/FormStepProgress';
import { trackGaEvent } from '~/utils/analytics';

const CATEGORY_OPTIONS = [
  { value: '', label: '選択してください' },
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

const MAINTENANCE_OPTIONS = [
  { value: 'maker', label: 'メーカー保守加入中' },
  { value: 'third-party', label: '第三者保守' },
  { value: 'none', label: '未加入' },
  { value: 'unknown', label: '不明' },
];

const YEARS = Array.from({ length: 20 }, (_, i) => new Date().getFullYear() - 10 + i);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

export interface SellFormData {
  category: string;
  machineName: string;
  manufacturedYear: string;
  manufacturedMonth: string;
  usageNotes: string;
  maintenance: string;
  desiredPrice: string;
  notes: string;
  name: string;
  clinicName: string;
  email: string;
  phone: string;
}

const initialData: SellFormData = {
  category: '',
  machineName: '',
  manufacturedYear: '',
  manufacturedMonth: '',
  usageNotes: '',
  maintenance: '',
  desiredPrice: '',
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
const choiceRow =
  'flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-input border border-line-strong bg-surface px-3.5 text-[15px] font-medium text-ink transition-colors duration-150 hover:border-ink-soft has-[:checked]:border-ink has-[:checked]:bg-mist has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-beam';

function Required() {
  return <span className="ml-1.5 text-xs font-bold text-beam-deep">必須</span>;
}

export default function SellForm() {
  const [step, setStep] = useState(1);
  const [data, setData] = useState<SellFormData>(initialData);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const submissionKey = useRef<string | null>(null);
  const submitting = useRef(false);

  const update = (key: keyof SellFormData, value: string) => {
    setData((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: '' }));
  };

  const validateStep1 = () => {
    const e: Record<string, string> = {};
    if (!data.category) e.category = 'カテゴリを選択してください';
    if (!data.machineName.trim()) e.machineName = '機種名・メーカーを入力してください';
    if (!data.manufacturedYear) e.manufacturedYear = '製造年を選択してください';
    if (!data.manufacturedMonth) e.manufacturedMonth = '製造月を選択してください';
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
      formType: 'sell' as const,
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
      trackGaEvent('sell_form_submit', {
        form_type: 'sell',
        category: data.category || 'unknown',
      });
      window.location.assign('/contact/sell/thanks');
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

  const invalid = (key: string) => (errors[key] ? { 'aria-invalid': true, 'aria-describedby': `sell-${key}-error` } : {});
  const errorText = (key: string) =>
    errors[key] ? (
      <p id={`sell-${key}-error`} className={errorClass}>
        {errors[key]}
      </p>
    ) : null;

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <FormStepProgress step={step} />

      {/* Step 1: 機器の情報 */}
      {step === 1 && (
        <div className="space-y-6">
          <h2 className={stepTitleClass}>機器の情報</h2>
          <div>
            <p id="sell-category-label" className={labelClass}>
              カテゴリ
              <Required />
            </p>
            <div
              role="group"
              aria-labelledby="sell-category-label"
              aria-describedby={errors.category ? 'sell-category-error' : undefined}
              className="mt-2 flex flex-wrap gap-2"
            >
              {CATEGORY_OPTIONS.filter((opt) => opt.value).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={data.category === opt.value}
                  onClick={() => update('category', opt.value)}
                  className={`${chipBase} ${data.category === opt.value ? chipActive : chipIdle}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {errorText('category')}
          </div>
          <div>
            <label htmlFor="sell-machineName" className={labelClass}>
              機種名・メーカー
              <Required />
            </label>
            <input
              id="sell-machineName"
              type="text"
              value={data.machineName}
              onChange={(e) => update('machineName', e.target.value)}
              className={inputBase}
              placeholder="例：ジェントルマックスプロ／シネロン・キャンデラ"
              required
              {...invalid('machineName')}
            />
            {errorText('machineName')}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label htmlFor="sell-year" className={labelClass}>
                製造年
                <Required />
              </label>
              <select
                id="sell-year"
                value={data.manufacturedYear}
                onChange={(e) => update('manufacturedYear', e.target.value)}
                className="w-full"
                required
                {...invalid('manufacturedYear')}
              >
                <option value="">年</option>
                {YEARS.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}年
                  </option>
                ))}
              </select>
              {errorText('manufacturedYear')}
            </div>
            <div>
              <label htmlFor="sell-month" className={labelClass}>
                製造月
                <Required />
              </label>
              <select
                id="sell-month"
                value={data.manufacturedMonth}
                onChange={(e) => update('manufacturedMonth', e.target.value)}
                className="w-full"
                required
                {...invalid('manufacturedMonth')}
              >
                <option value="">月</option>
                {MONTHS.map((m) => (
                  <option key={m} value={String(m)}>
                    {m}月
                  </option>
                ))}
              </select>
              {errorText('manufacturedMonth')}
            </div>
          </div>
          <div>
            <label htmlFor="sell-usageNotes" className={labelClass}>
              ショット数・使用状況（任意）
            </label>
            <p id="sell-usageNotes-hint" className={hintClass}>
              分かる範囲で構いません。
            </p>
            <input
              id="sell-usageNotes"
              type="text"
              value={data.usageNotes}
              onChange={(e) => update('usageNotes', e.target.value)}
              className={inputBase}
              placeholder="例：ALEX/YAG 累計 約320万ショット"
              aria-describedby="sell-usageNotes-hint"
            />
          </div>
        </div>
      )}

      {/* Step 2: 機器の状態 */}
      {step === 2 && (
        <div className="space-y-6">
          <h2 className={stepTitleClass}>状態と希望価格</h2>
          <fieldset>
            <legend className={labelClass}>保守契約の状態</legend>
            <div className="mt-1 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
              {MAINTENANCE_OPTIONS.map((opt) => (
                <label key={opt.value} className={choiceRow}>
                  <input
                    type="radio"
                    name="maintenance"
                    value={opt.value}
                    checked={data.maintenance === opt.value}
                    onChange={(e) => update('maintenance', e.target.value)}
                    className="shrink-0"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="sell-desiredPrice" className={labelClass}>
              希望売却価格（任意）
            </label>
            <p id="sell-desiredPrice-hint" className={hintClass}>
              目安で構いません。
            </p>
            <input
              id="sell-desiredPrice"
              type="text"
              value={data.desiredPrice}
              onChange={(e) => update('desiredPrice', e.target.value)}
              className={inputBase}
              placeholder="例：600〜800万円"
              aria-describedby="sell-desiredPrice-hint"
            />
          </div>
          <div>
            <label htmlFor="sell-notes" className={labelClass}>
              備考（任意）
            </label>
            <textarea
              id="sell-notes"
              value={data.notes}
              onChange={(e) => update('notes', e.target.value)}
              rows={4}
              className={textareaClass}
              placeholder="付属品、引き渡しの希望時期など"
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
            <label htmlFor="sell-name" className={labelClass}>
              お名前
              <Required />
            </label>
            <input
              id="sell-name"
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
            <label htmlFor="sell-clinic" className={labelClass}>
              クリニック名（任意）
            </label>
            <input
              id="sell-clinic"
              type="text"
              value={data.clinicName}
              onChange={(e) => update('clinicName', e.target.value)}
              className={inputBase}
              placeholder="〇〇クリニック"
              autoComplete="organization"
            />
          </div>
          <div>
            <label htmlFor="sell-email" className={labelClass}>
              メールアドレス
              <Required />
            </label>
            <input
              id="sell-email"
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
            <label htmlFor="sell-phone" className={labelClass}>
              電話番号（任意）
            </label>
            <input
              id="sell-phone"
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
