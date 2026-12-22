/**
 * Main Application Orchestrator — GTA6PC PORT (1000x Edition)
 * Real-time SSE Live Push + Tokenless Git + PortWatch VI + YouTube Live +
 * Discord Webhooks + Plain-English Impact Tags + All Builds Explorer + World Map
 */
function formatRelativeTime(isoStr) {
  if (!isoStr) return 'just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

function detectLocaleCountry() {
  const lang = navigator.language || 'en-US';
  const region = (lang.split('-')[1] || 'US').toUpperCase();
  const map = {
    US: { name: 'USA', flag: '🇺🇸' },
    GB: { name: 'UK', flag: '🇬🇧' },
    IN: { name: 'India', flag: '🇮🇳' },
    RU: { name: 'Russia', flag: '🇷🇺' },
    BR: { name: 'Brazil', flag: '🇧🇷' },
    DE: { name: 'Germany', flag: '🇩🇪' },
    FR: { name: 'France', flag: '🇫🇷' },
    CA: { name: 'Canada', flag: '🇨🇦' },
    AU: { name: 'Australia', flag: '🇦🇺' },
    PL: { name: 'Poland', flag: '🇵🇱' },
    LV: { name: 'Latvia', flag: '🇱🇻' },
    BG: { name: 'Bulgaria', flag: '🇧🇬' }
  };
  return { code: region, ...(map[region] || { name: region, flag: '🌐' }) };
}

function escapeText(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function animateMetricCounter(el, fromVal, toVal) {
  if (!el) return;
  if (!Number.isFinite(fromVal) || fromVal === toVal || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = toVal.toLocaleString();
    return;
  }
  const duration = 700;
  const startTs = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - startTs) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(fromVal + (toVal - fromVal) * eased).toLocaleString();
    if (p < 1) requestAnimationFrame(step);
    else el.textContent = toVal.toLocaleString();
  };
  requestAnimationFrame(step);
}

const WORLD_COORDS = {
  US: [72, 42], CA: [68, 28], BR: [98, 86], GB: [164, 30], FR: [170, 36],
  DE: [178, 34], PL: [188, 33], LV: [194, 27], BG: [195, 42], RU: [242, 28],
  IN: [248, 56], AU: [302, 92]
};

document.addEventListener('DOMContentLoaded', () => {
  const mergesChart = new window.MergesChart('chart-bars-wrap', 'chart-trend-svg', 'chart-race-svg');
  window.audioEngine = new window.AudioEngine();
  window.alertManager = new window.AlertManager();
  const leaderboard = new window.LeaderboardManager('competitor-cards-container');

  let lastCheckedAt = new Date().toISOString();
  let nextSyncAt = new Date(Date.now() + 30000).toISOString();
  let syncIntervalMs = 30000;
  let seenActivityIds = null;
  let currentConfig = {};
  let latestFullState = null;
  let prevWatching = null;
  let prevSubs = null;
  let spotlightList = [];
  let spotlightIdx = 0;
  let codePulseList = [];
  let codePulseIdx = 0;

  const params = new URLSearchParams(window.location.search);
  const isObs = params.get('obs') === 'true';
  const canvas = document.getElementById('stream-canvas');

  // Cycle full-screen atmospheric backdrop smoothly across all 7 GTA 6 photos
  (function startBackdropRotation() {
    const imgA = document.getElementById('poster-img-a');
    const imgB = document.getElementById('poster-img-b');
    const scenes = window.GTA6_SCENES || [];
    if (!imgA || !imgB || scenes.length < 2) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let sceneIdx = 0;
    let activeSlot = 0;
    imgA.style.objectPosition = scenes[0].pos;
    setInterval(() => {
      sceneIdx = (sceneIdx + 1) % scenes.length;
      const nextScene = scenes[sceneIdx];
      const nextImg = activeSlot === 0 ? imgB : imgA;
      const curImg = activeSlot === 0 ? imgA : imgB;
      const preloader = new Image();
      preloader.onload = () => {
        nextImg.src = nextScene.src;
        nextImg.style.objectPosition = nextScene.pos;
        nextImg.classList.add('is-active');
        curImg.classList.remove('is-active');
        activeSlot = 1 - activeSlot;
      };
      preloader.src = nextScene.src;
    }, 28000);
  })();

  if (isObs) {
    document.body.classList.add('obs-mode');
    const scaleObs = () => {
      if (!canvas) return;
      const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
      const offsetX = Math.max(0, (window.innerWidth - 1920 * scale) / 2);
      const offsetY = Math.max(0, (window.innerHeight - 1080 * scale) / 2);
      canvas.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
    };
    window.addEventListener('resize', scaleObs);
    scaleObs();
  }

  // Theme cycling (Vice Neon / Lucia Cyber / Stealth Dark)
  const THEMES = [
    { key: 'neon', label: '🎨 Neon' },
    { key: 'lucia', label: '🎨 Lucia' },
    { key: 'stealth', label: '🎨 Stealth' }
  ];
  let themeIdx = Math.max(0, THEMES.findIndex(t => t.key === localStorage.getItem('gta6_theme')));
  const btnTheme = document.getElementById('btn-theme-cycle');
  function applyTheme(idx) {
    const t = THEMES[idx % THEMES.length];
    document.documentElement.setAttribute('data-theme', t.key);
    localStorage.setItem('gta6_theme', t.key);
    if (btnTheme) btnTheme.textContent = t.label;
  }
  applyTheme(themeIdx);
  btnTheme?.addEventListener('click', () => {
    themeIdx = (themeIdx + 1) % THEMES.length;
    applyTheme(themeIdx);
  });

  // Voice Anchor & Desktop Notification preferences
  const voiceSaved = localStorage.getItem('gta6_voice_alerts') === 'true';
  window.alertManager.setVoiceEnabled(voiceSaved);
  const notifySaved = localStorage.getItem('gta6_desktop_notify') === 'true' && 'Notification' in window && Notification.permission === 'granted';
  window.alertManager.setDesktopNotifyEnabled(notifySaved);
  const btnNotify = document.getElementById('btn-notify-toggle');
  const syncNotifyIcon = () => {
    if (!btnNotify) return;
    const on = window.alertManager.desktopNotifyEnabled;
    btnNotify.classList.toggle('active', on);
    btnNotify.title = on ? 'Desktop Alerts ON' : 'Enable Browser #1 Notifications';
  };
  syncNotifyIcon();
  btnNotify?.addEventListener('click', async () => {
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
    }
    const next = !window.alertManager.desktopNotifyEnabled;
    window.alertManager.setDesktopNotifyEnabled(next);
    localStorage.setItem('gta6_desktop_notify', String(next));
    syncNotifyIcon();
  });

  document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  });

  function triggerScanBeam() {
    const beam = document.getElementById('scan-beam-overlay');
    if (!beam) return;
    beam.classList.remove('active');
    void beam.offsetWidth;
    beam.classList.add('active');
  }

  const RADAR_CIRCUMFERENCE = 2 * Math.PI * 12;

  function tickClock() {
    const now = new Date();
    const nowMs = now.getTime();
    const elAgo = document.getElementById('sync-status-ago');
    const elUtc = document.getElementById('sync-status-utc');
    const elArc = document.getElementById('sync-radar-arc');
    const elSec = document.getElementById('sync-radar-sec');

    const elapsedSec = Math.max(0, Math.floor((nowMs - new Date(lastCheckedAt).getTime()) / 1000));
    if (elAgo) elAgo.textContent = `Checked ${elapsedSec}s ago`;

    let remMs = new Date(nextSyncAt).getTime() - nowMs;
    if (remMs < 0) remMs = syncIntervalMs - ((nowMs - new Date(lastCheckedAt).getTime()) % syncIntervalMs);
    const remSec = Math.max(0, Math.min(30, Math.ceil(remMs / 1000)));
    const progress = Math.max(0, Math.min(1, remMs / syncIntervalMs));

    if (elSec) elSec.textContent = String(remSec);
    if (elArc) {
      elArc.style.strokeDasharray = RADAR_CIRCUMFERENCE.toFixed(2);
      elArc.style.strokeDashoffset = (RADAR_CIRCUMFERENCE * (1 - progress)).toFixed(2);
    }

    if (elUtc) {
      const hh = String(now.getUTCHours()).padStart(2, '0');
      const mm = String(now.getUTCMinutes()).padStart(2, '0');
      const ss = String(now.getUTCSeconds()).padStart(2, '0');
      elUtc.textContent = `NEXT SCAN ${remSec}s · ${hh}:${mm}:${ss} UTC`;
    }
  }
  setInterval(tickClock, 1000);
  tickClock();

  function rotateSpotlight() {
    const el = document.getElementById('telemetry-spotlight-text');
    if (!el || spotlightList.length === 0) return;
    spotlightIdx = (spotlightIdx + 1) % spotlightList.length;
    el.classList.add('fading');
    setTimeout(() => {
      el.textContent = spotlightList[spotlightIdx] || '';
      el.classList.remove('fading');
    }, 180);
  }
  setInterval(rotateSpotlight, 7500);

  function renderCodePulseEntry() {
    const item = codePulseList[codePulseIdx];
    if (!item) return;
    const elRepo = document.getElementById('pulse-repo');
    const elSha = document.getElementById('pulse-sha');
    const elFile = document.getElementById('pulse-file');
    const elDiff = document.getElementById('pulse-diff');
    const topFile = item.files?.[0];
    if (elRepo) elRepo.textContent = item.repo || 'GIT';
    if (elSha) elSha.textContent = item.sha || 'HEAD';
    if (elFile) elFile.textContent = topFile ? `${topFile.path} — ${item.subject}` : (item.subject || 'commit');
    if (elDiff) {
      const add = topFile ? topFile.add : (item.totalAdd || 0);
      const del = topFile ? topFile.del : (item.totalDel || 0);
      elDiff.innerHTML = `<span class="add">+${add}</span> <span class="del">-${del}</span>`;
    }
  }

  setInterval(() => {
    if (codePulseList.length === 0) return;
    codePulseIdx = (codePulseIdx + 1) % codePulseList.length;
    renderCodePulseEntry();
  }, 4800);

  // Automatic 30-min Hourly Recap banner while streaming
  function triggerHourlyRecapAlert() {
    const r = latestFullState?.hourlyRecap;
    if (!r || !window.alertManager) return;
    window.alertManager.trigger({
      type: 'RECAP',
      repo: 'PORTWATCH',
      repoLabel: 'RACE RECAP',
      eyebrow: '30-MINUTE LIVE RACE SNAPSHOT',
      headline: 'RACE RECAP',
      bigNum: `${Number(r.leaderScore || 0).toFixed(1)}%`,
      title: `${r.leaderName} leads by ${r.gapToSecond}% · ${r.merges12hTotal} PRs merged in 12h`,
      author: r.fastestLabel || 'Live Git Sync',
      statPills: [
        { cls: 'pill-cyan', text: `⚡ ${r.mergesLast1h} MERGES THIS HR` },
        { cls: 'pill-gold', text: `👨‍💻 ${r.topContributorLabel}` }
      ],
      sourceNote: 'Live Telemetry Recap'
    });
  }
  setInterval(triggerHourlyRecapAlert, 30 * 60 * 1000);

  function applyConfig(cfg) {
    currentConfig = cfg || {};
    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el && val != null && val !== '') el.textContent = val;
    };
    setText('channel-name', cfg.channelName || 'GTA6PC PORT');
    setText('channel-sub', cfg.channelSub || 'GTA 6 PC PORT RACE · LIVE TRACKER 24/7');
    setText('wanted-label-text', cfg.wantedLabel || 'Wanted Level: Broke');
    setText('goal-pct-text', cfg.goalPctText || '3% of $150 Goal');
    setText('kofi-btn-text', cfg.supportLabel || 'Support at Ko-fi.com/gta6pcport');

    const kofiBtn = document.getElementById('kofi-btn');
    if (kofiBtn && cfg.supportUrl) {
      kofiBtn.href = cfg.supportUrl.startsWith('http') ? cfg.supportUrl : `https://${cfg.supportUrl}`;
    }

    const supportWrap = document.getElementById('support-wrapper');
    if (supportWrap) supportWrap.style.display = cfg.showSupport === false ? 'none' : 'flex';
    window.alertManager.setSoundEnabled(cfg.soundAlerts !== false);
  }

  function showDeltaSpark(elId, delta) {
    const el = document.getElementById(elId);
    if (!el || delta <= 0) return;
    el.textContent = `+${delta.toLocaleString()}`;
    el.classList.remove('active');
    void el.offsetWidth;
    el.classList.add('active');
  }

  function updateYoutubeMetrics(yt) {
    if (!yt) return;
    const watching = Number(yt.watching ?? 1);
    const subs = Number(yt.subs ?? 16);

    const watchTiers = [5, 10, 25, 50, 100, 200, 300, 500, 1000, 2500, 5000, 10000];
    const nextWatchGoal = watchTiers.find(t => t > watching) || Math.ceil((watching + 100) / 500) * 500;
    const watchPct = Math.min(100, Math.max(6, Math.round((watching / nextWatchGoal) * 100)));

    const subTiers = [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];
    const nextSubGoal = subTiers.find(t => t > subs) || Math.ceil((subs + 1000) / 5000) * 5000;
    const subsLeft = Math.max(0, nextSubGoal - subs);
    const subsPct = Math.min(100, Math.max(6, Math.round((subs / nextSubGoal) * 100)));

    const elW = document.getElementById('metric-watching');
    const elWG = document.getElementById('metric-watching-goal');
    const elWB = document.getElementById('metric-watching-bar');
    const elS = document.getElementById('metric-subs');
    const elSL = document.getElementById('metric-subs-label');
    const elSG = document.getElementById('metric-subs-goal');
    const elSB = document.getElementById('metric-subs-bar');
    const watchLink = document.getElementById('btn-watch-stream');

    if (watchLink && yt.url) {
      watchLink.href = yt.url;
      watchLink.textContent = yt.isLive && yt.channelName
        ? `🔴 Live · ${String(yt.channelName).slice(0, 12)}`
        : '🔴 Watch Live';
      watchLink.title = yt.title || 'Watch Live Stream on YouTube';
    }

    if (prevWatching !== null && watching !== prevWatching) {
      animateMetricCounter(elW, prevWatching, watching);
      showDeltaSpark('watching-delta-spark', watching - prevWatching);
    } else if (elW) {
      elW.textContent = watching.toLocaleString();
    }
    prevWatching = watching;
    if (elWG) elWG.textContent = `${yt.isLive ? '🔴 LIVE · ' : ''}GOAL ${nextWatchGoal.toLocaleString()}`;
    if (elWB) elWB.style.setProperty('--fill', `${watchPct}%`);

    if (prevSubs !== null && subs !== prevSubs) {
      animateMetricCounter(elS, prevSubs, subs);
      showDeltaSpark('subs-delta-spark', subs - prevSubs);
      if (subs > prevSubs && window.audioEngine) {
        window.audioEngine.playAlert('MERGED', currentConfig.soundAlerts !== false);
      }
    } else if (elS) {
      elS.textContent = subs.toLocaleString();
    }
    prevSubs = subs;
    if (elSL) elSL.textContent = `⚡ SUBS → ${nextSubGoal.toLocaleString()}`;
    if (elSG) elSG.textContent = `${subsLeft.toLocaleString()} TO GO`;
    if (elSB) elSB.style.setProperty('--fill', `${subsPct}%`);
  }

  function updateRaceTelemetryStrip(portwatch) {
    const top4 = portwatch?.top4 || [];
    if (top4.length < 2) return;
    const first = top4[0];
    const second = top4[1];

    const s1 = Number(first.score || 0);
    const s2 = Number(second.score || 0);
    const gap = Math.max(0, s1 - s2);
    const sum = s1 + s2;
    const leftPct = sum > 0 ? Math.min(72, Math.max(28, (s1 / sum) * 100)) : 50;
    const rightPct = 100 - leftPct;

    const elLN = document.getElementById('duel-left-name');
    const elLS = document.getElementById('duel-left-score');
    const elRN = document.getElementById('duel-right-name');
    const elRS = document.getElementById('duel-right-score');
    const elBL = document.getElementById('duel-bar-left');
    const elBR = document.getElementById('duel-bar-right');
    const elGap = document.getElementById('duel-gap-badge');

    if (elLN) elLN.textContent = first.name;
    if (elLS) elLS.textContent = `${s1.toFixed(1)}%`;
    if (elRN) elRN.textContent = second.name;
    if (elRS) elRS.textContent = `${s2.toFixed(1)}%`;
    if (elBL) elBL.style.inlineSize = `${leftPct.toFixed(1)}%`;
    if (elBR) elBR.style.inlineSize = `${rightPct.toFixed(1)}%`;
    if (elGap) {
      elGap.textContent = gap <= 2.5
        ? `NECK & NECK · ${gap.toFixed(1)}% GAP!`
        : `${gap.toFixed(1)}% GAP · CHASING #1`;
    }

    const gta = first.gta || {};
    const stages = [
      { label: 'LOADS', done: (gta.loads || 0) >= 1 },
      { label: 'BOOTS', done: (gta.boots || 0) >= 1 },
      { label: 'MENUS', done: (gta.menu || 0) >= 1 },
      { label: 'IN-GAME', done: (gta.world || 0) >= 1 },
      { label: 'LIGHTING', done: (gta.render || 0) >= 0.85 },
      { label: 'PLAYABLE', done: (gta.playable || 0) >= 1 }
    ];
    let assignedNext = false;
    const evoNodes = document.getElementById('evo-nodes');
    if (evoNodes) {
      const lastDoneIdx = stages.reduce((acc, st, i) => (st.done ? i : acc), -1);
      evoNodes.innerHTML = stages.map((st, idx) => {
        let cls = 'evo-node';
        if (st.done && idx === lastDoneIdx) cls += ' active';
        else if (st.done) cls += ' reached';
        else if (!assignedNext) {
          cls += ' next';
          assignedNext = true;
        }
        return `<span class="${cls}">${st.label}</span>`;
      }).join('');
    }
  }

  function updateSpotlightPool(telemetry, portwatch) {
    const next = [];
    if (portwatch?.top4?.[0]) {
      const l = portwatch.top4[0];
      next.push(`👑 #1 LEADER: ${l.name} (${l.score.toFixed(1)}% · ${l.reachedLabel})`);
    }
    if (portwatch?.labTotals?.testers) {
      next.push(`🧪 PORTWATCH LAB: ${portwatch.labTotals.testers.toLocaleString()} testers · ${portwatch.labTotals.reports.toLocaleString()} reports`);
    }
    if (telemetry?.fastestRepo?.label) next.push(`⚡ FASTEST 12H: ${telemetry.fastestRepo.label}`);
    if (telemetry?.topContributor?.label) next.push(`👨‍💻 TOP DEV RECENTLY: ${telemetry.topContributor.label}`);
    if (telemetry?.biggestDiff?.label) next.push(`🧬 BIGGEST DIFF: ${telemetry.biggestDiff.label}`);
    if (portwatch?.candidates?.[0]?.repo) {
      next.push(`🛰️ PORTWATCH SCOUT: spotted ${portwatch.candidates[0].repo}`);
    }
    if (portwatch?.changes?.[0]?.text) {
      next.push(`📌 PORTWATCH LOG: ${portwatch.changes[0].text}`);
    }
    if (portwatch?.dmcaCount > 0) {
      next.push(`⚠️ DMCA MONITOR: ${portwatch.dmcaCount} takedown event(s) logged`);
    }
    if (next.length > 0) {
      spotlightList = next;
      const el = document.getElementById('telemetry-spotlight-text');
      if (el && (!el.textContent || el.textContent.includes('syncing'))) {
        el.textContent = spotlightList[0];
      }
    }
  }

  function renderChatPoll(chatPoll) {
    const row = document.getElementById('poll-options-row');
    const meta = document.getElementById('poll-meta-text');
    if (!row || !chatPoll || !Array.isArray(chatPoll.options)) return;

    if (meta) {
      const topPred = chatPoll.topPredictors?.[0];
      if (chatPoll.recentVoter) {
        meta.textContent = `${chatPoll.totalVotes} VOTES · ${chatPoll.recentVoter.author} → ${chatPoll.recentVoter.pick}`;
      } else if (topPred) {
        meta.textContent = `${chatPoll.totalVotes} VOTES · 🏆 ${topPred.author}`;
      } else {
        meta.textContent = `${chatPoll.totalVotes} VOTES · CLICK OR !vote`;
      }
    }

    row.innerHTML = chatPoll.options.slice(0, 4).map((opt, idx) => `
      <button type="button" class="poll-chip rank-${idx + 1}" data-vote-id="${escapeText(opt.id)}" title="Vote for ${escapeText(opt.name)}">
        <span class="poll-chip-fill" style="inline-size: ${Math.max(4, opt.pct)}%;"></span>
        <span class="poll-chip-name">${escapeText(opt.name)}</span>
        <span class="poll-chip-pct">${opt.pct}%</span>
      </button>
    `).join('');

    row.querySelectorAll('.poll-chip').forEach(btn => {
      btn.addEventListener('click', async () => {
        const target = btn.getAttribute('data-vote-id');
        if (!target) return;
        try {
          const res = await fetch('/api/vote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target, author: 'Viewer' })
          });
          const data = await res.json();
          if (data.chatPoll) renderChatPoll(data.chatPoll);
        } catch (e) { /* ignore */ }
      });
    });
  }

  function renderActivity(activities) {
    const list = document.getElementById('activity-feed-list');
    if (!list || !Array.isArray(activities)) return;

    if (seenActivityIds === null) {
      seenActivityIds = new Set(activities.map(a => a.id));
    } else {
      const freshItems = activities.filter(a => !seenActivityIds.has(a.id));
      freshItems.forEach(item => seenActivityIds.add(item.id));
      if (freshItems.length > 0) {
        const top = freshItems[0];
        const actUpper = String(top.action || 'UPDATED').toUpperCase();
        let eyebrow = 'PR UPDATED';
        let headline = 'PR UPDATE';
        if (actUpper === 'MERGED') {
          eyebrow = 'PULL REQUEST MERGED';
          headline = 'MERGED!';
        } else if (actUpper === 'OPENED') {
          eyebrow = 'NEW PULL REQUEST';
          headline = 'NEW PR';
        } else if (actUpper === 'CLOSED') {
          eyebrow = 'PULL REQUEST CLOSED';
          headline = 'PR CLOSED';
        }
        window.alertManager.trigger({
          type: actUpper === 'MERGED' ? 'MERGED' : 'PR',
          repo: top.repo,
          repoLabel: top.repo === 'VICTORY' ? 'VIctory' : top.repo,
          eyebrow,
          headline,
          bigNum: `#${top.pr}`,
          title: top.title,
          author: top.author,
          githubUser: top.author,
          impactBadge: top.impactBadge || null,
          diffStats: top.diffStats || null,
          sourceNote: 'Live GitHub Sync'
        });
      }
    }

    list.innerHTML = activities.slice(0, 10).map(act => {
      const actionCls = String(act.action || 'UPDATED').toLowerCase();
      const repoCls = String(act.repo || 'XCL').toLowerCase();
      const impactHtml = act.impactBadge
        ? `<span class="act-impact-badge" title="${escapeText(act.impactText || '')}">${escapeText(act.impactBadge)}</span>`
        : '';
      return `
        <div class="activity-row">
          <div class="act-pills">
            <span class="act-action ${actionCls}">${escapeText(act.action || 'UPDATED')}</span>
            <span class="act-repo ${repoCls}">${escapeText(act.repo)}</span>
          </div>
          <div class="act-body">
            <div class="act-title">
              <span class="pr-num">#${escapeText(act.pr)}</span> ${escapeText(act.title)}
            </div>
            <div class="act-meta-row">
              <span class="act-meta">${escapeText(act.author)} · ${formatRelativeTime(act.timestamp)}</span>
              ${impactHtml}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderWorldMapDots(countries) {
    const dotsGroup = document.getElementById('world-map-dots');
    if (!dotsGroup || !Array.isArray(countries)) return;
    dotsGroup.innerHTML = countries.map(c => {
      const pt = WORLD_COORDS[String(c.code || '').toUpperCase()];
      if (!pt) return '';
      return `
        <circle class="map-pulse-ring" cx="${pt[0]}" cy="${pt[1]}" r="7" />
        <circle class="map-dot" cx="${pt[0]}" cy="${pt[1]}" r="3" />
      `;
    }).join('');
  }

  function renderCountries(viewers) {
    const grid = document.getElementById('countries-grid');
    const sub = document.getElementById('watching-from-sub');
    if (!grid || !viewers) return;

    if (sub) {
      sub.textContent = `${viewers.countriesCount || viewers.countries?.length || 12} COUNTRIES · ${viewers.totalViewers || 14} VIEWERS`;
    }
    const list = (viewers.countries || []).slice(0, 6);
    renderWorldMapDots(list);
    grid.innerHTML = list.map((c, idx) => `
      <div class="country-item">
        <span class="cname">${c.flag || '🌐'} ${idx + 1}. ${escapeText(c.name)}</span>
        <span class="cnt">${c.count}</span>
      </div>
    `).join('');
  }

  function renderTicker(portwatch, activities) {
    const track = document.getElementById('ticker-track');
    if (!track) return;

    const items = [];
    if (portwatch?.top4?.length) {
      const leader = portwatch.top4[0];
      if (Number(leader.score || 0) >= 99.95 || leader.reached === 'complete') {
        items.push(`🏆 MISSION PASSED: ${leader.name} HIT 100.0% COMPLETE ON PORTWATCH VI — GTA 6 WORKS ON PC!`);
      } else {
        items.push(`🏆 #1 LEADER: ${leader.name} at ${leader.score.toFixed(1)}% (${leader.reachedLabel})${leader.gta?.fps ? ` · ~${leader.gta.fps} FPS` : ''}`);
      }
    }
    if (Array.isArray(portwatch?.news)) {
      portwatch.news.slice(0, 4).forEach(n => {
        if (n.title) items.push(`BREAKING: ${n.title}`);
      });
    }
    if (Array.isArray(portwatch?.candidates) && portwatch.candidates[0]?.repo) {
      items.push(`🛰️ SCOUT: New candidate spotted (${portwatch.candidates[0].repo})`);
    }
    if (Array.isArray(activities)) {
      activities.slice(0, 4).forEach(a => {
        items.push(`${a.repo} #${a.pr} (${a.impactBadge || a.action}): ${a.title}`);
      });
    }
    items.push('🛡️ SAFETY NOTICE: No official GTA 6 PC build exists — open-source tracked repos only, avoid fake repacks');
    if (items.length === 0) items.push('Live from Git & portwatch-vi.xyz · Checked every 30s');

    const doubled = [...items, ...items];
    track.innerHTML = doubled.map(text => `
      <span class="ticker-item">
        <span class="ticker-diamond" aria-hidden="true">◆</span>
        <span>${escapeText(text)}</span>
      </span>
    `).join('');
  }

  const victoryCanvas = document.getElementById('victory-fx-canvas');
  const victoryBadge = document.getElementById('victory-hero-badge');
  const victoryFx = {
    active: false,
    previewUntil: 0,
    rafId: null,
    burstTimer: null,
    particles: [],
    lastTick: 0,
    spawnBurst(cx, cy) {
      const colors = ['#facc15', '#4ade80', '#22d3ee', '#ff2a85', '#ffffff'];
      const count = 34;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const spd = 2.2 + Math.random() * 5.2;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.2,
          color: colors[i % colors.length],
          size: 2.2 + Math.random() * 2.8,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.01
        });
      }
      if (this.particles.length > 160) this.particles.splice(0, this.particles.length - 160);
    },
    start(winnerName, isPreview = false) {
      if (victoryBadge) {
        victoryBadge.textContent = `🏆 MISSION PASSED · ${String(winnerName || 'GTA 6 PC').toUpperCase()} HIT 100.0% COMPLETE!`;
        victoryBadge.hidden = false;
      }
      document.body.classList.add('victory-mode');
      if (isPreview) this.previewUntil = Date.now() + 14000;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !victoryCanvas) return;

      const ctx = victoryCanvas.getContext('2d');
      if (!ctx) return;
      const resize = () => {
        victoryCanvas.width = isObs ? 1920 : window.innerWidth;
        victoryCanvas.height = isObs ? 1080 : window.innerHeight;
      };
      resize();
      if (!this.active) {
        this.active = true;
        this.spawnBurst(victoryCanvas.width * 0.28, victoryCanvas.height * 0.28);
        this.spawnBurst(victoryCanvas.width * 0.72, victoryCanvas.height * 0.26);
        this.burstTimer = setInterval(() => {
          if (!this.active) return;
          if (this.previewUntil > 0 && Date.now() > this.previewUntil) {
            this.stop();
            return;
          }
          this.spawnBurst(
            victoryCanvas.width * (0.18 + Math.random() * 0.64),
            victoryCanvas.height * (0.18 + Math.random() * 0.36)
          );
        }, 1450);

        const step = (ts) => {
          if (!this.active) return;
          if (ts - this.lastTick >= 28) {
            this.lastTick = ts;
            ctx.clearRect(0, 0, victoryCanvas.width, victoryCanvas.height);
            for (let i = this.particles.length - 1; i >= 0; i--) {
              const p = this.particles[i];
              p.x += p.vx;
              p.y += p.vy;
              p.vy += 0.085;
              p.vx *= 0.985;
              p.alpha -= p.decay;
              if (p.alpha <= 0) {
                this.particles.splice(i, 1);
                continue;
              }
              ctx.globalAlpha = p.alpha;
              ctx.fillStyle = p.color;
              ctx.fillRect(p.x, p.y, p.size, p.size * 1.4);
            }
            ctx.globalAlpha = 1;
          }
          this.rafId = requestAnimationFrame(step);
        };
        this.rafId = requestAnimationFrame(step);
      }
    },
    stop() {
      this.active = false;
      this.previewUntil = 0;
      if (this.burstTimer) { clearInterval(this.burstTimer); this.burstTimer = null; }
      if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
      this.particles = [];
      if (victoryCanvas) {
        const ctx = victoryCanvas.getContext('2d');
        ctx?.clearRect(0, 0, victoryCanvas.width, victoryCanvas.height);
      }
      document.body.classList.remove('victory-mode');
      if (victoryBadge) victoryBadge.hidden = true;
    }
  };

  function triggerVictoryAlert(winner) {
    const name = winner?.name || 'PORTWATCH CONTENDER';
    victoryFx.start(name, false);
    if (window.alertManager) {
      window.alertManager.trigger({
        type: 'VICTORY',
        repo: 'PORTWATCH',
        repoLabel: name,
        eyebrow: '🏆 HISTORIC MILESTONE · GTA 6 100% PLAYABLE ON PC',
        headline: 'MISSION PASSED!',
        bigNum: '100.0%',
        title: winner?.summary || `${name} just hit 100.0% Playable / Complete on PortWatch VI!`,
        author: 'PortWatch VI',
        githubUser: winner?.repo ? winner.repo.split('/')[0] : '',
        statPills: [
          { cls: 'pill-gold', text: '🏆 100% COMPLETE' },
          { cls: 'pill-green', text: winner?.gta?.fps ? `~${winner.gta.fps} FPS` : 'PLAYABLE' },
          { cls: 'pill-cyan', text: 'MISSION PASSED' }
        ],
        sourceNote: 'portwatch-vi.xyz'
      });
    }
  }

  function evaluateVictoryState(portwatch) {
    const list = portwatch?.allRanked || portwatch?.top4 || [];
    const winner = list.find(e => Number(e.score || 0) >= 99.95 || e.reached === 'complete');
    if (winner) {
      victoryFx.previewUntil = 0;
      victoryFx.start(winner.name, false);
      const celebrated = new Set(JSON.parse(localStorage.getItem('gta6_celebrated_100_v1') || '[]'));
      if (!celebrated.has(winner.id)) {
        celebrated.add(winner.id);
        localStorage.setItem('gta6_celebrated_100_v1', JSON.stringify([...celebrated]));
        triggerVictoryAlert(winner);
      }
    } else if (victoryFx.active && victoryFx.previewUntil === 0) {
      victoryFx.stop();
    }
  }

  function applyLiveState(state) {
    if (!state) return;
    latestFullState = state;
    const syncedFresh = state.checkedAt && state.checkedAt !== lastCheckedAt;
    if (state.checkedAt) lastCheckedAt = state.checkedAt;
    if (state.nextSyncAt) nextSyncAt = state.nextSyncAt;
    if (state.syncIntervalMs) syncIntervalMs = state.syncIntervalMs;
    if (syncedFresh) triggerScanBeam();

    if (state.config) applyConfig(state.config);
    if (state.merges12h || state.history) {
      mergesChart.update(state.merges12h, state.history || [], state.portwatch?.top4 || []);
    }
    if (state.portwatch) {
      leaderboard.update(state.portwatch, state.repos || {}, state.reposBySlug || {});
      updateRaceTelemetryStrip(state.portwatch);
      evaluateVictoryState(state.portwatch);
    }
    if (state.activities) renderActivity(state.activities);
    if (Array.isArray(state.codePulse) && state.codePulse.length > 0) {
      codePulseList = state.codePulse;
      if (codePulseIdx >= codePulseList.length) codePulseIdx = 0;
      renderCodePulseEntry();
    }
    if (state.telemetry || state.portwatch) updateSpotlightPool(state.telemetry, state.portwatch);
    if (state.chatPoll) renderChatPoll(state.chatPoll);
    if (state.youtube) updateYoutubeMetrics(state.youtube);
    if (state.viewers) renderCountries(state.viewers);
    renderTicker(state.portwatch, state.activities);
  }

  async function fetchLiveState() {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) return;
      const state = await res.json();
      applyLiveState(state);
    } catch (e) {
      console.warn('Sync poll failed:', e.message);
    }
  }

  let autoPilotEnabled = localStorage.getItem('gta6_autopilot') !== 'false';
  let lastManualChartClick = 0;
  document.querySelectorAll('.chart-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      lastManualChartClick = Date.now();
    });
  });
  setInterval(() => {
    if (!isObs && localStorage.getItem('gta6_autopilot') !== 'true') return;
    if (!autoPilotEnabled) return;
    if (Date.now() - lastManualChartClick < 60000) return;
    const nextMode = mergesChart.mode === 'merges' ? 'race' : 'merges';
    const targetBtn = document.querySelector(`.chart-tab-btn[data-chart-mode="${nextMode}"]`);
    targetBtn?.click();
    lastManualChartClick = 0;
  }, 45000);

  function handleRemoteCommand(cmd) {
    if (!cmd || !cmd.action) return;
    if (cmd.action === 'chartMode') {
      const btn = document.querySelector(`.chart-tab-btn[data-chart-mode="${cmd.mode}"]`);
      btn?.click();
    } else if (cmd.action === 'cycleTheme') {
      themeIdx = (themeIdx + 1) % THEMES.length;
      applyTheme(themeIdx);
    } else if (cmd.action === 'setTheme') {
      const found = THEMES.findIndex(t => t.key === cmd.theme);
      if (found >= 0) {
        themeIdx = found;
        applyTheme(themeIdx);
      }
    } else if (cmd.action === 'setAutoPilot') {
      autoPilotEnabled = Boolean(cmd.enabled);
      localStorage.setItem('gta6_autopilot', String(autoPilotEnabled));
    } else if (cmd.action === 'audioCommand' && window.audioEngine) {
      if (cmd.command === 'playPause') window.audioEngine.togglePlay();
      else if (cmd.command === 'next') window.audioEngine.nextTrack();
      else if (cmd.command === 'mute') window.audioEngine.toggleMute();
    } else if (cmd.action === 'triggerAlert' && window.alertManager && cmd.alert) {
      window.alertManager.trigger(cmd.alert);
    } else if (cmd.action === 'testVictory') {
      const leader = latestFullState?.portwatch?.top4?.[0] || { name: 'GTA6PC PORT', gta: { fps: 60 } };
      triggerVictoryAlert({ ...leader, score: 100 });
      victoryFx.start(leader.name, true);
    } else if (cmd.action === 'reloadScreens') {
      window.location.reload();
    }
  }

  // Instant Real-Time Push (SSE) + Polling Fallback
  let sseConnected = false;
  if (window.EventSource) {
    try {
      const evtSrc = new EventSource('/api/stream');
      evtSrc.addEventListener('state', (ev) => {
        sseConnected = true;
        try {
          applyLiveState(JSON.parse(ev.data));
        } catch (e) { /* ignore parse */ }
      });
      evtSrc.addEventListener('remote', (ev) => {
        try {
          handleRemoteCommand(JSON.parse(ev.data));
        } catch (e) { /* ignore parse */ }
      });
      evtSrc.onerror = () => {
        sseConnected = false;
      };
    } catch (e) { /* fallback to polling */ }
  }
  fetchLiveState();
  setInterval(() => {
    if (!sseConnected) fetchLiveState();
  }, 10000);

  let sid = sessionStorage.getItem('tracker_session_id');
  if (!sid) {
    sid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem('tracker_session_id', sid);
  }
  fetch('/api/viewer-ping', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: sid, ...detectLocaleCountry() })
  }).then(r => r.json()).then(renderCountries).catch(() => {});

  // ==========================================================================
  // Interactive All Builds & Compare Modal (Web Mode)
  // ==========================================================================
  const buildsDialog = document.getElementById('builds-dialog');
  const buildsBody = document.getElementById('builds-modal-body');
  let activeBuildsFilter = 'all';

  function renderBuildsModal() {
    if (!buildsBody || !latestFullState?.portwatch) return;
    const allRanked = latestFullState.portwatch.allRanked || [];
    const nuked = latestFullState.portwatch.nuked || [];

    if (activeBuildsFilter === 'compare') {
      const a = allRanked[0];
      const b = allRanked[1] || allRanked[0];
      const renderOpt = (selId, chosenId) => `
        <select class="cmp-select" id="${selId}">
          ${allRanked.map(e => `<option value="${escapeText(e.id)}" ${e.id === chosenId ? 'selected' : ''}>${escapeText(e.name)} (${e.score.toFixed(1)}%)</option>`).join('')}
        </select>
      `;
      const renderCol = (eff) => {
        if (!eff) return '';
        const g = eff.gta || {};
        return `
          <div class="cmp-card">
            <div class="cmp-head"><strong>${escapeText(eff.name)}</strong><span>${eff.score.toFixed(1)}%</span></div>
            <div class="cmp-row"><span>Stage</span><b>${escapeText(eff.reachedLabel)}</b></div>
            <div class="cmp-row"><span>Build Type</span><b>${eff.isPrivate ? 'Private' : 'Public Git'}</b></div>
            <div class="cmp-row"><span>Render %</span><b>${Math.round((g.render || 0) * 100)}%</b></div>
            <div class="cmp-row"><span>FPS</span><b>${g.fps ? `~${g.fps} FPS` : '—'}</b></div>
            <div class="cmp-row"><span>Stars</span><b>${eff.stats?.stars ? eff.stats.stars.toLocaleString() : '—'}</b></div>
            <div class="cmp-summary">${escapeText(eff.summary || eff.byline || '')}</div>
          </div>
        `;
      };
      buildsBody.innerHTML = `
        <div class="cmp-controls">${renderOpt('cmp-left', a?.id)}${renderOpt('cmp-right', b?.id)}</div>
        <div class="compare-grid" id="compare-grid-cards">${renderCol(a)}${renderCol(b)}</div>
      `;
      const updateCmp = () => {
        const lId = document.getElementById('cmp-left')?.value;
        const rId = document.getElementById('cmp-right')?.value;
        const leftE = allRanked.find(e => e.id === lId);
        const rightE = allRanked.find(e => e.id === rId);
        const grid = document.getElementById('compare-grid-cards');
        if (grid) grid.innerHTML = `${renderCol(leftE)}${renderCol(rightE)}`;
      };
      document.getElementById('cmp-left')?.addEventListener('change', updateCmp);
      document.getElementById('cmp-right')?.addEventListener('change', updateCmp);
      return;
    }

    if (activeBuildsFilter === 'nuked') {
      buildsBody.innerHTML = nuked.length === 0
        ? '<p class="field-hint">No offline/DMCA entries recorded.</p>'
        : `<div class="builds-list">${nuked.map(e => `
            <div class="build-item nuked">
              <div class="build-item-top">
                <strong>${escapeText(e.name)}</strong>
                <span class="type-badge private">TAKEN OFFLINE · ${escapeText(e.nuked?.at || '')}</span>
              </div>
              <div class="build-item-sub">${escapeText(e.nuked?.note || '')}</div>
            </div>
          `).join('')}</div>`;
      return;
    }

    const filtered = allRanked.filter(e => {
      if (activeBuildsFilter === 'public') return !e.isPrivate;
      if (activeBuildsFilter === 'private') return e.isPrivate;
      return true;
    });
    buildsBody.innerHTML = `<div class="builds-list">${filtered.map((e, i) => {
      const thumb = leaderboard.getCardImage(e, i, new Set());
      return `
      <div class="build-item" data-detail-id="${escapeText(e.id)}" style="cursor:pointer;">
        <div class="build-item-top">
          <div class="build-item-left">
            <img src="${escapeText(thumb)}" alt="" class="build-thumb" loading="lazy">
            <span><strong>#${i + 1} ${escapeText(e.name)}</strong> <small>(${escapeText(e.reachedLabel)})</small></span>
          </div>
          <span class="build-score-pill">${e.score.toFixed(1)}%</span>
        </div>
        <div class="build-item-sub">${escapeText(e.summary || e.byline || '')}</div>
      </div>
    `;
    }).join('')}</div>`;
  }

  const detailDialog = document.getElementById('detail-dialog');
  const detailTitle = document.getElementById('detail-dialog-title');
  const detailBody = document.getElementById('detail-dialog-body');
  document.getElementById('detail-close-x')?.addEventListener('click', () => detailDialog?.close());

  function openDetailModal(effortId) {
    if (!detailDialog || !detailBody || !latestFullState?.portwatch) return;
    const allRanked = latestFullState.portwatch.allRanked || [];
    const idx = allRanked.findIndex(e => e.id === effortId);
    const effort = allRanked[idx];
    if (!effort) return;
    const gta = effort.gta || {};
    const gitMetrics = leaderboard.getRepoMetrics(effort, latestFullState.repos || {}, latestFullState.reposBySlug || {});
    const photo = leaderboard.getCardImage(effort, Math.max(0, idx), new Set());
    if (detailTitle) detailTitle.textContent = `#${idx + 1} ${effort.name} · ${effort.score.toFixed(1)}% PortWatch VI`;
    const hlHtml = (effort.highlights || []).map(h => `<div>▸ ${escapeText(h)}</div>`).join('');
    const blkHtml = (effort.blockers || []).map(b => `<div style="color:#fda4af;">⚠ ${escapeText(b)}</div>`).join('');
    const repoLink = effort.repo
      ? `<a href="https://github.com/${escapeText(effort.repo)}" target="_blank" rel="noopener noreferrer" style="color:var(--neon-cyan);">github.com/${escapeText(effort.repo)} ↗</a>`
      : `<span>${escapeText(effort.byline || 'Private Build')}</span>`;

    const proofLink = effort.proof?.url
      ? `<a href="${escapeText(effort.proof.url)}" target="_blank" rel="noopener noreferrer" class="quick-pill-btn" style="text-decoration:none; width:fit-content;">▶ ${escapeText(effort.proof.label || 'Watch Proof')} ↗</a>`
      : '';

    detailBody.innerHTML = `
      <div class="detail-hero">
        <img src="${escapeText(photo)}" alt="">
        <div class="detail-hero-scrim"></div>
        <div class="detail-hero-info">
          <div>
            <div class="detail-hero-title">${escapeText(effort.name)}</div>
            <div style="font-size:12px;">${repoLink}</div>
          </div>
          <span class="build-score-pill" style="font-size:18px;">${effort.score.toFixed(1)}%</span>
        </div>
      </div>
      <div class="detail-metrics-grid">
        <div class="detail-metric-box"><strong>${escapeText(effort.reachedLabel)}</strong><span>Milestone</span></div>
        <div class="detail-metric-box"><strong>${gta.fps ? `~${gta.fps} FPS` : '—'}</strong><span>Frame Rate</span></div>
        <div class="detail-metric-box"><strong>${Math.round((gta.render || 0) * 100)}%</strong><span>Render Quality</span></div>
        <div class="detail-metric-box"><strong>${gitMetrics ? gitMetrics.stars.toLocaleString() : 'Private'}</strong><span>GitHub Stars</span></div>
      </div>
      <div class="detail-section-box">
        ${effort.approach ? `<div><strong>Approach:</strong> ${escapeText(effort.approach)}</div>` : ''}
        ${effort.labMeta?.testers ? `<div><strong>PortWatch Lab:</strong> ${effort.labMeta.testers} testers (${effort.labMeta.reports} reports · ${effort.labMeta.withEvidence} logs${effort.labMeta.vramGb ? ` · ${effort.labMeta.vramGb} GB VRAM / ${effort.labMeta.ramGb || '?'} GB RAM` : ''})</div>` : ''}
        <div><strong>Status:</strong> ${escapeText(effort.summary || effort.byline || 'Active development')}</div>
        ${proofLink}
        ${hlHtml}
        ${blkHtml}
      </div>
    `;
    detailDialog.showModal();
  }

  document.getElementById('competitor-cards-container')?.addEventListener('click', (ev) => {
    if (isObs || ev.target.closest('a')) return;
    const card = ev.target.closest('[data-effort-id]');
    if (card) openDetailModal(card.getAttribute('data-effort-id'));
  });
  buildsBody?.addEventListener('click', (ev) => {
    const row = ev.target.closest('[data-detail-id]');
    if (row) openDetailModal(row.getAttribute('data-detail-id'));
  });

  document.getElementById('btn-all-builds')?.addEventListener('click', () => {
    if (!buildsDialog) return;
    renderBuildsModal();
    buildsDialog.showModal();
  });
  document.getElementById('builds-close-x')?.addEventListener('click', () => buildsDialog?.close());
  document.querySelectorAll('.builds-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeBuildsFilter = btn.getAttribute('data-filter') || 'all';
      document.querySelectorAll('.builds-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
      renderBuildsModal();
    });
  });

  // ==========================================================================
  // Settings Modal (Admin Password Protected Actions)
  // ==========================================================================
  const dialog = document.getElementById('settings-dialog');
  const gearBtn = document.getElementById('settings-gear-btn');
  const pillWatching = document.getElementById('pill-watching-btn');
  const pillSubs = document.getElementById('pill-subs-btn');
  const closeX = document.getElementById('modal-close-x');
  const closeBtn = document.getElementById('modal-close-btn');
  const saveBtn = document.getElementById('modal-save-btn');

  const inputYt = document.getElementById('setting-youtube-url');
  const ytHint = document.getElementById('youtube-status-hint');
  const inputDiscord = document.getElementById('setting-discord-webhook');
  const discordHint = document.getElementById('discord-status-hint');
  const inputName = document.getElementById('setting-channel-name');
  const inputSub = document.getElementById('setting-channel-sub');
  const inputSupLabel = document.getElementById('setting-support-label');
  const inputSupUrl = document.getElementById('setting-support-url');
  const inputWanted = document.getElementById('setting-wanted-label');
  const inputGoal = document.getElementById('setting-goal-pct');
  const chkSupport = document.getElementById('setting-show-support');
  const chkSound = document.getElementById('setting-sound-alerts');
  const chkVoice = document.getElementById('setting-voice-alerts');
  const inputAdminPass = document.getElementById('setting-admin-password');
  const authStatus = document.getElementById('settings-auth-status');

  function getAdminPass() {
    const typed = inputAdminPass?.value || '';
    if (typed) return typed;
    return sessionStorage.getItem('gta6_admin_pass') || '';
  }

  function setAuthMessage(msg, isError = false) {
    if (!authStatus) return;
    authStatus.textContent = msg || '';
    authStatus.className = isError ? 'auth-status-msg error' : 'auth-status-msg ok';
  }

  function openSettings(focusYoutube = false) {
    if (!dialog) return;
    if (inputYt) inputYt.value = currentConfig.youtubeUrl || '';
    if (inputDiscord) {
      inputDiscord.value = '';
      inputDiscord.placeholder = currentConfig.hasDiscordWebhook
        ? 'Webhook saved on server (paste new URL to replace)'
        : 'https://discord.com/api/webhooks/...';
    }
    if (inputName) inputName.value = currentConfig.channelName || 'GTA6PC PORT';
    if (inputSub) inputSub.value = currentConfig.channelSub || 'GTA 6 PC PORT RACE · LIVE TRACKER 24/7';
    if (inputSupLabel) inputSupLabel.value = currentConfig.supportLabel || 'Support at Ko-fi.com/gta6pcport';
    if (inputSupUrl) inputSupUrl.value = currentConfig.supportUrl || 'https://ko-fi.com/gta6pcport';
    if (inputWanted) inputWanted.value = currentConfig.wantedLabel || 'Wanted Level: Broke';
    if (inputGoal) inputGoal.value = currentConfig.goalPctText || '3% of $150 Goal';
    if (chkSupport) chkSupport.checked = currentConfig.showSupport !== false;
    if (chkSound) chkSound.checked = currentConfig.soundAlerts !== false;
    if (chkVoice) chkVoice.checked = localStorage.getItem('gta6_voice_alerts') === 'true';
    if (inputAdminPass) inputAdminPass.value = sessionStorage.getItem('gta6_admin_pass') || '';
    setAuthMessage('');
    dialog.showModal();
    if (focusYoutube && inputYt) inputYt.focus();
  }

  gearBtn?.addEventListener('click', () => openSettings(false));
  pillWatching?.addEventListener('click', () => openSettings(true));
  pillSubs?.addEventListener('click', () => openSettings(true));
  closeX?.addEventListener('click', () => dialog.close());
  closeBtn?.addEventListener('click', () => dialog.close());

  document.getElementById('btn-test-youtube')?.addEventListener('click', async () => {
    const url = inputYt?.value.trim() || '';
    if (!url) {
      if (ytHint) ytHint.textContent = 'Please paste a YouTube Live URL first.';
      return;
    }
    const pass = getAdminPass();
    if (!pass) {
      setAuthMessage('Enter Admin Password below to connect a YouTube stream.', true);
      inputAdminPass?.focus();
      return;
    }
    if (ytHint) ytHint.textContent = 'Connecting to YouTube live stream...';
    setAuthMessage('');
    try {
      const res = await fetch(`/api/youtube?url=${encodeURIComponent(url)}`, {
        headers: { 'X-Admin-Password': pass }
      });
      const yt = await res.json();
      if (res.status === 401) {
        sessionStorage.removeItem('gta6_admin_pass');
        setAuthMessage(yt.error || 'Incorrect admin password.', true);
        if (ytHint) ytHint.textContent = 'Authorization failed.';
        return;
      }
      if (yt.error) throw new Error(yt.error);
      sessionStorage.setItem('gta6_admin_pass', pass);
      updateYoutubeMetrics(yt);
      setAuthMessage('YouTube Live connected.', false);
      if (ytHint) {
        ytHint.textContent = `Connected to "${yt.channelName}" · ${yt.watching?.toLocaleString()} watching · ${yt.subs?.toLocaleString()} subs`;
      }
    } catch (err) {
      if (ytHint) ytHint.textContent = `YouTube check failed: ${err.message}`;
    }
  });

  document.getElementById('btn-test-discord')?.addEventListener('click', async () => {
    const pass = getAdminPass();
    if (!pass) {
      setAuthMessage('Enter Admin Password below to test Discord webhook.', true);
      inputAdminPass?.focus();
      return;
    }
    try {
      const typedHook = inputDiscord?.value.trim();
      if (typedHook) {
        await fetch('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Admin-Password': pass },
          body: JSON.stringify({ discordWebhookUrl: typedHook })
        });
      }
      const res = await fetch('/api/test-webhook', {
        method: 'POST',
        headers: { 'X-Admin-Password': pass }
      });
      const data = await res.json();
      if (res.status === 401) {
        setAuthMessage('Incorrect admin password.', true);
        return;
      }
      if (data.error) throw new Error(data.error);
      if (discordHint) discordHint.textContent = 'Test alert sent to Discord!';
      setAuthMessage('Discord webhook verified.', false);
    } catch (err) {
      if (discordHint) discordHint.textContent = `Webhook test failed: ${err.message}`;
    }
  });

  saveBtn?.addEventListener('click', async () => {
    const voiceChecked = chkVoice ? chkVoice.checked : false;
    localStorage.setItem('gta6_voice_alerts', String(voiceChecked));
    window.alertManager.setVoiceEnabled(voiceChecked);

    const pass = getAdminPass();
    if (!pass) {
      setAuthMessage('Enter Admin Password to save server settings.', true);
      inputAdminPass?.focus();
      return;
    }
    const payload = {
      youtubeUrl: inputYt?.value.trim() || '',
      channelName: inputName?.value.trim() || 'GTA6PC PORT',
      channelSub: inputSub?.value.trim() || 'GTA 6 PC PORT RACE · LIVE TRACKER 24/7',
      supportLabel: inputSupLabel?.value.trim() || 'Support at Ko-fi.com/gta6pcport',
      supportUrl: inputSupUrl?.value.trim() || 'https://ko-fi.com/gta6pcport',
      wantedLabel: inputWanted?.value.trim() || 'Wanted Level: Broke',
      goalPctText: inputGoal?.value.trim() || '3% of $150 Goal',
      showSupport: chkSupport ? chkSupport.checked : true,
      soundAlerts: chkSound ? chkSound.checked : true
    };
    const typedHook = inputDiscord?.value.trim();
    if (typedHook) payload.discordWebhookUrl = typedHook;

    const res = await fetch('/api/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Password': pass
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.status === 401) {
      sessionStorage.removeItem('gta6_admin_pass');
      setAuthMessage(data.error || 'Incorrect admin password.', true);
      inputAdminPass?.focus();
      return;
    }
    sessionStorage.setItem('gta6_admin_pass', pass);
    if (data.config) applyConfig(data.config);
    if (data.youtube) updateYoutubeMetrics(data.youtube);
    dialog.close();
    fetchLiveState();
  });

  const btnForceSync = document.getElementById('btn-force-sync');
  btnForceSync?.addEventListener('click', async () => {
    const pass = getAdminPass();
    if (!pass) {
      setAuthMessage('Enter Admin Password to trigger manual sync.', true);
      inputAdminPass?.focus();
      return;
    }
    btnForceSync.textContent = '⏳ Syncing...';
    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'X-Admin-Password': pass }
    });
    if (res.status === 401) {
      sessionStorage.removeItem('gta6_admin_pass');
      setAuthMessage('Incorrect admin password.', true);
      btnForceSync.textContent = '🔄 Sync Now';
      return;
    }
    sessionStorage.setItem('gta6_admin_pass', pass);
    setAuthMessage('Live sync triggered.', false);
    await fetchLiveState();
    btnForceSync.textContent = '✓ Synced!';
    setTimeout(() => { btnForceSync.textContent = '🔄 Sync Now'; }, 2000);
  });

  document.getElementById('btn-test-pr')?.addEventListener('click', () => {
    dialog.close();
    window.alertManager.trigger({
      type: 'PR',
      repo: 'XCL',
      repoLabel: 'XCL',
      eyebrow: 'NEW PULL REQUEST',
      headline: 'NEW PR',
      bigNum: '#1988',
      title: 'D3D12.X: clear BlendEnable on integer render targets',
      author: 'emirduran707',
      githubUser: 'emirduran707',
      impactBadge: '🎨 GRAPHICS',
      diffStats: { additions: 109, deletions: 4, files: 2 },
      sourceNote: 'Live GitHub Sync'
    });
  });

  document.getElementById('btn-test-merged')?.addEventListener('click', () => {
    dialog.close();
    window.alertManager.trigger({
      type: 'MERGED',
      repo: 'VICTORY',
      repoLabel: 'VIctory',
      eyebrow: 'PULL REQUEST MERGED',
      headline: 'MERGED!',
      bigNum: '#928',
      title: 'GPU: GetDeviceRemovedReason reports host adapter fault info',
      author: 'neonbyte1',
      githubUser: 'neonbyte1',
      impactBadge: '💥 CRASH FIX',
      diffStats: { additions: 42, deletions: 7, files: 1 },
      sourceNote: 'Live GitHub Sync'
    });
  });

  document.getElementById('btn-test-leader')?.addEventListener('click', () => {
    dialog.close();
    const l = latestFullState?.portwatch?.top4?.[0] || {
      name: 'Belobug',
      score: 77.4,
      summary: 'Belobug leads PortWatch VI rankings!',
      gta: { render: 0.85, fps: 3 }
    };
    window.alertManager.trigger({
      type: 'LEADER',
      repo: 'PORTWATCH',
      repoLabel: l.name,
      eyebrow: 'NEW #1 LEADER ON PORTWATCH VI',
      headline: 'NEW #1!',
      bigNum: `${Number(l.score || 0).toFixed(1)}%`,
      title: l.summary || l.byline || `${l.name} takes 1st place on PortWatch VI!`,
      author: 'PortWatch VI',
      statPills: [
        { cls: 'pill-gold', text: '👑 RANK #1' },
        { cls: 'pill-cyan', text: `${Math.round((l.gta?.render || 0) * 100)}% RENDER` },
        ...(l.gta?.fps ? [{ cls: 'pill-green', text: `~${l.gta.fps} FPS` }] : [])
      ],
      sourceNote: 'portwatch-vi.xyz'
    });
  });

  document.getElementById('btn-test-newcomer')?.addEventListener('click', () => {
    dialog.close();
    window.alertManager.trigger({
      type: 'NEWCOMER',
      repo: 'VICTORY',
      repoLabel: 'VIctory',
      eyebrow: 'NEW CONTENDER ENTERS TOP 4',
      headline: 'NEW ENTRY!',
      bigNum: '40.0%',
      title: 'VIctory (Marvisak/VIctory) climbs into the Top 4 PortWatch VI rankings',
      author: 'Marvisak',
      githubUser: 'Marvisak',
      statPills: [
        { cls: 'pill-cyan', text: '🏆 RANK #4' },
        { cls: 'pill-gold', text: 'IN THE WORLD' }
      ],
      sourceNote: 'portwatch-vi.xyz'
    });
  });

  document.getElementById('btn-test-victory')?.addEventListener('click', () => {
    dialog.close();
    const leader = latestFullState?.portwatch?.top4?.[0] || { name: 'GTA6PC PORT', gta: { fps: 60 } };
    triggerVictoryAlert({ ...leader, score: 100 });
    victoryFx.start(leader.name, true);
  });

  document.getElementById('btn-test-recap')?.addEventListener('click', () => {
    dialog.close();
    triggerHourlyRecapAlert();
  });

  document.getElementById('btn-copy-obs')?.addEventListener('click', async () => {
    const url = `${window.location.origin}/?obs=true`;
    try { await navigator.clipboard.writeText(url); } catch (e) { prompt('OBS URL:', url); }
  });

  document.getElementById('btn-open-obs')?.addEventListener('click', () => {
    window.open(`${window.location.origin}/?obs=true`, '_blank');
  });

  window.addEventListener('keydown', (e) => {
    if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    if ((e.key === 's' || e.key === 'S') && !dialog.open) openSettings(false);
    else if ((e.key === 'f' || e.key === 'F')) {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    }
  });
});
