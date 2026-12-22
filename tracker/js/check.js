(function () {
  'use strict';

  const FALLBACK_API = 'https://gta6pc-port-tracker.onrender.com/api/state';

  // Performance targets modeled after community Recomp / console-parity benchmarks
  const TARGETS = {
    '1080p-low':  { label: '1080p Low',       gpuReq: 0.85, cpuReq: 0.82, ramReq: 16, storageReq: 250, resLabel: '1080p Low (30-60 FPS)' },
    'series-s':   { label: 'Series S parity', gpuReq: 0.78, cpuReq: 0.76, ramReq: 16, storageReq: 250, resLabel: '1080p · 30 FPS' },
    '1080p-high': { label: '1080p High',      gpuReq: 1.05, cpuReq: 0.96, ramReq: 16, storageReq: 300, resLabel: '1080p High (60 FPS)' },
    'series-x':   { label: 'Series X parity', gpuReq: 1.15, cpuReq: 0.98, ramReq: 16, storageReq: 300, resLabel: 'Dynamic 4K · 30 FPS' },
    '1440p-high': { label: '1440p High',      gpuReq: 1.28, cpuReq: 1.05, ramReq: 32, storageReq: 350, resLabel: '1440p High (60 FPS)' },
    '4k-ultra':   { label: '4K Ultra',        gpuReq: 1.58, cpuReq: 1.15, ramReq: 32, storageReq: 400, resLabel: '4K Ultra (60+ FPS)' }
  };

  // Comprehensive CPU catalog (Desktop AMD/Intel + Custom CPU)
  const CPUS = [
    { id: 'r7-9800x3d', name: 'Ryzen 7 9800X3D', cores: 8, threads: 16, score: 1.35, group: 'AMD Ryzen 9000 / X3D' },
    { id: 'r9-9950x3d', name: 'Ryzen 9 9950X3D', cores: 16, threads: 32, score: 1.34, group: 'AMD Ryzen 9000 / X3D' },
    { id: 'r9-9900x3d', name: 'Ryzen 9 9900X3D', cores: 12, threads: 24, score: 1.28, group: 'AMD Ryzen 9000 / X3D' },
    { id: 'r9-9950x',   name: 'Ryzen 9 9950X',   cores: 16, threads: 32, score: 1.23, group: 'AMD Ryzen 9000 / X3D' },
    { id: 'r9-9900x',   name: 'Ryzen 9 9900X',   cores: 12, threads: 24, score: 1.18, group: 'AMD Ryzen 9000 / X3D' },
    { id: 'r7-9700x',   name: 'Ryzen 7 9700X',   cores: 8, threads: 16, score: 1.15, group: 'AMD Ryzen 9000 / X3D' },
    { id: 'r5-9600x',   name: 'Ryzen 5 9600X',   cores: 6, threads: 12, score: 1.08, group: 'AMD Ryzen 9000 / X3D' },

    { id: 'r7-7800x3d', name: 'Ryzen 7 7800X3D', cores: 8, threads: 16, score: 1.26, group: 'AMD Ryzen 7000' },
    { id: 'r9-7950x3d', name: 'Ryzen 9 7950X3D', cores: 16, threads: 32, score: 1.25, group: 'AMD Ryzen 7000' },
    { id: 'r9-7950x',   name: 'Ryzen 9 7950X',   cores: 16, threads: 32, score: 1.16, group: 'AMD Ryzen 7000' },
    { id: 'r7-7700x',   name: 'Ryzen 7 7700X',   cores: 8, threads: 16, score: 1.07, group: 'AMD Ryzen 7000' },
    { id: 'r5-7600x',   name: 'Ryzen 5 7600X',   cores: 6, threads: 12, score: 1.02, group: 'AMD Ryzen 7000' },
    { id: 'r5-7500f',   name: 'Ryzen 5 7500F',   cores: 6, threads: 12, score: 1.00, group: 'AMD Ryzen 7000' },

    { id: 'r7-5800x3d', name: 'Ryzen 7 5800X3D', cores: 8, threads: 16, score: 0.99, group: 'AMD Ryzen 5000 / 3000' },
    { id: 'r7-5700x3d', name: 'Ryzen 7 5700X3D', cores: 8, threads: 16, score: 0.94, group: 'AMD Ryzen 5000 / 3000' },
    { id: 'r7-5700x',   name: 'Ryzen 7 5700X',   cores: 8, threads: 16, score: 0.85, group: 'AMD Ryzen 5000 / 3000' },
    { id: 'r5-5600',    name: 'Ryzen 5 5600',    cores: 6, threads: 12, score: 0.78, group: 'AMD Ryzen 5000 / 3000' },
    { id: 'r5-3600',    name: 'Ryzen 5 3600',    cores: 6, threads: 12, score: 0.62, group: 'AMD Ryzen 5000 / 3000' },

    { id: 'u9-285k',    name: 'Core Ultra 9 285K', cores: 24, threads: 24, score: 1.22, group: 'Intel Core Ultra / 14th-10th' },
    { id: 'u7-265k',    name: 'Core Ultra 7 265K', cores: 20, threads: 20, score: 1.14, group: 'Intel Core Ultra / 14th-10th' },
    { id: 'i9-14900k',  name: 'Core i9-14900K',  cores: 24, threads: 32, score: 1.25, group: 'Intel Core Ultra / 14th-10th' },
    { id: 'i7-14700k',  name: 'Core i7-14700K',  cores: 20, threads: 28, score: 1.16, group: 'Intel Core Ultra / 14th-10th' },
    { id: 'i5-14600k',  name: 'Core i5-14600K',  cores: 14, threads: 20, score: 1.08, group: 'Intel Core Ultra / 14th-10th' },
    { id: 'i5-13600k',  name: 'Core i5-13600K',  cores: 14, threads: 20, score: 1.04, group: 'Intel Core Ultra / 14th-10th' },
    { id: 'i5-13400f',  name: 'Core i5-13400F',  cores: 10, threads: 16, score: 0.88, group: 'Intel Core Ultra / 14th-10th' },
    { id: 'i5-12400f',  name: 'Core i5-12400F',  cores: 6, threads: 12, score: 0.80, group: 'Intel Core Ultra / 14th-10th' },
    { id: 'i5-10400f',  name: 'Core i5-10400F',  cores: 6, threads: 12, score: 0.58, group: 'Intel Core Ultra / 14th-10th' },

    { id: 'custom', name: 'Custom CPU (Enter Cores & Tier)', cores: 8, threads: 16, score: 0.95, group: 'Custom' }
  ];

  // Comprehensive GPU catalog (Desktop, Laptop, Handheld/APU)
  const GPUS = [
    { id: 'rtx-5090',    name: 'RTX 5090',       vram: 32, score: 1.80, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 50' },
    { id: 'rtx-5080',    name: 'RTX 5080',       vram: 16, score: 1.48, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 50' },
    { id: 'rtx-5070-ti', name: 'RTX 5070 Ti',    vram: 16, score: 1.32, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 50' },
    { id: 'rtx-5070',    name: 'RTX 5070',       vram: 12, score: 1.18, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 50' },
    { id: 'rtx-5060-ti', name: 'RTX 5060 Ti',    vram: 16, score: 0.96, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 50' },
    { id: 'rtx-5060',    name: 'RTX 5060',       vram: 8,  score: 0.82, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 50' },

    { id: 'rtx-4090',    name: 'RTX 4090',       vram: 24, score: 1.56, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 40' },
    { id: 'rtx-4080-s',  name: 'RTX 4080 Super', vram: 16, score: 1.34, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 40' },
    { id: 'rtx-4070-ti-s', name: 'RTX 4070 Ti Super', vram: 16, score: 1.22, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 40' },
    { id: 'rtx-4070-s',  name: 'RTX 4070 Super', vram: 12, score: 1.10, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 40' },
    { id: 'rtx-4070',    name: 'RTX 4070',       vram: 12, score: 1.00, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 40' },
    { id: 'rtx-4060-ti', name: 'RTX 4060 Ti',    vram: 8,  score: 0.84, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 40' },
    { id: 'rtx-4060',    name: 'RTX 4060',       vram: 8,  score: 0.72, vendor: 'nvidia', dlss: true, fg: true, group: 'NVIDIA RTX 40' },

    { id: 'rtx-3090',    name: 'RTX 3090',       vram: 24, score: 1.14, vendor: 'nvidia', dlss: true, fg: false, group: 'NVIDIA RTX 30 / 20 / GTX' },
    { id: 'rtx-3080',    name: 'RTX 3080',       vram: 10, score: 0.96, vendor: 'nvidia', dlss: true, fg: false, group: 'NVIDIA RTX 30 / 20 / GTX' },
    { id: 'rtx-3070',    name: 'RTX 3070',       vram: 8,  score: 0.82, vendor: 'nvidia', dlss: true, fg: false, group: 'NVIDIA RTX 30 / 20 / GTX' },
    { id: 'rtx-3060-12', name: 'RTX 3060',       vram: 12, score: 0.66, vendor: 'nvidia', dlss: true, fg: false, group: 'NVIDIA RTX 30 / 20 / GTX' },
    { id: 'rtx-2070-s',  name: 'RTX 2070 Super', vram: 8,  score: 0.62, vendor: 'nvidia', dlss: true, fg: false, group: 'NVIDIA RTX 30 / 20 / GTX' },
    { id: 'rtx-2060',    name: 'RTX 2060',       vram: 6,  score: 0.48, vendor: 'nvidia', dlss: true, fg: false, group: 'NVIDIA RTX 30 / 20 / GTX' },
    { id: 'gtx-1080-ti', name: 'GTX 1080 Ti',    vram: 11, score: 0.58, vendor: 'nvidia', dlss: false, fg: false, group: 'NVIDIA RTX 30 / 20 / GTX' },
    { id: 'gtx-1660-s',  name: 'GTX 1660 Super', vram: 6,  score: 0.42, vendor: 'nvidia', dlss: false, fg: false, group: 'NVIDIA RTX 30 / 20 / GTX' },

    { id: 'rx-9070-xt',  name: 'RX 9070 XT',     vram: 16, score: 1.24, vendor: 'amd', dlss: false, fg: true, group: 'AMD Radeon' },
    { id: 'rx-9070',     name: 'RX 9070',        vram: 16, score: 1.12, vendor: 'amd', dlss: false, fg: true, group: 'AMD Radeon' },
    { id: 'rx-7900-xtx', name: 'RX 7900 XTX',    vram: 24, score: 1.32, vendor: 'amd', dlss: false, fg: true, group: 'AMD Radeon' },
    { id: 'rx-7900-xt',  name: 'RX 7900 XT',     vram: 20, score: 1.18, vendor: 'amd', dlss: false, fg: true, group: 'AMD Radeon' },
    { id: 'rx-7800-xt',  name: 'RX 7800 XT',     vram: 16, score: 1.02, vendor: 'amd', dlss: false, fg: true, group: 'AMD Radeon' },
    { id: 'rx-7700-xt',  name: 'RX 7700 XT',     vram: 12, score: 0.88, vendor: 'amd', dlss: false, fg: true, group: 'AMD Radeon' },
    { id: 'rx-6800-xt',  name: 'RX 6800 XT',     vram: 16, score: 0.96, vendor: 'amd', dlss: false, fg: true, group: 'AMD Radeon' },
    { id: 'rx-6700-xt',  name: 'RX 6700 XT',     vram: 12, score: 0.74, vendor: 'amd', dlss: false, fg: true, group: 'AMD Radeon' },
    { id: 'rx-6600',     name: 'RX 6600',        vram: 8,  score: 0.54, vendor: 'amd', dlss: false, fg: true, group: 'AMD Radeon' },

    { id: 'arc-b580',    name: 'Intel Arc B580', vram: 12, score: 0.76, vendor: 'intel', dlss: false, fg: true, group: 'Intel Arc' },
    { id: 'arc-a770',    name: 'Intel Arc A770', vram: 16, score: 0.68, vendor: 'intel', dlss: false, fg: true, group: 'Intel Arc' },

    { id: 'rtx-4080-m',  name: 'RTX 4080 Laptop', vram: 12, score: 1.04, vendor: 'nvidia', dlss: true, fg: true, group: 'Laptop & Handheld' },
    { id: 'rtx-4060-m',  name: 'RTX 4060 Laptop', vram: 8,  score: 0.66, vendor: 'nvidia', dlss: true, fg: true, group: 'Laptop & Handheld' },
    { id: 'radeon-890m', name: 'Radeon 890M (Ryzen AI 9)', vram: 8, score: 0.34, vendor: 'amd', dlss: false, fg: true, group: 'Laptop & Handheld' },
    { id: 'radeon-780m', name: 'Radeon 780M (ROG Ally / Legion Go)', vram: 8, score: 0.28, vendor: 'amd', dlss: false, fg: true, group: 'Laptop & Handheld' },
    { id: 'steam-deck',  name: 'Steam Deck (Van Gogh APU)', vram: 4, score: 0.22, vendor: 'amd', dlss: false, fg: false, group: 'Laptop & Handheld' }
  ];

  const PRESETS = {
    budget: {
      cpu: 'r5-5600',
      gpu: 'rtx-3060-12',
      ramCapacity: '16',
      ramType: 'DDR4',
      storageType: 'SSD',
      storageSize: '250',
      target: '1080p-low',
      upscaler: 'quality'
    },
    screenshot: {
      cpu: 'r5-7500f',
      gpu: 'rtx-5080',
      ramCapacity: '16',
      ramType: 'DDR5',
      storageType: 'SSD',
      storageSize: '250',
      target: '1080p-low',
      upscaler: 'quality'
    },
    mid: {
      cpu: 'r5-7600x',
      gpu: 'rtx-4070-s',
      ramCapacity: '32',
      ramType: 'DDR5',
      storageType: 'NVMe',
      storageSize: '1000',
      target: '1440p-high',
      upscaler: 'quality'
    },
    ultra: {
      cpu: 'r7-9800x3d',
      gpu: 'rtx-5090',
      ramCapacity: '64',
      ramType: 'DDR5',
      storageType: 'NVMe',
      storageSize: '2000',
      target: '4k-ultra',
      upscaler: 'fg'
    }
  };

  let portwatchProjects = [];
  let selectedProjectId = 'victory-nvidia';
  let selectedTargetKey = '1080p-low';

  const el = {
    statusPulse: document.getElementById('status-pulse'),
    statusText: document.getElementById('status-text'),
    projectCountBadge: document.getElementById('project-count-badge'),
    projectSelect: document.getElementById('project-select'),
    projectMetaHint: document.getElementById('project-meta-hint'),
    cpuSelect: document.getElementById('cpu-select'),
    cpuSpecPill: document.getElementById('cpu-spec-pill'),
    customCpuGrid: document.getElementById('custom-cpu-grid'),
    customCpuCores: document.getElementById('custom-cpu-cores'),
    customCpuThreads: document.getElementById('custom-cpu-threads'),
    customCpuTier: document.getElementById('custom-cpu-tier'),
    gpuSelect: document.getElementById('gpu-select'),
    gpuVramPill: document.getElementById('gpu-vram-pill'),
    ramCapacity: document.getElementById('ram-capacity'),
    ramType: document.getElementById('ram-type'),
    storageType: document.getElementById('storage-type'),
    storageSize: document.getElementById('storage-size'),
    upscaler: document.getElementById('upscaler-mode'),

    ring: document.getElementById('target-ring'),
    ringPct: document.getElementById('ring-pct'),
    verdictTitle: document.getElementById('verdict-title'),
    verdictDesc: document.getElementById('verdict-desc'),
    fpsEstimate: document.getElementById('fps-estimate'),
    fpsBaseline: document.getElementById('fps-baseline'),

    gpuStatus: document.getElementById('gpu-status'),
    gpuNameDisplay: document.getElementById('gpu-name-display'),
    gpuBar: document.getElementById('gpu-bar'),

    cpuStatus: document.getElementById('cpu-status'),
    cpuNameDisplay: document.getElementById('cpu-name-display'),
    cpuBar: document.getElementById('cpu-bar'),

    ramStatus: document.getElementById('ram-status'),
    ramNameDisplay: document.getElementById('ram-name-display'),
    ramBar: document.getElementById('ram-bar'),

    storageStatus: document.getElementById('storage-status'),
    storageNameDisplay: document.getElementById('storage-name-display'),
    storageBar: document.getElementById('storage-bar'),

    pillDlss: document.getElementById('pill-dlss'),
    pillFsr: document.getElementById('pill-fsr'),
    pillFg: document.getElementById('pill-fg'),

    notesProjectName: document.getElementById('notes-project-name'),
    notesProjectScore: document.getElementById('notes-project-score'),
    notesList: document.getElementById('notes-list')
  };

  function populateHardwareSelects() {
    const cpuGroups = new Map();
    CPUS.forEach((cpu) => {
      if (!cpuGroups.has(cpu.group)) cpuGroups.set(cpu.group, []);
      cpuGroups.get(cpu.group).push(cpu);
    });

    el.cpuSelect.innerHTML = '';
    cpuGroups.forEach((items, groupName) => {
      const og = document.createElement('optgroup');
      og.label = groupName;
      items.forEach((cpu) => {
        const opt = document.createElement('option');
        opt.value = cpu.id;
        opt.textContent = cpu.id === 'custom'
          ? cpu.name
          : `${cpu.name} (${cpu.cores}C/${cpu.threads}T)`;
        og.appendChild(opt);
      });
      el.cpuSelect.appendChild(og);
    });

    const gpuGroups = new Map();
    GPUS.forEach((gpu) => {
      if (!gpuGroups.has(gpu.group)) gpuGroups.set(gpu.group, []);
      gpuGroups.get(gpu.group).push(gpu);
    });

    el.gpuSelect.innerHTML = '';
    gpuGroups.forEach((items, groupName) => {
      const og = document.createElement('optgroup');
      og.label = groupName;
      items.forEach((gpu) => {
        const opt = document.createElement('option');
        opt.value = gpu.id;
        opt.textContent = `${gpu.name} (${gpu.vram} GB)`;
        og.appendChild(opt);
      });
      el.gpuSelect.appendChild(og);
    });
  }

  function setTarget(targetKey) {
    if (!TARGETS[targetKey]) return;
    selectedTargetKey = targetKey;
    document.querySelectorAll('.target-card').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.target === targetKey);
    });
  }

  function applyPreset(presetKey) {
    const p = PRESETS[presetKey];
    if (!p) return;
    el.cpuSelect.value = p.cpu;
    el.gpuSelect.value = p.gpu;
    el.ramCapacity.value = p.ramCapacity;
    el.ramType.value = p.ramType;
    el.storageType.value = p.storageType;
    el.storageSize.value = p.storageSize;
    el.upscaler.value = p.upscaler;
    setTarget(p.target);

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.preset === presetKey);
    });
    evaluate();
  }

  function getSelectedCpu() {
    const found = CPUS.find((c) => c.id === el.cpuSelect.value) || CPUS[12];
    if (found.id !== 'custom') {
      el.customCpuGrid.hidden = true;
      return found;
    }
    el.customCpuGrid.hidden = false;
    const cores = Math.max(2, Math.min(64, Number(el.customCpuCores.value) || 8));
    const threads = Math.max(cores, Math.min(128, Number(el.customCpuThreads.value) || cores * 2));
    const tier = Number(el.customCpuTier.value) || 0.95;
    const coreBonus = Math.min(0.16, Math.max(-0.18, (cores - 6) * 0.025));
    return {
      id: 'custom',
      name: 'Custom CPU',
      cores,
      threads,
      score: Math.max(0.4, tier + coreBonus)
    };
  }

  function getSelectedProject() {
    return (
      portwatchProjects.find((p) => p.id === selectedProjectId) ||
      portwatchProjects[0] || {
        id: 'victory-nvidia',
        name: 'VIctory-NVIDIA',
        score: 90,
        approach: 'Compatibility layer',
        gta: { fps: 20, stability: 1, render: 0.75 },
        highlights: ['Platform in its README: GeForce RTX 5070 12 GB, Ryzen 7 9800X3D, 64 GB RAM, Windows 11'],
        blockers: ['Stutters, worst on a first run while shaders compile; frame generation needs an RTX 40 or later']
      }
    );
  }

  function setBarState(statusEl, barEl, ratio) {
    const widthPct = Math.max(8, Math.min(100, Math.round(ratio * 60)));
    barEl.style.width = `${widthPct}%`;

    let cls = 'is-bad';
    if (ratio >= 1.0) cls = 'is-good';
    else if (ratio >= 0.75) cls = 'is-warn';

    statusEl.className = `spec-status ${cls}`;
    barEl.className = `bar-fill ${cls}`;
  }

  function evaluate() {
    const cpu = getSelectedCpu();
    const gpu = GPUS.find((g) => g.id === el.gpuSelect.value) || GPUS[1];
    const ramGb = Number(el.ramCapacity.value) || 16;
    const ramType = el.ramType.value;
    const storageType = el.storageType.value;
    const storageGb = Number(el.storageSize.value) || 250;
    const upscaler = el.upscaler.value;
    const target = TARGETS[selectedTargetKey] || TARGETS['1080p-low'];
    const project = getSelectedProject();

    el.cpuSpecPill.textContent = `${cpu.cores}C / ${cpu.threads}T`;
    el.gpuVramPill.textContent = `${gpu.vram} GB VRAM`;

    const upscalerGain = upscaler === 'fg' && gpu.fg ? 1.38 : upscaler === 'quality' ? 1.18 : 1.0;
    const projectScore = Number(project.score) || 85;
    const projectDemand = projectScore >= 88 ? 1.0 : projectScore >= 78 ? 1.08 : 1.18;

    // 1. GPU ratio (also penalize if VRAM < 8 GB on high/4K targets)
    const vramPenalty = (selectedTargetKey === '4k-ultra' || selectedTargetKey === '1440p-high') && gpu.vram < 10 ? 0.8 : 1.0;
    const gpuRatio = ((gpu.score * upscalerGain) / (target.gpuReq * projectDemand)) * vramPenalty;
    let gpuStatusText = 'BELOW MINIMUM';
    if (gpuRatio >= 1.25) gpuStatusText = 'PLENTY OF HEADROOM';
    else if (gpuRatio >= 1.0) gpuStatusText = 'MEETS TARGET';
    else if (gpuRatio >= 0.75) gpuStatusText = 'NEEDS UPSCALING';
    el.gpuStatus.textContent = gpuStatusText;
    el.gpuNameDisplay.textContent = `${gpu.name} (${gpu.vram} GB)`;
    setBarState(el.gpuStatus, el.gpuBar, gpuRatio);

    // 2. CPU ratio
    const cpuRatio = cpu.score / (target.cpuReq * projectDemand);
    let cpuStatusText = 'CPU BOTTLENECK';
    if (cpuRatio >= 1.18) cpuStatusText = 'PLENTY OF HEADROOM';
    else if (cpuRatio >= 0.98) cpuStatusText = 'MEETS TARGET';
    else if (cpuRatio >= 0.76) cpuStatusText = 'MEETS MIN';
    el.cpuStatus.textContent = cpuStatusText;
    el.cpuNameDisplay.textContent = `${cpu.name} (${cpu.cores}C/${cpu.threads}T)`;
    setBarState(el.cpuStatus, el.cpuBar, cpuRatio);

    // 3. RAM ratio
    const ddrFactor = ramType === 'DDR5' ? 1.0 : 0.92;
    const ramRatio = (ramGb / target.ramReq) * ddrFactor;
    let ramStatusText = 'BELOW MIN (STUTTERS)';
    if (ramRatio >= 1.25) ramStatusText = 'PLENTY OF HEADROOM';
    else if (ramGb >= target.ramReq) ramStatusText = target.ramReq <= 16 ? 'MEETS MIN' : 'MEETS TARGET';
    else if (ramGb >= 16) ramStatusText = 'MEETS MIN';
    el.ramStatus.textContent = ramStatusText;
    el.ramNameDisplay.textContent = `${ramGb} GB ${ramType}`;
    setBarState(el.ramStatus, el.ramBar, Math.min(1.5, ramRatio));

    // 4. Storage ratio
    let storageRatio = storageGb / target.storageReq;
    if (storageType === 'NVMe') storageRatio *= 1.15;
    else if (storageType === 'HDD') storageRatio *= 0.45;
    let storageStatusText = 'TOO SLOW / LOW SPACE';
    if (storageType === 'HDD') storageStatusText = 'HDD TOO SLOW';
    else if (storageGb >= 500) storageStatusText = 'PLENTY OF HEADROOM';
    else if (storageGb >= target.storageReq) storageStatusText = 'MEETS TARGET';
    else if (storageGb >= 200) storageStatusText = 'TIGHT SPACE';
    el.storageStatus.textContent = storageStatusText;
    el.storageNameDisplay.textContent = `${storageType} · ${storageGb >= 1000 ? `${storageGb / 1000} TB` : `${storageGb} GB`}`;
    setBarState(el.storageStatus, el.storageBar, Math.min(1.5, storageRatio));

    // Overall % of target
    const limiting = Math.min(gpuRatio, cpuRatio, ramRatio, storageRatio);
    const weighted = (gpuRatio * 0.36 + cpuRatio * 0.34 + Math.min(1.2, ramRatio) * 0.16 + Math.min(1.15, storageRatio) * 0.14);
    const blended = weighted * 0.65 + limiting * 0.35;
    const targetPct = Math.max(18, Math.min(100, Math.round(blended * 80)));

    el.ring.setAttribute('value', String(targetPct));
    el.ring.setAttribute('aria-valuetext', `${targetPct}% of target`);
    el.ring.style.setProperty('--value', String(targetPct));
    el.ringPct.textContent = `${targetPct}%`;

    let tierClass = 'is-bad';
    let verdict = 'Below minimum spec';
    let desc = `Underpowered for ${target.label}. Lower the target preset or enable DLSS/FSR.`;
    if (targetPct >= 92 && limiting >= 0.9) {
      tierClass = 'is-good';
      verdict = `Ready: ${target.label}`;
      desc = `Your rig clears the ${target.resLabel} target on ${project.name} with headroom.`;
    } else if (targetPct >= 75) {
      tierClass = 'is-warn';
      verdict = 'Borderline: low settings';
      desc = 'You may need DLSS/FSR and lower settings for a stable frame rate.';
    }

    el.ring.className = `progress-ring ${tierClass}`;
    el.verdictTitle.className = `verdict-title ${tierClass}`;
    el.verdictTitle.textContent = verdict;
    el.verdictDesc.textContent = desc;

    const baseFps = Math.max(3, Number(project.gta && project.gta.fps) || 20);
    const hwScale = Math.min(1.9, Math.max(0.32, (gpuRatio * 0.55 + cpuRatio * 0.45)));
    const estFps = Math.max(2, Math.round(baseFps * hwScale));
    el.fpsEstimate.textContent = `~${estFps} FPS est.`;
    el.fpsBaseline.textContent = `${project.name} verified: ${baseFps} fps`;

    el.pillDlss.classList.toggle('is-supported', gpu.dlss);
    el.pillFsr.classList.add('is-supported');
    el.pillFg.classList.toggle('is-supported', gpu.fg);

    el.notesProjectName.textContent = `${project.name}${project.approach ? ` · ${project.approach}` : ''}`;
    el.notesProjectScore.textContent = `PortWatch Score: ${project.score ?? '--'}`;
    const notes = [
      ...(Array.isArray(project.highlights) ? project.highlights.slice(0, 2) : []),
      ...(Array.isArray(project.blockers) ? project.blockers.slice(0, 2) : [])
    ];
    el.notesList.innerHTML = '';
    if (notes.length === 0) {
      const li = document.createElement('li');
      li.textContent = 'No extra hardware notes reported for this build yet.';
      el.notesList.appendChild(li);
    } else {
      notes.forEach((line) => {
        const li = document.createElement('li');
        li.textContent = line;
        el.notesList.appendChild(li);
      });
    }
  }

  function renderProjectOptions(projects) {
    portwatchProjects = projects;
    el.projectSelect.innerHTML = '';
    projects.forEach((p, idx) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      const fps = p.gta && typeof p.gta.fps === 'number' ? `${p.gta.fps} fps` : 'FPS N/A';
      opt.textContent = `#${idx + 1} ${p.name} — Score ${p.score} (${fps})`;
      el.projectSelect.appendChild(opt);
    });
    if (!projects.some((p) => p.id === selectedProjectId) && projects[0]) {
      selectedProjectId = projects[0].id;
    }
    el.projectSelect.value = selectedProjectId;
    el.projectCountBadge.textContent = `${projects.length} LIVE BUILDS`;
    updateProjectHint();
    evaluate();
  }

  function updateProjectHint() {
    const p = getSelectedProject();
    const fps = p.gta && typeof p.gta.fps === 'number' ? `${p.gta.fps} fps` : 'unmeasured';
    const stab = p.gta && typeof p.gta.stability === 'number' ? `${Math.round(p.gta.stability * 100)}% stability` : 'early build';
    el.projectMetaHint.textContent = `Verified telemetry: ${fps} · ${stab}${p.repo ? ` · ${p.repo}` : ''}`;
  }

  async function syncFromPortWatch() {
    const urls = ['/api/state', FALLBACK_API];
    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const data = await res.json();
        const pw = data && data.portwatch;
        const list = (pw && Array.isArray(pw.allRanked) && pw.allRanked.length)
          ? pw.allRanked
          : (pw && Array.isArray(pw.top4) ? pw.top4 : []);
        if (list.length > 0) {
          renderProjectOptions(list);
          el.statusPulse.className = 'status-pulse is-live';
          const ts = pw.checkedAt ? new Date(pw.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'live';
          el.statusText.textContent = `PortWatch VI Live · ${ts}`;
          return;
        }
      } catch (_) {
        // Try next endpoint
      }
    }
    el.statusPulse.className = 'status-pulse is-error';
    el.statusText.textContent = 'Offline fallback · using cached baseline';
  }

  function bindEvents() {
    el.projectSelect.addEventListener('change', () => {
      selectedProjectId = el.projectSelect.value;
      updateProjectHint();
      evaluate();
    });

    document.querySelectorAll('.target-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('is-active'));
        setTarget(btn.dataset.target);
        evaluate();
      });
    });

    [
      el.cpuSelect,
      el.customCpuCores,
      el.customCpuThreads,
      el.customCpuTier,
      el.gpuSelect,
      el.ramCapacity,
      el.ramType,
      el.storageType,
      el.storageSize,
      el.upscaler
    ].forEach((input) => {
      input.addEventListener('input', () => {
        document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('is-active'));
        evaluate();
      });
    });

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });
  }

  populateHardwareSelects();
  bindEvents();
  applyPreset('screenshot');
  syncFromPortWatch();
  setInterval(syncFromPortWatch, 30000);
})();
