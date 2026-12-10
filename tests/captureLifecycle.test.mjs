// Testes do ciclo de vida da captura (sem Android): o microfone nao pode ficar
// ligado depois de sair da tela, nem parar quando uma sessao nova acabou de abrir.
// O "efeito" abaixo reproduz o que o hook faz com a fila. Rodar: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSerialQueue } from "../src/audio/serialQueue.ts";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Gravador de mentira: uma instancia so, como na biblioteca. Abrir demora.
function fakeRecorder({ openMs = 20, failOn = [] } = {}) {
  const r = {
    live: 0,
    starts: 0,
    stops: 0,
    maxLive: 0,
    async startRecording() {
      r.starts += 1;
      const n = r.starts;
      await wait(openMs);
      if (failOn.includes(n)) throw new Error("falha ao abrir");
      r.live += 1;
      r.maxLive = Math.max(r.maxLive, r.live);
    },
    async stopRecording() {
      r.stops += 1;
      r.live = 0;
    },
  };
  return r;
}

// Mesma estrutura do efeito em usePitchDetectorFinal.ts
function mount(queue, recorder) {
  let cancelled = false;
  const start = async () => {
    if (cancelled) return;
    try {
      await recorder.startRecording();
    } catch {
      /* o hook mostra o erro na tela */
    }
  };
  queue.run(start);
  return () => {
    cancelled = true;
    queue.run(() => recorder.stopRecording().catch(() => {}));
  };
}

test("sair da tela enquanto o microfone abre: nada fica ligado", async () => {
  const q = createSerialQueue();
  const rec = fakeRecorder();
  const unmount = mount(q, rec);
  await wait(5); // ainda abrindo
  unmount();
  await wait(100);
  assert.equal(rec.live, 0);
});

test("reiniciar logo depois (config mudou): fica so a sessao nova ligada", async () => {
  const q = createSerialQueue();
  const rec = fakeRecorder();
  const unmountA = mount(q, rec);
  await wait(5);
  unmountA();
  mount(q, rec); // sessao B
  await wait(150);
  assert.equal(rec.live, 1);
  assert.equal(rec.maxLive, 1);
});

test("varias trocas seguidas: so a ultima sessao fica ligada", async () => {
  const q = createSerialQueue();
  const rec = fakeRecorder();
  const un1 = mount(q, rec);
  un1();
  const un2 = mount(q, rec);
  un2();
  mount(q, rec);
  await wait(250);
  assert.equal(rec.live, 1);
  assert.equal(rec.maxLive, 1);
});

test("sessao cancelada antes de comecar nem abre o microfone", async () => {
  const q = createSerialQueue();
  const rec = fakeRecorder({ openMs: 40 });
  const unA = mount(q, rec); // comeca a abrir
  await wait(5);
  unA();
  const unB = mount(q, rec); // espera na fila
  unB(); // cancelada antes de comecar
  await wait(250);
  assert.equal(rec.starts, 1);
  assert.equal(rec.live, 0);
});

test("falha ao abrir nao trava a fila: a proxima sessao abre", async () => {
  const q = createSerialQueue();
  const rec = fakeRecorder({ failOn: [1] });
  const unA = mount(q, rec);
  await wait(50);
  unA();
  mount(q, rec);
  await wait(150);
  assert.equal(rec.live, 1);
});

test("a fila executa na ordem e segue depois de erro", async () => {
  const q = createSerialQueue();
  const out = [];
  const a = q.run(async () => {
    await wait(20);
    out.push("a");
  });
  const b = q.run(async () => {
    out.push("b");
    throw new Error("x");
  });
  const c = q.run(async () => {
    out.push("c");
  });
  await a;
  await assert.rejects(b);
  await c;
  assert.deepEqual(out, ["a", "b", "c"]);
});
