/* ==========================================================================
 * 60-salon-book.js (2026-12-01) — 미용실 스타일을 입어 본 뒤 「○○ 예약하기」 버튼
 *   사용자: "미용실에서 머리를 try-on 한 다음에 쇼핑몰의 구매하기 버튼처럼 예약하기 버튼이 생겨야 — 안 그러면 다시 맵을 뒤져서 살롱을 찾아야"
 *   · 미용실 지도(iframe)가 보내는 { type: "gyeol-style", salon: { id, name } } 를 같이 들어서 마지막 미용실을 기억
 *   · 3D 결과 화면(#model3dViewport) 오른쪽 위에 버튼 → 누르면 미용실 지도를 그 미용실이 열린 채로(?salon=<id>) 띄움 → 예약
 *   · 35-salon-bridge(openSalonMap) · 21-body-base(BODY_SHOP·shopUrlWithLang) 를 그대로 씀 — 그 파일들은 안 건드림
 *   끄기: window.SALON_BOOK = { on: false } (이 파일보다 먼저)
 * ========================================================================== */
(function () {
  'use strict';
  var W = window;
  if (W.SALON_BOOK && W.SALON_BOOK.on === false) return;
  var KEY = 'gyeol.lastSalon', ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
  var origin = '';
  try { origin = new URL(BODY_SHOP.assetBase || BODY_SHOP.pageUrl, location.href).origin; } catch (e) { return; }
  function en() { try { return typeof uiLang !== 'undefined' && uiLang === 'en'; } catch (e) { return false; } }
  function load() { try { var v = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return v && ID_RE.test(v.id) ? v : null; } catch (e) { return null; } }
  function save(v) { try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  var last = load(), btn = null;

  function render() {
    var vp = document.getElementById('model3dViewport');
    if (!vp) return;
    if (!last) { if (btn) btn.style.display = 'none'; return; }
    if (!btn || btn.parentNode !== vp) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.id = 'salonBookBtn';
      btn.style.cssText = 'position:absolute;top:14px;right:12px;z-index:16;max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
        + 'padding:9px 14px;border-radius:999px;border:none;cursor:pointer;font:600 13px/1.2 inherit;'
        + 'background:var(--btn,#302D29);color:var(--on-btn,#fff);box-shadow:0 4px 14px rgba(48,45,41,0.18);';
      btn.addEventListener('click', openBooking);
      vp.appendChild(btn);
    }
    var name = last.name || '';
    btn.textContent = '✂ ' + (en() ? ('Book' + (name ? ' at ' + name : ' this salon')) : ((name ? name + ' ' : '') + '예약하기'));
    btn.style.display = '';
  }

  function openBooking() {
    if (!last) return;
    var url = origin + '/salons?salon=' + encodeURIComponent(last.id);
    try { if (typeof shopUrlWithLang === 'function') url = shopUrlWithLang(url); } catch (e) {}
    if (typeof W.openSalonMap === 'function') {
      W.openSalonMap();                               // 지도 창을 열고(닫기·되돌리기는 35 가 처리)
      var fr = document.getElementById('bbShopFrame');
      if (fr && fr.src !== url) fr.src = url;         // 그 미용실이 열린 주소로
    } else {
      try { W.open(url, '_blank', 'noopener'); } catch (e) {}
    }
  }

  // 미용실 지도가 스타일을 보낼 때 같이 들음 (적용은 35-salon-bridge 가 함)
  W.addEventListener('message', function (ev) {
    if (ev.origin !== origin) return;
    var fr = document.getElementById('bbShopFrame');
    if (!fr || ev.source !== fr.contentWindow) return;
    var d = ev.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return; } }
    if (!d || d.type !== 'gyeol-style' || !d.salon || !ID_RE.test(String(d.salon.id || ''))) return;
    last = { id: String(d.salon.id), name: typeof d.salon.name === 'string' ? d.salon.name.slice(0, 40) : '' };
    save(last);
    setTimeout(render, 300);
  });

  // 3D 화면이 늦게 만들어지거나 다시 만들어질 수 있어서 가볍게 확인 · 언어 바꾸면 글자도
  setInterval(function () { if (last && (!btn || !document.body.contains(btn))) render(); }, 1500);
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('#langToggle')) setTimeout(render, 0);
  }, true);
  render();
})();
