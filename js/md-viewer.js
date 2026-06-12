/* ================================================================
 * md-viewer.js — 混合策略：$$ 预处理 + $ DOM 后处理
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

    // ── 1. 保护代码块 ──
    const codeBlocks = [];
    rawMd = rawMd.replace(/(```[\s\S]*?```)/g, (block) => {
      codeBlocks.push(block);
      return `\x00C${codeBlocks.length - 1}\x00`;
    });

    // ── 2. 提取 mermaid ──
    const mermaidBlocks = [];
    const mermaidRe = /```mermaid\s*\n([\s\S]*?)```/g;
    rawMd = rawMd.replace(mermaidRe, (_, code) => {
      const id = 'mermaid-' + (++this.mermaidIdCounter);
      mermaidBlocks.push({ id, code: code.trim() });
      return `<div class="mermaid-wrapper"><div class="mermaid-target" id="${id}">⏳ 渲染中...</div></div>`;
    });

    // ── 3. 预处理 $$...$$（跨行公式，marked 前替换） ──
    if (typeof katex !== 'undefined') {
      rawMd = rawMd.replace(/\$\$([\s\S]*?)\$\$/g, (_, formula) => {
        try {
          return katex.renderToString(formula.trim(), {
            displayMode: true,
            throwOnError: false,
          });
        } catch (_) { return `$$${formula}$$`; }
      });
    }

    // ── 4. 还原代码块 ──
    rawMd = rawMd.replace(/\x00C(\d+)\x00/g, (_, i) => codeBlocks[+i]);

    // ── 5. marked 解析 ──
    let html;
    try {
      html = marked.parse(rawMd);
    } catch (e) {
      html = `<div class="mermaid-error">Markdown 解析失败: ${this._esc(e.message)}</div>`;
    }
    container.innerHTML = html;

    // ── 6. DOM 后处理 $...$（行内公式，表格友好） ──
    if (typeof katex !== 'undefined') {
      this._renderInlineMath(container);
    }

    // ── 7. 代码高亮 ──
    if (typeof hljs !== 'undefined') {
      container.querySelectorAll('pre code[class*="language-"]').forEach(codeEl => {
        if (codeEl.className.includes('language-mermaid')) return;
        try { hljs.highlightElement(codeEl); codeEl.parentElement.classList.add('hljs'); } catch (_) {}
      });
    }

    // ── 8. 渲染 mermaid ──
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

    // ── 9. 链接 & 全屏 ──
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

  /* ── DOM 行内公式 $...$ ── */

  _renderInlineMath(root) {
    const SKIP = new Set(['PRE', 'CODE', 'SCRIPT', 'STYLE', 'TEXTAREA',
                          'MATH', 'SEMANTICS', 'ANNOTATION']);

    const walk = (node) => {
      if (SKIP.has(node.nodeName)) return;
      // 跳过已渲染的 KaTeX
      if (node.classList && node.classList.contains('katex')) return;

      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent;
        if (!/(?<!\$)\$(?!\$)/.test(text)) return;  // 没有行内 $

        const parent = node.parentNode;
        if (!parent) return;

        const frag = this._replaceInlineMath(text);
        if (frag) {
          parent.insertBefore(frag, node);
          parent.removeChild(node);
        }
        return;
      }

      for (let i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i]);
      }
    };

    walk(root);
  }

  _replaceInlineMath(text) {
    const parts = [];
    let remaining = text;

    while (remaining.length > 0) {
      const idx = remaining.search(/(?<!\$)\$(?!\$)/);
      if (idx === -1) {
        parts.push({ type: 'text', content: remaining });
        break;
      }

      if (idx > 0) parts.push({ type: 'text', content: remaining.slice(0, idx) });
      remaining = remaining.slice(idx + 1);

      const closeIdx = remaining.search(/(?<!\$)\$(?!\$)/);
      if (closeIdx !== -1) {
        const formula = remaining.slice(0, closeIdx).trim();
        parts.push({ type: 'math', content: formula });
        remaining = remaining.slice(closeIdx + 1);
      } else {
        parts.push({ type: 'text', content: '$' + remaining });
        remaining = '';
      }
    }

    if (parts.length === 1 && parts[0].type === 'text') return null;

    const frag = document.createDocumentFragment();
    for (const part of parts) {
      if (part.type === 'text') {
        frag.appendChild(document.createTextNode(part.content));
      } else {
        try {
          const html = katex.renderToString(part.content, {
            displayMode: false,
            throwOnError: false,
          });
          const span = document.createElement('span');
          span.innerHTML = html;
          while (span.firstChild) frag.appendChild(span.firstChild);
        } catch (_) {
          frag.appendChild(document.createTextNode('$' + part.content + '$'));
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
