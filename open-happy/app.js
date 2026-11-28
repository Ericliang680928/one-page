(function () {
'use strict';
var KEY = 'kaixi-site-draft-v1';
var HEAD_STATIC = __HEAD__;
var $ = function (id) { return document.getElementById(id); };
var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
var hashStr = function (s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var IMG_RE = /^(assets\/[\w.\-]+|\/_blob\/[^\s"'<>]+|data:image\/[\w+.\-]+;base64,[A-Za-z0-9+\/=]+)$/;
var safeImg = function (u) { return typeof u === 'string' && IMG_RE.test(u) ? u : ''; };
var cl = function () { return window.claude; };

/* ---------- tiny DOM helper ---------- */
var PROPS = { value: 1, checked: 1, disabled: 1, selected: 1, hidden: 1, open: 1 };
function el(tag, a) {
  var n = document.createElement(tag);
  if (a) for (var k in a) {
    var v = a[k];
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v;
    else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
    else if (PROPS[k]) n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (var i = 2; i < arguments.length; i++) add(n, arguments[i]);
  return n;
}
function add(n, c) {
  if (c == null || c === false) return;
  if (Array.isArray(c)) { c.forEach(function (x) { add(n, x); }); return; }
  n.append(c.nodeType ? c : document.createTextNode(String(c)));
}

/* ---------- state ---------- */
function migrate(d) {
  if (!d.shop) {
    d.shop = (d.gifts || []).map(function (g) { return { category: '禮盒', name: g.name, spec: '', price: g.price || '', desc: g.desc, image: g.image, status: 'available', visible: g.visible !== false }; });
    delete d.gifts;
  }
  if (d.gifts_showPrices !== undefined) { d.shopShowPrices = d.gifts_showPrices; delete d.gifts_showPrices; }
  if (d.giftsFootnote !== undefined) { d.shopFootnote = d.giftsFootnote; delete d.giftsFootnote; }
  if (d.cartEnabled === undefined) d.cartEnabled = true;
  if (d.cartNote === undefined) d.cartNote = '這份清單不會自動送出。複製訂單內容後，用 LINE 或電話傳給我們，我們會回覆可出貨日、運費與付款方式。';
  return d;
}
var saved = migrate(JSON.parse($('site-data').textContent));
var savedJSON = JSON.stringify(saved);
var BASE = hashStr(savedJSON);
var draft = loadDraft() || clone(saved);
var stale = true;
var tab = 'overview';
var panelEl = null, navEl = null, statusEl = null, pubBtn = null, discBtn = null;
var openSet = new WeakSet();
var uid = 0;

function loadDraft() {
  try {
    var r = localStorage.getItem(KEY); if (!r) return null;
    var o = JSON.parse(r);
    if (o.base !== BASE) { localStorage.removeItem(KEY); return null; }
    return migrate(o.data);
  } catch (e) { return null; }
}
function isDirty() { return JSON.stringify(draft) !== savedJSON; }
var saveT;
function changed() {
  stale = true; clearTimeout(saveT);
  saveT = setTimeout(function () {
    try { if (isDirty()) localStorage.setItem(KEY, JSON.stringify({ base: BASE, data: draft })); else localStorage.removeItem(KEY); } catch (e) {}
  }, 400);
  updateStatus();
}

/* ---------- toast & modal ---------- */
var tt;
function toast(msg, err) {
  var t = $('toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(tt); tt = setTimeout(function () { t.className = 'toast'; }, 5000);
}
function modal(title, body, actions, wide) {
  var opener = document.activeElement;
  var back = el('div', { class: 'dialog-backdrop' });
  var dlg = el('div', { class: 'dialog' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    el('div', { class: 'dialog-title' }, title), body, el('div', { class: 'dialog-actions' }, actions || []));
  back.append(dlg);
  function close() { document.removeEventListener('keydown', onKey); back.remove(); if (opener && opener.focus) opener.focus(); }
  function onKey(e) { if (e.key === 'Escape') close(); }
  back.addEventListener('mousedown', function (e) { if (e.target === back) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(back);
  var f = dlg.querySelector('button'); if (f) f.focus();
  return close;
}
function confirmBox(msg, okLabel) {
  return new Promise(function (res) {
    var close;
    var ok = el('button', { class: 'btn btn-primary', type: 'button', onclick: function () { close(); res(true); } }, okLabel || '確定');
    var no = el('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { close(); res(false); } }, '取消');
    close = modal('請確認', el('p', { style: 'margin:0' }, msg), [no, ok]);
  });
}

/* ---------- build html for republish ---------- */
function buildHtml(data) {
  var json = JSON.stringify(data).replace(/</g, '\\u003c');
  var title = data.brand.name + ' × ' + data.brand.sub + '｜苗栗大湖水梨';
  return '<!DOCTYPE html>\n<html lang="zh-Hant">\n<head>\n' + HEAD_STATIC + '\n<title>' + esc(title) + '</title>\n<style id="app-style">' +
    $('app-style').textContent + '</style>\n</head>\n<body>\n<div id="site"></div>\n<div id="admin" hidden></div>\n<div id="toast" class="toast" role="status" aria-live="polite"></div>\n<script id="site-data" type="application/json">' +
    json + '<' + '/script>\n<script id="app-code">' + $('app-code').textContent + '<' + '/script>\n</body>\n</html>';
}
var publishing = false;
async function publish() {
  if (publishing || !isDirty()) return;
  publishing = true; updateStatus();
  try {
    var art = cl() && cl().use ? await cl().use('artifact') : null;
    if (!art) { toast('目前無法發布：請確認您已被邀請為此頁面的「編輯者」。', true); return; }
    await art.publish(buildHtml(draft));
    toast('已發布！網站正在更新…');
  } catch (e) {
    var m = String((e && (e.code || e.message)) || e);
    toast(/not_granted|not_writer/.test(m) ? '您沒有發布權限：只有被邀請為「編輯者」的人可以發布更新。' :
      /conflict/.test(m) ? '剛剛有人發布了新版本，頁面會重新載入，請再編輯一次。' : '發布失敗：' + m, true);
  } finally { publishing = false; updateStatus(); }
}

/* ---------- cart ---------- */
var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
function priceText(g) { var n = Number(g.amount); return n > 0 ? 'NT$ ' + fmt(n) + (g.unit ? '／' + g.unit : '') : (g.price || ''); }
function shopKey(g) { return (g.category || '') + '|' + g.name + '|' + (g.spec || ''); }
function canOrder(g) { return draft.cartEnabled !== false && g.status !== 'soldout' && g.status !== 'soon'; }
var cart = (function () { try { return JSON.parse(localStorage.getItem('kaixi-cart-v1')) || []; } catch (e) { return []; } })();
var buyer = { name: '', phone: '', addr: '', date: '', note: '' };
function saveCart() { try { localStorage.setItem('kaixi-cart-v1', JSON.stringify(cart)); } catch (e) {} updateCartBadge(); }
function cartLines() {
  var out = [];
  cart.forEach(function (c) {
    var g = visible(draft.shop).filter(function (x) { return shopKey(x) === c.key && canOrder(x); })[0];
    if (g && c.qty > 0) out.push({ key: c.key, g: g, qty: c.qty, sub: Number(g.amount) > 0 ? Number(g.amount) * c.qty : 0 });
  });
  return out;
}
function cartCount() { return cartLines().reduce(function (a, l) { return a + l.qty; }, 0); }
function updateCartBadge() { var b = document.querySelector('.cartcount'); if (b) b.textContent = String(cartCount()); }
function addToCart(g) {
  var k = shopKey(g), c = cart.filter(function (x) { return x.key === k; })[0];
  if (c) c.qty = Math.min(99, c.qty + 1); else cart.push({ key: k, qty: 1 });
  saveCart(); toast('已加入訂購清單：' + g.name);
}
function openCart() {
  var d = draft, close;
  var listEl = el('div'), totalEl = el('p', { style: 'font-weight:800;font-size:18px;margin:12px 0 0;text-align:right' });
  var out = el('textarea', { class: 'input', rows: 9, readonly: true, 'aria-label': '訂單內容', style: 'font-size:13px' });
  function totals(lines) { return d.shopShowPrices && lines.length && lines.every(function (l) { return l.sub > 0; }) ? lines.reduce(function (a, l) { return a + l.sub; }, 0) : 0; }
  function orderText() {
    var lines = cartLines(), tot = totals(lines), showP = d.shopShowPrices;
    var L = ['【' + d.brand.name + ' 訂購單】', ''];
    lines.forEach(function (l, i) { L.push((i + 1) + '. ' + l.g.name + (l.g.spec ? '（' + l.g.spec + '）' : '') + ' × ' + l.qty + (showP && l.sub ? '　小計 NT$ ' + fmt(l.sub) : '')); });
    if (tot) L.push('', '合計 NT$ ' + fmt(tot) + '（不含運費）');
    L.push('', '姓名：' + (buyer.name || '（未填）'), '電話：' + (buyer.phone || '（未填）'), '收件地址：' + (buyer.addr || '（未填）'), '希望到貨日：' + (buyer.date || '（未填）'));
    if (buyer.note) L.push('備註：' + buyer.note);
    return L.join('\n');
  }
  function refresh() { out.value = orderText(); }
  function draw() {
    listEl.replaceChildren(); var lines = cartLines(), showP = d.shopShowPrices;
    if (!lines.length) listEl.append(el('p', null, '訂購清單是空的，關閉後到「選購商品」挑選。'));
    lines.forEach(function (l) {
      var c = cart.filter(function (x) { return x.key === l.key; })[0];
      function setQ(q) { if (q < 1 || q > 99) return; c.qty = q; saveCart(); draw(); }
      listEl.append(el('div', { class: 'cl' },
        el('div', null, el('strong', null, l.g.name), l.g.spec ? el('div', { class: 'hint', style: 'margin:0' }, l.g.spec) : null, showP && l.sub ? el('div', { class: 'hint', style: 'margin:0' }, 'NT$ ' + fmt(l.sub)) : null),
        el('div', { class: 'qty' }, el('button', { type: 'button', 'aria-label': '減少數量', onclick: function () { setQ(c.qty - 1); } }, '−'), el('span', { 'aria-live': 'polite' }, String(l.qty)), el('button', { type: 'button', 'aria-label': '增加數量', onclick: function () { setQ(c.qty + 1); } }, '＋')),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-label': '移除 ' + l.g.name, onclick: function () { cart.splice(cart.indexOf(c), 1); saveCart(); draw(); } }, '移除')));
    });
    var tot = totals(lines); totalEl.textContent = tot ? '合計 NT$ ' + fmt(tot) + '（不含運費）' : (lines.length ? '價格與運費由商行回覆確認' : '');
    refresh();
  }
  function bf(label, key, ph, area) {
    var i = el(area ? 'textarea' : 'input', { class: 'input', type: area ? null : 'text', rows: area ? 2 : null, placeholder: ph || '' });
    i.value = buyer[key]; i.addEventListener('input', function () { buyer[key] = i.value; refresh(); }); return field(label, i);
  }
  var lineHref = /^https:\/\//.test(d.contact.line || '') ? d.contact.line : '';
  var copyBtn = el('button', { class: 'btn btn-primary', type: 'button', onclick: function () {
    if (!cartLines().length) { toast('訂購清單是空的', true); return; }
    if (!buyer.name.trim() || !buyer.phone.trim()) { toast('請先填寫姓名與電話', true); return; }
    refresh();
    var ok = function () { toast('已複製訂單內容，請貼到 LINE 或訊息傳給我們。'); };
    var fail = function () { out.focus(); out.select(); toast('無法自動複製，請長按／全選下方文字後手動複製。', true); };
    try { navigator.clipboard.writeText(out.value).then(ok, fail); } catch (e) { fail(); }
  } }, '複製訂單內容');
  var how = el('p', { class: 'hint', style: 'margin:8px 0 0' }, d.cartNote || '');
  var contactLine = el('p', { style: 'margin:8px 0 0;font-size:14px' }, '複製後傳給我們：', d.contact.phone ? '電話 ' + d.contact.phone + '　' : '', d.contact.line ? (lineHref ? el('a', { href: lineHref, target: '_blank', rel: 'noopener' }, '開啟 LINE') : 'LINE ' + d.contact.line) : '');
  var body = el('div', null, listEl, totalEl, el('div', { style: 'margin-top:16px' }, el('div', { class: 'grid2' }, bf('姓名', 'name'), bf('電話', 'phone')), bf('收件地址', 'addr'), bf('希望到貨日', 'date', '例如 7/20 前'), bf('備註', 'note', '', true)),
    el('div', { class: 'field' }, el('label', null, '訂單內容（會依上面填的內容更新）'), out), el('div', null, copyBtn), how, contactLine);
  close = modal('訂購清單', body, [el('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { close(); } }, '關閉')], true);
  draw();
}

/* ---------- public site ---------- */
function head(num, label, title) {
  return [el('span', { class: 'eyebrow' }, num + ' — ' + label), el('h2', { class: 'h2' }, title)];
}
function img(src, alt, cls) { var s = safeImg(src); return s ? el('img', { src: s, alt: alt || '', loading: 'lazy', class: cls }) : null; }
function visible(a) { return (a || []).filter(function (x) { return x.visible !== false; }); }

function renderSite() {
  var d = draft, root = $('site'); root.replaceChildren(); stale = false;
  document.title = d.brand.name + ' × ' + d.brand.sub + '｜苗栗大湖水梨';
  var c = d.contact;
  var pr = visible(d.products), gf = visible(d.gifts);
  var S = [];
  if (d.announcement && d.announcement.show && d.announcement.text) S.push(el('div', { class: 'ann', role: 'status' }, d.announcement.text));
  S.push(el('header', { class: 'sh px' },
    el('div', { class: 'brandrow' }, el('span', { class: 'brand' }, d.brand.name), el('span', { class: 'brand-sub' }, d.brand.sub)),
    el('nav', { class: 'snav', 'aria-label': '主選單' },
      [['varieties', '品種'], ['calendar', '產季'], ['shop', '商品'], ['grow', '栽培'], ['story', '果園']].map(function (x) { return el('a', { href: '#' + x[0] }, x[1]); }),
      d.cartEnabled !== false ? el('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: openCart }, '訂購清單（', el('span', { class: 'cartcount' }, String(cartCount())), '）') : null,
      el('a', { href: '#contact', class: 'btn btn-primary' }, '訂購洽詢'))));

  S.push(el('section', { class: 'hero px' }, el('div', { class: 'wrap' },
    el('div', { class: 'tags' }, (d.hero.tags || []).map(function (t, i) { return el('span', { class: 'tag ' + (i ? 'tag-accent-2' : 'tag-accent') }, t); })),
    el('h1', null, el('span', null, d.hero.title1), el('span', null, d.hero.title2)),
    el('p', { class: 'hero-p' }, d.hero.intro),
    el('div', { class: 'cta' },
      el('a', { href: '#contact', class: 'btn btn-primary' }, 'LINE 訂購'),
      el('a', { href: '#contact', class: 'btn btn-secondary' }, '電話訂購'),
      el('a', { href: '#calendar', class: 'btn btn-ghost' }, '看今年產季')),
    el('figure', { class: 'hero-fig' }, img(d.hero.image, d.hero.imageAlt)))));

  S.push(el('section', { class: 'stats px' }, el('div', { class: 'wrap' },
    (d.stats || []).map(function (s) { return el('div', null, el('p', { class: 'stat-v' }, s.value), el('p', { class: 'stat-l' }, s.label)); }))));

  S.push(el('section', { id: 'varieties', class: 'sec px' }, el('div', { class: 'wrap' }, head('01', '品種', '園子裡種的梨'),
    el('div', { class: 'g g260' }, pr.map(function (p) {
      return el('article', { class: 'cp' },
        img(p.image, p.name) || (p.noImageText ? el('div', { class: 'ph' }, p.noImageText) : null),
        el('h3', null, p.name), el('p', null, p.desc),
        p.season ? el('span', { class: 'tag ' + (p.tag === 'neutral' ? 'tag-neutral' : 'tag-accent') }, p.season) : null);
    })))));

  S.push(el('section', { id: 'calendar', class: 'sec px' }, el('div', { class: 'wrap' }, head('02', '產季', '一年的出貨月曆'),
    d.calendar.note ? el('p', { class: 'lead' }, d.calendar.note) : null,
    el('div', { style: 'overflow-x:auto' }, el('table', { class: 'table' },
      el('thead', null, el('tr', null, el('th', null, '月份'), el('th', null, '品項'), el('th', null, '狀態'))),
      el('tbody', null, (d.calendar.rows || []).map(function (r) {
        return el('tr', null, el('td', { style: 'font-weight:700;white-space:nowrap' }, r.month), el('td', null, r.items),
          el('td', { style: 'color:var(--color-neutral-800)' }, r.note, r.active ? el('span', { class: 'on' }, '目前出貨中') : null));
      }))))))) ;

  var STATUS = { soldout: '已售完', preorder: '預購中', soon: '即將開賣' };
  var cats = [], byCat = {};
  visible(d.shop).forEach(function (g) { var k = (g.category || '').trim() || '其他'; if (!byCat[k]) { byCat[k] = []; cats.push(k); } byCat[k].push(g); });
  S.push(el('section', { id: 'shop', class: 'sec px' }, el('div', { class: 'wrap' }, head('03', '商品', '選購商品'),
    cats.map(function (k) {
      return el('div', null, cats.length > 1 || k !== '其他' ? el('h3', { class: 'cat' }, k) : null,
        el('div', { class: 'g g300' }, byCat[k].map(function (g) {
          return el('article', { class: 'cp sq' }, img(g.image, g.name), el('h3', { style: 'font-size:22px' }, g.name),
            g.spec ? el('p', { class: 'spec' }, g.spec) : null, g.desc ? el('p', null, g.desc) : null,
            g.status && STATUS[g.status] ? el('p', { style: 'margin:0 0 8px' }, el('span', { class: 'tag ' + (g.status === 'soldout' ? 'tag-neutral' : 'tag-accent-2') }, STATUS[g.status])) : null,
            el('p', { class: 'price' }, d.shopShowPrices && priceText(g) ? priceText(g) : '價格請來電或 LINE 洽詢'),
            canOrder(g) ? el('p', { style: 'margin:12px 0 0' }, el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: function () { addToCart(g); } }, '加入訂購清單')) : null);
        })));
    }),
    !cats.length ? el('p', { class: 'lead' }, '商品準備中，歡迎來電或 LINE 洽詢。') : null,
    d.shopFootnote ? el('p', { class: 'foot-note' }, d.shopFootnote) : null)));

  S.push(el('section', { id: 'grow', class: 'sec px' }, el('div', { class: 'wrap' }, head('04', '栽培', '一顆梨經過的手'),
    (d.steps || []).map(function (s, i) {
      return el('div', { class: 'step' }, el('p', { class: 'n' }, String(i + 1).padStart(2, '0')),
        el('div', null, el('h3', null, s.title), el('p', null, s.desc)), el('figure', null, img(s.image, s.title)));
    }))));

  var st = d.story, ps = st.paragraphs || [];
  S.push(el('section', { id: 'story', class: 'sec px' }, el('div', { class: 'wrap' }, head('05', '果園', '顧這片園子的人'),
    el('div', { class: 'story-g' }, el('div', null, ps.filter(Boolean).map(function (t) { return el('p', null, t); })), el('figure', null, img(st.image, st.imageAlt))),
    el('div', { class: 'gal' }, (st.gallery || []).map(function (g) { return el('figure', null, img(g.image, g.caption), g.caption ? el('figcaption', null, g.caption) : null); })))));

  S.push(el('section', { id: 'photos', class: 'sec px' }, el('div', { class: 'wrap' }, head('06', '照片', '園子的樣子'),
    el('div', { class: 'photos' }, (d.photos || []).map(function (p) { return img(p.image, p.alt); })))));

  S.push(el('section', { id: 'shipping', class: 'sec px' }, el('div', { class: 'wrap' }, head('07', '宅配', '怎麼訂、怎麼寄'),
    el('div', { class: 'g g260 ship' }, (d.shipping || []).map(function (s) { return el('div', { class: 'cp' }, el('h3', null, s.title), el('p', null, s.body)); })))));

  var lineNode = !c.line ? null : /^https:\/\//.test(c.line) ? el('a', { href: c.line, target: '_blank', rel: 'noopener' }, 'LINE 官方帳號') : c.line;
  var mapHref = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(c.mapQuery || c.address || '');
  function cc(k, v) { return el('div', { class: 'cc' }, el('p', { class: 'k' }, k), v); }
  S.push(el('section', { id: 'contact', class: 'contact px' }, el('div', { class: 'wrap' },
    el('h2', null, el('span', null, '要梨的時候，'), el('span', null, '直接跟我們說。')),
    el('div', { class: 'g' },
      c.phone ? cc('電話', el('p', { class: 'v' }, el('a', { href: 'tel:' + c.phone.replace(/[^\d+]/g, '') }, c.phone))) : null,
      lineNode ? cc('LINE', el('p', { class: 'v' }, lineNode)) : null,
      cc('果園位置', [el('p', { class: 'v' }, c.address), el('a', { href: mapHref, target: '_blank', rel: 'noopener' }, '在 Google 地圖開啟')]),
      c.hours ? cc('營業時間', el('p', { class: 'v' }, c.hours)) : null))));

  S.push(el('footer', { class: 'sf px' }, el('p', null, d.footer.left), el('p', { class: 'muted' }, d.footer.right, ' ', el('a', { href: '#admin' }, '管理後台'))));
  if (isDirty()) S.push(el('div', { class: 'draftbar' }, '預覽中：這是尚未發布的草稿，訪客還看不到。', el('a', { href: '#admin' }, '回後台')));
  root.append.apply(root, S);
}

/* ---------- admin: field helpers ---------- */
function field(label, input, hint) {
  var id = 'f' + (++uid); input.id = id;
  return el('div', { class: 'field' }, el('label', { for: id }, label), input, hint ? el('p', { class: 'hint' }, hint) : null);
}
function fText(o, k, label, hint, ph) {
  var i = el('input', { class: 'input', type: 'text', value: o[k] || '', placeholder: ph || '' });
  i.addEventListener('input', function () { o[k] = i.value; changed(); });
  return field(label, i, hint);
}
function fArea(o, k, label, hint, rows) {
  var i = el('textarea', { class: 'input', rows: rows || 3 }); i.value = o[k] || '';
  i.addEventListener('input', function () { o[k] = i.value; changed(); });
  return field(label, i, hint);
}
function fNum(o, k, label, hint, ph) {
  var i = el('input', { class: 'input', type: 'text', inputmode: 'numeric', value: o[k] === undefined || o[k] === '' ? '' : String(o[k]), placeholder: ph || '' });
  i.addEventListener('input', function () { var n = parseInt(i.value.replace(/[^\d]/g, ''), 10); o[k] = isNaN(n) ? '' : n; changed(); });
  return field(label, i, hint);
}
function fCheck(o, k, label, hint) {
  var i = el('input', { type: 'checkbox', checked: !!o[k] });
  i.addEventListener('change', function () { o[k] = i.checked; changed(); });
  return el('div', null, el('label', { class: 'check' }, i, label), hint ? el('p', { class: 'hint', style: 'margin:-8px 0 14px 26px' }, hint) : null);
}
function fSelect(o, k, label, opts) {
  var s = el('select', { class: 'input' }, opts.map(function (x) { return el('option', { value: x[0], selected: (o[k] || opts[0][0]) === x[0] }, x[1]); }));
  s.addEventListener('change', function () { o[k] = s.value; changed(); });
  return field(label, s);
}
function fTags(o, k, label, hint) {
  var i = el('input', { class: 'input', type: 'text', value: (o[k] || []).join('、') });
  i.addEventListener('input', function () { o[k] = i.value.split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean); changed(); });
  return field(label, i, hint);
}

function collectImages() {
  var s = new Set();
  (function w(v) {
    if (typeof v === 'string') { if (safeImg(v) && v.slice(0, 5) !== 'data:') s.add(v); }
    else if (Array.isArray(v)) v.forEach(w);
    else if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { w(v[k]); });
  })(draft);
  return Array.from(s);
}
async function openLibrary(onPick) {
  var list = collectImages();
  try {
    var as = cl() && cl().use ? await cl().use('assets') : null;
    if (as && as.list) { var r = await as.list(); (r.assets || []).forEach(function (a) { var u = '/_blob/' + a.id; if (list.indexOf(u) < 0) list.push(u); }); }
  } catch (e) {}
  var close;
  var grid = el('div', { class: 'libg' }, list.map(function (u) {
    return el('button', { type: 'button', 'aria-label': '選用這張照片', onclick: function () { close(); onPick(u); } }, img(u, ''));
  }));
  close = modal('選用現有照片', list.length ? grid : el('p', null, '目前沒有可選的照片，請先上傳。'),
    [el('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { close(); } }, '關閉')], true);
}
function prepImage(file) {
  return createImageBitmap(file).then(function (bmp) {
    var sc = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    var w = Math.round(bmp.width * sc), h = Math.round(bmp.height * sc);
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    return new Promise(function (res, rej) { cv.toBlob(function (b) { b ? res(b) : rej(new Error('encode')); }, 'image/jpeg', 0.86); });
  }).catch(function () { return file; });
}
function fImage(o, k, label, noteKey) {
  var pv = el('div', { class: 'pv' }), msg = el('p', { class: 'hint', style: 'margin:0' });
  function refresh() { pv.replaceChildren(); var s = safeImg(o[k]); if (s) pv.append(el('img', { src: s, alt: '' })); else pv.append('尚無照片'); }
  var file = el('input', { type: 'file', accept: 'image/*', hidden: true });
  file.addEventListener('change', async function () {
    var f = file.files && file.files[0]; file.value = ''; if (!f) return;
    if (!/^image\//.test(f.type)) { toast('請選擇圖片檔', true); return; }
    try {
      var as = cl() && cl().use ? await cl().use('assets') : null;
      if (!as) { toast('只有被邀請的「編輯者」可以上傳照片。', true); return; }
      msg.textContent = '上傳中…';
      var r = await as.upload(await prepImage(f));
      o[k] = r.id ? '/_blob/' + r.id : r.url; changed(); refresh(); msg.textContent = '已上傳';
    } catch (e) { msg.textContent = ''; toast('上傳失敗：' + String((e && e.message) || e), true); }
  });
  refresh();
  var wrap = el('div', { class: 'field' }, el('label', null, label),
    el('div', { class: 'imgf' }, pv, el('div', { class: 'bt' },
      el('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: function () { file.click(); } }, '上傳新照片'),
      el('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: function () { openLibrary(function (u) { o[k] = u; changed(); refresh(); }); } }, '選用現有照片'),
      o[k] !== undefined ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: function () { o[k] = ''; changed(); refresh(); } }, '移除照片') : null,
      msg, file)));
  return wrap;
}

function listEditor(arr, opt) {
  var wrap = el('div');
  var list = el('div', { class: 'list' });
  arr.forEach(function (item, i) {
    var det = el('details', { class: 'item' });
    if (openSet.has(item)) det.open = true;
    det.addEventListener('toggle', function () { if (det.open) openSet.add(item); else openSet.delete(item); });
    function mv(dir) { var j = i + dir; if (j < 0 || j >= arr.length) return; arr.splice(i, 1); arr.splice(j, 0, item); changed(); renderPanel(); }
    var acts = el('span', { class: 'acts' },
      el('button', { class: 'btn btn-secondary btn-sm', type: 'button', 'aria-label': '上移', disabled: i === 0, onclick: function (e) { e.preventDefault(); mv(-1); } }, '↑'),
      el('button', { class: 'btn btn-secondary btn-sm', type: 'button', 'aria-label': '下移', disabled: i === arr.length - 1, onclick: function (e) { e.preventDefault(); mv(1); } }, '↓'),
      el('button', { class: 'btn btn-danger btn-sm', type: 'button', onclick: async function (e) {
        e.preventDefault();
        if (await confirmBox('確定要刪除「' + (opt.title(item) || '這一筆') + '」嗎？按下「發布更新」之前，線上網站不會改變。', '刪除')) { arr.splice(arr.indexOf(item), 1); changed(); renderPanel(); }
      } }, '刪除'));
    det.append(el('summary', null, el('span', { class: 'sum' }, (i + 1) + '. ' + (opt.title(item) || '（未命名）'), opt.sub && opt.sub(item) ? el('small', null, opt.sub(item)) : null), acts),
      el('div', { class: 'item-b' }, opt.body(item)));
    list.append(det);
  });
  wrap.append(list, el('button', { class: 'btn btn-secondary', type: 'button', onclick: function () {
    var n = opt.blank(); openSet.add(n); arr.push(n); changed(); renderPanel();
  } }, '＋ 新增' + opt.noun));
  if (!arr.length) wrap.prepend(el('p', { class: 'hint' }, '目前沒有項目。'));
  return wrap;
}
function card(title, kids) { return el('section', { class: 'card' }, title ? el('h2', null, title) : null, kids); }

/* ---------- admin: panels ---------- */
var TABS = [['overview', '總覽'], ['home', '首頁與公告'], ['contact', '聯絡資訊'], ['products', '品種產品'], ['calendar', '產季月曆'], ['shop', '商品與價格'], ['grow', '栽培過程'], ['story', '果園故事'], ['photos', '照片集'], ['shipping', '宅配付款']];
function todos() {
  var d = draft, t = [];
  if (!d.contact.phone) t.push(['contact', '尚未填寫電話（網站訂購區目前不會顯示電話）']);
  if (!d.contact.line) t.push(['contact', '尚未填寫 LINE（網站訂購區目前不會顯示 LINE）']);
  if (!d.contact.hours) t.push(['contact', '尚未填寫營業時間（網站訂購區目前不會顯示營業時間）']);
  (d.shop || []).forEach(function (g) { if (g.visible !== false && !(Number(g.amount) > 0) && !g.price) t.push(['shop', '商品「' + g.name + '」尚未填寫價格']); });
  (d.shop || []).length && !d.shopShowPrices && t.push(['shop', '目前網站不顯示商品價格（顯示「請來電洽詢」），要公開價格請到「商品與價格」開啟']);
  (d.shipping || []).forEach(function (s) { if (/待商行確認/.test(s.body)) t.push(['shipping', '「' + s.title + '」還有「待商行確認」的文字要補']); });
  if (/待商行確認/.test(d.shopFootnote || '')) t.push(['shop', '商品區下方的備註還寫著「待商行確認」']);
  return t;
}
var P = {};
P.overview = function () {
  var t = todos();
  return [
    el('h1', null, '總覽'), el('p', { class: 'ad-sub' }, '在這裡修改網站上的文字、價格與照片。改完後按右上角「發布更新」，訪客才會看到新內容。'),
    card('待補資料', t.length ? el('div', { class: 'todo' }, t.map(function (x) { return el('button', { type: 'button', onclick: function () { tab = x[0]; renderAdmin(); } }, x[1] + ' →'); })) : el('p', { class: 'ok', style: 'margin:0' }, '目前沒有待補項目。')),
    card('使用方式', el('ol', { class: 'steps' },
      el('li', null, '左邊選擇要修改的項目，直接改文字或換照片。'),
      el('li', null, '想看改完的樣子，按右上角「預覽網站」（還沒發布，只有您看得到）。'),
      el('li', null, '確認沒問題，按「發布更新」，網站就會更新。'),
      el('li', null, '還沒發布前改錯了，可以按「放棄變更」回到線上版本。'))),
    card('誰可以發布', el('p', { style: 'margin:0;font-size:14px' }, '只有被邀請為此頁面「編輯者」的人可以發布更新與上傳照片。一般訪客即使打開後台也無法改動線上網站。'))
  ];
};
P.home = function () {
  var d = draft;
  return [el('h1', null, '首頁與公告'), el('p', { class: 'ad-sub' }, '網站最上方的形象區、數字重點與頁尾。'),
    card('最新公告（顯示在網站最上方的橫幅）', [fCheck(d.announcement, 'show', '顯示公告橫幅'), fArea(d.announcement, 'text', '公告內容', '例如：今年豐水梨 6/20 開始出貨，歡迎預訂。', 2)]),
    card('品牌名稱', el('div', { class: 'grid2' }, fText(d.brand, 'name', '商行名稱'), fText(d.brand, 'sub', '副標（農莊名稱）'))),
    card('首頁形象區', [fTags(d.hero, 'tags', '標籤', '用「、」隔開，第一個會用黃色顯示。'), el('div', { class: 'grid2' }, fText(d.hero, 'title1', '大標題第一行'), fText(d.hero, 'title2', '大標題第二行')),
      fArea(d.hero, 'intro', '簡介文字', '', 4), fImage(d.hero, 'image', '主視覺照片'), fText(d.hero, 'imageAlt', '照片說明', '給看不到圖片的訪客與搜尋引擎使用。')]),
    card('數字重點（四格）', el('div', null, d.stats.map(function (s, i) { return el('div', { class: 'grid2' }, fText(s, 'value', '第 ' + (i + 1) + ' 格：數字／文字'), fText(s, 'label', '第 ' + (i + 1) + ' 格：說明')); }))),
    card('頁尾', el('div', { class: 'grid2' }, fText(d.footer, 'left', '左側文字'), fText(d.footer, 'right', '右側文字')))];
};
P.contact = function () {
  var c = draft.contact;
  return [el('h1', null, '聯絡資訊'), el('p', { class: 'ad-sub' }, '顯示在網站最下方的訂購洽詢區。留空的欄位不會顯示。'),
    card('', [el('div', { class: 'grid2' }, fText(c, 'phone', '電話', '', '例如 037-123456'), fText(c, 'line', 'LINE', '填 LINE ID（如 @abc123）；若貼上 https:// 開頭的加好友連結，網站會變成可點的連結。')),
      fText(c, 'address', '果園位置（顯示文字）'), fText(c, 'mapQuery', '地圖搜尋關鍵字', '「在 Google 地圖開啟」會用這串文字搜尋；填完整地址最準。'),
      fArea(c, 'hours', '營業時間', '可換行，例如：\n週一至週六 08:00–17:00\n週日公休', 4)])];
};
P.products = function () {
  return [el('h1', null, '品種產品'), el('p', { class: 'ad-sub' }, '可新增、刪除、調整順序。暫時不賣的可以取消「顯示在網站上」，不用刪掉。'),
    listEditor(draft.products, {
      noun: '產品', title: function (p) { return p.name; }, sub: function (p) { return (p.visible === false ? '（已隱藏）' : '') + (p.season ? ' ' + p.season : ''); },
      blank: function () { return { name: '新產品', desc: '', season: '', tag: 'accent', image: '', noImageText: '', visible: true }; },
      body: function (p) { return [fCheck(p, 'visible', '顯示在網站上'), el('div', { class: 'grid2' }, fText(p, 'name', '名稱'), fText(p, 'season', '產季', '', '例如 7–8月')),
        fArea(p, 'desc', '介紹文字', '', 3), fImage(p, 'image', '照片'), fArea(p, 'noImageText', '沒有照片時顯示的文字', '只有在沒放照片時才會出現。', 2), fSelect(p, 'tag', '產季標籤顏色', [['accent', '黃色'], ['neutral', '灰色']])]; }
    })];
};
P.calendar = function () {
  var cal = draft.calendar;
  return [el('h1', null, '產季月曆'), el('p', { class: 'ad-sub' }, '出貨月曆表格。勾選「目前出貨中」的那列，網站上會出現綠色標示。'),
    card('', fArea(cal, 'note', '表格上方說明', '', 2)),
    listEditor(cal.rows, {
      noun: '一列', title: function (r) { return r.month; }, sub: function (r) { return r.items + (r.active ? '　● 目前出貨中' : ''); },
      blank: function () { return { month: '', items: '', note: '', active: false }; },
      body: function (r) { return [el('div', { class: 'grid2' }, fText(r, 'month', '月份', '', '例如 7–8月'), fText(r, 'items', '品項')), fText(r, 'note', '備註／狀態'), fCheck(r, 'active', '目前出貨中')]; }
    })];
};
P.shop = function () {
  var d = draft;
  function cats() { var r = ['禮盒', '整箱', '散裝', '季節水果', '加工品']; d.shop.forEach(function (g) { if (g.category && r.indexOf(g.category) < 0) r.unshift(g.category); }); return r; }
  function fCat(g) {
    var f = fText(g, 'category', '分類', '同分類的商品會排在一起，分類順序依商品在清單中第一次出現的位置。可直接輸入新分類。');
    var dl = el('datalist', { id: 'catlist' }, cats().map(function (c) { return el('option', { value: c }); }));
    f.querySelector('input').setAttribute('list', 'catlist'); f.append(dl); return f;
  }
  return [el('h1', null, '商品與價格'), el('p', { class: 'ad-sub' }, '網站上「選購商品」的所有品項：禮盒、整箱水梨、散裝、柿子、柑橘、草莓、加工品……都在這裡新增，沒有數量限制。'),
    card('價格顯示', [fCheck(d, 'shopShowPrices', '在網站上公開顯示價格', '關閉時，所有商品都顯示「價格請來電或 LINE 洽詢」；開啟後，有填價格的商品會顯示價格。'), fArea(d, 'shopFootnote', '商品區下方備註', '留空就不顯示。', 2)]),
    card('訂購清單（購物車）', [fCheck(d, 'cartEnabled', '開放訪客在網站上建立訂購清單', '訪客挑商品、填收件資料後，會產生一份訂單文字，複製後用 LINE 或電話傳給商行。系統不會自動收款或自動送出。'), fArea(d, 'cartNote', '訂購清單裡的說明文字', '', 3)]),
    listEditor(d.shop, {
      noun: '商品', title: function (g) { return g.name; }, sub: function (g) { return (g.category || '未分類') + (g.visible === false ? '（已隱藏）' : '') + (priceText(g) ? '　' + priceText(g) : ''); },
      blank: function () { return { category: '', name: '新商品', spec: '', amount: '', unit: '', price: '', desc: '', image: '', status: 'available', visible: true }; },
      body: function (g) { return [fCheck(g, 'visible', '顯示在網站上'), el('div', { class: 'grid2' }, fCat(g), fText(g, 'name', '商品名稱')),
        el('div', { class: 'grid2' }, fText(g, 'spec', '規格', '', '例如 10 斤裝／約 20–24 顆'), fNum(g, 'amount', '單價（元）', '填數字，購物車才能算小計與合計。', '例如 880')),
        el('div', { class: 'grid2' }, fText(g, 'unit', '單位', '', '例如 盒、箱、斤'), fText(g, 'price', '價格文字（選填）', '沒有固定單價時使用，例如「依大小 600–900 元」。有填單價則以單價為準。')),
        fSelect(g, 'status', '供貨狀態', [['available', '供應中'], ['preorder', '預購中'], ['soon', '即將開賣'], ['soldout', '已售完']]),
        fArea(g, 'desc', '說明', '', 3), fImage(g, 'image', '照片')]; }
    })];
};
P.grow = function () {
  return [el('h1', null, '栽培過程'), el('p', { class: 'ad-sub' }, '「一顆梨經過的手」每一個步驟，編號會依順序自動產生。'),
    listEditor(draft.steps, {
      noun: '步驟', title: function (s) { return s.title; }, blank: function () { return { title: '新步驟', desc: '', image: '' }; },
      body: function (s) { return [fText(s, 'title', '步驟名稱'), fArea(s, 'desc', '說明', '', 3), fImage(s, 'image', '照片')]; }
    })];
};
P.story = function () {
  var st = draft.story;
  return [el('h1', null, '果園故事'), el('p', { class: 'ad-sub' }, '「顧這片園子的人」的文字與照片。'),
    card('故事文字（三段）', [fArea(st.paragraphs, 0, '第一段（較大字）', '', 4), fArea(st.paragraphs, 1, '第二段', '', 4), fArea(st.paragraphs, 2, '第三段', '', 3)]),
    card('主要照片', [fImage(st, 'image', '照片'), fText(st, 'imageAlt', '照片說明')]),
    card('小照片與圖說', listEditor(st.gallery, {
      noun: '照片', title: function (g) { return g.caption; }, blank: function () { return { image: '', caption: '' }; },
      body: function (g) { return [fText(g, 'caption', '圖說'), fImage(g, 'image', '照片')]; }
    }))];
};
P.photos = function () {
  return [el('h1', null, '照片集'), el('p', { class: 'ad-sub' }, '「園子的樣子」相簿，依順序排列。'),
    listEditor(draft.photos, {
      noun: '照片', title: function (p) { return p.alt; }, blank: function () { return { image: '', alt: '' }; },
      body: function (p) { return [fImage(p, 'image', '照片'), fText(p, 'alt', '照片說明')]; }
    })];
};
P.shipping = function () {
  return [el('h1', null, '宅配付款'), el('p', { class: 'ad-sub' }, '訂購方式、出貨運費、付款與收貨說明，可自由增減區塊。'),
    listEditor(draft.shipping, {
      noun: '說明區塊', title: function (s) { return s.title; }, blank: function () { return { title: '新標題', body: '' }; },
      body: function (s) { return [fText(s, 'title', '標題'), fArea(s, 'body', '內容', '', 5)]; }
    })];
};

function renderPanel() {
  if (!panelEl) return;
  panelEl.replaceChildren.apply(panelEl, P[tab]());
  Array.prototype.forEach.call(navEl.children, function (b) { b.setAttribute('aria-current', b.dataset.tab === tab ? 'true' : 'false'); });
}
function updateStatus() {
  if (!statusEl) return;
  var dirty = isDirty();
  statusEl.textContent = publishing ? '發布中…' : dirty ? '有尚未發布的變更' : '已與線上網站相同';
  statusEl.className = 'ad-status' + (dirty ? ' dirty' : '');
  pubBtn.disabled = !dirty || publishing; discBtn.disabled = !dirty || publishing;
}
function renderAdmin() {
  statusEl = el('span', { class: 'ad-status', role: 'status' });
  pubBtn = el('button', { class: 'btn btn-primary', type: 'button', onclick: publish }, '發布更新');
  discBtn = el('button', { class: 'btn btn-secondary', type: 'button', onclick: async function () {
    if (await confirmBox('要放棄所有尚未發布的變更，回到線上網站目前的內容嗎？', '放棄變更')) { draft = clone(saved); changed(); renderPanel(); toast('已回到線上版本'); }
  } }, '放棄變更');
  navEl = el('nav', { class: 'ad-nav', 'aria-label': '後台項目' }, TABS.map(function (t) {
    return el('button', { type: 'button', 'data-tab': t[0], onclick: function () { tab = t[0]; renderPanel(); window.scrollTo(0, 0); } }, t[1]);
  }));
  panelEl = el('main', { class: 'ad-main' });
  $('admin').replaceChildren(
    el('div', { class: 'ad-top' },
      el('div', { class: 'ad-l' }, el('span', { class: 'ad-ttl' }, draft.brand.name + ' 後台'), statusEl),
      el('div', { class: 'ad-r' }, el('a', { class: 'btn btn-secondary', href: '#' }, '預覽網站'), discBtn, pubBtn)),
    el('div', { class: 'ad-body' }, navEl, panelEl));
  renderPanel(); updateStatus();
}

/* ---------- routing ---------- */
function route() {
  var adm = location.hash === '#admin';
  $('admin').hidden = !adm; $('site').hidden = adm;
  if (adm) { renderAdmin(); window.scrollTo(0, 0); document.title = draft.brand.name + ' 後台'; }
  else if (stale) { renderSite(); }
  else document.title = draft.brand.name + ' × ' + draft.brand.sub + '｜苗栗大湖水梨';
}
window.addEventListener('hashchange', route);
renderSite();
route();
})();
