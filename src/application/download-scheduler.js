export function createDownloadScheduler({ concurrency = 3, run, onChange } = {}) {
  const queue = [];
  let active = 0;
  let limit = Math.max(1, Math.min(8, Number(concurrency) || 3));

  function pump() {
    while (active < limit && queue.length) {
      const task = queue.shift();
      active += 1;
      onChange?.({ active, queued: queue.length, limit });
      Promise.resolve(run(task)).then(task.resolve, task.reject).finally(() => {
        active -= 1;
        onChange?.({ active, queued: queue.length, limit });
        pump();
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
    setConcurrency(value) {
      limit = Math.max(1, Math.min(8, Number(value) || 3));
      pump();
      onChange?.({ active, queued: queue.length, limit });
    },
    snapshot: () => ({ active, queued: queue.length, limit }),
  };
}
