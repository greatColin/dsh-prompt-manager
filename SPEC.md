# dsh-prompt-manager — 实现规格（给开发子代理）

你要在 DSH（DeepSeek Harness）桌面版里实现一个**提示词管理**插件，作为一个新的**设置页**。
本文件是你唯一的规格来源，按它实现；不要自行改动需求范围。

---

## 0. 交付物

目录：`C:\Users\52408\Documents\deepseek-harness\default-workspace\dsh-prompt-manager\`

```
package.json          # 含 dsh.bundle.patch 与 dsh.client 段
cordis.patch.yml      # 插入本插件 Host 行
index.js              # Host 半：webServer 路由（列目录 / 读 / 写 / 打开文件夹）
client.js             # Client 半：设置页 UI（window.__ModuleLoader__ 模块）
locale/zh.json
locale/en.json
icon.svg
docs/DETAIL.md        # 插件详情文档（中文），简短即可
README.md             # 一句话说明 + 安装方式
SPEC.md               # 本文件，保留
```

必须能用 `plugin_manager` 的 `action: install_bundle`、`target` 为上面目录的绝对路径安装成功。

---

## 1. 功能需求（来自用户，必须全部覆盖）

1. 读取当前 DSH 实例配置，拿到实例根目录（DSH home，默认 `~/.dsh`），定位全局 `AGENTS.md`。
2. 可选择某个工作区（DSH workspace 列表）；不选工作区 = 只看全局维度。
3. 按 DSH 的真实加载规则，整理出“会进入模型上下文的文字类文件”：
   - `AGENTS.md` / `CLAUDE.md` / `AGENTS.local.md` / `CLAUDE.local.md` 指令链
   - 技能（Skill）文件 `SKILL.md` / `<name>.md`
4. 设置页内两个标签页：**系统提示词** 与 **技能**。
5. 左侧是列表（标题 + 一行小字详情，超出用省略号截断）；
   右侧点击某条后进行编辑的编辑器。
6. 列表必须突出维度：**全局** / **工作区** /（技能里的）**内置**。
7. 每条内容有“在文件夹中显示”按钮，打开对应文件夹（Windows 用资源管理器定位）。
8. 保存：编辑器可改内容并保存回原文件；只读来源（在 app.asar 内）不可保存，要明确提示。

---

## 2. 已知的 DSH 事实（照抄，不要重新设计）

### 2.1 插件形态

参照现成样板（**先读它们**）：

- Host 半样板：`C:\Users\52408\Documents\deepseek-harness\default-workspace\dsh-token-usage\index.js`
  - 导出 `export const inject = ['webServer']`（本插件再加 `workspaceRegistry`，如该服务名不可用则降级为只读工作区列表为空）
  - `export function apply(ctx, config)` 里 `ctx.webServer.register({ kind: 'prefix', path: '/prompt-manager/api', handler: (req, res) => {...} })`，返回值为 dispose，用 `ctx.effect()` 释放。
- Client 半样板：`C:\Users\52408\Documents\deepseek-harness\default-workspace\dsh-token-usage\client.js`
  - 文件首行结构固定：
    ```js
    window.__ModuleLoader__.load({
      id: 'dsh-prompt-manager',
      factory(require) {
        const React = require('react')
        const h = React.createElement
        ...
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
    ```
  - 设置页组件只拿到 owner props `{ close }`（可忽略），其余数据自己用 `fetch('/prompt-manager/api/...')` 拉。
- `package.json` 参考 `...\dsh-token-usage\package.json`：`"type": "module"`、`exports` 里要有 `"."`、`"./client"`、`"./locale/*.json"`、`"./icon"`，
  `"dsh": { "bundle": { "patch": "./cordis.patch.yml" }, "client": { "platform": "web", "immediately": true, "inject": ["@deepseek-ai/dsh-client-ui-settings"] } }`。
- `cordis.patch.yml` 参考 `...\dsh-token-usage\cordis.patch.yml`：
  ```yaml
  - insert:
      - id: prompt-manager
        name: 'dsh-prompt-manager'
  ```
- 安装前必须读 `D:\2611New\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-agent-preset\skills\dsh-doc\references\host-plugin.md`，
  按它的“显示清单”补齐 locale 标题/描述、`docs/DETAIL.md`（可无图）、`icon.svg`（自己画一个简单的、原创的图标，不要用默认占位）。

> 读 app.asar 内的文件：**只能用 `read` 工具**，路径形如
> `D:\2611New\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai\...`。不要用 grep/rg/Get-ChildItem/node 直接遍历 asar。

### 2.2 指令文件加载规则（必须精确复刻）

全局根（按优先级）：

1. `<dshHome>/AGENTS.md`，`dshHome` = 环境变量 `DSH_HOME`，否则 `~/.dsh`
2. `<agentsHome>/AGENTS.md`，`agentsHome` = `DSH_AGENTS_HOME`，否则 `~/.agents`

工作区链：

- `workspacePath` = 所选 workspace 的目录
- `projectRoot` = 从 `workspacePath` 向上找第一个含 `.git` 的目录；找不到就用 `workspacePath` 本身
- 目录链 = `projectRoot` → `workspacePath`（逐级向下，含两端）
- 每个目录的候选文件名：`AGENTS.md`、`CLAUDE.md`、`AGENTS.local.md`、`CLAUDE.local.md`
- **只列出实际存在的文件**，按 全局 → 工作区（broad-to-specific）顺序

### 2.3 技能加载规则（必须精确复刻）

根目录与优先级（每根只扫一层：`<root>/<name>/SKILL.md` 或 `<root>/<name>.md`）：

| 维度 | 来源 label | 路径 |
|---|---|---|
| 工作区 | 项目 .dsh | `<projectRoot>/.dsh/skills` |
| 工作区 | 项目 .agents | `<projectRoot>/.agents/skills` |
| 全局 | 用户 .dsh | `<dshHome>/skills`（跳过 `.system`） |
| 全局 | 用户 .agents | `<agentsHome>/skills` |
| 内置 | 内置 | 环境变量 `DSH_BUNDLED_SKILL_DIR`（存在才列，且只读） |

- frontmatter 用 YAML：必须有字符串 `name` 与 `description`，且 `name` 为 kebab-case；可选 `whenToUse`。
  解析失败/缺字段的条目**跳过**（不要报错中断）。
- 条目 `path` 是 `SKILL.md` 或 `<name>.md` 的绝对路径；`dir` 是其所在技能目录（用于“打开文件夹”）。
- 没选工作区时，只列全局 + 内置。

### 2.4 可写性

- 路径以 `.asar` 结尾的区段（如 `...\app.asar\dsh\...`）：`editable: false`，原因“内置资源，只读”。
- 其余：`editable: true`。
- 写文件：直接按 UTF-8 覆盖原文件（不要改换行符策略，按读到的原样写回）。

---

## 3. Host API（`/prompt-manager/api`，全部返回 JSON）

统一：`GET` 读、`POST` 改；`POST` body 为 JSON，`Content-Type: application/json`；错误 `{ error: string }` + 4xx/5xx。

### `GET /prompt-manager/api/bootstrap`

```json
{
  "dshHome": "C:\\Users\\x\\.dsh",
  "agentsHome": "C:\\Users\\x\\.agents",
  "profileName": "desktop",
  "profileDir": "C:\\Users\\x\\.dsh\\profiles\\desktop",
  "platform": "win32",
  "defaultDirectory": "C:\\Users\\x\\Documents\\deepseek-harness\\default-workspace",
  "workspaces": [{ "id": "...", "title": "...", "path": "C:\\..." }]
}
```

- `workspaces` 用 `ctx.workspaceRegistry.list()`；字段名以 `@deepseek-ai/dsh-workspace` 的 `src/types.ts` 为准
  （读 `D:\2611New\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-workspace\src\types.ts` 确认；给前端时统一映射成 `id/title/path`）。
- `defaultDirectory` 用 `ctx.workingDirectory.defaultDirectory`（取不到就传 `process.cwd()`）。
- 任一服务取不到就降级为 `[]` / `null`，不要 500。

### `GET /prompt-manager/api/entries?workspace=<id>`

- `workspace` 缺省或 `global` → 只看全局。
- 返回：

```json
{
  "scope": {
    "kind": "global" | "workspace",
    "workspaceId": "...", "title": "...", "path": "C:\\...",
    "projectRoot": "C:\\..."
  },
  "prompts": [{
    "id": "<绝对路径>",
    "path": "C:\\...\\AGENTS.md",
    "displayPath": "~/.dsh/AGENTS.md",
    "fileName": "AGENTS.md",
    "dimension": "global" | "workspace",
    "sourceLabel": "DSH 全局" | "共享 agents" | "项目根" | "当前目录",
    "size": 1234,
    "mtimeMs": 1700000000000,
    "editable": true
  }],
  "skills": [{
    "id": "<绝对路径>",
    "path": "C:\\...\\SKILL.md",
    "displayPath": "~/.dsh/skills/foo/SKILL.md",
    "dir": "C:\\...\\foo",
    "name": "foo",
    "description": "....",
    "whenToUse": "...." | null,
    "dimension": "global" | "workspace" | "bundled",
    "sourceLabel": "用户 .dsh" | "项目 .dsh" | "内置" | ...,
    "size": 1234,
    "mtimeMs": 1700000000000,
    "editable": true
  }]
}
```

- 每次 `entries` 请求都要重建一份服务端**路径白名单**（本次返回的 prompts+skills 的 `path` 与 `dir`），`read`/`write`/`reveal` 只接受白名单内的路径。
- `displayPath`：把 home 替换成 `~`，工作区内路径相对 `workspacePath`；全局用 `~/.dsh/...`、`~/.agents/...`。

### `POST /prompt-manager/api/read`

body `{ "path": "C:\\..." }` → `{ "content": "...", "size": 1234, "mtimeMs": ..., "editable": true }`
（路径不在白名单 → 403；不存在 → 404）

### `POST /prompt-manager/api/write`

body `{ "path": "...", "content": "..." }` → `{ "size": 1234, "mtimeMs": ... }`
（不可写 → 403 `{ error: "read-only" }`）

### `POST /prompt-manager/api/reveal`

body `{ "path": "..." }` → `{ "ok": true }`
用 `node:child_process`：
- win32: `spawn('explorer.exe', ['/select,', 文件绝对路径])`（目录则直接传目录）
- darwin: `spawn('open', ['-R', path])`
- 其他: `spawn('xdg-open', [dirname(path)])`
`detached: true, stdio: 'ignore'` 并 `unref()`；失败返回 500 带原因。

---

## 4. Client UI（设置页）

主题用 `var(--...)` 主题 token，不要硬编码深色/浅色；可先用 `cordis_inspect_query`（platform=client, provider=Theme, method=listTokens）拿 token 名，
取不到就用 `currentColor` / `inherit` 加半透明灰，保证两套主题都可用。

布局（对应需求里的 1/2/3/4）：

```
┌ 提示词管理 ──────────────────────────────────────────────────┐
│ [工作区: 全部（仅全局） ▾]  [刷新]        [系统提示词] [技能]   │  ← 1/2 标签页 + 工作区选择
├────────────────────────┬────────────────────────────────────┤
│ AGENTS.md              │ AGENTS.md                  [打开所在文件夹] [保存] │
│ ~/.dsh/AGENTS.md  全局 │ (等宽 textarea，占满剩余高度)        │
│ ─────────────────────  │                                     │
│ SKILL.md               │                                     │
│ dsh-doc · 提供 DSH...  │                                     │
│ ~/.dsh/skills/...  全局│                                     │
└────────────────────────┴────────────────────────────────────┘
```

- 标签页：`系统提示词`（prompts）、`技能`（skills）；切换保留工作区选择。
- 工作区下拉：`全部（仅全局）` + 每个 workspace `title`，副标题显示路径（可用 title 属性）。
- 列表项：
  - 标题：`fileName`（指令）或 `name`（技能）
  - 小字：指令显示 `displayPath`；技能显示 `description`（`text-overflow: ellipsis; white-space: nowrap; overflow: hidden`）
  - 右侧维度徽标：`全局` / `工作区` / `内置`
  - 选中项高亮
- 编辑器：
  - 顶部一行：文件路径（可截断）+ 维度徽标 + `在文件夹中显示` 按钮 + `保存` 按钮
  - `textarea` 等宽、撑满、可滚动；显示字符数；只读时 `readOnly` + 提示「内置资源，只读」
  - 未保存改动：标题/状态显示「未保存」，切走/刷新前用 `window.confirm` 拦一下
  - `Ctrl/Cmd+S` 保存
  - 保存成功：更新列表项的 mtime/size，提示「已保存，新会话生效」
- 状态：加载中骨架/文字、错误条（可重试）、空态（例如「当前范围下没有指令文件」/「没有发现技能」）。
- 文案全部走 locale（zh 默认，en 必须有），中文字体正常。

---

## 5. 约束

- 不改 DSH 安装目录、不改 `$DSH_PROFILE_DIR` 下任何文件、不跑 `pnpm`。
- 安装只用 `plugin_manager`（`action: install_bundle`，`target` 为插件目录绝对路径）。
- `index.js` / `client.js` 是纯 JS（不支持 TS、不要构建步骤），Node 内置模块可直接 import（`node:fs`、`node:path`、`node:os`、`node:child_process`；`yaml` 包不一定可解析，
  **frontmatter 自己用最小解析器**：只取 `---` 包围块里 `name:`、`description:`、`whenToUse:` 三种行，支持引号，够用即可）。
- 自测：用 `pwsh` 的 `Invoke-RestMethod` 打 `http://127.0.0.1:<端口>/prompt-manager/api/...`？端口未知 → 改为：安装后用
  `cordis_inspect_query`（host, Config, listConfigs 过滤 `name: 'dsh-prompt-manager'`）确认行已挂载；再用
  `cordis_inspect_query`（client, Slots, listSubTree）确认 `settings.section` 下出现 `prompt-manager`。
- 不要写 mock HTML 预览、不要做设计稿；装好后以真实设置页为准。

---

## 6. 完成时汇报

1. 插件目录与文件清单
2. `install_bundle` 的返回（`application`、`warnings`）
3. 两条 cordis 校验结果（Host 行、Client slot）
4. Host API 用手工核对（例如在 Host 进程内无法直接 curl 就说明未验证）
5. 你无法验证的部分，明确列出
