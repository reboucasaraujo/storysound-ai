const transformersUrl = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const model = 'onnx-community/whisper-small';
const revision = '36050c46d777d46dc4b5f43f6d90574fc38f8732';
let recognizer;
let active = false;

function progress(text) {
  self.postMessage({ type: 'status', text });
}

async function loadModel(choice) {
  const { pipeline, env } = await import(transformersUrl);
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  let adapter;
  if (choice !== 'wasm') {
    try { adapter = await navigator.gpu?.requestAdapter(); } catch {}
  }
  const target = adapter ? 'webgpu' : 'wasm';

  function create(device) {
    progress(device === 'webgpu' ? 'Carregando o modelo para WebGPU…' : 'Carregando o modelo para CPU…');
    return pipeline('automatic-speech-recognition', model, {
      revision, device, dtype: 'q8',
      progress_callback: event => {
        if (event.status === 'progress' && Number.isFinite(event.progress)) {
          const file = event.file?.split('/').at(-1) || 'modelo';
          progress('Baixando ' + file + ' · ' + Math.floor(event.progress) + '%');
        } else if (event.status === 'ready') {
          progress('Preparando o modelo…');
        }
      }
    });
  }

  try {
    recognizer = await create(target);
    return target;
  } catch (error) {
    if (target !== 'webgpu') throw error;
    progress('WebGPU indisponível para este modelo. Tentando CPU…');
    recognizer = await create('wasm');
    return 'wasm';
  }
}

self.onmessage = async ({ data }) => {
  if (active) return;
  active = true;
  try {
    if (data.command === 'load') {
      const backend = await loadModel(data.choice);
      self.postMessage({ type: 'ready', backend });
    } else if (data.command === 'transcribe' && recognizer) {
      const started = performance.now();
      const result = await recognizer(data.audio, { language: 'portuguese', task: 'transcribe' });
      self.postMessage({ type: 'result', text: result.text.trim(), processingMs: performance.now() - started });
    } else {
      throw new Error('Carregue o modelo antes de transcrever.');
    }
  } catch (error) {
    self.postMessage({ type: 'error', error: error.message || String(error) });
  } finally {
    active = false;
  }
};
