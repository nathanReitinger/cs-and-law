/* CS&Law: Flask in the browser, part 3 of 3 (inside each app page).

   The classroom apps were written to live at the root of a server, so some
   links point at "/..." directly. Inside a demo frame the app lives under
   demos/<id>/live/<instance>/<persona>/, so this script points those links
   at the right place before anyone can click them. fetch() calls need no
   help: the service worker already sees them. */
(function () {
  "use strict";
  var m = location.pathname.match(/^(.*\/demos\/[a-z0-9-]+\/live\/[a-z0-9]+\/[a-z0-9-]+)(\/.*)?$/);
  if (!m) return;
  var PREFIX = m[1];
  window.FLASKBOX = { prefix: PREFIX };   // lets an app tell it is running in the browser copy

  function fix(u) {
    if (typeof u !== "string") return u;
    if (u.charAt(0) === "/" && u.charAt(1) !== "/" && u.indexOf(PREFIX + "/") !== 0 && u !== PREFIX) return PREFIX + u;
    return u;
  }
  function rewrite(el) {
    if (!el || el.nodeType !== 1) return;
    var attr = el.tagName === "FORM" ? "action" : (el.tagName === "A" || el.tagName === "AREA") ? "href" : el.hasAttribute("formaction") ? "formaction" : null;
    if (!attr || !el.hasAttribute(attr)) return;
    var v = el.getAttribute(attr), f = fix(v);
    if (f !== v) el.setAttribute(attr, f);
  }
  function sweep(root) {
    rewrite(root);
    if (root.querySelectorAll) root.querySelectorAll("a[href],area[href],form[action],[formaction]").forEach(rewrite);
  }
  new MutationObserver(function (muts) {
    muts.forEach(function (mu) {
      if (mu.type === "attributes") rewrite(mu.target);
      else mu.addedNodes.forEach(function (n) { if (n.nodeType === 1) sweep(n); });
    });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "action", "formaction"] });
  document.addEventListener("DOMContentLoaded", function () { sweep(document.documentElement); });

  // Beacons do not always pass through service workers; send them as fetches.
  if (navigator.sendBeacon) {
    navigator.sendBeacon = function (url, data) {
      try { fetch(fix(String(url)), { method: "POST", body: data, keepalive: true, credentials: "same-origin" }); return true; }
      catch (e) { return false; }
    };
  }
  var open = window.open;
  window.open = function (u) { var a = Array.prototype.slice.call(arguments); a[0] = fix(u); return open.apply(window, a); };
  ["pushState", "replaceState"].forEach(function (k) {
    var orig = history[k];
    history[k] = function (s, t, u) { return orig.call(history, s, t, u == null ? u : fix(String(u))); };
  });

  // Tell the demo page what this frame is showing, for its address bar.
  function report() {
    try { parent.postMessage({ type: "flaskbox-nav", path: (m[2] || "/") + location.search, title: document.title }, location.origin); } catch (e) {}
  }
  report();
  window.addEventListener("load", report);
})();
