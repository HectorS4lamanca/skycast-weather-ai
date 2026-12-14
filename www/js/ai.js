
(function () {
  "use strict";
  var W = window.Weather;
  var GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
  var workingModel = null;   // remembered after the first successful call

  /* Rules for the AI: answer only from the supplied data */
  var SYSTEM_RULES = [
    "You are the AI Weather Assistant inside a mobile weather app called SkyCast.",
    "Answer ONLY from the weather data provided in WEATHER_DATA. Do not use outside knowledge about the weather or guess.",
    "The data is for ONE location: the most recently searched place named in WEATHER_DATA.location. Always mention that place name in your answer.",
    "Clearly separate CURRENT weather (from current_weather, observed now) from FORECAST values (from forecast_3h, predictions in 3-hour steps). Say which one you are using.",
    "Give all times in the location's LOCAL time. Each record already has a local_time field; use it. Mention the time zone if helpful.",
    "Use the units given in WEATHER_DATA.units. Wind speeds are in m/s in the raw data; also give km/h (multiply by 3.6). 'pop' is probability of precipitation from 0 to 1; show it as a percentage.",
    "'Today' and 'tomorrow' are relative to WEATHER_DATA.location.local_time_now.",
    "If the answer is not in the data (for example a date beyond the 5-day forecast, or air quality), say that the app's data doesn't include it.",
    "Keep answers short and friendly for a phone screen: 2 to 6 sentences or a short bullet list. You may use **bold** and simple bullet points."
  ].join("\n");

  /* Build the data context sent with every question */
  function buildContext(data) {
    var c = data.current, f = data.forecast;
    var tz = c.timezone;
    var place = c.name + (c.sys && c.sys.country ? ", " + c.sys.country : "");

    // Raw current weather + readable local times
    var current = JSON.parse(JSON.stringify(c));
    current.local_time_observed = W.fmtISO(c.dt, tz);
    if (c.sys) {
      current.sunrise_local = W.fmtISO(c.sys.sunrise, tz);
      current.sunset_local = W.fmtISO(c.sys.sunset, tz);
    }

    // Raw 3-hour forecast records (all of them) + local time for each
    var records = f.list.map(function (r) {
      var copy = JSON.parse(JSON.stringify(r));
      copy.local_time = W.fmtISO(r.dt, tz) + " (" + W.fmtDayLong(r.dt, tz) + ")";
      delete copy.dt_txt; // dt_txt is UTC and could confuse; local_time replaces it
      return copy;
    });

    return {
      location: {
        searched_for: data.query,
        name: place,
        coordinates: c.coord,
        timezone_offset_seconds: tz,
        timezone: W.tzLabel(tz),
        local_time_now: W.fmtISO(Math.floor(Date.now() / 1000), tz) + " (" + W.fmtDayLong(Math.floor(Date.now() / 1000), tz) + ")",
        data_retrieved_local: W.fmtISO(Math.floor(data.retrievedAt / 1000), tz)
      },
      units: {
        temperature: "degrees Celsius (main.temp, main.feels_like, main.temp_min, main.temp_max)",
        humidity: "percent (main.humidity)",
        pressure: "hPa (main.pressure)",
        wind_speed: "metres per second (wind.speed, wind.gust); wind.deg in degrees",
        visibility: "metres",
        clouds: "percent cloud cover (clouds.all)",
        rain_snow: "mm in the last 1 h (current) or 3 h (forecast)",
        pop: "probability of precipitation, 0 to 1",
        dt: "Unix time in seconds, UTC; local_time fields are already converted to the location's local time"
      },
      current_weather: current,
      forecast_3h: {
        count: records.length,
        note: "Each record covers the 3 hours starting at local_time.",
        city: f.city,
        list: records
      }
    };
  }

  function apiKey() {
    var key = (window.APP_CONFIG && window.APP_CONFIG.GEMINI_API_KEY) || "";
    if (!key || key.indexOf("PASTE_") === 0) {
      throw new Error("The Gemini API key is missing. Add it in js/config.js.");
    }
    return key;
  }

  function callModel(model, body) {
    return fetch(GEMINI_BASE + encodeURIComponent(model) + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        return { ok: res.ok, status: res.status, json: json };
      });
    });
  }

  /* Ask Gemini. Tries each configured model until one works. */
  function ask(question, data) {
    var context = buildContext(data);
    var body = {
      systemInstruction: { parts: [{ text: SYSTEM_RULES }] },
      contents: [{
        role: "user",
        parts: [{ text: "WEATHER_DATA (JSON):\n" + JSON.stringify(context) +
                        "\n\nUSER QUESTION: " + question }]
      }],
      generationConfig: { temperature: 0.2 }
    };

    var models = (window.APP_CONFIG.GEMINI_MODELS || ["gemini-flash-latest"]).slice();
    if (workingModel) {
      models = [workingModel].concat(models.filter(function (m) { return m !== workingModel; }));
    }

    function tryNext(i, lastError) {
      if (i >= models.length) return Promise.reject(lastError || new Error("No Gemini model is available for this key."));
      var model = models[i];
      return callModel(model, body).then(function (r) {
        if (r.ok) {
          var cand = r.json.candidates && r.json.candidates[0];
          var parts = cand && cand.content && cand.content.parts;
          var text = parts ? parts.map(function (p) { return p.text || ""; }).join("").trim() : "";
          if (!text) {
            var reason = (cand && cand.finishReason) || (r.json.promptFeedback && r.json.promptFeedback.blockReason) || "empty reply";
            throw new Error("The AI didn't return an answer (" + reason + "). Try rephrasing your question.");
          }
          workingModel = model;
          return { text: text, model: model };
        }
        var msg = (r.json.error && r.json.error.message) || ("HTTP " + r.status);
        // Model not found / retired / not offered to this key: try the next model
        if (r.status === 404 ||
            ((r.status === 400 || r.status === 403) && /model|not found|not supported|no longer available/i.test(msg) && !/api key/i.test(msg))) {
          return tryNext(i + 1, new Error(msg));
        }
        if (r.status === 400 && /api key/i.test(msg)) throw new Error("The Gemini API key was not accepted. Check it in js/config.js.");
        if (r.status === 401 || r.status === 403) throw new Error("The Gemini API key doesn't have permission (" + msg + ").");
        if (r.status === 429) throw new Error("The AI is receiving too many requests. Please wait a moment and try again.");
        if (r.status >= 500) return tryNext(i + 1, new Error("The AI service is temporarily unavailable. Please try again."));
        throw new Error(msg);
      }, function () {
        throw new Error("Couldn't reach the AI service. Check your internet connection and try again.");
      });
    }
    return tryNext(0, null);
  }

  /* Very small, safe Markdown renderer for answers (bold, italics, bullets, paragraphs) */
  function escapeHTML(s) {
    return s.replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch];
    });
  }
  function inline(s) {
    return escapeHTML(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  }
  function renderMarkdown(md) {
    var lines = md.replace(/\r/g, "").split("\n");
    var html = "", inList = false, para = [];
    function flushPara() { if (para.length) { html += "<p>" + inline(para.join(" ")) + "</p>"; para = []; } }
    lines.forEach(function (line) {
      var t = line.trim();
      var bullet = t.match(/^([-*•]|\d+[.)])\s+(.*)$/);
      var heading = t.match(/^#{1,6}\s+(.*)$/);
      if (bullet) {
        flushPara();
        if (!inList) { html += "<ul>"; inList = true; }
        html += "<li>" + inline(bullet[2]) + "</li>";
      } else if (!t) {
        flushPara();
        if (inList) { html += "</ul>"; inList = false; }
      } else if (heading) {
        flushPara();
        if (inList) { html += "</ul>"; inList = false; }
        html += "<p><strong>" + inline(heading[1]) + "</strong></p>";
      } else {
        if (inList) { html += "</ul>"; inList = false; }
        para.push(t);
      }
    });
    flushPara();
    if (inList) html += "</ul>";
    return html;
  }

  window.WeatherAI = { ask: ask, buildContext: buildContext, renderMarkdown: renderMarkdown, escapeHTML: escapeHTML };
})();
