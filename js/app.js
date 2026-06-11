/* ================================================================
 * app.js — 主入口：上传、本地文件夹映射、编辑保存
 * ================================================================ */

(function () {
  'use strict';

  // ---- DOM ----
  const uploadOverlay  = document.getElementById('upload-overlay');
  const appEl          = document.getElementById('app');
  const fileTree       = document.getElementById('file-tree');
  const contentArea    = document.getElementById('content-area');
  const editorArea     = document.getElementById('editor-area');
  const backBar        = document.getElementById('back-bar');
  const btnBack        = document.getElementById('btn-back');
  const backContext    = document.getElementById('back-context');
  const currentFileLabel = document.getElementById('current-file');
  const dirtyIndicator = document.getElementById('dirty-indicator');
  const zipInput       = document.getElementById('zip-input');
  const folderInput    = document.getElementById('folder-input');
  const btnReupload    = document.getElementById('btn-reupload');
  const btnOpenNative  = document.getElementById('btn-open-native');
  const btnEditToggle  = document.getElementById('btn-edit-toggle');

  // ---- 模块 ----
  const fm  = new FileManager();
  const fsa = new FsAccess(fm);
  const mdv = new MDViewer(fm);
  const cv  = new CodeViewer(fm);
  const ui  = new UI();

  // ---- 状态 ----
  let currentMdPath   = null;
  let currentViewMode = null;    // 'md' | 'code'
  let isEditing       = false;   // 编辑模式
  let editFilePath    = null;    // 正在编辑的文件路径
  let isDirty         = false;

  // ---- 模式切换 ----
  function setMdMode() {
    contentArea.className = 'content-area md-content';
    backBar.classList.add('hidden');
    editorArea.classList.add('hidden');
    contentArea.classList.remove('hidden');
    currentViewMode = 'md';
  }

  function setCodeMode(contextLabel) {
    contentArea.className = 'content-area code-content';
    backBar.classList.remove('hidden');
    backContext.textContent = contextLabel || '';
    editorArea.classList.add('hidden');
    contentArea.classList.remove('hidden');
    currentViewMode = 'code';
  }

  function setDirty(dirty) {
    isDirty = dirty;
    dirtyIndicator.classList.toggle('hidden', !dirty);
  }

  // ---- 编辑模式 ----
  function enterEditMode(path) {
    const file = fm.getFile(path);
    if (!file) return;
    editFilePath = path;
    isEditing = true;
    btnEditToggle.textContent = '👁 预览';
    btnEditToggle.classList.add('active');

    contentArea.classList.add('hidden');
    editorArea.classList.remove('hidden');
    editorArea.value = file.content;
    editorArea.focus();

    // 根据文件类型设语言模式（仅 cosmetic）
    const ext = path.split('.').pop().toLowerCase();
    if (['md','markdown'].includes(ext)) {
      editorArea.style.fontFamily = 'inherit';
    } else {
      editorArea.style.fontFamily = '"SF Mono","Fira Code","Consolas",monospace';
    }
  }

  function exitEditMode(saveFirst) {
    if (!isEditing) return;
    if (saveFirst && editFilePath) doSave();

    isEditing = false;
    editFilePath = null;
    btnEditToggle.textContent = '✏️ 编辑';
    btnEditToggle.classList.remove('active');

    editorArea.classList.add('hidden');
    contentArea.classList.remove('hidden');

    // 重新渲染当前文件
    if (currentMdPath) {
      mdv.render(currentMdPath, contentArea, handleMdLink);
      currentFileLabel.textContent = currentMdPath;
    }
  }

  btnEditToggle.addEventListener('click', () => {
    if (isEditing) {
      exitEditMode(true); // 保存后退出
    } else {
      // 进入编辑
      const targetPath = currentMdPath || editFilePath;
      if (targetPath && fm.getFile(targetPath)) {
        enterEditMode(targetPath);
      }
    }
  });

  // ---- 保存 ----
  function doSave() {
    if (!isEditing || !editFilePath) return;
    const newContent = editorArea.value;
    const file = fm.getFile(editFilePath);
    if (!file) return;

    // 更新内存
    file.content = newContent;
    setDirty(false);

    // 如果有本地句柄，写回磁盘
    if (fsa.isNative) {
      fsa.saveFile(editFilePath, newContent).then(ok => {
        if (ok) {
          showSaveToast('已保存到磁盘');
        }
      });
    }
  }

  // Ctrl+S
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      if (isEditing) doSave();
    }
  });

  // 编辑区内容变化 → 脏标记
  editorArea.addEventListener('input', () => {
    if (!isEditing || !editFilePath) return;
    const file = fm.getFile(editFilePath);
    if (file && editorArea.value !== file.content) {
      setDirty(true);
    } else {
      setDirty(false);
    }
  });

  // 保存提示 toast
  let toastTimer = null;
  function showSaveToast(msg) {
    let toast = document.getElementById('save-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'save-toast';
      toast.className = 'save-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = '✅ ' + msg;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 1800);
  }

  // ---- 返回 MD ----
  btnBack.addEventListener('click', () => {
    if (isEditing) exitEditMode(true);
    if (currentMdPath) {
      setMdMode();
      const treeItem = fileTree.querySelector(`[data-path="${currentMdPath}"]`);
      if (treeItem) {
        fileTree.querySelectorAll('.tree-item.active').forEach(el => el.classList.remove('active'));
        treeItem.classList.add('active');
      }
      currentFileLabel.textContent = currentMdPath;
      mdv.render(currentMdPath, contentArea, handleMdLink);
    }
  });

  // ---- 上传流程 ----
  async function onFilesLoaded() {
    const mdFiles = fm.getMdFiles();
    ui.showUploadOverlay(false);

    fm.renderTree(fileTree, (node) => handleFileClick(node));

    if (mdFiles.length > 0) {
      const readme = mdFiles.find(p => p.toLowerCase().includes('readme'));
      const firstMd = readme || mdFiles[0];
      const treeItem = fileTree.querySelector(`[data-path="${firstMd}"]`);
      if (treeItem) treeItem.classList.add('active');
      currentFileLabel.textContent = firstMd;
      setMdMode();
      await mdv.render(firstMd, contentArea, handleMdLink);
    }
  }

  // Zip
  zipInput.addEventListener('change', async () => {
    const file = zipInput.files[0];
    if (!file) return;
    await fm.handleZip(file);
    await onFilesLoaded();
  });

  // 文件夹选择器
  folderInput.addEventListener('change', async () => {
    if (folderInput.files.length === 0) return;
    await fm.handleFolderInput(folderInput);
    await onFilesLoaded();
  });

  // 拖拽
  document.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadOverlay.classList.add('drag-over');
  });
  document.addEventListener('dragleave', (e) => {
    if (e.target === uploadOverlay || e.target === document.body) {
      uploadOverlay.classList.remove('drag-over');
    }
  });
  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    uploadOverlay.classList.remove('drag-over');
    const items = e.dataTransfer.items;
    if (!items || items.length === 0) return;

    const zipItem = Array.from(items).find(
      item => item.kind === 'file' && item.type === 'application/zip'
    );
    if (zipItem) {
      await fm.handleZip(zipItem.getAsFile());
      await onFilesLoaded();
      return;
    }

    const success = await fm.handleDrop(items);
    if (success) await onFilesLoaded();
  });

  // 打开本地文件夹（FS Access API）
  btnOpenNative.addEventListener('click', async () => {
    try {
      await fsa.openDirectory();
      await onFilesLoaded();
    } catch (err) {
      if (err.name === 'AbortError') return; // 用户取消
      alert('打开失败：' + err.message);
    }
  });

  // 重新打开
  btnReupload.addEventListener('click', () => {
    if (isEditing) exitEditMode(true);
    fm.reset();
    fileTree.innerHTML = '';
    contentArea.className = 'content-area md-content';
    contentArea.innerHTML = '<div class="placeholder">👈 从左侧文件树选择一个文件</div>';
    contentArea.classList.remove('hidden');
    editorArea.classList.add('hidden');
    backBar.classList.add('hidden');
    currentFileLabel.textContent = '';
    currentMdPath = null;
    currentViewMode = null;
    isEditing = false;
    editFilePath = null;
    setDirty(false);
    btnEditToggle.textContent = '✏️ 编辑';
    btnEditToggle.classList.remove('active');
    ui.showUploadOverlay(true);
  });

  // ---- 文件树点击 ----
  function handleFileClick(node) {
    if (isEditing) exitEditMode(true);

    fileTree.querySelectorAll('.tree-item.active').forEach(el => el.classList.remove('active'));
    const treeItem = fileTree.querySelector(`[data-path="${node.path}"]`);
    if (treeItem) treeItem.classList.add('active');

    currentFileLabel.textContent = node.path;

    if (node.type === 'md') {
      currentMdPath = node.path;
      setMdMode();
      mdv.render(node.path, contentArea, handleMdLink);
    } else {
      setCodeMode(node.path);
      cv.show(node.path, contentArea, null);
    }
  }

  // ---- MD 内链接点击 ----
  function handleMdLink(targetPath, anchor) {
    if (isEditing) exitEditMode(true);

    const file = fm.getFile(targetPath);
    if (!file) {
      const banner = document.createElement('div');
      banner.style.cssText = 'background:#fef2f2;color:#ef4444;padding:8px 16px;font-size:13px;';
      banner.textContent = `❌ 文件不存在: ${targetPath}`;
      contentArea.prepend(banner);
      setTimeout(() => banner.remove(), 3000);
      return;
    }

    if (file.type === 'md') {
      currentMdPath = targetPath;
      setMdMode();
      const treeItem = fileTree.querySelector(`[data-path="${targetPath}"]`);
      if (treeItem) {
        fileTree.querySelectorAll('.tree-item.active').forEach(el => el.classList.remove('active'));
        treeItem.classList.add('active');
      }
      currentFileLabel.textContent = targetPath;
      mdv.render(targetPath, contentArea, handleMdLink);
    } else {
      setCodeMode(`从 ${currentMdPath} 跳转`);
      cv.show(targetPath, contentArea, anchor);
    }
  }

  // ---- 快捷键 ----
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'o') {
      e.preventDefault();
      btnReupload.click();
    }
  });

  console.log('✅ Mermaid Viewer 已就绪 (编辑模式: ' +
    (fsa.isNative ? '本地文件夹可写' : '内存模式') + ')');
})();
