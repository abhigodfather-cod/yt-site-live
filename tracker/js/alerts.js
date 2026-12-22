/**
 * Wopo-Style Light Frosted Glass Broadcast Alert Manager
 * Supports NEW PR, MERGED!, NEW #1!, NEW ENTRY!, and HOURLY RECAP
 * + Optional Voice News Anchor (SpeechSynthesis) & Desktop Notifications
 */
function sanitizeText(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class AlertManager {
  constructor() {
    this.queue = [];
    this.isShowing = false;
    this.hideTimer = null;
    this.soundEnabled = true;
    this.voiceEnabled = false;
    this.desktopNotifyEnabled = false;

    this.overlay = document.getElementById('wopo-alert-overlay');
    this.repoPill = document.getElementById('wopo-repo-pill');
    this.eyebrowText = document.getElementById('wopo-eyebrow-text');
    this.giantHeadline = document.getElementById('wopo-giant-headline');
    this.bigNum = document.getElementById('wopo-big-num');
    this.detailTitle = document.getElementById('wopo-detail-title');
    this.authorAvatar = document.getElementById('wopo-author-avatar');
    this.authorName = document.getElementById('wopo-author-name');
    this.statsGroup = document.getElementById('wopo-stats-group');
    this.sourceHandle = document.getElementById('wopo-source-handle');
    this.progressFill = document.getElementById('wopo-progress-fill');
    this.dismissBtn = document.getElementById('wopo-dismiss-btn');

    if (this.dismissBtn) {
      this.dismissBtn.addEventListener('click', () => this.dismiss());
    }
  }

  setSoundEnabled(flag) {
    this.soundEnabled = Boolean(flag);
  }

  setVoiceEnabled(flag) {
    this.voiceEnabled = Boolean(flag);
  }

  setDesktopNotifyEnabled(flag) {
    this.desktopNotifyEnabled = Boolean(flag);
  }

  speakAlert(alert) {
    if (!this.voiceEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const line = alert.type === 'VICTORY'
        ? `Mission passed! Historic moment! ${alert.repoLabel} just hit one hundred percent playable GTA 6 on PC!`
        : alert.type === 'LEADER'
        ? `Breaking! ${alert.repoLabel} just took number one at ${alert.bigNum}.`
        : alert.type === 'NEWCOMER'
        ? `New contender alert! ${alert.repoLabel} entered the Top 4 at ${alert.bigNum}.`
        : alert.type === 'RECAP'
        ? `Hourly race recap. ${alert.title}`
        : `${alert.repoLabel} ${alert.headline}. ${alert.title}`;
      const utter = new SpeechSynthesisUtterance(line);
      utter.rate = 1.04;
      utter.pitch = 0.96;
      window.speechSynthesis.speak(utter);
    } catch (e) { /* ignore speech error */ }
  }

  notifyDesktop(alert) {
    if (!this.desktopNotifyEnabled || !('Notification' in window)) return;
    if (Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
    try {
      new Notification(`${alert.repoLabel || 'GTA6PC PORT'} · ${alert.headline}`, {
        body: `${alert.bigNum || ''} ${alert.title || ''}`.trim(),
        icon: 'images/gta6pc-avatar.svg'
      });
    } catch (e) { /* ignore notification error */ }
  }

  trigger(alert) {
    const isPriority = alert.type === 'VICTORY' || alert.type === 'NEWCOMER' || alert.type === 'LEADER';
    if (!this.isShowing) {
      this.queue.push(alert);
      this.showNext();
      return;
    }

    if (alert.type === 'VICTORY') {
      // 100% Completion Finale immediately takes priority over routine banners
      if (this.hideTimer) {
        clearTimeout(this.hideTimer);
        this.hideTimer = null;
      }
      this.queue.unshift(alert);
      this.showNext();
      return;
    }

    if (isPriority) {
      // Queue ahead of regular PR noise without stomping another priority alert
      const firstNonPriorityIdx = this.queue.findIndex(a => a.type !== 'VICTORY' && a.type !== 'NEWCOMER' && a.type !== 'LEADER');
      if (firstNonPriorityIdx >= 0) this.queue.splice(firstNonPriorityIdx, 0, alert);
      else this.queue.push(alert);
    } else {
      if (this.queue.length < 10) this.queue.push(alert);
    }
    if (this.queue.length > 10) this.queue.length = 10;
  }

  showNext() {
    if (this.queue.length === 0) {
      this.isShowing = false;
      document.body.classList.remove('alert-active');
      return;
    }
    this.isShowing = true;
    const alert = this.queue.shift();
    this.renderAlert(alert);
  }

  renderAlert(alert) {
    if (!this.overlay) return;

    const durationMs = alert.type === 'VICTORY'
      ? 9500
      : ((alert.type === 'LEADER' || alert.type === 'NEWCOMER' || alert.type === 'RECAP') ? 6500 : 5200);
    if (window.audioEngine) {
      window.audioEngine.playAlert(alert.type, this.soundEnabled);
      window.audioEngine.duck(durationMs);
    }
    this.speakAlert(alert);
    this.notifyDesktop(alert);

    const repoUpper = String(alert.repo || 'PORTWATCH').toUpperCase();
    const repoCls = repoUpper.toLowerCase().replace(/[^a-z0-9]/g, '');

    if (this.repoPill) {
      this.repoPill.textContent = alert.repoLabel || alert.repo || 'PORTWATCH';
      this.repoPill.className = `wopo-repo-pill repo-${repoCls}`;
    }

    if (this.eyebrowText) {
      this.eyebrowText.textContent = alert.eyebrow || 'LIVE UPDATE';
    }

    if (this.giantHeadline) {
      this.giantHeadline.textContent = alert.headline || 'NEW PR';
      this.giantHeadline.className = 'wopo-giant-headline';
      if (alert.type === 'VICTORY') this.giantHeadline.classList.add('style-victory');
      else if (alert.type === 'LEADER') this.giantHeadline.classList.add('style-leader');
      else if (alert.type === 'NEWCOMER') this.giantHeadline.classList.add('style-newcomer');
      else if (alert.type === 'MERGED') this.giantHeadline.classList.add('style-merged');
      else if (alert.type === 'RECAP') this.giantHeadline.classList.add('style-newcomer');
    }

    if (this.bigNum) {
      this.bigNum.textContent = alert.bigNum || '';
    }

    if (this.detailTitle) {
      this.detailTitle.textContent = alert.title || '';
    }

    if (this.authorAvatar) {
      const ghUser = alert.githubUser || '';
      this.authorAvatar.onerror = () => {
        this.authorAvatar.src = 'images/gta6pc-avatar.svg';
      };
      this.authorAvatar.src = ghUser ? `https://github.com/${encodeURIComponent(ghUser)}.png?size=80` : 'images/gta6pc-avatar.svg';
    }

    if (this.authorName) {
      this.authorName.textContent = alert.author || 'PortWatch VI';
    }

    if (this.statsGroup) {
      const parts = [];
      if (alert.impactBadge) {
        parts.push(`<span class="stat-pill pill-cyan">${sanitizeText(alert.impactBadge)}</span>`);
      }
      if (alert.diffStats) {
        const { additions, deletions, files } = alert.diffStats;
        parts.push(`
          <span class="stat-add">+${additions.toLocaleString()}</span>
          <span class="stat-del">-${deletions.toLocaleString()}</span>
          <span class="stat-files">${files} ${files === 1 ? 'file' : 'files'}</span>
        `);
      }
      if (Array.isArray(alert.statPills) && alert.statPills.length > 0) {
        parts.push(
          ...alert.statPills.map(p => `<span class="stat-pill ${sanitizeText(p.cls || '')}">${sanitizeText(p.text)}</span>`)
        );
      }
      this.statsGroup.innerHTML = parts.join('');
    }

    if (this.sourceHandle) {
      const ch = document.getElementById('channel-name')?.textContent || 'GTA6PC PORT';
      this.sourceHandle.textContent = `${ch} · ${alert.sourceNote || 'Live GitHub Sync'}`;
    }

    document.body.classList.add('alert-active');
    this.overlay.setAttribute('aria-hidden', 'false');
    this.overlay.classList.add('visible');

    if (this.progressFill) {
      this.progressFill.style.transition = 'none';
      this.progressFill.style.inlineSize = '100%';
      void this.progressFill.offsetWidth;
      this.progressFill.style.transition = `inline-size ${durationMs}ms linear`;
      this.progressFill.style.inlineSize = '0%';
    }

    this.hideTimer = setTimeout(() => this.dismiss(), durationMs);
  }

  dismiss() {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (this.overlay) {
      this.overlay.classList.remove('visible');
      this.overlay.setAttribute('aria-hidden', 'true');
    }
    if (this.queue.length === 0) {
      document.body.classList.remove('alert-active');
    }
    setTimeout(() => {
      this.isShowing = false;
      this.showNext();
    }, 300);
  }
}

window.AlertManager = AlertManager;
