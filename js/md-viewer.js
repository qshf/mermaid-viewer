/* ================================================================
 * md-viewer.js — Markdown + LaTeX (DOM 后处理) + 代码高亮 + Mermaid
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
        flowchart: { curve: 'basis', htmlLabels: true, useMaxWidth: true },
        themeVariables: {
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif',
          fontSize: '16px',
          primaryColor: '#f4f7ff',       primaryTextColor: '#1e293b',
          primaryBorderColor: '#7c8cf8', lineColor: '#475569',
          secondaryColor: '#fff7ed',     secondaryTextColor: '#1e293b',
          secondaryBorderColor: '#fb923c',
          tertiaryColor: '#ecfdf5',      tertiaryBorderColor: '#10b981',
          edgeLabelBackground: '#ffffff',
          clusterBkg: '#f8fafc',         clusterBorder: '#cbd5e1',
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

    // ── 1. 提取 mermaid 块（在 marked 前替换） ──
    const mermaidBlocks = [];
    const mermaidRe = /```mermaid\s*\n([\s\S]*?)```/g;
    rawMd = rawMd.replace(mermaidRe, (_, code) => {
      const id = 'mermaid-' + (++this.mermaidIdCounter);
      mermaidBlocks.push({ id, code: code.trim() });
      return `<div class="mermaid-wrapper"><div class="mermaid-target" id="${id}">⏳ 渲染中...</div></div>`;
    });

    // ── 2. marked 解析（$ 原样保留，表格先正常解析） ──
    let html;
    try {
      html = marked.parse(rawMd);
    } catch (e) {
      html = `<div class="mermaid-error">Markdown 解析失败: ${this._esc(e.message)}</div>`;
    }
    container.innerHTML = html;

    // ── 3. 在 DOM 文本节点中渲染 LaTeX ──
    if (typeof katex !== 'undefined') {
      this._renderMathInDom(container);
    }

    // ── 4. 代码块高亮 ──
    if (typeof hljs !== 'undefined') {
      container.querySelectorAll('pre code[class*="language-"]').forEach(codeEl => {
        if (codeEl.className.includes('language-mermaid')) return;
        try { hljs.highlightElement(codeEl); codeEl.parentElement.classList.add('hljs'); } catch (_) {}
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
        if (target) target.innerHTML = '<div class="mermaid-error">⚠️ Mermaid 库未加载，请检查网络</div>';
      }
    }

    // ── 6. 链接 & 全屏 ──
    this._interceptLinks(container, onLinkClick);

    container.querySelectorAll('.mermaid-wrapper').forEach(wrapper => {
      const svg = wrapper.querySelector('svg');
      if (!svg) return;
      wrapper.addEventListener('click', (e) => {
        e.stopPropagation();
        wrapper.dispatchEvent(new CustomEvent('mermaid-fullscreen', {
          bubbles: true, detail: { svgElement: svg.cloneNode(true) }
        }));
      });
    });
  }

  /* ── DOM 级 LaTeX 渲染 ── */

  _renderMathInDom(root) {
    const SKIP = new Set(['PRE', 'CODE', 'SCRIPT', 'STYLE', 'TEXTAREA',
                          'KATEX', 'MATH', 'ANNOTATION', 'SEMANTICS']);

    const walk = (node) => {
      if (SKIP.has(node.nodeName)) return;

      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent;
        // 跳过不含 $ 的节点
        if (text.indexOf('$') === -1) return;

        const parent = node.parentNode;
        if (!parent) return;

        const frag = this._replaceMathInText(text);
        if (frag) {
          parent.insertBefore(frag, node);
          parent.removeChild(node);
        }
        return;
      }

      // 递归子节点
      for (let i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i]);
      }
    };

    walk(root);
  }

  /**
   * 在纯文本中查找 $$...$$ 和 $...$，替换为 KaTeX HTML
   * 返回 DocumentFragment 或 null（没有公式）
   */
  _replaceMathInText(text) {
    // 同时检测 $$ 和 $
    const hasDisplay = /\$\$/.test(text);
    const hasInline  = /(?<!\$)\$(?!\$)/.test(text);

    if (!hasDisplay && !hasInline) return null;

    // 分割文本：$$...$$ 和其他部分
    const parts = [];
    let remaining = text;

    while (remaining.length > 0) {
      const ddIdx = remaining.indexOf('$$');
      const sdIdx = remaining.search(/(?<!\$)\$(?!\$)/);

      if (ddIdx !== -1 && (sdIdx === -1 || ddIdx <= sdIdx)) {
        // 找到 $$，看是否有配对的
        const closeIdx = remaining.indexOf('$$', ddIdx + 2);
        if (closeIdx !== -1) {
          // 前面的普通文本
          if (ddIdx > 0) parts.push({ type: 'text', content: remaining.slice(0, ddIdx) });
          // 公式
          const formula = remaining.slice(ddIdx + 2, closeIdx).trim();
          parts.push({ type: 'display', content: formula });
          remaining = remaining.slice(closeIdx + 2);
        } else {
          // 未配对的 $$，当作普通文本
          parts.push({ type: 'text', content: remaining.slice(0, ddIdx + 2) });
          remaining = remaining.slice(ddIdx + 2);
        }
      } else if (sdIdx !== -1) {
        // 找到单个 $
        if (sdIdx > 0) parts.push({ type: 'text', content: remaining.slice(0, sdIdx) });
        remaining = remaining.slice(sdIdx + 1);
        // 找配对的 $
        const closeIdx = remaining.search(/(?<!\$)\$(?!\$)/);
        if (closeIdx !== -1) {
          const formula = remaining.slice(0, closeIdx).trim();
          parts.push({ type: 'inline', content: formula });
          remaining = remaining.slice(closeIdx + 1);
        } else {
          // 未配对
          parts.push({ type: 'text', content: '$' + remaining });
          remaining = '';
        }
      } else {
        // 没有更多 $
        parts.push({ type: 'text', content: remaining });
        remaining = '';
      }
    }

    // 如果只有一段文本 → 没有公式
    if (parts.length === 1 && parts[0].type === 'text') return null;

    // 构建 DocumentFragment
    const frag = document.createDocumentFragment();
    for (const part of parts) {
      if (part.type === 'text') {
        frag.appendChild(document.createTextNode(part.content));
      } else {
        try {
          const displayMode = part.type === 'display';
          const html = katex.renderToString(part.content, {
            displayMode,
            throwOnError: false,
          });
          const span = document.createElement('span');
          span.innerHTML = html;
          while (span.firstChild) frag.appendChild(span.firstChild);
        } catch (_) {
          // 渲染失败，保留原始文本
          const wrapper = part.type === 'display' ? `$$${part.content}$$` : `$${part.content}$`;
          frag.appendChild(document.createTextNode(wrapper));
        }
      }
    }

    return frag;
  }

  /* ── 内部 ── */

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
