/* ================================================================
 * code-viewer.js — 代码高亮 + 行号 + 行定位
 * ================================================================ */

class CodeViewer {
  constructor(fileManager) {
    this.fm = fileManager;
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
      html += `<td class="line-code">${highlighted[i] || ''}</td>`;
      html += '</tr>';
    }
    html += '</tbody></table>';

    container.innerHTML = html;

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
