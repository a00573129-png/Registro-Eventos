// Exportación a CSV, Excel (SheetJS) y PDF (jsPDF + AutoTable)
// columns: [{ label, get: (row) => valor }]
import { CONFIG } from '../config.js';

const safeName = (n) => String(n).normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-zA-Z0-9 _.-]/g, '').trim().replace(/\s+/g, '_').slice(0, 80) || 'reporte';
const stamp = () => new Date().toISOString().slice(0, 10);
const cell = (v) => (v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Sí' : 'No') : v);

function matrix(columns, rows) {
  return [columns.map((c) => c.label), ...rows.map((r) => columns.map((c) => cell(c.get(r))))];
}

function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

export function exportCSV(name, columns, rows) {
  const esc = (v) => { const s = String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = matrix(columns, rows).map((r) => r.map(esc).join(',')).join('\r\n');
  download(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }), `${safeName(name)}_${stamp()}.csv`);
}

// sheets: [{ name, columns, rows }]
export function exportXLSX(name, sheets) {
  const wb = window.XLSX.utils.book_new();
  for (const s of sheets) {
    const data = matrix(s.columns, s.rows);
    const ws = window.XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = s.columns.map((c, i) => ({
      wch: Math.min(48, Math.max(10, ...data.slice(0, 200).map((r) => String(r[i] ?? '').length + 2))),
    }));
    ws['!autofilter'] = { ref: ws['!ref'] };
    window.XLSX.utils.book_append_sheet(wb, ws, safeName(s.name).slice(0, 31));
  }
  window.XLSX.writeFile(wb, `${safeName(name)}_${stamp()}.xlsx`);
}

// sections: [{ heading, columns, rows }] | [{ heading, text }] | [{ heading, pairs: [[label, value]] }]
export function exportPDF(name, { title, subtitle = '', sections = [], landscape = false, confidential = false }) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  const blue = [8, 52, 164];

  const header = () => {
    doc.setFillColor(...blue); doc.rect(0, 0, W, 6, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...blue);
    doc.text(CONFIG.INSTITUTION.toUpperCase() + '  ·  ' + CONFIG.APP_NAME.toUpperCase(), M, 28);
    if (confidential) { doc.setTextColor(180, 35, 24); doc.text('INFORMACIÓN CONFIDENCIAL', W - M, 28, { align: 'right' }); }
  };

  header();
  doc.setFont('times', 'bold'); doc.setFontSize(22); doc.setTextColor(17, 20, 24);
  const titleLines = doc.splitTextToSize(title, W - 2 * M);
  doc.text(titleLines, M, 64);
  let y = 64 + titleLines.length * 24;
  if (subtitle) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(61, 67, 77);
    const sub = doc.splitTextToSize(subtitle, W - 2 * M); doc.text(sub, M, y); y += sub.length * 13;
  }
  doc.setDrawColor(17, 20, 24); doc.setLineWidth(.8); doc.line(M, y + 4, W - M, y + 4);
  y += 24;

  for (const s of sections) {
    if (y > H - 120) { doc.addPage(); header(); y = 56; }
    if (s.heading) {
      doc.setFont('times', 'bold'); doc.setFontSize(13); doc.setTextColor(17, 20, 24);
      doc.text(s.heading, M, y); y += 10;
    }
    if (s.text) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(61, 67, 77);
      const lines = doc.splitTextToSize(s.text, W - 2 * M); doc.text(lines, M, y + 8); y += lines.length * 13 + 18;
    }
    const body = s.pairs ? s.pairs.map(([a, b]) => [a, cell(b)]) : s.rows ? s.rows.map((r) => s.columns.map((c) => String(cell(c.get(r))))) : null;
    if (body) {
      doc.autoTable({
        startY: y, margin: { left: M, right: M, top: 48 },
        head: s.pairs ? undefined : [s.columns.map((c) => c.label)],
        body,
        theme: 'plain',
        styles: { font: 'helvetica', fontSize: 9, cellPadding: 5, textColor: [17, 20, 24], lineColor: [227, 230, 235], lineWidth: { bottom: .5 } },
        headStyles: { fontStyle: 'bold', fontSize: 8, textColor: [61, 67, 77], lineColor: [17, 20, 24], lineWidth: { bottom: .8 } },
        columnStyles: s.pairs ? { 0: { fontStyle: 'bold', cellWidth: 170, textColor: [61, 67, 77] } } : {},
        didDrawPage: () => header(),
      });
      y = doc.lastAutoTable.finalY + 26;
    }
  }

  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(107, 114, 128);
    doc.text(`Generado el ${new Date().toLocaleString('es-MX')}`, M, H - 24);
    doc.text(`Página ${i} de ${pages}`, W - M, H - 24, { align: 'right' });
  }
  doc.save(`${safeName(name)}_${stamp()}.pdf`);
}
