
(function () {
  "use strict";

  var OWM_BASE = "https://api.openweathermap.org/data/2.5/";
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var DAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  /* Error with a friendly title the UI can show */
  function WeatherError(title, message, code) {
    this.name = "WeatherError";
    this.title = title;
    this.message = message;
    this.code = code;
  }
  WeatherError.prototype = Object.create(Error.prototype);

  function apiKey() {
    var key = (window.APP_CONFIG && window.APP_CONFIG.OPENWEATHER_API_KEY) || "";
    if (!key || key.indexOf("PASTE_") === 0) {
      throw new WeatherError("Weather key missing",
        "Add your OpenWeatherMap API key in js/config.js, then rebuild the app.", "nokey");
    }
    return key;
  }

  /* One fetch() call with a timeout and clear error messages */
  function getJSON(endpoint, place) {
    var url = OWM_BASE + endpoint +
      "?q=" + encodeURIComponent(place) +
      "&units=" + encodeURIComponent(window.APP_CONFIG.UNITS || "metric") +
      "&appid=" + encodeURIComponent(apiKey());

    var controller = ("AbortController" in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, 15000);

    return fetch(url, controller ? { signal: controller.signal } : {})
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          clearTimeout(timer);
          if (res.ok) return body;
          if (res.status === 404) {
            throw new WeatherError("Place not found",
              "We couldn't find \"" + place + "\". Check the spelling or add the country, e.g. \"Ipoh, MY\".", "notfound");
          }
          if (res.status === 401) {
            throw new WeatherError("Weather key not accepted",
              "OpenWeatherMap rejected the API key. New keys can take up to 2 hours to activate.", "badkey");
          }
          if (res.status === 429) {
            throw new WeatherError("Too many requests",
              "The weather service is busy. Please wait a minute and try again.", "ratelimit");
          }
          throw new WeatherError("Weather service error",
            (body && body.message ? body.message : "Request failed") + " (HTTP " + res.status + ").", "http");
        });
      }, function (err) {
        clearTimeout(timer);
        if (err && err.name === "AbortError") {
          throw new WeatherError("Request timed out", "The weather service took too long. Check your connection and try again.", "timeout");
        }
        throw new WeatherError("No connection", "Couldn't reach the weather service. Check your internet connection and try again.", "network");
      });
  }

  /* Fetch current weather first (to confirm the place), then the forecast
     for the SAME coordinates so both always describe one location. */
  function fetchWeather(place) {
    return getJSON("weather", place).then(function (current) {
      var coordQuery = null;
      if (current && current.coord) {
        coordQuery = current.coord;
      }
      var forecastPromise = coordQuery ? getForecastByCoord(coordQuery) : getJSON("forecast", place);
      return forecastPromise.then(function (forecast) {
        if (!forecast || !forecast.list || !forecast.list.length) {
          throw new WeatherError("Forecast unavailable", "The forecast service returned no data for this place.", "noforecast");
        }
        return { current: current, forecast: forecast, retrievedAt: Date.now(), query: place };
      });
    });
  }

  function getForecastByCoord(coord) {
    var url = OWM_BASE + "forecast?lat=" + coord.lat + "&lon=" + coord.lon +
      "&units=" + encodeURIComponent(window.APP_CONFIG.UNITS || "metric") +
      "&appid=" + encodeURIComponent(apiKey());
    return fetch(url).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) {
          throw new WeatherError("Forecast unavailable",
            (body && body.message ? body.message : "Forecast request failed") + " (HTTP " + res.status + ").", "http");
        }
        return body;
      });
    }, function () {
      throw new WeatherError("No connection", "Couldn't reach the forecast service. Check your internet connection.", "network");
    });
  }

  /* ---------- Time helpers (always in the searched place's local time) ---------- */
  // dt: Unix seconds (UTC); tz: offset from UTC in seconds (from the API)
  function localDate(dt, tz) { return new Date((dt + tz) * 1000); }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function fmtTime(dt, tz) {
    var d = localDate(dt, tz);
    var h = d.getUTCHours(), m = d.getUTCMinutes();
    var ap = h >= 12 ? "PM" : "AM";
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ":" + pad(m) + " " + ap;
  }
  function fmtHour(dt, tz) {
    var d = localDate(dt, tz);
    var h = d.getUTCHours();
    var ap = h >= 12 ? "PM" : "AM";
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + " " + ap;
  }
  function fmtDay(dt, tz) { var d = localDate(dt, tz); return DAYS[d.getUTCDay()]; }
  function fmtDayLong(dt, tz) { var d = localDate(dt, tz); return DAYS_LONG[d.getUTCDay()]; }
  function fmtDate(dt, tz) {
    var d = localDate(dt, tz);
    return DAYS[d.getUTCDay()] + " " + d.getUTCDate() + " " + MONTHS[d.getUTCMonth()];
  }
  function fmtDateTime(dt, tz) { return fmtDate(dt, tz) + ", " + fmtTime(dt, tz); }
  function fmtISO(dt, tz) {
    var d = localDate(dt, tz);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) +
      " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
  }
  function dayKey(dt, tz) {
    var d = localDate(dt, tz);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }
  function tzLabel(tz) {
    var sign = tz >= 0 ? "+" : "-";
    var a = Math.abs(tz);
    return "UTC" + sign + pad(Math.floor(a / 3600)) + ":" + pad(Math.floor((a % 3600) / 60));
  }

  /* ---------- Value helpers ---------- */
  function round(n) { return Math.round(n); }
  function msToKmh(ms) { return Math.round(ms * 3.6); }
  function compass(deg) {
    var dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return dirs[Math.round(((deg % 360) / 45)) % 8];
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }

  /* Map OpenWeatherMap condition codes to local Ionicons
     (works offline, no image downloads needed) */
  function iconFor(weather, isNight) {
    var id = weather && weather.id ? weather.id : 800;
    if (id >= 200 && id < 300) return "thunderstorm";
    if (id >= 300 && id < 600) return "rainy";
    if (id >= 600 && id < 700) return "snow";
    if (id >= 700 && id < 800) return "cloudy";       // mist, haze, fog
    if (id === 800) return isNight ? "moon" : "sunny";
    if (id === 801 || id === 802) return isNight ? "cloudy-night" : "partly-sunny";
    return "cloudy";
  }
  /* Colour family for the hero card background */
  function moodFor(weather, isNight) {
    var id = weather && weather.id ? weather.id : 800;
    if (isNight) return "night";
    if (id >= 200 && id < 300) return "storm";
    if (id >= 300 && id < 600) return "rain";
    if (id >= 700 && id < 800) return "mist";
    if (id >= 803) return "cloud";
    return "clear";
  }

  window.Weather = {
    fetchWeather: fetchWeather,
    WeatherError: WeatherError,
    fmtTime: fmtTime, fmtHour: fmtHour, fmtDay: fmtDay, fmtDayLong: fmtDayLong,
    fmtDate: fmtDate, fmtDateTime: fmtDateTime, fmtISO: fmtISO, dayKey: dayKey, tzLabel: tzLabel,
    round: round, msToKmh: msToKmh, compass: compass, cap: cap,
    iconFor: iconFor, moodFor: moodFor
  };
})();
