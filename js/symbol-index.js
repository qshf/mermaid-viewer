/* ================================================================
 * symbol-index.js — 轻量代码符号索引，用于 Cmd/Ctrl+点击跳转定义
 * ================================================================ */

class SymbolIndex {
  constructor(fileManager) {
    this.fm = fileManager;
    this.entries = [];
    this.byName = new Map();
  }

  rebuild() {
    this.entries = [];
    this.byName = new Map();

    for (const [path, file] of Object.entries(this.fm.files || {})) {
      if (!file || file.type !== 'code' || typeof file.content !== 'string') continue;
      this._indexFile(path, file.content);
    }
  }

  findDefinition(name, fromPath, fromLine) {
    if (!this._isIdentifier(name)) return null;

    const matches = this.byName.get(name) || [];
    if (matches.length === 0) return null;

    const sameFile = matches
      .filter(entry => entry.path === fromPath)
      .sort((a, b) => Math.abs(a.line - fromLine) - Math.abs(b.line - fromLine));

    const target = sameFile.find(entry => entry.line !== fromLine) || sameFile[0] || matches[0];
    return target ? { ...target, anchor: 'L' + target.line } : null;
  }

  _indexFile(path, content) {
    const ext = path.split('.').pop().toLowerCase();
    const lines = content.split('\n');
    const seen = new Set();

    lines.forEach((line, index) => {
      const lineNumber = index + 1;
      const trimmed = line.trim();
      if (!trimmed || this._isCommentLine(trimmed, ext)) return;

      const definitions = this._extractDefinitions(line, ext);
      for (const definition of definitions) {
        if (!this._isIdentifier(definition.name)) continue;
        const key = definition.name + ':' + lineNumber + ':' + definition.kind;
        if (seen.has(key)) continue;
        seen.add(key);
        this._add({
          ...definition,
          path,
          line: lineNumber,
          column: Math.max(0, line.indexOf(definition.name)),
          preview: trimmed,
        });
      }
    });
  }

  _extractDefinitions(line, ext) {
    if (['js', 'jsx', 'ts', 'tsx'].includes(ext)) return this._extractJsDefinitions(line);
    if (ext === 'py') return this._extractPythonDefinitions(line);
    if (ext === 'go') return this._extractGoDefinitions(line);
    if (ext === 'rs') return this._extractRustDefinitions(line);
    if (['rb'].includes(ext)) return this._extractRubyDefinitions(line);
    if (['java', 'kt', 'swift', 'php', 'c', 'h', 'cpp', 'cc', 'cxx', 'hpp'].includes(ext)) {
      return this._extractGenericDefinitions(line, ext);
    }
    return this._extractGenericDefinitions(line, ext);
  }

  _extractJsDefinitions(line) {
    const defs = [];
    this._collect(line, /\b(?:export\s+default\s+|export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\b/g, 'function', defs);
    this._collect(line, /\b(?:export\s+)?class\s+([A-Za-z_$][\w$]*)\b/g, 'class', defs);
    this._collect(line, /\b(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g, 'function', defs);
    this._collect(line, /^\s*(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/g, 'method', defs);
    return defs.filter(def => !this._isKeyword(def.name));
  }

  _extractPythonDefinitions(line) {
    const defs = [];
    this._collect(line, /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/g, 'function', defs);
    this._collect(line, /^\s*class\s+([A-Za-z_]\w*)\b/g, 'class', defs);
    return defs;
  }

  _extractGoDefinitions(line) {
    const defs = [];
    this._collect(line, /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/g, 'function', defs);
    this._collect(line, /^\s*type\s+([A-Za-z_]\w*)\s+(?:struct|interface)\b/g, 'type', defs);
    return defs;
  }

  _extractRustDefinitions(line) {
    const defs = [];
    this._collect(line, /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)\s*[<(]/g, 'function', defs);
    this._collect(line, /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait)\s+([A-Za-z_]\w*)\b/g, 'type', defs);
    return defs;
  }

  _extractRubyDefinitions(line) {
    const defs = [];
    this._collect(line, /^\s*def\s+(?:self\.)?([A-Za-z_]\w*[!?=]?)\b/g, 'function', defs);
    this._collect(line, /^\s*class\s+([A-Za-z_]\w*)\b/g, 'class', defs);
    return defs;
  }

  _extractGenericDefinitions(line, ext) {
    const defs = [];

    if (['kt'].includes(ext)) {
      this._collect(line, /^\s*(?:public|private|protected|internal|open|override|suspend|inline|tailrec|operator|infix|data|sealed|abstract|final|\s)*fun\s+([A-Za-z_]\w*)\s*\(/g, 'function', defs);
      this._collect(line, /^\s*(?:public|private|protected|internal|data|sealed|abstract|final|\s)*(?:class|interface|object|enum\s+class)\s+([A-Za-z_]\w*)\b/g, 'class', defs);
      return defs.filter(def => !this._isKeyword(def.name));
    }

    if (['swift'].includes(ext)) {
      this._collect(line, /^\s*(?:public|private|fileprivate|internal|open|static|class|mutating|override|final|\s)*func\s+([A-Za-z_]\w*)\s*\(/g, 'function', defs);
      this._collect(line, /^\s*(?:public|private|fileprivate|internal|open|final|\s)*(?:class|struct|enum|protocol)\s+([A-Za-z_]\w*)\b/g, 'type', defs);
      return defs.filter(def => !this._isKeyword(def.name));
    }

    if (['php'].includes(ext)) {
      this._collect(line, /^\s*(?:public|private|protected|static|final|abstract|\s)*function\s+([A-Za-z_]\w*)\s*\(/g, 'function', defs);
      this._collect(line, /^\s*(?:final|abstract|\s)*(?:class|interface|trait)\s+([A-Za-z_]\w*)\b/g, 'class', defs);
      return defs.filter(def => !this._isKeyword(def.name));
    }

    this._collect(line, /^\s*(?:public|private|protected|static|final|abstract|virtual|override|inline|constexpr|extern|friend|template\s*<[^>]+>\s*|\s)*class\s+([A-Za-z_]\w*)\b/g, 'class', defs);
    this._collect(line, /^\s*(?:public|private|protected|static|final|abstract|virtual|override|inline|constexpr|extern|friend|template\s*<[^>]+>\s*|\s)*(?:struct|enum|interface)\s+([A-Za-z_]\w*)\b/g, 'type', defs);
    this._collect(line, /^\s*(?!(?:if|for|while|switch|catch|return|sizeof)\b)(?:[A-Za-z_][\w:<>,~*&\s]+\s+)+([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:\{|$)/g, 'function', defs);
    return defs.filter(def => !this._isKeyword(def.name));
  }

  _collect(line, regex, kind, out) {
    let match;
    while ((match = regex.exec(line)) !== null) {
      out.push({ name: match[1], kind });
    }
  }

  _add(entry) {
    this.entries.push(entry);
    if (!this.byName.has(entry.name)) this.byName.set(entry.name, []);
    this.byName.get(entry.name).push(entry);
  }

  _isIdentifier(value) {
    return /^[A-Za-z_$][\w$]*[!?=]?$/.test(value || '') && !this._isKeyword(value);
  }

  _isKeyword(value) {
    return new Set([
      'if', 'else', 'for', 'while', 'switch', 'case', 'catch', 'try', 'return',
      'const', 'let', 'var', 'function', 'class', 'new', 'this', 'super',
      'import', 'export', 'from', 'await', 'async', 'def', 'self', 'None',
      'true', 'false', 'null', 'undefined', 'public', 'private', 'protected',
      'static', 'final', 'void', 'int', 'float', 'double', 'char', 'bool',
      'string', 'String', 'struct', 'enum', 'interface', 'type',
    ]).has(value);
  }

  _isCommentLine(trimmed, ext) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) return true;
    if (trimmed.startsWith('#') && !['css', 'scss'].includes(ext)) return true;
    if (trimmed.startsWith('--')) return true;
    return false;
  }
}
