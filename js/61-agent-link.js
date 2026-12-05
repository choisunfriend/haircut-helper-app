/* ==========================================================================
 * 61-agent-link.js (2026-12-05) — AI 에이전트가 준 링크로 들어오면 고른 옷·헤어를 바로 입혀 3D 화면으로
 *   링크 모양 (쇼핑몰 /api/agent/mcp 가 만듦):
 *     ?from=agent&tryon=<작업>&outfits=<상품id,…>&hair=<스타일id,…>   (입어 보기 — 한 번에)
 *     ?from=agent&product=<상품id>                                   (구매하기 — 그 옷 입혀 보기)
 *     ?from=agent&salon=<미용실id>&style=<스타일id>                    (예약하기 — 그 헤어 입혀 보기)
 *   · 옷: 21-body-base 의 applyShopPick(id) — 몸이 아직 없으면 고른 옷만 기억했다가 입힘
 *   · 헤어: 3D 머리는 얼굴 사진이 있어야 만들어짐(마네킹도 사진 위에서 동작)
 *       - 이 기기에 저장된 사진(30-saved-photos)이 있으면 불러와 분석 → 입힘 → 3D 화면
 *       - 없으면 촬영 화면에서 안내 → 손님이 찍고 [다음]으로 넘어가 분석이 끝나면 자동으로 입힘
 *   · 링크 파라미터는 읽자마자 주소창에서 지움(새로고침해도 다시 입히지 않게)
 *   끄기: window.AGENT_LINK = { on: false } (이 파일보다 먼저)
 * ========================================================================== */
(function () {
  'use strict';
  var W = window;
  if (W.AGENT_LINK && W.AGENT_LINK.on === false) return;
  var p;
  try { p = new URLSearchParams(location.search); } catch (e) { return; }
  if (p.get('from') !== 'agent') return;

  var ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
  function ids(v) { return String(v || '').split(',').map(function (s) { return s.trim(); }).filter(function (s) { return ID_RE.test(s); }).slice(0, 3); }
  var outfits = ids(p.get('outfits') || p.get('product'));
  var hair = ids(p.get('hair') || p.get('style'));

  try {
    ['from', 'tryon', 'outfits', 'hair', 'product', 'salon', 'style'].forEach(function (k) { p.delete(k); });
    var q = p.toString();
    history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + location.hash);
  } catch (e) {}
  if (!outfits.length && !hair.length) { W.__agentNoCam = false; return; }

  function en() { try { return typeof uiLang !== 'undefined' && uiLang === 'en'; } catch (e) { return false; } }
  function L(ko, eng) { return en() ? eng : ko; }
  function toast(m) {
    try { if (typeof bodyToast === 'function') return bodyToast(m); if (typeof showToast === 'function') return showToast(m); } catch (e) {}
  }
  function shopOrigin() {
    try { return new URL(BODY_SHOP.assetBase || BODY_SHOP.pageUrl, location.href).origin; } catch (e) { return ''; }
  }
  function ready() {
    return typeof applyShopPick === 'function' && typeof STYLES !== 'undefined' && typeof STYLE_SPECS !== 'undefined'
      && typeof state !== 'undefined' && typeof applyStyleSpecAndRender === 'function' && typeof navTo === 'function';
  }
  function whenReady(cb) {
    var t0 = Date.now();
    (function tick() {
      if (ready()) return setTimeout(cb, 400);
      if (Date.now() - t0 < 30000) return setTimeout(tick, 200);
      console.warn('[에이전트 링크] 앱 준비가 늦어 입혀 보기를 건너뜁니다');
    }());
  }

  // ---- 옷 ----
  async function wearOutfits() {
    var ok = 0;
    for (var i = 0; i < outfits.length; i++) {
      try { if (await applyShopPick(outfits[i])) ok++; } catch (e) { console.warn('[에이전트 링크] 옷 입히기 실패', outfits[i], e); }
    }
    return ok;
  }

  // 스타일 하나를 받아 스타일 목록(STYLES)에 넣음 — 입히지는 않음
  async function registerHair(id) {
    var origin = shopOrigin();
    if (!origin) throw new Error('no shop origin');
    var r = await fetch(origin + '/api/salons/styles/' + encodeURIComponent(id), { cache: 'no-store' });
    var j = await r.json();
    var st = j && j.success && j.style;
    if (!st || !st.spec || typeof st.spec !== 'object' || !st.spec.cut) throw new Error('style not found');
    var spec = JSON.parse(JSON.stringify(st.spec));
    if (spec.color !== undefined && !/^#[0-9A-Fa-f]{6}$/.test(String(spec.color))) delete spec.color;
    var salonName = st.salon && typeof st.salon.name === 'string' ? st.salon.name.slice(0, 80) : '';
    var styleName = String(st.name || spec.name || L('미용실 스타일', 'Salon style')).slice(0, 80);
    spec.name = salonName ? salonName + ' · ' + styleName : styleName;
    var key = 'salon_' + id.replace(/-/g, '_');
    STYLE_SPECS[key] = spec;
    try {
      var base = typeof spec.base === 'string' ? spec.base : '';
      if (typeof STYLE_TUNES !== 'undefined') {
        if (base && Object.prototype.hasOwnProperty.call(STYLE_TUNES, base)) STYLE_TUNES[key] = STYLE_TUNES[base];
        else delete STYLE_TUNES[key];
      }
    } catch (e) {}
    var item = {
      id: key, specId: key, spec: spec, name: styleName,
      tags: salonName ? L('미용실 · ', 'Salon · ') + salonName : L('미용실 스타일', 'Salon style'),
      isSalon: true, colorHex: spec.color || '#6B4A2E', length: 50,
      curl: spec.perm && typeof spec.perm.curl === 'number' ? spec.perm.curl : 0, volume: 50
    };
    var at = STYLES.findIndex(function (s) { return s && s.id === key; });
    if (at >= 0) STYLES[at] = item; else STYLES.push(item);
    if (typeof buildStyleGrid === 'function') buildStyleGrid();
    return { key: key, styleName: styleName, st: st };
  }

  // 입혀 보기가 끝나면(또는 실패해도) 카메라 보류를 풂 — 촬영 화면으로 가면 앱이 카메라를 다시 켬
  function releaseCamera() { W.__agentNoCam = false; }
  setTimeout(releaseCamera, 60000);

  // ---- 사진 ----
  function hasShots() {
    try { return !!(state.shots && Object.keys(state.shots).some(function (k) { return !!state.shots[k]; })); } catch (e) { return false; }
  }
  // 30-saved-photos 와 같은 저장소: IndexedDB gyeol-saved-photos / shots / last = { shots, at }
  function savedPhotos() {
    return new Promise(function (resolve) {
      try {
        var rq = indexedDB.open('gyeol-saved-photos', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('shots'); };
        rq.onerror = function () { resolve(null); };
        rq.onsuccess = function () {
          try {
            var db = rq.result, tx = db.transaction('shots', 'readonly'), g = tx.objectStore('shots').get('last');
            g.onsuccess = function () { var v = g.result; db.close(); resolve(v && v.shots && Object.keys(v.shots).length ? v : null); };
            g.onerror = function () { db.close(); resolve(null); };
          } catch (e) { resolve(null); }
        };
      } catch (e) { resolve(null); }
    });
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function waitFor(test, ms, step) {
    var t0 = Date.now();
    while (Date.now() - t0 < ms) { try { if (test()) return true; } catch (e) {} await sleep(step || 200); }
    return false;
  }
  // 저장된 사진 불러오기 — 촬영 화면의 「Use saved photos」 버튼을 그대로 누름(앱과 같은 처리)
  async function loadSaved() {
    if (!(await waitFor(function () { return document.getElementById('useSavedBtn'); }, 8000))) return false;
    document.getElementById('useSavedBtn').click();
    return waitFor(hasShots, 8000);
  }

  // 사진이 없을 때 촬영 화면 위에 띄우는 안내 (사진을 찍고 넘어가면 사라짐)
  var banner = null;
  function showBanner() {
    if (banner) return;
    banner = document.createElement('div');
    banner.id = 'agentLinkBanner';
    banner.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:9998;padding:12px 14px;border-radius:12px;'
      + 'background:rgba(34,28,22,.94);color:#f3eadf;font:600 13px/1.45 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);';
    banner.textContent = L('추천받은 스타일이 준비됐어요 — 얼굴 사진을 찍고 [다음]을 누르면 입혀 드려요',
      'Your recommended styles are ready — take a face photo and press Next to try them on');
    document.body.appendChild(banner);
  }
  function hideBanner() { if (banner && banner.parentNode) banner.parentNode.removeChild(banner); banner = null; }

  // ---- 헤어 입히기 (사진·분석이 끝난 뒤) ----
  async function applyHair(reg) {
    var key = reg.key;
    if (reg.st && reg.st.salon && typeof W.salonBookRemember === 'function') W.salonBookRemember(reg.st.salon.id, reg.st.salon.name);
    selectStyle(key);
    state.pendingSpecId = null;
    state.specAppliedId = null;
    // 3D 머리가 아직 없으면 applyStyleSpecAndRender 가 먼저 만들고 이어서 입힘
    try { applyStyleSpecAndRender(key); } catch (e) { console.warn('[에이전트 링크] 스펙 적용 실패', e); }
    var ok = await waitFor(function () { return state.specAppliedId === key; }, 120000, 250);
    if (ok) {
      try { if (typeof currentScreen !== 'undefined' && currentScreen === 'model3d' && typeof setupModel3DScreen === 'function') setupModel3DScreen(); else navTo('model3d'); } catch (e) {}
      return true;
    }
    // 바로 못 입히면 조정 화면에서 이어서 (35-salon-bridge 와 같음)
    state.pendingSpecId = key;
    try { navTo('adjust'); } catch (e) {}
    toast(L('3D 머리를 먼저 준비할게요 — 조정 화면에서 입혀요', 'Preparing the 3D head first — applying in Adjust'));
    return false;
  }

  whenReady(async function () {
    var wore = await wearOutfits();
    var regs = [];
    for (var i = 0; i < hair.length; i++) {
      try { regs.push(await registerHair(hair[i])); } catch (e) { console.warn('[에이전트 링크] 헤어 받기 실패', hair[i], e); }
    }
    if (hair.length && !regs.length) toast(L('헤어스타일을 불러오지 못했어요', "Couldn't load the hairstyle"));

    // 사진 준비: 이미 있음 → 저장된 사진 → 촬영 안내
    var source = hasShots() ? 'have' : ((await savedPhotos()) && (await loadSaved())) ? 'saved' : 'none';
    releaseCamera();
    if (source === 'none') {
      try { if (typeof currentScreen !== 'undefined' && currentScreen !== 'capture') navTo('capture'); } catch (e) {}
      try { if (typeof cameraStream === 'undefined' || !cameraStream) initCamera(); } catch (e) {}
      showBanner();
      // 손님이 찍고 [다음]으로 넘어가 분석이 끝날 때까지 (최대 30분)
      var ready = await waitFor(function () { return hasShots() && stylePrepDone === true && currentScreen !== 'capture'; }, 30 * 60000, 500);
      hideBanner();
      if (!ready) return;
    } else {
      toast(source === 'saved' ? L('저장된 사진으로 추천 스타일을 입혀 볼게요…', 'Trying the picks on your saved photos…')
                               : L('추천받은 스타일을 입혀 볼게요…', 'Trying on your recommended picks…'));
      try { await navTo('style'); } catch (e) { console.warn('[에이전트 링크] 사진 분석 실패', e); }
    }

    var hairName = null;
    if (regs.length) { if (await applyHair(regs[0])) hairName = regs[0].styleName; }
    else if (wore) { try { navTo('model3d'); } catch (e) {} }

    var parts = [];
    if (wore) parts.push(L('옷 ' + wore + '벌', wore + ' outfit' + (wore > 1 ? 's' : '')));
    if (hairName) parts.push(hairName);
    if (parts.length) toast(L(parts.join(' + ') + ' 입혔어요', 'Applied ' + parts.join(' + ')));
    if (hairName && regs.length > 1) setTimeout(function () {
      toast(L('추천 헤어 ' + (regs.length - 1) + '개를 스타일 목록에 더 넣어 뒀어요', 'Added ' + (regs.length - 1) + ' more recommended hairstyle(s) to the style list'));
    }, 2500);
  });
})();
