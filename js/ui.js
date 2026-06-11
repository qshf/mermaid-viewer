/* ================================================================
 * ui.js — 面板拖拽、全屏 Mermaid 查看器（缩放/平移）
 * ================================================================ */

class UI {
  constructor() {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.isPanning = false;
    this.startX = 0;
    this.startY = 0;
    this.startPanX = 0;
    this.startPanY = 0;

    this._initResizers();
    this._initOverlay();
  }

  /* ---------- 分隔栏拖拽 ---------- */

  _initResizers() {
    const resizers = document.querySelectorAll('.resizer');
    resizers.forEach(resizer => {
      resizer.addEventListener('mousedown', (e) => {
        resizer.classList.add('active');
        const prev = resizer.previousElementSibling;
        const next = resizer.nextElementSibling;
        const isHorizontal = true; // 左右拖拽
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

    // 关闭
    btnClose.addEventListener('click', () => this.closeOverlay());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeOverlay();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !overlay.classList.contains('hidden')) {
        this.closeOverlay();
      }
    });

    // 缩放按钮
    btnZoomIn.addEventListener('click', () => this._adjustZoom(0.2));
    btnZoomOut.addEventListener('click', () => this._adjustZoom(-0.2));
    btnZoomReset.addEventListener('click', () => this._setZoom(1, 0, 0));
    btnZoomFit.addEventListener('click', () => this._fitToScreen());

    // 滚轮缩放
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.1 : 0.1;
      this._adjustZoom(delta);
    }, { passive: false });

    // 拖拽平移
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

    // 下载 SVG
    btnDownload.addEventListener('click', () => this._downloadSvg());

    // 监听 mermaid-fullscreen 事件
    document.addEventListener('mermaid-fullscreen', (e) => {
      this.openOverlay(e.detail.svgElement);
    });

    this.overlay = overlay;
    this.stage = stage;
    this.indicator = indicator;
  }

  openOverlay(svgElement) {
    this.stage.innerHTML = '';
    this.stage.appendChild(svgElement);
    this.overlay.classList.remove('hidden');
    // 适应窗口
    requestAnimationFrame(() => this._fitToScreen());
  }

  closeOverlay() {
    this.overlay.classList.add('hidden');
    this.stage.innerHTML = '';
    this._setZoom(1, 0, 0);
  }

  _adjustZoom(delta) {
    const newZoom = Math.max(0.1, Math.min(5, this.zoom + delta));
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
    const svgWidth = svg.getBoundingClientRect().width || svg.viewBox?.baseVal?.width || 800;
    const svgHeight = svg.getBoundingClientRect().height || svg.viewBox?.baseVal?.height || 600;

    const scaleX = (stageRect.width - 80) / svgWidth;
    const scaleY = (stageRect.height - 80) / svgHeight;
    const scale = Math.min(scaleX, scaleY, 1.5);

    // 居中
    const px = (stageRect.width - svgWidth * scale) / 2;
    const py = (stageRect.height - svgHeight * scale) / 2;

    this._setZoom(scale, px, py);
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

  /** 显示/隐藏上传遮罩 */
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
