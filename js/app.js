/* ================================================================
 * app.js — 主入口：上传、本地文件夹映射、编辑保存、文件变更监听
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
  let currentViewPath = null;    // 当前显示的文件（md 或代码）
  let currentViewMode = null;
  let isEditing       = false;
  let editFilePath    = null;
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
    if (contextLabel) {
      backBar.classList.remove('hidden');
      backContext.textContent = contextLabel;
    }
    editorArea.classList.add('hidden');
    contentArea.classList.remove('hidden');
    currentViewMode = 'code';
  }

  function setDirty(dirty) {
    isDirty = dirty;
    dirtyIndicator.classList.toggle('hidden', !dirty);
  }

  // ---- 刷新当前视图（供文件监听回调使用） ----
  function refreshCurrentView() {
    if (!currentViewPath) return;
    if (isEditing && editFilePath === currentViewPath) {
      // 正在编辑此文件 → 不刷新，只提示
      showToast('⚠️ 磁盘文件已变更，你的编辑可能冲突', 'warn');
      return;
    }
    const file = fm.getFile(currentViewPath);
    if (!file) return;

    if (file.type === 'md') {
      mdv.render(currentViewPath, contentArea, handleMdLink);
    } else if (currentViewMode === 'code') {
      cv.show(currentViewPath, contentArea, null);
    }
    showToast('🔄 检测到外部变更，已自动刷新', 'info');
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

    const ext = path.split('.').pop().toLowerCase();
    editorArea.style.fontFamily = ['md','markdown'].includes(ext)
      ? 'inherit'
      : '"SF Mono","Fira Code","Consolas",monospace';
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

    if (currentMdPath) {
      mdv.render(currentMdPath, contentArea, handleMdLink);
      currentFileLabel.textContent = currentMdPath;
    } else if (currentViewMode === 'code' && currentViewPath) {
      cv.show(currentViewPath, contentArea, null);
    }
  }

  btnEditToggle.addEventListener('click', () => {
    if (isEditing) {
      exitEditMode(true);
    } else {
      const targetPath = currentMdPath || currentViewPath;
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
    file.content = newContent;
    setDirty(false);

    if (fsa.isNative) {
      fsa.saveFile(editFilePath, newContent).then(ok => {
        if (ok) showToast('已保存到磁盘', 'ok');
      });
    }
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      if (isEditing) doSave();
    }
  });

  editorArea.addEventListener('input', () => {
    if (!isEditing || !editFilePath) return;
    const file = fm.getFile(editFilePath);
    if (file && editorArea.value !== file.content) setDirty(true);
    else setDirty(false);
  });

  // ---- Toast ----
  let toastTimer = null;
  function showToast(msg, type) {
    let toast = document.getElementById('save-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'save-toast';
      toast.className = 'save-toast';
      document.body.appendChild(toast);
    }
    const icons = { ok: '✅', warn: '⚠️', info: '🔄' };
    toast.textContent = (icons[type] || '') + ' ' + msg;
    toast.className = 'save-toast ' + (type === 'warn' ? 'warn' : '');
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 2200);
  }

  // ---- 返回 MD ----
  btnBack.addEventListener('click', () => {
    if (isEditing) exitEditMode(true);
    if (currentMdPath) {
      setMdMode();
      highlightTreeItem(currentMdPath);
      currentFileLabel.textContent = currentMdPath;
      mdv.render(currentMdPath, contentArea, handleMdLink);
    }
  });

  function highlightTreeItem(path) {
    fileTree.querySelectorAll('.tree-item.active').forEach(el => el.classList.remove('active'));
    const item = fileTree.querySelector(`[data-path="${path}"]`);
    if (item) item.classList.add('active');
  }

  // ---- 上传流程 ----
  async function onFilesLoaded() {
    const mdFiles = fm.getMdFiles();
    ui.showUploadOverlay(false);
    fm.renderTree(fileTree, (node) => handleFileClick(node));

    if (mdFiles.length > 0) {
      const readme = mdFiles.find(p => p.toLowerCase().includes('readme'));
      const firstMd = readme || mdFiles[0];
      highlightTreeItem(firstMd);
      currentFileLabel.textContent = firstMd;
      setMdMode();
      await mdv.render(firstMd, contentArea, handleMdLink);
    }

    // 启动文件监听
    if (fsa.isNative) {
      fsa.startWatching((changedPaths) => {
        console.log('📁 磁盘变更:', changedPaths);
        if (changedPaths.includes(currentViewPath)) {
          refreshCurrentView();
        }
      });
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

  // 打开本地文件夹
  btnOpenNative.addEventListener('click', async () => {
    try {
      await fsa.openDirectory();
      await onFilesLoaded();
    } catch (err) {
      if (err.name === 'AbortError') return;
      alert('打开失败：' + err.message);
    }
  });

  // 重新打开
  btnReupload.addEventListener('click', () => {
    if (isEditing) exitEditMode(true);
    fsa.stopWatching();
    fm.reset();
    fileTree.innerHTML = '';
    contentArea.className = 'content-area md-content';
    contentArea.innerHTML = '<div class="placeholder">👈 从左侧文件树选择一个文件</div>';
    contentArea.classList.remove('hidden');
    editorArea.classList.add('hidden');
    backBar.classList.add('hidden');
    currentFileLabel.textContent = '';
    currentMdPath = null;
    currentViewPath = null;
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

    highlightTreeItem(node.path);
    currentFileLabel.textContent = node.path;
    currentViewPath = node.path;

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

    currentViewPath = targetPath;

    if (file.type === 'md') {
      currentMdPath = targetPath;
      setMdMode();
      highlightTreeItem(targetPath);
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

  console.log('✅ Mermaid Viewer 已就绪');
})();
