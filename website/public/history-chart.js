const axisNumbers = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 2 });
const exactNumbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });
const shortDate = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' });
const shortTime = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const detailTime = new Intl.DateTimeFormat(undefined, {
  timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  second: '2-digit', hourCycle: 'h23',
});
const colors = [
  ['#036582', '#22d3ee'], ['#80489a', '#e9a5ff'], ['#aa4612', '#ffb080'],
  ['#25653f', '#72e5a1'], ['#aa325a', '#ffa1bd'], ['#3b51a0', '#a8b8ff'],
];
const dashes = ['', '8 4', '3 3', '10 3 2 3'];
const byId = (id) => document.getElementById(id);
const svg = (name, attributes, text) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
};

export function axisTicks(minimum, maximum) {
  const margin = minimum === maximum ? Math.max(Math.abs(minimum) * 0.1, 1) : 0;
  const span = (maximum - minimum + 2 * margin) / 4;
  const scale = 10 ** Math.floor(Math.log10(span));
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor * scale >= span) ?? 10) * scale;
  const first = Math.floor((minimum - margin) / step);
  const last = Math.ceil((maximum + margin) / step);
  return Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step);
}

function seriesColor(index) {
  const [light, dark] = colors[index % colors.length];
  return `light-dark(${light}, ${dark})`;
}

function grid(figure, ticks, yLabels, xTicks, layout, daily) {
  const { left, right, top, bottom, x, y } = layout;
  for (const [index, value] of ticks.entries()) {
    const row = y(value);
    figure.append(
      svg('line', { x1: left, x2: right, y1: row, y2: row, class: value === 0 ? 'history-axis' : 'history-gridline' }),
      svg('text', { x: left - 8, y: row + 4, 'text-anchor': 'end', class: 'history-tick' },
        yLabels[index]),
    );
  }
  figure.append(svg('line', { x1: left, x2: left, y1: top, y2: bottom, class: 'history-axis' }));
  for (const time of xTicks) {
    const column = x(time);
    const anchor = time === xTicks[0] && xTicks.length > 1 ? 'start'
      : time === xTicks.at(-1) && xTicks.length > 1 ? 'end' : 'middle';
    figure.append(
      svg('line', { x1: column, x2: column, y1: top, y2: bottom, class: 'history-gridline' }),
      svg('text', { x: column, y: bottom + 19, 'text-anchor': anchor, class: 'history-tick' }, shortDate.format(time)),
    );
    if (!daily) figure.append(svg('text', {
      x: column, y: bottom + 35, 'text-anchor': anchor, class: 'history-tick',
    }, shortTime.format(time)));
  }
}

export function renderHistoryChart(records, series, metric, daily) {
  const holder = byId('history-chart');
  const status = byId('history-chart-status');
  const legend = byId('history-legend');
  const inspector = byId('history-inspector');
  const controls = byId('history-inspect-controls');
  const slider = byId('history-inspect');
  const tooltip = byId('history-tooltip');
  const points = records.map((record) => ({ time: Date.parse(record.publishedAt),
    values: series.map(({ id }) => metric.get(record, record.profiles[id])) }));
  const measured = points.flatMap(({ values }) => values.filter(Number.isFinite));
  const ticks = measured.length ? axisTicks(
    measured.reduce((min, value) => Math.min(min, value), Infinity),
    measured.reduce((max, value) => Math.max(max, value), -Infinity),
  ) : [];
  const period = daily ? 'UTC day' : 'publication';
  const notice = measured.length ? 'Times in UTC. Missing values leave gaps.' : 'No measurements for this metric.';
  status.textContent = points.length
    ? `${points.length} ${period}${points.length === 1 ? '' : 's'}. ${notice}`
    : 'No publications in the selected range.';
  holder.replaceChildren();
  legend.replaceChildren(...series.map(({ name }, index) => {
    const li = document.createElement('li');
    const swatch = svg('svg', { viewBox: '0 0 30 12', 'aria-hidden': 'true', width: 30, height: 12 });
    swatch.append(svg('line', { x1: 1, x2: 29, y1: 6, y2: 6,
      stroke: seriesColor(index), 'stroke-dasharray': dashes[index % dashes.length], 'stroke-width': 3 }));
    li.append(swatch, name);
    return li;
  }));
  legend.hidden = !points.length;
  inspector.hidden = !points.length;
  controls.hidden = points.length < 2;
  slider.max = Math.max(0, points.length - 1);
  if (!points.length) return () => {};

  let selected = points.length - 1;
  let guide;
  let x;
  let plotWidth;
  function inspect(index) {
    selected = index;
    const { time, values } = points[index];
    const label = `${detailTime.format(time)} UTC`;
    slider.value = index;
    slider.setAttribute('aria-valuetext', label);
    const title = document.createElement('strong');
    title.textContent = label;
    const valuesList = document.createElement('ul');
    for (const [index, { name }] of series.entries()) {
      const value = values[index];
      const row = document.createElement('li');
      row.textContent = `${name} · ${Number.isFinite(value) ? metric.format(value) : 'No measurement'}`;
      valuesList.append(row);
    }
    tooltip.replaceChildren(title, valuesList);
    if (guide) {
      guide.setAttribute('x1', x(time));
      guide.setAttribute('x2', x(time));
    }
  }

  slider.oninput = () => inspect(Number(slider.value));
  inspect(selected);
  if (!measured.length) return () => {};

  let yLabels = ticks.map(metric.axis ?? axisNumbers.format);
  if (new Set(yLabels).size !== ticks.length) {
    yLabels = ticks.map((value) => exactNumbers.format(value) + (metric.axisUnit ?? ''));
  }

  function draw() {
    plotWidth = holder.clientWidth || 320;
    const height = plotWidth < 500 ? 250 : 290;
    const top = 14;
    const bottom = height - (daily ? 34 : 51);
    const left = Math.max(65, 12 + Math.max(...yLabels.map((label) => label.length)) * 7);
    const right = Math.max(left + 20, plotWidth - 14);
    const start = points[0].time;
    const end = points.at(-1).time;
    x = (time) => start === end ? (left + right) / 2 : left + (right - left) * (time - start) / (end - start);
    const y = (value) => bottom - (bottom - top) * (value - ticks[0]) / (ticks.at(-1) - ticks[0]);
    const xTicks = [start];
    if (end !== start) {
      const spacing = Math.max(74, (right - left) / 5);
      for (const { time } of points.slice(1, -1)) {
        if (x(time) - x(xTicks.at(-1)) >= spacing && x(end) - x(time) >= spacing) xTicks.push(time);
      }
      xTicks.push(end);
    }
    const figure = svg('svg', { viewBox: `0 0 ${plotWidth} ${height}`, role: 'img',
      'aria-label': `${metric.label} over time in UTC. Use Inspect publication for exact values.` });
    grid(figure, ticks, yLabels, xTicks, { left, right, top, bottom, x, y }, daily);
    guide = svg('line', { y1: top, y2: bottom, class: 'history-guide' });
    figure.append(guide);
    for (const [index] of series.entries()) {
      let path = '';
      let connected = false;
      const color = seriesColor(index);
      const dots = [];
      for (const { time, values } of points) {
        const value = values[index];
        if (!Number.isFinite(value)) {
          connected = false;
          continue;
        }
        const px = x(time);
        const py = y(value);
        path += `${connected ? 'L' : 'M'}${px},${py} `;
        connected = true;
        dots.push(svg('circle', { cx: px, cy: py, r: 3.5, fill: color, class: 'history-dot' }));
      }
      figure.append(svg('path', { d: path, stroke: color,
        'stroke-dasharray': dashes[index % dashes.length], class: 'history-line' }), ...dots);
    }
    function inspectPointer(event) {
      const column = event.clientX - figure.getBoundingClientRect().left;
      let nearest = 0;
      for (let index = 1; index < points.length; index += 1) {
        if (Math.abs(x(points[index].time) - column) < Math.abs(x(points[nearest].time) - column)) nearest = index;
      }
      if (nearest !== selected) inspect(nearest);
    }
    figure.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') inspectPointer(event);
    });
    figure.addEventListener('click', inspectPointer);
    holder.replaceChildren(figure);
    inspect(selected);
  }
  draw();
  const observer = new ResizeObserver(() => {
    if (holder.clientWidth && holder.clientWidth !== plotWidth) draw();
  });
  observer.observe(holder);
  return () => observer.disconnect();
}
