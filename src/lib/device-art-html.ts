/**
 * DeviceArt.astro と同じマークアップを文字列で返す（クライアント側で組み立てるカード用）。
 * スタイルは src/styles/media.css。
 */
import { categoryVisual } from './category-visuals';
import { DEVICE_GLYPHS } from './device-glyphs';
import { categoryName } from './categories';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type DeviceArtInput = {
  category?: string | null;
  kind?: string | null;
  maker?: string | null;
  model?: string | null;
  year?: number | string | null;
  status?: string;
  size?: 'card' | 'thumb' | 'hero';
  plate?: boolean;
};

export function deviceArtHtml({
  category,
  kind = 'device',
  maker,
  model,
  year,
  status = '写真未登録',
  size = 'card',
  plate = true,
}: DeviceArtInput): string {
  const visual = categoryVisual(category, kind ?? 'device');
  const label = kind && kind !== 'device' ? '消耗品' : category ? categoryName(category) : 'その他';
  const aria = [label, maker, model, year ? `${year}年` : null].filter(Boolean).join(' ') + `（${status}）`;
  const text =
    size === 'thumb'
      ? ''
      : `<div class="device-art-top"><span class="device-art-status">${escapeHtml(status)}</span><span class="device-art-readout num">${escapeHtml(visual.readout)}</span></div>
         ${
           plate
             ? `<div class="device-art-plate">${maker ? `<span class="device-art-maker">${escapeHtml(maker)}</span>` : ''}<span class="device-art-model num">${escapeHtml(model || label)}</span>${year ? `<span class="device-art-year num">${escapeHtml(year)}年製</span>` : ''}</div>`
             : `<span class="device-art-cat">${escapeHtml(label)}</span>`
         }`;
  return `<div class="device-art device-art--${size} device-art--${visual.family}${plate ? '' : ' device-art--noplate'}" role="img" aria-label="${escapeHtml(aria)}">
    <svg class="device-art-glyph" viewBox="0 0 160 160" aria-hidden="true" focusable="false">${DEVICE_GLYPHS[visual.glyph]}</svg>${text}</div>`;
}

/** 写真があれば重ね、無ければ代替パネルのみ。読み込み失敗時は bindEquipmentPhotos() が写真を外す。 */
export function equipmentPhotoHtml(
  input: DeviceArtInput & { src?: string | null; alt?: string; ratio?: string; fit?: 'contain' | 'cover' }
): string {
  const { src, alt = '', ratio = '4 / 3', fit = 'contain' } = input;
  const img = src
    ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async" class="eq-photo-img ${fit === 'cover' ? 'is-cover' : 'is-contain'}">`
    : '';
  return `<figure class="eq-photo" style="aspect-ratio:${ratio}" data-eq-photo>${deviceArtHtml(input)}${img}</figure>`;
}

/** EquipmentPhoto.astro のスクリプトと同じ処理（動的に差し込んだ枠にも適用する） */
export function bindEquipmentPhotos(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-eq-photo]').forEach((frame) => {
    const image = frame.querySelector<HTMLImageElement>('img');
    if (!image || image.dataset.bound) return;
    image.dataset.bound = 'true';
    const show = () => {
      if (image.naturalWidth > 0) frame.setAttribute('data-loaded', '');
    };
    const fail = () => {
      frame.removeAttribute('data-loaded');
      frame.setAttribute('data-error', '');
      image.remove();
    };
    image.addEventListener('load', show, { once: true });
    image.addEventListener('error', fail, { once: true });
    if (image.complete) {
      if (image.naturalWidth > 0) show();
      else fail();
    }
  });
}
