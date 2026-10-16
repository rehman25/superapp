const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration — https://reactnative.dev/docs/metro
 *
 * blockList keeps Metro's file watcher out of the native BUILD output
 * (android/app/.cxx is created+deleted by CMake during a native build; watching
 * those transient dirs crashes the Node fallback watcher on Windows with ENOENT).
 * blockList takes a single RegExp, so the patterns are combined with alternation.
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const blockList = new RegExp(
  [
    'android[\\\\/]app[\\\\/]build[\\\\/].*',
    'android[\\\\/]app[\\\\/]\\.cxx[\\\\/].*',
    'android[\\\\/]\\.cxx[\\\\/].*',
    'android[\\\\/]build[\\\\/].*',
    'android[\\\\/]\\.gradle[\\\\/].*',
    'ios[\\\\/]build[\\\\/].*',
    'assets-extracted[\\\\/].*',
  ].join('|'),
);

const config = {
  resolver: { blockList },
  server: {
    // Dev-only workaround (2026-10-05, Node 24 + Metro 0.87 on Windows): the app's bundle download asks for
    // `Accept: multipart/mixed` and Metro's chunked multipart reply makes OkHttp fail with
    // `ProtocolException: Expected leading [0-9a-fA-F] character but was 0xd` — the emulator then sits on a
    // blank screen with zero ReactNativeJS lines (6/6 relaunches on 2026-10-05). Metro only goes multipart
    // when that header is present (MultipartResponse.wrapIfSupported), so it is dropped here and the plain
    // bundle is served instead; `BundleDownloader` reads a non-multipart body directly. Only the progress
    // percentages are lost. Release builds never touch Metro.
    enhanceMiddleware: middleware => (req, res, next) => {
      if (/multipart\/mixed/i.test(String(req.headers.accept || ''))) delete req.headers.accept;
      return middleware(req, res, next);
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
