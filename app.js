const $=id=>document.getElementById(id);let ctx,master,ambientBus,rec,active=false,speechDetected=false,ambientNode=null,ambientName='',last=new Map(),installPrompt;const SR = typeof window.SpeechRecognition === 'function'
  ? window.SpeechRecognition : window.webkitSpeechRecognition;
const voiceAvailable = typeof SR === 'function';
const voiceUnavailable = 'A leitura por voz está indisponível neste navegador. No Android, abra o app no Google Chrome. Os testes sem microfone continuam disponíveis.';
const recognitionErrors = {
  'not-allowed': 'O navegador bloqueou o microfone. Permita o acesso ao microfone para este site e tente novamente.',
  'service-not-allowed': 'O navegador não liberou o reconhecimento de voz. No Android, tente abrir o app no Google Chrome.',
  'audio-capture': 'O microfone está indisponível. Verifique se ele está conectado e se outro app está usando o áudio.',
  network: 'O reconhecimento de voz perdeu a conexão. Confira a internet e tente novamente.'
};
const ambientSpeechGain = 0.22;
const captureStages = {
  close: 'Perto da boca',
  usual: 'Posição de leitura',
  dry: 'Posição de leitura sem ambiente'
};
let captureStage = '';


function ambientReduced() {
  return $('duck-ambient').checked && (active ? speechDetected : $('simulate-speech').checked);
}

function ambientVolume() {
  return Number($('ambient-volume').value) / 100 * 0.2 * (ambientReduced() ? ambientSpeechGain : 1);
}

function updateAmbientIndicator() {
  $('ambient-mix-status').textContent = ambientName && ambientReduced()
    ? (active ? 'Ambiente reduzido durante a fala.' : 'Ambiente reduzido na simulação de fala.')
    : '';
}

function syncAmbientMix() {
  const reduced = ambientReduced();
  if (ambientBus) setBusVolume(ambientBus, ambientVolume(), reduced ? 0.025 : 0.18);
  updateAmbientIndicator();
}

function setBusVolume(bus, value, timeConstant) {
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setTargetAtTime(value, now, timeConstant);
}

function setSpeechDetected(detected) {
  if (speechDetected === detected) return;
  speechDetected = detected;
  syncAmbientMix();
}

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    ambientBus = ctx.createGain();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -8;
    compressor.knee.value = 6;
    compressor.ratio.value = 8;
    master.connect(compressor);
    ambientBus.connect(compressor);
    compressor.connect(ctx.destination);
    master.gain.value = Number($('volume').value) / 100 * 0.95;
    ambientBus.gain.value = ambientVolume();
  }
  return ctx.resume();
}
function log(s){$('log').textContent=(new Date().toLocaleTimeString()+' — '+s+'\n'+$('log').textContent).slice(0,5000)}
function noise(seconds,filter=1200,level=.3,loop=false){let b=ctx.createBuffer(1,ctx.sampleRate*seconds,ctx.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;let n=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();n.buffer=b;n.loop=loop;f.type='lowpass';f.frequency.value=filter;g.gain.value=level;n.connect(f).connect(g).connect(loop ? ambientBus : master);n.start();if(!loop){g.gain.setTargetAtTime(0,ctx.currentTime+seconds*.65,.12);n.stop(ctx.currentTime+seconds)}return {n,g}}
function tone(freq,end,dur,delay=0,type='sine',level=.3){let t=ctx.currentTime+delay,o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(end,t+dur);g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(level,t+.025);g.gain.exponentialRampToValueAtTime(.001,t+dur);o.connect(g).connect(master);o.start(t);o.stop(t+dur)}
// The loudest 100 ms of each raw recorded effect is matched to an RMS near 0.23.
const recordingLevels = {
  latido: 1.01, 'latido-2': 1, uivo: 0.52, batidas: 0.97, 'batidas-2': 1,
  passos: 0.72, 'passos-2': 0.72, porta: 1, passaros: 1, trovao: 1,
  chuva: 0.48, mar: 0.62, gato: 1, agua: 1, campainha: 1, papel: 1, folhas: 0.78, aplausos: 1
};
const alternateRecordings = { latido: 'latido-2', batidas: 'batidas-2', passos: 'passos-2' };
const lastRecording = new Map();
const recordedAmbiences = new Set(['chuva', 'mar']);
const ambientEndRules = {
  chuva: /chuva (parou|cessou|passou)|parou de chover/,
  vento: /vento parou/,
  mar: /saiu do mar|mar ficou para trás/
};
const recordings = new Map();
const playingEffects = new Set();
let audioPreparation;

async function downloadRecording(name) {
  const file = name === 'porta' ? 'porta.wav?v=041' : `${name}.wav`;
  const response = await fetch(`audio/${file}`, { signal: AbortSignal.timeout(3200) });
  if (!response.ok) throw new Error('Arquivo de áudio indisponível');
  return response.arrayBuffer();
}

// Start retrieving the small pack while the reader opens the app.
const firstDownloads = new Map(Object.keys(recordingLevels).map(name => [
  name, downloadRecording(name).catch(() => null)
]));

async function prepareAudio() {
  const resumed = audio();
  if (!audioPreparation) {
    audioPreparation = Promise.all(Object.keys(recordingLevels).map(async name => {
      if (recordings.has(name)) return;
      const download = firstDownloads.get(name);
      firstDownloads.delete(name);
      try {
        const bytes = await (download ?? downloadRecording(name));
        if (!bytes) throw new Error('Arquivo de áudio indisponível');
        recordings.set(name, await ctx.decodeAudioData(bytes));
      } catch {
        log('Gravação indisponível: ' + name);
      }
    })).finally(() => { audioPreparation = null; });
  }
  await Promise.all([resumed, audioPreparation]);
}

function playRecording(name, loop = false) {
  const alternate = alternateRecordings[name];
  const preferred = lastRecording.get(name) === name && alternate ? alternate : name;
  const fallback = preferred === name ? alternate : name;
  const selected = recordings.has(preferred) ? preferred : fallback;
  const buffer = recordings.get(selected);
  if (!buffer) return null;

  const n = ctx.createBufferSource();
  const g = ctx.createGain();
  const start = ctx.currentTime;
  n.buffer = buffer;
  n.loop = loop;
  g.gain.setValueAtTime(loop ? 0 : recordingLevels[selected], start);
  if (loop) g.gain.linearRampToValueAtTime(recordingLevels[selected], start + 0.4);
  let softener;
  if (name === 'passos') {
    softener = ctx.createBiquadFilter();
    softener.type = 'highshelf';
    softener.frequency.value = 2200;
    softener.gain.value = -7;
    n.connect(softener).connect(g);
  } else {
    n.connect(g);
  }
  g.connect(loop ? ambientBus : master);
  if (!loop) playingEffects.add(n);
  n.onended = () => {
    softener?.disconnect();
    playingEffects.delete(n);
    n.disconnect();
    g.disconnect();
  };
  n.start(start);
  lastRecording.set(name, selected);
  return { n, g };
}

function stopRecordedEffects() {
  for (const source of playingEffects) source.stop();
  playingEffects.clear();
}

const sounds = {
  sino: () => { tone(880, 870, 1); tone(1320, 1310, 0.7, 0, 'sine', 0.12); },
  vento: () => noise(2, 500, 0.4),
  cavalo: () => { for (let i = 0; i < 6; i++) tone(100, 45, 0.09, i * 0.16, 'triangle'); },
  risada: () => { for (let i = 0; i < 4; i++) tone(440, 300, 0.15, i * 0.2, 'triangle'); }
};
function stopAmbient(immediate = false) {
  if (!ambientNode) return;
  const { n, g } = ambientNode;
  const now = ctx.currentTime;
  if (immediate) {
    n.stop(now);
  } else {
    g.gain.cancelAndHoldAtTime(now);
    g.gain.setTargetAtTime(0, now, 0.15);
    n.stop(now + 0.7);
  }
  ambientNode = null;
  ambientName = '';
  updateAmbientIndicator();
}

function ambience(name) {
  if (!$('ambient').checked || ambientName === name) return;
  const next = recordedAmbiences.has(name)
    ? playRecording(name, true)
    : noise(4, 350, 0.18, true);
  if (!next) return;
  stopAmbient();
  ambientNode = next;
  ambientName = name;
  updateAmbientIndicator();
  return true;
}

const rules = [
  ['latido', /\b(latiu|latiram|latia|latiam|latindo|latidos?|começ(?:ou|aram) a latir)\b/],
  ['uivo', /\b(uivou|uivaram|uivava|uivavam|uivando|uivos?|começ(?:ou|aram) a uivar)\b/],
  ['passaros', /\b(cantaram|piaram|piou|chilrearam)\b|\b(?:pássaros?|passarinhos?)\s+(?:estavam? )?cant(?:ava|avam|ando)\b/],
  ['batidas', /\b(?:bateu|bateram|batia|batiam) (?:na|à) porta\b|\bbatidas? (?:na|à) porta\b/],
  ['trovao', /\b(?:trovejou|trovejava|trov[aã]o|trovões)\b/],
  ['porta', /\bporta (?:rangeu|rangel|rangia|se abriu|abriu)\b/],
  ['gato', /\b(?:miou|miaram|miava|miando)\b/],
  ['sino', /sino (tocou|soou)|badaladas/],
  ['passos', /\b(passos|caminhou|caminhavam?|correu|andou pela floresta)\b/],
  ['agua', /\b(?:mergulhou|resping(?:ou|aram)|espirrou água|respingo de água|caiu na água)\b/],
  ['campainha', /\b(?:a campainha (?:tocou|soou)|tocou a campainha)\b/],
  ['papel', /\b(?:virou a página|amassou o papel|papel farfalhou)\b/],
  ['folhas', /\b(?:as folhas (?:farfalharam|se agitaram)|folhas farfalhando)\b/],
  ['aplausos', /\b(?:aplaudiu|aplaudiram|bateu palmas|bateram palmas)\b/],
  ['vento', /vento soprou|ventania/],
  ['cavalo', /galopou|galopando/],
  ['risada', /gargalhou|deu uma risada/]
];

const ambientStartRules = [
  ['chuva', /chuva começou|começou a chover|chovia|chuva caía|estava chovendo/],
  ['mar', /ondas do mar|à beira do mar/],
  ['vento', /vento soprava/]
];
const excludedClause = /\b(não|nunca|nem|imaginou|sonhou|talvez|se pudesse)\b/;

function effectPosition(name, rule, clause) {
  const match = rule.exec(clause);
  if (match) return match.index;
  if (name !== 'uivo') return -1;

  // Keep the ambiguous “e vou” fallback at the end of a finalized clause.
  const alias = /\blobos?\s+e vou\s*$|\blobos?\s+e voo\b/.exec(clause);
  if (alias) return alias.index;
  const wolf = /\blobos?\b/.exec(clause);
  const misheard = /\b(?:uvou|ivou|i vou|u vou)\b/.exec(clause);
  return wolf && misheard ? misheard.index : -1;
}

const earlyRules = [
  ['passos', /\b(?:(?:caminhou|caminhavam?|andou) (?:pel[ao]|n[ao]) (?:floresta|bosque|trilha|jardim|corredor))\b/],
  ['passaros', /\b(?:pássaros?|passarinhos?) (?:cantaram|cantou|piaram|piou|chilrearam|estavam cantando)\b/],
  ['trovao', /\btrovejou\b/],
  ['porta', /\bporta (?:rangeu|rangel|rangia)\b/],
  ['batidas', /\b(?:bateu|bateram) (?:na|à) porta\b/],
  ['latido', /\b(?:cachorr[oa]s?|cã(?:o|es)) (?:latiu|latiram|latia|latiam)\b/],
  ['uivo', /\blobos? (?:uivou|uivaram|uivava|uivavam)\b/]
];
const profiles = window.StorySoundProfiles;
profiles?.setSuggestions(text => {
  const clause = text.toLowerCase();
  if (excludedClause.test(clause)) return [];
  const environment = ambientStartRules.find(([, rule]) => rule.test(clause))?.[0];
  return [...(environment ? [environment] : []),
    ...rules.filter(([name, rule]) => effectPosition(name, rule, clause) >= 0).map(([name]) => name)];
});
const clauseSeparator = /[.!?;,]+|\bmas\b|\bde repente\b/;
const earlyConfirmationMs = 180;
const partialResults = new Map();

function clearPartialResults() {
  for (const state of partialResults.values()) clearTimeout(state.timer);
  partialResults.clear();
}

function earlyCandidates(text) {
  const names = new Set();
  for (const clause of text.toLowerCase().split(clauseSeparator)) {
    if (excludedClause.test(clause) || /^\s*se\b/.test(clause)) continue;
    const matches = earlyRules.map(([name, rule]) => [name, rule.exec(clause)])
      .filter(([, match]) => match)
      .sort((a, b) => a[1].index - b[1].index);
    for (const [name] of matches) names.add(name);
  }
  return names;
}

function trackPartialResult(index, text) {
  let state = partialResults.get(index);
  if (!state) {
    state = { played: new Set(), since: new Map(), timer: null };
    partialResults.set(index, state);
  }
  clearTimeout(state.timer);
  const now = performance.now();
  const candidates = earlyCandidates(text);
  for (const name of state.since.keys()) {
    if (!candidates.has(name)) state.since.delete(name);
  }
  for (const name of candidates) {
    if (!state.played.has(name) && !state.since.has(name)) state.since.set(name, now);
  }

  const flush = () => {
    state.timer = null;
    if (!active || $('intensity').value !== 'rich' || !$('effects').checked) return;
    const now = performance.now();
    let batchCount = 0;
    for (const [name, since] of state.since) {
      if (now - since < earlyConfirmationMs) continue;
      state.since.delete(name);
      if (batchCount >= 3 || now - (last.get(name) ?? -Infinity) < 1800) continue;
      if (!playRecording(name)) continue;
      last.set(name, now);
      state.played.add(name);
      batchCount++;
    }
    schedule();
  };
  const schedule = () => {
    if (!state.since.size) return;
    const next = Math.min(...state.since.values()) + earlyConfirmationMs;
    state.timer = setTimeout(flush, Math.max(0, next - performance.now()));
  };

  flush();
}

function process(text, receivedAt, earlyPlayed = new Set()) {
  $('transcript').textContent = text;
  const bookContext = window.StorySoundBooks;
  if (bookContext?.offer(text)) {
    log('Título de livro reconhecido: “' + text.trim() + '”');
    return;
  }
  const mode = $('intensity').value;
  let count = 0;
  const decisions = [...earlyPlayed].map(name => 'Efeito antecipado: ' + name);

  for (const clause of text.toLowerCase().split(clauseSeparator)) {
    let clauseCount = 0;
    const rejected = excludedClause.test(clause) || /^\s*se\b/.test(clause);
    const scene = !captureStage && receivedAt !== undefined && !rejected ? profiles?.match(clause) : null;
    if (scene) decisions.push('Perfil · ' + scene.detail);
    const recordedEnvironment = scene && recordedAmbiences.has(scene.effect) ? scene.effect : '';
    const effects = scene ? (recordedEnvironment ? [] : [[scene.effect, 0]]) : rules.map(([name, rule]) => [name, effectPosition(name, rule, clause)])
      .filter(([, index]) => index >= 0)
      .sort((a, b) => {
        if (mode !== 'rich' && bookContext) {
          const preference = Number(bookContext.prefers(b[0])) - Number(bookContext.prefers(a[0]));
          if (preference) return preference;
        }
        return a[1] - b[1];
      });
    const ending = ambientEndRules[ambientName]?.test(clause);
    const environment = scene ? recordedEnvironment : ambientStartRules.find(([, rule]) => rule.test(clause))?.[0];
    if (rejected) {
      if (effects.length || ending || environment) decisions.push('Trecho ignorado por negação ou hipótese.');
      continue;
    }
    if (ending) {
      stopAmbient();
      decisions.push('Fim da ambientação.');
      continue;
    }

    if (environment) {
      if (!$('ambient').checked || captureStage === 'dry') decisions.push(environment + ': ambientação desativada.');
      else if (ambientName === environment) decisions.push(environment + ': já está tocando.');
      else if (ambience(environment)) decisions.push('Ambiente: ' + environment + '.');
      else decisions.push(environment + ': gravação indisponível.');
    }

    if (captureStage && /\bo lobo\s*$/.test(clause) && !effects.some(([name]) => name === 'uivo')) {
      decisions.push('Uivo: a transcrição terminou em “o lobo”, sem a ação.');
    }

    for (const [name] of effects) {
      if (earlyPlayed.has(name)) continue;
      const now = performance.now();
      if (!$('effects').checked) decisions.push(name + ': efeitos desativados.');
      else if (mode === 'rich' ? clauseCount >= 3 : count >= 1) decisions.push(name + ': limite de efeitos do modo.');
      else if (mode === 'soft' && ['passos', 'risada', 'vento'].includes(name)) decisions.push(name + ': desativado no modo Suave.');
      else if (now - (last.get(name) ?? -Infinity) < (mode === 'rich' ? 1800 : 4500)) decisions.push(name + ': repetição recente.');
      else if (Object.hasOwn(recordingLevels, name) && !playRecording(name)) decisions.push(name + ': gravação indisponível.');
      else {
        if (!Object.hasOwn(recordingLevels, name)) sounds[name]();
        last.set(name, now);
        count++;
        clauseCount++;
        const timing = receivedAt === undefined ? '' :
          ' · transcrição → agendamento: ' + Math.round(performance.now() - receivedAt) + ' ms';
        decisions.push('Efeito: ' + name + timing);
      }
    }
  }

  const excerpt = text.trim().replace(/\s+/g, ' ');
  if (excerpt) {
    const source = receivedAt === undefined ? 'Teste' :
      (captureStage ? 'Captação · ' + captureStages[captureStage] : 'Voz');
    const summary = decisions.length ? decisions.join('\n') : 'Sem gatilho para este trecho.';
    log(source + ' “' + excerpt.slice(0, 240) + (excerpt.length > 240 ? '…' : '') + '”\n' + summary);
  }
}

const volumeControls = [
  { input: $('volume'), output: $('v'), storageKey: 'storysound.effects-volume', mixer: () => master,
    gain: () => Number($('volume').value) / 100 * 0.95 },
  { input: $('ambient-volume'), output: $('ambient-level'), storageKey: 'storysound.ambient-volume',
    mixer: () => ambientBus, gain: ambientVolume }
];

for (const { input, output, storageKey, mixer, gain } of volumeControls) {
  try {
    const saved = localStorage.getItem(storageKey);
    const value = Number(saved);
    if (saved !== null && Number.isFinite(value) && value >= 0 && value <= Number(input.max)) {
      input.value = value;
    }
  } catch {
    // The app also works when browser storage is unavailable.
  }

  input.oninput = () => {
    output.textContent = input.value + '%';
    const bus = mixer();
    if (bus) setBusVolume(bus, gain(), 0.02);
  };
  input.onchange = () => {
    try { localStorage.setItem(storageKey, input.value); } catch {}
  };
  input.oninput();
}
$('ambient').onchange = () => { if (!$('ambient').checked) stopAmbient(); };
$('silence').onclick = () => {
  stopRecordedEffects();
  stopAmbient();
  $('volume').value = 0;
  $('volume').oninput();
  $('ambient-volume').value = 0;
  $('ambient-volume').oninput();
};
$('test').onclick = async () => {
  const button = $('test');
  const sample = $('sample').value;
  button.disabled = true;
  try {
    await prepareAudio();
    // Manual testing can compare the same sample repeatedly.
    if (!active) last.clear();
    process(sample);
  } catch {
    log('Não foi possível iniciar o áudio.');
  } finally {
    button.disabled = false;
  }
};

const duckAmbient = $('duck-ambient');
try {
  const saved = localStorage.getItem('storysound.duck-ambient');
  if (saved !== null) duckAmbient.checked = saved === 'true';
} catch {}
const simulation = $('simulate-speech');
duckAmbient.onchange = () => {
  try { localStorage.setItem('storysound.duck-ambient', String(duckAmbient.checked)); } catch {}
  simulation.disabled = active || !duckAmbient.checked;
  syncAmbientMix();
};
simulation.disabled = !duckAmbient.checked;
simulation.onchange = syncAmbientMix;

const soundPreview = $('sound-preview');
soundPreview.onclick = async event => {
  const button = event.target.closest('button[data-sound]');
  if (!button) return;
  const name = button.dataset.sound;
  const label = button.textContent;
  const status = $('sound-preview-status');
  soundPreview.disabled = true;
  try {
    await prepareAudio();
    if (recordedAmbiences.has(name)) {
      if (ambientName === name) {
        stopAmbient();
        status.textContent = 'Ambiente encerrado.';
      } else if (!recordings.has(name)) {
        status.textContent = 'Gravação indisponível.';
      } else if (!$('ambient').checked || Number($('ambient-volume').value) === 0) {
        status.textContent = 'Ative a ambientação e ajuste seu volume para ouvir a gravação.';
      } else {
        ambience(name);
        status.textContent = label + ' em reprodução. Toque novamente para parar.';
      }
      return;
    }

    if (!$('effects').checked || Number($('volume').value) === 0) {
      status.textContent = 'Ative os efeitos pontuais e ajuste seu volume para ouvir a gravação.';
      return;
    }
    if (!active) stopRecordedEffects();
    status.textContent = playRecording(name) ? 'Reproduzindo ' + label.toLowerCase() + '.'
      : 'Gravação indisponível.';
  } catch {
    status.textContent = 'Não foi possível iniciar o áudio.';
  } finally {
    soundPreview.disabled = false;
  }
};

const captureSelect = $('capture-stage');
const captureButton = $('capture-start');
const captureStatus = $('capture-status');

function syncCaptureControls(busy = false) {
  $('start').disabled = busy || !voiceAvailable;
  captureSelect.disabled = busy || active || !voiceAvailable;
  captureButton.disabled = busy || !voiceAvailable || (active && !captureStage);
  captureButton.textContent = active && captureStage ? 'Encerrar etapa' : 'Iniciar etapa';
}

$('copy-log').onclick = async () => {
  const status = $('copy-log-status');
  const manual = $('copy-log-text');
  const history = $('log').textContent;
  manual.hidden = true;
  if (!history) {
    status.textContent = 'Ainda não há diagnóstico para copiar.';
    return;
  }
  const report = 'StorySound AI v0.7.0\n' + history.trimEnd();
  try {
    await navigator.clipboard.writeText(report);
    status.textContent = 'Diagnóstico copiado.';
  } catch {
    manual.value = report;
    manual.hidden = false;
    manual.focus();
    manual.select();
    status.textContent = 'Seleção pronta. Use Copiar no menu do aparelho.';
  }
};

function finishReading(status) {
  profiles?.setReading(false);
  clearPartialResults();
  if (captureStage) {
    log('Fim da etapa · ' + captureStages[captureStage]);
    captureStatus.textContent = status;
  }
  captureStage = '';
  active = false;
  rec = null;
  speechDetected = false;
  stopRecordedEffects();
  stopAmbient();
  simulation.disabled = !duckAmbient.checked;
  syncAmbientMix();
  syncCaptureControls();
  $('start').textContent = '🎙 Iniciar leitura';
  $('status').textContent = status;
}

async function startReading(stage = '') {
  if (profiles?.isDictating()) {
    $('status').textContent = 'Encerre o ditado no Modo editor antes de iniciar a leitura.';
    return;
  }
  if (active) {
    const session = rec;
    finishReading('Sessão encerrada');
    session.abort();
    return;
  }
  if (!voiceAvailable) return;
  const withRain = stage === 'close' || stage === 'usual';
  if (withRain && (!$('ambient').checked || Number($('ambient-volume').value) === 0)) {
    captureStatus.textContent = 'Ligue a ambientação e deixe o volume acima de zero para a etapa com chuva.';
    return;
  }

  const button = $('start');
  syncCaptureControls(true);
  $('status').textContent = 'Preparando sons…';
  if (stage) captureStatus.textContent = 'Preparando etapa…';
  try {
    await prepareAudio();
    if (profiles?.isDictating()) {
      $('status').textContent = 'Encerre o ditado no Modo editor antes de iniciar a leitura.';
      return;
    }
    if (withRain && !recordings.has('chuva')) {
      captureStatus.textContent = 'A gravação de chuva não carregou. Tente iniciar a etapa novamente.';
      $('status').textContent = 'Pronto para começar';
      return;
    }
    if (stage) {
      stopRecordedEffects();
      stopAmbient(true);
    }
    const session = new SR();
    session.lang = 'pt-BR';
    session.continuous = true;
    session.interimResults = true;
    session.onspeechstart = () => { if (rec === session) setSpeechDetected(true); };
    session.onspeechend = () => { if (rec === session) setSpeechDetected(false); };
    session.onresult = event => {
      if (rec !== session) return;
      const receivedAt = performance.now();
      for (const [index, state] of partialResults) {
        if (index < event.results.length) continue;
        clearTimeout(state.timer);
        partialResults.delete(index);
      }
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript;
        if (result.isFinal) {
          const state = partialResults.get(i);
          if (state) clearTimeout(state.timer);
          partialResults.delete(i);
          process(text, receivedAt, state?.played);
        } else {
          $('transcript').textContent = text;
          if ($('intensity').value === 'rich' && (captureStage || !profiles?.hasProfiles())) trackPartialResult(i, text);
        }
      }
    };
    session.onerror = event => {
      if (rec !== session) return;
      log('Microfone: ' + event.error);
      if (Object.hasOwn(recognitionErrors, event.error)) {
        finishReading(recognitionErrors[event.error]);
      }
    };
    session.onend = () => {
      if (rec !== session) return;
      clearPartialResults();
      setSpeechDetected(false);
      try { session.start(); } catch { finishReading('Sessão encerrada'); }
    };
    session.start();
    rec = session;
    active = true;
    profiles?.reset();
    profiles?.setReading(true);
    captureStage = stage;
    if (stage) {
      if (withRain) ambience('chuva');
      const mode = $('intensity').selectedOptions[0].textContent;
      const ambientLevel = withRain ? $('ambient-volume').value + '%' : 'desligado';
      const duck = duckAmbient.checked ? 'ligada' : 'desligada';
      log('Início da etapa · ' + captureStages[stage] + ' · ' + mode +
        ' · ambiente ' + ambientLevel + ' · redução durante a fala ' + duck);
      captureStatus.textContent = 'Etapa ativa. Leia a passagem e depois toque em Encerrar etapa.';
    }
    simulation.disabled = true;
    syncAmbientMix();
    last.clear();
    button.textContent = '■ Encerrar leitura';
    $('status').textContent = recordings.size === Object.keys(recordingLevels).length
      ? 'Escutando…'
      : 'Escutando… Algumas gravações estão indisponíveis.';
  } catch {
    finishReading('Não foi possível iniciar a leitura.');
    if (stage) captureStatus.textContent = 'Não foi possível iniciar a etapa.';
  } finally {
    syncCaptureControls();
  }
}

$('start').onclick = () => startReading();
captureButton.onclick = () => startReading(captureSelect.value);
syncCaptureControls();
if (!voiceAvailable) {
  $('status').textContent = voiceUnavailable;
  captureStatus.textContent = voiceUnavailable;
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false});$('install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true}};if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(e=>log('Cache offline indisponível'));
