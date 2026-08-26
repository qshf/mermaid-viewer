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
  const centerPanel    = document.getElementById('center-panel');
  const leftPanel      = document.getElementById('left-panel');
  const leftResizer    = document.getElementById('resizer-left');
  const rightPanel     = document.getElementById('right-panel');
  const outlineTree    = document.getElementById('outline-tree');
  const backBar        = document.getElementById('back-bar');
  const btnBack        = document.getElementById('btn-back');
  const backContext    = document.getElementById('back-context');
  const currentFileLabel = document.getElementById('current-file');
  const dirtyIndicator = document.getElementById('dirty-indicator');
  const zipInput       = document.getElementById('zip-input');
  const folderInput    = document.getElementById('folder-input');
  const directoryFilterInput = document.getElementById('directory-filter-input');
  const btnReupload    = document.getElementById('btn-reupload');
  const btnOpenNative  = document.getElementById('btn-open-native');
  const btnEditToggle  = document.getElementById('btn-edit-toggle');
  const btnFileToggle  = document.getElementById('btn-file-toggle');
  const btnFileClose   = document.getElementById('btn-file-close');
  const btnOutlineToggle = document.getElementById('btn-outline-toggle');
  const btnOutlineClose  = document.getElementById('btn-outline-close');

  // ---- 模块 ----
  const fm  = new FileManager();
  const fsa = new FsAccess(fm);
  const mdv = new MDViewer(fm);
  const cv  = new CodeViewer(fm);
  const hv  = new HTMLViewer(fm);
  const symbolIndex = new SymbolIndex(fm);
  const ui  = new UI();

  // ---- 状态 ----
  let currentMdPath   = null;
  let currentViewPath = null;    // 当前显示的文件（md 或代码）
  let currentViewMode = null;
  let isEditing       = false;
  let editFilePath    = null;
  let isDirty         = false;
  let isFileTreeHidden = false;
  let isOutlineHidden = false;
  let outlineScrollHandler = null;
  let navBackStack = [];
  let navForwardStack = [];
  let livePreviewTimer = null;
  let livePreviewVersion = 0;
  let draftContent = '';
  let liveBlocks = [];
  let activeLiveBlock = -1;
  let pendingLiveBlock = -1;

  function syncDirectoryFilter() {
    fm.setIgnoredDirectories(directoryFilterInput ? directoryFilterInput.value : '');
  }

  cv.onSymbolClick = handleCodeSymbolClick;

  // ---- 模式切换 ----
  function setMdMode() {
    contentArea.className = 'content-area md-content';
    backBar.classList.add('hidden');
    editorArea.classList.add('hidden');
    contentArea.classList.remove('hidden');
    currentViewMode = 'md';
    updateOutlineVisibility();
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
    clearOutline();
    updateOutlineVisibility();
  }

  function setHtmlMode(contextLabel) {
    contentArea.className = 'content-area html-content';
    if (contextLabel) {
      backBar.classList.remove('hidden');
      backContext.textContent = contextLabel;
    } else {
      backBar.classList.add('hidden');
    }
    editorArea.classList.add('hidden');
    contentArea.classList.remove('hidden');
    currentViewMode = 'html';
    clearOutline();
    updateOutlineVisibility();
  }

  function setDirty(dirty) {
    isDirty = dirty;
    dirtyIndicator.classList.toggle('hidden', !dirty);
  }

  function resetNavigationHistory() {
    navBackStack = [];
    navForwardStack = [];
  }

  function getCurrentLocation(anchorOverride = null) {
    if (!currentViewPath || !currentViewMode) return null;
    return {
      path: currentViewPath,
      mode: currentViewMode,
      mdPath: currentMdPath,
      anchor: anchorOverride || getCurrentCodeAnchor(),
      scrollTop: contentArea.scrollTop || 0,
    };
  }

  function getCurrentCodeAnchor() {
    if (currentViewMode !== 'code' || !currentViewPath) return null;
    const rows = Array.from(contentArea.querySelectorAll('tr[data-line]'));
    if (rows.length === 0) return null;

    const containerRect = contentArea.getBoundingClientRect();
    const firstVisible = rows.find(row => row.getBoundingClientRect().bottom >= containerRect.top);
    return firstVisible ? 'L' + firstVisible.dataset.line : null;
  }

  function pushCurrentLocation(anchorOverride = null) {
    const location = getCurrentLocation(anchorOverride);
    if (!location) return;

    const last = navBackStack[navBackStack.length - 1];
    if (isSameLocation(last, location)) return;

    navBackStack.push(location);
    navForwardStack = [];
  }

  function isSameLocation(a, b) {
    if (!a || !b) return false;
    return a.path === b.path &&
      a.mode === b.mode &&
      a.anchor === b.anchor &&
      Math.abs((a.scrollTop || 0) - (b.scrollTop || 0)) < 8;
  }

  async function navigateToLocation(location) {
    if (!location) return;
    if (isEditing) exitEditMode(true);

    const file = fm.getFile(location.path);
    if (!file) {
      showToast('跳转目标不存在: ' + location.path, 'warn');
      return;
    }

    currentViewPath = location.path;

    if (file.type === 'md' || location.mode === 'md') {
      currentMdPath = location.path;
      setMdMode();
      highlightTreeItem(location.path);
      currentFileLabel.textContent = location.path;
      await renderMarkdown(location.path);
      requestAnimationFrame(() => {
        contentArea.scrollTop = location.scrollTop || 0;
      });
      return;
    }

    if (file.type === 'html' || location.mode === 'html') {
      currentMdPath = location.mdPath || currentMdPath;
      setHtmlMode(currentMdPath ? `从 ${currentMdPath} 跳转` : location.path);
      highlightTreeItem(location.path);
      currentFileLabel.textContent = location.path;
      hv.render(location.path, contentArea, location.anchor);

      if (location.scrollTop) {
        requestAnimationFrame(() => {
          contentArea.scrollTop = location.scrollTop;
        });
      }
      return;
    }

    currentMdPath = location.mdPath || currentMdPath;
    setCodeMode(currentMdPath ? `从 ${currentMdPath} 跳转` : location.path);
    highlightTreeItem(location.path);
    currentFileLabel.textContent = location.path;
    cv.show(location.path, contentArea, location.anchor || null);

    if (!location.anchor && location.scrollTop) {
      requestAnimationFrame(() => {
        contentArea.scrollTop = location.scrollTop;
      });
    }
  }

  function navigateBack() {
    if (navBackStack.length === 0) return;
    const current = getCurrentLocation();
    const target = navBackStack.pop();
    if (current) navForwardStack.push(current);
    navigateToLocation(target);
  }

  function navigateForward() {
    if (navForwardStack.length === 0) return;
    const current = getCurrentLocation();
    const target = navForwardStack.pop();
    if (current) navBackStack.push(current);
    navigateToLocation(target);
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
    symbolIndex.rebuild();

    if (file.type === 'md') {
      renderMarkdown(currentViewPath);
    } else if (file.type === 'html') {
      hv.render(currentViewPath, contentArea);
    } else if (currentViewMode === 'code') {
      cv.show(currentViewPath, contentArea, null);
      clearOutline();
      updateOutlineVisibility();
    }
    showToast('🔄 检测到外部变更，已自动刷新', 'info');
  }

  async function handleFileSystemChange(event) {
    const change = Array.isArray(event)
      ? { added: [], removed: [], changed: event, paths: event }
      : {
          added: event.added || [],
          removed: event.removed || [],
          changed: event.changed || [],
          paths: event.paths || [],
        };

    console.log('📁 磁盘变更:', change);
    symbolIndex.rebuild();

    if (change.added.length > 0 || change.removed.length > 0) {
      const activePath = currentViewPath;
      fm.renderTree(fileTree, (node) => handleFileClick(node));
      if (activePath && fm.getFile(activePath)) {
        highlightTreeItem(activePath);
      }
    }

    if (currentMdPath && change.removed.includes(currentMdPath)) {
      currentMdPath = null;
    }

    if (currentViewPath && change.removed.includes(currentViewPath)) {
      handleCurrentFileRemoved(currentViewPath);
      showToast('当前文件已被删除，文件树已更新', 'warn');
      return;
    }

    if (change.changed.includes(currentViewPath)) {
      refreshCurrentView();
      return;
    }

    if (change.added.length > 0 || change.removed.length > 0) {
      if (!isEditing && currentViewMode === 'md' && currentViewPath) {
        await renderMarkdown(currentViewPath);
      }

      const addedCount = change.added.length;
      const removedCount = change.removed.length;
      const parts = [];
      if (addedCount) parts.push(`新增 ${addedCount} 个文件`);
      if (removedCount) parts.push(`删除 ${removedCount} 个文件`);
      showToast(parts.join('，') + '，文件树已更新', 'info');
    }
  }

  function handleCurrentFileRemoved(path) {
    if (isEditing) {
      isEditing = false;
      editFilePath = null;
      draftContent = '';
      liveBlocks = [];
      pendingLiveBlock = -1;
      clearTimeout(livePreviewTimer);
      livePreviewVersion++;
      centerPanel.classList.remove('live-editing');
      editorArea.classList.remove('inline-source-editor');
      ['top', 'left', 'width', 'height'].forEach(prop => editorArea.style.removeProperty(prop));
      editorArea.classList.add('hidden');
      contentArea.classList.remove('hidden');
      btnEditToggle.textContent = '✏️ 编辑';
      btnEditToggle.classList.remove('active');
      setDirty(false);
    }

    clearOutline();
    currentMdPath = currentMdPath === path ? null : currentMdPath;
    currentViewPath = null;
    currentViewMode = null;
    contentArea.className = 'content-area md-content';
    contentArea.innerHTML = '<div class="placeholder">当前文件已被删除，请从左侧选择其他文件</div>';
    backBar.classList.add('hidden');
    currentFileLabel.textContent = '';
    updateOutlineVisibility();
  }

  async function renderMarkdown(path) {
    await mdv.render(path, contentArea, handleMdLink);
    buildOutline();
    updateOutlineVisibility();
  }

  function renderEditingPreview(delay = 120) {
    if (!isEditing || !editFilePath) return;
    const file = fm.getFile(editFilePath);
    if (!file || file.type !== 'md') return;

    const previewVersion = ++livePreviewVersion;
    clearTimeout(livePreviewTimer);
    livePreviewTimer = setTimeout(async () => {
      if (!isEditing || !editFilePath) return;
      const blocks = await mdv.renderLive(editFilePath, contentArea, handleMdLink, draftContent);
      if (previewVersion !== livePreviewVersion || !isEditing) return;
      liveBlocks = blocks;
      decorateLivePreview();
      if (isEditing && editFilePath) {
        buildOutline();
        updateOutlineVisibility();
      }
    }, delay);
  }

  function decorateLivePreview() {
    if (!isEditing || !editFilePath || fm.getFile(editFilePath)?.type !== 'md') return;
    contentArea.querySelectorAll('.live-preview-block').forEach(el => {
      el.addEventListener('click', handleLiveBlockClick, true);
    });
    if (pendingLiveBlock >= 0) {
      const target = pendingLiveBlock;
      pendingLiveBlock = -1;
      activateLiveBlock(target, true);
    }
  }

  function handleLiveBlockClick(event) {
    if (!isEditing) return;
    if (event.target === editorArea) return;
    const el = event.currentTarget;
    const index = Number(el.dataset.liveBlockIndex);
    if (!Number.isNaN(index)) {
      event.preventDefault();
      event.stopPropagation();
      activateLiveBlock(index, true);
    }
  }

  function activateLiveBlock(index, focus) {
    if (!liveBlocks.length) return;
    index = Math.max(0, Math.min(index, liveBlocks.length - 1));
    if (activeLiveBlock >= 0 && activeLiveBlock !== index) {
      pendingLiveBlock = index;
      closeLiveBlock();
      return;
    }

    activeLiveBlock = index;
    const block = liveBlocks[activeLiveBlock];
    const preview = contentArea.querySelector(`[data-live-block-index="${activeLiveBlock}"]`);
    if (!preview) return;

    preview.innerHTML = '';
    editorArea.value = draftContent.slice(block.start, block.end);
    editorArea.classList.add('inline-source-editor');
    editorArea.classList.remove('hidden');
    preview.appendChild(editorArea);
    resizeLiveEditor();

    if (focus) {
      editorArea.focus();
      editorArea.setSelectionRange(editorArea.value.length, editorArea.value.length);
    }
  }

  function resizeLiveEditor() {
    editorArea.style.height = '0';
    editorArea.style.height = Math.max(28, editorArea.scrollHeight) + 'px';
  }

  function closeLiveBlock() {
    if (activeLiveBlock < 0) return;
    activeLiveBlock = -1;
    editorArea.remove();
    editorArea.classList.add('hidden');
    editorArea.classList.remove('inline-source-editor');
    renderEditingPreview(0);
  }

  contentArea.addEventListener('click', (event) => {
    if (!isEditing || fm.getFile(editFilePath)?.type !== 'md') return;
    const directBlock = event.target.closest('.live-preview-block');
    if (directBlock) return;

    // 左侧内边距、行间空白也按垂直位置归属到最近的 Markdown 块。
    const blocks = Array.from(contentArea.querySelectorAll('.live-preview-block'));
    if (blocks.length === 0) return closeLiveBlock();
    const y = event.clientY;
    let nearest = -1;
    let distance = Infinity;
    blocks.forEach(block => {
      const rect = block.getBoundingClientRect();
      const gap = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
      if (gap < distance) {
        distance = gap;
        nearest = Number(block.dataset.liveBlockIndex);
      }
    });
    if (nearest >= 0 && distance <= 24) activateLiveBlock(nearest, true);
    else closeLiveBlock();
  });
  editorArea.addEventListener('keydown', (event) => {
    if (!isEditing || event.key !== 'Tab') return;
    event.preventDefault();
    const start = editorArea.selectionStart;
    const end = editorArea.selectionEnd;
    editorArea.setRangeText('\t', start, end, 'end');
    editorArea.dispatchEvent(new Event('input', { bubbles: true }));
  });

  function updateFileTreeVisibility() {
    if (!leftPanel || !btnFileToggle) return;
    const shouldShow = !isFileTreeHidden;
    leftPanel.classList.toggle('hidden', !shouldShow);
    if (leftResizer) leftResizer.classList.toggle('hidden', !shouldShow);
    btnFileToggle.classList.toggle('active', shouldShow);
    btnFileToggle.title = shouldShow ? '隐藏文件浏览' : '显示文件浏览';
  }

  function updateOutlineVisibility() {
    if (!rightPanel || !btnOutlineToggle) return;
    const hasOutline = outlineTree && outlineTree.children.length > 0;
    const shouldShow = currentViewMode === 'md' && !isEditing && hasOutline && !isOutlineHidden;
    rightPanel.classList.toggle('hidden', !shouldShow);
    btnOutlineToggle.classList.toggle('active', shouldShow);
    btnOutlineToggle.disabled = currentViewMode !== 'md' || !hasOutline;
    btnOutlineToggle.title = shouldShow ? '隐藏文档结构' : '显示文档结构';
  }

  function clearOutline() {
    if (outlineScrollHandler) {
      contentArea.removeEventListener('scroll', outlineScrollHandler);
      outlineScrollHandler = null;
    }
    if (outlineTree) outlineTree.innerHTML = '';
  }

  function buildOutline() {
    clearOutline();
    if (!outlineTree) return;

    const headings = Array.from(contentArea.querySelectorAll('h1, h2, h3, h4, h5, h6'))
      .filter(heading => heading.textContent.trim());

    if (headings.length === 0) {
      outlineTree.innerHTML = '<div class="outline-empty">当前文档没有标题</div>';
      return;
    }

    headings.forEach((heading, index) => {
      if (!heading.id) heading.id = makeHeadingId(heading.textContent, index);
    });

    const root = { level: 0, children: [] };
    const stack = [root];

    headings.forEach((heading, index) => {
      const level = Number(heading.tagName.slice(1));
      const node = {
        id: heading.id,
        title: heading.textContent.trim(),
        level,
        index,
        children: [],
      };

      while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    });

    root.children.forEach(node => outlineTree.appendChild(renderOutlineNode(node)));
    outlineScrollHandler = syncActiveOutline;
    contentArea.addEventListener('scroll', outlineScrollHandler, { passive: true });
    syncActiveOutline();
  }

  function renderOutlineNode(node) {
    const item = document.createElement('div');
    item.className = 'outline-node';
    item.dataset.headingId = node.id;

    const row = document.createElement('div');
    row.className = 'outline-row';

    if (node.children.length > 0) {
      const toggle = document.createElement('button');
      toggle.className = 'outline-toggle';
      toggle.type = 'button';
      toggle.textContent = '▾';
      toggle.title = '展开 / 折叠';
      toggle.addEventListener('click', (e) => {
        e.stopPropagation();
        item.classList.toggle('collapsed');
        toggle.textContent = item.classList.contains('collapsed') ? '▸' : '▾';
      });
      row.appendChild(toggle);
    } else {
      const spacer = document.createElement('span');
      spacer.className = 'outline-toggle-placeholder';
      row.appendChild(spacer);
    }

    const link = document.createElement('button');
    link.className = 'outline-link level-' + node.level;
    link.type = 'button';
    link.textContent = node.title;
    link.title = node.title;
    link.addEventListener('click', () => scrollToHeading(node.id));
    row.appendChild(link);

    item.appendChild(row);

    if (node.children.length > 0) {
      const children = document.createElement('div');
      children.className = 'outline-children';
      node.children.forEach(child => children.appendChild(renderOutlineNode(child)));
      item.appendChild(children);
    }

    return item;
  }

  function makeHeadingId(text, index) {
    const slug = text.trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '');
    return 'heading-' + (slug || index);
  }

  function scrollToHeading(id) {
    const heading = document.getElementById(id);
    if (!heading) return;
    contentArea.scrollTo({
      top: heading.offsetTop - 16,
      behavior: 'smooth',
    });
    setActiveOutline(id);
  }

  function syncActiveOutline() {
    const headings = Array.from(contentArea.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    if (headings.length === 0) return;

    const scrollTop = contentArea.scrollTop + 28;
    let active = headings[0];
    for (const heading of headings) {
      if (heading.offsetTop <= scrollTop) active = heading;
      else break;
    }
    setActiveOutline(active.id);
  }

  function setActiveOutline(id) {
    if (!outlineTree) return;
    outlineTree.querySelectorAll('.outline-node.active').forEach(el => el.classList.remove('active'));
    const item = outlineTree.querySelector(`.outline-node[data-heading-id="${CSS.escape(id)}"]`);
    if (!item) return;
    item.classList.add('active');
    expandOutlineParents(item);
  }

  function expandOutlineParents(item) {
    let parent = item.parentElement;
    while (parent && parent !== outlineTree) {
      if (parent.classList.contains('outline-children')) {
        const node = parent.parentElement;
        if (node) {
          node.classList.remove('collapsed');
          const toggle = node.querySelector(':scope > .outline-row > .outline-toggle');
          if (toggle) toggle.textContent = '▾';
        }
      }
      parent = parent.parentElement;
    }
  }

  // ---- 编辑模式 ----
  function enterEditMode(path) {
    const file = fm.getFile(path);
    if (!file) return;
    editFilePath = path;
    isEditing = true;
    draftContent = file.content;
    liveBlocks = [];
    activeLiveBlock = -1;
    pendingLiveBlock = -1;
    btnEditToggle.textContent = '👁 预览';
    btnEditToggle.classList.add('active');

    contentArea.classList.remove('hidden');
    updateOutlineVisibility();
    editorArea.value = file.content;
    if (file.type === 'md') {
      centerPanel.classList.add('live-editing');
      editorArea.classList.add('hidden');
      renderEditingPreview();
    } else {
      contentArea.classList.add('hidden');
      editorArea.classList.remove('hidden');
    }
    if (file.type !== 'md') editorArea.focus();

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
    draftContent = '';
    liveBlocks = [];
    pendingLiveBlock = -1;
    clearTimeout(livePreviewTimer);
    livePreviewVersion++;
    centerPanel.classList.remove('live-editing');
    editorArea.classList.remove('inline-source-editor');
    ['top', 'left', 'width', 'height'].forEach(prop => editorArea.style.removeProperty(prop));
    btnEditToggle.textContent = '✏️ 编辑';
    btnEditToggle.classList.remove('active');
    editorArea.classList.add('hidden');
    contentArea.classList.remove('hidden');

    if (currentViewMode === 'html' && currentViewPath) {
      hv.render(currentViewPath, contentArea);
      clearOutline();
      updateOutlineVisibility();
    } else if (currentMdPath) {
      renderMarkdown(currentMdPath);
      currentFileLabel.textContent = currentMdPath;
    } else if (currentViewMode === 'code' && currentViewPath) {
      cv.show(currentViewPath, contentArea, null);
      clearOutline();
      updateOutlineVisibility();
    }
  }

  btnEditToggle.addEventListener('click', () => {
    if (isEditing) {
      exitEditMode(true);
    } else {
      const targetPath = currentViewPath || currentMdPath;
      if (targetPath && fm.getFile(targetPath)) {
        enterEditMode(targetPath);
      }
    }
  });

  // 文件树的空白区域只收起当前 Markdown 块的源码层，不退出 Live Preview。
  fileTree.addEventListener('click', (event) => {
    if (isEditing && fm.getFile(editFilePath)?.type === 'md' && !event.target.closest('.tree-item')) {
      closeLiveBlock();
    }
  });

  // ---- 保存 ----
  function doSave() {
    if (!isEditing || !editFilePath) return;
    const file = fm.getFile(editFilePath);
    if (!file) return;
    const newContent = file.type === 'md' ? draftContent : editorArea.value;
    file.content = newContent;
    if (file.type === 'code') symbolIndex.rebuild();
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
    if (file && file.type === 'md') {
      const block = liveBlocks[activeLiveBlock];
      if (block) {
        const nextSource = editorArea.value;
        const delta = nextSource.length - (block.end - block.start);
        draftContent = draftContent.slice(0, block.start) + nextSource + draftContent.slice(block.end);
        block.end = block.start + nextSource.length;
        block.source = nextSource;
        for (let index = activeLiveBlock + 1; index < liveBlocks.length; index++) {
          liveBlocks[index].start += delta;
          liveBlocks[index].end += delta;
        }
        resizeLiveEditor();
      }
    }
    if (file && (file.type === 'md' ? draftContent : editorArea.value) !== file.content) setDirty(true);
    else setDirty(false);
    if (file?.type !== 'md') renderEditingPreview();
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

  function findNavigablePath(path) {
    if (fm.getFile(path)) return path;

    const normalized = String(path || '').replace(/\/+$/g, '');
    const candidates = [];
    if (normalized !== path) {
      candidates.push(normalized + '/index.html', normalized + '/index.htm');
    }

    const lastSegment = normalized.split('/').pop() || '';
    const hasExtension = /\.[^/.]+$/.test(lastSegment);
    if (!hasExtension) {
      const prefix = normalized ? normalized + '/' : '';
      candidates.push(prefix + 'index.html', prefix + 'index.htm');
      if (normalized) candidates.push(normalized + '.html', normalized + '.htm');
    }

    const seen = new Set();
    for (const candidate of candidates) {
      if (seen.has(candidate)) continue;
      seen.add(candidate);
      if (fm.getFile(candidate)) return candidate;
    }

    return path;
  }

  // ---- 上传流程 ----
  async function onFilesLoaded() {
    const mdFiles = fm.getMdFiles();
    const htmlFiles = fm.getHtmlFiles ? fm.getHtmlFiles() : [];
    resetNavigationHistory();
    symbolIndex.rebuild();
    ui.showUploadOverlay(false);
    fm.renderTree(fileTree, (node) => handleFileClick(node));

    if (mdFiles.length > 0) {
      const readme = mdFiles.find(p => p.toLowerCase().includes('readme'));
      const firstMd = readme || mdFiles[0];
      highlightTreeItem(firstMd);
      currentFileLabel.textContent = firstMd;
      setMdMode();
      await renderMarkdown(firstMd);
    } else if (htmlFiles.length > 0) {
      const indexHtml = htmlFiles.find(p => /(^|\/)index\.html?$/i.test(p));
      const firstHtml = indexHtml || htmlFiles[0];
      highlightTreeItem(firstHtml);
      currentFileLabel.textContent = firstHtml;
      currentViewPath = firstHtml;
      setHtmlMode();
      hv.render(firstHtml, contentArea);
    }

    // 启动文件监听
    if (fsa.isNative) {
      fsa.startWatching(handleFileSystemChange);
    }
  }

  // Zip
  zipInput.addEventListener('change', async () => {
    const file = zipInput.files[0];
    if (!file) return;
    syncDirectoryFilter();
    await fm.handleZip(file);
    await onFilesLoaded();
  });

  // 文件夹选择器
  folderInput.addEventListener('change', async () => {
    if (folderInput.files.length === 0) return;
    syncDirectoryFilter();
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
      syncDirectoryFilter();
      await fm.handleZip(zipItem.getAsFile());
      await onFilesLoaded();
      return;
    }

    syncDirectoryFilter();
    const success = await fm.handleDrop(items);
    if (success) await onFilesLoaded();
  });

  // 打开本地文件夹
  btnOpenNative.addEventListener('click', async () => {
    try {
      syncDirectoryFilter();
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
    clearOutline();
    contentArea.className = 'content-area md-content';
    contentArea.innerHTML = '<div class="placeholder">👈 从左侧文件树选择一个文件</div>';
    contentArea.classList.remove('hidden');
    editorArea.classList.add('hidden');
    backBar.classList.add('hidden');
    currentFileLabel.textContent = '';
    currentMdPath = null;
    currentViewPath = null;
    currentViewMode = null;
    resetNavigationHistory();
    isEditing = false;
    editFilePath = null;
    isFileTreeHidden = false;
    isOutlineHidden = false;
    setDirty(false);
    btnEditToggle.textContent = '✏️ 编辑';
    btnEditToggle.classList.remove('active');
    updateFileTreeVisibility();
    ui.showUploadOverlay(true);
  });

  // ---- 文件树点击 ----
  function handleFileClick(node) {
    if (isEditing) exitEditMode(true);
    pushCurrentLocation();

    highlightTreeItem(node.path);
    currentFileLabel.textContent = node.path;
    currentViewPath = node.path;

    if (node.type === 'md') {
      currentMdPath = node.path;
      setMdMode();
      renderMarkdown(node.path);
    } else if (node.type === 'html') {
      setHtmlMode(currentMdPath ? `从 ${currentMdPath} 跳转` : node.path);
      hv.render(node.path, contentArea);
    } else {
      setCodeMode(node.path);
      cv.show(node.path, contentArea, null);
    }
  }

  // ---- MD 内链接点击 ----
  function handleMdLink(targetPath, anchor) {
    if (isEditing) exitEditMode(true);

    const actualPath = findNavigablePath(targetPath);
    const file = fm.getFile(actualPath);
    if (!file) {
      const banner = document.createElement('div');
      banner.style.cssText = 'background:#fef2f2;color:#ef4444;padding:8px 16px;font-size:13px;';
      banner.textContent = `❌ 文件不存在: ${targetPath}`;
      contentArea.prepend(banner);
      setTimeout(() => banner.remove(), 3000);
      return;
    }

    pushCurrentLocation();
    currentViewPath = actualPath;

    if (file.type === 'md') {
      currentMdPath = actualPath;
      setMdMode();
      highlightTreeItem(actualPath);
      currentFileLabel.textContent = actualPath;
      renderMarkdown(actualPath);
    } else if (file.type === 'html') {
      setHtmlMode(currentMdPath ? `从 ${currentMdPath} 跳转` : actualPath);
      highlightTreeItem(actualPath);
      currentFileLabel.textContent = actualPath;
      hv.render(actualPath, contentArea, anchor);
    } else {
      setCodeMode(`从 ${currentMdPath} 跳转`);
      cv.show(actualPath, contentArea, anchor);
    }
  }

  function handleCodeSymbolClick({ name, path, line }) {
    const definition = symbolIndex.findDefinition(name, path, line);
    if (!definition) {
      showToast('未找到定义: ' + name, 'warn');
      return;
    }

    if (definition.path === path && definition.line === line) {
      showToast('已经在定义处: ' + name, 'info');
      return;
    }

    pushCurrentLocation('L' + line);
    currentViewPath = definition.path;
    setCodeMode(currentMdPath ? `从 ${currentMdPath} 跳转` : `定义: ${name}`);
    highlightTreeItem(definition.path);
    currentFileLabel.textContent = definition.path;
    cv.show(definition.path, contentArea, definition.anchor);
  }

  // ---- 快捷键 ----
  document.addEventListener('keydown', (e) => {
    if (!isEditing && (e.metaKey || e.ctrlKey) && e.key === 'ArrowLeft') {
      e.preventDefault();
      navigateBack();
      return;
    }
    if (!isEditing && (e.metaKey || e.ctrlKey) && e.key === 'ArrowRight') {
      e.preventDefault();
      navigateForward();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'o') {
      e.preventDefault();
      btnReupload.click();
    }
  });

  btnFileToggle.addEventListener('click', () => {
    isFileTreeHidden = !isFileTreeHidden;
    updateFileTreeVisibility();
  });

  btnFileClose.addEventListener('click', () => {
    isFileTreeHidden = true;
    updateFileTreeVisibility();
  });

  btnOutlineToggle.addEventListener('click', () => {
    isOutlineHidden = !isOutlineHidden;
    updateOutlineVisibility();
  });

  btnOutlineClose.addEventListener('click', () => {
    isOutlineHidden = true;
    updateOutlineVisibility();
  });

  window.addEventListener('message', (e) => {
    const data = e.data || {};
    if (data.type !== 'html-viewer:navigate') return;
    const basePath = currentViewMode === 'html' ? currentViewPath : currentMdPath;
    if (!basePath) return;
    const resolved = fm.resolvePath(basePath, data.href);
    handleMdLink(resolved.path, resolved.anchor);
  });

  updateFileTreeVisibility();

  console.log('✅ Mermaid Viewer 已就绪');
})();
