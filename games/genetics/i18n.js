// Locale boot. Rules only emit stable keys; both tables load so the language can switch live.
(() => {
  const requested = new URLSearchParams(location.search).get('lang');
  const base = document.currentScript.src;
  const load = (lang) => fetch(new URL(`i18n/${lang}.json`, base)).then((r) => {
    if (!r.ok) throw new Error(`Cannot load locale ${lang}: HTTP ${r.status}`);
    return r.json();
  });
  window.GAI18n = Promise.all([load('en'), load('zh-CN')]).then(([en, zh]) => {
    const tables = { en, 'zh-CN': zh };
    const I = {
      lang: requested === 'zh-CN' ? 'zh-CN' : 'en',
      t(key, vars = {}) {
        const table = tables[I.lang];
        if (!Object.hasOwn(table, key)) throw new Error(`Missing ${I.lang} translation: ${key}`);
        return table[key].replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
      },
      has: (key) => Object.hasOwn(tables[I.lang], key),
      set(lang) {
        I.lang = lang;
        document.documentElement.lang = lang;
        const url = new URL(location.href);
        url.searchParams.set('lang', lang);
        history.replaceState(null, '', url);
        for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = I.t(el.dataset.i18n);
      },
    };
    I.set(I.lang);
    return I;
  });
})();
