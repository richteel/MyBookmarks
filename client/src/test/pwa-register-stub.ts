// Stand-in for vite-plugin-pwa's generated module, which only exists in a Vite build or dev server.
// Tests always see "no new version waiting".
export function useRegisterSW() {
  return {
    needRefresh: [false, () => undefined],
    offlineReady: [false, () => undefined],
    updateServiceWorker: async () => undefined,
  };
}
