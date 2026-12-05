<p align="center"><img src="icon.svg" width="96" alt="dsh-prompt-manager"></p>

<h1 align="center">dsh-prompt-manager</h1>

<p align="center"><a href="README.md">English</a> · <b>中文</b></p>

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

## 其他 dsh 插件

同一作者的其他 dsh 插件，安装方式都相同：

| 插件 | 作用 |
|---|---|
| [dsh-inline-html](https://github.com/greatColin/dsh-inline-html) | 把聊天里的 html 代码块直接渲染成可交互的沙箱页面。 |
| [dsh-quota-panel](https://github.com/greatColin/dsh-quota-panel) | 右下角浮窗，显示每个已保存密钥的套餐额度。 |
| [dsh-screenshot-tool](https://github.com/greatColin/dsh-screenshot-tool) | 区域截图，带标注、钉图、复制与插入草稿。 |
| [dsh-token-usage](https://github.com/greatColin/dsh-token-usage) | 按会话与工作区统计每小时的 Token 消耗。 |
