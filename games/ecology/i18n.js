// Locale boot: both tables load up front so the language can switch live without losing the run.
(() => {
  const requested = new URLSearchParams(location.search).get('lang');
  const base = document.currentScript.src;
  const load = (lang) => fetch(new URL(`i18n/${lang}.json`, base)).then((response) => {
    if (!response.ok) throw new Error(`Cannot load locale ${lang}: HTTP ${response.status}`);
    return response.json();
  });
  // The switch names the other language in its own script (an endonym), so it is not in the tables.
  const OTHER = { en: '中文', 'zh-CN': 'EN' };
  window.GAI18n = Promise.all([load('en'), load('zh-CN')]).then(([en, zh]) => {
    const tables = { en, 'zh-CN': zh };
    const api = {
      lang: requested === 'zh-CN' ? 'zh-CN' : 'en',
      t(key, vars = {}) {
        const table = tables[api.lang];
        if (!Object.hasOwn(table, key)) throw new Error(`Missing ${api.lang} translation: ${key}`);
        return table[key].replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
      },
      set(lang) {
        api.lang = lang;
        document.documentElement.lang = lang;
        const url = new URL(location.href);
        url.searchParams.set('lang', lang);
        history.replaceState(null, '', url);
        for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = api.t(el.dataset.i18n);
        const toggle = document.getElementById('locale');
        if (toggle) toggle.textContent = OTHER[lang];
        document.title = api.t('title');
      },
    };
    api.set(api.lang);
    return api;
  });
})();
