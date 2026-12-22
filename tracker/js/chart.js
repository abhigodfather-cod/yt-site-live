/**
 * 12-Hour Merges Per Hour Bar Chart + Velocity Curve + Race Timeline Mode
 */
class MergesChart {
  constructor(containerId, trendSvgId = 'chart-trend-svg', raceSvgId = 'chart-race-svg') {
    this.container = document.getElementById(containerId);
    this.trendSvg = document.getElementById(trendSvgId);
    this.raceSvg = document.getElementById(raceSvgId);
    this.titleEl = document.getElementById('chart-main-title');
    this.descEl = document.getElementById('chart-main-desc');
    this.mode = 'merges';
    this.buckets = [];
    this.history = [];
    this.top4 = [];
    this.prevVictoryTotal = null;
    this.prevXclTotal = null;
    this.bindModeTabs();
  }

  bindModeTabs() {
    document.querySelectorAll('.chart-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-chart-mode');
        if (!nextMode || nextMode === this.mode) return;
        this.mode = nextMode;
        document.querySelectorAll('.chart-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
        this.applyModeVisibility();
        if (this.mode === 'race') this.renderRaceTimeline();
        else this.render(false);
      });
    });
  }

  applyModeVisibility() {
    const isRace = this.mode === 'race';
    if (this.container) this.container.style.display = isRace ? 'none' : 'flex';
    if (this.trendSvg) this.trendSvg.style.display = isRace ? 'none' : 'block';
    if (this.raceSvg) this.raceSvg.style.display = isRace ? 'block' : 'none';
    if (this.titleEl) this.titleEl.textContent = isRace ? 'RACE TIMELINE' : 'MERGES PER HOUR';
    if (this.descEl) {
      this.descEl.textContent = isRace
        ? 'PortWatch VI score trajectories · live snapshots'
        : 'merged PRs per hour · last 12h + velocity curve';
    }
  }

  update(merges12h, history = null, top4 = null) {
    if (Array.isArray(history)) this.history = history;
    if (Array.isArray(top4)) this.top4 = top4;
    if (merges12h && Array.isArray(merges12h.buckets)) {
      this.buckets = merges12h.buckets;
      const victoryBump = this.prevVictoryTotal !== null && merges12h.victoryTotal > this.prevVictoryTotal;
      const xclBump = this.prevXclTotal !== null && merges12h.xclTotal > this.prevXclTotal;
      this.updateTotals(merges12h.victoryTotal, merges12h.xclTotal);
      this.prevVictoryTotal = merges12h.victoryTotal;
      this.prevXclTotal = merges12h.xclTotal;
      if (this.mode === 'merges') this.render(victoryBump || xclBump);
    }
    if (this.mode === 'race') this.renderRaceTimeline();
  }

  render(pulseNow = false) {
    if (!this.container || this.buckets.length === 0) return;
    const maxVal = Math.max(8, ...this.buckets.map(b => (b.victory || 0) + (b.xcl || 0)));

    this.container.innerHTML = this.buckets.map((b, idx) => {
      const v = b.victory || 0;
      const x = b.xcl || 0;
      const total = v + x;
      const heightPct = total === 0 ? 6 : Math.min(100, Math.max(12, (total / maxVal) * 100));
      const vicPct = total > 0 ? (v / total) * 100 : 0;
      const xclPct = total > 0 ? (x / total) * 100 : 0;
      const isNow = idx === this.buckets.length - 1;

      return `
        <div class="chart-col" title="${b.label}: ${v} Victory + ${x} XCL">
          <div class="bar-stack ${isNow && pulseNow ? 'bar-pulse' : ''}" style="block-size: ${heightPct}%;">
            <div class="bar-segment-victory" style="block-size: ${vicPct}%;"></div>
            <div class="bar-segment-xcl" style="block-size: ${xclPct}%;"></div>
          </div>
          <div class="col-label ${isNow ? 'label-now' : ''}">${b.label}</div>
        </div>
      `;
    }).join('');

    this.renderTrendCurve(maxVal);
  }

  renderTrendCurve(maxVal) {
    if (!this.trendSvg || this.buckets.length < 2) return;
    const w = 600;
    const h = 100;
    const n = this.buckets.length;
    const pts = this.buckets.map((b, i) => {
      const total = (b.victory || 0) + (b.xcl || 0);
      const pct = total === 0 ? 6 : Math.min(100, Math.max(12, (total / maxVal) * 100));
      const x = ((i + 0.5) / n) * w;
      const y = h - 14 - (pct / 100) * (h - 22);
      return { x, y };
    });

    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const mx = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${mx} ${p0.y.toFixed(1)}, ${mx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    this.trendSvg.innerHTML = `
      <defs>
        <linearGradient id="trendGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.35"/>
          <stop offset="65%" stop-color="#34d399" stop-opacity="0.78"/>
          <stop offset="100%" stop-color="#facc15" stop-opacity="0.95"/>
        </linearGradient>
      </defs>
      <path d="${d}" fill="none" stroke="url(#trendGrad)" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="3.8" fill="#facc15"/>
    `;
  }

  renderRaceTimeline() {
    if (!this.raceSvg) return;
    const snaps = this.history.length >= 2
      ? this.history
      : [
          { ts: Date.now() - 3600000, scores: Object.fromEntries(this.top4.map(e => [e.id, e.score])) },
          { ts: Date.now(), scores: Object.fromEntries(this.top4.map(e => [e.id, e.score])) }
        ];
    const contenders = this.top4.slice(0, 4);
    if (contenders.length === 0) return;

    const rect = this.raceSvg.getBoundingClientRect();
    const w = Math.max(460, Math.round(rect.width) || 960);
    const h = Math.max(72, Math.round(rect.height) || 72);
    this.raceSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.raceSvg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    const padLeft = 34;
    const labelColW = Math.min(168, Math.max(126, Math.round(w * 0.24)));
    const plotRight = w - labelColW - 18;
    const labelX = plotRight + 22;
    const padY = 10;
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const allScores = snaps.flatMap(s => contenders.map(c => s.scores?.[c.id] ?? c.score));
    const minS = Math.max(0, Math.floor(Math.min(...allScores) - 3));
    const maxS = Math.min(100, Math.ceil(Math.max(...allScores) + 2));
    const span = Math.max(4, maxS - minS);
    const colors = ['#facc15', '#22d3ee', '#fb923c', '#c084fc'];

    const gridLines = [0.25, 0.5, 0.75].map(f => {
      const y = (padY + f * (h - padY * 2)).toFixed(1);
      return `<line x1="${padLeft}" y1="${y}" x2="${plotRight}" y2="${y}" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>`;
    }).join('');

    const series = contenders.map((c, ci) => {
      const pts = snaps.map((s, si) => {
        const val = s.scores?.[c.id] ?? c.score;
        const x = padLeft + (si / Math.max(1, snaps.length - 1)) * (plotRight - padLeft);
        const y = h - padY - ((val - minS) / span) * (h - padY * 2);
        return { x, y, val };
      });
      return { contender: c, ci, color: colors[ci], pts, last: pts[pts.length - 1] };
    });

    // Collision-free vertical label layout so #1..#4 never merge even on tight gaps (e.g. 59.8% vs 59.6%)
    const topBound = 11;
    const botBound = h - 7;
    const count = series.length;
    const minGap = count > 1 ? Math.min(17.5, (botBound - topBound) / (count - 1)) : 16;
    const ordered = [...series].sort((a, b) => (a.last.y - b.last.y) || (a.ci - b.ci));
    ordered.forEach((item, idx) => {
      const clamped = Math.max(topBound, Math.min(botBound, item.last.y + 3.5));
      item.labelY = idx === 0 ? clamped : Math.max(clamped, ordered[idx - 1].labelY + minGap);
    });
    if (ordered.length > 0 && ordered[ordered.length - 1].labelY > botBound) {
      ordered[ordered.length - 1].labelY = botBound;
      for (let i = ordered.length - 2; i >= 0; i--) {
        ordered[i].labelY = Math.min(ordered[i].labelY, ordered[i + 1].labelY - minGap);
      }
    }

    // Stagger overlapping endpoint circles horizontally so closely-clustered dots remain distinct
    const placedDots = [];
    series.forEach((item) => {
      let overlapCount = 0;
      for (const prev of placedDots) {
        if (Math.abs(prev.y - item.last.y) < 7) overlapCount++;
      }
      item.dotX = Math.max(padLeft + 6, item.last.x - overlapCount * 9);
      placedDots.push({ x: item.dotX, y: item.last.y });
    });

    const linesSvg = series.map(({ contender: c, ci, color, pts, last, labelY, dotX }) => {
      const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
      const labelMidY = labelY - 3.2;
      const elbowX = plotRight + 8;
      const leaderPath = `M ${last.x.toFixed(1)} ${last.y.toFixed(1)} L ${elbowX.toFixed(1)} ${labelMidY.toFixed(1)} L ${(labelX - 8).toFixed(1)} ${labelMidY.toFixed(1)}`;
      const shortName = esc(String(c.name || '').slice(0, 9));
      return `
        <path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-opacity="0.92"/>
        <path d="${leaderPath}" fill="none" stroke="${color}" stroke-width="1" stroke-opacity="0.55" stroke-dasharray="2 2"/>
        <circle cx="${dotX.toFixed(1)}" cy="${last.y.toFixed(1)}" r="3.4" fill="${color}" stroke="#090d1a" stroke-width="1.2"/>
        <circle cx="${(labelX - 5).toFixed(1)}" cy="${labelMidY.toFixed(1)}" r="2.6" fill="${color}"/>
        <text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" fill="${color}" font-size="10.2" font-weight="800" font-family="JetBrains Mono, monospace">#${ci + 1} ${shortName} ${Number(c.score || 0).toFixed(1)}%</text>
      `;
    }).join('');

    this.raceSvg.innerHTML = `
      ${gridLines}
      <text x="2" y="13" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">${maxS}%</text>
      <text x="2" y="${h - 4}" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">${minS}%</text>
      ${linesSvg}
    `;
  }

  updateTotals(vicTotal, xclTotal) {
    const elVic = document.getElementById('tot-val-victory');
    const elXcl = document.getElementById('tot-val-xcl');
    if (elVic) elVic.textContent = String(vicTotal ?? 0);
    if (elXcl) elXcl.textContent = String(xclTotal ?? 0);
  }
}

window.MergesChart = MergesChart;
