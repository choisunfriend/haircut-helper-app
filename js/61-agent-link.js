/* ==========================================================================
 * 61-agent-link.js (2026-12-05) — AI 에이전트가 준 링크로 들어오면 고른 옷·헤어를 바로 입혀 3D 화면으로
 *   링크 모양 (쇼핑몰 /api/agent/mcp 가 만듦):
 *     ?from=agent&tryon=<작업>&outfits=<상품id,…>&hair=<스타일id,…>   (입어 보기 — 한 번에)
 *     ?from=agent&product=<상품id>                                   (구매하기 — 그 옷 입혀 보기)
 *     ?from=agent&salon=<미용실id>&style=<스타일id>                    (예약하기 — 그 헤어 입혀 보기)
 *   · 옷: 21-body-base 의 applyShopPick(id) — 몸이 아직 없으면 고른 옷만 기억했다가 입힘
 *   · 헤어: 35-salon-bridge 와 같은 순서(스펙 받기 → STYLES 에 넣기 → 적용 → 3D 화면). 사진이 없으면 마네킹으로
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

  // ---- 헤어 (첫 번째 하나만 — 머리는 한 번에 하나) ----
  function headReady() {
    // 사진으로 만든 머리나 마네킹이 있어야 스타일을 입힐 수 있음
    try { if (typeof MANNEQUIN !== 'undefined' && MANNEQUIN.on) return true; } catch (e) {}
    try { if (state.hairMasks && state.hairMasks.front) return true; } catch (e) {}
    return false;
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

  async function wearHair(id) {
    var reg = await registerHair(id), key = reg.key, styleName = reg.styleName, st = reg.st;

    // 예약 버튼(60-salon-book)이 이 미용실을 가리키게
    if (st.salon && typeof W.salonBookRemember === 'function') W.salonBookRemember(st.salon.id, st.salon.name);

    // 사진도 마네킹도 없으면 마네킹으로 시작
    if (!headReady() && typeof toggleMannequin === 'function') {
      try { toggleMannequin(); } catch (e) { console.warn('[에이전트 링크] 마네킹 켜기 실패', e); }
    }

    selectStyle(key);
    state.pendingSpecId = null;
    state.specAppliedId = null;
    try { applyStyleSpecAndRender(key); } catch (e) { console.warn('[에이전트 링크] 스펙 적용 실패', e); }
    var t0 = Date.now();
    await new Promise(function (done) {
      (function wait() {
        if (state.specAppliedId === key) {
          try { if (typeof currentScreen !== 'undefined' && currentScreen === 'model3d' && typeof setupModel3DScreen === 'function') setupModel3DScreen(); else navTo('model3d'); } catch (e) {}
          return done();
        }
        if (Date.now() - t0 < 20000) return setTimeout(wait, 150);
        // 바로 못 입히면 조정 화면에서 이어서 (35-salon-bridge 와 같음)
        state.pendingSpecId = key;
        try { navTo('adjust'); } catch (e) {}
        toast(L('3D 머리를 먼저 준비할게요 — 조정 화면에서 입혀요', 'Preparing the 3D head first — applying in Adjust'));
        done();
      }());
    });
    return styleName;
  }

  // 입혀 보기가 끝나면(또는 실패해도) 카메라 보류를 풂 — 촬영 화면으로 가면 앱이 카메라를 다시 켬
  function releaseCamera() { W.__agentNoCam = false; }
  setTimeout(releaseCamera, 60000);

  whenReady(async function () {
    toast(L('추천받은 스타일을 입혀 볼게요…', 'Trying on your recommended picks…'));
    var wore = await wearOutfits();
    var hairName = null;
    if (hair.length) {
      try { hairName = await wearHair(hair[0]); } catch (e) {
        console.warn('[에이전트 링크] 헤어 입히기 실패', e);
        toast(L('헤어스타일을 불러오지 못했어요', "Couldn't load the hairstyle"));
      }
    } else if (wore) {
      try { navTo('model3d'); } catch (e) {}
    }
    var parts = [];
    if (wore) parts.push(L('옷 ' + wore + '벌', wore + ' outfit' + (wore > 1 ? 's' : '')));
    if (hairName) parts.push(hairName);
    if (parts.length) toast(L(parts.join(' + ') + ' 입혔어요', 'Applied ' + parts.join(' + ')));
    releaseCamera();
    var extra = 0;
    for (var i = 1; i < hair.length; i++) { try { await registerHair(hair[i]); extra++; } catch (e) {} }
    if (hairName && extra) setTimeout(function () { toast(L('추천 헤어 ' + extra + '개를 스타일 목록에 더 넣어 뒀어요', 'Added ' + extra + ' more recommended hairstyle(s) to the style list')); }, 2500);
  });
})();
