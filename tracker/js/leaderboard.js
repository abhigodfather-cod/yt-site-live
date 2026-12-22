/**
 * Dynamic Top-4 PortWatch VI Contender Grid (No Rockstar Card)
 * Includes Futuristic SVG Orbital Score Gauges, Rolling Odometer Numbers,
 * Delta Sparks, and HUD Reticle Cards.
 */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function animateOdometerValue(el, fromVal, toVal, formatter) {
  if (!el) return;
  const start = Number.isFinite(fromVal) ? fromVal : toVal;
  const end = Number.isFinite(toVal) ? toVal : start;
  if (start === end || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = formatter(end);
    return;
  }
  const duration = 680;
  const startTs = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - startTs) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    const current = start + (end - start) * eased;
    el.textContent = formatter(current);
    if (p < 1) requestAnimationFrame(step);
    else el.textContent = formatter(end);
  };
  requestAnimationFrame(step);
}

const GTA6_SCENES = [
  { src: 'images/gta6-poster.webp', pos: '50% 14%' },
  { src: 'images/cards/card-4.webp', pos: '52% 16%' },
  { src: 'images/cards/card-2.webp', pos: '48% 20%' },
  { src: 'images/cards/card-3.webp', pos: '58% 18%' },
  { src: 'images/cards/card-5.webp', pos: '50% 15%' },
  { src: 'images/cards/card-6.webp', pos: '50% 18%' },
  { src: 'images/cards/card-1.webp', pos: '42% 24%' }
];
window.GTA6_SCENES = GTA6_SCENES;

class LeaderboardManager {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.prevLeaderId = null;
    this.knownContenders = null;
    this.knownAllIds = null;
    this.knownScoutRepos = null;
    this.prevMetricsMap = {};
    this.prevRenderSig = null;
    this.photoTick = 0;
    this.startBannerRotation();
  }

  startBannerRotation() {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    setInterval(() => {
      this.photoTick = (this.photoTick + 1) % 2;
      if (!this.container) return;
      this.container.querySelectorAll('.card-hero-banner').forEach((banner) => {
        const imgs = banner.querySelectorAll('.card-hero-img');
        if (imgs.length < 2) return;
        imgs[0].classList.toggle('is-active', this.photoTick === 0);
        imgs[1].classList.toggle('is-active', this.photoTick === 1);
      });
    }, 20000);
  }

  update(portwatchData, reposData = {}, reposBySlug = {}) {
    if (!portwatchData || !Array.isArray(portwatchData.top4) || portwatchData.top4.length === 0) return;

    const top4 = portwatchData.top4.slice(0, 4);
    const allRanked = Array.isArray(portwatchData.allRanked) ? portwatchData.allRanked : top4;
    const candidates = Array.isArray(portwatchData.candidates) ? portwatchData.candidates : [];

    if (this.knownContenders === null) {
      const stored = localStorage.getItem('gta6_seen_contenders_v2');
      this.knownContenders = new Set(stored ? JSON.parse(stored) : top4.map(e => e.id));
      localStorage.setItem('gta6_seen_contenders_v2', JSON.stringify([...this.knownContenders]));

      const storedAll = localStorage.getItem('gta6_seen_all_efforts_v1');
      this.knownAllIds = new Set(storedAll ? JSON.parse(storedAll) : allRanked.map(e => e.id));
      localStorage.setItem('gta6_seen_all_efforts_v1', JSON.stringify([...this.knownAllIds]));

      const storedScout = localStorage.getItem('gta6_seen_scout_v1');
      this.knownScoutRepos = new Set(storedScout ? JSON.parse(storedScout) : candidates.map(c => c.repo).filter(Boolean));
      localStorage.setItem('gta6_seen_scout_v1', JSON.stringify([...this.knownScoutRepos]));

      const storedLeader = localStorage.getItem('gta6_prev_leader_v2');
      this.prevLeaderId = storedLeader || top4[0].id;
    }

    const top4Newcomers = [];
    const newcomerIds = new Set();
    top4.forEach((effort, idx) => {
      if (!this.knownContenders.has(effort.id)) {
        top4Newcomers.push({ effort, rank: idx + 1 });
        newcomerIds.add(effort.id);
        this.knownContenders.add(effort.id);
      }
      this.knownAllIds.add(effort.id);
    });
    if (top4Newcomers.length > 0) {
      localStorage.setItem('gta6_seen_contenders_v2', JSON.stringify([...this.knownContenders]));
    }

    const boardNewcomers = [];
    allRanked.forEach((effort, idx) => {
      if (!this.knownAllIds.has(effort.id)) {
        this.knownAllIds.add(effort.id);
        if (!newcomerIds.has(effort.id)) {
          boardNewcomers.push({ effort, rank: idx + 1 });
        }
      }
    });
    if (top4Newcomers.length > 0 || boardNewcomers.length > 0) {
      localStorage.setItem('gta6_seen_all_efforts_v1', JSON.stringify([...this.knownAllIds]));
    }

    const scoutNewcomers = [];
    candidates.forEach(c => {
      if (c?.repo && !this.knownScoutRepos.has(c.repo)) {
        this.knownScoutRepos.add(c.repo);
        scoutNewcomers.push(c);
      }
    });
    if (scoutNewcomers.length > 0) {
      localStorage.setItem('gta6_seen_scout_v1', JSON.stringify([...this.knownScoutRepos]));
    }

    const leader = top4[0];
    const leaderChanged = this.prevLeaderId !== null && this.prevLeaderId !== leader.id;
    this.prevLeaderId = leader.id;
    localStorage.setItem('gta6_prev_leader_v2', leader.id);

    this.renderCards(top4, reposData, reposBySlug, newcomerIds);

    if (window.alertManager) {
      for (const { effort, rank } of top4Newcomers) {
        window.alertManager.trigger({
          type: 'NEWCOMER',
          repo: effort.id,
          repoLabel: effort.name,
          eyebrow: `NEW CONTENDER ENTERS TOP 4 · RANK #${rank}`,
          headline: 'NEW ENTRY!',
          bigNum: `${effort.score.toFixed(1)}%`,
          title: effort.summary || effort.byline || `${effort.name} climbs into the Top 4 PortWatch VI rankings!`,
          author: 'PortWatch VI',
          githubUser: effort.repo ? effort.repo.split('/')[0] : '',
          statPills: [
            { cls: 'pill-cyan', text: `🏆 RANK #${rank}` },
            { cls: 'pill-gold', text: effort.reachedLabel.toUpperCase() },
            ...(effort.gta?.fps ? [{ cls: 'pill-green', text: `~${effort.gta.fps} FPS` }] : [])
          ],
          sourceNote: 'portwatch-vi.xyz'
        });
      }

      for (const { effort, rank } of boardNewcomers) {
        window.alertManager.trigger({
          type: 'NEWCOMER',
          repo: effort.id,
          repoLabel: effort.name,
          eyebrow: `NEW BUILD ADDED TO PORTWATCH · RANK #${rank}`,
          headline: 'NEW BUILD!',
          bigNum: `${effort.score.toFixed(1)}%`,
          title: effort.summary || effort.byline || `${effort.name} added to live PortWatch VI tracker!`,
          author: effort.repo ? effort.repo.split('/')[0] : 'PortWatch VI',
          githubUser: effort.repo ? effort.repo.split('/')[0] : '',
          statPills: [
            { cls: 'pill-cyan', text: `🆕 RANK #${rank}` },
            { cls: 'pill-gold', text: effort.reachedLabel.toUpperCase() },
            ...(effort.repo ? [{ cls: 'pill-green', text: effort.repo }] : [])
          ],
          sourceNote: 'portwatch-vi.xyz'
        });
      }

      for (const c of scoutNewcomers) {
        window.alertManager.trigger({
          type: 'NEWCOMER',
          repo: 'SCOUT',
          repoLabel: c.name || c.repo,
          eyebrow: 'NEW GIT PORT REPO DISCOVERED',
          headline: 'NEW REPO!',
          bigNum: `★ ${Number(c.stars || 0).toLocaleString()}`,
          title: c.description || `${c.repo} spotted on GitHub by PortWatch Scout`,
          author: c.repo ? c.repo.split('/')[0] : 'GitHub',
          githubUser: c.repo ? c.repo.split('/')[0] : '',
          impactBadge: '🛰️ PORTWATCH SCOUT',
          statPills: [
            ...(c.language ? [{ cls: 'pill-cyan', text: c.language.toUpperCase() }] : []),
            ...(c.substance ? [{ cls: 'pill-gold', text: `SCORE ${c.substance}` }] : [])
          ],
          sourceNote: c.repo
        });
      }

      if (leaderChanged && !newcomerIds.has(leader.id)) {
        window.alertManager.trigger({
          type: 'LEADER',
          repo: leader.id,
          repoLabel: leader.name,
          eyebrow: 'NEW #1 LEADER ON PORTWATCH VI',
          headline: 'NEW #1!',
          bigNum: `${leader.score.toFixed(1)}%`,
          title: leader.summary || leader.byline || `${leader.name} takes 1st place on PortWatch VI!`,
          author: 'PortWatch VI',
          githubUser: leader.repo ? leader.repo.split('/')[0] : '',
          statPills: [
            { cls: 'pill-gold', text: '👑 RANK #1' },
            { cls: 'pill-cyan', text: `${Math.round((leader.gta?.render || 0) * 100)}% RENDER` },
            ...(leader.gta?.fps ? [{ cls: 'pill-green', text: `~${leader.gta.fps} FPS` }] : [])
          ],
          sourceNote: 'portwatch-vi.xyz'
        });
      }
    }
  }

  getRepoMetrics(effort, reposData, reposBySlug = {}) {
    if (!effort.repo) return null;
    const slugLower = effort.repo.toLowerCase();
    let repoInfo = reposBySlug[slugLower] || null;
    if (!repoInfo) {
      if (slugLower.includes('marvisak/victory')) repoInfo = reposData.victory;
      else if (slugLower.includes('xcl-dev/xcl')) repoInfo = reposData.xcl;
      else if (slugLower.includes('fxceless/victory-fork')) repoInfo = reposData.fork;
    }

    return {
      stars: repoInfo?.stars || effort.stats?.stars || 0,
      starsDelta: repoInfo?.starsHourDelta ?? 0,
      openPrs: repoInfo?.openPrs ?? effort.stats?.openIssues ?? 0,
      mergedToday: repoInfo?.mergedToday ?? 0,
      allPrs: repoInfo?.allPrs ?? 0,
      commits12h: repoInfo?.commits12h ?? 0,
      shaderPct: repoInfo?.shaderPct ?? null,
      shaderDetail: repoInfo?.shaderDetail ?? null,
      statusText: repoInfo?.statusText || effort.summary || ''
    };
  }

  renderChecklistItem(label, val) {
    let cls = 'pending';
    let icon = '';
    if (val >= 1) {
      cls = 'done';
      icon = '✓';
    } else if (val > 0) {
      cls = 'partial';
      icon = '';
    }
    return `
      <div class="check-item ${cls}">
        <span class="check-icon" aria-hidden="true">${icon}</span>
        <span>${escapeHtml(label)}</span>
      </div>
    `;
  }

  getCardGallery(effort, rankIdx, usedImages = new Set()) {
    const presetPairs = {
      'eikkapine-s-amd-victory-build': ['images/cards/card-4.webp', 'images/cards/card-6.webp'],
      'whiplash-nvidia': ['images/cards/card-2.webp', 'images/cards/card-3.webp'],
      'foxhound': ['images/cards/card-5.webp', 'images/gta6-poster.webp'],
      'victory-nvidia': ['images/cards/card-1.webp', 'images/cards/card-4.webp'],
      'whiplash-amd': ['images/cards/card-6.webp', 'images/cards/card-5.webp'],
      'slaktarnvi': ['images/cards/card-3.webp', 'images/cards/card-1.webp'],
      'gta6-engine': ['images/gta6-poster.webp', 'images/cards/card-2.webp'],
      'nvictory': ['images/cards/card-2.webp', 'images/cards/card-5.webp'],
      'cgbj': ['images/cards/card-1.webp', 'images/cards/card-5.webp'],
      'notnozy': ['images/cards/card-4.webp', 'images/cards/card-2.webp'],
      'darkworldhm': ['images/cards/card-2.webp', 'images/cards/card-6.webp'],
      'doomsday': ['images/cards/card-3.webp', 'images/gta6-poster.webp'],
      'avatarmanz': ['images/cards/card-5.webp', 'images/cards/card-3.webp'],
      'dexnom': ['images/cards/card-6.webp', 'images/cards/card-4.webp'],
      'kelvaroq': ['images/gta6-poster.webp', 'images/cards/card-1.webp'],
      'belobug': ['images/cards/card-6.webp', 'images/cards/card-2.webp'],
      'zettrox': ['images/cards/card-3.webp', 'images/gta6-poster.webp'],
      'suri': ['images/cards/card-2.webp', 'images/cards/card-6.webp'],
      'victory-gta6': ['images/cards/card-4.webp', 'images/cards/card-1.webp'],
      'vitoriabr': ['images/cards/card-5.webp', 'images/cards/card-4.webp'],
      'omonkey': ['images/cards/card-6.webp', 'images/cards/card-2.webp'],
      'marvis': ['images/gta6-poster.webp', 'images/cards/card-3.webp'],
      'xcl': ['images/cards/card-6.webp', 'images/cards/card-1.webp']
    };
    const pool = GTA6_SCENES.map(s => s.src);
    const pair = presetPairs[effort?.id] || [pool[rankIdx % pool.length], pool[(rankIdx + 3) % pool.length]];
    let primary = pair[0];
    if (usedImages.has(primary)) {
      primary = pool.find(img => !usedImages.has(img)) || primary;
    }
    usedImages.add(primary);
    const secondary = (pair[1] && pair[1] !== primary)
      ? pair[1]
      : (pool.find(img => img !== primary) || primary);
    const posOf = src => GTA6_SCENES.find(s => s.src === src)?.pos || 'center 20%';
    return {
      primary,
      secondary,
      primaryPos: posOf(primary),
      secondaryPos: posOf(secondary)
    };
  }

  getCardImage(effort, rankIdx, usedImages) {
    return this.getCardGallery(effort, rankIdx, usedImages).primary;
  }

  renderScoreGaugeSvg(score, rank) {
    const clamped = Math.min(100, Math.max(0, Number(score) || 0));
    const r = 17;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - clamped / 100);
    const strokeColors = ['#facc15', '#22d3ee', '#fb923c', '#818cf8'];
    const stroke = strokeColors[rank - 1] || '#22d3ee';
    return `
      <div class="score-gauge-badge" title="${clamped.toFixed(1)}% PortWatch VI Score">
        <svg class="score-ring-svg" viewBox="0 0 42 42" aria-hidden="true">
          <circle class="score-ring-bg" cx="21" cy="21" r="${r}" />
          <circle class="score-ring-fg" cx="21" cy="21" r="${r}"
            stroke="${stroke}"
            stroke-dasharray="${circ.toFixed(1)}"
            stroke-dashoffset="${offset.toFixed(1)}" />
        </svg>
        <span class="score-ring-val">${clamped.toFixed(1)}<small>%</small></span>
      </div>
    `;
  }

  renderCards(top4, reposData, reposBySlug = {}, newcomerIds = new Set()) {
    if (!this.container) return;
    const isNewId = id => newcomerIds instanceof Set ? newcomerIds.has(id) : id === newcomerIds;
    const renderSig = JSON.stringify(top4.map(e => {
      const gm = this.getRepoMetrics(e, reposData, reposBySlug);
      return [
        e.id, e.score, e.reachedLabel, e.rankDelta, e.scoreDelta,
        e.labMeta?.testers, e.gta?.fps, e.gta?.render,
        gm?.stars, gm?.starsDelta, gm?.openPrs, gm?.mergedToday, gm?.allPrs, gm?.commits12h, gm?.shaderPct,
        e.summary, e.highlights?.length, e.blockers?.length, isNewId(e.id)
      ];
    }));
    if (this.prevRenderSig === renderSig) return;
    this.prevRenderSig = renderSig;

    const placeLabels = ['1ST PLACE', '2ND PLACE', '3RD PLACE', '4TH PLACE'];
    const usedImages = new Set();
    const pendingOdometers = [];
    const nextMetricsMap = {};

    this.container.innerHTML = top4.map((effort, idx) => {
      const rank = idx + 1;
      const gta = effort.gta || {};
      const gitMetrics = this.getRepoMetrics(effort, reposData, reposBySlug);
      const isNewcomer = isNewId(effort.id);
      const gallery = this.getCardGallery(effort, idx, usedImages);
      const showSec = this.photoTick === 1;
      const prevM = this.prevMetricsMap[effort.id];

      const currentSnap = {
        score: effort.score,
        stars: gitMetrics?.stars || 0,
        openPrs: gitMetrics?.openPrs || 0,
        mergedToday: gitMetrics?.mergedToday || 0,
        allPrs: gitMetrics?.allPrs || 0
      };
      nextMetricsMap[effort.id] = currentSnap;

      const scoreChanged = prevM && currentSnap.score > prevM.score;
      const statsBumped = prevM && (
        currentSnap.stars > prevM.stars ||
        currentSnap.mergedToday > prevM.mergedToday ||
        currentSnap.allPrs > prevM.allPrs ||
        scoreChanged
      );

      if (prevM) {
        if (currentSnap.stars !== prevM.stars) {
          pendingOdometers.push({ id: effort.id, key: 'stars', from: prevM.stars, to: currentSnap.stars, fmt: n => `★ ${Math.round(n).toLocaleString()}` });
        }
        if (currentSnap.openPrs !== prevM.openPrs) {
          pendingOdometers.push({ id: effort.id, key: 'openPrs', from: prevM.openPrs, to: currentSnap.openPrs, fmt: n => Math.round(n).toLocaleString() });
        }
        if (currentSnap.mergedToday !== prevM.mergedToday) {
          pendingOdometers.push({ id: effort.id, key: 'mergedToday', from: prevM.mergedToday, to: currentSnap.mergedToday, fmt: n => Math.round(n).toLocaleString() });
        }
        if (currentSnap.allPrs !== prevM.allPrs) {
          pendingOdometers.push({ id: effort.id, key: 'allPrs', from: prevM.allPrs, to: currentSnap.allPrs, fmt: n => Math.round(n).toLocaleString() });
        }
      }

      const stageBadgeText = `${effort.score.toFixed(1)}% · ${effort.reachedLabel.toUpperCase()}`;

      let typeBadgeHtml = '<span class="type-badge private">PRIVATE BUILD</span>';
      if (isNewcomer) {
        typeBadgeHtml = '<span class="type-badge newcomer">NEW ENTRY</span>';
      } else if (!effort.isPrivate) {
        typeBadgeHtml = '<span class="type-badge public">PUBLIC GIT</span>';
      }

      const subLineHtml = effort.repo
        ? `<a href="https://github.com/${escapeHtml(effort.repo)}" target="_blank" rel="noopener noreferrer">github.com/${escapeHtml(effort.repo)}</a>`
        : escapeHtml(effort.byline || 'Private build · code not public');

      const sourceLine = effort.evidence
        ? `via PortWatch VI · ${effort.evidence}`
        : `via PortWatch VI · ${effort.verification || 'tracked'}`;

      let statsBlockHtml = '';
      if (gitMetrics && !effort.isPrivate) {
        const hasPrs = gitMetrics.allPrs > 0 || gitMetrics.openPrs > 0;
        const box1Label = 'OPEN PRS';
        const box1Val = gitMetrics.openPrs.toLocaleString();
        const box2Label = hasPrs ? 'MERGED TODAY' : 'COMMITS 12H';
        const box2Val = (hasPrs ? gitMetrics.mergedToday : gitMetrics.commits12h).toLocaleString();
        const box3Label = hasPrs ? 'ALL PRS' : 'COMMITS 12H';
        const box3Val = (hasPrs ? gitMetrics.allPrs : gitMetrics.commits12h).toLocaleString();
        const starsDeltaNum = prevM ? currentSnap.stars - prevM.stars : 0;

        statsBlockHtml = `
          <div class="stars-row">
            <span class="stars-count" data-odo="${escapeHtml(effort.id)}:stars">★ ${gitMetrics.stars.toLocaleString()}</span>
            <span class="stars-change">+${gitMetrics.starsDelta.toLocaleString()} in last hr</span>
            ${starsDeltaNum > 0 ? `<span class="delta-spark-chip">+${starsDeltaNum}</span>` : ''}
            ${gta.fps ? `<span class="fps-inline-pill">~${gta.fps} FPS</span>` : ''}
          </div>
          <div class="pr-stats-grid">
            <div class="pr-stat-box">
              <div class="num" data-odo="${escapeHtml(effort.id)}:openPrs">${box1Val}</div>
              <div class="lbl">${box1Label}</div>
            </div>
            <div class="pr-stat-box">
              <div class="num" data-odo="${escapeHtml(effort.id)}:mergedToday">${box2Val}</div>
              <div class="lbl">${box2Label}</div>
            </div>
            <div class="pr-stat-box">
              <div class="num" data-odo="${escapeHtml(effort.id)}:allPrs">${box3Val}</div>
              <div class="lbl">${box3Label}</div>
            </div>
          </div>
        `;
      } else {
        const fpsText = gta.fps ? `~${gta.fps}` : '—';
        const renderPct = Math.round((gta.render || 0) * 100);
        const tagText = rank === 1 ? 'IN-GAME #1' : (effort.playable ? 'IN-GAME' : effort.reachedLabel.toUpperCase());
        const fpsLabel = effort.labMeta?.testers
          ? `FPS · ${effort.labMeta.testers} TESTERS (${String(effort.labMeta.rt || 'off').toUpperCase()})`
          : 'FPS (LIVE STREAM)';
        statsBlockHtml = `
          <div class="fps-highlight-box">
            <div class="fps-huge">
              <span class="fps-val">${fpsText}</span>
              <span class="fps-unit">${escapeHtml(fpsLabel)}</span>
            </div>
            <div class="fps-badges-col">
              <span class="in-game-tag">${escapeHtml(tagText)}</span>
              <span class="render-sub-tag">${renderPct}% RENDER</span>
            </div>
          </div>
        `;
      }

      const renderStep = gta.render >= 0.5 ? 1 : (gta.render > 0 ? 0.5 : 0);
      const checklistHtml = `
        <div class="checklist-container">
          ${this.renderChecklistItem('Loads', gta.loads || 0)}
          ${this.renderChecklistItem('Boots', gta.boots || 0)}
          ${this.renderChecklistItem('Menus', gta.menu || 0)}
          ${this.renderChecklistItem('In the world', gta.world || 0)}
          ${this.renderChecklistItem('Playable', gta.playable || 0)}
          ${this.renderChecklistItem('Lighting & RT', renderStep)}
        </div>
      `;

      const hlList = (effort.highlights || []).slice(0, 2);
      const highlightsHtml = hlList.length > 0 ? `
        <div class="card-highlights">
          ${hlList.map(h => `
            <div class="card-hl-item">
              <span class="card-hl-dot" aria-hidden="true">▸</span>
              <span>${escapeHtml(h)}</span>
            </div>
          `).join('')}
        </div>
      ` : '';

      const barTitle = gitMetrics?.shaderPct != null ? 'Shaders / RT translated' : 'PortWatch readiness';
      const barPct = gitMetrics?.shaderPct != null ? gitMetrics.shaderPct : effort.score;
      const barCaption = gitMetrics?.shaderDetail
        ? `= ${gitMetrics.shaderDetail}`
        : `= ${Math.round((gta.render || 0) * 100)}% render · ${gta.fps ? `~${gta.fps} FPS` : 'tracking'}`;

      const statusText = effort.summary || gitMetrics?.statusText || effort.byline || 'Active development tracked via PortWatch VI.';

      const rankDeltaHtml = effort.rankDelta > 0
        ? `<span class="rank-delta-badge up" title="Climbed ${effort.rankDelta} rank(s) in 24h">▲${effort.rankDelta}</span>`
        : effort.rankDelta < 0
        ? `<span class="rank-delta-badge down" title="Dropped ${Math.abs(effort.rankDelta)} rank(s) in 24h">▼${Math.abs(effort.rankDelta)}</span>`
        : '';
      const scoreDeltaHtml = effort.scoreDelta > 0
        ? `<span class="score-delta-chip">+${effort.scoreDelta.toFixed(1)}%</span>`
        : '';

      const allHighlights = Array.isArray(effort.highlights) ? effort.highlights : [];
      const allBlockers = Array.isArray(effort.blockers) ? effort.blockers : [];
      const extraHighlights = allHighlights.slice(2);
      const statusEntriesHtml = `
        <div class="status-entry"><strong>Status:</strong> ${escapeHtml(statusText)}</div>
        ${extraHighlights.map(h => `<div class="status-entry status-hl">▸ ${escapeHtml(h)}</div>`).join('')}
        ${allBlockers.map(b => `<div class="status-entry status-blocker">⚠ ${escapeHtml(b)}</div>`).join('')}
      `;

      return `
        <article class="competitor-card rank-${rank}-card ${statsBumped ? 'card-updated-flash' : ''}" data-effort-id="${escapeHtml(effort.id)}">
          <span class="hud-corner tl" aria-hidden="true"></span>
          <span class="hud-corner tr" aria-hidden="true"></span>
          <span class="hud-corner bl" aria-hidden="true"></span>
          <span class="hud-corner br" aria-hidden="true"></span>

          <div class="card-hero-banner">
            <img src="${escapeHtml(gallery.primary)}" alt="" class="card-hero-img ${showSec ? '' : 'is-active'} banner-pan-${idx % 4}" style="object-position: ${escapeHtml(gallery.primaryPos)};" loading="eager">
            <img src="${escapeHtml(gallery.secondary)}" alt="" class="card-hero-img ${showSec ? 'is-active' : ''} banner-pan-${(idx + 2) % 4}" style="object-position: ${escapeHtml(gallery.secondaryPos)};" loading="eager">
            <div class="card-hero-fade"></div>
            <div class="card-top-header">
              <span class="rank-pill">
                <span class="rank-circle">${rank}</span>
                <span>${placeLabels[idx] || `${rank}TH PLACE`}</span>
                ${rankDeltaHtml}
              </span>
              <div class="stage-ring-group">
                ${scoreDeltaHtml}
                <span class="stage-pill">${escapeHtml(effort.reachedLabel.toUpperCase())}</span>
                ${this.renderScoreGaugeSvg(effort.score, rank)}
              </div>
            </div>
          </div>

          <div class="competitor-title-row">
            <h3 class="competitor-title">${escapeHtml(effort.name)}</h3>
            ${typeBadgeHtml}
          </div>

          <div class="competitor-sub">${subLineHtml}</div>
          <div class="competitor-source">${escapeHtml(sourceLine)}</div>

          ${statsBlockHtml}
          ${checklistHtml}
          ${highlightsHtml}

          <div class="progress-block">
            <div class="progress-header">
              <span>${escapeHtml(barTitle)}</span>
              <span>${Number(barPct).toFixed(1)}%</span>
            </div>
            <div class="progress-bar-bg">
              <div class="progress-bar-fill" style="inline-size: ${Math.min(100, Math.max(0, barPct))}%;"></div>
            </div>
            <div class="progress-caption">${escapeHtml(barCaption)}</div>
          </div>

          <div class="card-footer-status" title="Hover to pause scroll">
            <div class="status-scroll-track">
              <div class="status-scroll-pass">${statusEntriesHtml}</div>
              <div class="status-scroll-pass status-scroll-clone" aria-hidden="true">${statusEntriesHtml}</div>
            </div>
          </div>
        </article>
      `;
    }).join('');

    this.prevMetricsMap = nextMetricsMap;

    for (const odo of pendingOdometers) {
      const target = this.container.querySelector(`[data-odo="${CSS.escape(`${odo.id}:${odo.key}`)}"]`);
      if (target) animateOdometerValue(target, odo.from, odo.to, odo.fmt);
    }
  }
}

window.LeaderboardManager = LeaderboardManager;
