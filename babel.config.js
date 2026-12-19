module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Drizzle migrations (.sql) are included in the bundle as text
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
