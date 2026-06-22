/* ================================================================
 * html-viewer.js — HTML 安全预览 + 本地资源重写
 * ================================================================ */

class HTMLViewer {
  constructor(fileManager) {
    this.fm = fileManager;
    this.currentHtmlPath = null;
  }

  render(path, container, anchor = null) {
    const file = this.fm.getFile(path);
    if (!file) {
      container.innerHTML = '<div class="placeholder">❌ 文件不存在</div>';
      return;
    }

    this.currentHtmlPath = path;
    const html = this._rewriteDocument(file.content, path);
    const escaped = html
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    container.innerHTML = `
      <iframe
        class="html-preview-frame"
        sandbox="allow-scripts allow-popups allow-forms"
        referrerpolicy="no-referrer"
        srcdoc="${escaped}"
      ></iframe>
    `;

    if (anchor) {
      const iframe = container.querySelector('.html-preview-frame');
      iframe.addEventListener('load', () => {
        iframe.contentWindow.postMessage({
          type: 'html-viewer:scroll-to-anchor',
          anchor,
        }, '*');
      }, { once: true });
    }
  }

  _rewriteDocument(html, basePath) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    this._rewriteBase(doc, basePath);
    this._rewriteLinks(doc, basePath);
    this._rewriteImages(doc, basePath);
    this._rewriteStyles(doc, basePath);
    this._rewriteScripts(doc, basePath);
    this._injectBridge(doc);
    return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
  }

  _rewriteBase(doc, basePath) {
    const baseHref = this._getBaseHref(basePath);
    let base = doc.querySelector('base');
    if (!base) {
      base = doc.createElement('base');
      doc.head.prepend(base);
    }
    base.setAttribute('href', baseHref);
  }

  _rewriteLinks(doc, basePath) {
    doc.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href');
      if (!href || this._isExternal(href) || href.startsWith('#')) return;
      a.setAttribute('href', href);
    });
  }

  _rewriteImages(doc, basePath) {
    doc.querySelectorAll('img[src]').forEach(img => {
      const src = img.getAttribute('src');
      if (!src || this._isExternal(src)) return;
      const [pathPart, suffix = ''] = src.split(/([?#].*)/, 2);
      const resolved = this.fm.resolvePath(basePath, this._decodePath(pathPart));
      const url = this.fm.getResourceUrl(resolved.path);
      if (url) {
        img.setAttribute('src', url + suffix);
      }
    });
  }

  _rewriteStyles(doc, basePath) {
    doc.querySelectorAll('link[rel="stylesheet"][href]').forEach(link => {
      const href = link.getAttribute('href');
      if (!href || this._isExternal(href)) return;
      const resolved = this.fm.resolvePath(basePath, href);
      const file = this.fm.getFile(resolved.path);
      if (!file || typeof file.content !== 'string') return;

      const style = doc.createElement('style');
      style.textContent = this._rewriteCssUrls(file.content, resolved.path);
      link.replaceWith(style);
    });
  }

  _rewriteScripts(doc, basePath) {
    doc.querySelectorAll('script[src]').forEach(script => {
      const src = script.getAttribute('src');
      if (!src || this._isExternal(src)) return;
      const resolved = this.fm.resolvePath(basePath, src);
      const file = this.fm.getFile(resolved.path);
      if (!file || typeof file.content !== 'string') return;

      const inline = doc.createElement('script');
      for (const attr of Array.from(script.attributes)) {
        if (attr.name !== 'src') inline.setAttribute(attr.name, attr.value);
      }
      inline.textContent = file.content;
      script.replaceWith(inline);
    });
  }

  _rewriteCssUrls(css, cssPath) {
    return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, quote, rawUrl) => {
      const url = rawUrl.trim();
      if (!url || this._isExternal(url) || url.startsWith('#')) return match;

      const [pathPart, suffix = ''] = url.split(/([?#].*)/, 2);
      const resolved = this.fm.resolvePath(cssPath, this._decodePath(pathPart));
      const resourceUrl = this.fm.getResourceUrl(resolved.path);
      if (!resourceUrl) return match;

      return 'url("' + resourceUrl + suffix + '")';
    });
  }

  _injectBridge(doc) {
    const script = doc.createElement('script');
    script.textContent = `
      function scrollToHtmlViewerAnchor(rawAnchor) {
        if (!rawAnchor) return;
        var anchor = String(rawAnchor);
        try { anchor = decodeURIComponent(anchor); } catch (_) {}
        var target = document.getElementById(anchor);
        if (!target && document.getElementsByName) {
          var named = document.getElementsByName(anchor);
          target = named && named[0];
        }
        if (target && target.scrollIntoView) target.scrollIntoView();
      }

      window.addEventListener('message', function (e) {
        var data = e.data || {};
        if (data.type === 'html-viewer:scroll-to-anchor') {
          scrollToHtmlViewerAnchor(data.anchor);
        }
      });

      document.addEventListener('click', function (e) {
        var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!link) return;
        var href = link.getAttribute('href');
        if (!href || href.charAt(0) === '#' || /^(https?:|data:|blob:|mailto:|tel:|\\/\\/)/i.test(href)) return;
        e.preventDefault();
        e.stopPropagation();
        parent.postMessage({ type: 'html-viewer:navigate', href: href }, '*');
      }, true);
    `;
    doc.body.appendChild(script);
  }

  _getBaseHref(path) {
    if (!path.includes('/')) return './';
    return './' + path.split('/').slice(0, -1).join('/') + '/';
  }

  _isExternal(src) {
    return /^(https?:|data:|blob:|mailto:|tel:|\/\/)/i.test(src);
  }

  _decodePath(path) {
    try {
      return decodeURI(path);
    } catch (_) {
      return path;
    }
  }
}
