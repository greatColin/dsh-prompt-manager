/**
 * Prompt manager Host half: the JSON API behind the "Prompt manager" settings
 * page.
 *
 * The Host owns the truth about which text files reach the model context. It
 * walks the same roots the Harness itself walks (the DSH home, the shared
 * agents home, the workspace chain, and the skill roots), then hands the page
 * one whitelist. Every read, write, and reveal is checked against that
 * whitelist, so the page can only touch the files it was just shown.
 *
 * Dependencies stay on the Node built-ins: the frontmatter parser is a small
 * local reader, so the plugin needs no build step and no extra package.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

/** Registered plugin services: the Host HTTP carrier is the only hard requirement. */
export const inject = ['webServer']

const API_PREFIX = '/prompt-manager/api'

/** Instruction file names, in the order the Harness reads one directory. */
const INSTRUCTION_FILES = ['AGENTS.md', 'CLAUDE.md', 'AGENTS.local.md', 'CLAUDE.local.md']

/** Public skill-name grammar: kebab-case, the same rule the skill registry uses. */
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * How the skill registry's own source vocabulary maps onto this page's
 * dimensions and labels.
 * @type {Map<string, {dimension:string, sourceLabel:string}>}
 */
const SKILL_SOURCES = new Map([
  ['user-dsh', { dimension: 'global', sourceLabel: '用户 .dsh' }],
  ['user-agents', { dimension: 'global', sourceLabel: '共享 agents' }],
  ['project-dsh', { dimension: 'workspace', sourceLabel: '项目 .dsh' }],
  ['project-agents', { dimension: 'workspace', sourceLabel: '项目 .agents' }],
  ['custom', { dimension: 'bundled', sourceLabel: '自定义' }],
  ['bundled', { dimension: 'bundled', sourceLabel: '内置' }],
])

/** Largest request body the API accepts, so one page cannot exhaust the Host. */
const MAX_BODY_BYTES = 8 * 1024 * 1024

/**
 * Resolve the Harness home: `$DSH_HOME` when it carries a value, otherwise `~/.dsh`.
 * @returns {string} absolute path.
 */
function resolveDshHome () {
  const fromEnv = process.env.DSH_HOME
  return fromEnv !== undefined && fromEnv.trim().length > 0
    ? path.resolve(fromEnv)
    : path.join(os.homedir(), '.dsh')
}

/**
 * Resolve the shared agents home: `$DSH_AGENTS_HOME` when it carries a value, otherwise `~/.agents`.
 * @returns {string} absolute path.
 */
function resolveAgentsHome () {
  const fromEnv = process.env.DSH_AGENTS_HOME
  return fromEnv !== undefined && fromEnv.trim().length > 0
    ? path.resolve(fromEnv)
    : path.join(os.homedir(), '.agents')
}

/**
 * Label a user-data root the way the Harness labels it: `~/.dsh` for the default
 * home, `$DSH_HOME` for a relocated one.
 * @param {string} root resolved root.
 * @param {string} defaultName directory name under the OS home.
 * @param {string} envName environment variable that relocates the root.
 * @returns {string} display form.
 */
function rootDisplay (root, defaultName, envName) {
  return root === path.join(os.homedir(), defaultName) ? `~/${defaultName}` : `$${envName}`
}

/**
 * Whether a path lives inside a packaged archive, which is never writable.
 * @param {string} target absolute path.
 * @returns {boolean} true when a path segment ends with `.asar`.
 */
function isArchivedPath (target) {
  return target.split(/[\\/]+/).some(segment => segment.toLowerCase().endsWith('.asar'))
}

/**
 * Stat one file, treating any failure as "not there".
 * @param {string} target absolute path.
 * @returns {fs.Stats|undefined} the stat result.
 */
function statFile (target) {
  try {
    const stat = fs.statSync(target)
    return stat.isFile() ? stat : undefined
  } catch {
    return undefined
  }
}

/**
 * Whether a path exists at all (a file or a directory).
 * @param {string} target absolute path.
 * @returns {boolean} existence.
 */
function pathExists (target) {
  try {
    fs.statSync(target)
    return true
  } catch {
    return false
  }
}

/**
 * Walk up from a directory to the first ancestor that holds a `.git` entry.
 * @param {string} start directory to start from.
 * @returns {string} the project root, or the starting directory when none exists.
 */
function findProjectRoot (start) {
  let current = path.resolve(start)
  while (true) {
    if (pathExists(path.join(current, '.git'))) return current
    const parent = path.dirname(current)
    if (parent === current) return path.resolve(start)
    current = parent
  }
}

/**
 * The directory chain from the project root down to the workspace directory.
 * @param {string} projectRoot the project root.
 * @param {string} workspacePath the workspace directory.
 * @returns {string[]} directories from broad to specific.
 */
function directoryChain (projectRoot, workspacePath) {
  const chain = []
  let current = path.resolve(workspacePath)
  const root = path.resolve(projectRoot)
  while (true) {
    chain.unshift(current)
    if (current === root) break
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  return chain
}

/**
 * Read the three frontmatter fields this page needs.
 *
 * The parser is deliberately minimal: it understands the `---` fence and one
 * `key: value` line per field, with optional quoting. Anything richer belongs
 * to the Harness's own YAML reader, which decides what actually loads.
 * @param {string} raw file content.
 * @returns {{name?:string,description?:string,whenToUse?:string}} parsed fields.
 */
function parseFrontmatter (raw) {
  const firstLineEnd = raw.indexOf('\n')
  if (firstLineEnd < 0) return {}
  if (raw.slice(0, firstLineEnd).replace(/\r$/, '') !== '---') return {}
  const start = firstLineEnd + 1
  let lineStart = start
  let closing = -1
  while (lineStart <= raw.length) {
    const newline = raw.indexOf('\n', lineStart)
    const lineEnd = newline < 0 ? raw.length : newline
    if (raw.slice(lineStart, lineEnd).replace(/\r$/, '').trim() === '---') {
      closing = lineStart
      break
    }
    if (newline < 0) break
    lineStart = newline + 1
  }
  if (closing < 0) return {}
  const fields = {}
  for (const line of raw.slice(start, closing).split('\n')) {
    const match = /^\s*(name|description|whenToUse)\s*:\s*(.*)$/.exec(line)
    if (match === null) continue
    let value = match[2].trim()
    if (value.length >= 2
      && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1)
    }
    fields[match[1]] = value
  }
  return fields
}

/**
 * Read one skill file's frontmatter.
 * @param {string} filePath absolute path of the skill file.
 * @returns {{name:string,description:string,whenToUse:string|null}|null} the parsed skill, or null when it does not qualify.
 */
function readSkillFrontmatter (filePath) {
  let raw
  try {
    raw = fs.readFileSync(filePath, 'utf8')
  } catch {
    return null
  }
  const fields = parseFrontmatter(raw)
  const name = fields.name ?? ''
  const description = fields.description ?? ''
  if (name.length === 0 || description.length === 0) return null
  if (!SKILL_NAME.test(name)) return null
  const whenToUse = fields.whenToUse
  return {
    name,
    description,
    whenToUse: whenToUse === undefined || whenToUse.length === 0 ? null : whenToUse,
  }
}

/**
 * Locate the packaged skill root.
 *
 * `$DSH_BUNDLED_SKILL_DIR` is the Harness's own spelling, but the Host process
 * does not always carry it. The packaged skills ship inside the application
 * archive, so the install layout is the other honest way to find them. Each
 * candidate is used only when it really exists.
 * @returns {string|null} the root path, or null when no packaged root exists.
 */
function resolveBundledSkillDir () {
  const candidates = []
  const fromEnv = process.env.DSH_BUNDLED_SKILL_DIR
  if (fromEnv !== undefined && fromEnv.trim().length > 0) candidates.push(path.resolve(fromEnv))
  const installDir = process.env.DSH_INSTALL_DIR
  if (installDir !== undefined && installDir.trim().length > 0) {
    candidates.push(path.resolve(installDir, '..', 'dsh-agent-preset', 'skills'))
  }
  const resourcesPath = process.resourcesPath
  if (typeof resourcesPath === 'string' && resourcesPath.length > 0) {
    candidates.push(path.join(resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-agent-preset', 'skills'))
  }
  if (typeof process.execPath === 'string' && process.execPath.length > 0) {
    candidates.push(path.join(
      path.dirname(process.execPath),
      'resources',
      'app.asar',
      'dsh',
      'node_modules',
      '@deepseek-ai',
      'dsh-agent-preset',
      'skills',
    ))
  }
  for (const candidate of candidates) {
    if (pathExists(candidate)) return candidate
  }
  return null
}

/**
 * Send one JSON response.
 * @param {import('node:http').ServerResponse} res response.
 * @param {number} status HTTP status.
 * @param {unknown} payload JSON body.
 */
function sendJson (res, status, payload) {
  const text = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
  })
  res.end(text)
}

/**
 * Read and parse a JSON request body.
 * @param {import('node:http').IncomingMessage} req request.
 * @returns {Promise<Record<string, unknown>|null>} the parsed body, or null when it is not a JSON object.
 */
async function readJsonBody (req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) return null
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim().length === 0) return {}
  try {
    const parsed = JSON.parse(text)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed
      : null
  } catch {
    return null
  }
}

/**
 * Write text back to a file without changing the file's own conventions.
 *
 * The page edits text in a textarea, and a textarea hands back `\n` line
 * endings. A file that was written with CRLF keeps CRLF, and a byte-order
 * mark stays a byte-order mark.
 * @param {string} filePath absolute path.
 * @param {string} content the new content.
 */
function writePreservingConventions (filePath, content) {
  let eol = '\n'
  let bom = ''
  try {
    const current = fs.readFileSync(filePath, 'utf8')
    if (current.startsWith('\uFEFF')) bom = '\uFEFF'
    if (current.includes('\r\n')) eol = '\r\n'
  } catch {
    // A file that cannot be read keeps the plain conventions.
  }
  let body = content.startsWith('\uFEFF') ? content.slice(1) : content
  if (eol === '\r\n') body = body.replace(/\r?\n/g, '\r\n')
  fs.writeFileSync(filePath, bom + body, 'utf8')
}

/**
 * Open the file manager at one path.
 * @param {string} filePath absolute file path.
 * @param {string} folderPath absolute folder path to show.
 * @param {import('@deepseek-ai/cordis').Context} ctx plugin context.
 * @returns {void}
 */
function revealInFileManager (filePath, folderPath, ctx) {
  try {
    let child
    if (process.platform === 'win32') {
      child = spawn('explorer.exe', ['/select,', filePath])
    } else if (process.platform === 'darwin') {
      child = spawn('open', ['-R', filePath])
    } else {
      child = spawn('xdg-open', [folderPath])
    }
    child.on('error', error => {
      ctx.logger?.warn?.(`prompt-manager: cannot open the file manager: ${String(error)}`)
    })
    child.unref()
  } catch (error) {
    throw error
  }
}

/**
 * Host half entry: serve the settings page's prompt catalog and file actions.
 * @param {import('@deepseek-ai/cordis').Context} ctx plugin context.
 */
export function apply (ctx) {
  const dshHome = resolveDshHome()
  const agentsHome = resolveAgentsHome()

  /**
   * The paths the page may touch. Every `entries` request rebuilds it, so the
   * page can only act on the files it was shown in the request it made.
   * @type {Map<string, {kind:string, editable:boolean, revealDir:string}>}
   */
  const allowed = new Map()

  /**
   * The workspace list, or an empty list when the registry service is absent.
   * @returns {{id:string,title:string,path:string}[]} the workspaces.
   */
  function listWorkspaces () {
    try {
      const registry = ctx.get('workspaceRegistry')
      if (registry === undefined) return []
      return registry.list().map(workspace => ({
        id: String(workspace.id),
        title: workspace.title,
        path: workspace.path,
      }))
    } catch (error) {
      ctx.logger?.warn?.(`prompt-manager: workspace registry unavailable: ${String(error)}`)
      return []
    }
  }

  /**
   * The directory the Harness starts in, or the process directory as a fallback.
   * @returns {string} absolute path.
   */
  function defaultDirectory () {
    try {
      const workingDirectory = ctx.get('workingDirectory')
      if (workingDirectory?.defaultDirectory !== undefined) return workingDirectory.defaultDirectory
    } catch (error) {
      ctx.logger?.warn?.(`prompt-manager: working directory unavailable: ${String(error)}`)
    }
    return process.cwd()
  }

  /**
   * The display form of one path: relative to the workspace, then to a user
   * home, then absolute.
   * @param {string} target absolute path.
   * @param {string|null} workspacePath the selected workspace directory.
   * @returns {string} display path.
   */
  function displayPath (target, workspacePath) {
    if (workspacePath !== null) {
      const relative = path.relative(workspacePath, target)
      if (relative.length > 0 && !relative.startsWith('..') && !path.isAbsolute(relative)) {
        return relative.split(path.sep).join('/')
      }
    }
    const inDshHome = path.relative(dshHome, target)
    if (inDshHome.length > 0 && !inDshHome.startsWith('..') && !path.isAbsolute(inDshHome)) {
      return `${rootDisplay(dshHome, '.dsh', 'DSH_HOME')}/${inDshHome.split(path.sep).join('/')}`
    }
    const inAgentsHome = path.relative(agentsHome, target)
    if (inAgentsHome.length > 0 && !inAgentsHome.startsWith('..') && !path.isAbsolute(inAgentsHome)) {
      return `${rootDisplay(agentsHome, '.agents', 'DSH_AGENTS_HOME')}/${inAgentsHome.split(path.sep).join('/')}`
    }
    return target
  }

  /**
   * Collect the instruction files that reach the context, broad to specific.
   * @param {string|null} workspacePath the selected workspace directory.
   * @param {string} projectRoot the workspace's project root.
   * @returns {object[]} the instruction entries.
   */
  function collectPrompts (workspacePath, projectRoot) {
    const prompts = []
    /**
     * Append one instruction file when it exists.
     * @param {string} filePath absolute path.
     * @param {string} dimension `global` or `workspace`.
     * @param {string} sourceLabel human label for the source.
     * @returns {void}
     */
    const push = (filePath, dimension, sourceLabel) => {
      const stat = statFile(filePath)
      if (stat === undefined) return
      prompts.push({
        id: filePath,
        path: filePath,
        displayPath: displayPath(filePath, workspacePath),
        fileName: path.basename(filePath),
        dimension,
        sourceLabel,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        editable: !isArchivedPath(filePath),
      })
    }
    push(path.join(dshHome, 'AGENTS.md'), 'global', 'DSH 全局')
    push(path.join(agentsHome, 'AGENTS.md'), 'global', '共享 agents')
    if (workspacePath === null) return prompts
    for (const directory of directoryChain(projectRoot, workspacePath)) {
      const label = directory === workspacePath
        ? '当前目录'
        : directory === projectRoot ? '项目根' : '项目子目录'
      for (const fileName of INSTRUCTION_FILES) {
        push(path.join(directory, fileName), 'workspace', label)
      }
    }
    return prompts
  }

  /**
   * Collect the skills that reach the context, through the Harness's own skill
   * registry.
   *
   * The registry already applies the Harness's discovery rules: it walks the
   * project roots, the user roots, and the packaged root, and it keeps one
   * winner per skill name. Asking it is therefore the exact answer to "what
   * would reach the model", and this page never invents a second rule.
   * @param {string|null} workspacePath the selected workspace directory.
   * @returns {Promise<object[]|null>} the skill entries, or null when the registry cannot answer.
   */
  async function collectSkillsFromRegistry (workspacePath) {
    const registry = ctx.get('skills')
    if (registry === undefined) return null
    let summaries
    try {
      summaries = await registry.list({ cwd: workspacePath ?? undefined })
    } catch (error) {
      ctx.logger?.warn?.(`prompt-manager: skill registry unavailable: ${String(error)}`)
      return null
    }
    const entries = []
    for (const summary of summaries) {
      if (typeof summary.path !== 'string' || summary.path.length === 0) continue
      const source = SKILL_SOURCES.get(summary.source)
      // Without a workspace only the roots that do not depend on one apply.
      if (workspacePath === null && source?.dimension === 'workspace') continue
      const stat = statFile(summary.path)
      if (stat === undefined) continue
      const dir = summary.resourceBase?.kind === 'directory'
        ? summary.resourceBase.path
        : path.dirname(summary.path)
      entries.push({
        id: summary.path,
        path: summary.path,
        displayPath: displayPath(summary.path, workspacePath),
        dir,
        name: summary.name,
        description: summary.description,
        whenToUse: summary.whenToUse ?? null,
        dimension: source?.dimension ?? 'global',
        sourceLabel: source?.sourceLabel ?? summary.source,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        editable: !isArchivedPath(summary.path),
      })
    }
    if (entries.length === 0) {
      // The registry merges the global layer with the viewing scope's chain. A
      // Host plugin has no scope, so a provider that an agent preset mounted in
      // its own layer stays invisible here and the registry answers empty.
      // That is no answer at all, and the local scan answers instead.
      ctx.logger?.warn?.('prompt-manager: skill registry returned no skills in this context; scanning the roots directly')
      return null
    }
    entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
    return entries
  }

  /**
   * Collect the skills by scanning the roots myself.
   *
   * This is the fallback for a composition without the skill registry. It
   * follows the same roots, in the same order, and keeps one winner per name.
   * @param {string|null} workspacePath the selected workspace directory.
   * @param {string} projectRoot the workspace's project root.
   * @returns {object[]} the skill entries.
   */
  function collectSkillsFromDisk (workspacePath, projectRoot) {
    const roots = []
    if (workspacePath !== null) {
      roots.push({ root: path.join(projectRoot, '.dsh', 'skills'), dimension: 'workspace', sourceLabel: '项目 .dsh', skipSystem: false })
      roots.push({ root: path.join(projectRoot, '.agents', 'skills'), dimension: 'workspace', sourceLabel: '项目 .agents', skipSystem: false })
    }
    roots.push({ root: path.join(dshHome, 'skills'), dimension: 'global', sourceLabel: '用户 .dsh', skipSystem: true })
    roots.push({ root: path.join(agentsHome, 'skills'), dimension: 'global', sourceLabel: '用户 .agents', skipSystem: false })
    const bundled = resolveBundledSkillDir()
    if (bundled !== null) {
      roots.push({ root: bundled, dimension: 'bundled', sourceLabel: '内置', skipSystem: false })
    }

    const skills = []
    const claimed = new Set()
    for (const definition of roots) {
      let entries
      try {
        entries = fs.readdirSync(definition.root, { withFileTypes: true })
      } catch {
        // A missing root is normal: most machines have no project skills.
        continue
      }
      for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
        if (definition.skipSystem && entry.name === '.system') continue
        const entryPath = path.join(definition.root, entry.name)
        let filePath
        let dirPath
        if (entry.isDirectory()) {
          filePath = path.join(entryPath, 'SKILL.md')
          dirPath = entryPath
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
          filePath = entryPath
          dirPath = definition.root
        } else {
          continue
        }
        const stat = statFile(filePath)
        if (stat === undefined) continue
        const frontmatter = readSkillFrontmatter(filePath)
        if (frontmatter === null) continue
        if (claimed.has(frontmatter.name)) continue
        claimed.add(frontmatter.name)
        skills.push({
          id: filePath,
          path: filePath,
          displayPath: displayPath(filePath, workspacePath),
          dir: dirPath,
          name: frontmatter.name,
          description: frontmatter.description,
          whenToUse: frontmatter.whenToUse,
          dimension: definition.dimension,
          sourceLabel: definition.sourceLabel,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          editable: definition.dimension !== 'bundled' && !isArchivedPath(filePath),
        })
      }
    }
    skills.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
    return skills
  }

  /**
   * The skills for one scope: the registry's answer when it is available, and
   * a local scan when it is not.
   * @param {string|null} workspacePath the selected workspace directory.
   * @param {string} projectRoot the workspace's project root.
   * @returns {Promise<object[]>} the skill entries.
   */
  async function collectSkills (workspacePath, projectRoot) {
    const fromRegistry = await collectSkillsFromRegistry(workspacePath)
    if (fromRegistry !== null) return fromRegistry
    return collectSkillsFromDisk(workspacePath, projectRoot)
  }

  /**
   * Rebuild the whitelist from one catalog response.
   * @param {object[]} prompts instruction entries.
   * @param {object[]} skills skill entries.
   * @returns {void}
   */
  function rebuildWhitelist (prompts, skills) {
    allowed.clear()
    for (const prompt of prompts) {
      allowed.set(prompt.path, {
        kind: 'file',
        editable: prompt.editable,
        revealDir: path.dirname(prompt.path),
      })
    }
    for (const skill of skills) {
      allowed.set(skill.path, { kind: 'file', editable: skill.editable, revealDir: skill.dir })
      allowed.set(skill.dir, { kind: 'dir', editable: false, revealDir: skill.dir })
    }
  }

  /**
   * Answer the page's bootstrap request: the roots it works with and the
   * workspaces it can switch to.
   * @param {import('node:http').ServerResponse} res response.
   * @returns {void}
   */
  function bootstrap (res) {
    let profileDir = process.env.DSH_PROFILE_DIR ?? null
    let profileName = process.env.DSH_PROFILE ?? null
    if (profileDir === null) {
      // The Host process does not always carry the profile variables. The
      // profile directory is still the one the harness works in, so read it
      // from there when the default directory sits inside the profile tree.
      const candidate = defaultDirectory()
      if (path.dirname(candidate) === path.join(dshHome, 'profiles')) {
        profileDir = candidate
        profileName = path.basename(candidate)
      }
    }
    if (profileName === null && profileDir !== null) profileName = path.basename(profileDir)
    sendJson(res, 200, {
      dshHome,
      agentsHome,
      profileName,
      profileDir,
      platform: process.platform,
      defaultDirectory: defaultDirectory(),
      workspaces: listWorkspaces(),
    })
  }

  /**
   * Answer the page's catalog request for one scope.
   * @param {URL} url request URL.
   * @param {import('node:http').ServerResponse} res response.
   * @returns {Promise<void>} resolves once the response is sent.
   */
  async function entries (url, res) {
    const requested = url.searchParams.get('workspace') ?? 'global'
    const workspace = requested === 'global'
      ? undefined
      : listWorkspaces().find(candidate => candidate.id === requested)
    const workspacePath = workspace?.path ?? null
    const projectRoot = workspacePath === null ? null : findProjectRoot(workspacePath)
    const prompts = collectPrompts(workspacePath, projectRoot ?? '')
    const skills = await collectSkills(workspacePath, projectRoot ?? '')
    rebuildWhitelist(prompts, skills)
    sendJson(res, 200, {
      scope: {
        kind: workspace === undefined ? 'global' : 'workspace',
        workspaceId: workspace?.id ?? 'global',
        title: workspace?.title ?? null,
        path: workspacePath,
        projectRoot,
      },
      prompts,
      skills,
    })
  }

  /**
   * Read one whitelisted file.
   * @param {Record<string, unknown>} body request body.
   * @param {import('node:http').ServerResponse} res response.
   * @returns {void}
   */
  function read (body, res) {
    const target = body.path
    if (typeof target !== 'string' || target.length === 0) {
      return sendJson(res, 400, { error: 'path is required' })
    }
    const entry = allowed.get(path.resolve(target))
    if (entry === undefined || entry.kind !== 'file') {
      return sendJson(res, 403, { error: 'forbidden' })
    }
    const stat = statFile(target)
    if (stat === undefined) {
      return sendJson(res, 404, { error: 'not found' })
    }
    let content
    try {
      content = fs.readFileSync(target, 'utf8')
    } catch (error) {
      return sendJson(res, 500, { error: String(error) })
    }
    sendJson(res, 200, {
      content,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      editable: entry.editable,
    })
  }

  /**
   * Write one whitelisted file.
   * @param {Record<string, unknown>} body request body.
   * @param {import('node:http').ServerResponse} res response.
   * @returns {void}
   */
  function write (body, res) {
    const target = body.path
    const content = body.content
    if (typeof target !== 'string' || target.length === 0 || typeof content !== 'string') {
      return sendJson(res, 400, { error: 'path and content are required' })
    }
    const entry = allowed.get(path.resolve(target))
    if (entry === undefined || entry.kind !== 'file') {
      return sendJson(res, 403, { error: 'forbidden' })
    }
    if (!entry.editable) {
      return sendJson(res, 403, { error: 'read-only' })
    }
    try {
      writePreservingConventions(target, content)
    } catch (error) {
      return sendJson(res, 500, { error: String(error) })
    }
    const stat = statFile(target)
    sendJson(res, 200, { size: stat?.size ?? 0, mtimeMs: stat?.mtimeMs ?? Date.now() })
  }

  /**
   * Show one whitelisted file in the file manager.
   * @param {Record<string, unknown>} body request body.
   * @param {import('node:http').ServerResponse} res response.
   * @returns {void}
   */
  function reveal (body, res) {
    const target = body.path
    if (typeof target !== 'string' || target.length === 0) {
      return sendJson(res, 400, { error: 'path is required' })
    }
    const entry = allowed.get(path.resolve(target))
    if (entry === undefined) {
      return sendJson(res, 403, { error: 'forbidden' })
    }
    try {
      revealInFileManager(target, entry.revealDir, ctx)
    } catch (error) {
      return sendJson(res, 500, { error: String(error) })
    }
    sendJson(res, 200, { ok: true })
  }

  const dispose = ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const route = url.pathname
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (route === `${API_PREFIX}/bootstrap`) return bootstrap(res)
        if (route === `${API_PREFIX}/entries`) {
          entries(url, res).catch(error => {
            ctx.logger?.warn?.(`prompt-manager: entries failed: ${String(error)}`)
            if (!res.headersSent) sendJson(res, 500, { error: String(error) })
          })
          return undefined
        }
        return sendJson(res, 404, { error: 'not found' })
      }
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
      const run = async () => {
        const body = await readJsonBody(req)
        if (body === null) return sendJson(res, 400, { error: 'invalid JSON body' })
        if (route === `${API_PREFIX}/read`) return read(body, res)
        if (route === `${API_PREFIX}/write`) return write(body, res)
        if (route === `${API_PREFIX}/reveal`) return reveal(body, res)
        return sendJson(res, 404, { error: 'not found' })
      }
      run().catch(error => {
        ctx.logger?.warn?.(`prompt-manager: request failed: ${String(error)}`)
        if (!res.headersSent) sendJson(res, 500, { error: String(error) })
      })
    },
  })

  ctx.effect(() => () => {
    dispose()
    allowed.clear()
  }, 'prompt-manager: routes')
}
