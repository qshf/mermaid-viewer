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
    this._isPolling = false;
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

    await this._traverse(handle, '', this.fm.files);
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
  async _traverse(dirHandle, prefix, targetFiles = this.fm.files) {
    for await (const [name, handle] of dirHandle.entries()) {
      if (this.fm._isIgnored(name)) continue;

      const path = prefix + name;
      if (handle.kind === 'file') {
        try {
          targetFiles[path] = await this._readFileRecord(name, handle);
        } catch (_) {}
      } else if (handle.kind === 'directory') {
        await this._traverse(handle, path + '/', targetFiles);
      }
    }
  }

  async _readFileRecord(name, handle) {
    const file = await handle.getFile();
    const type = this.fm._getType(name);
    const record = type === 'image'
      ? this.fm._makeImageFile(name, file)
      : { name, content: await file.text(), type };

    return {
      ...record,
      _handle: handle,
      _lastModified: file.lastModified,
    };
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
    if (this._isPolling) return;
    this._isPolling = true;

    const changed = [];
    const added = [];
    const removed = [];

    try {
      const latestFiles = {};
      await this._traverse(this.dirHandle, '', latestFiles);

      const previousPaths = new Set(Object.keys(this.fm.files));
      const latestPaths = new Set(Object.keys(latestFiles));

      for (const path of previousPaths) {
        if (!latestPaths.has(path)) removed.push(path);
      }

      for (const [path, nextFile] of Object.entries(latestFiles)) {
        const currentFile = this.fm.files[path];

        if (!currentFile) {
          this.fm.files[path] = nextFile;
          this._timestamps[path] = nextFile._lastModified || 0;
          added.push(path);
          continue;
        }

        const prevModified = this._timestamps[path] || currentFile._lastModified || 0;
        if ((nextFile._lastModified || 0) > prevModified) {
          if (currentFile.type === 'image' || nextFile.type === 'image') {
            if (currentFile.type === 'image') this.fm._releaseFileResource(currentFile);
            this.fm.files[path] = nextFile;
            changed.push(path);
          } else if (nextFile.content !== currentFile.content) {
            currentFile.content = nextFile.content;
            currentFile.type = nextFile.type;
            currentFile._handle = nextFile._handle;
            currentFile._lastModified = nextFile._lastModified;
            changed.push(path);
          }
          this._timestamps[path] = nextFile._lastModified || 0;
        } else {
          if (nextFile.type === 'image') this.fm._releaseFileResource(nextFile);
          currentFile._handle = nextFile._handle;
          currentFile._lastModified = nextFile._lastModified;
        }
      }

      for (const path of removed) {
        this.fm._releaseFileResource(this.fm.files[path]);
        delete this.fm.files[path];
        delete this._timestamps[path];
      }

      if (added.length > 0 || removed.length > 0) {
        this.fm._buildTree();
      }

      if ((added.length > 0 || removed.length > 0 || changed.length > 0) && this._onChange) {
        this._onChange({ added, removed, changed, paths: [...added, ...removed, ...changed] });
      }
    } finally {
      this._isPolling = false;
    }
  }
}
