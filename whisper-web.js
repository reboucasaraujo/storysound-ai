const $ = id => document.getElementById(id);
const load = $('load');
const device = $('device');
const run = $('run');
const audioFile = $('audio');
const loading = $('loading');
const status = $('result-status');
const report = $('report');
const copy = $('copy');

let worker;
let pending;
let ready;
let busy = false;
const seconds = ms => (ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const backend = name => name === 'webgpu' ? 'WebGPU' : 'CPU (WASM)';

function syncControls() {
  device.disabled = busy;
  load.disabled = busy;
  audioFile.disabled = busy;
  run.disabled = busy || !ready || !audioFile.files.length;
  copy.disabled = !report.value;
}

function resetWorker() {
  worker?.terminate();
  worker = undefined;
  ready = undefined;
}

function send(command, data, timeout, transfer = []) {
  return new Promise((resolve, reject) => {
    try {
      worker ??= new Worker(new URL('./whisper-web-worker.js?v=1', import.meta.url), { type: 'module' });
      const timer = setTimeout(() => {
        pending = undefined;
        resetWorker();
        reject(new Error('O navegador não concluiu o teste no tempo disponível.'));
      }, timeout);
      pending = (error, result) => {
        clearTimeout(timer);
        pending = undefined;
        if (error) reject(new Error(error));
        else resolve(result);
      };
      worker.onmessage = ({ data: message }) => {
        if (message.type === 'status') loading.textContent = message.text;
        else if (message.type === 'error') pending?.(message.error);
        else pending?.(null, message);
      };
      worker.onerror = event => {
        event.preventDefault();
        pending?.(event.message || 'Falha ao iniciar o processamento no navegador.');
        resetWorker();
      };
      worker.postMessage({ command, ...data }, transfer);
    } catch (error) {
      if (pending) pending(error.message);
      else reject(error);
      resetWorker();
    }
  });
}

function save(text) {
  report.value = [report.value, text].filter(Boolean).join('\n\n');
}

device.onchange = () => {
  resetWorker();
  loading.textContent = '';
  syncControls();
};
audioFile.onchange = syncControls;

load.onclick = async () => {
  if (ready) resetWorker();
  busy = true;
  syncControls();
  loading.textContent = 'Preparando a biblioteca…';
  const started = performance.now();
  try {
    const result = await send('load', { choice: device.value }, 360000);
    ready = { ...result, loadingMs: performance.now() - started };
    loading.textContent = 'Whisper pronto · ' + backend(ready.backend) + ' · ' + seconds(ready.loadingMs) + ' s.';
  } catch (error) {
    resetWorker();
    loading.textContent = 'Não foi possível carregar o Whisper. ' + error.message;
    save('Falha de carregamento · ' + device.options[device.selectedIndex].text + '\n' + error.message);
  } finally {
    busy = false;
    syncControls();
  }
};

async function readMono16k(file) {
  if (file.size > 25 * 1024 * 1024) throw new Error('Escolha um arquivo menor que 25 MB.');
  const context = new OfflineAudioContext(1, 1, 16000);
  let buffer;
  try {
    buffer = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error('Não foi possível abrir este áudio. Experimente o arquivo M4A original ou um WAV.');
  }
  if (!buffer.length || buffer.duration > 30) throw new Error('Escolha um áudio de até 30 segundos.');
  const mono = new Float32Array(buffer.length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let index = 0; index < mono.length; index++) mono[index] += samples[index] / buffer.numberOfChannels;
  }
  return { mono, durationMs: buffer.duration * 1000 };
}

run.onclick = async () => {
  const file = audioFile.files[0];
  if (!file || !ready) return;
  const engine = ready;
  busy = true;
  syncControls();
  status.textContent = 'Preparando o áudio…';
  try {
    const decodeStart = performance.now();
    const { mono, durationMs } = await readMono16k(file);
    const decodeMs = performance.now() - decodeStart;
    status.textContent = 'Transcrevendo no aparelho…';
    const result = await send('transcribe', { audio: mono }, 120000, [mono.buffer]);
    save([
      'Whisper Small · ' + backend(engine.backend),
      'Carregamento do modelo: ' + seconds(engine.loadingMs) + ' s',
      'Duração do áudio: ' + seconds(durationMs) + ' s',
      'Preparação do áudio: ' + seconds(decodeMs) + ' s',
      'Transcrição: ' + seconds(result.processingMs) + ' s',
      'Texto bruto: ' + (result.text || '(sem texto)')
    ].join('\n'));
    status.textContent = 'Transcrição concluída.';
  } catch (error) {
    status.textContent = error.message;
    save('Falha na transcrição · ' + backend(engine.backend) + '\n' + error.message);
  } finally {
    busy = false;
    syncControls();
  }
};

copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(report.value);
    $('copy-status').textContent = 'Diagnóstico copiado.';
  } catch {
    report.focus();
    report.select();
    $('copy-status').textContent = 'Use Copiar no menu do aparelho.';
  }
};
syncControls();
