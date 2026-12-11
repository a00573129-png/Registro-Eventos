// Gráficas con Chart.js y estética institucional
import { CHART_COLORS, TEC_BLUE } from '../constants.js';
import { esc, modal, fmtNum } from '../ui.js';

let configured = false;
function setup() {
  if (configured || !window.Chart) return;
  const C = window.Chart;
  C.defaults.font.family = '"Source Sans 3", "Segoe UI", Arial, sans-serif';
  C.defaults.font.size = 13;
  C.defaults.color = '#3D434D';
  C.defaults.borderColor = '#E3E6EB';
  C.defaults.maintainAspectRatio = false;
  C.defaults.plugins.legend.labels.boxWidth = 12;
  C.defaults.plugins.legend.labels.boxHeight = 12;
  C.defaults.plugins.legend.align = 'start';
  Object.assign(C.defaults.plugins.tooltip, {
    backgroundColor: '#111418', titleFont: { weight: '600' }, padding: 10, cornerRadius: 2,
    displayColors: true, boxPadding: 4,
  });
  configured = true;
}

const trunc = (s, n = 28) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

// Barras (horizontales por defecto). datasets: [{label, data}]
export function barChart(canvas, labels, datasets, { horizontal = true, stacked = false } = {}) {
  setup();
  const multi = datasets.length > 1;
  return new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: datasets.map((d, i) => ({
        label: d.label,
        data: d.data,
        backgroundColor: multi ? CHART_COLORS[i] : TEC_BLUE,
        borderRadius: 4, borderSkipped: 'start',
        maxBarThickness: 28, categoryPercentage: .72, barPercentage: .9,
        borderColor: '#fff', borderWidth: multi ? 1 : 0,
      })),
    },
    options: {
      indexAxis: horizontal ? 'y' : 'x',
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: multi, position: 'top' },
        tooltip: { callbacks: { title: (items) => labels[items[0].dataIndex] } },
      },
      scales: {
        [horizontal ? 'x' : 'y']: { beginAtZero: true, stacked, grid: { color: '#EEF0F3' }, border: { display: false }, ticks: { precision: 0 } },
        [horizontal ? 'y' : 'x']: { stacked, grid: { display: false }, border: { color: '#C9CED6' }, ticks: { callback: function (v) { return trunc(this.getLabelForValue(v)); } } },
      },
    },
  });
}

export function lineChart(canvas, labels, data, label) {
  setup();
  return new window.Chart(canvas, {
    type: 'line',
    data: { labels, datasets: [{ label, data, borderColor: TEC_BLUE, backgroundColor: 'rgba(8,52,164,.08)', fill: true, borderWidth: 2, tension: .25, pointRadius: 0, pointHoverRadius: 5, pointHitRadius: 12 }] },
    options: {
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, grid: { color: '#EEF0F3' }, border: { display: false }, ticks: { precision: 0 } },
        x: { grid: { display: false }, border: { color: '#C9CED6' }, ticks: { maxTicksLimit: 8, autoSkip: true } },
      },
    },
  });
}

// Vista de tabla accesible para cualquier gráfica
export function showTable(title, columns, rows) {
  modal({
    title, size: 'lg', subtitle: 'Datos de la gráfica',
    body: `<div class="table-wrap"><table class="table"><thead><tr>${columns.map((c, i) => `<th class="${i ? 'num' : ''}">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td class="${i ? 'num' : ''}">${esc(typeof v === 'number' ? fmtNum(v) : v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
  });
}
