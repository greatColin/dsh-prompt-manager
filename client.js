/**
 * Prompt manager Client half: the settings page that lists the instruction
 * files and skills reaching the model context, and edits them in place.
 *
 * The page owns no rules of its own: every list comes from the Host's
 * `/prompt-manager/api` routes, so the page shows exactly what the Harness
 * would load. It only renders, edits, and saves.
 */
window.__ModuleLoader__.load({
  id: 'dsh-prompt-manager',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'prompt-manager'
    const API = '/prompt-manager/api'

    const zh = {
      nav: '提示词管理',
      title: '提示词管理',
      subtitle: '会进入模型上下文的指令文件与技能，可直接在这里编辑，保存后对新会话生效。',
      dshRoot: 'DSH 根目录',
      scopeLabel: '工作区',
      scopeAll: '全部（仅全局）',
      scopeNone: '未命名工作区',
      refresh: '刷新',
      tabPrompts: '系统提示词',
      tabSkills: '技能',
      dimGlobal: '全局',
      dimWorkspace: '工作区',
      dimBundled: '内置',
      reveal: '在文件夹中显示',
      save: '保存',
      saving: '保存中…',
      saved: '已保存，新会话生效',
      dirty: '未保存',
      readOnlyHint: '内置资源，只读',
      loading: '加载中…',
      failed: '读取失败',
      readFailed: '读取文件失败',
      saveFailed: '保存失败',
      revealFailed: '无法打开文件夹',
      retry: '重试',
      emptyPrompts: '当前范围下没有指令文件',
      emptyPromptsHint: '在项目根目录或当前目录放一个 AGENTS.md 就会进入上下文。',
      emptySkills: '没有发现技能',
      emptySkillsHint: '在 ~/.dsh/skills 下放一个技能目录就会进入上下文。',
      selectPrompt: '在左侧选择一条记录',
      selectPromptHint: '点击左侧列表里的条目，就在这里编辑它的内容。',
      discardConfirm: '有未保存的修改，确定放弃吗？',
      chars: '字符',
    }

    const en = {
      nav: 'Prompt manager',
      title: 'Prompt manager',
      subtitle: 'Instruction files and skills that reach the model context, editable here and applied to new sessions.',
      dshRoot: 'DSH root',
      scopeLabel: 'Workspace',
      scopeAll: 'All (global only)',
      scopeNone: 'Unnamed workspace',
      refresh: 'Refresh',
      tabPrompts: 'System prompts',
      tabSkills: 'Skills',
      dimGlobal: 'Global',
      dimWorkspace: 'Workspace',
      dimBundled: 'Bundled',
      reveal: 'Show in folder',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved; takes effect in new sessions',
      dirty: 'Unsaved',
      readOnlyHint: 'Packaged resource, read-only',
      loading: 'Loading…',
      failed: 'Failed to load',
      readFailed: 'Failed to read the file',
      saveFailed: 'Save failed',
      revealFailed: 'Cannot open the folder',
      retry: 'Retry',
      emptyPrompts: 'No instruction file in this scope',
      emptyPromptsHint: 'An AGENTS.md in the project root or the current directory reaches the context.',
      emptySkills: 'No skill found',
      emptySkillsHint: 'A skill folder under ~/.dsh/skills reaches the context.',
      selectPrompt: 'Pick an entry on the left',
      selectPromptHint: 'Click an entry in the list to edit its content here.',
      discardConfirm: 'There are unsaved changes. Discard them?',
      chars: 'characters',
    }

    /**
     * Fill the placeholders of one locale string.
     * @param {string} template the locale string.
     * @param {Record<string, string|number>} values placeholder values.
     * @returns {string} the filled string.
     */
    function fmt (template, values) {
      return Object.entries(values).reduce(
        (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
        template,
      )
    }

    /**
     * Read one JSON response and fail with the server's own message.
     * @param {string} url the request URL.
     * @returns {Promise<any>} the parsed payload.
     */
    async function getJson (url) {
      const response = await fetch(url)
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(payload?.error ?? `${response.status}`)
      return payload
    }

    /**
     * Send one JSON request and fail with the server's own message.
     * @param {string} url the request URL.
     * @param {Record<string, unknown>} body the request body.
     * @returns {Promise<any>} the parsed payload.
     */
    async function postJson (url, body) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(payload?.error ?? `${response.status}`)
      return payload
    }

    // The shell's own theme tokens carry the light and dark variants, so the
    // page follows the active theme instead of guessing a palette. Each value
    // keeps a `currentColor` fallback for a deployment without that token.
    const tokens = {
      text: 'var(--dsw-alias-label-primary, currentColor)',
      muted: 'var(--dsw-alias-label-secondary, color-mix(in srgb, currentColor 62%, transparent))',
      accent: 'var(--dsw-alias-brand-primary, #4d6bfe)',
      border: 'var(--dsw-alias-border-l1, color-mix(in srgb, currentColor 18%, transparent))',
      borderStrong: 'var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 30%, transparent))',
      surface: 'var(--dsw-alias-bg-layer-1, color-mix(in srgb, currentColor 6%, transparent))',
      raised: 'var(--dsw-alias-bg-layer-2, color-mix(in srgb, currentColor 4%, transparent))',
      field: 'var(--dsw-alias-bg-base, color-mix(in srgb, currentColor 3%, transparent))',
      danger: 'var(--dsw-alias-state-error-primary, #d92d20)',
    }

    const styles = {
      page: {
        display: 'flex', flexDirection: 'column', gap: 12,
        width: '100%', height: '100%', minWidth: 0, minHeight: 0,
        boxSizing: 'border-box', color: tokens.text,
      },
      grow: { flex: 1 },
      header: { display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' },
      title: { fontSize: 15, fontWeight: 650, margin: 0, lineHeight: 1.4 },
      subtitle: { fontSize: 12, color: tokens.muted, margin: '3px 0 0', lineHeight: 1.5 },
      rootLine: {
        fontSize: 11, color: tokens.muted, margin: '2px 0 0', lineHeight: 1.5,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      },
      dirtyBadge: {
        fontSize: 11, color: tokens.muted, border: `1px solid ${tokens.border}`,
        borderRadius: 999, padding: '2px 9px', whiteSpace: 'nowrap',
      },
      toolbar: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      fieldLabel: { fontSize: 12, color: tokens.muted },
      select: {
        fontSize: 12, color: tokens.text, background: tokens.surface,
        border: `1px solid ${tokens.border}`, borderRadius: 8, padding: '5px 8px',
        maxWidth: 220, minWidth: 140,
      },
      scopePath: {
        fontSize: 11, color: tokens.muted, maxWidth: 260, minWidth: 0,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      },
      button: {
        fontSize: 12, color: tokens.text, background: tokens.surface,
        border: `1px solid ${tokens.border}`, borderRadius: 8, padding: '5px 11px',
        cursor: 'pointer', whiteSpace: 'nowrap',
      },
      buttonDisabled: { opacity: 0.5, cursor: 'not-allowed' },
      buttonPrimary: {
        fontSize: 12, color: '#fff', background: tokens.accent,
        border: `1px solid ${tokens.accent}`, borderRadius: 8, padding: '5px 13px',
        cursor: 'pointer', whiteSpace: 'nowrap', fontWeight: 600,
      },
      tabs: {
        display: 'inline-flex', gap: 3, padding: 3, borderRadius: 10,
        border: `1px solid ${tokens.border}`, background: tokens.surface,
      },
      tab: {
        fontSize: 12, color: tokens.muted, background: 'transparent', border: 0,
        borderRadius: 7, padding: '4px 12px', cursor: 'pointer', whiteSpace: 'nowrap',
      },
      tabActive: {
        fontSize: 12, color: tokens.text, background: tokens.raised,
        border: `1px solid ${tokens.border}`, borderRadius: 7,
        padding: '3px 11px', cursor: 'pointer', whiteSpace: 'nowrap', fontWeight: 600,
      },
      body: {
        display: 'flex', gap: 12, alignItems: 'stretch',
        flex: 1, minHeight: 0,
      },
      list: {
        width: 216, flex: 'none', overflow: 'auto', boxSizing: 'border-box',
        borderRadius: 12, border: `1px solid ${tokens.border}`, background: tokens.surface,
        padding: 4,
      },
      row: {
        display: 'flex', alignItems: 'center', gap: 8, width: '100%',
        padding: '8px 9px', borderRadius: 9, border: '1px solid transparent',
        background: 'transparent', color: tokens.text, cursor: 'pointer',
        textAlign: 'left', boxSizing: 'border-box',
      },
      rowActive: {
        display: 'flex', alignItems: 'center', gap: 8, width: '100%',
        padding: '8px 9px', borderRadius: 9,
        border: `1px solid ${tokens.accent}`,
        background: 'color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 12%, transparent)',
        color: tokens.text, cursor: 'pointer', textAlign: 'left', boxSizing: 'border-box',
      },
      rowText: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 },
      rowTitle: {
        fontSize: 12.5, fontWeight: 600, overflow: 'hidden',
        textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      },
      rowMeta: {
        fontSize: 11, color: tokens.muted, overflow: 'hidden',
        textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      },
      badge: {
        flex: 'none', fontSize: 10.5, color: tokens.muted,
        border: `1px solid ${tokens.border}`, borderRadius: 999,
        padding: '1px 7px', whiteSpace: 'nowrap',
      },
      editor: {
        flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8,
        borderRadius: 12, border: `1px solid ${tokens.border}`,
        background: tokens.surface, padding: 12, boxSizing: 'border-box',
      },
      editorHead: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      editorPath: {
        fontSize: 11.5, color: tokens.muted, maxWidth: 320, minWidth: 0,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      },
      meta: { fontSize: 11, color: tokens.muted, whiteSpace: 'nowrap' },
      readonlyHint: { fontSize: 11, color: tokens.muted },
      textarea: {
        flex: 1, minHeight: 0, width: '100%', boxSizing: 'border-box', resize: 'none',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 12.5, lineHeight: 1.6, color: tokens.text,
        background: tokens.field, border: `1px solid ${tokens.border}`,
        borderRadius: 10, padding: 10, outline: 'none',
      },
      empty: {
        padding: '32px 16px', textAlign: 'center', display: 'flex',
        flexDirection: 'column', gap: 6, alignItems: 'center', justifyContent: 'center',
        flex: 1,
      },
      emptyTitle: { fontSize: 12.5, color: tokens.text },
      emptyHint: { fontSize: 11.5, color: tokens.muted, maxWidth: 320, lineHeight: 1.6 },
      error: {
        display: 'flex', alignItems: 'center', gap: 10, fontSize: 12,
        color: tokens.text, border: `1px solid ${tokens.border}`,
        borderRadius: 10, padding: '8px 11px', background: tokens.surface,
      },
      notice: {
        fontSize: 12, color: tokens.text, border: `1px solid ${tokens.border}`,
        borderRadius: 10, padding: '7px 11px', background: tokens.surface,
      },
      noticeError: {
        fontSize: 12, color: tokens.text, border: '1px solid color-mix(in srgb, #d92d20 45%, transparent)',
        borderRadius: 10, padding: '7px 11px',
        background: 'color-mix(in srgb, #d92d20 12%, transparent)',
      },
    }

    /**
     * The localized badge text for one dimension.
     * @param {(key:string)=>string} t the locale binding.
     * @param {string} dimension the dimension value.
     * @returns {string} the badge text.
     */
    function dimensionLabel (t, dimension) {
      if (dimension === 'global') return t('dimGlobal')
      if (dimension === 'workspace') return t('dimWorkspace')
      return t('dimBundled')
    }

    /**
     * The settings page.
     * @param {{t:(key:string)=>string}} props owner props.
     * @returns {React.ReactElement} the page.
     */
    function SettingsPage ({ t }) {
      const [workspaceId, setWorkspaceId] = useState('global')
      const [tab, setTab] = useState('prompts')
      const [catalog, setCatalog] = useState(null)
      const [info, setInfo] = useState(null)
      const [workspaces, setWorkspaces] = useState([])
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [selectedId, setSelectedId] = useState(null)
      const [content, setContent] = useState('')
      const [dirty, setDirty] = useState(false)
      const [saving, setSaving] = useState(false)
      const requestToken = useRef(0)
      const readToken = useRef(0)
      const selectedRef = useRef(null)
      const saveRef = useRef(null)

      /**
       * Load the catalog of one scope.
       * @param {string} scope the workspace id, or `global`.
       * @returns {Promise<object|null>} the catalog payload.
       */
      const load = useCallback(async (scope) => {
        const token = requestToken.current + 1
        requestToken.current = token
        setLoading(true)
        setError(null)
        try {
          const payload = await getJson(`${API}/entries?workspace=${encodeURIComponent(scope)}`)
          if (token !== requestToken.current) return null
          setCatalog(payload)
          return payload
        } catch (failure) {
          if (token !== requestToken.current) return null
          setCatalog(null)
          setError(failure instanceof Error ? failure.message : String(failure))
          return null
        } finally {
          if (token === requestToken.current) setLoading(false)
        }
      }, [])

      useEffect(() => {
        let cancelled = false
        getJson(`${API}/bootstrap`).then(payload => {
          if (cancelled) return
          setInfo(payload ?? null)
          setWorkspaces(Array.isArray(payload?.workspaces) ? payload.workspaces : [])
        }).catch(() => {
          if (!cancelled) setWorkspaces([])
        })
        return () => { cancelled = true }
      }, [])

      useEffect(() => { void load(workspaceId) }, [load, workspaceId])

      const list = useMemo(() => {
        if (catalog === null) return []
        const source = tab === 'prompts' ? catalog.prompts : catalog.skills
        return Array.isArray(source) ? source : []
      }, [catalog, tab])

      const selected = useMemo(
        () => list.find(item => item.id === selectedId) ?? null,
        [list, selectedId],
      )

      useEffect(() => { selectedRef.current = selected }, [selected])

      /**
       * Ask before dropping unsaved edits.
       * @returns {boolean} whether the page may continue.
       */
      const confirmDiscard = useCallback(() => {
        if (!dirty) return true
        return window.confirm(t('discardConfirm'))
      }, [dirty, t])

      /**
       * Read one file into the editor.
       * @param {object} entry the catalog entry.
       * @returns {Promise<void>} resolves once the editor holds the content.
       */
      const readFile = useCallback(async (entry) => {
        const token = readToken.current + 1
        readToken.current = token
        try {
          const payload = await postJson(`${API}/read`, { path: entry.path })
          if (token !== readToken.current) return
          setContent(typeof payload?.content === 'string' ? payload.content : '')
          setDirty(false)
          setNotice(null)
        } catch (failure) {
          if (token !== readToken.current) return
          setContent('')
          setDirty(false)
          setNotice({
            kind: 'error',
            text: `${t('readFailed')}: ${failure instanceof Error ? failure.message : String(failure)}`,
          })
        }
      }, [t])

      /**
       * Select one entry and load its content.
       * @param {object} entry the catalog entry.
       * @returns {Promise<void>} resolves once the content is loaded.
       */
      const select = useCallback(async (entry) => {
        if (entry.id === selectedRef.current?.id) return
        if (!confirmDiscard()) return
        setSelectedId(entry.id)
        await readFile(entry)
      }, [confirmDiscard, readFile])

      /**
       * Switch the scope.
       * @param {string} next the workspace id, or `global`.
       * @returns {void}
       */
      const changeScope = useCallback((next) => {
        if (next === workspaceId) return
        if (!confirmDiscard()) return
        setWorkspaceId(next)
        setSelectedId(null)
        setContent('')
        setDirty(false)
        setNotice(null)
      }, [confirmDiscard, workspaceId])

      /**
       * Switch the tab.
       * @param {string} next the tab key.
       * @returns {void}
       */
      const changeTab = useCallback((next) => {
        if (next === tab) return
        if (!confirmDiscard()) return
        setTab(next)
        setSelectedId(null)
        setContent('')
        setDirty(false)
        setNotice(null)
      }, [confirmDiscard, tab])

      /**
       * Re-read the catalog, and the open file when there is one.
       * @returns {Promise<void>} resolves once the refresh settled.
       */
      const refresh = useCallback(async () => {
        if (!confirmDiscard()) return
        const previous = selectedRef.current
        const payload = await load(workspaceId)
        if (payload === null || previous === null) return
        const found = [...(payload.prompts ?? []), ...(payload.skills ?? [])]
          .find(item => item.id === previous.id)
        if (found === undefined) {
          setSelectedId(null)
          setContent('')
          setDirty(false)
          return
        }
        await readFile(found)
      }, [confirmDiscard, load, readFile, workspaceId])

      /**
       * Save the open file.
       * @returns {Promise<void>} resolves once the save settled.
       */
      const save = useCallback(async () => {
        const entry = selectedRef.current
        if (entry === null || !entry.editable || saving) return
        setSaving(true)
        try {
          const payload = await postJson(`${API}/write`, { path: entry.path, content })
          setDirty(false)
          setNotice({ kind: 'ok', text: t('saved') })
          setCatalog(previous => previous === null ? previous : {
            ...previous,
            prompts: (previous.prompts ?? []).map(item => item.id === entry.id
              ? { ...item, size: payload?.size ?? item.size, mtimeMs: payload?.mtimeMs ?? item.mtimeMs }
              : item),
            skills: (previous.skills ?? []).map(item => item.id === entry.id
              ? { ...item, size: payload?.size ?? item.size, mtimeMs: payload?.mtimeMs ?? item.mtimeMs }
              : item),
          })
        } catch (failure) {
          setNotice({
            kind: 'error',
            text: `${t('saveFailed')}: ${failure instanceof Error ? failure.message : String(failure)}`,
          })
        } finally {
          setSaving(false)
        }
      }, [content, saving, t])

      useEffect(() => { saveRef.current = save }, [save])

      useEffect(() => {
        const onKeyDown = (event) => {
          if (!(event.ctrlKey || event.metaKey)) return
          if (event.key !== 's' && event.key !== 'S') return
          event.preventDefault()
          void saveRef.current?.()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [])

      useEffect(() => {
        if (!dirty) return undefined
        const onBeforeUnload = (event) => {
          event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', onBeforeUnload)
        return () => window.removeEventListener('beforeunload', onBeforeUnload)
      }, [dirty])

      /**
       * Show the open file in the file manager.
       * @returns {Promise<void>} resolves once the request settled.
       */
      const reveal = useCallback(async () => {
        const entry = selectedRef.current
        if (entry === null) return
        try {
          await postJson(`${API}/reveal`, { path: entry.path })
        } catch (failure) {
          setNotice({
            kind: 'error',
            text: `${t('revealFailed')}: ${failure instanceof Error ? failure.message : String(failure)}`,
          })
        }
      }, [t])

      const scopePath = useMemo(() => {
        if (workspaceId === 'global') return null
        const workspace = workspaces.find(item => item.id === workspaceId)
        return workspace?.path ?? null
      }, [workspaceId, workspaces])

      const listBody = loading && list.length === 0
        ? h('div', { style: styles.empty }, h('div', { style: styles.emptyTitle }, t('loading')))
        : list.length === 0
          ? h('div', { style: styles.empty },
            h('div', { style: styles.emptyTitle }, tab === 'prompts' ? t('emptyPrompts') : t('emptySkills')),
            h('div', { style: styles.emptyHint }, tab === 'prompts' ? t('emptyPromptsHint') : t('emptySkillsHint')))
          : list.map(item => h('button', {
            key: item.id,
            type: 'button',
            style: item.id === selectedId ? styles.rowActive : styles.row,
            title: `${item.sourceLabel ?? ''} · ${item.displayPath ?? ''}`,
            onClick: () => { void select(item) },
          },
          h('span', { style: styles.rowText },
            h('span', { style: styles.rowTitle }, tab === 'prompts' ? item.fileName : item.name),
            h('span', { style: styles.rowMeta }, tab === 'prompts' ? item.displayPath : item.description)),
          h('span', { style: styles.badge }, dimensionLabel(t, item.dimension))))

      const editorBody = selected === null
        ? h('div', { style: styles.empty },
          h('div', { style: styles.emptyTitle }, t('selectPrompt')),
          h('div', { style: styles.emptyHint }, t('selectPromptHint')))
        : h(React.Fragment, null,
          h('div', { style: styles.editorHead },
            h('span', { style: styles.editorPath, title: selected.path }, selected.path),
            h('span', { style: styles.badge }, dimensionLabel(t, selected.dimension)),
            h('span', { style: styles.grow }),
            h('span', { style: styles.meta }, fmt('{n} {unit}', { n: content.length, unit: t('chars') })),
            h('button', { type: 'button', style: styles.button, onClick: () => { void reveal() } }, t('reveal')),
            h('button', {
              type: 'button',
              style: selected.editable
                ? styles.buttonPrimary
                : { ...styles.buttonPrimary, ...styles.buttonDisabled },
              disabled: !selected.editable || saving || !dirty,
              onClick: () => { void save() },
            }, saving ? t('saving') : t('save'))),
          selected.editable
            ? null
            : h('div', { style: styles.readonlyHint }, t('readOnlyHint')),
          h('textarea', {
            style: styles.textarea,
            value: content,
            readOnly: !selected.editable,
            spellCheck: false,
            onChange: (event) => {
              setContent(event.target.value)
              setDirty(true)
            },
          }))

      return h('div', { style: styles.page },
        h('div', { style: styles.header },
          h('div', { style: { minWidth: 0, flex: 1 } },
            h('h2', { style: styles.title }, t('title')),
            h('p', { style: styles.subtitle }, t('subtitle')),
            info === null
              ? null
              : h('p', { style: styles.rootLine, title: info.profileDir ?? '' },
                `${t('dshRoot')}: ${info.dshHome}${typeof info.profileName === 'string' ? ` · ${info.profileName}` : ''}`)),
          dirty ? h('span', { style: styles.dirtyBadge }, t('dirty')) : null),

        h('div', { style: styles.toolbar },
          h('span', { style: styles.fieldLabel }, t('scopeLabel')),
          h('select', {
            style: styles.select,
            value: workspaceId,
            onChange: (event) => changeScope(event.target.value),
          },
          h('option', { value: 'global' }, t('scopeAll')),
          workspaces.map(workspace => h('option', {
            key: workspace.id,
            value: workspace.id,
            title: workspace.path,
          }, workspace.title || t('scopeNone')))),
          scopePath === null
            ? null
            : h('span', { style: styles.scopePath, title: scopePath }, scopePath),
          h('span', { style: styles.grow }),
          h('button', {
            type: 'button',
            style: { ...styles.button, ...(loading ? styles.buttonDisabled : {}) },
            disabled: loading,
            onClick: () => { void refresh() },
          }, t('refresh')),
          h('div', { style: styles.tabs, role: 'tablist' },
            h('button', {
              type: 'button',
              role: 'tab',
              'aria-selected': tab === 'prompts',
              style: tab === 'prompts' ? styles.tabActive : styles.tab,
              onClick: () => changeTab('prompts'),
            }, t('tabPrompts')),
            h('button', {
              type: 'button',
              role: 'tab',
              'aria-selected': tab === 'skills',
              style: tab === 'skills' ? styles.tabActive : styles.tab,
              onClick: () => changeTab('skills'),
            }, t('tabSkills')))),

        error === null
          ? null
          : h('div', { style: styles.error, role: 'alert' },
            h('span', { style: styles.grow }, `${t('failed')}: ${error}`),
            h('button', { type: 'button', style: styles.button, onClick: () => { void refresh() } }, t('retry'))),

        notice === null
          ? null
          : h('div', {
            style: notice.kind === 'error' ? styles.noticeError : styles.notice,
            role: 'status',
          }, notice.text),

        h('div', { style: styles.body },
          h('div', { style: styles.list, 'aria-busy': loading }, listBody),
          h('div', { style: styles.editor }, editorBody)))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'prompt-manager: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'prompt-manager',
          order: 45,
          label: () => t('nav'),
        }, () => h(SettingsPage, { t })))
      },
    }
  },
})
