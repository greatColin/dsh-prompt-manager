<p align="right"><img src="icon.svg" width="72" alt="Prompt manager"></p>

# dsh-prompt-manager

**English** · [中文](#中文说明)

[![dsh](https://img.shields.io/badge/dsh-0.2.x-4b6bfb)](#compatibility)
[![license](https://img.shields.io/badge/license-MIT-3da639)](LICENSE)
[![platform](https://img.shields.io/badge/platform-web%20GUI-8b5cf6)](#compatibility)
[![topic](https://img.shields.io/badge/topic-dsh--plugin-orange)](https://github.com/topics/dsh-plugin)

> A settings page that lists, opens and edits the instruction files and skills
> that actually reach the model context — per workspace, without hunting through
> folders.

![Prompt manager settings page](docs/demo.png)

## What it does

**Settings → Prompt manager** adds a two-tab page backed by the Harness's own
loading rules, so the list shows what the model will really read rather than
what happens to sit in a directory:

| Tab | Lists |
|---|---|
| **System prompts** | the `AGENTS.md` / `CLAUDE.md` / `AGENTS.local.md` / `CLAUDE.local.md` chain |
| **Skills** | `SKILL.md` and `<name>.md` skill bodies |

Each row is labelled by dimension — **global**, **workspace**, or **built-in**
(for skills) — with the file's first line as a subtitle. Picking a row opens it
in the editor on the right; **Save** writes back to the original file, and
**Show in folder** opens the containing directory in the OS file manager.

Scope follows the Workspace picker: `All (global only)` shows just the global
layer, a workspace adds its own instruction chain and skills. A footer prints
the resolved DSH root so it is clear which tree is being edited.

Saved files apply to **new** sessions; a running session keeps the context it
started with. Built-in resources inside `app.asar` are read-only — the editor
says so instead of pretending to save.

## Install

```sh
# from a clone
dsh plugin --profile web add /absolute/path/to/dsh-prompt-manager

# or straight from GitHub
dsh plugin --profile web add github:greatColin/dsh-prompt-manager
```

Or in the Web GUI: **Plugins → Add plugin** and pick the directory. Then open
**Settings → Prompt manager**. The bundle is linked, not copied, so editing
`client.js` only needs a page reload; `index.js` changes need a Harness restart.

## Limitations

- Edits go to the file on disk; there is no history, undo stack or diff view —
  use git (or the workspace's own version control) for that.
- Only the file types listed above are surfaced; other context sources (memory
  files, tool descriptions) are not editable here.
- A very large skill directory renders as a flat list; there is no search box yet.
- Writes are plain text overwrites, with no encoding detection beyond UTF-8.

## Compatibility

- DeepSeek Harness **0.2.x**, web GUI. Unofficial plugin, not affiliated with
  DeepSeek.
- Host routes live under `/prompt-manager/api`; client registers a Settings
  section. Both are internal surfaces and may need adaptation after an upgrade.
- Windows, macOS and Linux; "Show in folder" uses the platform file manager.

## Files

| Path | Role |
|---|---|
| `index.js` | Host half: `/prompt-manager/api` routes (list / read / write / reveal). |
| `client.js` | Browser half: the Settings section, tabs, list, editor, locale dictionaries. |
| `cordis.patch.yml` | Loader patch that inserts the bundle row. |
| `locale/{en,zh}.json` | Plugin manager title and description. |
| `docs/DETAIL.md` | The plugin-page document shown in Plugins. |
| `docs/preview.svg` | The illustration used by the detail page. |
| `docs/demo.png` | Screenshot used by this README. |
| `SPEC.md` | The implementation spec this plugin was built against. |

## License

MIT — see [LICENSE](LICENSE).

---

## 中文说明

> 在设置页里按工作区浏览并编辑**真正会进入模型上下文**的指令文件与技能 ——
> 不用自己去一堆目录里翻。

### 它做什么

**设置 → 提示词管理** 新增一个双标签页，列表按 Harness 自己的加载规则生成，所以看到的是模型真会读到的内容，
而不是"目录里恰好有什么"：

| 标签 | 列出 |
|---|---|
| **系统提示词** | `AGENTS.md` / `CLAUDE.md` / `AGENTS.local.md` / `CLAUDE.local.md` 指令链 |
| **技能** | `SKILL.md` 与 `<name>.md` 技能正文 |

每行标注维度 —— **全局** / **工作区** /（技能里的）**内置** —— 副标题取文件第一行。点一行就在右侧编辑器打开；
**保存**写回原文件，**在文件夹中显示**用系统文件管理器定位到所在目录。

范围跟着"工作区"选择器走：选 `All (global only)` 只看全局层，选某个工作区就叠加它自己的指令链与技能。
页脚打印解析出的 DSH 根目录，一眼能确认在改哪棵树。

保存后的文件对**新会话**生效；运行中的会话保持它启动时的上下文。`app.asar` 里的内置资源是只读的 ——
编辑器会明确说明，而不是假装保存成功。

### 安装

```sh
# 从本地目录安装
dsh plugin --profile web add /绝对路径/dsh-prompt-manager

# 或直接从 GitHub 安装
dsh plugin --profile web add github:greatColin/dsh-prompt-manager
```

或在 Web GUI 里 **Plugins → Add plugin** 选择目录，然后打开 **设置 → 提示词管理**。
安装是链接形式，改 `client.js` 只需刷新页面；改 `index.js` 需要重启 Harness。

### 已知限制

- 保存是直接改磁盘文件，没有历史、撤销栈或 diff —— 需要版本控制请用工作区自己的 git。
- 只展示上面列出的文件类型；其他上下文来源（记忆文件、工具描述）不在这里编辑。
- 技能目录很大时是一张平铺列表，暂时没有搜索框。
- 保存是纯文本覆盖，除 UTF-8 外不做编码探测。

### 兼容性

- 面向 DeepSeek Harness **0.2.x** Web GUI；非官方插件，与 DeepSeek 无隶属关系。
- Host 路由在 `/prompt-manager/api` 下，客户端注册一个设置分区；两者都是内部接口，升级后可能需要适配。
- Windows / macOS / Linux 均可，"在文件夹中显示"调用各平台自己的文件管理器。

---

## More dsh plugins

Other plugins by the same author — install any of them the same way:

| Plugin | What it does |
|---|---|
| [dsh-inline-html](https://github.com/greatColin/dsh-inline-html) | Render html fences as sandboxed, interactive pages inline in the chat. |
| [dsh-quota-panel](https://github.com/greatColin/dsh-quota-panel) | Floating card showing each saved key's plan allowance. |
| [dsh-screenshot-tool](https://github.com/greatColin/dsh-screenshot-tool) | Region screenshot with annotation, pin, copy, draft insert. |
| [dsh-token-usage](https://github.com/greatColin/dsh-token-usage) | Hourly token usage per session and workspace. |

同一作者的其他 dsh 插件，安装方式都相同。
