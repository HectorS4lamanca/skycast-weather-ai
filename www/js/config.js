
window.APP_CONFIG = {
  // OpenWeatherMap key (Current Weather + 5 Day / 3 Hour Forecast)
  OPENWEATHER_API_KEY: "PASTE_YOUR_OPENWEATHERMAP_KEY_HERE",

  // Google Gemini API key for the AI Weather Assistant
  GEMINI_API_KEY: "PASTE_YOUR_GEMINI_API_KEY_HERE",

  // Gemini models to try, in order. If one is not available for the key,
  // the app automatically tries the next one.
  GEMINI_MODELS: ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-flash-lite-latest", "gemini-flash-latest"],

  // metric = Celsius, metres per second, hPa
  UNITS: "metric"
};
