/* ================================================================
 * md-viewer.js — 混合策略：$$ 逐行预处理 + $ DOM 后处理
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

    // 1. protect code blocks
    const codeBlocks = [];
    rawMd = rawMd.replace(/(```[\s\S]*?```)/g, (block) => {
      codeBlocks.push(block);
      return '\x00C' + (codeBlocks.length - 1) + '\x00';
    });

    // 2. extract mermaid
    const mermaidBlocks = [];
    const mermaidRe = /```mermaid\s*\n([\s\S]*?)```/g;
    rawMd = rawMd.replace(mermaidRe, (_, code) => {
      const id = 'mermaid-' + (++this.mermaidIdCounter);
      mermaidBlocks.push({ id, code: code.trim() });
      return '<div class="mermaid-wrapper"><div class="mermaid-target" id="' + id + '">⏳ 渲染中...</div></div>';
    });

    // 3. $$$$ display math: line-by-line parser
    if (typeof katex !== 'undefined') {
      rawMd = this._processDisplayMath(rawMd);
    }

    // 4. restore code blocks
    rawMd = rawMd.replace(/\x00C(\d+)\x00/g, (_, i) => codeBlocks[+i]);

    // 5. marked parse
    let html;
    try {
      html = marked.parse(rawMd);
    } catch (e) {
      html = '<div class="mermaid-error">Markdown parse error: ' + this._esc(e.message) + '</div>';
    }
    container.innerHTML = html;

    // 6. DOM inline $...$
    if (typeof katex !== 'undefined') {
      this._renderInlineMath(container);
    }

    // 7. code highlight
    if (typeof hljs !== 'undefined') {
      container.querySelectorAll('pre code[class*="language-"]').forEach(codeEl => {
        if (codeEl.className.includes('language-mermaid')) return;
        try { hljs.highlightElement(codeEl); codeEl.parentElement.classList.add('hljs'); } catch (_) {}
      });
    }

    // 8. render mermaid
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
          target.innerHTML = '<div class="mermaid-error">⚠️ Mermaid: ' + this._esc(err.message) + '</div>';
          target.parentElement.style.cursor = 'default';
        }
      }
    } else {
      for (const block of mermaidBlocks) {
        const target = container.querySelector('#' + block.id);
        if (target) target.innerHTML = '<div class="mermaid-error">⚠️ Mermaid library not loaded</div>';
      }
    }

    // 9. links & fullscreen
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

  /* -------- display math $$...$$ line parser -------- */

  _processDisplayMath(md) {
    const lines = md.split('\n');
    const out = [];
    let inBlock = false;
    let buf = [];

    for (const line of lines) {
      if (!inBlock) {
        if (/^\s*\$\$\s*$/.test(line)) {
          // line is ONLY $$ → start of block
          inBlock = true;
          buf = [];
        } else if (/^\s*\$\$/.test(line) && /\$\$\s*$/.test(line) && line.trim() !== '$$') {
          // $$$$ on same line with content → single-line display math
          const formula = line.replace(/^\s*\$\$/, '').replace(/\$\$\s*$/, '').trim();
          out.push(this._renderDisplayFormula(formula));
        } else if (/^\s*\$\$/.test(line)) {
          // $$$$ at start, more on this line
          inBlock = true;
          buf = [line.replace(/^\s*\$\$/, '')];
        } else {
          out.push(line);
        }
      } else {
        if (/\$\$\s*$/.test(line)) {
          // closing $$
          const rest = line.replace(/\$\$\s*$/, '');
          buf.push(rest);
          const formula = buf.join('\n').trim();
          out.push(this._renderDisplayFormula(formula));
          inBlock = false;
          buf = [];
        } else {
          buf.push(line);
        }
      }
    }

    if (inBlock && buf.length > 0) {
      out.push('$$' + buf.join('\n') + '$$');
    }

    return out.join('\n');
  }

  _renderDisplayFormula(formula) {
    if (!formula || typeof katex === 'undefined') return '$$' + formula + '$$';
    try {
      return katex.renderToString(formula, { displayMode: true, throwOnError: false });
    } catch (_) {
      return '$$' + formula + '$$';
    }
  }

  /* -------- inline math $...$ DOM walker -------- */

  _renderInlineMath(root) {
    const SKIP = new Set(['PRE', 'CODE', 'SCRIPT', 'STYLE', 'TEXTAREA',
                          'MATH', 'SEMANTICS', 'ANNOTATION']);

    const walk = (node) => {
      if (SKIP.has(node.nodeName)) return;
      if (node.classList && node.classList.contains('katex')) return;

      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent;
        // look for single $...$ (not $$)
        const re = /(?<!\$)(?<!\\)\$(?!\$)([^$\n]+?)(?<!\\)\$(?!\$)/g;
        if (!re.test(text)) return;
        re.lastIndex = 0;

        const parent = node.parentNode;
        if (!parent) return;

        const frag = this._replaceInlineMath(text, re);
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

  _replaceInlineMath(text, re) {
    const parts = [];
    let lastIdx = 0;
    let match;

    re.lastIndex = 0;
    while ((match = re.exec(text)) !== null) {
      if (match.index > lastIdx) {
        parts.push({ type: 'text', content: text.slice(lastIdx, match.index) });
      }
      parts.push({ type: 'math', content: match[1].trim() });
      lastIdx = re.lastIndex;
    }
    if (lastIdx < text.length) {
      parts.push({ type: 'text', content: text.slice(lastIdx) });
    }

    if (parts.length === 0 || (parts.length === 1 && parts[0].type === 'text')) return null;

    const frag = document.createDocumentFragment();
    for (const p of parts) {
      if (p.type === 'text') {
        frag.appendChild(document.createTextNode(p.content));
      } else {
        try {
          const html = katex.renderToString(p.content, { displayMode: false, throwOnError: false });
          const span = document.createElement('span');
          span.innerHTML = html;
          while (span.firstChild) frag.appendChild(span.firstChild);
        } catch (_) {
          frag.appendChild(document.createTextNode('$' + p.content + '$'));
        }
      }
    }
    return frag;
  }

  /* -------- helpers -------- */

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
    const viewBox = svg.viewBox && svg.viewBox.baseVal;
    if (viewBox && viewBox.width && viewBox.height) {
      svg.dataset.diagramWidth = String(viewBox.width);
      svg.dataset.diagramHeight = String(viewBox.height);
      svg.style.setProperty('--mermaid-natural-width', viewBox.width + 'px');
    }
    svg.removeAttribute('height');
  }

  _esc(str) {
    const el = document.createElement('span');
    el.textContent = str;
    return el.innerHTML;
  }
}
