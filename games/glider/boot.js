// Expose the pure game before the locale, 3D renderer and audio finish loading.
(() => {
  const query = new URLSearchParams(location.search);
  const seed = Number(query.get('seed')) || 1;
  const kernel = window.GAKernel(window.GAME_RULES);
  kernel.api.reset(seed);
  window.__GA__ = kernel.api;
  const flight = window.GAGlide = { query, seed, kernel, task: null };
  kernel.on((event, descriptor) => {
    if (event === 'reset') flight.task = descriptor ?? null;
    if (event === 'restore') flight.task = null;
  });
})();
