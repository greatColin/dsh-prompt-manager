<p align="center"><img src="icon.svg" width="96" alt="dsh-prompt-manager"></p>

<h1 align="center">dsh-prompt-manager</h1>

<p align="center"><b>English</b> · <a href="README.zh-CN.md">中文</a></p>

<div align="center">

<a href="#compatibility"><img src="https://img.shields.io/badge/dsh-0.2.x-4b6bfb" alt="dsh"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3da639" alt="license"></a>
<a href="#compatibility"><img src="https://img.shields.io/badge/platform-web%20GUI-8b5cf6" alt="platform"></a>
<a href="https://github.com/topics/dsh-plugin"><img src="https://img.shields.io/badge/topic-dsh--plugin-orange" alt="topic"></a>

</div>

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

---

## More dsh plugins

Other plugins by the same author — install any of them the same way:

| Plugin | What it does |
|---|---|
| [dsh-inline-html](https://github.com/greatColin/dsh-inline-html) | Render html fences as sandboxed, interactive pages inline in the chat. |
| [dsh-quota-panel](https://github.com/greatColin/dsh-quota-panel) | Floating card with each saved key's plan allowance. |
| [dsh-screenshot-tool](https://github.com/greatColin/dsh-screenshot-tool) | Region screenshot with annotation, pin, copy, draft insert. |
| [dsh-token-usage](https://github.com/greatColin/dsh-token-usage) | Hourly token usage per session and workspace. |
