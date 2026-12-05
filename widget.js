/* DK2 electricity price widget.
 * Usage on any page (e.g. your yr.no weather page):
 *   <div id="dk2-prices"></div>
 *   <script src="https://pazau.github.io/energyprices/widget.js"></script>
 * Reads data/prices.json from the same folder as this script. No other dependencies.
 * This file is deliberately ASCII-only so it renders correctly on pages without a charset declaration.
 */
(function () {
  var script = document.currentScript;
  var DATA_URL = new URL("data/prices.json", script ? script.src : location.href).href;
  var root = document.getElementById("dk2-prices");
  if (!root) {
    root = document.createElement("div");
    root.id = "dk2-prices";
    if (script && script.parentNode) script.parentNode.insertBefore(root, script);
    else document.body.appendChild(root);
  }

  var css = [
    "#dk2-prices{--dk2-bar:#5b8fd1;--dk2-now:#e8590c;--dk2-low:#2f9e6b;--dk2-high:#d64545;--dk2-muted:#7a8494;max-width:1000px;margin:24px auto;padding:0 8px;font:16px/1.4 system-ui,sans-serif;color:inherit;box-sizing:border-box}",
    "#dk2-prices *{box-sizing:border-box}",
    "#dk2-prices h2.dk2-title{font-size:1.2rem;margin:0 0 4px}",
    "#dk2-prices .dk2-sub{color:var(--dk2-muted);font-size:.85rem;margin-bottom:12px}",
    "#dk2-prices .dk2-stats{display:flex;flex-wrap:wrap;gap:16px;margin-bottom:12px}",
    "#dk2-prices .dk2-stat{flex:1 1 130px}",
    "#dk2-prices .dk2-label{color:var(--dk2-muted);font-size:.78rem}",
    "#dk2-prices .dk2-value{font-size:1.5rem;font-weight:600}",
    "#dk2-prices .dk2-unit{font-size:.78rem;color:var(--dk2-muted)}",
    "#dk2-prices .dk2-controls{display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap}",
    "#dk2-prices select{font:inherit;padding:4px 10px;border-radius:8px;border:1px solid var(--dk2-muted);background:transparent;color:inherit}",
    "#dk2-prices .dk2-daytitle{display:flex;justify-content:space-between;align-items:baseline;margin:0 0 6px}",
    "#dk2-prices .dk2-daytitle h3{font-size:1rem;margin:0}",
    "#dk2-prices .dk2-daytitle span{color:var(--dk2-muted);font-size:.82rem}",
    "#dk2-prices .dk2-chart{display:flex;align-items:flex-end;gap:2px;height:180px;border-bottom:1px solid var(--dk2-muted)}",
    "#dk2-prices .dk2-col{flex:1;background:var(--dk2-bar);border-radius:3px 3px 0 0;min-height:2px;position:relative}",
    "#dk2-prices .dk2-col.now{background:var(--dk2-now)}",
    "#dk2-prices .dk2-col.min{background:var(--dk2-low)}",
    "#dk2-prices .dk2-col.max{background:var(--dk2-high)}",
    "#dk2-prices .dk2-col:hover::after{content:attr(data-tip);position:absolute;bottom:100%;left:50%;transform:translateX(-50%);background:#000;color:#fff;padding:3px 6px;border-radius:4px;font-size:.75rem;white-space:nowrap;z-index:2}",
    "#dk2-prices .dk2-axis{display:flex;gap:2px;font-size:.68rem;color:var(--dk2-muted);margin:4px 0 20px}",
    "#dk2-prices .dk2-axis span{flex:1;text-align:center;white-space:nowrap}",
    "#dk2-prices .dk2-empty{color:var(--dk2-muted);padding:30px 0;text-align:center}",
    "#dk2-prices .dk2-err{color:var(--dk2-high)}",
    "#dk2-prices .dk2-foot{color:var(--dk2-muted);font-size:.75rem}"
  ].join("\n");
  var st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  root.innerHTML =
    '<h2 class="dk2-title">Electricity prices \u2013 Denmark East (DK2)</h2>' +
    '<div class="dk2-sub">Day-ahead spot price from Nord Pool</div>' +
    '<div class="dk2-stats">' +
      '<div class="dk2-stat"><div class="dk2-label">Now</div><div class="dk2-value" data-k="now">\u2013</div><div class="dk2-unit" data-k="nowT"></div></div>' +
      '<div class="dk2-stat"><div class="dk2-label">Lowest</div><div class="dk2-value" data-k="min">\u2013</div><div class="dk2-unit" data-k="minT"></div></div>' +
      '<div class="dk2-stat"><div class="dk2-label">Highest</div><div class="dk2-value" data-k="max">\u2013</div><div class="dk2-unit" data-k="maxT"></div></div>' +
      '<div class="dk2-stat"><div class="dk2-label">Average</div><div class="dk2-value" data-k="avg">\u2013</div><div class="dk2-unit">today + tomorrow</div></div>' +
    '</div>' +
    '<div class="dk2-controls"><select data-k="unit">' +
      '<option value="dkk">DKK / kWh</option><option value="ore">\u00f8re / kWh</option><option value="mwh">DKK / MWh</option>' +
    '</select><span class="dk2-label" data-k="msg">Loading\u2026</span></div>' +
    '<div data-k="days"></div>' +
    '<div class="dk2-foot">Spot price only \u2013 excludes grid tariffs, taxes, VAT and supplier margin. Hourly bars average the 15-minute prices. Tomorrow\'s prices usually appear after about 13:30.</div>';

  var q = function (k) { return root.querySelector('[data-k="' + k + '"]'); };
  var tz = "Europe/Copenhagen";
  var dkDate = function (d) { return new Intl.DateTimeFormat("sv-SE", {timeZone: tz}).format(d); };
  var dkHour = function (d) { return +new Intl.DateTimeFormat("en-GB", {timeZone: tz, hour: "2-digit", hour12: false}).format(d) % 24; };
  var dayLabel = function (d) { return new Intl.DateTimeFormat("en-GB", {timeZone: tz, weekday: "long", day: "numeric", month: "long"}).format(d); };
  var hh = function (h) { return String(h).padStart(2, "0") + ":00"; };
  var rows = [];

  function fmt(v) {
    var u = q("unit").value;
    if (u === "dkk") return (v.dkk / 1000).toFixed(2);
    if (u === "ore") return (v.dkk / 10).toFixed(0);
    return v.dkk.toFixed(0);
  }
  function unitLabel() { return {dkk: "DKK/kWh", ore: "\u00f8re/kWh", mwh: "DKK/MWh"}[q("unit").value]; }
  function num(v) { return +fmt(v); }

  function hourly(dateStr) {
    var by = {};
    rows.filter(function (r) { return dkDate(r.start) === dateStr; }).forEach(function (r) {
      var h = dkHour(r.start);
      (by[h] = by[h] || []).push(r);
    });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (h) {
      var a = by[h];
      return {hour: h, dkk: a.reduce(function (s, x) { return s + x.dkk; }, 0) / a.length};
    });
  }

  function render() {
    var u = unitLabel(), now = new Date(), todayStr = dkDate(now);
    var days = [0, 1].map(function (i) {
      var d = new Date(Date.now() + i * 864e5);
      return {date: d, str: dkDate(d), data: hourly(dkDate(d))};
    });
    var all = [];
    days.forEach(function (d) { d.data.forEach(function (x) { all.push({day: d, x: x, v: num(x)}); }); });
    var box = q("days");
    box.innerHTML = "";
    if (!all.length) {
      box.innerHTML = '<div class="dk2-empty">No data for today or tomorrow \u2013 the stored prices are out of date.</div>';
      return;
    }
    var vals = all.map(function (a) { return a.v; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    var lo = Math.min(0, min), span = (max - lo) || 1;
    var minA = all.filter(function (a) { return a.v === min; })[0];
    var maxA = all.filter(function (a) { return a.v === max; })[0];
    var nowHour = dkHour(now);

    days.forEach(function (day, i) {
      var wrap = document.createElement("div");
      var avg = day.data.length ? (day.data.reduce(function (s, x) { return s + num(x); }, 0) / day.data.length).toFixed(2) : null;
      wrap.innerHTML = '<div class="dk2-daytitle"><h3>' + (i === 0 ? "Today" : "Tomorrow") + " \u2013 " + dayLabel(day.date) +
        "</h3><span>" + (avg ? "avg " + avg + " " + u : "") + "</span></div>";
      if (!day.data.length) {
        var e = document.createElement("div");
        e.className = "dk2-empty";
        e.textContent = "Not published yet \u2013 usually available around 13:00.";
        wrap.appendChild(e);
      } else {
        var chart = document.createElement("div"); chart.className = "dk2-chart";
        var axis = document.createElement("div"); axis.className = "dk2-axis";
        day.data.forEach(function (d) {
          var v = num(d), c = document.createElement("div");
          var isNow = day.str === todayStr && d.hour === nowHour;
          c.className = "dk2-col" + (isNow ? " now" : v === min ? " min" : v === max ? " max" : "");
          c.style.height = Math.max(1, ((v - lo) / span) * 100) + "%";
          c.setAttribute("data-tip", hh(d.hour) + " \u2013 " + v + " " + u);
          chart.appendChild(c);
          var s = document.createElement("span");
          s.textContent = d.hour % 3 === 0 ? String(d.hour).padStart(2, "0") : "";
          axis.appendChild(s);
        });
        wrap.appendChild(chart);
        wrap.appendChild(axis);
      }
      box.appendChild(wrap);
    });

    q("min").textContent = min;
    q("minT").textContent = u + " \u2013 " + (minA.day.str === todayStr ? "today" : "tomorrow") + " " + hh(minA.x.hour);
    q("max").textContent = max;
    q("maxT").textContent = u + " \u2013 " + (maxA.day.str === todayStr ? "today" : "tomorrow") + " " + hh(maxA.x.hour);
    q("avg").textContent = (vals.reduce(function (a, b) { return a + b; }, 0) / vals.length).toFixed(2);
    var cur = rows.filter(function (r) { return r.start <= now && r.end > now; }).pop();
    q("now").textContent = cur ? fmt(cur) : "\u2013";
    q("nowT").textContent = cur ? u + " (current period)" : "";
  }

  function load() {
    fetch(DATA_URL + "?t=" + Math.floor(Date.now() / 60000), {cache: "no-cache"})
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status + " for " + DATA_URL); return r.json(); })
      .then(function (j) {
        rows = (j.rows || []).map(function (x) { return {start: new Date(x.start), end: new Date(x.end), dkk: x.dkk}; })
                             .sort(function (a, b) { return a.start - b.start; });
        if (!rows.length) throw new Error("No prices in " + DATA_URL + " yet");
        q("msg").textContent = "Loaded " + new Date().toLocaleTimeString("da-DK", {hour: "2-digit", minute: "2-digit"});
        render();
      })
      .catch(function (e) {
        q("msg").innerHTML = '<span class="dk2-err">Could not load prices: ' + e.message + "</span>";
      });
  }

  q("unit").onchange = render;
  load();
  setInterval(load, 15 * 60 * 1000);
})();
