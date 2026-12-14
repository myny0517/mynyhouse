// Expose the pure game before the locale tables and the 3D ward finish loading.
(() => {
  const query = new URLSearchParams(location.search);
  const seed = Number(query.get('seed')) || 1;
  const kernel = window.GAKernel(window.GAME_RULES);
  kernel.api.reset(seed);
  window.__GA__ = kernel.api;
  window.__GA_READY__ = false;
  window.GAWard = { query, seed, kernel };

  // Load the view separately so the document and rules can finish loading first.
  document.addEventListener('DOMContentLoaded', () => { import('./main.js'); }, { once: true });
})();
