# Mermaid Viewer

一个纯前端的 Markdown / HTML 文档查看器，适合把本地项目文档、Mermaid 图表、代码文件和静态 HTML 放在同一个界面里浏览。

## 功能

- 打开 Zip 压缩包、拖放文件夹，或使用 File System Access API 打开本地目录。
- 打开项目时可按目录名过滤不需要浏览的内容，默认跳过 `.venv` 和 `data`，避免读取大量无关文件。
- 渲染 Markdown、Mermaid 图表、KaTeX 数学公式和代码高亮。
- 预览 HTML 文件，并支持 HTML 内部相对链接跳转。
- 浏览图片、代码文件，并支持 Command / Ctrl + 点击符号跳转定义。
- 左侧文件树和右侧文档结构栏均可折叠。
- Mermaid 图表支持全屏查看、缩放、拖拽和下载 SVG。
- 本地目录模式下支持编辑并保存文件到磁盘。
- Markdown 编辑支持类似 Obsidian 的 Live Preview：未编辑块保持渲染，当前块显示源码并实时更新预览。
- 监听本地目录变更，自动刷新当前视图。

## 使用方式

直接用浏览器打开 `index.html` 即可使用。

推荐使用 Chrome 或 Edge，以获得完整的本地文件夹读写能力。其他现代浏览器也可以使用 Zip 上传、文件夹选择和拖放等只读能力，但可能不支持直接保存到磁盘。

打开项目之前，可以在选择区的“打开时忽略目录”中用逗号填写目录名，例如 `.venv, data, node_modules`。命中的目录及其内容不会加载到查看器中；以 `.` 开头的隐藏目录和 `__pycache__` 也会自动跳过。

数学公式支持行内 `$...$`，以及块级 `$$...$$` 和 `\[...\]`。

## 快捷操作

- `Ctrl / Command + S`：编辑模式下保存。
- `Ctrl / Command + O`：重新打开项目文件。
- `Ctrl / Command + 0`：重置内容缩放。
- `Ctrl / Command + 鼠标滚轮`：缩放内容区。
- `Ctrl / Command + 左右方向键`：在跳转历史中前进 / 后退。

## 项目结构

```text
.
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── app.js
│   ├── code-viewer.js
│   ├── file-manager.js
│   ├── fs-access.js
│   ├── html-viewer.js
│   ├── md-viewer.js
│   ├── symbol-index.js
│   └── ui.js
└── test.md
```

## 依赖

页面通过 CDN 加载以下前端库：

- JSZip
- marked
- Mermaid
- highlight.js
- KaTeX

## 说明

这是一个静态前端应用，不需要构建步骤。若需要离线使用，可以将 CDN 依赖下载到本地后调整 `index.html` 中的引用路径。
