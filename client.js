/**
 * Client half of the Qwen-Image studio bundle.
 *
 * Adds a global panel entry to the left sidebar rail and renders the studio
 * page as the central `main` panel selected by the same key. Supports
 * text-to-image (/v1/images/generations) and image-to-image
 * (/v1/images/edits) through the bundle's Host-half routes (same origin /api).
 *
 * Form values, the source image and the last result survive panel switches:
 * they live in a module-level `persisted` object that the component writes on
 * every change and reads back on remount.
 */
window.__ModuleLoader__.load({
  id: 'dsh-qwen-image-studio',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const Fragment = React.Fragment

    const SIZES = ['768x768', '1024x1024', '768x1024', '1024x768', '864x1152', '1152x864']
    const SIZE_LABELS = {
      '768x768': '768 × 768 · 1:1',
      '1024x1024': '1024 × 1024 · 1:1',
      '768x1024': '768 × 1024 · 3:4',
      '1024x768': '1024 × 768 · 4:3',
      '864x1152': '864 × 1152 · 3:4',
      '1152x864': '1152 × 864 · 4:3',
    }
    const MAX_SOURCE_BYTES = 12 * 1024 * 1024
    const HISTORY_PREVIEW_COUNT = 12

    function modelKey(m) {
      return m.provider + '\u0000' + m.id
    }

    function looksLikeImageModel(m) {
      return /image|dall|flux|sdxl|diffusion|imagen|seedream|cogview|kolors|i2i|t2i/i
        .test(String(m.id || '') + ' ' + String(m.name || ''))
    }

    function sizeLabel(value) {
      return SIZE_LABELS[value] || value || ''
    }

    function formatBytes(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return ''
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
      return (bytes / 1024 / 1024).toFixed(2) + ' MB'
    }

    function hostOf(url) {
      try {
        return new URL(url).host
      } catch {
        return String(url || '')
      }
    }

    /** Form + result state that survives unmount (panel switches). */
    let persisted = null

    function apiUrl(pathAndQuery) {
      return new URL('api/qwen-image-studio/' + pathAndQuery, document.baseURI)
    }

    async function api(pathAndQuery, opts) {
      const r = await fetch(apiUrl(pathAndQuery), opts)
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.ok === false) throw new Error(j.error || 'HTTP ' + r.status)
      return j
    }

    function joinImagePath(dir, file) {
      if (!dir) return file
      const sep = dir.includes('\\') ? '\\' : '/'
      return dir.replace(/[\\/]+$/, '') + sep + file
    }

    function svgIcon(size, children) {
      return h('svg', {
        width: size || 16, height: size || 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, style: { flexShrink: 0, display: 'block' },
      }, children)
    }

    function iconSparkles(size) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z' }),
        h('path', { key: 'b', d: 'M19 14l.8 1.8 1.8.8-1.8.8L19 20l-.8-1.6-1.8-.8 1.8-.8L19 14z' }),
      ])
    }

    function iconPhoto(size) {
      return svgIcon(size, [
        h('rect', { key: 'a', x: 3, y: 5, width: 18, height: 14, rx: 2 }),
        h('circle', { key: 'b', cx: 8.5, cy: 10, r: 1.6, fill: 'currentColor', stroke: 'none' }),
        h('path', { key: 'c', d: 'M5 17l5-5 3 3 2-2 4 4' }),
      ])
    }

    function iconUpload(size) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M12 16V4' }),
        h('path', { key: 'b', d: 'M7 9l5-5 5 5' }),
        h('path', { key: 'c', d: 'M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3' }),
      ])
    }

    function iconDownload(size) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M12 4v12' }),
        h('path', { key: 'b', d: 'M7 11l5 5 5-5' }),
        h('path', { key: 'c', d: 'M4 20h16' }),
      ])
    }

    function iconRefresh(size) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M20 12a8 8 0 10-2.3 5.7' }),
        h('path', { key: 'b', d: 'M20 4v6h-6' }),
      ])
    }

    function iconTrash(size) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M4 7h16' }),
        h('path', { key: 'b', d: 'M9 7V4h6v3' }),
        h('path', { key: 'c', d: 'M6 7l1 13h10l1-13' }),
        h('path', { key: 'd', d: 'M10 11v6' }),
        h('path', { key: 'e', d: 'M14 11v6' }),
      ])
    }

    function iconCopy(size) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M9 9h10a1 1 0 011 1v10a1 1 0 01-1 1H9a1 1 0 01-1-1V10a1 1 0 011-1z' }),
        h('path', { key: 'b', d: 'M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1' }),
      ])
    }

    function iconCheck(size) {
      return svgIcon(size, [h('path', { key: 'a', d: 'M5 12l5 5L20 7' })])
    }

    function iconClose(size) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M6 6l12 12' }),
        h('path', { key: 'b', d: 'M18 6L6 18' }),
      ])
    }

    function iconZoom(size) {
      return svgIcon(size, [
        h('circle', { key: 'a', cx: 11, cy: 11, r: 7 }),
        h('path', { key: 'b', d: 'M20 20l-4-4' }),
        h('path', { key: 'c', d: 'M11 8v6' }),
        h('path', { key: 'd', d: 'M8 11h6' }),
      ])
    }

    function iconAlert(size) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'M12 3l10 18H2L12 3z' }),
        h('path', { key: 'b', d: 'M12 9v5' }),
        h('path', { key: 'c', d: 'M12 17h.01' }),
      ])
    }

    function PanelIcon() {
      return iconPhoto(20)
    }

    const STYLE = `
.qis-root { height:100%; width:100%; min-height:0; box-sizing:border-box; container-name:qis; container-type:inline-size;
  color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); font-family:inherit; }
.qis-inner { height:100%; min-height:0; display:flex; flex-direction:column; gap:12px; padding:14px 18px 18px;
  box-sizing:border-box; overflow:hidden; }
.qis-header { display:flex; align-items:center; justify-content:space-between; gap:12px; flex:0 0 auto; padding:2px 2px 0; }
.qis-title { font-size:16px; font-weight:600; margin:0; line-height:1.35; letter-spacing:.01em; }
.qis-workspace { flex:1 1 auto; min-height:0; display:grid; grid-template-columns:minmax(340px, 430px) minmax(0, 1fr);
  gap:14px; align-items:stretch; }
.qis-panel { background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l1); border-radius:14px;
  display:flex; flex-direction:column; min-width:0; min-height:0; overflow:hidden; }
.qis-compose-body { flex:1 1 auto; min-height:0; overflow-y:auto; padding:16px; display:flex; flex-direction:column; gap:14px;
  scrollbar-width:thin; scrollbar-color:var(--dsw-alias-border-l2) transparent; }
.qis-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
.qis-seg { display:inline-flex; padding:3px; gap:2px; border-radius:9px; background:var(--dsw-alias-bg-layer-2);
  border:1px solid var(--dsw-alias-border-l1); align-self:flex-start; }
.qis-seg button { display:inline-flex; align-items:center; gap:6px; border:none; border-radius:6px; background:transparent;
  color:var(--dsw-alias-label-secondary); padding:5px 12px; font-size:12px; line-height:1.4; font-family:inherit; cursor:pointer;
  transition:background .15s, color .15s; }
.qis-seg button:hover { color:var(--dsw-alias-label-primary); }
.qis-seg button.on { background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-label-primary-inverted, #fff); }
.qis-root button:focus-visible, .qis-root a:focus-visible, .qis-modal button:focus-visible, .qis-modal a:focus-visible {
  outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.qis-field { display:flex; flex-direction:column; gap:6px; min-width:0; }
.qis-label-row { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:18px; }
.qis-label { font-size:12px; font-weight:500; color:var(--dsw-alias-label-secondary); line-height:1.4; }
.qis-label-tools { display:flex; align-items:center; gap:8px; flex:0 0 auto; }
.qis-count { font-size:11px; color:var(--dsw-alias-label-secondary); opacity:.75; font-variant-numeric:tabular-nums; }
.qis-link-btn { background:none; border:none; padding:0 2px; margin:0; color:var(--dsw-alias-label-secondary); font-size:11px;
  font-family:inherit; line-height:1.4; cursor:pointer; border-radius:4px; }
.qis-link-btn:hover { color:var(--dsw-alias-label-primary); }
.qis-input, .qis-select, .qis-textarea {
  background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary);
  border:1px solid var(--dsw-alias-border-l2); border-radius:8px; padding:7px 10px;
  font-size:13px; font-family:inherit; box-sizing:border-box; width:100%; line-height:1.45;
  transition:border-color .15s, background .15s; }
.qis-input, .qis-select { height:36px; padding-top:0; padding-bottom:0; }
.qis-select { cursor:pointer; }
.qis-select option { background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); }
.qis-textarea { min-height:96px; resize:vertical; display:block; }
.qis-textarea::placeholder, .qis-input::placeholder { color:var(--dsw-alias-label-secondary); opacity:.65; }
.qis-input:focus, .qis-select:focus, .qis-textarea:focus { outline:none; border-color:var(--dsw-alias-brand-primary); }
.qis-notice, .qis-error { display:flex; gap:8px; align-items:flex-start; padding:8px 10px; border-radius:8px;
  font-size:12px; line-height:1.5; overflow-wrap:anywhere; }
.qis-notice { color:var(--dsw-alias-state-warn-primary);
  background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent);
  border:1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent); }
.qis-error { color:var(--dsw-alias-state-error-primary); white-space:pre-wrap;
  background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  border:1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 28%, transparent); }
.qis-banner-icon { flex:0 0 auto; margin-top:1px; }
.qis-error-text { color:var(--dsw-alias-state-error-primary); font-size:12px; line-height:1.5; }
.qis-result-error { margin:8px 12px 0; flex:0 0 auto; }
.qis-inline-error { display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:11px; line-height:1.5;
  color:var(--dsw-alias-state-error-primary); }
.qis-dropzone { position:relative; border:1px dashed var(--dsw-alias-border-l2); border-radius:10px;
  background:var(--dsw-alias-bg-layer-2); transition:border-color .15s, background .15s; }
.qis-dropzone.dragover { border-color:var(--dsw-alias-brand-primary);
  background:color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-2)); }
.qis-dropzone.has-source { border-style:solid; padding:8px 10px; display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.qis-dropzone-empty { display:flex; align-items:center; justify-content:center; gap:10px; padding:14px 12px;
  cursor:pointer; border-radius:10px; text-align:left; color:var(--dsw-alias-label-secondary); }
.qis-dropzone-empty:hover { color:var(--dsw-alias-label-primary); }
.qis-dropzone-title { font-size:12.5px; font-weight:500; color:var(--dsw-alias-label-primary); line-height:1.4; }
.qis-dropzone-sub { font-size:11px; color:var(--dsw-alias-label-secondary); line-height:1.4; margin-top:2px; }
.qis-srcthumb { width:56px; height:56px; object-fit:cover; border-radius:8px; border:1px solid var(--dsw-alias-border-l1);
  background:var(--dsw-alias-bg-base); display:block; flex:0 0 auto; }
.qis-dropzone-info { display:flex; flex-direction:column; gap:2px; min-width:0; flex:1 1 120px; }
.qis-dropzone-name { font-size:12.5px; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:100%; }
.qis-dropzone-meta { font-size:11px; color:var(--dsw-alias-label-secondary); line-height:1.4; }
.qis-dropzone-actions { display:flex; gap:6px; flex:0 0 auto; flex-wrap:wrap; }
.qis-params { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px 12px; align-items:start; }
.qis-span-2 { grid-column:1 / -1; }
.qis-input-group { display:flex; gap:6px; align-items:center; }
.qis-input-group .qis-input { flex:1 1 auto; min-width:0; }
.qis-input-group .qis-btn-sm { height:36px; }
.qis-button { display:inline-flex; align-items:center; justify-content:center; gap:6px; height:36px; padding:0 16px;
  border-radius:8px; border:1px solid transparent; background:var(--dsw-alias-brand-primary);
  color:var(--dsw-alias-label-primary-inverted, #fff); font-family:inherit; font-size:13px; font-weight:500; line-height:1;
  cursor:pointer; text-decoration:none; box-sizing:border-box; white-space:nowrap;
  transition:opacity .15s, background .15s, border-color .15s, color .15s; }
.qis-button:hover:not(:disabled) { opacity:.9; }
.qis-button:disabled { opacity:.5; cursor:default; }
.qis-button-secondary { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary);
  border-color:var(--dsw-alias-border-l2); }
.qis-button-secondary:hover:not(:disabled) { opacity:1; border-color:var(--dsw-alias-brand-primary); }
.qis-danger { background:var(--dsw-alias-state-error-primary); color:var(--dsw-alias-label-primary-inverted, #fff); }
.qis-btn-sm { height:32px; padding:0 10px; font-size:12px; border-radius:7px; }
.qis-generate-btn { min-width:116px; }
.qis-icon-btn { display:inline-flex; align-items:center; justify-content:center; width:28px; height:28px; padding:0;
  border:none; border-radius:6px; background:transparent; color:var(--dsw-alias-label-secondary); cursor:pointer; flex:0 0 auto;
  transition:background .15s, color .15s; }
.qis-icon-btn:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.qis-icon-btn:disabled { opacity:.45; cursor:default; }
.qis-icon-btn-sm { width:24px; height:24px; }
.qis-icon-btn.copied { color:var(--dsw-alias-state-success-primary); }
.qis-icon-btn.spinning svg { animation:qis-spin 1s linear infinite; }
.qis-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.qis-hint { font-size:11px; line-height:1.55; color:var(--dsw-alias-label-secondary); }
.qis-preview-stage { position:relative; flex:1 1 0; min-height:220px; margin:12px 12px 0; border-radius:10px;
  border:1px solid var(--dsw-alias-border-l1); display:flex; align-items:center; justify-content:center; overflow:hidden;
  background:radial-gradient(ellipse at 50% 35%, color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent), transparent 65%), var(--dsw-alias-bg-layer-2); }
.qis-preview-stage.is-clickable { cursor:zoom-in; }
.qis-img { max-width:100%; max-height:100%; width:auto; height:auto; object-fit:contain; display:block; border-radius:6px; }
.qis-preview-hint { position:absolute; right:10px; bottom:10px; display:inline-flex; align-items:center; gap:5px;
  padding:4px 8px; border-radius:6px; background:var(--dsw-alias-bg-overlay); color:var(--dsw-alias-label-primary);
  border:1px solid var(--dsw-alias-border-l1); font-size:11px; opacity:0; transition:opacity .15s; pointer-events:none; }
.qis-preview-stage:hover .qis-preview-hint, .qis-preview-stage:focus-visible .qis-preview-hint { opacity:1; }
.qis-empty-state { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px;
  padding:24px; text-align:center; color:var(--dsw-alias-label-secondary); }
.qis-empty-icon { width:56px; height:56px; border-radius:16px; display:flex; align-items:center; justify-content:center;
  background:color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1));
  color:var(--dsw-alias-brand-primary);
  border:1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); }
.qis-empty-title { font-size:13px; font-weight:500; color:var(--dsw-alias-label-primary); line-height:1.5; }
.qis-empty-sub { font-size:12px; color:var(--dsw-alias-label-secondary); line-height:1.5; }
.qis-busy-overlay { position:absolute; inset:0; z-index:2; display:flex; flex-direction:column; align-items:center;
  justify-content:center; gap:8px; padding:16px; text-align:center;
  background:color-mix(in srgb, var(--dsw-alias-bg-base) 72%, transparent); backdrop-filter:blur(2px); }
.qis-busy-text { display:inline-flex; align-items:center; gap:8px; font-size:13px; font-weight:500;
  color:var(--dsw-alias-label-primary); font-variant-numeric:tabular-nums; }
.qis-busy-sub { font-size:11px; color:var(--dsw-alias-label-secondary); line-height:1.5; max-width:260px; }
.qis-progress { position:absolute; top:0; left:0; right:0; height:2px; overflow:hidden; z-index:3; pointer-events:none; }
.qis-progress::after { content:''; position:absolute; top:0; bottom:0; width:40%;
  background:var(--dsw-alias-brand-primary); animation:qis-progress 1.3s ease-in-out infinite; }
.qis-spinner { width:14px; height:14px; border-radius:50%; box-sizing:border-box; display:inline-block; flex:0 0 auto;
  border:2px solid color-mix(in srgb, currentColor 30%, transparent); border-top-color:currentColor;
  animation:qis-spin .8s linear infinite; }
.qis-spinner-lg { width:24px; height:24px; border-width:2.5px; }
.qis-result-bar { padding:10px 14px 12px; display:flex; flex-direction:column; gap:8px;
  border-bottom:1px solid var(--dsw-alias-border-l1); flex:0 0 auto; }
.qis-chips { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.qis-chip { display:inline-flex; align-items:center; gap:4px; height:22px; padding:0 8px; border-radius:999px;
  background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l1); font-size:11px;
  line-height:1; color:var(--dsw-alias-label-secondary); white-space:nowrap; }
.qis-path-row { display:flex; align-items:center; gap:4px; min-width:0; }
.qis-path-label { font-size:11px; color:var(--dsw-alias-label-secondary); flex:0 0 auto; white-space:nowrap; }
.qis-path { font-size:11px; color:var(--dsw-alias-label-primary); overflow:hidden; text-overflow:ellipsis;
  white-space:nowrap; flex:1 1 auto; min-width:0; opacity:.85;
  font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.qis-result-actions { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.qis-history-block { flex:0 1 auto; min-height:0; max-height:42%; display:flex; flex-direction:column; gap:8px;
  padding:10px 14px 12px; }
.qis-history-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex:0 0 auto; }
.qis-history-title { display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:600;
  color:var(--dsw-alias-label-primary); line-height:1.4; }
.qis-badge { display:inline-flex; align-items:center; justify-content:center; min-width:18px; height:18px; padding:0 5px;
  border-radius:999px; background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l1);
  font-size:10px; font-weight:500; color:var(--dsw-alias-label-secondary); font-variant-numeric:tabular-nums; box-sizing:border-box; }
.qis-hist-scroll { flex:1 1 auto; min-height:0; overflow-y:auto; overflow-x:hidden; padding:1px 2px 2px 0;
  scrollbar-width:thin; scrollbar-color:var(--dsw-alias-border-l2) transparent; }
.qis-hist-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(76px, 1fr)); gap:8px; }
.qis-thumb-wrap { position:relative; aspect-ratio:1 / 1; min-width:0; }
.qis-thumb { display:block; width:100%; height:100%; box-sizing:border-box; padding:0; overflow:hidden; position:relative;
  border:1px solid var(--dsw-alias-border-l1); border-radius:8px; cursor:pointer;
  background:var(--dsw-alias-bg-layer-2); transition:border-color .15s; }
.qis-thumb:hover { border-color:var(--dsw-alias-brand-primary); }
.qis-thumb.selected { border-color:var(--dsw-alias-brand-primary);
  box-shadow:0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, transparent); }
.qis-thumb img { width:100%; height:100%; object-fit:cover; display:block; }
.qis-tag { position:absolute; left:4px; bottom:4px; font-size:9px; line-height:1.4; padding:1px 4px; border-radius:4px;
  background:var(--dsw-alias-bg-overlay); color:var(--dsw-alias-label-primary); border:1px solid var(--dsw-alias-border-l1); }
.qis-thumb-del { display:none; position:absolute; top:4px; right:4px; z-index:1; width:20px; height:20px; padding:0;
  border:1px solid var(--dsw-alias-border-l1); border-radius:50%; cursor:pointer; align-items:center; justify-content:center;
  font-size:14px; font-weight:600; line-height:1; background:var(--dsw-alias-bg-overlay); color:var(--dsw-alias-label-primary);
  box-sizing:border-box; }
.qis-thumb-wrap:hover .qis-thumb-del, .qis-thumb-wrap:focus-within .qis-thumb-del { display:flex; }
.qis-thumb-del:hover, .qis-thumb-del:focus-visible { background:var(--dsw-alias-state-error-primary);
  color:var(--dsw-alias-label-primary-inverted, #fff); border-color:var(--dsw-alias-state-error-primary); outline:none; }
.qis-history-empty { font-size:12px; color:var(--dsw-alias-label-secondary); padding:4px 0 2px; line-height:1.5; }
.qis-more-btn { align-self:center; color:var(--dsw-alias-brand-primary); font-size:11.5px; padding:2px 6px; }
.qis-modal-backdrop { position:fixed; inset:0; z-index:10000; display:flex; align-items:center; justify-content:center;
  padding:24px; box-sizing:border-box; overflow:auto;
  background:color-mix(in srgb, var(--dsw-alias-bg-base) 80%, transparent); backdrop-filter:blur(4px); }
.qis-modal { background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l2); border-radius:14px;
  box-sizing:border-box; color:var(--dsw-alias-label-primary); overflow:hidden; }
.qis-lightbox { width:min(94vw, 1280px); max-height:94vh; display:flex; flex-direction:column; }
.qis-modal-head { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px 10px 16px;
  border-bottom:1px solid var(--dsw-alias-border-l1); flex:0 0 auto; }
.qis-modal-title { font-size:13px; font-weight:500; line-height:1.4; margin:0; overflow:hidden; text-overflow:ellipsis;
  white-space:nowrap; min-width:0; }
.qis-modal-actions { display:flex; align-items:center; gap:6px; flex:0 0 auto; }
.qis-lightbox-stage { flex:1 1 auto; min-height:0; display:flex; align-items:center; justify-content:center;
  padding:14px; overflow:auto; background:var(--dsw-alias-bg-base); }
.qis-lightbox-img { max-width:100%; max-height:calc(94vh - 110px); object-fit:contain; display:block; border-radius:6px; }
.qis-confirm-dialog { width:min(400px, 92vw); padding:20px; display:flex; flex-direction:column; align-items:center;
  gap:10px; text-align:center; }
.qis-confirm-icon { width:44px; height:44px; border-radius:50%; display:flex; align-items:center; justify-content:center;
  color:var(--dsw-alias-state-error-primary);
  background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }
.qis-confirm-title { font-size:15px; font-weight:600; margin:0; line-height:1.4; }
.qis-confirm-desc { font-size:12.5px; color:var(--dsw-alias-label-secondary); line-height:1.6; margin:0; }
.qis-confirm-thumb { width:72px; height:72px; object-fit:cover; border-radius:8px; border:1px solid var(--dsw-alias-border-l1);
  background:var(--dsw-alias-bg-layer-2); display:block; }
.qis-confirm-actions { display:flex; justify-content:center; gap:8px; width:100%; margin-top:6px; }
@keyframes qis-spin { to { transform:rotate(360deg); } }
@keyframes qis-progress { 0% { left:-40%; } 100% { left:100%; } }
@container qis (max-width: 820px) {
  .qis-inner { overflow:auto; }
  .qis-workspace { flex:0 0 auto; display:flex; flex-direction:column; }
  .qis-compose { flex:0 0 auto; }
  .qis-compose-body { overflow:visible; }
  .qis-result { flex:0 0 auto; overflow:visible; }
  .qis-preview-stage { flex:0 0 auto; height:min(56vh, 520px); min-height:240px; }
  .qis-history-block { max-height:none; flex:0 0 auto; }
  .qis-hist-scroll { max-height:260px; }
}
@container qis (max-width: 520px) {
  .qis-inner { padding:12px; }
  .qis-result-bar { padding:10px 12px; }
  .qis-history-block { padding:10px 12px 12px; }
  .qis-preview-stage { margin:10px 10px 0; }
}
@media (prefers-reduced-motion: reduce) {
  .qis-spinner, .qis-icon-btn.spinning svg, .qis-progress::after { animation:none; }
}
@media (hover: none) {
  .qis-thumb-del { display:flex; }
}
`

    function makeStudioPanel(t) {
      function StudioPanel() {
        const [mode, setMode] = React.useState(() => (persisted && persisted.mode) || 't2i')
        const [dshModel, setDshModel] = React.useState(() => (persisted && persisted.model) || '')
        const [models, setModels] = React.useState([])
        const [modelsLoaded, setModelsLoaded] = React.useState(false)
        const [modelsErr, setModelsErr] = React.useState(false)
        const [prompt, setPrompt] = React.useState(() => (persisted && persisted.prompt) || '')
        const [size, setSize] = React.useState(() => (persisted && persisted.size) || SIZES[0])
        const [steps, setSteps] = React.useState(() => (persisted && persisted.steps) || '20')
        const [seed, setSeed] = React.useState(() => (persisted && persisted.seed) || '')
        const [neg, setNeg] = React.useState(() => (persisted && persisted.neg) || '')
        const [strength, setStrength] = React.useState(() => (persisted && persisted.strength) || '')
        const [source, setSource] = React.useState(() => (persisted && persisted.source) || null)
        const [image, setImage] = React.useState(() => (persisted && persisted.image) || null)
        const [busy, setBusy] = React.useState(false)
        const [busySince, setBusySince] = React.useState(0)
        const [elapsed, setElapsed] = React.useState('')
        const [error, setError] = React.useState('')
        const [resultError, setResultError] = React.useState('')
        const [history, setHistory] = React.useState([])
        const [histErr, setHistErr] = React.useState(false)
        const [histLoading, setHistLoading] = React.useState(false)
        const [imageDir, setImageDir] = React.useState('')
        const [dead, setDead] = React.useState(() => new Set())
        const [showAllHistory, setShowAllHistory] = React.useState(false)
        const [zoom, setZoom] = React.useState(false)
        const [pendingDelete, setPendingDelete] = React.useState(null)
        const [dragOver, setDragOver] = React.useState(false)
        const [copied, setCopied] = React.useState('')
        const abortRef = React.useRef(null)
        const generatingRef = React.useRef(false)
        const fileRef = React.useRef(null)
        const copyTimer = React.useRef(null)

        React.useEffect(() => {
          persisted = { mode, model: dshModel, prompt, size, steps, seed, neg, strength, source, image }
        }, [mode, dshModel, prompt, size, steps, seed, neg, strength, source, image])

        const refreshModels = React.useCallback(() => api('models').then(j => {
          const list = Array.isArray(j.models) ? j.models : []
          setModels(prev => JSON.stringify(prev) === JSON.stringify(list) ? prev : list)
          setModelsLoaded(true)
          setModelsErr(false)
          setDshModel(prev => {
            if (prev && list.some(m => modelKey(m) === prev)) return prev
            const pick = list.find(looksLikeImageModel) || list[0]
            return pick ? modelKey(pick) : ''
          })
          return list
        }).catch(() => {
          setModelsErr(true)
          return null
        }), [])

        const markDead = React.useCallback(file => {
          setDead(prev => { const n = new Set(prev); n.add(file); return n })
        }, [])

        const loadHistory = React.useCallback(() => {
          setHistLoading(true)
          return api('history')
            .then(j => {
              setHistory(Array.isArray(j.entries) ? j.entries : [])
              setHistErr(false)
              if (typeof j.imageDir === 'string') setImageDir(j.imageDir)
            })
            .catch(() => setHistErr(true))
            .finally(() => setHistLoading(false))
        }, [])

        React.useEffect(() => {
          refreshModels()
          loadHistory()
          const timer = window.setInterval(refreshModels, 5000)
          const onFocus = () => { refreshModels(); loadHistory() }
          window.addEventListener('focus', onFocus)
          return () => {
            window.clearInterval(timer)
            window.removeEventListener('focus', onFocus)
          }
        }, [refreshModels, loadHistory])

        const selectedModel = models.find(m => modelKey(m) === dshModel)

        React.useEffect(() => {
          if (!busy) return undefined
          const id = window.setInterval(() => {
            setElapsed(((Date.now() - busySince) / 1000).toFixed(0) + 's')
          }, 500)
          return () => { window.clearInterval(id) }
        }, [busy, busySince])

        React.useEffect(() => {
          if (!zoom && !pendingDelete) return undefined
          const onKey = e => {
            if (e.key !== 'Escape') return
            if (zoom) setZoom(false)
            else if (pendingDelete) setPendingDelete(null)
          }
          window.addEventListener('keydown', onKey)
          return () => window.removeEventListener('keydown', onKey)
        }, [zoom, pendingDelete])

        React.useEffect(() => () => {
          if (copyTimer.current) window.clearTimeout(copyTimer.current)
        }, [])

        function switchMode(next) {
          if (next === mode) return
          setMode(next)
          setError('')
          setDragOver(false)
        }

        function pickFile() {
          if (fileRef.current) fileRef.current.click()
        }

        function handleFile(file) {
          if (!file) return
          const allowedType = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].indexOf(file.type) !== -1
          const looksImage = /\.(png|jpe?g|webp)$/i.test(file.name || '')
          if (!allowedType && !looksImage) {
            setError(t('notImage'))
            return
          }
          if (file.size > MAX_SOURCE_BYTES) {
            setError(t('sourceTooBig'))
            return
          }
          const reader = new FileReader()
          reader.onload = () => {
            setError('')
            setSource({ dataUrl: String(reader.result), name: file.name || 'image', size: file.size })
          }
          reader.onerror = () => setError(t('readFailed'))
          reader.readAsDataURL(file)
        }

        function onFile(e) {
          const file = e.target.files && e.target.files[0]
          e.target.value = ''
          if (file) handleFile(file)
        }

        function onPaste(e) {
          if (mode !== 'i2i') return
          const items = e.clipboardData && e.clipboardData.items
          if (!items) return
          for (let i = 0; i < items.length; i++) {
            const item = items[i]
            if (item && item.kind === 'file' && /^image\//i.test(item.type || '')) {
              const file = item.getAsFile && item.getAsFile()
              if (file) {
                e.preventDefault()
                handleFile(file)
                break
              }
            }
          }
        }

        function onRootDragOver(e) {
          if (mode !== 'i2i') return
          e.preventDefault()
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
        }

        function onRootDrop(e) {
          if (mode === 'i2i') e.preventDefault()
        }

        async function copyText(text, key) {
          if (!text) return
          try {
            if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
              throw new Error('clipboard unavailable')
            }
            await navigator.clipboard.writeText(text)
            setCopied(key)
            setResultError('')
            if (copyTimer.current) window.clearTimeout(copyTimer.current)
            copyTimer.current = window.setTimeout(() => {
              setCopied(current => (current === key ? '' : current))
            }, 1600)
          } catch {
            setResultError(t('copyFailed'))
          }
        }

        function onPromptKeyDown(e) {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !(e.nativeEvent && e.nativeEvent.isComposing)) {
            e.preventDefault()
            generate()
          }
        }

        async function generate() {
          if (generatingRef.current || !prompt.trim()) return
          if (mode === 'i2i' && !source) {
            setError(t('needSource'))
            return
          }
          generatingRef.current = true
          setBusy(true); setBusySince(Date.now()); setError(''); setResultError(''); setElapsed('')
          const ctrl = new AbortController()
          abortRef.current = ctrl
          const requestMode = mode
          try {
            const fresh = await refreshModels()
            if (ctrl.signal.aborted) return
            const available = fresh === null ? models : fresh
            let picked = available.find(m => modelKey(m) === dshModel)
            if (!picked) {
              picked = available.find(looksLikeImageModel) || available[0]
              if (picked) setDshModel(modelKey(picked))
            }
            if (!picked) {
              setError(t('needModel'))
              return
            }
            const stepsN0 = parseInt(steps, 10)
            const stepsN = Math.min(200, Math.max(1, Number.isFinite(stepsN0) ? stepsN0 : 20))
            setSteps(String(stepsN))
            const body = { prompt, size, steps: stepsN, provider: picked.provider, modelId: picked.id }
            const seedN = parseInt(seed, 10)
            if (Number.isFinite(seedN)) body.seed = seedN
            if (neg.trim()) body.negativePrompt = neg
            const strengthN0 = parseFloat(strength)
            if (requestMode === 'i2i' && Number.isFinite(strengthN0)) {
              const strengthN = Math.min(1, Math.max(0.05, strengthN0))
              setStrength(String(strengthN))
              body.strength = strengthN
            }
            if (requestMode === 'i2i') {
              body.imageBase64 = source.dataUrl
              body.sourceName = source.name
            }
            const j = await api(requestMode === 'i2i' ? 'edit' : 'generate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
              signal: ctrl.signal,
            })
            setImage({
              src: j.image.dataUrl,
              fileName: j.image.fileName,
              size: j.image.size,
              elapsedMs: j.image.elapsedMs,
              endpoint: j.image.endpoint,
              time: Date.now(),
              prompt: prompt,
              mode: requestMode,
              savedPath: j.savedPath || '',
            })
            loadHistory()
          } catch (e) {
            if (!(e && e.name === 'AbortError')) setError(String((e && e.message) || e))
          } finally {
            if (abortRef.current === ctrl) {
              abortRef.current = null
              generatingRef.current = false
              setBusy(false)
            }
          }
        }

        function cancelGeneration() {
          if (abortRef.current) abortRef.current.abort()
        }

        function pickHistory(entry) {
          if (!entry || !entry.file) return
          setImage({
            src: apiUrl('file?name=' + encodeURIComponent(entry.file)).toString(),
            fileName: entry.file,
            size: entry.size || '',
            elapsedMs: entry.ms || 0,
            time: entry.time || 0,
            prompt: entry.prompt || '',
            mode: entry.mode || 't2i',
            savedPath: typeof imageDir === 'string' && imageDir ? joinImagePath(imageDir, entry.file) : '',
          })
          setError('')
          setResultError('')
        }

        function reusePrompt(item) {
          if (!item || typeof item.prompt !== 'string' || !item.prompt) return
          setPrompt(item.prompt)
          if (item.mode === 't2i' || item.mode === 'i2i') setMode(item.mode)
          setError('')
        }

        async function deleteHistory(entry) {
          if (!entry || !entry.file) return
          try {
            await api('delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: entry.file }),
            })
            setHistory(prev => prev.filter(item => item.file !== entry.file))
            setDead(prev => {
              if (!prev.has(entry.file)) return prev
              const next = new Set(prev)
              next.delete(entry.file)
              return next
            })
            setImage(prev => (prev && prev.fileName === entry.file ? null : prev))
            setZoom(false)
          } catch (e) {
            setResultError(String((e && e.message) || e))
          }
        }

        const visibleHistory = history.filter(entry => !dead.has(entry.file))
        const shownHistory = showAllHistory ? visibleHistory : visibleHistory.slice(0, HISTORY_PREVIEW_COUNT)
        const savedImagePath = image ? (image.savedPath || joinImagePath(imageDir, image.fileName)) : ''

        return h(Fragment, null,
          h('style', null, STYLE),
          h('div', { className: 'qis-root' },
            h('div', {
              className: 'qis-inner', onPaste: onPaste, onDragOver: onRootDragOver, onDrop: onRootDrop,
            },
              h('div', { className: 'qis-header' },
                h('h1', { className: 'qis-title' }, t('title')),
              ),
              h('div', { className: 'qis-workspace' },
                h('section', { className: 'qis-panel qis-compose' },
                  h('div', { className: 'qis-compose-body' },
                    h('div', { className: 'qis-seg', role: 'group', 'aria-label': t('modeT2i') + ' / ' + t('modeI2i') },
                      h('button', {
                        type: 'button', className: mode === 't2i' ? 'on' : '', 'aria-pressed': mode === 't2i',
                        onClick: () => switchMode('t2i'),
                      }, iconSparkles(14), t('modeT2i')),
                      h('button', {
                        type: 'button', className: mode === 'i2i' ? 'on' : '', 'aria-pressed': mode === 'i2i',
                        onClick: () => switchMode('i2i'),
                      }, iconPhoto(14), t('modeI2i')),
                    ),
                    h('div', { className: 'qis-field' },
                      h('label', { className: 'qis-label', htmlFor: 'qis-model' }, t('address')),
                      h('select', {
                        id: 'qis-model', className: 'qis-select', value: dshModel, 'aria-label': t('address'),
                        onChange: e => { setDshModel(e.target.value); setError('') },
                      },
                        models.length === 0
                          ? h('option', { value: '' },
                            modelsErr ? t('modelsError') : (!modelsLoaded ? t('loadingModels') : t('noModels')))
                          : null,
                        models.map(m => h('option', { key: modelKey(m), value: modelKey(m) },
                          m.provider + ' / ' + (m.name || m.id))),
                      ),
                      modelsErr && models.length === 0
                        ? h('div', { className: 'qis-inline-error' },
                          h('span', null, t('modelsError')),
                          h('button', {
                            type: 'button', className: 'qis-link-btn',
                            onClick: () => { setModelsErr(false); refreshModels() },
                          }, t('retry')))
                        : null,
                    ),
                    selectedModel && !looksLikeImageModel(selectedModel)
                      ? h('div', { className: 'qis-notice', role: 'status' },
                        h('span', { className: 'qis-banner-icon' }, iconAlert(15)),
                        h('span', null, t('imageModelWarning')))
                      : null,
                    h('div', { className: 'qis-field' },
                      h('div', { className: 'qis-label-row' },
                        h('label', { className: 'qis-label', htmlFor: 'qis-prompt' }, mode === 'i2i' ? t('promptI2i') : t('prompt')),
                        h('div', { className: 'qis-label-tools' },
                          prompt
                            ? h('button', {
                              type: 'button', className: 'qis-link-btn', onClick: () => setPrompt(''),
                            }, t('clear'))
                            : null,
                          h('span', { className: 'qis-count' }, t('characterCount').replace('{count}', String(prompt.length))),
                        ),
                      ),
                      h('textarea', {
                        id: 'qis-prompt', className: 'qis-textarea', value: prompt,
                        placeholder: mode === 'i2i' ? t('i2iPromptPlaceholder') : t('promptPlaceholder'),
                        onChange: e => setPrompt(e.target.value),
                        onKeyDown: onPromptKeyDown,
                      }),
                    ),
                    h('div', { className: 'qis-field' },
                      h('label', { className: 'qis-label', htmlFor: 'qis-neg' }, t('negative')),
                      h('textarea', {
                        id: 'qis-neg', className: 'qis-textarea', value: neg,
                        placeholder: t('negativePlaceholder'),
                        onChange: e => setNeg(e.target.value),
                      }),
                    ),
                    mode === 'i2i'
                      ? h('div', { className: 'qis-field' },
                        h('span', { className: 'qis-label' }, t('sourceImage')),
                        h('div', {
                          className: 'qis-dropzone' + (source ? ' has-source' : '') + (dragOver ? ' dragover' : ''),
                          onDragEnter: e => { e.preventDefault(); setDragOver(true) },
                          onDragOver: e => {
                            e.preventDefault()
                            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
                            setDragOver(true)
                          },
                          onDragLeave: e => {
                            if (!(e.currentTarget && e.currentTarget.contains(e.relatedTarget))) setDragOver(false)
                          },
                          onDrop: e => {
                            e.preventDefault()
                            e.stopPropagation()
                            setDragOver(false)
                            const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]
                            if (f) handleFile(f)
                          },
                        },
                          source
                            ? [
                              h('img', { key: 'thumb', className: 'qis-srcthumb', src: source.dataUrl, alt: source.name }),
                              h('div', { key: 'info', className: 'qis-dropzone-info' },
                                h('span', { className: 'qis-dropzone-name', title: source.name }, source.name),
                                h('span', { className: 'qis-dropzone-meta' },
                                  t('sourceReady') + (source.size ? ' · ' + formatBytes(source.size) : '')),
                              ),
                              h('div', { key: 'actions', className: 'qis-dropzone-actions' },
                                h('button', {
                                  type: 'button', className: 'qis-button qis-button-secondary qis-btn-sm', onClick: pickFile,
                                }, t('changeImage')),
                                h('button', {
                                  type: 'button', className: 'qis-button qis-button-secondary qis-btn-sm',
                                  onClick: () => setSource(null),
                                }, t('removeImage')),
                              ),
                            ]
                            : h('div', {
                              className: 'qis-dropzone-empty', role: 'button', tabIndex: 0,
                              onClick: pickFile,
                              onKeyDown: e => {
                                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickFile() }
                              },
                            },
                              iconUpload(20),
                              h('div', null,
                                h('div', { className: 'qis-dropzone-title' }, t('chooseImageHint')),
                                h('div', { className: 'qis-dropzone-sub' }, t('chooseImageSub')),
                              ),
                            ),
                          h('input', {
                            ref: fileRef, type: 'file', accept: 'image/png,image/jpeg,image/webp',
                            style: { display: 'none' }, onChange: onFile,
                          }),
                        ),
                      )
                      : null,
                    h('div', { className: 'qis-params' },
                      h('div', { className: 'qis-field' },
                        h('label', { className: 'qis-label', htmlFor: 'qis-size' }, t('size')),
                        h('select', {
                          id: 'qis-size', className: 'qis-select', value: size,
                          onChange: e => setSize(e.target.value),
                        },
                          SIZES.map(s => h('option', { key: s, value: s }, sizeLabel(s)))),
                      ),
                      h('div', { className: 'qis-field' },
                        h('label', { className: 'qis-label', htmlFor: 'qis-steps' }, t('steps')),
                        h('input', {
                          id: 'qis-steps', className: 'qis-input', type: 'number', min: 1, max: 200,
                          value: steps, onChange: e => setSteps(e.target.value),
                        }),
                      ),
                      h('div', { className: 'qis-field' + (mode === 'i2i' ? '' : ' qis-span-2') },
                        h('label', { className: 'qis-label', htmlFor: 'qis-seed' }, t('seed')),
                        h('div', { className: 'qis-input-group' },
                          h('input', {
                            id: 'qis-seed', className: 'qis-input', type: 'number', step: 1, value: seed,
                            placeholder: t('seedPlaceholder'), onChange: e => setSeed(e.target.value),
                          }),
                          h('button', {
                            type: 'button', className: 'qis-button qis-button-secondary qis-btn-sm',
                            title: t('randomSeed'), 'aria-label': t('randomSeed'),
                            onClick: () => setSeed(String(Math.floor(Math.random() * 1000000000))),
                          }, t('randomSeed')),
                        ),
                      ),
                      mode === 'i2i'
                        ? h('div', { className: 'qis-field' },
                          h('label', { className: 'qis-label', htmlFor: 'qis-strength' }, t('strength')),
                          h('input', {
                            id: 'qis-strength', className: 'qis-input', type: 'number', min: 0.05, max: 1, step: 0.05,
                            value: strength, placeholder: t('strengthPlaceholder'),
                            onChange: e => setStrength(e.target.value),
                          }),
                        )
                        : null,
                    ),
                    h('div', { className: 'qis-actions' },
                      h('button', {
                        type: 'button', className: 'qis-button qis-generate-btn',
                        disabled: busy || !prompt.trim(), onClick: generate,
                      },
                        busy ? h('span', { className: 'qis-spinner', 'aria-hidden': true }) : iconSparkles(15),
                        busy
                          ? t('generating') + (elapsed ? ' ' + elapsed : '')
                          : (mode === 'i2i' ? t('generateEdit') : t('generate')),
                      ),
                      busy
                        ? h('button', {
                          type: 'button', className: 'qis-button qis-button-secondary', onClick: cancelGeneration,
                          title: t('stopWaitingTitle'),
                        }, t('stopWaiting'))
                        : null,
                    ),
                    h('div', { className: 'qis-hint' }, t('hint')),
                    error
                      ? h('div', { className: 'qis-error', role: 'alert' },
                        h('span', { className: 'qis-banner-icon' }, iconAlert(15)),
                        h('span', null, error))
                      : null,
                  ),
                ),
                h('section', { className: 'qis-panel qis-result' },
                  h('div', {
                    className: 'qis-preview-stage' + (image && !busy ? ' is-clickable' : ''),
                    role: image && !busy ? 'button' : undefined,
                    tabIndex: image && !busy ? 0 : undefined,
                    'aria-label': image && !busy ? t('viewLarge') : undefined,
                    onClick: image && !busy ? () => setZoom(true) : undefined,
                    onKeyDown: image && !busy
                      ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setZoom(true) } }
                      : undefined,
                  },
                    image
                      ? h('img', {
                        className: 'qis-img', src: image.src, alt: image.prompt || prompt || image.fileName,
                        onError: () => { markDead(image.fileName); setImage(null); setResultError(t('fileGone')) },
                      })
                      : h('div', { className: 'qis-empty-state' },
                        h('div', { className: 'qis-empty-icon' }, iconPhoto(28)),
                        h('div', { className: 'qis-empty-title' }, t('resultEmptyTitle')),
                        h('div', { className: 'qis-empty-sub' }, t('resultEmptyHint')),
                      ),
                    image && !busy
                      ? h('span', { className: 'qis-preview-hint' }, iconZoom(13), t('viewLarge'))
                      : null,
                    busy
                      ? h(Fragment, null,
                        h('div', { className: 'qis-progress', 'aria-hidden': true }),
                        h('div', { className: 'qis-busy-overlay', role: 'status', 'aria-live': 'polite' },
                          h('div', { className: 'qis-busy-text' },
                            h('span', { className: 'qis-spinner qis-spinner-lg', 'aria-hidden': true }),
                            t('generating') + (elapsed ? ' ' + elapsed : '')),
                          h('div', { className: 'qis-busy-sub' }, t('busyHint')),
                        ),
                      )
                      : null,
                  ),
                  resultError
                    ? h('div', { className: 'qis-error qis-result-error', role: 'alert' },
                      h('span', { className: 'qis-banner-icon' }, iconAlert(15)),
                      h('span', null, resultError))
                    : null,
                  image
                    ? h('div', { className: 'qis-result-bar' },
                      h('div', { className: 'qis-chips' },
                        image.size ? h('span', { className: 'qis-chip' }, sizeLabel(image.size)) : null,
                        image.elapsedMs
                          ? h('span', { className: 'qis-chip' },
                            t('elapsed') + ' ' + (image.elapsedMs / 1000).toFixed(1) + 's')
                          : null,
                        image.time
                          ? h('span', { className: 'qis-chip' }, new Date(image.time).toLocaleString())
                          : null,
                        image.endpoint
                          ? h('span', { className: 'qis-chip', title: image.endpoint },
                            t('via') + ' ' + hostOf(image.endpoint))
                          : null,
                        image.mode === 'i2i'
                          ? h('span', { className: 'qis-chip' }, t('modeI2i'))
                          : null,
                      ),
                      savedImagePath
                        ? h('div', { className: 'qis-path-row' },
                          h('span', { className: 'qis-path-label' }, t('savedAs')),
                          h('span', { className: 'qis-path', title: savedImagePath }, savedImagePath),
                          h('button', {
                            type: 'button',
                            className: 'qis-icon-btn qis-icon-btn-sm' + (copied === 'path' ? ' copied' : ''),
                            title: copied === 'path' ? t('pathCopied') : t('copyPath'),
                            'aria-label': copied === 'path' ? t('pathCopied') : t('copyPath'),
                            onClick: () => copyText(savedImagePath, 'path'),
                          }, copied === 'path' ? iconCheck(14) : iconCopy(14)),
                        )
                        : null,
                      h('div', { className: 'qis-result-actions' },
                        h('a', {
                          className: 'qis-button qis-button-secondary qis-btn-sm',
                          href: image.src, download: image.fileName, style: { textDecoration: 'none' },
                        }, iconDownload(14), t('download')),
                        image.prompt
                          ? h('button', {
                            type: 'button', className: 'qis-button qis-button-secondary qis-btn-sm',
                            title: t('reusePrompt'), onClick: () => reusePrompt(image),
                          }, iconSparkles(14), t('reusePrompt'))
                          : null,
                      ),
                    )
                    : null,
                  h('div', { className: 'qis-history-block' },
                    h('div', { className: 'qis-history-head' },
                      h('div', { className: 'qis-history-title' },
                        h('span', null, t('history')),
                        visibleHistory.length
                          ? h('span', { className: 'qis-badge' }, String(visibleHistory.length))
                          : null,
                      ),
                      h('button', {
                        type: 'button',
                        className: 'qis-icon-btn' + (histLoading ? ' spinning' : ''),
                        title: t('refreshHistory'), 'aria-label': t('refreshHistory'),
                        disabled: histLoading, onClick: loadHistory,
                      }, iconRefresh(15)),
                    ),
                    histErr
                      ? h('div', { className: 'qis-row' },
                        h('span', { className: 'qis-error-text' }, t('historyError')),
                        h('button', {
                          type: 'button', className: 'qis-button qis-button-secondary qis-btn-sm', onClick: loadHistory,
                        }, t('retry')))
                      : histLoading && history.length === 0
                        ? h('div', { className: 'qis-history-empty' }, t('loadingHistory'))
                      : visibleHistory.length === 0
                        ? h('div', { className: 'qis-history-empty' }, t('noHistory'))
                        : [
                          h('div', { key: 'scroll', className: 'qis-hist-scroll' },
                            h('div', { className: 'qis-hist-grid' },
                              shownHistory.map(entry =>
                                h('div', { key: entry.file, className: 'qis-thumb-wrap' },
                                  h('button', {
                                    type: 'button',
                                    className: 'qis-thumb' + (image && image.fileName === entry.file ? ' selected' : ''),
                                    title: (entry.mode === 'i2i' ? t('modeI2i') + ' · ' : '') + entry.prompt,
                                    'aria-label': entry.prompt || entry.file,
                                    onClick: () => pickHistory(entry),
                                  },
                                    h('img', {
                                      src: apiUrl('file?name=' + encodeURIComponent(entry.file)).toString(),
                                      alt: entry.prompt || entry.file, loading: 'lazy',
                                      onError: () => markDead(entry.file),
                                    }),
                                    entry.mode === 'i2i'
                                      ? h('span', { className: 'qis-tag' }, t('modeI2i'))
                                      : null,
                                  ),
                                  h('button', {
                                    type: 'button', className: 'qis-thumb-del',
                                    title: t('deleteHistory'), 'aria-label': t('deleteHistory'),
                                    onClick: e => { e.stopPropagation(); setPendingDelete(entry) },
                                  }, '×'),
                                ),
                              ),
                            ),
                          ),
                          visibleHistory.length > HISTORY_PREVIEW_COUNT
                            ? h('button', {
                              key: 'more', type: 'button', className: 'qis-link-btn qis-more-btn',
                              onClick: () => setShowAllHistory(v => !v),
                            }, showAllHistory
                              ? t('collapseHistory')
                              : t('showAllHistory').replace('{total}', String(visibleHistory.length)))
                            : null,
                        ],
                  ),
                ),
              ),
            ),
          ),
          zoom && image
            ? h('div', {
              className: 'qis-modal-backdrop', role: 'presentation', onClick: () => setZoom(false),
            },
              h('div', {
                className: 'qis-modal qis-lightbox', role: 'dialog', 'aria-modal': true,
                'aria-label': t('previewTitle'), onClick: e => e.stopPropagation(),
              },
                h('div', { className: 'qis-modal-head' },
                  h('span', { className: 'qis-modal-title', title: image.fileName }, image.fileName),
                  h('div', { className: 'qis-modal-actions' },
                    h('a', {
                      className: 'qis-button qis-button-secondary qis-btn-sm',
                      href: image.src, download: image.fileName, style: { textDecoration: 'none' },
                    }, iconDownload(14), t('download')),
                    h('button', {
                      type: 'button', className: 'qis-icon-btn', autoFocus: true,
                      title: t('close'), 'aria-label': t('close'), onClick: () => setZoom(false),
                    }, iconClose(16)),
                  ),
                ),
                h('div', { className: 'qis-lightbox-stage' },
                  h('img', {
                    className: 'qis-lightbox-img', src: image.src,
                    alt: image.prompt || prompt || image.fileName,
                  }),
                ),
              ),
            )
            : null,
          pendingDelete
            ? h('div', {
              className: 'qis-modal-backdrop', role: 'presentation', onClick: () => setPendingDelete(null),
            },
              h('div', {
                className: 'qis-modal qis-confirm-dialog', role: 'dialog', 'aria-modal': true,
                'aria-labelledby': 'qis-delete-title', onClick: e => e.stopPropagation(),
              },
                h('div', { className: 'qis-confirm-icon' }, iconTrash(20)),
                h('h2', { id: 'qis-delete-title', className: 'qis-confirm-title' }, t('deleteDialogTitle')),
                h('img', {
                  className: 'qis-confirm-thumb',
                  src: apiUrl('file?name=' + encodeURIComponent(pendingDelete.file)).toString(),
                  alt: pendingDelete.prompt || pendingDelete.file,
                }),
                h('p', { className: 'qis-confirm-desc' }, t('deleteDialogDesc')),
                h('div', { className: 'qis-confirm-actions' },
                  h('button', {
                    type: 'button', className: 'qis-button qis-button-secondary', autoFocus: true,
                    onClick: () => setPendingDelete(null),
                  }, t('cancel')),
                  h('button', {
                    type: 'button', className: 'qis-button qis-danger',
                    onClick: () => {
                      const target = pendingDelete
                      setPendingDelete(null)
                      deleteHistory(target)
                    },
                  }, t('deleteConfirm')),
                ),
              ),
            )
            : null,
        )
      }
      return StudioPanel
    }

    const ZH = {
      panel: '生图',
      title: 'Qwen-Image 生图',
      modeT2i: '文生图',
      modeI2i: '图生图',
      address: '模型',
      noModels: '暂无可用模型',
      loadingModels: '正在加载模型…',
      modelsError: '模型列表加载失败。',
      needModel: '请先选择一个模型。',
      imageModelWarning: '当前选的似乎是文本模型，不能生成图片。请改选生图模型（例如 Qwen-Image-2.1）。',
      prompt: '提示词',
      promptPlaceholder: '描述你想要的画面，例如：一只柴犬在雪地里奔跑，自然光',
      promptI2i: '编辑指令',
      i2iPromptPlaceholder: '描述要把原图改成什么，例如：把苹果换成橙色，其他保持不变',
      clear: '清空',
      characterCount: '{count} 字',
      negative: '负面提示词（可选）',
      negativePlaceholder: '不希望出现的元素',
      sourceImage: '原图',
      chooseImageHint: '点击选择、拖入或粘贴图片',
      chooseImageSub: '支持 PNG / JPG / WebP，最大 12MB',
      changeImage: '更换图片',
      removeImage: '移除',
      sourceReady: '原图已就绪',
      sourceTooBig: '图片太大，请选择小于 12MB 的图片。',
      readFailed: '读取图片失败。',
      notImage: '请选择 PNG、JPG 或 WebP 图片。',
      needSource: '图生图需要先选择一张原图。',
      size: '尺寸',
      steps: '推理步数',
      seed: '种子（可选）',
      seedPlaceholder: '留空随机',
      randomSeed: '随机',
      strength: '强度（可选）',
      strengthPlaceholder: '默认',
      generate: '生成',
      generateEdit: '生成（图生图）',
      generating: '生成中…',
      busyHint: '正在调用所选模型生成图片，通常几秒到半分钟。可停止等待，但已发出的请求仍可能在后台完成。',
      stopWaiting: '停止等待',
      stopWaitingTitle: '停止等待（服务商可能仍在后台生成）',
      cancel: '取消',
      hint: '使用所选模型对应的服务商生成；Ctrl + Enter 可快速生成。',
      retry: '重试',
      historyError: '历史加载失败。',
      history: '历史记录',
      refreshHistory: '刷新历史',
      loadingHistory: '正在加载历史…',
      noHistory: '还没有生成记录。',
      showAllHistory: '显示全部 {total} 条',
      collapseHistory: '收起',
      deleteHistory: '删除这张历史图片',
      deleteDialogTitle: '删除这张图片？',
      deleteDialogDesc: '将同时删除历史记录和本地 PNG 文件，且无法恢复。',
      deleteConfirm: '删除',
      savedAs: '已保存：',
      viewLarge: '查看大图',
      copyPath: '复制路径',
      pathCopied: '已复制',
      copyFailed: '复制失败，请手动复制。',
      reusePrompt: '复用提示词',
      resultEmptyTitle: '生成后的图片会显示在这里',
      resultEmptyHint: '在左侧输入提示词并点击「生成」',
      elapsed: '耗时',
      via: '服务',
      fileGone: '图片文件已不存在（可能已被清理）。',
      download: '下载',
      previewTitle: '图片预览',
      close: '关闭',
    }
    const EN = {
      panel: 'Image Studio',
      title: 'Qwen-Image Studio',
      modeT2i: 'Text → Image',
      modeI2i: 'Image → Image',
      address: 'Model',
      noModels: 'No models available',
      loadingModels: 'Loading models…',
      modelsError: 'Failed to load models.',
      needModel: 'Select a model first.',
      imageModelWarning: 'The selected model looks like a text model and cannot generate images. Choose an image model such as Qwen-Image-2.1.',
      prompt: 'Prompt',
      promptPlaceholder: 'Describe the image you want, e.g. a shiba inu running in snow, natural light',
      promptI2i: 'Edit instruction',
      i2iPromptPlaceholder: 'Describe the change, e.g. turn the apple orange, keep the rest unchanged',
      clear: 'Clear',
      characterCount: '{count} chars',
      negative: 'Negative prompt (optional)',
      negativePlaceholder: 'what to avoid',
      sourceImage: 'Source image',
      chooseImageHint: 'Click, drop, or paste an image',
      chooseImageSub: 'PNG / JPG / WebP, up to 12MB',
      changeImage: 'Replace',
      removeImage: 'Remove',
      sourceReady: 'Source ready',
      sourceTooBig: 'Image too large — pick one under 12MB.',
      readFailed: 'Failed to read the image.',
      notImage: 'Choose a PNG, JPG, or WebP image.',
      needSource: 'Image-to-image needs a source image first.',
      size: 'Size',
      steps: 'Steps',
      seed: 'Seed (optional)',
      seedPlaceholder: 'random when empty',
      randomSeed: 'Random',
      strength: 'Strength (optional)',
      strengthPlaceholder: 'default',
      generate: 'Generate',
      generateEdit: 'Generate (i2i)',
      generating: 'Generating…',
      busyHint: 'Generating through the selected model; usually a few seconds. You can stop waiting, but a request already sent may still finish in the background.',
      stopWaiting: 'Stop waiting',
      stopWaitingTitle: 'Stop waiting (the provider may still finish in the background)',
      cancel: 'Cancel',
      hint: 'Generated through the provider of the selected model. Ctrl + Enter to generate.',
      retry: 'Retry',
      historyError: 'Failed to load history.',
      history: 'History',
      refreshHistory: 'Refresh history',
      loadingHistory: 'Loading history…',
      noHistory: 'No generations yet.',
      showAllHistory: 'Show all {total}',
      collapseHistory: 'Show less',
      deleteHistory: 'Delete this history image',
      deleteDialogTitle: 'Delete this image?',
      deleteDialogDesc: 'This removes the history entry and the local PNG file. It cannot be undone.',
      deleteConfirm: 'Delete',
      savedAs: 'Saved as:',
      viewLarge: 'View large',
      copyPath: 'Copy path',
      pathCopied: 'Copied',
      copyFailed: 'Copy failed. Select the path and copy it manually.',
      reusePrompt: 'Reuse prompt',
      resultEmptyTitle: 'Your generated image appears here',
      resultEmptyHint: 'Enter a prompt on the left and click Generate',
      elapsed: 'Time',
      via: 'Via',
      fileGone: 'The image file no longer exists (it may have been cleaned up).',
      download: 'Download',
      previewTitle: 'Image preview',
      close: 'Close',
    }
    const ZH_HANT = {
      ...ZH,
      panel: '生圖',
      title: 'Qwen-Image 生圖',
      modeT2i: '文生圖',
      modeI2i: '圖生圖',
      address: '模型',
      loadingModels: '正在載入模型…',
      modelsError: '模型列表載入失敗。',
      clear: '清空',
      characterCount: '{count} 字',
      negative: '負面提示詞（可選）',
      negativePlaceholder: '不希望出現的元素',
      sourceImage: '原圖',
      chooseImageHint: '點擊選擇、拖入或貼上圖片',
      chooseImageSub: '支援 PNG / JPG / WebP，最大 12MB',
      changeImage: '更換圖片',
      removeImage: '移除',
      sourceReady: '原圖已就緒',
      sourceTooBig: '圖片太大，請選擇小於 12MB 的圖片。',
      readFailed: '讀取圖片失敗。',
      notImage: '請選擇 PNG、JPG 或 WebP 圖片。',
      generate: '生成',
      generateEdit: '生成（圖生圖）',
      generating: '生成中…',
      busyHint: '正在呼叫所選模型生成圖片，通常幾秒到半分鐘。可停止等待，但已發出的請求仍可能在背景下完成。',
      stopWaiting: '停止等待',
      stopWaitingTitle: '停止等待（服務商仍可能在背景下生成）',
      cancel: '取消',
      hint: '使用所選模型對應的服務商生成；Ctrl + Enter 可快速生成。',
      retry: '重試',
      historyError: '歷史載入失敗。',
      history: '歷史記錄',
      refreshHistory: '重新整理歷史',
      loadingHistory: '正在載入歷史…',
      noHistory: '還沒有生成記錄。',
      showAllHistory: '顯示全部 {total} 筆',
      collapseHistory: '收起',
      deleteHistory: '刪除這張歷史圖片',
      deleteDialogTitle: '刪除這張圖片？',
      deleteDialogDesc: '將同時刪除歷史記錄和本機 PNG 檔案，且無法復原。',
      deleteConfirm: '刪除',
      savedAs: '已保存：',
      viewLarge: '查看大圖',
      copyPath: '複製路徑',
      pathCopied: '已複製',
      copyFailed: '複製失敗，請手動複製。',
      reusePrompt: '重用提示詞',
      resultEmptyTitle: '生成後的圖片會顯示在這裡',
      resultEmptyHint: '在左側輸入提示詞並點擊「生成」',
      elapsed: '耗時',
      via: '服務',
      fileGone: '圖片檔案已不存在（可能已被清理）。',
      download: '下載',
      previewTitle: '圖片預覽',
      close: '關閉',
      promptPlaceholder: '描述你想要的畫面，例如：一隻柴犬在雪地裡奔跑，自然光',
      promptI2i: '編輯指令',
      i2iPromptPlaceholder: '描述要把原圖改成什麼，例如：把蘋果換成橙色，其他保持不變',
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('qwen-image-studio-v2', {
          'zh': ZH, 'zh-Hans': ZH, 'zh-CN': ZH, 'zh-Hant': ZH_HANT, 'en': EN,
          'ja': {
            ...EN, panel: '画像生成', title: 'Qwen-Image スタジオ', generate: '生成', generating: '生成中…',
            prompt: 'プロンプト', size: 'サイズ', history: '履歴', download: 'ダウンロード',
            savedAs: '保存先:', loadingModels: 'モデルを読み込み中…', modelsError: 'モデルの読み込みに失敗しました。',
            cancel: 'キャンセル', close: '閉じる', deleteConfirm: '削除', retry: '再試行', clear: 'クリア',
            stopWaiting: '待機を停止', stopWaitingTitle: '待機を停止（サービス側で生成が続く場合があります）',
            loadingHistory: '履歴を読み込み中…',
          },
        }), 'qwen-image-studio: locale dictionaries')
        const t = ctx.locale.bind('qwen-image-studio-v2')
        const StudioPanel = makeStudioPanel(t)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'qwen-image-studio', order: 90, label: () => t('panel'),
        }, PanelIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: 'qwen-image-studio',
        }, StudioPanel))
      },
    }
  },
})
