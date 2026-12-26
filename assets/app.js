(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const create = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = String(text);
    return node;
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#' + name);
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  }
  const getPref = key => {
    try { return localStorage.getItem('yueyu.' + key); } catch { return null; }
  };
  function setPref(key, value) {
    try { localStorage.setItem('yueyu.' + key, value); return true; } catch { return false; }
  }
  function getSaved() {
    try {
      const parsed = JSON.parse(getPref('saved'));
      if (Array.isArray(parsed)) return new Set(parsed.filter(id => typeof id === 'string'));
    } catch {}
    return new Set();
  }
  const clean = value => typeof value === 'string' ? value.trim() : '';
  const fold = str => str.normalize('NFKC').toLowerCase();
  const presets = ['desk', 'window', 'train', 'bike', 'camera', 'beach', 'coast', 'night'];
  function safeLink(value) {
    const raw = clean(value);
    if (!raw || /[\u0000-\u001f\\]/.test(raw) || raw.startsWith('#')) return '';
    try {
      if (/^https?:\/\//i.test(raw)) return new URL(raw).href;
      if (/^([a-z][\w+.-]*:|\/\/)/i.test(raw)) return '';
      return raw;
    } catch { return ''; }
  }
  function prepare(items) {
    const used = new Set();
    return items.flatMap((item, index) => {
      if (!item || typeof item !== 'object') return [];
      const title = clean(item.title);
      const date = clean(item.date);
      const url = safeLink(item.url);
      const id = clean(item.id) || url;
      const body = Array.isArray(item.body) ? item.body.map(clean).filter(Boolean) : [];
      const stamp = Date.parse(date);
      if (!title || !id || used.has(id) || (!url && !body.length) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(stamp) ||
          new Date(stamp).toISOString().slice(0, 10) !== date) return [];
      used.add(id);
      const category = clean(item.category) || '未分类';
      const summary = clean(item.summary);
      const external = /^https?:/i.test(url);
      const source = clean(item.source) || (external ? new URL(url).hostname : '');
      const cover = safeLink(item.cover) || presets[index % presets.length];
      const keywords = Array.isArray(item.tags) ? item.tags.map(clean).join(' ') : '';
      const search = fold([title, summary, category, source, keywords].join(' '));
      const href = url || '#post/' + encodeURIComponent(id);
      return [{title, date, href, id, category, source, summary, cover, body, search, external}];
    }).sort((a, b) => b.date.localeCompare(a.date));
  }
  const config = window.ARTICLE_SITE || {};
  const raw = Array.isArray(config.articles) ? config.articles : [];
  const articles = prepare(raw);
  const siteName = clean(config.name) || '阅屿';
  const categories = [...new Set(articles.map(a => a.category))];
  const pageSize = Number.isInteger(config.pageSize) && config.pageSize > 0 ? config.pageSize : 9;
  const headings = { home: '最新文章', archive: '文章归档', saved: '我的收藏' };
  const saved = getSaved();
  const query = byId('query');
  const results = byId('results');
  let view = 'home';
  let category = '';
  let limit = pageSize;
  let layout = getPref('layout') === 'list' ? 'list' : 'grid';
  let toastTimer;
  let reading = false;
  let previousScroll = 0;

  function toast(message) {
    const status = byId('toast');
    status.hidden = false;
    status.textContent = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { status.hidden = true; }, 2200);
  }
  function updateTheme() {
    const dark = document.documentElement.dataset.theme === 'dark';
    const label = dark ? '切换至日间模式' : '切换至夜间模式';
    byId('theme').title = label;
    byId('theme').setAttribute('aria-label', label);
    byId('theme-color').content = dark ? '#142138' : '#ffffff';
  }
  byId('theme').addEventListener('click', () => {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    setPref('theme', root.dataset.theme);
    updateTheme();
  });
  updateTheme();

  function bookmark(article) {
    const button = create('button', 'save');
    button.type = 'button';
    button.append(icon('bookmark'));
    const sync = () => {
      const on = saved.has(article.id);
      button.setAttribute('aria-pressed', String(on));
      button.title = on ? '取消收藏' : '收藏文章';
      button.setAttribute('aria-label', button.title + '《' + article.title + '》');
    };
    sync();
    button.addEventListener('click', () => {
      const on = !saved.has(article.id);
      if (on) saved.add(article.id);
      else saved.delete(article.id);
      sync();
      const ok = setPref('saved', JSON.stringify([...saved]));
      toast((on ? '已加入收藏' : '已取消收藏') + (ok ? '' : '（仅本次打开有效）'));
      if (!reading && view === 'saved') {
        const buttons = [...results.querySelectorAll('.save')];
        const index = buttons.indexOf(button);
        render();
        const next = results.querySelectorAll('.save');
        (next[index] || next[index - 1] || byId('reset')).focus({preventScroll:true});
      }
    });
    return button;
  }
  function tag(article) {
    const label = create('span', 'tag', article.category);
    label.dataset.tint = ['blue', 'orange', 'green', 'purple'][categories.indexOf(article.category) % 4];
    return label;
  }
  function dateLabel(article, short = false) {
    const date = create('time');
    date.dateTime = article.date;
    if (!short) date.append(icon('calendar'));
    date.append(short ? article.date.slice(5) : article.date);
    return date;
  }
  function cover(article) {
    const holder = create('div', 'cover');
    holder.setAttribute('aria-hidden', 'true');
    function paint(name) {
      const image = create('div', 'cover-art');
      image.dataset.art = name;
      holder.replaceChildren(image);
    }
    if (presets.includes(article.cover)) {
      paint(article.cover);
    } else {
      const image = create('img', 'cover-art');
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => paint('coast'), {once:true});
      image.src = article.cover;
      holder.append(image);
    }
    return holder;
  }
  function linkTo(article, cls) {
    const link = create('a', cls);
    link.href = article.href;
    if (article.external) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    if (article.href.startsWith('#post/')) {
      link.addEventListener('click', () => { previousScroll = window.scrollY; });
    }
    return link;
  }
  function card(article) {
    const box = create('article', 'card');
    const link = linkTo(article, 'card-link');
    const copy = create('div', 'copy');
    const meta = create('div', 'meta');
    meta.append(tag(article), dateLabel(article));
    copy.append(meta, create('h3', '', article.title));
    if (article.summary) copy.append(create('p', '', article.summary));
    if (article.source) {
      const source = create('div', 'source');
      source.append(icon('external'), article.source);
      copy.append(source);
    }
    link.append(cover(article), copy);
    box.append(link, bookmark(article));
    return box;
  }
  function archive(items) {
    let month, list;
    for (const article of items) {
      if (month !== article.date.slice(0, 7)) {
        month = article.date.slice(0, 7);
        const section = create('section');
        list = create('ul');
        section.append(create('h3', '', month.slice(0, 4) + ' 年 ' + Number(month.slice(5)) + ' 月'), list);
        results.append(section);
      }
      const row = create('li');
      const link = linkTo(article);
      link.append(dateLabel(article, true), create('span', '', article.title), tag(article));
      row.append(link, bookmark(article));
      list.append(row);
    }
  }
  function matching(all, scope, filter, value) {
    const words = fold(value.trim()).split(/\s+/).filter(Boolean);
    return all.filter(item =>
      (scope !== 'saved' || saved.has(item.id)) &&
      (!filter || item.category === filter) &&
      words.every(word => item.search.includes(word))
    );
  }
  function showEmpty(isFiltered) {
    const noItems = !articles.length;
    const noSaved = !noItems && view === 'saved' && !isFiltered;
    byId('empty-title').textContent = noItems ? '暂无文章' : noSaved ? '还没有收藏' : '没有找到匹配的文章';
    byId('empty-description').textContent = noItems ? '有新文章时会显示在这里。' :
      noSaved ? '点击文章上的书签图标，即可保存在本机浏览器中。' : '可以换个关键词，或试试其他分类。';
    byId('reset').hidden = noItems;
    byId('reset').textContent = noSaved ? '浏览最新文章' : '清除筛选';
    byId('empty').querySelector('use').setAttribute('href', noSaved ? '#bookmark' : '#search');
  }
  function render() {
    const found = matching(articles, view, category, query.value);
    const searchActive = !!query.value.trim();
    const isArchive = view === 'archive';
    const group = isArchive ? 'archive' : layout;
    byId('section-title').textContent = searchActive && view === 'home' ? '搜索结果' : headings[view];
    byId('count').textContent = '共找到 ' + found.length + ' 篇文章';
    byId('clear').hidden = !query.value;
    byId('shortcut').hidden = !!query.value;
    byId('views').hidden = isArchive;
    byId('categories').hidden = categories.length < 2;
    for (const button of document.querySelectorAll('[data-layout]')) {
      button.setAttribute('aria-pressed', String(button.dataset.layout === layout));
    }
    for (const button of byId('categories').children) {
      button.setAttribute('aria-pressed', String(button.dataset.filter === category));
    }
    let note = '';
    if (!Array.isArray(config.articles)) note = '文章数据未能加载，请检查 articles.js 文件。';
    else if (articles.length < raw.length) note = '部分文章的数据不完整或重复，已跳过。';
    else if (view === 'saved' && found.length) note = '收藏仅保存在当前浏览器中。';
    byId('notice').textContent = note;
    byId('notice').hidden = !note;
    byId('empty').hidden = !!found.length;
    byId('more').hidden = isArchive || found.length <= limit;
    if (!found.length) showEmpty(searchActive || !!category);
    results.className = group;
    results.replaceChildren();
    if (isArchive) archive(found);
    else results.append(...found.slice(0, limit).map(card));
  }

  function resetFilters() {
    query.value = '';
    category = '';
    limit = pageSize;
  }
  function showArticle(article) {
    reading = true;
    byId('directory').hidden = true;
    byId('reader').hidden = false;
    byId('back').href = '#' + view;
    const title = byId('reader-title');
    if (!article) {
      title.textContent = '文章已移动或不存在';
      byId('reader-meta').replaceChildren();
      byId('reader-cover').replaceChildren();
      byId('reader-body').replaceChildren();
    } else {
      title.textContent = article.title;
      byId('reader-meta').replaceChildren(tag(article), dateLabel(article), bookmark(article));
      byId('reader-cover').replaceChildren(cover(article));
      byId('reader-body').replaceChildren(...article.body.map(p => create('p', '', p)));
    }
    document.title = title.textContent + ' · ' + siteName;
    window.scrollTo(0, 0);
    title.focus({preventScroll:true});
  }
  function route(initial = false) {
    const hash = location.hash.slice(1);
    if (hash.startsWith('post/')) {
      showArticle(articles.find(item => item.href === '#' + hash));
      return;
    }
    if (hash === 'main' && !initial && !reading) return;
    const next = Object.hasOwn(headings, hash) ? hash : 'home';
    const restore = reading && view === next;
    if (!restore) resetFilters();
    view = next;
    reading = false;
    byId('directory').hidden = false;
    byId('reader').hidden = true;
    for (const link of document.querySelectorAll('[data-view]')) {
      if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    document.title = siteName + ' · ' + (view === 'home' ? '文章导航' : headings[view]);
    render();
    if (hash === 'main') byId('main').scrollIntoView();
    else if (!initial) window.scrollTo(0, restore ? previousScroll : 0);
  }

  for (const name of ['', ...categories]) {
    const button = create('button', '', name || '全部');
    button.type = 'button';
    button.dataset.filter = name;
    button.addEventListener('click', () => { category = name; limit = pageSize; render(); });
    byId('categories').append(button);
  }
  for (const button of document.querySelectorAll('[data-layout]')) {
    button.addEventListener('click', () => {
      layout = button.dataset.layout;
      setPref('layout', layout);
      render();
    });
  }
  byId('search-form').addEventListener('submit', event => {
    event.preventDefault();
    render();
    query.blur();
    byId('main').scrollIntoView({block:'start'});
    byId('main').focus({preventScroll:true});
  });
  query.addEventListener('input', () => { limit = pageSize; render(); });
  byId('clear').addEventListener('click', () => { query.value = ''; limit = pageSize; render(); query.focus(); });
  document.addEventListener('keydown', event => {
    if (reading || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    if (event.key === '/' && document.activeElement !== query) {
      event.preventDefault();
      query.focus();
    }
    if (event.key === 'Escape' && document.activeElement === query) {
      event.preventDefault();
      query.value = '';
      limit = pageSize;
      render();
      query.blur();
    }
  });
  byId('more').addEventListener('click', () => {
    const start = limit;
    limit += pageSize;
    render();
    results.children[start]?.querySelector('a')?.focus({preventScroll:true});
  });
  byId('reset').addEventListener('click', () => {
    if (view === 'saved' && !query.value.trim() && !category) location.hash = 'home';
    else { resetFilters(); render(); }
  });
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    link.addEventListener('click', event => {
      if (link.hash === location.hash && link.hash !== '#main') {
        event.preventDefault();
        route();
      }
    });
  }
  window.addEventListener('hashchange', () => route());
  for (const label of document.querySelectorAll('[data-sitename]')) label.textContent = siteName;
  byId('year').textContent = String(new Date().getFullYear());
  route(true);
})();
