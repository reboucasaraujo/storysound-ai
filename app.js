const $=id=>document.getElementById(id);let ctx,master,ambientBus,rec,active=false,speechDetected=false,ambientNode=null,ambientName='',last=new Map(),installPrompt;const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const ambientSpeechGain = 0.22;

function ambientVolume() {
  return Number($('ambient-volume').value) / 100 * 0.2 * (speechDetected ? ambientSpeechGain : 1);
}

function setBusVolume(bus, value, timeConstant) {
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setTargetAtTime(value, now, timeConstant);
}

function setSpeechDetected(detected) {
  if (speechDetected === detected) return;
  speechDetected = detected;
  if (ambientBus) setBusVolume(ambientBus, ambientVolume(), detected ? 0.025 : 0.18);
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
  passos: 1, 'passos-2': 1, porta: 1, passaros: 1, trovao: 1,
  chuva: 0.48, mar: 0.48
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
  const response = await fetch(`audio/${name}.wav`, { signal: AbortSignal.timeout(3200) });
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
  n.connect(g).connect(loop ? ambientBus : master);
  if (!loop) playingEffects.add(n);
  n.onended = () => {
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
  gato: () => tone(700, 300, 0.65, 0, 'triangle'),
  sino: () => { tone(880, 870, 1); tone(1320, 1310, 0.7, 0, 'sine', 0.12); },
  agua: () => noise(1.2, 2300, 0.35),
  vento: () => noise(2, 500, 0.4),
  cavalo: () => { for (let i = 0; i < 6; i++) tone(100, 45, 0.09, i * 0.16, 'triangle'); },
  risada: () => { for (let i = 0; i < 4; i++) tone(440, 300, 0.15, i * 0.2, 'triangle'); }
};
function stopAmbient() {
  if (!ambientNode) return;
  const { n, g } = ambientNode;
  const now = ctx.currentTime;
  g.gain.cancelAndHoldAtTime(now);
  g.gain.setTargetAtTime(0, now, 0.15);
  n.stop(now + 0.7);
  ambientNode = null;
  log('Fim: ' + ambientName);
  ambientName = '';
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
  log('Ambiente: ' + name);
}

const rules=[['latido',/\b(latiu|latiram|latindo|latido|começ(?:ou|aram) a latir)\b/],['uivo',/\b(uivou|uivaram|uivando|uivo|começ(?:ou|aram) a uivar)\b/],['passaros',/\b(cantaram|piaram|piou|chilrearam)\b/],['batidas',/\b(?:bateu|bateram|batia|batiam) (?:na|à) porta\b|\bbatidas? (?:na|à) porta\b/],['trovao',/trovejou|trov[aã]o|trovões/],['porta',/porta (rangeu|se abriu|abriu)/],['gato',/miou|miando/],['sino',/sino (tocou|soou)|badaladas/],['passos',/passos|caminhou|correu/],['agua',/mergulhou|espirrou água/],['vento',/vento soprou|ventania/],['cavalo',/galopou|galopando/],['risada',/gargalhou|deu uma risada/]];
function process(text, receivedAt) {
  $('transcript').textContent = text;
  let count = 0;
  for (const clause of text.toLowerCase().split(/[.!?;,]+|\bmas\b/)) {
    if (/\b(não|nunca|nem|imaginou|sonhou|talvez|se pudesse)\b/.test(clause)) continue;
    if (ambientEndRules[ambientName]?.test(clause)) {
      stopAmbient();
      continue;
    }
    if (/chuva começou|começou a chover|chovia|chuva caía|estava chovendo/.test(clause)) ambience('chuva');
    else if (/ondas do mar|à beira do mar/.test(clause)) ambience('mar');
    else if (/vento soprava/.test(clause)) ambience('vento');

    if (!$('effects').checked) continue;
    const mode = $('intensity').value;
    for (const [name, rule] of rules) {
      if (count >= (mode === 'rich' ? 3 : 1)) break;
      const wolfHowl = name === 'uivo' && /\blobos?\b/.test(clause)
        && /\b(?:uvou|ivou|i vou|u vou)\b/.test(clause);
      if (!rule.test(clause) && !wolfHowl) continue;
      if (mode === 'soft' && ['passos', 'risada', 'vento'].includes(name)) continue;
      const now = performance.now();
      if (now - (last.get(name) ?? -Infinity) < (mode === 'rich' ? 1800 : 4500)) continue;

      if (Object.hasOwn(recordingLevels, name)) {
        if (!playRecording(name)) continue;
      } else {
        sounds[name]();
      }

      last.set(name, now);
      count++;
      const timing = receivedAt === undefined ? '' :
        ' · transcrição → agendamento: ' + Math.round(performance.now() - receivedAt) + ' ms';
      log('Efeito: ' + name + timing);
    }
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

function finishReading(status) {
  active = false;
  rec = null;
  setSpeechDetected(false);
  stopRecordedEffects();
  stopAmbient();
  $('start').textContent = '🎙 Iniciar leitura';
  $('status').textContent = status;
}

$('start').onclick = async () => {
  if (active) {
    const session = rec;
    finishReading('Sessão encerrada');
    session.abort();
    return;
  }
  if (!SR) {
    $('status').textContent = 'Reconhecimento indisponível. Use Chrome Android ou o teste de texto.';
    return;
  }

  const button = $('start');
  button.disabled = true;
  $('status').textContent = 'Preparando sons…';
  try {
    await prepareAudio();
    const session = new SR();
    session.lang = 'pt-BR';
    session.continuous = true;
    session.interimResults = true;
    session.onspeechstart = () => { if (rec === session) setSpeechDetected(true); };
    session.onspeechend = () => { if (rec === session) setSpeechDetected(false); };
    session.onresult = event => {
      if (rec !== session) return;
      const receivedAt = performance.now();
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) process(result[0].transcript, receivedAt);
        else $('transcript').textContent = result[0].transcript;
      }
    };
    session.onerror = event => {
      if (rec !== session) return;
      log('Microfone: ' + event.error);
      if (['not-allowed', 'service-not-allowed', 'audio-capture', 'network'].includes(event.error)) {
        finishReading('Erro: ' + event.error);
      }
    };
    session.onend = () => {
      if (rec !== session) return;
      setSpeechDetected(false);
      try { session.start(); } catch { finishReading('Sessão encerrada'); }
    };
    session.start();
    rec = session;
    active = true;
    last.clear();
    button.textContent = '■ Encerrar leitura';
    $('status').textContent = recordings.size === Object.keys(recordingLevels).length
      ? 'Escutando…'
      : 'Escutando… Algumas gravações estão indisponíveis.';
  } catch {
    finishReading('Não foi possível iniciar a leitura.');
  } finally {
    button.disabled = false;
  }
};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false});$('install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true}};if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(e=>log('Cache offline indisponível'));
