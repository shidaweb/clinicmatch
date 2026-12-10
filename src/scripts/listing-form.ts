// 売りたい機器フォーム（新規・編集共通）の動き。
// - 下書き・差し戻しは入力が止まって少し経つと自動保存する（新規は必須4項目がそろった時点で下書きを作る）
// - 写真は下書きができる前は手元に置き、できた後はその場でアップロード・並べ替えする
// - ボタンは1つ：新規・下書き・差し戻しは「申し込む」、審査中・公開中は「変更を保存」

type ConsumableMaster = {
  id: string;
  category_slug: string;
  maker: string;
  model: string;
  name: string;
  is_sterile_sud: boolean;
  is_shot_controlled: boolean;
  has_expiry: boolean;
  prohibit_reuse: boolean;
  shipping_flags: string[] | null;
};

type GridImage = {
  key: string;
  url: string;
  serverId?: string;
  file?: File;
};

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SIZE = 8 * 1024 * 1024;
const MAX_IMAGES = 10;
const AUTOSAVE_DELAY = 1500;

const readJson = async (res: Response) =>
  (await res.json().catch(() => ({}))) as {
    error?: string;
    id?: string;
    image?: { id: string; storage_path: string };
  };

export function initListingForm() {
  const form = document.getElementById('listing-form') as HTMLFormElement | null;
  if (!form) return;

  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
  const statusEl = $<HTMLParagraphElement>('listing-status');
  const autosaveEl = $<HTMLSpanElement>('listing-autosave');
  const imageStatus = $<HTMLParagraphElement>('listing-image-status');
  const imageGrid = $<HTMLDivElement>('listing-image-grid');
  const imageInput = $<HTMLInputElement>('listing-image-input');
  const details = $<HTMLDetailsElement>('listing-details');
  const priceMax = $<HTMLInputElement>('listing-price-max');
  const priceSep = $<HTMLSpanElement>('price-range-sep');
  const priceToggle = $<HTMLButtonElement>('price-range-toggle');
  const kindSelect = $<HTMLSelectElement>('listing-kind');
  const consumableFields = $<HTMLElement>('consumable-fields');
  const masterSelect = $<HTMLSelectElement>('consumable-master-id');
  const openStateSelect = $<HTMLSelectElement>('open-state');
  const expiryInput = $<HTMLInputElement>('expiry-date');
  const shotsInput = $<HTMLInputElement>('remaining-shots');
  const reuseWrap = $<HTMLLabelElement>('reuse-attestation-wrap');
  const reuseInput = $<HTMLInputElement>('reuse-attestation');
  const consumablePreview = $<HTMLParagraphElement>('consumable-preview');
  const consumableWarning = $<HTMLParagraphElement>('consumable-warning');
  const categorySelect = $<HTMLSelectElement>('listing-category');
  const makerInput = $<HTMLInputElement>('listing-maker');
  const modelInput = $<HTMLInputElement>('listing-model');

  let listingId = form.dataset.listingId ?? '';
  const status = form.dataset.status ?? 'new';
  const saveInPlace = status === 'pending_review' || status === 'published';
  const autosaveEnabled = !saveInPlace;
  let images: GridImage[] = (JSON.parse(form.dataset.images || '[]') as { id: string; url: string }[]).map((img) => ({
    key: img.id,
    url: img.url,
    serverId: img.id,
  }));

  // ---------- 表示メッセージ ----------
  const showStatus = (message: string, isError = false) => {
    if (!statusEl) return;
    statusEl.classList.remove('hidden', 'text-danger', 'text-plum-soft');
    statusEl.classList.add(isError ? 'text-danger' : 'text-plum-soft');
    statusEl.textContent = message;
  };
  const showImageStatus = (message: string, isError = false) => {
    if (!imageStatus) return;
    imageStatus.classList.toggle('hidden', !message);
    imageStatus.classList.toggle('text-danger', isError);
    imageStatus.classList.toggle('text-plum-soft', !isError);
    imageStatus.textContent = message;
  };

  // ---------- 希望価格の幅 ----------
  priceToggle?.addEventListener('click', () => {
    const show = priceMax?.classList.contains('hidden') ?? false;
    priceMax?.classList.toggle('hidden', !show);
    priceSep?.classList.toggle('hidden', !show);
    if (!show && priceMax) {
      priceMax.value = '';
      scheduleAutosave();
    }
    priceToggle.textContent = show ? '1つの金額にする' : '金額に幅を持たせる';
    if (show) priceMax?.focus();
  });

  // ---------- たたんだ項目に入力エラーがあれば開く ----------
  form.addEventListener(
    'invalid',
    (event) => {
      if (details && !details.open && details.contains(event.target as Node)) details.open = true;
    },
    true
  );

  // ---------- 送信内容 ----------
  const toPayload = () => {
    const fd = new FormData(form);
    const raw: Record<string, unknown> = Object.fromEntries(fd);
    raw.has_accessories = fd.has('has_accessories');
    raw.negotiable = fd.has('negotiable');
    raw.reuse_attestation = fd.has('reuse_attestation');
    if (priceMax?.classList.contains('hidden')) raw.asking_price_max = '';
    return raw;
  };
  const hasDraftMinimum = () =>
    Boolean(
      categorySelect?.value &&
        makerInput?.value.trim() &&
        modelInput?.value.trim() &&
        (form.querySelector('[name="location_city"]') as HTMLInputElement | null)?.value.trim()
    );

  // ---------- 下書きの作成と保存 ----------
  let creationKey = crypto.randomUUID();
  let creationBody: string | null = null;
  let pendingCreate: Promise<string> | null = null;

  const createDraft = async (payload: Record<string, unknown>) => {
    creationBody ??= JSON.stringify({ ...payload, submit: false });
    const res = await fetch('/api/listings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': creationKey },
      body: creationBody,
    });
    const json = await readJson(res);
    if (!res.ok || !json.id) {
      if (res.status === 400) {
        creationBody = null;
        creationKey = crypto.randomUUID();
      }
      throw new Error(json.error ?? '下書きを作成できませんでした');
    }
    listingId = json.id;
    form.dataset.listingId = listingId;
    // 再読み込みしても続きから編集できるよう、URLを編集画面に置き換える
    history.replaceState(null, '', `/account/listings/${listingId}/edit`);
    await uploadLocalImages();
    return listingId;
  };

  const ensureListing = async (payload: Record<string, unknown>) => {
    if (listingId) return listingId;
    pendingCreate ??= createDraft(payload).finally(() => {
      pendingCreate = null;
    });
    return pendingCreate;
  };

  const patchListing = async (payload: Record<string, unknown>, submit: boolean) => {
    const res = await fetch(`/api/listings/${listingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, submit }),
    });
    const json = await readJson(res);
    if (!res.ok) throw new Error(json.error ?? '保存できませんでした');
  };

  let autosaveTimer: number | undefined;
  let autosaving: Promise<void> | null = null;
  let submitting = false;

  const autosave = async () => {
    if (!autosaveEnabled || submitting || !hasDraftMinimum()) return;
    const payload = toPayload();
    try {
      if (autosaveEl) autosaveEl.textContent = '下書きを保存中…';
      if (listingId) await patchListing(payload, false);
      else await ensureListing(payload);
      const time = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
      if (autosaveEl) autosaveEl.textContent = `下書きを自動保存しました（${time}）`;
    } catch (error) {
      if (autosaveEl)
        autosaveEl.textContent = `自動保存できませんでした：${error instanceof Error ? error.message : ''}`;
    }
  };

  function scheduleAutosave() {
    if (!autosaveEnabled) return;
    window.clearTimeout(autosaveTimer);
    autosaveTimer = window.setTimeout(() => {
      autosaving = autosave().finally(() => {
        autosaving = null;
      });
    }, AUTOSAVE_DELAY);
  }

  form.addEventListener('input', scheduleAutosave);
  form.addEventListener('change', scheduleAutosave);

  // ---------- 写真 ----------
  const serverIds = () => images.map((img) => img.serverId).filter((id): id is string => Boolean(id));

  const imageRequest = async (path: string, init: RequestInit) => {
    const res = await fetch(path, {
      ...init,
      headers: { ...(init.headers ?? {}), 'Idempotency-Key': crypto.randomUUID() },
    });
    const json = await readJson(res);
    if (!res.ok) throw new Error(json.error ?? '写真を更新できませんでした');
    return json;
  };

  const uploadOne = async (item: GridImage) => {
    if (!item.file || !listingId) return;
    const fd = new FormData();
    fd.append('file', item.file);
    const json = await imageRequest(`/api/listings/${listingId}`, { method: 'POST', body: fd });
    if (json.image?.id) {
      item.serverId = json.image.id;
      item.file = undefined;
    }
  };

  // 下書きができる前に選んだ写真をまとめてアップロードし、並び順をそろえる
  async function uploadLocalImages() {
    const local = images.filter((img) => img.file);
    for (let i = 0; i < local.length; i += 1) {
      showImageStatus(`写真をアップロード中… ${i + 1}/${local.length}枚`);
      await uploadOne(local[i]);
    }
    if (local.length) {
      await syncOrder();
      showImageStatus('');
    }
  }

  const syncOrder = async () => {
    const order = serverIds();
    if (!listingId || order.length < 1 || images.some((img) => img.file)) return;
    await imageRequest(`/api/listings/${listingId}/images`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order, coverId: order[0] }),
    });
  };

  let imageBusy = false;
  const runImageAction = async (action: () => Promise<void>) => {
    if (imageBusy) return;
    imageBusy = true;
    try {
      await action();
    } catch (error) {
      showImageStatus(error instanceof Error ? error.message : '写真を更新できませんでした', true);
    } finally {
      imageBusy = false;
      renderImages();
    }
  };

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    showImageStatus('');
    const room = MAX_IMAGES - images.length;
    if (room <= 0) {
      showImageStatus('写真は最大10枚までです。', true);
      return;
    }
    const added: GridImage[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      if (!ALLOWED_TYPES.has(file.type)) {
        showImageStatus('JPEG・PNG・WebPの写真を選んでください。', true);
        continue;
      }
      if (file.size > MAX_SIZE) {
        showImageStatus('1枚あたり8MB以下の写真を選んでください。', true);
        continue;
      }
      added.push({ key: crypto.randomUUID(), url: URL.createObjectURL(file), file });
    }
    images.push(...added);
    renderImages();
    if (!listingId) {
      scheduleAutosave();
      return;
    }
    runImageAction(async () => {
      for (let i = 0; i < added.length; i += 1) {
        showImageStatus(`写真をアップロード中… ${i + 1}/${added.length}枚`);
        await uploadOne(added[i]);
      }
      await syncOrder();
      showImageStatus(added.length ? '写真を保存しました' : '');
    });
  };

  const move = (key: string, to: number) => {
    const from = images.findIndex((img) => img.key === key);
    if (from < 0 || to < 0 || to >= images.length || from === to) return;
    const [item] = images.splice(from, 1);
    images.splice(to, 0, item);
    renderImages();
    if (listingId) runImageAction(syncOrder);
  };

  const remove = (key: string) => {
    const item = images.find((img) => img.key === key);
    if (!item) return;
    if (item.serverId && listingId) {
      runImageAction(async () => {
        await imageRequest(`/api/listings/${listingId}/images/${item.serverId}`, { method: 'DELETE' });
        images = images.filter((img) => img.key !== key);
        await syncOrder();
        showImageStatus('写真を外しました');
      });
      return;
    }
    if (item.file) URL.revokeObjectURL(item.url);
    images = images.filter((img) => img.key !== key);
    renderImages();
  };

  function renderImages() {
    if (!imageGrid) return;
    imageGrid.innerHTML = '';
    images.forEach((item, index) => {
      const tile = document.createElement('div');
      tile.className = 'relative rounded-xl border border-line bg-cream overflow-hidden aspect-square';
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = `出品写真 ${index + 1}`;
      img.className = 'h-full w-full object-cover';
      tile.appendChild(img);
      if (index === 0) {
        const badge = document.createElement('span');
        badge.className = 'absolute left-1.5 top-1.5 rounded-pill bg-plum px-2 py-0.5 text-[10px] text-white';
        badge.textContent = '表紙';
        tile.appendChild(badge);
      }
      const bar = document.createElement('div');
      bar.className = 'absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-plum/75 p-1 text-[10px] text-white';
      const button = (label: string, role: string, title: string) =>
        `<button type="button" data-role="${role}" data-key="${item.key}" title="${title}" class="rounded bg-white/20 px-1.5 py-0.5">${label}</button>`;
      bar.innerHTML = [
        index > 0 ? button('表紙に', 'cover', '表紙にする') : '',
        index > 0 ? button('←', 'left', '前へ') : '',
        index < images.length - 1 ? button('→', 'right', '後ろへ') : '',
        button('外す', 'remove', 'この写真を外す'),
      ].join('');
      tile.appendChild(bar);
      imageGrid.appendChild(tile);
    });
    if (images.length < MAX_IMAGES) {
      const addTile = document.createElement('button');
      addTile.type = 'button';
      addTile.className =
        'aspect-square rounded-xl border border-dashed border-line text-plum-soft text-xs bg-ivory hover:bg-cream';
      addTile.textContent = '＋ 写真を追加';
      addTile.addEventListener('click', () => imageInput?.click());
      imageGrid.appendChild(addTile);
    }
  }

  imageGrid?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button[data-role][data-key]');
    if (!button || imageBusy) return;
    const key = button.getAttribute('data-key') ?? '';
    const index = images.findIndex((img) => img.key === key);
    const role = button.getAttribute('data-role');
    if (role === 'cover') move(key, 0);
    if (role === 'left') move(key, index - 1);
    if (role === 'right') move(key, index + 1);
    if (role === 'remove') remove(key);
  });
  imageInput?.addEventListener('change', () => {
    addFiles(imageInput.files);
    imageInput.value = '';
  });

  // ---------- 消耗品 ----------
  let masters: ConsumableMaster[] = [];
  const isConsumable = () => (kindSelect?.value ?? 'device') !== 'device';
  const selectedMaster = () => masters.find((m) => m.id === masterSelect?.value) ?? null;

  const classifyPreview = () => {
    if (!consumablePreview || !consumableWarning) return;
    consumableWarning.classList.add('hidden');
    consumableWarning.textContent = '';
    if (!isConsumable()) {
      consumablePreview.textContent = '機器本体として登録されます。';
      return;
    }
    const master = selectedMaster();
    if (!master) {
      consumablePreview.textContent = '消耗品マスタを選択してください。';
      return;
    }
    const listingKind = kindSelect?.value ?? 'consumable_valid';
    const expiry = expiryInput?.value ? new Date(`${expiryInput.value}T00:00:00+09:00`) : null;
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const shots = shotsInput?.value ? Number(shotsInput.value) : null;
    const openState = openStateSelect?.value ?? 'sealed';
    const expired = Boolean(master.has_expiry && expiry && expiry < today);
    const shotEmpty = Boolean(master.is_shot_controlled && (shots ?? 0) <= 0);
    const openedSensitive = Boolean(
      (master.is_sterile_sud || master.is_shot_controlled) && (openState === 'opened' || openState === 'used')
    );
    const training = listingKind === 'consumable_expired' || expired || shotEmpty || openedSensitive;
    const kindLabel = training ? '消耗品（期限切れ・研修用）' : '消耗品（期限内）';
    const clinicalLabel = training ? '患者施術不可（研修・デモ用）' : '患者施術可';
    consumablePreview.textContent = `公開カテゴリ: ${kindLabel} / 判定: ${clinicalLabel}`;
    const reasons: string[] = [];
    if (expired) reasons.push('有効期限切れ');
    if (shotEmpty) reasons.push('残ショット0');
    if (openedSensitive) reasons.push('開封済み/使用済み');
    if (reasons.length) {
      consumableWarning.classList.remove('hidden');
      consumableWarning.textContent = `自動補正理由: ${reasons.join('・')}`;
    }
  };

  const applyMasterRules = () => {
    const master = selectedMaster();
    if (expiryInput) expiryInput.required = Boolean(master?.has_expiry);
    if (shotsInput) shotsInput.required = Boolean(master?.is_shot_controlled);
    reuseWrap?.classList.toggle('hidden', !master?.prohibit_reuse);
    if (reuseInput) reuseInput.required = Boolean(master?.prohibit_reuse);
    classifyPreview();
  };

  const renderMasterOptions = () => {
    if (!masterSelect) return;
    const selected = masterSelect.value || masterSelect.dataset.initial || '';
    masterSelect.innerHTML = '<option value="">メーカー・機種名に紐づく品目を選択</option>';
    for (const item of masters) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.name;
      option.selected = item.id === selected;
      masterSelect.appendChild(option);
    }
    masterSelect.dataset.initial = '';
  };

  const loadMasters = async () => {
    if (!isConsumable()) return;
    const params = new URLSearchParams();
    if (categorySelect?.value) params.set('category', categorySelect.value);
    if (makerInput?.value.trim()) params.set('maker', makerInput.value.trim());
    if (modelInput?.value.trim()) params.set('model', modelInput.value.trim());
    try {
      const res = await fetch(`/api/consumables/master?${params.toString()}`);
      const json = (await res.json().catch(() => ({ items: [] }))) as { items?: ConsumableMaster[] };
      masters = json.items ?? [];
    } catch {
      if (consumableWarning) {
        consumableWarning.classList.remove('hidden');
        consumableWarning.textContent = '消耗品マスタを取得できませんでした。時間をおいて再度お試しください。';
      }
    }
    renderMasterOptions();
    applyMasterRules();
  };

  const syncConsumable = () => {
    const consumable = isConsumable();
    consumableFields?.classList.toggle('hidden', !consumable);
    if (masterSelect) masterSelect.required = consumable;
    if (!consumable) {
      if (masterSelect) masterSelect.value = '';
      if (expiryInput) {
        expiryInput.value = '';
        expiryInput.required = false;
      }
      if (shotsInput) {
        shotsInput.value = '';
        shotsInput.required = false;
      }
      if (openStateSelect) openStateSelect.value = 'sealed';
      reuseWrap?.classList.add('hidden');
      if (reuseInput) {
        reuseInput.checked = false;
        reuseInput.required = false;
      }
    }
    classifyPreview();
  };

  kindSelect?.addEventListener('change', () => {
    syncConsumable();
    void loadMasters();
  });
  categorySelect?.addEventListener('change', loadMasters);
  makerInput?.addEventListener('change', loadMasters);
  modelInput?.addEventListener('change', loadMasters);
  masterSelect?.addEventListener('change', applyMasterRules);
  openStateSelect?.addEventListener('change', classifyPreview);
  expiryInput?.addEventListener('change', classifyPreview);
  shotsInput?.addEventListener('input', classifyPreview);

  // ---------- 申し込み・保存 ----------
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting) return;
    submitting = true;
    window.clearTimeout(autosaveTimer);
    const button = form.querySelector('button[type="submit"]') as HTMLButtonElement | null;
    if (button) button.disabled = true;
    showStatus(saveInPlace ? '保存中…' : '申し込み中…');
    try {
      if (autosaving) await autosaving;
      const payload = toPayload();
      if (!listingId) await ensureListing(payload);
      if (images.some((img) => img.file)) await uploadLocalImages();
      await patchListing(payload, !saveInPlace);
      if (saveInPlace) {
        showStatus('保存しました');
      } else {
        window.location.href = '/account/listings/thanks';
        return;
      }
    } catch (error) {
      showStatus(error instanceof Error ? error.message : '保存できませんでした', true);
    } finally {
      submitting = false;
      if (button) button.disabled = false;
    }
  });

  renderImages();
  syncConsumable();
  void loadMasters();
}
