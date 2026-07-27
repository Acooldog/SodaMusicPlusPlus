export function createDownloadEventStream({ window, url, onEvent, debugLog }) {
  let source;
  let retryTimer;

  function connect() {
    if (source || typeof window.EventSource !== 'function') return;
    try {
      const nextSource = new window.EventSource(url);
      source = nextSource;
      nextSource.addEventListener('open', () => debugLog('download-events-open'));
      for (const eventName of ['download-started', 'download-progress', 'download-waiting', 'download-completed', 'download-failed']) {
        nextSource.addEventListener(eventName, event => {
          try {
            onEvent(eventName, JSON.parse(event.data || '{}'));
          } catch (error) {
            debugLog('download-events-parse-error', {
              eventName,
              message: error?.message || String(error),
            });
          }
        });
      }
      nextSource.onerror = () => {
        if (source !== nextSource) return;
        nextSource.close();
        source = undefined;
        debugLog('download-events-error');
        retryTimer ||= window.setTimeout(() => {
          retryTimer = undefined;
          connect();
        }, 2500);
      };
    } catch (error) {
      debugLog('download-events-init-error', { message: error?.message || String(error) });
    }
  }

  return { connect };
}
