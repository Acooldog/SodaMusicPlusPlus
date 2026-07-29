export function createDownloadScheduler({ concurrency = 1, run, onChange } = {}) {
  const queue = [];
  let active = 0;
  const limit = Math.max(1, Math.min(8, Number(concurrency) || 1));
  let paused = false;

  function pump() {
    while (!paused && active < limit && queue.length) {
      const task = queue.shift();
      active += 1;
      onChange?.({ active, queued: queue.length, limit });
      Promise.resolve().then(() => run(task)).then(result => {
        active -= 1;
        onChange?.({ active, queued: queue.length, limit });
        pump();
        task.resolve(result);
      }, error => {
        active -= 1;
        onChange?.({ active, queued: queue.length, limit });
        pump();
        task.reject(error);
      });
    }
  }

  return {
    enqueue(task) {
      return new Promise((resolve, reject) => {
        queue.push({ ...task, resolve, reject });
        onChange?.({ active, queued: queue.length, limit });
        pump();
      });
    },
    pause() {
      paused = true;
      onChange?.({ active, queued: queue.length, limit, paused });
    },
    resume() {
      paused = false;
      pump();
      onChange?.({ active, queued: queue.length, limit, paused });
    },
    cancelQueued() {
      while (queue.length) queue.shift().resolve({ cancelled: true });
      onChange?.({ active, queued: queue.length, limit, paused });
    },
    snapshot: () => ({ active, queued: queue.length, limit, paused }),
  };
}
