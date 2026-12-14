// Expose the pure game before the locale, 3D renderer and shaders finish loading; __GA_READY__ flips after the first placed frame.
(() => {
  const query = new URLSearchParams(location.search);
  const seed = Number(query.get('seed')) || 1;
  const kernel = window.GAKernel(window.GAME_RULES);
  kernel.api.reset(seed);
  window.__GA__ = kernel.api;
  // Not ready for players until main.js has drawn the town and pinned every control to it once.
  window.__GA_READY__ = false;
  window.GARange = { query, seed, kernel };
})();
