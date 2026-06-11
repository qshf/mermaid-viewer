/* ================================================================
 * app.js — 主入口：初始化 & 事件接线（统一中栏）
 * ================================================================ */

(function () {
  'use strict';

  // ---- DOM ----
  const uploadOverlay = document.getElementById('upload-overlay');
  const appEl = document.getElementById('app');
  const fileTree = document.getElementById('file-tree');
  const contentArea = document.getElementById('content-area');
  const backBar = document.getElementById('back-bar');
  const btnBack = document.getElementById('btn-back');
  const backContext = document.getElementById('back-context');
  const currentFileLabel = document.getElementById('current-file');
  const zipInput = document.getElementById('zip-input');
  const folderInput = document.getElementById('folder-input');
  const btnReupload = document.getElementById('btn-reupload');

  // ---- 模块 ----
  const fm = new FileManager();
  const mdv = new MDViewer(fm);
  const cv = new CodeViewer(fm);
  const ui = new UI();

  // ---- 状态 ----
  let currentMdPath = null;    // 当前正在看的 MD 文件路径
  let currentViewMode = null;  // 'md' | 'code'

  // ---- 内容区模式切换 ----
  function setMdMode() {
    contentArea.className = 'content-area md-content';
    backBar.classList.add('hidden');
    currentViewMode = 'md';
  }

  function setCodeMode(contextLabel) {
    contentArea.className = 'content-area code-content';
    if (contextLabel) {
      backBar.classList.remove('hidden');
      backContext.textContent = contextLabel;
    }
    currentViewMode = 'code';
  }

  // ---- 返回 MD ----
  btnBack.addEventListener('click', () => {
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

  // ---- 上传 ----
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

  zipInput.addEventListener('change', async () => {
    const file = zipInput.files[0];
    if (!file) return;
    await fm.handleZip(file);
    await onFilesLoaded();
  });

  folderInput.addEventListener('change', async () => {
    if (folderInput.files.length === 0) return;
    await fm.handleFolderInput(folderInput);
    await onFilesLoaded();
  });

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

  btnReupload.addEventListener('click', () => {
    fm.reset();
    fileTree.innerHTML = '';
    contentArea.className = 'content-area md-content';
    contentArea.innerHTML = '<div class="placeholder">👈 从左侧文件树选择一个文件</div>';
    backBar.classList.add('hidden');
    currentFileLabel.textContent = '';
    currentMdPath = null;
    currentViewMode = null;
    ui.showUploadOverlay(true);
  });

  // ---- 文件树点击 ----
  function handleFileClick(node) {
    // 更新文件树高亮
    fileTree.querySelectorAll('.tree-item.active').forEach(el => el.classList.remove('active'));
    // 找到对应 DOM 元素高亮
    const treeItem = fileTree.querySelector(`[data-path="${node.path}"]`);
    if (treeItem) treeItem.classList.add('active');

    currentFileLabel.textContent = node.path;

    if (node.type === 'md') {
      currentMdPath = node.path;
      setMdMode();
      mdv.render(node.path, contentArea, handleMdLink);
    } else {
      // 代码 / 其他文件：统一走代码视图
      setCodeMode(node.path);
      cv.show(node.path, contentArea, null);
    }
  }

  // ---- MD 内链接点击 ----
  function handleMdLink(targetPath, anchor) {
    const file = fm.getFile(targetPath);
    if (!file) {
      // 文件不存在，在内容区顶部显示提示
      const banner = document.createElement('div');
      banner.style.cssText = 'background:#fef2f2;color:#ef4444;padding:8px 16px;font-size:13px;';
      banner.textContent = `❌ 文件不存在: ${targetPath}`;
      contentArea.prepend(banner);
      setTimeout(() => banner.remove(), 3000);
      return;
    }

    if (file.type === 'md') {
      // 切换到另一个 MD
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
      // 代码文件：中栏切换 + 返回按钮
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
