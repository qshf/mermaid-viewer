/* ================================================================
 * fs-access.js — File System Access API：打开本地文件夹、读写、监听变更
 * 仅 Chrome/Edge 支持。
 * ================================================================ */

class FsAccess {
  constructor(fileManager) {
    this.fm = fileManager;
    this.dirHandle = null;
    this.mode = 'memory';
    this._timestamps = {};   // path → lastModified
    this._watchTimer = null;
    this._watchInterval = 3000;
    this._onChange = null;
  }

  get isNative() { return this.mode === 'native'; }
  get isWatching() { return this._watchTimer !== null; }

  /** 打开本地文件夹 */
  async openDirectory() {
    if (typeof window.showDirectoryPicker === 'undefined') {
      throw new Error('当前浏览器不支持 File System Access API，请使用 Chrome 或 Edge');
    }

    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    this.dirHandle = handle;
    this.mode = 'native';
    this.fm.reset();
    this._timestamps = {};

    await this._traverse(handle, '');
    this.fm._buildTree();

    // 记录初始时间戳
    for (const [path, file] of Object.entries(this.fm.files)) {
      if (file._lastModified) {
        this._timestamps[path] = file._lastModified;
      }
    }

    return this.fm.rootName || handle.name;
  }

  /** 递归遍历目录 */
  async _traverse(dirHandle, prefix) {
    for await (const [name, handle] of dirHandle.entries()) {
      if (this.fm._isIgnored(name)) continue;

      const path = prefix + name;
      if (handle.kind === 'file') {
        try {
          const file = await handle.getFile();
          const content = await file.text();
          this.fm.files[path] = {
            name,
            content,
            type: this.fm._getType(name),
            _handle: handle,
            _lastModified: file.lastModified,
          };
          this._timestamps[path] = file.lastModified;
        } catch (_) {}
      } else if (handle.kind === 'directory') {
        await this._traverse(handle, path + '/');
      }
    }
  }

  /** 写回磁盘 */
  async saveFile(path, content) {
    const file = this.fm.getFile(path);
    if (!file || !file._handle) return false;
    try {
      const writable = await file._handle.createWritable();
      await writable.write(content);
      await writable.close();
      file.content = content;
      // 更新时间戳，避免自己触发「外部变更」
      const f = await file._handle.getFile();
      file._lastModified = f.lastModified;
      this._timestamps[path] = f.lastModified;
      return true;
    } catch (err) {
      console.error('保存失败:', path, err);
      return false;
    }
  }

  /* ---------- 文件变更监听 ---------- */

  /**
   * 开始轮询磁盘变更
   * @param {Function} onChange 回调 (changedPaths: string[])
   * @param {number} interval 轮询间隔 ms，默认 3000
   */
  startWatching(onChange, interval = 3000) {
    if (!this.isNative) return;
    this.stopWatching();
    this._onChange = onChange;
    this._watchInterval = interval;
    this._watchTimer = setInterval(() => this._poll(), interval);
    console.log(`👁 开始监听文件变更 (${interval}ms)`);
  }

  stopWatching() {
    if (this._watchTimer) {
      clearInterval(this._watchTimer);
      this._watchTimer = null;
    }
    this._onChange = null;
  }

  async _poll() {
    if (!this.isNative) return;
    const changed = [];

    for (const [path, file] of Object.entries(this.fm.files)) {
      if (!file._handle) continue;
      try {
        const f = await file._handle.getFile();
        const prev = this._timestamps[path] || 0;
        if (f.lastModified > prev) {
          // 磁盘更新了
          const content = await f.text();
          if (content !== file.content) {
            file.content = content;
            file._lastModified = f.lastModified;
            changed.push(path);
          }
          this._timestamps[path] = f.lastModified;
        }
      } catch (_) {
        // 文件可能被删除或无权限
      }
    }

    // 检查是否有新文件
    // （简化：只检测原有文件变更，不检测新增/删除）
    // TODO: 完整的目录 diff

    if (changed.length > 0 && this._onChange) {
      this._onChange(changed);
    }
  }
}
