// Bound bootstrap waits without treating an unavailable backend as a revoked session.
export function isTransientBackendError(error) {
  return error?.status >= 500 || [408, 429].includes(error?.status) ||
    ['AuthRetryableFetchError', 'AbortError', 'TimeoutError'].includes(error?.name);
}

export async function backendDeadline(operation, milliseconds = 10000) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(() => operation(controller.signal)),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('backend_unavailable'));
          controller.abort();
        }, milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
