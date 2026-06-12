/* ================================================================
 * md-viewer.js — Markdown 解析 + LaTeX + 代码高亮 + Mermaid
 * ================================================================ */

class MDViewer {
  constructor(fileManager) {
    this.fm = fileManager;
    this.currentMdPath = null;
    this.mermaidIdCounter = 0;

    if (typeof marked !== 'undefined') {
      marked.setOptions({ breaks: true, gfm: true });
    }
    if (typeof mermaid !== 'undefined') {
      mermaid.initialize({
        startOnLoad: false,
        theme: 'base',
        securityLevel: 'loose',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif',
        flowchart: {
          curve: 'basis',
          htmlLabels: true,
          useMaxWidth: true,
        },
        themeVariables: {
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif',
          fontSize: '16px',
          primaryColor: '#f4f7ff',
          primaryTextColor: '#1e293b',
          primaryBorderColor: '#7c8cf8',
          lineColor: '#475569',
          secondaryColor: '#fff7ed',
          secondaryTextColor: '#1e293b',
          secondaryBorderColor: '#fb923c',
          tertiaryColor: '#ecfdf5',
          tertiaryBorderColor: '#10b981',
          edgeLabelBackground: '#ffffff',
          clusterBkg: '#f8fafc',
          clusterBorder: '#cbd5e1',
        },
      });
    }
  }

  async render(path, container, onLinkClick) {
    const file = this.fm.getFile(path);
    if (!file) {
      container.innerHTML = '<div class="placeholder">❌ 文件不存在</div>';
      return;
    }
    this.currentMdPath = path;
    let rawMd = file.content;

    // ── 1. 提取 mermaid 块 ──
    const mermaidBlocks = [];
    const mermaidRe = /```mermaid\s*\n([\s\S]*?)```/g;
    rawMd = rawMd.replace(mermaidRe, (_, code) => {
      const id = 'mermaid-' + (++this.mermaidIdCounter);
      mermaidBlocks.push({ id, code: code.trim() });
      return `<div class="mermaid-wrapper"><div class="mermaid-target" id="${id}">⏳ 渲染中...</div></div>`;
    });

    // ── 2. LaTeX 数学公式 → 预处理渲染为 HTML ──
    if (typeof katex !== 'undefined') {
      // 2a. 块级公式 $$...$$
      rawMd = rawMd.replace(/\$\$([\s\S]*?)\$\$/g, (_, formula) => {
        try {
          return katex.renderToString(formula.trim(), {
            displayMode: true,
            throwOnError: false,
          });
        } catch (_) {
          return `$$${formula}$$`;
        }
      });

      // 2b. 行内公式 $...$（不跨行，不匹配 $$）
      rawMd = rawMd.replace(/(?<!\$)\$(?!\$)([^$\n]+?)\$(?!\$)/g, (_, formula) => {
        try {
          return katex.renderToString(formula.trim(), {
            displayMode: false,
            throwOnError: false,
          });
        } catch (_) {
          return `$${formula}$`;
        }
      });
    }

    // ── 3. marked 解析 ──
    let html;
    try {
      html = marked.parse(rawMd);
    } catch (e) {
      html = `<div class="mermaid-error">Markdown 解析失败: ${this._esc(e.message)}</div>`;
    }
    container.innerHTML = html;

    // ── 4. 代码块语法高亮 ──
    if (typeof hljs !== 'undefined') {
      container.querySelectorAll('pre code[class*="language-"]').forEach(codeEl => {
        if (codeEl.className.includes('language-mermaid')) return;
        try {
          hljs.highlightElement(codeEl);
          codeEl.parentElement.classList.add('hljs');
        } catch (_) {}
      });
    }

    // ── 5. 渲染 mermaid ──
    if (typeof mermaid !== 'undefined') {
      for (const block of mermaidBlocks) {
        const target = container.querySelector('#' + block.id);
        if (!target) continue;
        try {
          const { svg } = await mermaid.render(block.id + '-s', block.code);
          target.innerHTML = svg;
          this._prepareMermaidSvg(target.querySelector('svg'));
          target.parentElement.style.cursor = 'pointer';
        } catch (err) {
          target.innerHTML = `<div class="mermaid-error">⚠️ Mermaid: ${this._esc(err.message)}</div>`;
          target.parentElement.style.cursor = 'default';
        }
      }
    } else {
      for (const block of mermaidBlocks) {
        const target = container.querySelector('#' + block.id);
        if (target) {
          target.innerHTML = '<div class="mermaid-error">⚠️ Mermaid 库未加载，请检查网络</div>';
        }
      }
    }

    // ── 6. 拦截链接 ──
    this._interceptLinks(container, onLinkClick);

    // ── 7. mermaid 点击 → 全屏 ──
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

  _prepareMermaidSvg(svg) {
    if (!svg) return;
    svg.classList.add('mermaid-svg');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('role', 'img');

    const viewBox = svg.viewBox?.baseVal;
    if (viewBox && viewBox.width && viewBox.height) {
      svg.dataset.diagramWidth = String(viewBox.width);
      svg.dataset.diagramHeight = String(viewBox.height);
      svg.style.setProperty('--mermaid-natural-width', `${viewBox.width}px`);
    }
    svg.removeAttribute('height');
  }

  _esc(str) {
    const el = document.createElement('span');
    el.textContent = str;
    return el.innerHTML;
  }
}
