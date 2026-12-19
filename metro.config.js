const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Drizzle migrations
config.resolver.sourceExts.push('sql');
// Do not bundle throwaway code from M0
config.resolver.blockList = [/\/spikes\/.*/];
module.exports = config;
