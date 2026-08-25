/* ================================================================
 * file-manager.js — 虚拟文件系统 + 上传处理 + 可折叠文件树
 * ================================================================ */

class FileManager {
  constructor() {
    this.files = {};
    this.tree = null;
    this.rootName = 'project';
    this._objectUrls = new Set();
    this._ignoredDirectories = new Set(['.venv', 'data']);
  }

  /* ---------- 上传入口 ---------- */

  async handleDrop(items) {
    this.reset();
    const entries = [];
    for (const item of items) {
      if (item.kind !== 'file') continue;
      const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
      if (entry) entries.push(entry);
    }
    if (entries.length === 0) return false;
    await this._traverseEntries(entries, '');
    this._buildTree();
    return true;
  }

  async handleZip(zipFile) {
    this.reset();
    const JSZip = window.JSZip;
    const zip = await JSZip.loadAsync(zipFile);
    const promises = [];
    zip.forEach((relativePath, file) => {
      if (file.dir) return;
      if (this._isIgnored(relativePath)) return;
      promises.push((async () => {
        const parts = relativePath.split('/');
        const name = parts[parts.length - 1];
        const type = this._getType(name);
        if (type === 'image') {
          const blob = await file.async('blob');
          this.files[relativePath] = this._makeImageFile(name, blob);
        } else {
          const content = await file.async('string');
          this.files[relativePath] = { name, content, type };
        }
      })());
    });
    await Promise.all(promises);
    this._stripTopFolder();
    this._buildTree();
    return true;
  }

  async handleFolderInput(input) {
    this.reset();
    const fileList = input.files;
    const promises = [];
    for (const file of fileList) {
      const relativePath = file.webkitRelativePath || file.name;
      if (this._isIgnored(relativePath)) continue;
      promises.push((async () => {
        const parts = relativePath.split('/');
        const name = parts[parts.length - 1];
        const type = this._getType(name);
        if (type === 'image') {
          this.files[relativePath] = this._makeImageFile(name, file);
        } else {
          const content = await file.text();
          this.files[relativePath] = { name, content, type };
        }
      })());
    }
    await Promise.all(promises);
    this._stripTopFolder();
    this._buildTree();
    return true;
  }

  /* ---------- 内部方法 ---------- */

  reset() {
    this._revokeObjectUrls();
    this.files = {};
    this.tree = null;
    this.rootName = 'project';
  }

  setIgnoredDirectories(value) {
    const names = Array.isArray(value)
      ? value
      : String(value || '').split(/[,，\n]/);
    this._ignoredDirectories = new Set(
      names
        .map(name => String(name).trim().replace(/^\/+|\/+$/g, ''))
        .filter(Boolean)
    );
  }

  _isIgnored(path) {
    return path.split('/').filter(Boolean).some(part =>
      part.startsWith('.') ||
      part === '__pycache__' ||
      part === '__MACOSX' ||
      this._ignoredDirectories.has(part)
    );
  }

  _getType(name) {
    const ext = name.split('.').pop().toLowerCase();
    if (['md', 'markdown'].includes(ext)) return 'md';
    if (['html', 'htm', 'xhtml'].includes(ext)) return 'html';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif'].includes(ext)) return 'image';
    if (['py', 'js', 'ts', 'java', 'go', 'rs', 'c', 'cpp', 'h',
         'css', 'html', 'json', 'yaml', 'yml', 'toml', 'xml',
         'sh', 'bash', 'zsh', 'sql', 'rb', 'php', 'swift',
         'kt', 'scala', 'r', 'lua', 'txt', 'conf', 'cfg',
         'ini', 'env', 'log'].includes(ext)) return 'code';
    return 'other';
  }

  _makeImageFile(name, blob) {
    const typedBlob = blob.type
      ? blob
      : new Blob([blob], { type: this._getMimeType(name) });
    const url = URL.createObjectURL(typedBlob);
    this._objectUrls.add(url);
    return {
      name,
      content: '',
      type: 'image',
      blob: typedBlob,
      url,
    };
  }

  _replaceImageBlob(file, blob) {
    if (file.url) {
      URL.revokeObjectURL(file.url);
      this._objectUrls.delete(file.url);
    }
    const next = this._makeImageFile(file.name, blob);
    file.content = '';
    file.type = 'image';
    file.blob = next.blob;
    file.url = next.url;
  }

  _releaseFileResource(file) {
    if (!file || file.type !== 'image' || !file.url) return;
    URL.revokeObjectURL(file.url);
    this._objectUrls.delete(file.url);
    file.url = '';
  }

  _revokeObjectUrls() {
    for (const url of this._objectUrls) URL.revokeObjectURL(url);
    this._objectUrls.clear();
  }

  _getMimeType(name) {
    const ext = name.split('.').pop().toLowerCase();
    const types = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      webp: 'image/webp',
      svg: 'image/svg+xml',
      bmp: 'image/bmp',
      ico: 'image/x-icon',
      avif: 'image/avif',
    };
    return types[ext] || 'application/octet-stream';
  }

  _stripTopFolder() {
    const paths = Object.keys(this.files);
    if (paths.length === 0) return;
    const firstParts = paths[0].split('/');
    if (firstParts.length < 2) return;
    const topDir = firstParts[0];
    const allUnder = paths.every(p => p.startsWith(topDir + '/'));
    if (!allUnder) return;
    const newFiles = {};
    for (const [path, file] of Object.entries(this.files)) {
      const newPath = path.slice(topDir.length + 1);
      newFiles[newPath] = file;
    }
    this.files = newFiles;
    this.rootName = topDir;
  }

  async _traverseEntries(entries, prefix) {
    for (const entry of entries) {
      if (entry.isFile) {
        if (this._isIgnored(entry.name)) continue;
        const file = await this._entryToFile(entry);
        const path = prefix + entry.name;
        const type = this._getType(entry.name);
        if (type === 'image') {
          this.files[path] = this._makeImageFile(entry.name, file);
        } else {
          const content = await file.text();
          this.files[path] = { name: entry.name, content, type };
        }
      } else if (entry.isDirectory) {
        if (this._isIgnored(entry.name + '/')) continue;
        const dirReader = entry.createReader();
        const subEntries = await this._readAllEntries(dirReader);
        await this._traverseEntries(subEntries, prefix + entry.name + '/');
      }
    }
  }

  _entryToFile(entry) {
    return new Promise((resolve, reject) => entry.file(resolve, reject));
  }

  _readAllEntries(dirReader) {
    return new Promise((resolve) => {
      const all = [];
      const read = () => {
        dirReader.readEntries((entries) => {
          if (entries.length === 0) resolve(all);
          else { all.push(...entries); read(); }
        });
      };
      read();
    });
  }

  _buildTree() {
    const root = { type: 'dir', children: {} };
    for (const [path, file] of Object.entries(this.files)) {
      const parts = path.split('/');
      let node = root;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const isLast = i === parts.length - 1;
        if (isLast) {
          node.children[part] = { ...file, path };
        } else {
          if (!node.children[part]) {
            node.children[part] = { type: 'dir', children: {} };
          }
          node = node.children[part];
        }
      }
    }
    this.tree = root;
  }

  /* ---------- 查询 ---------- */

  getFile(path) {
    return this.files[path] || null;
  }

  getMdFiles() {
    return Object.keys(this.files).filter(p => this.files[p].type === 'md');
  }

  getHtmlFiles() {
    return Object.keys(this.files).filter(p => this.files[p].type === 'html');
  }

  getResourceUrl(path) {
    const file = this.getFile(path);
    if (!file) return null;
    if (file.type === 'image') return file.url || null;
    return null;
  }

  resolvePath(baseMdPath, relativeLink) {
    const rawLink = String(relativeLink || '').trim();
    const hashIndex = rawLink.indexOf('#');
    const beforeHash = hashIndex >= 0 ? rawLink.slice(0, hashIndex) : rawLink;
    const anchor = hashIndex >= 0 ? rawLink.slice(hashIndex + 1) : null;
    const queryIndex = beforeHash.indexOf('?');
    const rawPath = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
    const query = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : null;

    if (!rawPath && (anchor || query)) {
      return { path: baseMdPath, anchor: anchor || null, query: query || null };
    }

    let linkPath = this._decodeLinkPath(rawPath).replace(/\\/g, '/');
    const baseDir = baseMdPath.includes('/')
      ? baseMdPath.split('/').slice(0, -1).join('/')
      : '';
    const parts = linkPath.startsWith('/')
      ? linkPath
      : (baseDir ? baseDir + '/' : '') + linkPath;
    const segments = parts.split('/');
    const resolved = [];
    for (const seg of segments) {
      if (seg === '.' || seg === '') continue;
      if (seg === '..') { resolved.pop(); continue; }
      resolved.push(seg);
    }
    const targetPath = resolved.join('/');
    return { path: targetPath, anchor: anchor || null, query: query || null };
  }

  _decodeLinkPath(path) {
    try {
      return decodeURI(path);
    } catch (_) {
      return path;
    }
  }

  /* ---------- 渲染文件树（可折叠） ---------- */

  renderTree(container, onFileClick) {
    container.innerHTML = '';
    if (!this.tree) return;
    const sorted = this._sortChildren(this.tree.children);
    for (const [name, node] of sorted) {
      this._renderNode(container, name, node, 0, onFileClick);
    }
  }

  _sortChildren(children) {
    const entries = Object.entries(children);
    const dirs  = entries.filter(([, v]) => v.type === 'dir')
                        .sort((a, b) => a[0].localeCompare(b[0]));
    const files = entries.filter(([, v]) => v.type !== 'dir')
                         .sort((a, b) => a[0].localeCompare(b[0]));
    return [...dirs, ...files];
  }

  /**
   * 渲染单个节点。
   * - 目录：创建 .tree-branch > (.tree-item.tree-dir + .tree-children)
   * - 文件：创建 .tree-item.tree-file
   */
  _renderNode(container, name, node, depth, onFileClick) {
    const isDir = node.type === 'dir';

    if (isDir) {
      // ---- 目录分支 ----
      const branch = document.createElement('div');
      branch.className = 'tree-branch';

      const label = document.createElement('div');
      label.className = 'tree-item tree-dir';
      label.style.paddingLeft = (16 + depth * 14) + 'px';
      label.innerHTML = `<span class="arrow">▾</span><span class="icon">📁</span><span>${name}</span>`;

      // 点击目录 → 折叠/展开
      label.addEventListener('click', (e) => {
        e.stopPropagation();
        branch.classList.toggle('collapsed');
        const arrow = label.querySelector('.arrow');
        arrow.textContent = branch.classList.contains('collapsed') ? '▸' : '▾';
      });

      branch.appendChild(label);

      // 子节点容器
      if (node.children) {
        const childrenBox = document.createElement('div');
        childrenBox.className = 'tree-children';
        const sorted = this._sortChildren(node.children);
        for (const [childName, childNode] of sorted) {
          this._renderNode(childrenBox, childName, childNode, depth + 1, onFileClick);
        }
        branch.appendChild(childrenBox);
      }

      container.appendChild(branch);

    } else {
      // ---- 文件 ----
      const div = document.createElement('div');
      div.className = 'tree-item tree-file';
      div.style.paddingLeft = (16 + depth * 14) + 'px';
      div.innerHTML = `<span class="arrow"></span><span class="icon">${this._fileIcon(name)}</span><span>${name}</span>`;
      div.dataset.path = node.path;

      div.addEventListener('click', (e) => {
        e.stopPropagation();
        // 在整个文件树中清除高亮
        const tree = container.closest('.file-tree') || container;
        tree.querySelectorAll('.tree-item.active').forEach(el => el.classList.remove('active'));
        div.classList.add('active');
        onFileClick(node);
      });

      container.appendChild(div);
    }
  }

  _fileIcon(name) {
    if (name.endsWith('.md')) return '📝';
    if (name.match(/\.(py|js|ts|java|go|rs|c|cpp|h|rb|php|swift|kt|scala|r|lua)$/)) return '💻';
    if (name.match(/\.(css|html|xml|json|yaml|yml|toml|ini|cfg|conf)$/)) return '⚙️';
    if (name.match(/\.(sh|bash|zsh|ps1)$/)) return '📜';
    if (this._getType(name) === 'image') return '🖼️';
    return '📄';
  }
}
