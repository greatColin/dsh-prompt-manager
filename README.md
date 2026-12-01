# dsh-prompt-manager

在设置页里按工作区浏览并编辑会进入模型上下文的指令文件（`AGENTS.md`、`CLAUDE.md` 等）与技能（`SKILL.md`）。

## 安装

用 DSH 的插件管理器安装本目录（等价于 `plugin_manager` 的 `install_bundle`，目标为本目录绝对路径）。安装完成后，打开「设置 → 提示词管理」即可使用。

本插件只读写它自己列出的文件：内置（`app.asar` 内）资源一律只读，保存只影响新会话。
