/* ================================================================
 * code-viewer.js — 代码高亮 + 行号 + 行定位
 * ================================================================ */

class CodeViewer {
  constructor(fileManager) {
    this.fm = fileManager;
    this.onSymbolClick = null;
  }

  /**
   * 在容器中显示代码文件，可选定位到行
   * @param {string} path - 文件路径
   * @param {HTMLElement} container
   * @param {string|null} anchor - 行锚点，如 "L10" 或 "L10-L20"
   */
  show(path, container, anchor = null) {
    const file = this.fm.getFile(path);
    if (!file) {
      container.innerHTML = `<div class="placeholder">❌ 文件不存在: ${this._esc(path)}</div>`;
      return;
    }

    if (file.type === 'image') {
      this._showImage(path, file, container);
      return;
    }

    const lang = this._getLanguage(path);
    const lines = file.content.split('\n');

    // 用 highlight.js 高亮
    let highlighted;
    if (typeof hljs !== 'undefined' && lang) {
      const result = hljs.highlight(file.content, { language: lang });
      highlighted = result.value.split('\n');
    } else {
      highlighted = lines.map(l => this._esc(l));
    }

    // 解析锚点
    const targetLine = this._parseAnchor(anchor);

    // 构建带行号的表格
    let html = '<table class="code-table"><tbody>';
    for (let i = 0; i < lines.length; i++) {
      const lineNum = i + 1;
      const isTarget = targetLine && lineNum >= targetLine.start &&
                       lineNum <= targetLine.end;
      const rowClass = isTarget ? 'line-highlight' : '';
      html += `<tr class="${rowClass}" data-line="${lineNum}">`;
      html += `<td class="line-num">${lineNum}</td>`;
      html += `<td class="line-code" title="按住 Command/Ctrl 点击符号跳转定义">${highlighted[i] || ''}</td>`;
      html += '</tr>';
    }
    html += '</tbody></table>';

    container.innerHTML = html;
    this._bindSymbolNavigation(container, path);

    // 滚动到目标行
    if (targetLine) {
      requestAnimationFrame(() => {
        const targetRow = container.querySelector(`tr[data-line="${targetLine.start}"]`);
        if (targetRow) {
          targetRow.scrollIntoView({ block: 'center', behavior: 'smooth' });
          // 持久高亮
          targetRow.classList.add('line-highlight-static');
        }
      });
    }
  }

  _bindSymbolNavigation(container, path) {
    const setActive = (active) => {
      container.classList.toggle('symbol-nav-active', active);
    };

    const updateActive = (e) => setActive(e.metaKey || e.ctrlKey);

    container.addEventListener('mousemove', updateActive);
    container.addEventListener('mouseleave', () => setActive(false));
    window.addEventListener('keyup', (e) => {
      if (e.key === 'Meta' || e.key === 'Control') setActive(false);
    }, { once: true });

    container.querySelectorAll('.line-code').forEach(cell => {
      cell.addEventListener('click', (e) => {
        if (!this.onSymbolClick || (!e.metaKey && !e.ctrlKey)) return;

        const symbol = this._getSymbolFromPoint(e.clientX, e.clientY);
        if (!symbol) return;

        const row = cell.closest('tr[data-line]');
        const line = row ? Number(row.dataset.line) : 0;
        e.preventDefault();
        e.stopPropagation();
        this.onSymbolClick({ name: symbol, path, line });
      });
    });
  }

  _getSymbolFromPoint(x, y) {
    let range = null;

    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(x, y);
    } else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos) {
        range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
      }
    }

    if (!range || !range.startContainer || range.startContainer.nodeType !== Node.TEXT_NODE) {
      return null;
    }

    const text = range.startContainer.textContent || '';
    const offset = Math.min(range.startOffset, text.length);
    const isWord = ch => /[A-Za-z0-9_$!?=]/.test(ch || '');
    let start = offset;
    let end = offset;

    if (!isWord(text[start]) && start > 0 && isWord(text[start - 1])) start--;
    while (start > 0 && isWord(text[start - 1])) start--;
    while (end < text.length && isWord(text[end])) end++;

    const word = text.slice(start, end);
    return /^[A-Za-z_$][\w$]*[!?=]?$/.test(word) ? word : null;
  }

  _showImage(path, file, container) {
    if (!file.url) {
      container.innerHTML = `<div class="placeholder">❌ 图片无法读取: ${this._esc(path)}</div>`;
      return;
    }

    container.innerHTML = `
      <div class="image-preview">
        <div class="image-preview-toolbar">
          <span class="image-preview-name">${this._esc(path)}</span>
          <a class="image-preview-open" href="${file.url}" target="_blank" rel="noopener">新窗口打开</a>
        </div>
        <div class="image-preview-stage">
          <img src="${file.url}" alt="${this._esc(file.name)}">
        </div>
      </div>
    `;
  }

  _getLanguage(path) {
    const ext = path.split('.').pop().toLowerCase();
    const map = {
      py: 'python', js: 'javascript', ts: 'typescript',
      java: 'java', go: 'go', rs: 'rust', c: 'c', cpp: 'cpp',
      h: 'c', css: 'css', html: 'html', json: 'json',
      yaml: 'yaml', yml: 'yaml', xml: 'xml', sql: 'sql',
      sh: 'bash', bash: 'bash', zsh: 'bash', rb: 'ruby',
      php: 'php', swift: 'swift', kt: 'kotlin', scala: 'scala',
      r: 'r', lua: 'lua', toml: 'ini', ini: 'ini',
      conf: 'ini', cfg: 'ini', md: 'markdown',
    };
    return map[ext] || null;
  }

  _parseAnchor(anchor) {
    if (!anchor) return null;
    // 支持 L10 和 L10-L20
    const rangeMatch = anchor.match(/^L(\d+)-L(\d+)$/i);
    if (rangeMatch) {
      return { start: +rangeMatch[1], end: +rangeMatch[2] };
    }
    const singleMatch = anchor.match(/^L(\d+)$/i);
    if (singleMatch) {
      return { start: +singleMatch[1], end: +singleMatch[1] };
    }
    return null;
  }

  _esc(str) {
    const el = document.createElement('span');
    el.textContent = str;
    return el.innerHTML;
  }
}
