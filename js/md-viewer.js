/* ================================================================
 * md-viewer.js — 全部数学公式预处理 + 代码高亮 + Mermaid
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
      container.innerHTML = '<div class="placeholder">\u274c 文件不存在</div>';
      return;
    }
    this.currentMdPath = path;
    let rawMd = file.content;

    // ---- 1. protect code blocks ----
    const codeBlocks = [];
    rawMd = rawMd.replace(/(```[\s\S]*?```)/g, (block) => {
      codeBlocks.push(block);
      return '\x00C' + (codeBlocks.length - 1) + '\x00';
    });

    // ---- 2. extract mermaid ----
    const mermaidBlocks = [];
    const mermaidRe = /```mermaid\s*\n([\s\S]*?)```/g;
    rawMd = rawMd.replace(mermaidRe, (_, code) => {
      const id = 'mermaid-' + (++this.mermaidIdCounter);
      mermaidBlocks.push({ id, code: code.trim() });
      return '<div class="mermaid-wrapper"><div class="mermaid-target" id="' + id + '">\u23f3 渲染中...</div></div>';
    });

    // ---- 3. LaTeX: $$...$$ display then $...$ inline ----
    if (typeof katex !== 'undefined') {
      rawMd = this._processDisplayMath(rawMd);
      rawMd = this._processInlineMath(rawMd);
    }

    // ---- 4. restore code blocks ----
    rawMd = rawMd.replace(/\x00C(\d+)\x00/g, (_, i) => codeBlocks[+i]);

    // ---- 5. marked parse ----
    let html;
    try {
      html = marked.parse(rawMd);
    } catch (e) {
      html = '<div class="mermaid-error">Markdown parse error: ' + this._esc(e.message) + '</div>';
    }
    container.innerHTML = html;

    // ---- 6. code highlight ----
    if (typeof hljs !== 'undefined') {
      container.querySelectorAll('pre code[class*="language-"]').forEach(codeEl => {
        if (codeEl.className.includes('language-mermaid')) return;
        try { hljs.highlightElement(codeEl); codeEl.parentElement.classList.add('hljs'); } catch (_) {}
      });
    }

    // ---- 7. render mermaid ----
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
          target.innerHTML = '<div class="mermaid-error">\u26a0\ufe0f Mermaid: ' + this._esc(err.message) + '</div>';
          target.parentElement.style.cursor = 'default';
        }
      }
    } else {
      for (const block of mermaidBlocks) {
        const target = container.querySelector('#' + block.id);
        if (target) target.innerHTML = '<div class="mermaid-error">\u26a0\ufe0f Mermaid library not loaded</div>';
      }
    }

    // ---- 8. links & fullscreen ----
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

  /* ======== $$ display math: line-by-line parser ======== */

  _processDisplayMath(md) {
    const lines = md.split('\n');
    const out = [];
    let inBlock = false, buf = [];

    for (const line of lines) {
      if (!inBlock) {
        // lone $$ line → start block
        if (/^\s*\$\$\s*$/.test(line)) {
          inBlock = true; buf = [];
        }
        // $$...$$ on same line
        else if (/^\s*\$\$/.test(line) && /\$\$\s*$/.test(line) && line.trim() !== '$$') {
          const f = line.replace(/^\s*\$\$/, '').replace(/\$\$\s*$/, '').trim();
          out.push(this._katexRender(f, true));
        }
        // $$ at start, content follows
        else if (/^\s*\$\$/.test(line)) {
          inBlock = true;
          buf = [line.replace(/^\s*\$\$/, '')];
        }
        else { out.push(line); }
      } else {
        // closing $$
        if (/\$\$\s*$/.test(line)) {
          buf.push(line.replace(/\$\$\s*$/, ''));
          out.push(this._katexRender(buf.join('\n').trim(), true));
          inBlock = false; buf = [];
        } else { buf.push(line); }
      }
    }
    if (inBlock && buf.length) out.push('$$' + buf.join('\n') + '$$');
    return out.join('\n');
  }

  /* ======== $ inline math: single-line regex ======== */

  _processInlineMath(md) {
    // Match $...$ where:
    // - $ is not escaped with backslash
    // - $ is not adjacent to another $
    // - content is single-line, non-empty
    const re = /(?<!\\)(?<!\$)\$(?!\$)([^$\n]+?)(?<!\\)\$(?!\$)/g;
    return md.replace(re, (match, formula) => {
      const f = formula.trim();
      if (!f) return match;
      return this._katexRender(f, false);
    });
  }

  _katexRender(formula, displayMode) {
    if (!formula) return displayMode ? '$$$$' : '$$';
    try {
      return katex.renderToString(formula, { displayMode, throwOnError: false });
    } catch (_) {
      return displayMode ? '$$' + formula + '$$' : '$' + formula + '$';
    }
  }

  /* ======== helpers ======== */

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
    const vb = svg.viewBox && svg.viewBox.baseVal;
    if (vb && vb.width && vb.height) {
      svg.dataset.diagramWidth = String(vb.width);
      svg.dataset.diagramHeight = String(vb.height);
      svg.style.setProperty('--mermaid-natural-width', vb.width + 'px');
    }
    svg.removeAttribute('height');
  }

  _esc(str) {
    const el = document.createElement('span');
    el.textContent = str;
    return el.innerHTML;
  }
}
