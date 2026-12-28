/**
 * Client half of the Qwen-Image studio bundle.
 *
 * Adds a global panel entry to the left sidebar rail and renders the studio
 * page as the central `main` panel selected by the same key. Supports
 * text-to-image (/v1/images/generations) and image-to-image
 * (/v1/images/edits) through the bundle's Host-half routes (same origin /api).
 *
 * Form values, the source image, the service URL and the last result survive
 * panel switches: they live in a module-level `persisted` object that the
 * component writes on every change and reads back on remount.
 */
window.__ModuleLoader__.load({
  id: 'dsh-qwen-image-studio',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const SIZES = ['768x768', '1024x1024', '768x1024', '1024x768', '864x1152', '1152x864']
    const MAX_SOURCE_BYTES = 12 * 1024 * 1024

    function modelKey(m) {
      return m.provider + '\u0000' + m.id
    }

    function looksLikeImageModel(m) {
      return /image|dall|flux|sdxl|diffusion|imagen|seedream|cogview|kolors|i2i|t2i/i
        .test(String(m.id || '') + ' ' + String(m.name || ''))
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

    const STYLE = `
.qis-root { display:flex; flex-direction:column; gap:8px; padding:10px 14px 14px; overflow:auto;
  height:100%; box-sizing:border-box; color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); }
.qis-titlebar { display:flex; flex-direction:column; gap:0; }
.qis-title { font-size:15px; font-weight:600; margin:0; line-height:1.3; }
.qis-sub { color:var(--dsw-alias-label-secondary); font-size:12px; margin:2px 0 0; line-height:1.4; }
.qis-notice { color:var(--dsw-alias-state-warn-primary); font-size:12px; line-height:1.5; }
.qis-card { background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l1);
  border-radius:8px; padding:8px 10px; display:flex; flex-direction:column; gap:4px; }
.qis-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
.qis-grow { flex:1 1 200px; display:flex; flex-direction:column; gap:2px; min-width:0; }
.qis-card > .qis-grow { flex:0 0 auto; }
.qis-field { flex:1 1 150px; display:flex; flex-direction:column; gap:2px; min-width:0; }
.qis-label { font-size:11px; color:var(--dsw-alias-label-secondary); }
.qis-input, .qis-select, .qis-textarea {
  background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary);
  border:1px solid var(--dsw-alias-border-l2); border-radius:6px; padding:4px 8px;
  font-size:13px; font-family:inherit; box-sizing:border-box; width:100%; }
.qis-textarea { min-height:96px; resize:vertical; line-height:1.45; }
.qis-seg { display:flex; }
.qis-seg button { border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-2);
  color:var(--dsw-alias-label-primary); padding:4px 14px; font-size:12px; cursor:pointer; }
.qis-seg button:first-child { border-radius:6px 0 0 6px; }
.qis-seg button:last-child { border-radius:0 6px 6px 0; border-left:none; }
.qis-seg button.on { background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-label-primary-inverted, #fff);
  border-color:var(--dsw-alias-brand-primary); }
.qis-src { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.qis-srcthumb { max-width:96px; max-height:72px; border:1px solid var(--dsw-alias-border-l1);
  border-radius:6px; object-fit:contain; background:var(--dsw-alias-bg-layer-2); display:block; }
.qis-button { background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-label-primary-inverted, #fff);
  border:none; border-radius:6px; padding:5px 14px; font-size:13px; cursor:pointer; align-self:auto; }
.qis-button:disabled { opacity:.55; cursor:default; }
.qis-button-secondary { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary);
  border:1px solid var(--dsw-alias-border-l2); }
.qis-error { color:var(--dsw-alias-state-error-primary); font-size:12px; white-space:pre-wrap; }
.qis-meta { color:var(--dsw-alias-label-secondary); font-size:11px; line-height:1.5; }
.qis-imgbox { display:flex; justify-content:center; }
.qis-img { width:auto; height:auto; max-width:100%; max-height:56vh; object-fit:contain;
  border-radius:6px; border:1px solid var(--dsw-alias-border-l1); display:block; }
.qis-hist { display:flex; gap:8px; overflow-x:auto; padding-bottom:2px; }
.qis-thumb-wrap { position:relative; flex:0 0 auto; width:72px; height:72px; }
.qis-thumb { border:1px solid var(--dsw-alias-border-l1); border-radius:6px; padding:0; cursor:pointer;
  background:var(--dsw-alias-bg-layer-2); width:100%; height:100%; box-sizing:border-box; overflow:hidden; position:relative; }
.qis-thumb img { width:100%; height:100%; object-fit:cover; display:block; }
.qis-tag { position:absolute; left:0; bottom:0; right:0; font-size:9px; line-height:1.4;
  background:rgba(0,0,0,.55); color:#fff; text-align:center; }
.qis-thumb-del { display:none; position:absolute; top:2px; right:2px; z-index:1; width:18px; height:18px; padding:0;
  border:none; border-radius:50%; cursor:pointer; align-items:center; justify-content:center;
  font-size:14px; font-weight:700; line-height:1; background:rgba(0,0,0,.68); color:#fff; }
.qis-thumb-wrap:hover .qis-thumb-del, .qis-thumb-wrap:focus-within .qis-thumb-del { display:flex; }
.qis-thumb-del:hover, .qis-thumb-del:focus-visible { background:rgba(180,30,30,.92); outline:none; }
.qis-empty { color:var(--dsw-alias-label-secondary); font-size:12px; }
`

    function PanelIcon() {
      return h('svg', {
        viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': true,
        style: { display: 'block' },
      },
        h('rect', { x: 2, y: 3, width: 16, height: 14, rx: 2.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }),
        h('circle', { cx: 7.2, cy: 8, r: 1.6, fill: 'currentColor' }),
        h('path', { d: 'M4 15.2 L8.6 10.4 L11.4 13 L13.6 10.8 L16 13.4', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
      )
    }

    function makeStudioPanel(t) {
      function StudioPanel() {
        const [mode, setMode] = React.useState(() => (persisted && persisted.mode) || 't2i')
        const [dshModel, setDshModel] = React.useState(() => (persisted && persisted.model) || '')
        const [models, setModels] = React.useState([])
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
        const [history, setHistory] = React.useState([])
        const [histErr, setHistErr] = React.useState(false)
        const [imageDir, setImageDir] = React.useState('')
        const [dead, setDead] = React.useState(() => new Set())
        const abortRef = React.useRef(null)
        const fileRef = React.useRef(null)

        React.useEffect(() => {
          persisted = { mode, model: dshModel, prompt, size, steps, seed, neg, strength, source, image }
        }, [mode, dshModel, prompt, size, steps, seed, neg, strength, source, image])

        const refreshModels = React.useCallback(() => api('models').then(j => {
          const list = Array.isArray(j.models) ? j.models : []
          setModels(prev => JSON.stringify(prev) === JSON.stringify(list) ? prev : list)
          setDshModel(prev => {
            if (prev && list.some(m => modelKey(m) === prev)) return prev
            const pick = list.find(looksLikeImageModel) || list[0]
            return pick ? modelKey(pick) : ''
          })
          return list
        }).catch(() => null), [])

        React.useEffect(() => {
          refreshModels()
          const timer = window.setInterval(refreshModels, 5000)
          const onFocus = () => { refreshModels() }
          window.addEventListener('focus', onFocus)
          return () => {
            window.clearInterval(timer)
            window.removeEventListener('focus', onFocus)
          }
        }, [refreshModels])

        const selectedModel = models.find(m => modelKey(m) === dshModel)

        const markDead = React.useCallback(file => {
          setDead(prev => { const n = new Set(prev); n.add(file); return n })
        }, [])

        const loadHistory = React.useCallback(() => {
          api('history')
            .then(j => {
              setHistory(Array.isArray(j.entries) ? j.entries : [])
              setHistErr(false)
              if (typeof j.imageDir === 'string') setImageDir(j.imageDir)
            })
            .catch(() => setHistErr(true))
        }, [])
        React.useEffect(() => { loadHistory() }, [loadHistory])

        React.useEffect(() => {
          if (!busy) return undefined
          const id = window.setInterval(() => {
            setElapsed(((Date.now() - busySince) / 1000).toFixed(0) + 's')
          }, 500)
          return () => { window.clearInterval(id) }
        }, [busy, busySince])

        function pickFile() {
          if (fileRef.current) fileRef.current.click()
        }

        function onFile(e) {
          const file = e.target.files && e.target.files[0]
          e.target.value = ''
          if (!file) return
          if (file.size > MAX_SOURCE_BYTES) {
            setError(t('sourceTooBig'))
            return
          }
          const reader = new FileReader()
          reader.onload = () => setSource({ dataUrl: String(reader.result), name: file.name })
          reader.onerror = () => setError(t('readFailed'))
          reader.readAsDataURL(file)
        }

        async function generate() {
          if (busy || !prompt.trim()) return
          if (mode === 'i2i' && !source) {
            setError(t('needSource'))
            return
          }
          const fresh = await refreshModels()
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
          setBusy(true); setBusySince(Date.now()); setError(''); setElapsed('')
          const ctrl = new AbortController()
          abortRef.current = ctrl
          try {
            const body = { prompt, size, steps: stepsN, provider: picked.provider, modelId: picked.id }
            const seedN = parseInt(seed, 10)
            if (Number.isFinite(seedN)) body.seed = seedN
            if (neg.trim()) body.negativePrompt = neg
            const strengthN = parseFloat(strength)
            if (mode === 'i2i' && Number.isFinite(strengthN)) body.strength = strengthN
            if (mode === 'i2i') {
              body.imageBase64 = source.dataUrl
              body.sourceName = source.name
            }
            const j = await api(mode === 'i2i' ? 'edit' : 'generate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
              signal: ctrl.signal,
            })
            setImage({
              src: j.image.dataUrl,
              fileName: j.image.fileName,
              meta: j.image.size + ' · ' + (j.image.elapsedMs / 1000).toFixed(1) + 's · ' + j.image.endpoint,
              savedPath: j.savedPath || '',
            })
            loadHistory()
          } catch (e) {
            if (!(e && e.name === 'AbortError')) setError(String((e && e.message) || e))
          } finally {
            abortRef.current = null
            setBusy(false)
          }
        }

        function pickHistory(entry) {
          setImage({
            src: apiUrl('file?name=' + encodeURIComponent(entry.file)).toString(),
            fileName: entry.file,
            meta: entry.size + ' · ' + ((entry.ms || 0) / 1000).toFixed(1) + 's · ' + new Date(entry.time).toLocaleString(),
            savedPath: typeof imageDir === 'string' && imageDir ? joinImagePath(imageDir, entry.file) : '',
          })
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
          } catch (e) {
            setError(String((e && e.message) || e))
          }
        }

        const visibleHistory = history.filter(entry => !dead.has(entry.file))
        let historyBody
        if (histErr) {
          historyBody = h('div', { className: 'qis-row' },
            h('span', { className: 'qis-error' }, t('historyError')),
            h('button', { className: 'qis-button qis-button-secondary', onClick: loadHistory }, t('retry')))
        } else if (visibleHistory.length === 0) {
          historyBody = h('div', { className: 'qis-empty' }, t('noHistory'))
        } else {
          historyBody = h('div', null,
            h('div', { className: 'qis-hist' }, visibleHistory.slice(0, 24).map(entry =>
              h('div', { key: entry.file, className: 'qis-thumb-wrap' },
                h('button', {
                  className: 'qis-thumb',
                  title: (entry.mode === 'i2i' ? '[图生图] ' : '') + entry.prompt,
                  onClick: () => pickHistory(entry),
                },
                  h('img', {
                    src: apiUrl('file?name=' + encodeURIComponent(entry.file)).toString(),
                    alt: entry.prompt, loading: 'lazy',
                    onError: () => markDead(entry.file),
                  }),
                  entry.mode === 'i2i' ? h('span', { className: 'qis-tag' }, t('modeI2i')) : null,
                ),
                h('button', {
                  className: 'qis-thumb-del', type: 'button',
                  title: t('deleteHistory'), 'aria-label': t('deleteHistory'),
                  onClick: e => { e.stopPropagation(); deleteHistory(entry) },
                }, '×'),
              ))),
            history.length > 24
              ? h('div', { className: 'qis-meta' }, t('historyCount').replace('{total}', String(history.length)))
              : null,
          )
        }

        return h('div', { className: 'qis-root' },
          h('style', null, STYLE),
          h('div', { className: 'qis-titlebar' },
            h('h1', { className: 'qis-title' }, t('title')),
          ),
          h('div', { className: 'qis-card' },
            h('div', { className: 'qis-row' },
              h('div', { className: 'qis-seg' },
                h('button', { className: mode === 't2i' ? 'on' : '', onClick: () => setMode('t2i') }, t('modeT2i')),
                h('button', { className: mode === 'i2i' ? 'on' : '', onClick: () => setMode('i2i') }, t('modeI2i')),
              ),
              h('div', { className: 'qis-grow' },
                h('span', { className: 'qis-label' }, t('address')),
                h('select', {
                  className: 'qis-select', value: dshModel, 'aria-label': t('address'),
                  onChange: e => { setDshModel(e.target.value); setError('') },
                },
                  models.length === 0 ? h('option', { value: '' }, t('noModels')) : null,
                  models.map(m => h('option', { key: modelKey(m), value: modelKey(m) },
                    m.provider + ' / ' + (m.name || m.id))),
                ),
              ),
            ),
            selectedModel && !looksLikeImageModel(selectedModel)
              ? h('span', { className: 'qis-notice' }, t('imageModelWarning')) : null,
          ),
          h('div', { className: 'qis-card' },
            h('div', { className: 'qis-grow' },
              h('span', { className: 'qis-label' }, mode === 'i2i' ? t('promptI2i') : t('prompt')),
              h('textarea', {
                className: 'qis-textarea', value: prompt,
                placeholder: mode === 'i2i' ? t('i2iPromptPlaceholder') : t('promptPlaceholder'),
                onChange: e => setPrompt(e.target.value),
              }),
            ),
            h('div', { className: 'qis-grow' },
              h('span', { className: 'qis-label' }, t('negative')),
              h('textarea', {
                className: 'qis-textarea', value: neg,
                placeholder: t('negativePlaceholder'),
                onChange: e => setNeg(e.target.value),
              }),
            ),
            mode === 'i2i' ? h('div', { className: 'qis-src' },
              source
                ? h('img', { className: 'qis-srcthumb', src: source.dataUrl, alt: source.name })
                : h('span', { className: 'qis-empty' }, t('noSource')),
              h('button', { className: 'qis-button qis-button-secondary', onClick: pickFile },
                source ? t('changeImage') : t('chooseImage')),
              source ? h('button', { className: 'qis-button qis-button-secondary', onClick: () => setSource(null) }, t('removeImage')) : null,
              h('input', {
                ref: fileRef, type: 'file', accept: 'image/png,image/jpeg,image/webp',
                style: { display: 'none' }, onChange: onFile,
              }),
            ) : null,
            h('div', { className: 'qis-row' },
              h('div', { className: 'qis-field' },
                h('span', { className: 'qis-label' }, t('size')),
                h('select', { className: 'qis-select', value: size, onChange: e => setSize(e.target.value) },
                  SIZES.map(s => h('option', { key: s, value: s }, s))),
              ),
              h('div', { className: 'qis-field' },
                h('span', { className: 'qis-label' }, t('steps')),
                h('input', { className: 'qis-input', type: 'number', min: 1, max: 200, value: steps, onChange: e => setSteps(e.target.value) }),
              ),
              h('div', { className: 'qis-field' },
                h('span', { className: 'qis-label' }, t('seed')),
                h('input', { className: 'qis-input', type: 'number', value: seed, placeholder: t('seedPlaceholder'), onChange: e => setSeed(e.target.value) }),
              ),
              mode === 'i2i' ? h('div', { className: 'qis-field' },
                h('span', { className: 'qis-label' }, t('strength')),
                h('input', { className: 'qis-input', type: 'number', min: 0.05, max: 1, step: 0.05, value: strength, placeholder: t('strengthPlaceholder'), onChange: e => setStrength(e.target.value) }),
              ) : null,
            ),
            h('div', { className: 'qis-row' },
              h('button', { className: 'qis-button', disabled: busy || !prompt.trim(), onClick: generate },
                busy ? t('generating') + (elapsed ? ' ' + elapsed : '') : (mode === 'i2i' ? t('generateEdit') : t('generate'))),
              busy ? h('button', {
                className: 'qis-button qis-button-secondary',
                onClick: () => abortRef.current && abortRef.current.abort(),
              }, t('cancel')) : null,
              image ? h('a', { className: 'qis-button qis-button-secondary', href: image.src, download: image.fileName, style: { textDecoration: 'none' } }, t('download')) : null,
              h('span', { className: 'qis-meta' }, t('hint')),
            ),
            error ? h('div', { className: 'qis-error', role: 'status', 'aria-live': 'polite' }, error) : null,
          ),
          image ? h('div', { className: 'qis-card' },
            h('div', { className: 'qis-imgbox' },
              h('img', {
                className: 'qis-img', src: image.src, alt: prompt || image.fileName,
                onError: () => { markDead(image.fileName); setImage(null); setError(t('fileGone')) },
              }),
            ),
            h('div', { className: 'qis-meta' }, image.meta + ' · ' + t('savedAs') + ' '
              + (image.savedPath || joinImagePath(imageDir, image.fileName))),
          ) : null,
          h('div', { className: 'qis-card' },
            h('span', { className: 'qis-label' }, t('history')),
            historyBody,
          ),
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
      needModel: '请先选择一个模型。',
      imageModelWarning: '当前选的似乎是文本模型，不能生成图片。请改选生图模型（例如 Qwen-Image-2.1）。',
      prompt: '提示词',
      promptPlaceholder: '描述你想要的画面,例如:一只柴犬在雪地里奔跑,自然光',
      promptI2i: '编辑指令',
      i2iPromptPlaceholder: '描述要把原图改成什么,例如:把苹果换成橙色,其他保持不变',
      noSource: '尚未选择原图',
      chooseImage: '选择图片',
      changeImage: '更换图片',
      removeImage: '移除',
      sourceTooBig: '图片太大,请选择小于 12MB 的图片。',
      readFailed: '读取图片失败。',
      needSource: '图生图需要先选择一张原图。',
      size: '尺寸',
      steps: '推理步数',
      seed: '种子(可选)',
      seedPlaceholder: '留空随机',
      strength: '强度(可选)',
      strengthPlaceholder: '默认',
      negative: '负面提示词(可选)',
      negativePlaceholder: '不希望出现的元素',
      generate: '生成',
      generateEdit: '生成(图生图)',
      generating: '生成中…',
      cancel: '取消',
      hint: '使用所选模型对应的服务商生成;通常几秒到半分钟。',
      retry: '重试',
      historyError: '历史加载失败。',
      historyCount: '共 {total} 条,仅显示最近 24 条。',
      fileGone: '图片文件已不存在(可能已被清理)。',
      download: '下载',
      history: '历史(点击查看大图)',
      noHistory: '还没有生成记录。',
      deleteHistory: '删除这张历史图片',
      savedAs: '已保存:',
    }
    const EN = {
      panel: 'Image Studio',
      title: 'Qwen-Image Studio',
      modeT2i: 'Text → Image',
      modeI2i: 'Image → Image',
      address: 'Model',
      noModels: 'No models available',
      needModel: 'Select a model first.',
      imageModelWarning: 'The selected model looks like a text model and cannot generate images. Choose an image model such as Qwen-Image-2.1.',
      prompt: 'Prompt',
      promptPlaceholder: 'Describe the image you want, e.g. a shiba inu running in snow, natural light',
      promptI2i: 'Edit instruction',
      i2iPromptPlaceholder: 'Describe the change, e.g. turn the apple orange, keep the rest unchanged',
      noSource: 'No source image selected',
      chooseImage: 'Choose image',
      changeImage: 'Replace',
      removeImage: 'Remove',
      sourceTooBig: 'Image too large — pick one under 12MB.',
      readFailed: 'Failed to read the image.',
      needSource: 'Image-to-image needs a source image first.',
      size: 'Size',
      steps: 'Steps',
      seed: 'Seed (optional)',
      seedPlaceholder: 'random when empty',
      strength: 'Strength (optional)',
      strengthPlaceholder: 'default',
      negative: 'Negative prompt (optional)',
      negativePlaceholder: 'what to avoid',
      generate: 'Generate',
      generateEdit: 'Generate (i2i)',
      generating: 'Generating…',
      cancel: 'Cancel',
      hint: 'Generated through the provider of the selected model; usually a few seconds.',
      retry: 'Retry',
      historyError: 'Failed to load history.',
      historyCount: '{total} entries in total, showing the latest 24.',
      fileGone: 'The image file no longer exists (it may have been cleaned up).',
      download: 'Download',
      history: 'History (click to view)',
      noHistory: 'No generations yet.',
      deleteHistory: 'Delete this history image',
      savedAs: 'Saved as:',
    }
    const ZH_HANT = { ...ZH, panel: '生圖', title: 'Qwen-Image 生圖', modeT2i: '文生圖', modeI2i: '圖生圖', address: '模型', generate: '生成', generateEdit: '生成(圖生圖)', generating: '生成中…', history: '歷史(點擊查看大圖)', savedAs: '已保存:', promptI2i: '編輯指令', noSource: '尚未選擇原圖', chooseImage: '選擇圖片', changeImage: '更換圖片', removeImage: '移除', needSource: '圖生圖需要先選擇一張原圖。' }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('qwen-image-studio-v2', {
          'zh': ZH, 'zh-Hans': ZH, 'zh-CN': ZH, 'zh-Hant': ZH_HANT, 'en': EN,
          'ja': { ...EN, panel: '画像生成', title: 'Qwen-Image スタジオ', generate: '生成', generating: '生成中…', prompt: 'プロンプト', size: 'サイズ', history: '履歴(クリックで表示)', download: 'ダウンロード', savedAs: '保存先:' },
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
