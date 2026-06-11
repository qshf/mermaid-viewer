/* ================================================================
 * ui.js — 面板拖拽、全屏 Mermaid 查看器、Ctrl+滚轮缩放
 * ================================================================ */

class UI {
  constructor() {
    // Mermaid 全屏查看器状态
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.isPanning = false;
    this.startX = 0;
    this.startY = 0;
    this.startPanX = 0;
    this.startPanY = 0;

    // 内容区缩放
    this.contentZoom = 1;

    this._initResizers();
    this._initOverlay();
    this._initContentZoom();
  }

  /* ---------- 分隔栏拖拽 ---------- */

  _initResizers() {
    const resizers = document.querySelectorAll('.resizer');
    resizers.forEach(resizer => {
      resizer.addEventListener('mousedown', (e) => {
        resizer.classList.add('active');
        const prev = resizer.previousElementSibling;
        const next = resizer.nextElementSibling;
        const isHorizontal = true;
        const startX = e.clientX;
        const prevWidth = prev ? prev.getBoundingClientRect().width : 0;
        const nextWidth = next ? next.getBoundingClientRect().width : 0;

        const onMouseMove = (ev) => {
          const delta = ev.clientX - startX;
          if (prev && prevWidth + delta > (prev.style.minWidth || 160)) {
            prev.style.width = (prevWidth + delta) + 'px';
          }
        };

        const onMouseUp = () => {
          resizer.classList.remove('active');
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      });
    });
  }

  /* ---------- Ctrl+滚轮 内容区缩放 ---------- */

_initContentZoom() {
    const contentArea = document.getElementById('content-area');
    const editorArea  = document.getElementById('editor-area');
    if (!contentArea) return;

    // 缩放指示器
    const indicator = document.createElement('div');
    indicator.className = 'content-zoom-indicator';
    indicator.textContent = '100%';
    contentArea.appendChild(indicator);

    let hideTimer = null;

    const showIndicator = () => {
      indicator.textContent = Math.round(this.contentZoom * 100) + '%';
      indicator.classList.add('visible');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => indicator.classList.remove('visible'), 1200);
    };

    this._applyContentZoom = () => {
      contentArea.style.zoom = this.contentZoom;
      if (editorArea) editorArea.style.zoom = this.contentZoom;
      showIndicator();
    };

    // Ctrl + 滚轮缩放（绑定到 center-panel 以覆盖内容区和编辑区）
    const centerPanel = document.getElementById('center-panel');
    if (centerPanel) {
      centerPanel.addEventListener('wheel', (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();

        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        const newZoom = Math.max(0.2, Math.min(4, this.contentZoom * factor));
        if (newZoom === this.contentZoom) return;

        this.contentZoom = newZoom;
        this._applyContentZoom();
      }, { passive: false });
    }

    // Ctrl+0 重置
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        const overlay = document.getElementById('mermaid-overlay');
        if (overlay && !overlay.classList.contains('hidden')) return;
        e.preventDefault();
        this.contentZoom = 1;
        this._applyContentZoom();
      }
    });

    this.contentIndicator = indicator;
  }

  /* ---------- 全屏 Mermaid 查看器 ---------- */

  _initOverlay() {
    const overlay = document.getElementById('mermaid-overlay');
    const stage = document.getElementById('mermaid-stage');
    const btnClose = document.getElementById('btn-close-overlay');
    const btnZoomIn = document.getElementById('btn-zoom-in');
    const btnZoomOut = document.getElementById('btn-zoom-out');
    const btnZoomReset = document.getElementById('btn-zoom-reset');
    const btnZoomFit = document.getElementById('btn-zoom-fit');
    const btnDownload = document.getElementById('btn-download-svg');
    const indicator = document.getElementById('zoom-indicator');

    btnClose.addEventListener('click', () => this.closeOverlay());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeOverlay();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !overlay.classList.contains('hidden')) {
        this.closeOverlay();
      }
    });

    btnZoomIn.addEventListener('click', () => this._adjustZoom(1.18));
    btnZoomOut.addEventListener('click', () => this._adjustZoom(1 / 1.18));
    btnZoomReset.addEventListener('click', () => this._resetActualSize());
    btnZoomFit.addEventListener('click', () => this._fitToScreen());

    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      this._adjustZoom(factor, e.clientX, e.clientY);
    }, { passive: false });

    stage.addEventListener('mousedown', (e) => {
      if (e.target === stage || e.target.tagName === 'svg' || e.target.closest('svg')) {
        this.isPanning = true;
        this.startX = e.clientX;
        this.startY = e.clientY;
        this.startPanX = this.panX;
        this.startPanY = this.panY;
        stage.classList.add('panning');
      }
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.isPanning) return;
      this.panX = this.startPanX + (e.clientX - this.startX);
      this.panY = this.startPanY + (e.clientY - this.startY);
      this._applyTransform();
    });
    document.addEventListener('mouseup', () => {
      if (this.isPanning) {
        this.isPanning = false;
        stage.classList.remove('panning');
      }
    });

    btnDownload.addEventListener('click', () => this._downloadSvg());

    document.addEventListener('mermaid-fullscreen', (e) => {
      this.openOverlay(e.detail.svgElement);
    });
    window.addEventListener('resize', () => {
      if (!this.overlay || this.overlay.classList.contains('hidden')) return;
      this._fitToScreen();
    });

    this.overlay = overlay;
    this.stage = stage;
    this.indicator = indicator;
  }

  openOverlay(svgElement) {
    this.stage.innerHTML = '';
    this._prepareOverlaySvg(svgElement);
    this.stage.appendChild(svgElement);
    this.overlay.classList.remove('hidden');
    requestAnimationFrame(() => this._fitToScreen());
  }

  closeOverlay() {
    this.overlay.classList.add('hidden');
    this.stage.innerHTML = '';
    this._setZoom(1, 0, 0);
  }

  _adjustZoom(factor, originClientX, originClientY) {
    const oldZoom = this.zoom;
    const newZoom = Math.max(0.08, Math.min(6, oldZoom * factor));
    if (newZoom === oldZoom) return;

    const stageRect = this.stage.getBoundingClientRect();
    const originX = typeof originClientX === 'number'
      ? originClientX - stageRect.left
      : stageRect.width / 2;
    const originY = typeof originClientY === 'number'
      ? originClientY - stageRect.top
      : stageRect.height / 2;

    this.panX = originX - ((originX - this.panX) / oldZoom) * newZoom;
    this.panY = originY - ((originY - this.panY) / oldZoom) * newZoom;
    this.zoom = newZoom;
    this._applyTransform();
  }

  _setZoom(z, px, py) {
    this.zoom = z;
    this.panX = px;
    this.panY = py;
    this._applyTransform();
  }

  _applyTransform() {
    const svg = this.stage.querySelector('svg');
    if (svg) {
      svg.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    }
    this.indicator.textContent = Math.round(this.zoom * 100) + '%';
  }

  _fitToScreen() {
    const svg = this.stage.querySelector('svg');
    if (!svg) return;

    const stageRect = this.stage.getBoundingClientRect();
    const { width: svgWidth, height: svgHeight } = this._getSvgSize(svg);

    const scaleX = (stageRect.width - 80) / svgWidth;
    const scaleY = (stageRect.height - 80) / svgHeight;
    const scale = Math.max(0.08, Math.min(scaleX, scaleY, 1.6));

    const px = (stageRect.width - svgWidth * scale) / 2;
    const py = (stageRect.height - svgHeight * scale) / 2;

    this._setZoom(scale, px, py);
  }

  _resetActualSize() {
    const svg = this.stage.querySelector('svg');
    if (!svg) return;

    const stageRect = this.stage.getBoundingClientRect();
    const { width, height } = this._getSvgSize(svg);
    this._setZoom(1, (stageRect.width - width) / 2, (stageRect.height - height) / 2);
  }

  _prepareOverlaySvg(svg) {
    if (!svg) return;

    const { width, height } = this._getSvgSize(svg);
    svg.style.transform = '';
    svg.style.width = width + 'px';
    svg.style.height = height + 'px';
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  }

  _getSvgSize(svg) {
    const viewBox = svg.viewBox?.baseVal;
    if (viewBox && viewBox.width > 0 && viewBox.height > 0) {
      return { width: viewBox.width, height: viewBox.height };
    }

    const dataWidth = parseFloat(svg.dataset.diagramWidth);
    const dataHeight = parseFloat(svg.dataset.diagramHeight);
    if (dataWidth > 0 && dataHeight > 0) {
      return { width: dataWidth, height: dataHeight };
    }

    const attrWidth = parseFloat(svg.getAttribute('width'));
    const attrHeight = parseFloat(svg.getAttribute('height'));
    if (attrWidth > 0 && attrHeight > 0) {
      return { width: attrWidth, height: attrHeight };
    }

    try {
      const box = svg.getBBox();
      if (box.width > 0 && box.height > 0) {
        return { width: box.width, height: box.height };
      }
    } catch (_) {}

    return { width: 800, height: 600 };
  }

  _downloadSvg() {
    const svg = this.stage.querySelector('svg');
    if (!svg) return;
    const clone = svg.cloneNode(true);
    const data = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([data], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mermaid-diagram.svg';
    a.click();
    URL.revokeObjectURL(url);
  }

  /* ---------- 工具 ---------- */

  showUploadOverlay(show) {
    const overlay = document.getElementById('upload-overlay');
    const app = document.getElementById('app');
    if (show) {
      overlay.classList.remove('hidden');
      app.classList.add('hidden');
    } else {
      overlay.classList.add('hidden');
      app.classList.remove('hidden');
    }
  }
}
