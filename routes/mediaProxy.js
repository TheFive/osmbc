import { createProxyMiddleware } from "http-proxy-middleware";

import { toMediaPrefixes } from "../util/mediaFolder.js";

/**
 * Simulate the forwarding of the web server (nginx) for local development:
 * fetch the files below every local media path from `remote`. Only with
 * `"externally mirrored": false`; in production nginx does it, so it is off.
 * Mount it before the login check: pictures are public.
 * @param {object} app express app
 * @param {object} mediaFolder setting `"media folder"`
 * @returns {void}
 */
export function mountMediaProxy(app, mediaFolder) {
  if (mediaFolder["externally mirrored"] !== false) return;
  for (const prefix of toMediaPrefixes(mediaFolder.local)) {
    app.use(prefix, createProxyMiddleware({
      target: mediaFolder.remote,
      changeOrigin: true,
      // express cuts the mount path off, the remote site needs it
      pathRewrite: (path) => prefix + path
    }));
  }
}
