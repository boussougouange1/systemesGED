// ============================================================
// SystemesGED — docx-export.js
// Convertit le HTML de Quill en VRAI fichier .docx (OOXML valide)
// Dépend de la lib globale `docx` (https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js)
// ============================================================
(function (root) {
  'use strict';

  function getLib() {
    if (root.docx) return root.docx;
    if (typeof require === 'function') return require('docx');
    throw new Error('Librairie docx non chargée');
  }

  const HEADINGS = { H1: 'HEADING_1', H2: 'HEADING_2', H3: 'HEADING_3', H4: 'HEADING_4' };

  function cssColor(v) {
    if (!v) return undefined;
    const m = v.match(/^#([0-9a-f]{6})$/i);
    if (m) return m[1].toUpperCase();
    const rgb = v.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/i);
    if (rgb) return [rgb[1], rgb[2], rgb[3]].map(n => (+n).toString(16).padStart(2, '0')).join('').toUpperCase();
    return undefined;
  }

  // Parcourt les nœuds inline → TextRun[]
  function inlineRuns(node, style, L) {
    const runs = [];
    node.childNodes.forEach(ch => {
      if (ch.nodeType === 3) {
        const text = ch.nodeValue.replace(/\u00a0/g, ' ');
        if (text) runs.push(new L.TextRun({ text, ...style }));
        return;
      }
      if (ch.nodeType !== 1) return;
      const tag = ch.tagName;
      if (tag === 'BR') { runs.push(new L.TextRun({ break: 1 })); return; }
      const s = { ...style };
      if (tag === 'STRONG' || tag === 'B') s.bold = true;
      if (tag === 'EM' || tag === 'I') s.italics = true;
      if (tag === 'U') s.underline = {};
      if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') s.strike = true;
      if (tag === 'SUB') s.subScript = true;
      if (tag === 'SUP') s.superScript = true;
      if (tag === 'CODE') s.font = 'Courier New';
      const st = ch.style || {};
      const color = cssColor(st.color); if (color) s.color = color;
      const bg = cssColor(st.backgroundColor); if (bg) s.shading = { type: 'clear', fill: bg, color: 'auto' };
      if (tag === 'A' && ch.getAttribute('href')) {
        runs.push(new L.ExternalHyperlink({
          link: ch.getAttribute('href'),
          children: inlineRuns(ch, { ...s, style: 'Hyperlink', color: '0563C1', underline: {} }, L)
        }));
        return;
      }
      runs.push(...inlineRuns(ch, s, L));
    });
    return runs;
  }

  function alignOf(el, L) {
    const cls = el.className || '';
    if (cls.includes('ql-align-center'))  return L.AlignmentType.CENTER;
    if (cls.includes('ql-align-right'))   return L.AlignmentType.RIGHT;
    if (cls.includes('ql-align-justify')) return L.AlignmentType.JUSTIFIED;
    return undefined;
  }

  function blockParagraphs(el, L, ctx) {
    const out = [];
    const tag = el.tagName;

    if (HEADINGS[tag]) {
      out.push(new L.Paragraph({
        heading: L.HeadingLevel[HEADINGS[tag]],
        alignment: alignOf(el, L),
        children: inlineRuns(el, {}, L)
      }));
    } else if (tag === 'UL' || tag === 'OL') {
      const ordered = tag === 'OL';
      el.querySelectorAll(':scope > li').forEach(li => {
        const lvlMatch = (li.className || '').match(/ql-indent-(\d)/);
        const level = lvlMatch ? +lvlMatch[1] : 0;
        const isCheck = li.getAttribute('data-list') === 'bullet' || li.getAttribute('data-list') === 'ordered';
        const liOrdered = isCheck ? li.getAttribute('data-list') === 'ordered' : ordered;
        out.push(new L.Paragraph({
          alignment: alignOf(li, L),
          children: inlineRuns(li, {}, L),
          ...(liOrdered
            ? { numbering: { reference: 'ged-numbering', level } }
            : { bullet: { level } })
        }));
      });
    } else if (tag === 'BLOCKQUOTE') {
      out.push(new L.Paragraph({
        indent: { left: 720 },
        border: { left: { style: L.BorderStyle.SINGLE, size: 12, color: '999999', space: 8 } },
        children: inlineRuns(el, { italics: true }, L)
      }));
    } else if (tag === 'PRE') {
      el.textContent.split('\n').forEach(line => out.push(new L.Paragraph({
        shading: { type: 'clear', fill: 'F3F4F6', color: 'auto' },
        children: [new L.TextRun({ text: line, font: 'Courier New', size: 20 })]
      })));
    } else if (tag === 'TABLE') {
      const rows = Array.from(el.querySelectorAll('tr')).map(tr => new L.TableRow({
        children: Array.from(tr.children).map(td => new L.TableCell({
          width: { size: 100 / Math.max(tr.children.length, 1), type: L.WidthType.PERCENTAGE },
          children: [new L.Paragraph({
            children: inlineRuns(td, td.tagName === 'TH' ? { bold: true } : {}, L)
          })]
        }))
      }));
      if (rows.length) {
        out.push(new L.Table({ width: { size: 100, type: L.WidthType.PERCENTAGE }, rows }));
        out.push(new L.Paragraph({ children: [] }));
      }
    } else if (tag === 'IMG') {
      // images base64 uniquement
      const src = el.getAttribute('src') || '';
      const m = src.match(/^data:image\/(png|jpe?g|gif);base64,(.+)$/i);
      if (m) {
        const bin = typeof atob === 'function' ? Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))
                                               : Buffer.from(m[2], 'base64');
        const w = Math.min(parseInt(el.getAttribute('width') || '400', 10) || 400, 600);
        out.push(new L.Paragraph({ children: [new L.ImageRun({
          data: bin, transformation: { width: w, height: Math.round(w * 0.6) }
        })] }));
      }
    } else if (tag === 'P' || tag === 'DIV') {
      const hasBlock = el.querySelector(':scope > p, :scope > ul, :scope > ol, :scope > table, :scope > h1, :scope > h2, :scope > h3');
      if (hasBlock) {
        el.childNodes.forEach(c => { if (c.nodeType === 1) out.push(...blockParagraphs(c, L, ctx)); });
      } else {
        out.push(new L.Paragraph({ alignment: alignOf(el, L), children: inlineRuns(el, {}, L) }));
      }
    } else {
      out.push(new L.Paragraph({ children: inlineRuns(el, {}, L) }));
    }
    return out;
  }

  /**
   * @param {string} html  contenu HTML (Quill root.innerHTML)
   * @param {Document} [doc] document DOM (navigateur par défaut)
   * @returns {Promise<Blob|Buffer>} fichier .docx valide
   */
  async function htmlToDocxBlob(html, doc) {
    const L = getLib();
    const d = doc || root.document;
    const holder = d.createElement('div');
    holder.innerHTML = html || '';

    const children = [];
    holder.childNodes.forEach(n => {
      if (n.nodeType === 1) children.push(...blockParagraphs(n, L, {}));
      else if (n.nodeType === 3 && n.nodeValue.trim())
        children.push(new L.Paragraph({ children: [new L.TextRun(n.nodeValue)] }));
    });
    if (!children.length) children.push(new L.Paragraph({ children: [] }));

    const document_ = new L.Document({
      creator: 'SystemesGED',
      numbering: { config: [{
        reference: 'ged-numbering',
        levels: [0, 1, 2, 3].map(level => ({
          level, format: L.LevelFormat.DECIMAL, text: `%${level + 1}.`,
          alignment: L.AlignmentType.START,
          style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } }
        }))
      }] },
      sections: [{ children }]
    });

    return typeof Blob !== 'undefined' && root.document
      ? L.Packer.toBlob(document_)
      : L.Packer.toBuffer(document_);
  }

  const api = { htmlToDocxBlob };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GEDDocx = api;
})(typeof window !== 'undefined' ? window : globalThis);
