/* ================================================================
 * fs-access.js — File System Access API：打开本地文件夹、读写文件
 * 仅 Chrome/Edge 支持。作为 FileManager 的一个数据源。
 * ================================================================ */

class FsAccess {
  constructor(fileManager) {
    this.fm = fileManager;
    this.dirHandle = null;
    this.mode = 'memory'; // 'memory' | 'native'
  }

  get isNative() { return this.mode === 'native'; }

  /**
   * 打开本地文件夹（需要用户手势触发）
   * 选中后递归遍历，把文件交给 FileManager
   */
  async openDirectory() {
    if (typeof window.showDirectoryPicker === 'undefined') {
      throw new Error('当前浏览器不支持 File System Access API，请使用 Chrome 或 Edge');
    }

    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    this.dirHandle = handle;
    this.mode = 'native';
    this.fm.reset();

    await this._traverse(handle, '');
    this.fm._buildTree();
    return this.fm.rootName || handle.name;
  }

  /** 递归遍历目录，读入所有文件 */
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
            _handle: handle,       // 存引用，用于写回
          };
        } catch (_) {
          // 跳过读不了的文件（权限、编码等）
        }
      } else if (handle.kind === 'directory') {
        await this._traverse(handle, path + '/');
      }
    }
  }

  /**
   * 将内容写回本地文件
   * @returns {boolean} 是否成功
   */
  async saveFile(path, content) {
    const file = this.fm.getFile(path);
    if (!file || !file._handle) {
      console.warn('无法保存：没有文件句柄', path);
      return false;
    }
    try {
      const writable = await file._handle.createWritable();
      await writable.write(content);
      await writable.close();
      file.content = content;      // 同步内存
      return true;
    } catch (err) {
      console.error('保存失败:', path, err);
      return false;
    }
  }

  /**
   * 检查文件是否在磁盘上有改动（对比内存中的内容）
   * 简单实现：重新读磁盘，对比内容
   */
  async checkStale(path) {
    const file = this.fm.getFile(path);
    if (!file || !file._handle) return false;
    try {
      const f = await file._handle.getFile();
      const diskContent = await f.text();
      return diskContent !== file.content;
    } catch (_) {
      return false;
    }
  }
}
