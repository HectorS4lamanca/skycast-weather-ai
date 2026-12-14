# SkyCast – Weather Dashboard with AI Assistant

A mobile weather app built with Ionic that shows live weather, a 5-day forecast with charts, and an AI assistant that answers questions about the weather.

Mobile Web Programming (STTGK3013) · Assignment 2 · Universiti Utara Malaysia

## Features

- **Search any city**, with quick chips for recently searched places
- **Right now:** current conditions, feels-like temperature, humidity, wind, pressure and visibility
- **Sunrise and sunset** shown on a sun path
- **Next 24 hours** at a glance
- **5-day forecast** with a daily overview and 3-hourly records
- **Interactive charts** (Chart.js): temperature, chance of rain with rainfall, humidity and wind
- **AI Weather Assistant** powered by Google Gemini
  - Answers using the forecast for the selected place
  - Suggested questions to get started
  - Tries the next Gemini model automatically if one is unavailable
- Clear loading, error and empty states

## Tech stack

HTML, CSS, JavaScript, Ionic, Chart.js, OpenWeatherMap API, Google Gemini API, Cordova/Monaca (Android build)

## Project structure

```
www/index.html        App layout and pages
www/js/weather.js     OpenWeatherMap requests and time formatting
www/js/charts.js      Forecast charts
www/js/ai.js          Gemini assistant (prompt context, model fallback)
www/js/app.js         Navigation, rendering and events
www/js/config.js      API keys and settings
```

## Run it yourself

1. Get a free [OpenWeatherMap](https://openweathermap.org/api) key and a [Google AI Studio](https://aistudio.google.com/) key.
2. Paste both keys into `www/js/config.js`.
3. Open `www/index.html` in a browser, or build the Android app with Monaca or Cordova.

> API keys are not included in this repository.
