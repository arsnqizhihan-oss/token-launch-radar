// Launch Radar — app.js
// Client behaviour for the static dashboard: radar sweep, UTC clock,
// column sorting, filter chips, text search, copy-address.
// Works entirely from the data embedded in the page. No network calls.

(function () {
  'use strict';

  var dataEl = document.getElementById('radar-data');
  var DATA = null;
  try { DATA = dataEl ? JSON.parse(dataEl.textContent || '{}') : null; } catch (e) { DATA = null; }
  var RADAR = [];
  try {
    var rEl = document.getElementById('radar-blips');
    RADAR = rEl ? JSON.parse(rEl.textContent || '[]') : [];
  } catch (e) { RADAR = []; }

  /* ---------- UTC clock ---------- */
  var clock = document.getElementById('clock');
  function tickClock() {
    if (!clock) return;
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    clock.textContent = 'UTC ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds());
  }
  tickClock();
  setInterval(tickClock, 1000);

  /* ---------- radar sweep ---------- */
  var canvas = document.getElementById('radar');
  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, CX = 0, CY = 0, R = 0;
    function sizeCanvas() {
      var rect = canvas.getBoundingClientRect();
      var dpr = window.devicePixelRatio || 1;
      W = Math.max(280, rect.width); H = 260;
      canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      CX = W / 2; CY = H / 2 + 6; R = Math.min(W, H) / 2 - 14;
    }
    sizeCanvas();
    window.addEventListener('resize', sizeCanvas);
    var sweep = -Math.PI / 2;
    function drawRadar() {
      ctx.clearRect(0, 0, W, H);
      // rings + cross
      ctx.strokeStyle = 'rgba(43, 255, 163, 0.16)';
      ctx.lineWidth = 1;
      [0.33, 0.66, 1].forEach(function (f) {
        ctx.beginPath(); ctx.arc(CX, CY, R * f, 0, Math.PI * 2); ctx.stroke();
      });
      ctx.beginPath(); ctx.moveTo(CX - R, CY); ctx.lineTo(CX + R, CY); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(CX, CY - R); ctx.lineTo(CX, CY + R); ctx.stroke();
      // sweep wedge
      var grad = ctx.createConicGradient ? null : null;
      ctx.save();
      ctx.translate(CX, CY);
      ctx.rotate(sweep);
      var wedge = ctx.createLinearGradient(0, 0, R, 0);
      wedge.addColorStop(0, 'rgba(43,255,163,0.30)');
      wedge.addColorStop(1, 'rgba(43,255,163,0)');
      ctx.fillStyle = wedge;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, -0.5, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(43,255,163,0.9)';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, 0); ctx.stroke();
      ctx.restore();
      // blips
      RADAR.forEach(function (b) {
        var a = (b.angle * Math.PI) / 180;
        var r = (b.radius / 100) * R;
        var x = CX + Math.cos(a) * r;
        var y = CY + Math.sin(a) * r;
        var fade = 0.55 + 0.45 * Math.sin(Date.now() / 700 + b.angle);
        ctx.globalAlpha = Math.max(0.35, Math.min(1, fade));
        ctx.fillStyle = b.color;
        ctx.beginPath(); ctx.arc(x, y, b.score >= 70 ? 5 : 4, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.25;
        ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.strokeStyle = b.color; ctx.stroke();
        ctx.globalAlpha = 1;
      });
      // centre
      ctx.fillStyle = '#2bffa3';
      ctx.beginPath(); ctx.arc(CX, CY, 3, 0, Math.PI * 2); ctx.fill();
      sweep += 0.012;
      requestAnimationFrame(drawRadar);
    }
    drawRadar();
  }

  /* ---------- table sorting ---------- */
  var table = document.querySelector('table.board');
  if (table) {
    var ths = table.querySelectorAll('th[data-sort]');
    var dir = 1;
    ths.forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        var tbody = table.querySelector('tbody');
        var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
        dir = th.classList.contains('asc') ? -1 : 1;
        ths.forEach(function (t) { t.classList.remove('asc', 'desc'); });
        th.classList.add(dir === 1 ? 'asc' : 'desc');
        rows.sort(function (a, b) {
          var av = cellVal(a, key), bv = cellVal(b, key);
          return (av < bv ? -1 : av > bv ? 1 : 0) * dir;
        });
        rows.forEach(function (r) { tbody.appendChild(r); });
      });
    });
    function cellVal(row, key) {
      var map = { rank: 0, age: 2, price: 3, mcap: 4, liq: 5, vol: 6, chg: 8, score: 9 };
      var cell = row.children[map[key]];
      if (!cell) return 0;
      var t = cell.textContent.replace(/[$,%+]/g, '').replace(/,/g, '').trim();
      if (key === 'age') {
        var m = t.match(/(?:(\d+)d)?\s*(?:(\d+)h)?\s*(?:(\d+)m)?/);
        return ((+m[1] || 0) * 1440) + ((+m[2] || 0) * 60) + (+m[3] || 0);
      }
      if (key === 'liq' && /bonding/i.test(t)) return -1;
      var n = parseFloat(t);
      return isNaN(n) ? t.toLowerCase() : n;
    }
  }

  /* ---------- filter chips + search (board only) ---------- */
  var chips = document.querySelectorAll('.chip[data-filter]');
  var search = document.getElementById('search');
  var activeFilter = 'all';
  function applyFilters() {
    if (!table) return;
    var q = search ? search.value.trim().toLowerCase() : '';
    var visible = 0;
    table.querySelectorAll('tbody tr').forEach(function (row) {
      var ok = true;
      if (activeFilter === 'fresh') ok = row.getAttribute('data-flags').indexOf('FRESH') >= 0;
      if (activeFilter === 'lowliq') ok = row.getAttribute('data-flags').indexOf('LOW LIQ') >= 0;
      if (activeFilter === 'graduated') ok = row.getAttribute('data-dex') === 'raydium' || row.getAttribute('data-flags').indexOf('GRADUATED') >= 0;
      if (activeFilter === 'safe') ok = parseInt(row.getAttribute('data-score'), 10) >= 65;
      if (ok && q) {
        var hay = (row.getAttribute('data-symbol') + ' ' + row.getAttribute('data-name')).toLowerCase();
        ok = hay.indexOf(q) >= 0;
      }
      row.classList.toggle('hidden', !ok);
      if (ok) visible++;
    });
    var countEl = document.getElementById('row-count');
    if (countEl) countEl.textContent = visible + ' shown';
  }
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      chips.forEach(function (c) { c.classList.remove('on'); });
      chip.classList.add('on');
      activeFilter = chip.getAttribute('data-filter');
      applyFilters();
    });
  });
  if (search) search.addEventListener('input', applyFilters);

  /* ---------- copy token address ---------- */
  document.querySelectorAll('.tok a.tlink').forEach(function (a) {
    a.addEventListener('click', function (ev) {
      if (ev.metaKey || ev.ctrlKey) return;
      // plain click follows the link to the protocol page; address copy is on the symbol
    });
  });
})();
