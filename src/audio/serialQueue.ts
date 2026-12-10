// Fila que executa uma tarefa por vez, na ordem em que chegaram.
// Usada para o inicio e a parada da captura: se o usuario sai da tela
// enquanto o microfone ainda esta abrindo, a parada espera a abertura
// terminar e so entao roda. Assim uma gravacao antiga nunca fica ligada,
// e nunca para uma gravacao nova.

export type SerialQueue = {
  run: <T>(task: () => Promise<T>) => Promise<T>;
};

export function createSerialQueue(): SerialQueue {
  let tail: Promise<unknown> = Promise.resolve();

  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      const result = tail.then(task, task);
      // a fila segue mesmo se uma tarefa falhar
      tail = result.catch(() => {});
      return result;
    },
  };
}
