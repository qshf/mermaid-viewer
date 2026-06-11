/* ================================================================
 * md-viewer.js — Markdown 解析 + Mermaid 渲染 + 链接拦截
 * ================================================================ */

class MDViewer {
  constructor(fileManager) {
    this.fm = fileManager;
    this.currentMdPath = null;
    this.mermaidIds = 0;

    if (typeof marked !== 'undefined') {
      marked.setOptions({ breaks: true, gfm: true });
    }
    if (typeof mermaid !== 'undefined') {
      mermaid.initialize({
        startOnLoad: false,
        theme: 'default',
        securityLevel: 'loose',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif',
      });
    }
  }

  /**
   * 渲染 MD 文件到容器
   */
  async render(path, container, onLinkClick) {
    const file = this.fm.getFile(path);
    if (!file) {
      container.innerHTML = '<div class="placeholder">❌ 文件不存在</div>';
      return;
    }
    this.currentMdPath = path;
    const rawMd = file.content;

    // 1. 提取 mermaid 代码块
    const mermaidMap = {};
    const mermaidRe = /```mermaid\s*\n([\s\S]*?)```/g;
    let match;
    while ((match = mermaidRe.exec(rawMd)) !== null) {
      const id = 'mermaid-' + (++this.mermaidIds);
      mermaidMap[id] = match[1].trim();
    }

    // 2. marked 解析
    this.mermaidIds = 0;
    let html = marked.parse(rawMd);

    // 3. 替换 mermaid 代码块为带 ID 的 wrapper
    const codeRe = /<pre><code class="language-mermaid">[\s\S]*?<\/code><\/pre>/g;
    const ids = Object.keys(mermaidMap);
    let idx = 0;
    html = html.replace(codeRe, () => {
      const id = ids[idx++] || ('mermaid-x-' + Math.random());
      return `<div class="mermaid-wrapper" data-mermaid-id="${id}">` +
             `<div class="mermaid-target" id="${id}"><em>⏳ 渲染中...</em></div></div>`;
    });

    container.innerHTML = html;

    // 4. 异步渲染 mermaid 图
    for (const [id, code] of Object.entries(mermaidMap)) {
      const target = container.querySelector('#' + id);
      if (!target) continue;
      try {
        const { svg } = await mermaid.render(id + '-svg', code);
        target.innerHTML = svg;
        target.parentElement.style.cursor = 'pointer';
      } catch (err) {
        target.innerHTML = `<div class="mermaid-error">⚠️ Mermaid 渲染失败: ${this._escapeHtml(err.message)}</div>`;
        target.parentElement.style.cursor = 'default';
      }
    }

    // 5. 拦截链接
    this._interceptLinks(container, onLinkClick);

    // 6. mermaid wrapper 点击 → 全屏查看
    container.querySelectorAll('.mermaid-wrapper').forEach(wrapper => {
      const svg = wrapper.querySelector('svg');
      if (!svg) return;
      wrapper.addEventListener('click', (e) => {
        e.stopPropagation();
        wrapper.dispatchEvent(new CustomEvent('mermaid-fullscreen', {
          bubbles: true,
          detail: { svgElement: svg.cloneNode(true) }
        }));
      });
    });
  }

  /* ---------- 内部 ---------- */

  _interceptLinks(container, onLinkClick) {
    container.querySelectorAll('a[href]').forEach(link => {
      const href = link.getAttribute('href');
      if (!href) return;
      if (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('#')) return;

      link.addEventListener('click', (e) => {
        e.preventDefault();
        const resolved = this.fm.resolvePath(this.currentMdPath, href);
        if (onLinkClick) onLinkClick(resolved.path, resolved.anchor);
      });
    });
  }

  _escapeHtml(str) {
    const el = document.createElement('span');
    el.textContent = str;
    return el.innerHTML;
  }
}
