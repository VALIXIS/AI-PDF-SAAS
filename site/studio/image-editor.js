import { esc } from './ui.js';

export function openImageEditor({ src, title = 'Edit image', angle = 0, onSave }) {
  document.querySelector('#imageEditorModal')?.remove();
  const state = {
    angle: ((angle % 360) + 360) % 360,
    flipH: false,
    flipV: false,
    brightness: 100,
    contrast: 100,
    cropMode: false,
    crop: null, // { x, y, w, h } normalized 0..1 on the displayed canvas
  };

  const backdrop = document.createElement('div');
  backdrop.id = 'imageEditorModal';
  backdrop.className = 'studio-modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', title);
  backdrop.innerHTML = `
    <div class="studio-modal image-editor-modal">
      <div class="studio-modal-head">
        <h2>${esc(title)}</h2>
        <button type="button" class="quiet modal-close" aria-label="Close">×</button>
      </div>
      <div class="image-editor-toolbar">
        <button type="button" class="secondary" data-ed="rotate">↻ Rotate 90°</button>
        <button type="button" class="secondary" data-ed="flipH">↔ Flip H</button>
        <button type="button" class="secondary" data-ed="flipV">↕ Flip V</button>
        <button type="button" class="secondary" data-ed="cropToggle">✂ Crop</button>
        <button type="button" class="quiet" data-ed="resetCrop" hidden>Reset crop</button>
        <label class="editor-slider"><span>Brightness</span><input type="range" min="50" max="150" value="100" data-ed="brightness"></label>
        <label class="editor-slider"><span>Contrast</span><input type="range" min="50" max="150" value="100" data-ed="contrast"></label>
      </div>
      <div class="image-editor-stage">
        <div class="image-editor-canvas-wrap">
          <canvas class="image-editor-canvas"></canvas>
          <div class="crop-overlay" hidden>
            <div class="crop-box" hidden></div>
          </div>
        </div>
      </div>
      <div class="studio-modal-foot">
        <button type="button" class="quiet modal-cancel">Cancel</button>
        <button type="button" class="primary modal-save">Save changes</button>
      </div>
    </div>
  `;

  const canvas = backdrop.querySelector('.image-editor-canvas');
  const ctx = canvas.getContext('2d');
  const cropOverlay = backdrop.querySelector('.crop-overlay');
  const cropBox = backdrop.querySelector('.crop-box');
  const cropToggleBtn = backdrop.querySelector('[data-ed="cropToggle"]');
  const resetCropBtn = backdrop.querySelector('[data-ed="resetCrop"]');

  const img = new Image();
  img.crossOrigin = 'anonymous';

  const drawPreview = () => {
    if (!img.naturalWidth) return;
    const quarter = state.angle % 180 !== 0;
    const w = quarter ? img.naturalHeight : img.naturalWidth;
    const h = quarter ? img.naturalWidth : img.naturalHeight;
    canvas.width = w;
    canvas.height = h;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.filter = `brightness(${state.brightness}%) contrast(${state.contrast}%)`;
    ctx.translate(w / 2, h / 2);
    ctx.rotate((state.angle * Math.PI) / 180);
    ctx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();
    renderCropBox();
  };

  const renderCropBox = () => {
    if (!state.crop) {
      cropBox.hidden = true;
      resetCropBtn.hidden = true;
      return;
    }
    cropBox.hidden = false;
    resetCropBtn.hidden = false;
    cropBox.style.left = `${state.crop.x * 100}%`;
    cropBox.style.top = `${state.crop.y * 100}%`;
    cropBox.style.width = `${state.crop.w * 100}%`;
    cropBox.style.height = `${state.crop.h * 100}%`;
  };

  img.onload = drawPreview;
  img.src = src;

  backdrop.querySelector('[data-ed="rotate"]').onclick = () => {
    state.angle = (state.angle + 90) % 360;
    state.crop = null;
    drawPreview();
  };
  backdrop.querySelector('[data-ed="flipH"]').onclick = () => {
    state.flipH = !state.flipH;
    drawPreview();
  };
  backdrop.querySelector('[data-ed="flipV"]').onclick = () => {
    state.flipV = !state.flipV;
    drawPreview();
  };
  backdrop.querySelector('[data-ed="brightness"]').oninput = e => {
    state.brightness = Number(e.target.value);
    drawPreview();
  };
  backdrop.querySelector('[data-ed="contrast"]').oninput = e => {
    state.contrast = Number(e.target.value);
    drawPreview();
  };

  cropToggleBtn.onclick = () => {
    state.cropMode = !state.cropMode;
    cropOverlay.hidden = !state.cropMode && !state.crop;
    cropOverlay.classList.toggle('active', state.cropMode);
    cropToggleBtn.classList.toggle('primary', state.cropMode);
    cropToggleBtn.classList.toggle('secondary', !state.cropMode);
  };

  resetCropBtn.onclick = () => {
    state.crop = null;
    renderCropBox();
    if (!state.cropMode) cropOverlay.hidden = true;
  };

  cropOverlay.onpointerdown = e => {
    if (!state.cropMode) return;
    e.preventDefault();
    const rect = cropOverlay.getBoundingClientRect();
    const sx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const sy = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    state.crop = { x: sx, y: sy, w: 0, h: 0 };
    cropOverlay.setPointerCapture(e.pointerId);
    cropOverlay.onpointermove = move => {
      const cx = Math.max(0, Math.min(1, (move.clientX - rect.left) / rect.width));
      const cy = Math.max(0, Math.min(1, (move.clientY - rect.top) / rect.height));
      state.crop = {
        x: Math.min(sx, cx),
        y: Math.min(sy, cy),
        w: Math.abs(cx - sx),
        h: Math.abs(cy - sy),
      };
      renderCropBox();
    };
    cropOverlay.onpointerup = () => {
      cropOverlay.onpointermove = null;
      if (state.crop && (state.crop.w < 0.02 || state.crop.h < 0.02)) {
        state.crop = null;
        renderCropBox();
      }
    };
  };

  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  backdrop.onclick = e => { if (e.target === backdrop) close(); };
  backdrop.querySelector('.modal-close').onclick = close;
  backdrop.querySelector('.modal-cancel').onclick = close;
  document.addEventListener('keydown', onKey);

  backdrop.querySelector('.modal-save').onclick = async () => {
    const outCanvas = document.createElement('canvas');
    const c = state.crop;
    const sx = c ? Math.round(c.x * canvas.width) : 0;
    const sy = c ? Math.round(c.y * canvas.height) : 0;
    const sw = c ? Math.max(1, Math.round(c.w * canvas.width)) : canvas.width;
    const sh = c ? Math.max(1, Math.round(c.h * canvas.height)) : canvas.height;
    outCanvas.width = sw;
    outCanvas.height = sh;
    outCanvas.getContext('2d').drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    const blob = await new Promise(resolve => outCanvas.toBlob(resolve, 'image/png'));
    outCanvas.width = outCanvas.height = 0;
    await onSave?.(blob);
    close();
  };

  document.body.append(backdrop);
}
