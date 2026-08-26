/* ================================================================
 * md-viewer.js — Markdown + LaTeX + 代码高亮 + Mermaid
 * ================================================================ */

class MDViewer {
  constructor(fileManager) {
    this.fm = fileManager;
    this.currentMdPath = null;
    this.mermaidIdCounter = 0;
    this.renderVersion = 0;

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

  async render(path, container, onLinkClick, contentOverride = null, renderVersion = null) {
    renderVersion = renderVersion || ++this.renderVersion;
    const file = this.fm.getFile(path);
    if (!file) {
      container.innerHTML = '<div class="placeholder">\u274c 文件不存在</div>';
      return;
    }
    this.currentMdPath = path;
    // 编辑态传入临时内容时不改写文件管理器中的已保存版本。
    let rawMd = typeof contentOverride === 'string' ? contentOverride : file.content;

    // ---- 1. extract fenced blocks before math parsing ----
    const codeBlocks = [];
    const mermaidBlocks = [];
    rawMd = this._extractFencedBlocks(rawMd, codeBlocks, mermaidBlocks);

    // ---- 2. protect inline code before math parsing ----
    const inlineCode = [];
    rawMd = this._protectInlineCode(rawMd, inlineCode);

    // ---- 3. LaTeX: keep formulas opaque until Markdown is parsed ----
    const mathBlocks = [];
    rawMd = this._processDisplayMath(rawMd, mathBlocks);
    rawMd = this._processInlineMath(rawMd, mathBlocks);

    // ---- 4. restore code before Markdown parse ----
    rawMd = rawMd.replace(/\x00I(\d+)\x00/g, (_, i) => inlineCode[+i]);
    rawMd = rawMd.replace(/\x00C(\d+)\x00/g, (_, i) => codeBlocks[+i]);

    // ---- 5. marked parse ----
    let html;
    try {
      html = marked.parse(rawMd);
    } catch (e) {
      html = '<div class="mermaid-error">Markdown parse error: ' + this._esc(e.message) + '</div>';
    }
    // Mermaid 是异步渲染的。输入很快时，较早的结果不能覆盖更新后的预览。
    if (renderVersion !== this.renderVersion) return;
    container.innerHTML = html;

    // ---- 6. hydrate math placeholders after Markdown parse ----
    this._hydrateMath(container, mathBlocks);
    this._resolveImages(container);

    // ---- 7. code highlight ----
    if (typeof hljs !== 'undefined') {
      container.querySelectorAll('pre code[class*="language-"]').forEach(codeEl => {
        if (codeEl.className.includes('language-mermaid')) return;
        try { hljs.highlightElement(codeEl); codeEl.parentElement.classList.add('hljs'); } catch (_) {}
      });
    }

    // ---- 8. render mermaid ----
    if (typeof mermaid !== 'undefined') {
      for (const block of mermaidBlocks) {
        if (renderVersion !== this.renderVersion) return;
        const target = container.querySelector('#' + block.id);
        if (!target) continue;
        try {
          const { svg } = await mermaid.render(block.id + '-s', block.code);
          if (renderVersion !== this.renderVersion) return;
          target.innerHTML = svg;
          this._prepareMermaidSvg(target.querySelector('svg'));
          target.parentElement.style.cursor = 'pointer';
        } catch (err) {
          if (renderVersion !== this.renderVersion) return;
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

    // ---- 9. links & fullscreen ----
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

  async renderLive(path, container, onLinkClick, content) {
    const file = this.fm.getFile(path);
    if (!file) {
      container.innerHTML = '<div class="placeholder">\u274c 文件不存在</div>';
      return [];
    }

    const renderVersion = ++this.renderVersion;
    const blocks = this._splitLiveBlocks(content);
    container.innerHTML = '';

    for (let index = 0; index < blocks.length; index++) {
      if (renderVersion !== this.renderVersion) return blocks;
      const wrapper = document.createElement('div');
      wrapper.className = 'live-preview-block';
      wrapper.dataset.liveBlockIndex = String(index);
      container.appendChild(wrapper);
      await this.render(path, wrapper, onLinkClick, blocks[index].source, renderVersion);
    }

    return blocks;
  }

  /* ======== fenced code / Mermaid ======== */

  _extractFencedBlocks(md, codeBlocks, mermaidBlocks) {
    return md.replace(/(^|\n)([ \t]{0,3})(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)\n\2\3[ \t]*(?=\n|$)/g,
      (match, prefix, indent, fence, info, code) => {
        const lang = (info || '').trim().split(/\s+/)[0].toLowerCase();
        if (lang === 'mermaid') {
          const id = 'mermaid-' + (++this.mermaidIdCounter);
          mermaidBlocks.push({ id, code: code.trim() });
          return prefix + '<div class="mermaid-wrapper"><div class="mermaid-target" id="' + id + '">\u23f3 渲染中...</div></div>';
        }

        codeBlocks.push(match.slice(prefix.length));
        return prefix + '\x00C' + (codeBlocks.length - 1) + '\x00';
      });
  }

  _splitLiveBlocks(source) {
    const text = String(source || '');
    const lines = text.split('\n');
    const offsets = [];
    const blocks = [];
    let offset = 0;
    let startLine = 0;
    let fence = null;

    lines.forEach(line => {
      offsets.push(offset);
      offset += line.length + 1;
    });

    const pushBlock = (endLine) => {
      if (endLine < startLine) return;
      const start = offsets[startLine] || 0;
      const end = endLine + 1 < offsets.length ? offsets[endLine + 1] - 1 : text.length;
      const block = text.slice(start, end);
      if (block.trim()) blocks.push({ start, end, source: block });
    };

    lines.forEach((line, index) => {
      const match = line.match(/^\s*(`{3,}|~{3,})/);
      if (match) {
        if (!fence) fence = match[1][0];
        else if (fence === match[1][0]) fence = null;
      }

      if (!fence && !line.trim()) {
        pushBlock(index - 1);
        startLine = index + 1;
      }
    });

    if (startLine < lines.length) pushBlock(lines.length - 1);
    return blocks;
  }

  _protectInlineCode(md, inlineCode) {
    let out = '';
    let i = 0;

    while (i < md.length) {
      if (md[i] !== '`') {
        out += md[i++];
        continue;
      }

      let tickCount = 1;
      while (md[i + tickCount] === '`') tickCount++;
      const fence = '`'.repeat(tickCount);
      const end = md.indexOf(fence, i + tickCount);

      if (end === -1 || md.slice(i + tickCount, end).includes('\n')) {
        out += md[i++];
        continue;
      }

      inlineCode.push(md.slice(i, end + tickCount));
      out += '\x00I' + (inlineCode.length - 1) + '\x00';
      i = end + tickCount;
    }

    return out;
  }

  /* ======== LaTeX extraction ======== */

  _processDisplayMath(md, mathBlocks) {
    const lines = md.split('\n');
    const out = [];
    let inBlock = false;
    let buf = [];
    let closingDelimiter = null;

    for (const line of lines) {
      if (!inBlock) {
        if (/^\s*\$\$\s*$/.test(line)) {
          inBlock = true;
          buf = [];
          closingDelimiter = '$$';
        }
        else if (/^\s*\$\$/.test(line) && /\$\$\s*$/.test(line) && line.trim() !== '$$') {
          const formula = line.replace(/^\s*\$\$/, '').replace(/\$\$\s*$/, '').trim();
          out.push(this._mathPlaceholder(mathBlocks, formula, true));
        }
        else if (/^\s*\$\$/.test(line)) {
          inBlock = true;
          buf = [line.replace(/^\s*\$\$/, '')];
          closingDelimiter = '$$';
        }
        else if (/^\s*\\\[\s*$/.test(line)) {
          inBlock = true;
          buf = [];
          closingDelimiter = '\\]';
        }
        else if (/^\s*\\\[/.test(line) && /\\\]\s*$/.test(line)) {
          const formula = line.replace(/^\s*\\\[/, '').replace(/\\\]\s*$/, '').trim();
          out.push(this._mathPlaceholder(mathBlocks, formula, true));
        }
        else if (/^\s*\\\[/.test(line)) {
          inBlock = true;
          buf = [line.replace(/^\s*\\\[/, '')];
          closingDelimiter = '\\]';
        }
        else {
          out.push(line);
        }
      } else {
        const isBracketBlock = closingDelimiter === '\\]';
        const isClosed = isBracketBlock ? /\\\]\s*$/.test(line) : /\$\$\s*$/.test(line);
        if (isClosed) {
          buf.push(line.replace(isBracketBlock ? /\\\]\s*$/ : /\$\$\s*$/, ''));
          out.push(this._mathPlaceholder(mathBlocks, buf.join('\n').trim(), true));
          inBlock = false;
          buf = [];
          closingDelimiter = null;
        } else {
          buf.push(line);
        }
      }
    }

    if (inBlock) {
      out.push(closingDelimiter === '\\]' ? '\\[' : '$$');
      out.push(...buf);
    }

    return out.join('\n');
  }

  _processInlineMath(md, mathBlocks) {
    let out = '';
    let i = 0;

    while (i < md.length) {
      if (!this._isInlineMathStart(md, i)) {
        out += md[i++];
        continue;
      }

      const end = this._findInlineMathEnd(md, i + 1);
      if (end === -1) {
        out += md[i++];
        continue;
      }

      const formula = md.slice(i + 1, end).trim();
      if (!formula) {
        out += md.slice(i, end + 1);
      } else {
        out += this._mathPlaceholder(mathBlocks, formula, false);
      }
      i = end + 1;
    }

    return out;
  }

  _mathPlaceholder(mathBlocks, formula, displayMode) {
    const id = mathBlocks.length;
    mathBlocks.push({ formula, displayMode });

    if (displayMode) {
      return '<div class="math-placeholder" data-math-id="' + id + '"></div>';
    }
    return '<span class="math-placeholder" data-math-id="' + id + '"></span>';
  }

  _hydrateMath(container, mathBlocks) {
    container.querySelectorAll('.math-placeholder[data-math-id]').forEach(el => {
      const math = mathBlocks[Number(el.dataset.mathId)];
      if (!math) return;
      el.replaceWith(this._renderMathElement(math.formula, math.displayMode));
    });
  }

  _renderMathElement(formula, displayMode) {
    const el = document.createElement(displayMode ? 'div' : 'span');
    el.className = displayMode ? 'math-block' : 'math-inline';

    if (typeof katex === 'undefined') {
      el.textContent = displayMode ? '$$' + formula + '$$' : '$' + formula + '$';
      el.classList.add('math-unrendered');
      return el;
    }

    try {
      el.innerHTML = katex.renderToString(formula, {
        displayMode,
        throwOnError: false,
        strict: 'warn',
      });
    } catch (err) {
      el.classList.add('math-error');
      el.textContent = displayMode ? '$$' + formula + '$$' : '$' + formula + '$';
      el.title = err.message || 'LaTeX render error';
    }

    return el;
  }

  _isInlineMathStart(text, i) {
    if (text[i] !== '$') return false;
    if (this._isEscaped(text, i)) return false;
    if (text[i - 1] === '$' || text[i + 1] === '$') return false;
    if (!text[i + 1] || /\s/.test(text[i + 1])) return false;
    return true;
  }

  _findInlineMathEnd(text, start) {
    for (let i = start; i < text.length; i++) {
      if (text[i] === '\n') return -1;
      if (text[i] !== '$') continue;
      if (this._isEscaped(text, i)) continue;
      if (text[i - 1] === '$' || text[i + 1] === '$') continue;
      if (/\s/.test(text[i - 1] || '')) continue;
      return i;
    }
    return -1;
  }

  _isEscaped(text, i) {
    let slashCount = 0;
    for (let j = i - 1; j >= 0 && text[j] === '\\'; j--) slashCount++;
    return slashCount % 2 === 1;
  }

  /* ======== helpers ======== */

  _resolveImages(container) {
    container.querySelectorAll('img[src]').forEach(img => {
      const src = img.getAttribute('src');
      if (!src || this._isExternalResource(src)) return;

      const [pathPart, suffix = ''] = src.split(/([?#].*)/, 2);
      const decodedPath = this._decodePath(pathPart);
      const resolved = this.fm.resolvePath(this.currentMdPath, decodedPath);
      const url = this.fm.getResourceUrl ? this.fm.getResourceUrl(resolved.path) : null;

      img.dataset.originalSrc = src;
      if (url) {
        img.src = url + suffix;
        img.loading = 'lazy';
        img.decoding = 'async';
        img.classList.add('md-image');
        return;
      }

      this._replaceMissingImage(img, resolved.path);
    });
  }

  _replaceMissingImage(img, resolvedPath) {
    const missing = document.createElement('div');
    missing.className = 'image-missing';

    const title = document.createElement('div');
    title.className = 'image-missing-title';
    title.textContent = '图片未找到';

    const path = document.createElement('div');
    path.className = 'image-missing-path';
    path.textContent = resolvedPath;

    const alt = img.getAttribute('alt');
    if (alt) {
      const caption = document.createElement('div');
      caption.className = 'image-missing-alt';
      caption.textContent = alt;
      missing.appendChild(caption);
    }

    missing.prepend(title);
    missing.appendChild(path);
    img.replaceWith(missing);
  }

  _isExternalResource(src) {
    return /^(https?:|data:|blob:|mailto:|tel:|#)/i.test(src);
  }

  _decodePath(path) {
    try {
      return decodeURI(path);
    } catch (_) {
      return path;
    }
  }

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
