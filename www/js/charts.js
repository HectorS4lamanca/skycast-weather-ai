
(function () {
  "use strict";
  var W = window.Weather;
  var chart = null;

  var COLORS = {
    blue: "#2563eb", blueFill: "rgba(37, 99, 235, 0.14)",
    orange: "#ea580c",
    teal: "#0d9488", tealFill: "rgba(13, 148, 136, 0.14)",
    sky: "#0284c7", skyBar: "rgba(2, 132, 199, 0.55)",
    violet: "#7c3aed", violetFill: "rgba(124, 58, 237, 0.12)",
    grid: "rgba(100, 116, 139, 0.15)", text: "#475569", dayLine: "rgba(30, 58, 138, 0.35)"
  };

  /* Settings for each measurement the user can pick */
  var METRICS = {
    temp: {
      title: "Temperature (°C)", unit: "°C",
      datasets: function (rows) {
        return [
          { label: "Temperature (°C)", data: rows.map(function (r) { return round1(r.main.temp); }),
            borderColor: COLORS.blue, backgroundColor: COLORS.blueFill, fill: true, tension: 0.35,
            pointRadius: 3, pointBackgroundColor: COLORS.blue, borderWidth: 2.5, showValues: true },
          { label: "Feels like (°C)", data: rows.map(function (r) { return round1(r.main.feels_like); }),
            borderColor: COLORS.orange, borderDash: [6, 4], fill: false, tension: 0.35,
            pointRadius: 0, borderWidth: 2 }
        ];
      },
      y: { title: "°C" }
    },
    rain: {
      title: "Chance of rain (%) and rain (mm)", unit: "%",
      datasets: function (rows) {
        return [
          { type: "bar", label: "Chance of rain (%)", data: rows.map(function (r) { return Math.round((r.pop || 0) * 100); }),
            backgroundColor: COLORS.skyBar, borderRadius: 6, yAxisID: "y", showValues: true },
          { type: "line", label: "Rain in 3 h (mm)", data: rows.map(function (r) { return r.rain && r.rain["3h"] ? r.rain["3h"] : 0; }),
            borderColor: COLORS.violet, backgroundColor: COLORS.violet, tension: 0.3, pointRadius: 2,
            borderWidth: 2, yAxisID: "y1" }
        ];
      },
      y: { title: "%", min: 0, max: 100 },
      y1: { title: "mm" }
    },
    humidity: {
      title: "Humidity (%)", unit: "%",
      datasets: function (rows) {
        return [
          { label: "Humidity (%)", data: rows.map(function (r) { return r.main.humidity; }),
            borderColor: COLORS.teal, backgroundColor: COLORS.tealFill, fill: true, tension: 0.35,
            pointRadius: 3, pointBackgroundColor: COLORS.teal, borderWidth: 2.5, showValues: true }
        ];
      },
      y: { title: "%", min: 0, max: 100 }
    },
    wind: {
      title: "Wind speed (km/h)", unit: "km/h",
      datasets: function (rows) {
        return [
          { label: "Wind (km/h)", data: rows.map(function (r) { return W.msToKmh(r.wind.speed); }),
            borderColor: COLORS.violet, backgroundColor: COLORS.violetFill, fill: true, tension: 0.35,
            pointRadius: 3, pointBackgroundColor: COLORS.violet, borderWidth: 2.5, showValues: true },
          { label: "Gusts (km/h)", data: rows.map(function (r) { return r.wind.gust != null ? W.msToKmh(r.wind.gust) : null; }),
            borderColor: COLORS.orange, borderDash: [6, 4], fill: false, tension: 0.35, pointRadius: 0, borderWidth: 2 }
        ];
      },
      y: { title: "km/h", min: 0 }
    }
  };

  function round1(n) { return Math.round(n * 10) / 10; }

  /* Plugin: dashed vertical line where a new day starts, with the day name */
  var dayDivider = {
    id: "dayDivider",
    afterDatasetsDraw: function (c) {
      var starts = c.options.plugins.dayDivider && c.options.plugins.dayDivider.starts;
      if (!starts || !starts.length) return;
      var ctx = c.ctx, area = c.chartArea, x = c.scales.x;
      ctx.save();
      ctx.strokeStyle = COLORS.dayLine;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      starts.forEach(function (s) {
        var px = x.getPixelForValue(s.index);
        if (s.index > 0) {
          var half = (x.getPixelForValue(1) - x.getPixelForValue(0)) / 2;
          px -= half;
          ctx.beginPath(); ctx.moveTo(px, area.top); ctx.lineTo(px, area.bottom); ctx.stroke();
        }
      });
      ctx.restore();
    }
  };

  /* Plugin: small value label above each point / bar (readable without tapping) */
  var valueLabels = {
    id: "valueLabels",
    afterDatasetsDraw: function (c) {
      var ctx = c.ctx;
      ctx.save();
      ctx.font = "600 11px Roboto, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = "#1e293b";
      ctx.textAlign = "center";
      c.data.datasets.forEach(function (ds, di) {
        if (!ds.showValues || !c.isDatasetVisible(di)) return;
        var meta = c.getDatasetMeta(di);
        meta.data.forEach(function (el, i) {
          var v = ds.data[i];
          if (v == null) return;
          var text = (ds.type === "bar" ? v + "%" : (Math.round(v) + ""));
          if (ds.type === "bar" && v === 0) return;
          ctx.fillText(text, el.x, el.y - 8);
        });
      });
      ctx.restore();
    }
  };

  /* rows: forecast records to plot; tz: timezone offset (s); metric: key of METRICS */
  function draw(canvas, rows, tz, metric, isAllDays) {
    var m = METRICS[metric] || METRICS.temp;
    var starts = [];
    var lastKey = null;
    var labels = rows.map(function (r, i) {
      var key = W.dayKey(r.dt, tz);
      var first = key !== lastKey;
      if (first) starts.push({ index: i, key: key });
      lastKey = key;
      // Two-line label: time, and the date on the first record of each day
      return [W.fmtHour(r.dt, tz), first ? W.fmtDate(r.dt, tz).replace(/^(\w+) (\d+) (\w+)$/, "$1 $2") : ""];
    });

    var scales = {
      x: {
        grid: { display: false },
        ticks: { color: COLORS.text, autoSkip: false, maxRotation: 0, font: { size: 11 } }
      },
      y: {
        grid: { color: COLORS.grid },
        ticks: { color: COLORS.text, font: { size: 11 } },
        title: { display: true, text: m.y.title, color: COLORS.text, font: { size: 11, weight: "600" } },
        grace: "12%"
      }
    };
    if (m.y.min != null) scales.y.min = m.y.min;
    if (m.y.max != null) { scales.y.max = m.y.max; delete scales.y.grace; }
    if (m.y1) {
      scales.y1 = {
        position: "right", min: 0, suggestedMax: 5,
        grid: { display: false },
        ticks: { color: COLORS.violet, font: { size: 11 } },
        title: { display: true, text: m.y1.title, color: COLORS.violet, font: { size: 11, weight: "600" } }
      };
    }

    var config = {
      type: "line",
      data: { labels: labels, datasets: m.datasets(rows) },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 450 },
        interaction: { mode: "index", intersect: false },
        layout: { padding: { top: 14, right: 6 } },
        scales: scales,
        plugins: {
          legend: { position: "top", align: "start",
            labels: { boxWidth: 12, boxHeight: 12, usePointStyle: true, color: COLORS.text, font: { size: 12 } } },
          tooltip: {
            backgroundColor: "#0f172a", padding: 10, titleFont: { size: 13 }, bodyFont: { size: 13 },
            callbacks: {
              title: function (items) {
                var r = rows[items[0].dataIndex];
                return W.fmtDateTime(r.dt, tz) + " (local)";
              },
              afterBody: function (items) {
                var r = rows[items[0].dataIndex];
                return r.weather && r.weather[0] ? W.cap(r.weather[0].description) : "";
              }
            }
          },
          dayDivider: { starts: isAllDays ? starts : [] }
        }
      },
      plugins: [dayDivider, valueLabels]
    };

    if (chart) chart.destroy();
    chart = new Chart(canvas.getContext("2d"), config);
    return { title: m.title };
  }

  window.ForecastChart = { draw: draw };
})();
