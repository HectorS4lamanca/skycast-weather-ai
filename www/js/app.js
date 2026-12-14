
(function () {
  "use strict";
  var W = window.Weather;
  var $ = function (id) { return document.getElementById(id); };

  var state = {
    data: null,          // { current, forecast, retrievedAt, query } for the latest place
    loading: false,
    view: "now",
    day: "all",          // selected forecast day key or "all"
    metric: "temp",
    asking: false,
    lastPlaceForChat: null
  };

  var QUICK_PLACES = ["Kuala Lumpur", "Kuala Kangsar", "Alor Setar", "Penang", "Singapore", "Tokyo"];
  var SUGGESTED = [
    "What is the weather like right now?",
    "What time is sunrise and sunset in this location?",
    "When will the temperature be highest tomorrow?",
    "Which periods in the next five days may be rainy?",
    "Is it a good day for an outdoor walk?"
  ];

  /* ---------------- small helpers ---------------- */
  function show(el, on) { (typeof el === "string" ? $(el) : el).classList.toggle("hidden", !on); }
  function esc(s) { return window.WeatherAI.escapeHTML(String(s)); }

  function toast(message, color, icon) {
    var t = document.createElement("ion-toast");
    t.message = message;
    t.duration = 2600;
    t.position = "bottom";
    t.positionAnchor = "appFooter";
    t.color = color || "dark";
    if (icon) t.icon = icon;
    t.cssClass = "app-toast";
    document.body.appendChild(t);
    t.addEventListener("didDismiss", function () { t.remove(); });
    if (t.present) { t.present(); } else { customElements.whenDefined("ion-toast").then(function () { t.present(); }); }
  }

  function storageGet(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } }
  function storageSet(key, val) { try { window.localStorage.setItem(key, val); } catch (e) { /* not available */ } }

  /* ---------------- navigation (bottom tab bar) ---------------- */
  function goTo(view) {
    state.view = view;
    ["now", "forecast", "ai"].forEach(function (v) {
      $("view-" + v).classList.toggle("active", v === view);
    });
    document.querySelectorAll("#tabBar ion-tab-button").forEach(function (b) {
      var on = b.getAttribute("data-view") === view;
      b.classList.toggle("current", on);
      b.selected = on;
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    var content = $("content");
    if (content.scrollToTop) content.scrollToTop(0);
    // Chart.js needs a visible canvas to size itself
    if (view === "forecast" && state.data) renderChart();
    if (view === "ai") updateAIContext();
  }

  /* ---------------- search ---------------- */
  function setLoading(on) {
    state.loading = on;
    show("topProgress", on);
    $("searchBtn").disabled = on;
    if (on && !state.data) {
      show("nowEmpty", false); show("nowError", false); show("nowLoading", true);
    }
    if (!on) show("nowLoading", false);
  }

  function search(place) {
    place = (place || "").trim();
    if (!place) {
      toast("Type a town or city name first.", "warning", "alert-circle-outline");
      return;
    }
    if (state.loading) return;
    setLoading(true);
    if (state.view !== "now" && !state.data) goTo("now");

    W.fetchWeather(place).then(function (data) {
      state.data = data;
      state.day = "all";
      setLoading(false);
      show("nowError", false);
      show("nowEmpty", false);
      renderAll();
      var label = placeName();
      toast("Showing weather for " + label, "success", "checkmark-circle-outline");
      storageSet("skycast:last", place);
      rememberRecent(data.current.name);
      announcePlaceChange(label);
      var input = $("cityInput");
      input.value = "";
      if (input.getInputElement) input.getInputElement().then(function (el) { el.blur(); });
    }).catch(function (err) {
      setLoading(false);
      var title = err && err.title ? err.title : "Something went wrong";
      var text = err && err.message ? err.message : "Please try again.";
      if (state.data) {
        // Keep showing the last good location; just tell the user
        toast(title + ": " + text, "danger", "alert-circle-outline");
      } else {
        $("nowErrorTitle").textContent = title;
        $("nowErrorText").textContent = text;
        show("nowError", true);
        show("nowEmpty", true);
        toast(title, "danger", "alert-circle-outline");
      }
    });
  }

  function placeName() {
    var c = state.data.current;
    return c.name + (c.sys && c.sys.country ? ", " + c.sys.country : "");
  }

  function rememberRecent(name) {
    var list = [];
    try { list = JSON.parse(storageGet("skycast:recent") || "[]"); } catch (e) { list = []; }
    list = [name].concat(list.filter(function (n) { return n.toLowerCase() !== name.toLowerCase(); })).slice(0, 4);
    storageSet("skycast:recent", JSON.stringify(list));
  }

  function renderQuickChips() {
    var recent = [];
    try { recent = JSON.parse(storageGet("skycast:recent") || "[]"); } catch (e) { recent = []; }
    var names = recent.concat(QUICK_PLACES.filter(function (q) {
      return recent.map(function (r) { return r.toLowerCase(); }).indexOf(q.toLowerCase()) < 0;
    })).slice(0, 6);
    $("quickChips").innerHTML = names.map(function (n, i) {
      return '<ion-chip outline="true" data-place="' + esc(n) + '">' +
        '<ion-icon name="' + (i < recent.length ? "time-outline" : "location-outline") + '"></ion-icon>' +
        '<ion-label>' + esc(n) + '</ion-label></ion-chip>';
    }).join("");
  }

  /* ---------------- render everything for the new place ---------------- */
  function renderAll() {
    renderNow();
    renderForecast();
    updateAIContext();
    $("headerPlace").innerHTML = '<ion-icon name="location" aria-hidden="true"></ion-icon>' + esc(state.data.current.name);
  }

  /* ---------------- VIEW 1: current weather ---------------- */
  function renderNow() {
    var c = state.data.current, tz = c.timezone;
    var w = c.weather && c.weather[0] ? c.weather[0] : {};
    var nowSec = Math.floor(Date.now() / 1000);
    var isNight = c.sys ? (c.dt < c.sys.sunrise || c.dt > c.sys.sunset) : false;

    $("curPlace").textContent = placeName();
    $("curLocalTime").textContent = W.fmtDate(nowSec, tz) + " · " + W.fmtTime(nowSec, tz) + " local time (" + W.tzLabel(tz) + ")";
    $("curIcon").setAttribute("name", W.iconFor(w, isNight));
    $("curTemp").innerHTML = W.round(c.main.temp) + '<span class="deg">&deg;C</span>';
    $("curCondition").textContent = W.cap(w.description || w.main || "");
    $("curFeels").textContent = "Feels like " + W.round(c.main.feels_like) + "°C";

    // Today's high / low from the forecast records for today's local date
    var todayKey = W.dayKey(nowSec, tz);
    var todays = state.data.forecast.list.filter(function (r) { return W.dayKey(r.dt, tz) === todayKey; });
    var temps = todays.map(function (r) { return r.main.temp; }).concat([c.main.temp]);
    $("curRange").textContent = "Today  H " + W.round(Math.max.apply(null, temps)) + "°  ·  L " + W.round(Math.min.apply(null, temps)) + "°";

    $("heroCard").className = "hero-card mood-" + W.moodFor(w, isNight);

    // Weather value tiles
    var tiles = [
      { icon: "water-outline", label: "Humidity", value: c.main.humidity, unit: "%", meter: c.main.humidity,
        sub: c.main.humidity >= 80 ? "Very humid" : c.main.humidity >= 60 ? "Humid" : "Comfortable" },
      { icon: "navigate-outline", label: "Wind", value: W.msToKmh(c.wind.speed), unit: "km/h",
        sub: "From " + W.compass(c.wind.deg || 0) + (c.wind.gust ? " · gusts " + W.msToKmh(c.wind.gust) + " km/h" : ""),
        rotate: (c.wind.deg || 0) + 180 },
      { icon: "speedometer-outline", label: "Pressure", value: c.main.pressure, unit: "hPa",
        sub: c.main.pressure < 1005 ? "Low" : c.main.pressure > 1020 ? "High" : "Normal" },
      { icon: "cloud-outline", label: "Cloud cover", value: c.clouds ? c.clouds.all : 0, unit: "%", meter: c.clouds ? c.clouds.all : 0,
        sub: (c.clouds && c.clouds.all > 70) ? "Mostly cloudy" : (c.clouds && c.clouds.all > 30) ? "Partly cloudy" : "Mostly clear" },
      { icon: "eye-outline", label: "Visibility", value: c.visibility != null ? (c.visibility / 1000).toFixed(c.visibility >= 10000 ? 0 : 1) : "-", unit: "km",
        sub: c.visibility >= 10000 ? "Clear view" : "Reduced" },
      { icon: "umbrella-outline", label: "Rain (last 1 h)", value: c.rain && c.rain["1h"] != null ? c.rain["1h"] : 0, unit: "mm",
        sub: c.rain && c.rain["1h"] ? "Raining recently" : "No rain recorded" }
    ];
    $("tileGrid").innerHTML = tiles.map(function (t) {
      return '<div class="tile">' +
        '<div class="tile-head"><ion-icon name="' + t.icon + '" aria-hidden="true"' +
        (t.rotate != null ? ' style="transform: rotate(' + (t.rotate - 45) + 'deg)"' : "") + '></ion-icon>' +
        '<span>' + t.label + '</span></div>' +
        '<div class="tile-value">' + esc(t.value) + '<small>' + t.unit + '</small></div>' +
        (t.meter != null ? '<div class="meter" aria-hidden="true"><span style="width:' + Math.min(100, t.meter) + '%"></span></div>' : "") +
        '<div class="tile-sub">' + esc(t.sub) + '</div></div>';
    }).join("");

    // Sunrise / sunset with sun position on the arc
    if (c.sys) {
      $("curSunrise").textContent = W.fmtTime(c.sys.sunrise, tz);
      $("curSunset").textContent = W.fmtTime(c.sys.sunset, tz);
      var len = c.sys.sunset - c.sys.sunrise;
      var hrs = Math.floor(len / 3600), mins = Math.round((len % 3600) / 60);
      var frac = (nowSec - c.sys.sunrise) / len;
      var status;
      if (frac < 0) status = "Before sunrise";
      else if (frac > 1) status = "After sunset";
      else status = "Sun is up";
      $("curDaylight").innerHTML = "<strong>" + hrs + " h " + mins + " min</strong><span>of daylight · " + status + "</span>";
      placeSun(Math.max(0, Math.min(1, frac)), frac >= 0 && frac <= 1);
    }

    // Next 24 hours (first 8 forecast records)
    $("hourStrip").innerHTML = state.data.forecast.list.slice(0, 8).map(function (r) {
      var rw = r.weather[0];
      var night = r.sys && r.sys.pod === "n";
      var pop = Math.round((r.pop || 0) * 100);
      return '<div class="hour">' +
        '<span class="h-time">' + W.fmtHour(r.dt, tz) + '</span>' +
        '<ion-icon name="' + W.iconFor(rw, night) + '" aria-hidden="true"></ion-icon>' +
        '<span class="h-temp">' + W.round(r.main.temp) + '&deg;</span>' +
        '<span class="h-pop' + (pop >= 50 ? " high" : "") + '">' + (pop > 0 ? '<ion-icon name="water" aria-hidden="true"></ion-icon>' + pop + "%" : "&nbsp;") + '</span>' +
        '</div>';
    }).join("");

    $("curUpdated").textContent = "Live data from OpenWeatherMap · updated " +
      W.fmtTime(Math.floor(state.data.retrievedAt / 1000), tz) + " local time";
    show("nowData", true);
  }

  function placeSun(frac, up) {
    // Point on the ellipse arc from (20,110) to (280,110), radius 130 x 100
    var angle = Math.PI * (1 - frac);
    var x = 150 + 130 * Math.cos(angle);
    var y = 110 - 100 * Math.sin(angle);
    var dot = $("sunDot");
    dot.setAttribute("cx", x.toFixed(1));
    dot.setAttribute("cy", y.toFixed(1));
    dot.classList.toggle("down", !up);
    var done = $("sunArcDone");
    var total = done.getTotalLength ? done.getTotalLength() : 370;
    done.style.strokeDasharray = total;
    done.style.strokeDashoffset = total * (1 - frac);
  }

  /* ---------------- VIEW 2: forecast ---------------- */
  function groupByDay() {
    var tz = state.data.current.timezone;
    var days = [];
    state.data.forecast.list.forEach(function (r) {
      var k = W.dayKey(r.dt, tz);
      var d = days[days.length - 1];
      if (!d || d.key !== k) { d = { key: k, rows: [] }; days.push(d); }
      d.rows.push(r);
    });
    return days;
  }

  function renderForecast() {
    var tz = state.data.current.timezone;
    var list = state.data.forecast.list;
    var days = groupByDay();
    show("fcEmpty", false);
    show("fcData", true);

    $("fcTitle").textContent = "5-day forecast";
    $("fcLead").textContent = placeName() + " · " + list.length + " three-hour records from " +
      W.fmtDateTime(list[0].dt, tz) + " to " + W.fmtDateTime(list[list.length - 1].dt, tz) +
      " (local time, " + W.tzLabel(tz) + ")";

    // Day chips
    var chips = '<button class="day-chip' + (state.day === "all" ? " on" : "") + '" data-day="all" role="tab" aria-selected="' + (state.day === "all") + '">' +
      '<span class="dc-name">All</span><span class="dc-sub">5 days</span></button>';
    chips += days.map(function (d) {
      var r0 = d.rows[0];
      var on = state.day === d.key;
      return '<button class="day-chip' + (on ? " on" : "") + '" data-day="' + d.key + '" role="tab" aria-selected="' + on + '">' +
        '<span class="dc-name">' + W.fmtDay(r0.dt, tz) + '</span><span class="dc-sub">' + W.fmtDate(r0.dt, tz).split(" ").slice(1).join(" ") + '</span></button>';
    }).join("");
    $("dayChips").innerHTML = chips;

    // Daily overview with min / max bars
    var allMin = Math.min.apply(null, list.map(function (r) { return r.main.temp; }));
    var allMax = Math.max.apply(null, list.map(function (r) { return r.main.temp; }));
    var span = Math.max(1, allMax - allMin);
    $("dailyList").innerHTML = days.map(function (d) {
      var temps = d.rows.map(function (r) { return r.main.temp; });
      var lo = Math.min.apply(null, temps), hi = Math.max.apply(null, temps);
      var pop = Math.round(Math.max.apply(null, d.rows.map(function (r) { return r.pop || 0; })) * 100);
      // most common condition of the day (prefer daytime)
      var dayRows = d.rows.filter(function (r) { return !r.sys || r.sys.pod === "d"; });
      var pick = (dayRows.length ? dayRows : d.rows)[Math.floor((dayRows.length ? dayRows : d.rows).length / 2)];
      var left = ((lo - allMin) / span) * 100, width = Math.max(4, ((hi - lo) / span) * 100);
      return '<ion-item button="true" detail="false" data-day="' + d.key + '" class="day-row">' +
        '<div class="dr-day" slot="start"><strong>' + W.fmtDay(d.rows[0].dt, tz) + '</strong><span>' +
        W.fmtDate(d.rows[0].dt, tz).split(" ").slice(1).join(" ") + '</span></div>' +
        '<ion-icon class="dr-icon" name="' + W.iconFor(pick.weather[0], false) + '" aria-hidden="true"></ion-icon>' +
        '<div class="dr-main"><span class="dr-desc">' + esc(W.cap(pick.weather[0].description)) +
        (pop > 0 ? ' <span class="dr-pop">' + pop + '% rain</span>' : "") + '</span>' +
        '<div class="range"><span class="lo">' + W.round(lo) + '&deg;</span>' +
        '<div class="range-track" aria-hidden="true"><span style="left:' + left + '%;width:' + width + '%"></span></div>' +
        '<span class="hi">' + W.round(hi) + '&deg;</span></div>' +
        '<span class="dr-count">' + d.rows.length + (d.rows.length === 1 ? ' record' : ' records') + '</span></div>' +
        '</ion-item>';
    }).join("");

    renderRecords();
    if (state.view === "forecast") renderChart();
  }

  function selectedRows() {
    var tz = state.data.current.timezone;
    var list = state.data.forecast.list;
    if (state.day === "all") return list;
    return list.filter(function (r) { return W.dayKey(r.dt, tz) === state.day; });
  }

  function renderChart() {
    if (!state.data || !window.Chart) {
      if (!window.Chart) $("chartHint").textContent = "Chart library failed to load.";
      return;
    }
    var rows = selectedRows();
    var all = state.day === "all";
    // Wide, scrollable canvas for all 40 records; fit the screen for one day
    // (about 46px per 3-hour record keeps every time label readable)
    var perPoint = 46;
    var axes = state.metric === "rain" ? 96 : 56;   // room for the y-axis (two axes for rain)
    var boxWidth = $("chartScroll").clientWidth || 320;
    var width = Math.max(boxWidth, rows.length * perPoint + axes);
    $("chartBox").style.width = width + "px";
    var info = window.ForecastChart.draw($("forecastChart"), rows, state.data.current.timezone, state.metric, all);
    $("chartTitle").textContent = info.title;
    $("chartCount").textContent = rows.length + (rows.length === 1 ? " record" : " records");
    var scrolls = width > boxWidth + 2;
    $("chartHint").textContent = (all ? "All " + rows.length + " three-hour records in order. " : "") +
      (scrolls ? "Swipe the chart sideways to see later times. " : "") + "Tap a point for details. Times are local time.";
    $("forecastChart").setAttribute("aria-label", info.title + " for " + rows.length + " three-hour records");
    $("chartScroll").scrollLeft = 0;
  }

  function renderRecords() {
    var tz = state.data.current.timezone;
    var days = groupByDay().filter(function (d) { return state.day === "all" || d.key === state.day; });
    $("recordsTitle").textContent = state.day === "all" ? "Every 3 hours (all days)" : "Every 3 hours";
    $("recordList").innerHTML = days.map(function (d) {
      return '<div class="rec-day"><h3>' + W.fmtDayLong(d.rows[0].dt, tz) + ', ' +
        W.fmtDate(d.rows[0].dt, tz).split(" ").slice(1).join(" ") + '</h3>' +
        '<div class="rec-table" role="table" aria-label="Three-hour forecast">' +
        '<div class="rec-row rec-headrow" role="row"><span role="columnheader">Time</span><span role="columnheader">Weather</span>' +
        '<span role="columnheader">&deg;C</span><span role="columnheader">Rain</span><span role="columnheader">Wind</span></div>' +
        d.rows.map(function (r) {
          var night = r.sys && r.sys.pod === "n";
          return '<div class="rec-row" role="row">' +
            '<span role="cell" class="rt">' + W.fmtHour(r.dt, tz) + '</span>' +
            '<span role="cell" class="rw"><ion-icon name="' + W.iconFor(r.weather[0], night) + '" aria-hidden="true"></ion-icon>' + esc(W.cap(r.weather[0].description)) + '</span>' +
            '<span role="cell" class="rtemp">' + W.round(r.main.temp) + '&deg;</span>' +
            '<span role="cell">' + Math.round((r.pop || 0) * 100) + '%</span>' +
            '<span role="cell">' + W.msToKmh(r.wind.speed) + ' km/h</span></div>';
        }).join("") + '</div></div>';
    }).join("");
  }

  function selectDay(key) {
    state.day = key;
    document.querySelectorAll("#dayChips .day-chip").forEach(function (b) {
      var on = b.getAttribute("data-day") === key;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on);
    });
    renderChart();
    renderRecords();
  }

  /* ---------------- VIEW 3: AI assistant ---------------- */
  function updateAIContext() {
    var el = $("aiContext");
    if (!state.data) {
      el.className = "context-chip warn";
      el.innerHTML = '<ion-icon name="information-circle-outline" aria-hidden="true"></ion-icon>' +
        '<span>No weather data yet. <a href="#" data-goto="now">Search for a place first</a>, then ask your question.</span>';
      return;
    }
    var tz = state.data.current.timezone;
    el.className = "context-chip ok";
    el.innerHTML = '<ion-icon name="location" aria-hidden="true"></ion-icon>' +
      '<span>Using data for <strong>' + esc(placeName()) + '</strong> · current weather + ' +
      state.data.forecast.list.length + ' forecast records · retrieved ' +
      W.fmtTime(Math.floor(state.data.retrievedAt / 1000), tz) + ' local</span>';
  }

  function announcePlaceChange(label) {
    if (!state.lastPlaceForChat || state.lastPlaceForChat === label) { state.lastPlaceForChat = label; return; }
    state.lastPlaceForChat = label;
    if ($("chatLog").children.length) {
      var div = document.createElement("div");
      div.className = "chat-divider";
      div.innerHTML = '<span>New search: answers below use <strong>' + esc(label) + '</strong></span>';
      $("chatLog").appendChild(div);
    }
  }

  function renderSuggestions() {
    $("suggestChips").innerHTML = SUGGESTED.map(function (q) {
      return '<button type="button" class="suggest" data-q="' + esc(q) + '">' + esc(q) + '</button>';
    }).join("");
  }

  function addBubble(type, html) {
    var div = document.createElement("div");
    div.className = "bubble " + type;
    div.innerHTML = html;
    $("chatLog").appendChild(div);
    return div;
  }

  function askAI(question) {
    question = (question || "").trim();
    if (!question) { toast("Type a question first.", "warning", "alert-circle-outline"); return; }
    if (state.asking) return;

    addBubble("user", esc(question));

    // No data yet: prompt the user to search first (no API call)
    if (!state.data) {
      addBubble("ai notice", '<div class="ai-tag"><ion-icon name="sparkles" aria-hidden="true"></ion-icon>AI Assistant</div>' +
        '<p>I don\'t have any weather data yet. Please <strong>search for a town or city</strong> first, ' +
        'then ask me again and I\'ll answer using that place\'s live weather.</p>' +
        '<ion-button size="small" data-goto="now">Search a place</ion-button>');
      scrollChat();
      return;
    }

    var label = placeName();
    var dataSnapshot = state.data;   // answer uses the data at the moment of asking
    state.asking = true;
    $("askBtn").disabled = true;
    var pending = addBubble("ai loading", '<div class="ai-tag"><ion-icon name="sparkles" aria-hidden="true"></ion-icon>AI Assistant · ' + esc(label) + '</div>' +
      '<div class="typing" aria-label="AI is thinking"><span></span><span></span><span></span></div><p class="note">Reading the weather data&hellip;</p>');
    scrollChat();
    setAskValue("");

    window.WeatherAI.ask(question, dataSnapshot).then(function (res) {
      pending.className = "bubble ai";
      pending.innerHTML = '<div class="ai-tag"><ion-icon name="sparkles" aria-hidden="true"></ion-icon>AI Assistant · ' + esc(label) + '</div>' +
        '<div class="ai-text">' + window.WeatherAI.renderMarkdown(res.text) + '</div>' +
        '<p class="ai-meta">Based on OpenWeatherMap data retrieved ' +
        W.fmtTime(Math.floor(dataSnapshot.retrievedAt / 1000), dataSnapshot.current.timezone) + ' local time · ' + esc(res.model) + '</p>';
    }).catch(function (err) {
      pending.className = "bubble ai error";
      pending.innerHTML = '<div class="ai-tag"><ion-icon name="alert-circle" aria-hidden="true"></ion-icon>Couldn\'t get an answer</div>' +
        '<p>' + esc(err && err.message ? err.message : "Please try again.") + '</p>' +
        '<ion-button size="small" fill="outline" class="retry" data-q="' + esc(question) + '">Try again</ion-button>';
      toast("AI request failed", "danger", "alert-circle-outline");
    }).then(function () {
      state.asking = false;
      $("askBtn").disabled = false;
      scrollChat();
    });
  }

  function setAskValue(v) { $("askInput").value = v; }
  function scrollChat() {
    var content = $("content");
    setTimeout(function () {
      var log = $("chatLog");
      var last = log.lastElementChild;
      if (last && content.scrollToPoint && content.getScrollElement) {
        content.getScrollElement().then(function (se) {
          var y = last.getBoundingClientRect().top - se.getBoundingClientRect().top + se.scrollTop - 80;
          content.scrollToPoint(0, Math.max(0, y), 300);
        });
      }
    }, 60);
  }

  /* ---------------- events ---------------- */
  // Ignore a second trigger of the same action within 400 ms
  var lastRun = {};
  function once(name, fn) {
    var now = Date.now();
    if (lastRun[name] && now - lastRun[name] < 400) return;
    lastRun[name] = now;
    fn();
  }

  function bind() {
    $("searchForm").addEventListener("submit", function (e) {
      e.preventDefault();
      once("search", function () { search($("cityInput").value); });
    });
    $("cityInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); once("search", function () { search($("cityInput").value); }); }
    });

    document.querySelectorAll("#tabBar ion-tab-button").forEach(function (b) {
      b.addEventListener("click", function () { goTo(b.getAttribute("data-view")); });
    });

    document.addEventListener("click", function (e) {
      var g = e.target.closest("[data-goto]");
      if (g) {
        e.preventDefault();
        goTo(g.getAttribute("data-goto"));
        if (g.getAttribute("data-goto") === "now" && !state.data) {
          setTimeout(function () { $("cityInput").setFocus && $("cityInput").setFocus(); }, 250);
        }
        return;
      }
      var chip = e.target.closest("[data-place]");
      if (chip) { search(chip.getAttribute("data-place")); return; }
      var day = e.target.closest("[data-day]");
      if (day && state.data) {
        selectDay(day.getAttribute("data-day"));
        if (day.classList.contains("day-row")) {
          $("dayChips").scrollIntoView({ behavior: "smooth", block: "start" });
        }
        return;
      }
      var sug = e.target.closest(".suggest, .retry");
      if (sug) { askAI(sug.getAttribute("data-q")); }
    });

    $("metricSeg").addEventListener("ionChange", function (e) {
      state.metric = e.detail.value;
      renderChart();
    });

    $("askForm").addEventListener("submit", function (e) {
      e.preventDefault();
      once("ask", function () { askAI($("askInput").value); });
    });
    $("clearChat").addEventListener("click", function () {
      $("chatLog").innerHTML = "";
      state.lastPlaceForChat = state.data ? placeName() : null;
    });

    var resizeTimer;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { if (state.view === "forecast" && state.data) renderChart(); }, 200);
    });
  }

  function start() {
    renderQuickChips();
    renderSuggestions();
    updateAIContext();
    bind();
    // Re-open the last searched place (fresh live data)
    var last = storageGet("skycast:last");
    if (last) search(last);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
