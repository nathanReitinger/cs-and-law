/* The instructor's page: live results (the warm-up, then how the class
   leaned on each scenario, by group), a presenter view for class, the
   Builder for everything students see, and settings. Data comes from
   /api/instructor/* and refreshes every few seconds while the tab is open. */
(function () {
  "use strict";

  var boot = JSON.parse(document.getElementById("boot").textContent);
  var data = boot.data;
  var STUDENT_URL = boot.student_url;
  var SHORT_URL = STUDENT_URL.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  var POLL_MS = 3000;
  var root = document.documentElement;
  var Trend = window.HQTrend;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // ---------------------------------------------------------------- helpers

  function $(sel, scope) { return (scope || document).querySelector(sel); }
  function $$(sel, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function inline(s) { return esc(s).replace(/\*([^*\n]+)\*/g, "<em>$1</em>"); }
  // Text with the line breaks the instructor typed; a blank line makes a
  // bigger gap.
  function lines(s) { return inline(String(s == null ? "" : s).trim().replace(/\n{3,}/g, "\n\n")).replace(/\n/g, "<br>"); }
  function plain(s) { return String(s || "").replace(/\*/g, ""); }
  function paragraphs(s) {
    return String(s).split(/\n\s*\n/).map(function (p) {
      return "<p>" + inline(p.trim()).replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
  function pct(n, d) { return d ? Math.round((100 * n) / d) : 0; }
  function answerLabel(n) { return n ? plural(n, "answer") : "No answers yet"; }
  function isWarmup(q) { return q.kind === "warmup"; }
  function visibleQuestions() { return data.questions.filter(function (q) { return !q.hidden; }); }
  function visibleScenarios() { return visibleQuestions().filter(function (q) { return !isWarmup(q); }); }
  function visibleWarmups() { return visibleQuestions().filter(isWarmup); }
  function countsFor(id) { return data.counts[id] || { yes: 0, no: 0 }; }
  function typing(t) { return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); }
  function share(c) { var t = c.yes + c.no; return t ? c.yes / t : null; }
  function label(q) { return q.tag || shorten(plain(q.title), 60); }
  function shorten(s, n) { return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s; }
  function mean(list) {
    var shares = list.map(function (q) { return share(countsFor(q.id)); }).filter(function (s) { return s !== null; });
    return shares.length ? shares.reduce(function (a, b) { return a + b; }, 0) / shares.length : null;
  }

  function trendGroups() {
    if (!Trend) return [];
    return Trend.groupsFrom(visibleScenarios().map(function (q) {
      var c = countsFor(q.id);
      return { id: q.id, title: q.title, tag: q.tag, group: q.group, yes: c.yes, no: c.no };
    }), data.groups);
  }

  function api(method, url, body) {
    var opts = { method: method, headers: { "X-Requested-With": "hq" }, credentials: "same-origin", cache: "no-store" };
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      opts.body = body;
    } else if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(url, opts).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (json) {
        if (!res.ok) {
          var err = new Error((json && json.message) || "Something went wrong. Try again.");
          err.status = res.status;
          err.data = json;
          throw err;
        }
        return json;
      });
    }, function () {
      var err = new Error("Can’t reach the site. Check your connection and try again.");
      err.status = 0;
      throw err;
    });
  }

  function toast(message, kind) {
    var el = document.createElement("div");
    el.className = "toast" + (kind ? " " + kind : "");
    el.setAttribute("role", kind === "error" ? "alert" : "status");
    el.textContent = message;
    $("#toasts").appendChild(el);
    setTimeout(function () {
      el.classList.add("out");
      setTimeout(function () { el.remove(); }, 320);
    }, kind === "error" ? 6500 : 3400);
  }

  function setNum(id, n) {
    var el = document.getElementById(id);
    if (!el || el.textContent === String(n)) return;
    el.textContent = n;
    el.classList.remove("bump");
    void el.offsetWidth;
    el.classList.add("bump");
  }

  // ---------------------------------------------------------------- routing

  var VIEWS = ["results", "present", "builder", "settings"];
  function currentView() {
    var h = location.hash.slice(1);
    if (h === "questions") return "builder";
    return VIEWS.indexOf(h) === -1 ? "results" : h;
  }
  function showView() {
    var v = currentView();
    $$(".i-view").forEach(function (s) { s.hidden = s.getAttribute("data-view") !== v; });
    $$(".tab").forEach(function (t) {
      if (t.getAttribute("data-tab") === v) t.setAttribute("aria-current", "page");
      else t.removeAttribute("aria-current");
    });
    document.body.setAttribute("data-view", v);
    if (v === "present") renderPresent(true);
    if (v === "results" && rtab === "trends") loadTrendCharts();
    if (v === "builder" && !draft) startDraft();
    updateSavebar();
  }
  window.addEventListener("hashchange", showView);

  // ---------------------------------------------------------------- polling

  var pollTimer = 0;
  var signedOut = false;
  function setLive(state) {
    var live = $("#live");
    if (live.getAttribute("data-state") === "stopped") return; // out of date stays out of date
    live.setAttribute("data-state", state);
    $(".live-text", live).textContent = state === "live" ? "Live" : state === "offline" ? "Reconnecting" : state === "paused" ? "Paused" :
      state === "stopped" ? "Out of date" : state === "halted" ? "Stopped" : "Signed out";
    // Hosted copy: full-screen Present shows neither the Live sign nor the session bar,
    // so it says itself when its numbers stop updating.
    var note = $("#present-paused");
    if (note) {
      note.hidden = state !== "paused" && state !== "stopped" && state !== "halted";
      note.textContent = state === "paused"
        ? "Paused after 30 minutes without activity. Move the mouse or press a key to update the numbers."
        : "The numbers stopped updating. Reload the page.";
    }
  }
  // Hosted copy: once the session bar has stopped this page (its room was
  // emptied or deleted, or this browser moved to another room), the page's
  // requests never come back, and the bar adds its "out of date" notice to
  // the page. The Live sign then says so too.
  if (window.cslSession && typeof MutationObserver === "function") {
    var staleWatch = new MutationObserver(function () {
      if (!window.cslSession.stopped()) return;
      staleWatch.disconnect();
      setLive("stopped");
    });
    staleWatch.observe(document.body, { childList: true });
  }
  function refresh() {
    return api("GET", "/api/instructor/results").then(function (r) {
      setLive("live");
      apply(r);
    }, function (err) {
      // Hosted copy: a refresh refused for too many requests (429) is skipped.
      if (err.status === 429) return;
      if (err.status === 401 && err.data && err.data.error === "old_page") {
        // Hosted copy: the session bar didn't load, so nothing would pause these
        // refreshes while nobody is using the page, and the server refuses them
        // (see worker.js). The page stops asking until it is reloaded.
        signedOut = true;
        setLive("halted");
        toast(err.message, "error");
      } else if (err.status === 401) {
        // Hosted copy: there is no password to sign in with again. This browser no longer
        // has the class session's instructor key (its cookie was cleared, say).
        signedOut = true;
        setLive("signed-out");
        toast("This browser is no longer this class session’s instructor, so the results stopped updating. Open the session with its instructor link to see them.", "error");
      } else {
        setLive("offline");
      }
    });
  }
  function poll() {
    clearTimeout(pollTimer);
    if (signedOut) return;
    pollTimer = setTimeout(function () {
      if (document.visibilityState !== "visible") { poll(); return; }
      // Hosted copy: after 30 minutes without input, the session bar holds
      // this request until someone moves the mouse or presses a key, so a
      // forgotten tab doesn't use up the site's daily requests.
      if (window.cslSession && window.cslSession.idle()) setLive("paused");
      refresh().then(poll, poll);
    }, POLL_MS);
  }
  // Hosted copy: the refresh when the tab is shown again also restarts the
  // timer, so the next one comes 3 seconds after it instead of right away.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && !signedOut) {
      clearTimeout(pollTimer);
      refresh().then(poll, poll);
    }
  });

  function apply(next) {
    var changed = JSON.stringify(next.questions) !== JSON.stringify(data.questions) ||
      JSON.stringify(next.settings) !== JSON.stringify(data.settings);
    data = next;
    renderResults();
    renderPresent(false);
    if (draft && !dirty && changed) startDraft();
    else updateBuilderCounts();
    renderSettings(false);
  }

  // ---------------------------------------------------------------- QR code

  // Hosted copy: the QR encoder is the session bar's own (/_session/qr.js),
  // served by this site, instead of qrcode-generator from a CDN.
  function qrSVG(text) {
    if (typeof window.cslQR !== "function") return "";
    try {
      var qr = window.cslQR(text);
      var n = qr.size;
      var d = "";
      for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) if (qr.isDark(r, c)) d += "M" + c + " " + r + "h1v1h-1z";
      }
      var size = n + 4;
      return '<svg viewBox="-2 -2 ' + size + " " + size + '" shape-rendering="crispEdges" aria-hidden="true">' +
        '<rect x="-2" y="-2" width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d + '" fill="#111"/></svg>';
    } catch (e) {
      return "";
    }
  }
  function drawQRs() {
    var svg = qrSVG(STUDENT_URL);
    $$("[data-qr]").forEach(function (el) {
      el.innerHTML = svg;
      el.hidden = !svg;
    });
  }
  var qrLib = document.getElementById("qr-lib");
  if (qrLib) {
    qrLib.addEventListener("load", drawQRs);
    qrLib.addEventListener("error", function () { $$("[data-qr]").forEach(function (el) { el.hidden = true; }); });
  }

  // ---------------------------------------------------------------- results
  // Four tabs under the link: Overview (who has taken it, how far along they
  // are, what stands out), Results (a tile for each scenario, in blocks along
  // the scale), Trends (the class against the courts, and across the
  // groups), and Cases (each scenario's real story).

  var RTABS = ["overview", "votes", "trends", "cases"];
  var rtab = "overview";
  var caseId = null;
  var lastGrid = "";
  var lastHighlights = "";
  var lastAlign = "";
  var lastCaseList = "";
  var lastCase = "";

  function divided(c) { var t = c.yes + c.no; return t ? Math.abs(c.yes / t - 0.5) : 9; }
  function yesShare(c) { var t = c.yes + c.no; return t ? c.yes / t : -1; }

  // Keeps the list's elements, so bars slide to new values instead of
  // redrawing; items are {key, make(), update(el)} in the order wanted.
  function reconcile(container, items) {
    var existing = {};
    Array.prototype.forEach.call(container.children, function (el) {
      if (el.dataset.key) existing[el.dataset.key] = el;
    });
    items.forEach(function (item, idx) {
      var el = existing[item.key];
      if (!el) {
        el = item.make();
        el.dataset.key = item.key;
      }
      delete existing[item.key];
      item.update(el);
      if (container.children[idx] !== el) container.insertBefore(el, container.children[idx] || null);
    });
    Object.keys(existing).forEach(function (k) { existing[k].remove(); });
  }

  function showRTab(name, focus) {
    if (RTABS.indexOf(name) === -1) name = "overview";
    rtab = name;
    $$(".rtab").forEach(function (t) {
      var on = t.getAttribute("data-rtab") === name;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    $$(".rpanel").forEach(function (p) { p.hidden = p.id !== "rp-" + name; });
    renderResults();
    if (name === "trends") loadTrendCharts();
  }
  $$(".rtab").forEach(function (t) {
    t.addEventListener("click", function () { showRTab(t.getAttribute("data-rtab")); });
    t.addEventListener("keydown", function (e) {
      var i = RTABS.indexOf(t.getAttribute("data-rtab"));
      var to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? RTABS.length - 1 : null;
      if (to === null) return;
      e.preventDefault();
      showRTab(RTABS[(to + RTABS.length) % RTABS.length], true);
    });
  });

  // ----- overview

  function renderWarmups() {
    var warm = visibleWarmups();
    var panel = $("#warmup-panel");
    panel.hidden = !warm.length;
    if (!warm.length) return;
    var list = $("#wu-list");
    reconcile(list, warm.map(function (q) {
      return {
        key: "w:" + q.id,
        make: function () {
          var el = document.createElement("article");
          el.className = "wu-item";
          el.innerHTML = '<h3 class="wu-q"></h3><p class="wu-nums"><span class="wu-pct"></span><span class="wu-detail"></span></p>' + Trend.barHTML("big");
          return el;
        },
        update: function (el) {
          var c = countsFor(q.id);
          var total = c.yes + c.no;
          $(".wu-q", el).innerHTML = lines(q.title);
          $(".wu-pct", el).textContent = total ? pct(c.yes, total) + "% said yes" : "No answers yet";
          $(".wu-detail", el).textContent = total ? c.yes + " yes · " + c.no + " no" : "";
          Trend.setBar($(".lean-bar", el), c.yes, c.no);
        }
      };
    }));
  }

  // One thin bar per student, filling as they answer, so you can watch the
  // class make its way through; above it, how far along the class is.
  function renderProgress() {
    var total = visibleQuestions().length;
    var opened = data.stats.opened;
    var wrap = $("#strip-wrap");
    var whole = $("#class-progress");
    wrap.hidden = whole.hidden = !opened || !total;
    var visible = {};
    visibleQuestions().forEach(function (q) { visible[q.id] = true; });
    var counts = data.grid.map(function (p) {
      return Object.keys(p.answers).filter(function (id) { return visible[id]; }).length;
    });
    var answers = counts.reduce(function (a, b) { return a + b; }, 0);
    setNum("stat-answers", answers);
    if (wrap.hidden) return;
    for (var i = counts.length; i < opened; i++) counts.push(0);
    var strip = $("#strip");
    while (strip.children.length < counts.length) {
      var bar = document.createElement("span");
      bar.className = "strip-bar";
      bar.appendChild(document.createElement("i"));
      strip.appendChild(bar);
    }
    while (strip.children.length > counts.length) strip.lastChild.remove();
    counts.forEach(function (n, k) {
      var bar = strip.children[k];
      bar.firstChild.style.height = (100 * n) / total + "%";
      bar.classList.toggle("done", n === total);
      bar.title = n + " of " + total + " answered";
    });
    var finished = counts.filter(function (n) { return n === total; }).length;
    strip.setAttribute("aria-label", plural(counts.length, "student") + ", " + finished + " finished");
    $("#strip-note").textContent = "Each bar is a student. " + plural(answers, "answer") + " so far; " + finished + " of " + counts.length + " finished.";
    var p = Math.round((100 * answers) / (counts.length * total));
    $("#cp-pct").textContent = p + "%";
    $("#cp-fill").style.width = p + "%";
  }

  // A few scenarios worth talking about first.
  function renderHighlights() {
    var items = visibleScenarios().map(function (q) { return { q: q, c: countsFor(q.id) }; })
      .filter(function (it) { return it.c.yes + it.c.no > 0; });
    var panel = $("#highlights");
    panel.hidden = items.length < 2;
    if (panel.hidden) return;
    function first(order) { return items.slice().sort(order)[0]; }
    var cards = [
      { label: "Most divided", it: first(function (a, b) { return divided(a.c) - divided(b.c); }) },
      { label: hacky() ? "Most called it hacking" : "Most said yes", it: first(function (a, b) { return yesShare(b.c) - yesShare(a.c); }) },
      { label: hacky() ? "Fewest called it hacking" : "Fewest said yes", it: first(function (a, b) { return yesShare(a.c) - yesShare(b.c); }) }
    ];
    var off = alignment().disagree.map(function (q) { return { q: q, c: countsFor(q.id) }; });
    if (off.length) cards.push({ label: "Furthest from the courts", it: off.sort(function (a, b) { return divided(b.c) - divided(a.c); })[0] });
    var key = JSON.stringify(cards.map(function (k) { return [k.label, k.it.q.id, k.it.q.tag, k.it.c]; }));
    if (key === lastHighlights) return;
    lastHighlights = key;
    var grid = $("#hl-grid");
    grid.innerHTML = cards.map(function (k) {
      var c = k.it.c;
      return '<button type="button" class="hl-card" data-open-case="' + esc(k.it.q.id) + '" data-lean="' + Trend.lean(c.yes, c.no).kind + '">' +
        '<span class="hl-label">' + esc(k.label) + "</span>" +
        '<span class="hl-tag">' + inline(label(k.it.q)) + "</span>" +
        '<span class="hl-num"><b>' + pctOf(c) + "%</b> " + esc(yesWords()) + "</span>" +
        Trend.barHTML() +
        '<span class="hl-counts">' + c.yes + " yes · " + c.no + " no</span></button>";
    }).join("");
    $$(".hl-card", grid).forEach(function (el, i) { Trend.setBar($(".lean-bar", el), cards[i].it.c.yes, cards[i].it.c.no); });
  }

  function renderGrid() {
    var qs = visibleQuestions();
    var people = data.grid;
    $("#grid-note").textContent = people.length
      ? plural(people.length, "student") + ", numbered in the order they opened the link. Columns follow your Builder; hover one to see its tag."
      : "Nobody has answered yet.";
    var html = "";
    if (people.length) {
      html = '<table class="matrix"><thead><tr><th scope="col" class="m-corner">Student</th>' +
        qs.map(function (q, i) { return '<th scope="col" title="' + esc(plain(label(q))) + '">' + (isWarmup(q) ? "W" : i + 1 - visibleWarmups().length) + "</th>"; }).join("") +
        '<th scope="col" class="m-total">Yes</th></tr></thead><tbody>' +
        people.map(function (p) {
          var yes = 0;
          var cells = qs.map(function (q) {
            var a = p.answers[q.id];
            if (a === "yes" && !isWarmup(q)) yes++;
            return '<td><span class="cell ' + (a || "none") + '" title="' + esc(plain(label(q))) + ": " + (a || "skipped") + '"></span></td>';
          }).join("");
          return '<tr><th scope="row">#' + p.n + "</th>" + cells + '<td class="m-total">' + yes + "</td></tr>";
        }).join("") +
        "</tbody></table>";
    }
    if (html !== lastGrid) {
      $("#matrix-wrap").innerHTML = html;
      lastGrid = html;
    }
  }

  // ----- results: blocks of tiles, along the scale

  function renderTiles() {
    var scen = visibleScenarios();
    $("#tiles-empty").hidden = scen.length > 0;
    $("#tiles").hidden = !scen.length;
    var blocks = data.groups.map(function (name) { return { name: name, qs: groupMembers(name) }; })
      .filter(function (b) { return b.qs.length; });
    var loose = scen.filter(function (q) { return !q.group; });
    if (loose.length) blocks.push({ name: "", qs: loose });
    var notes = data.settings.group_notes || {};
    reconcile($("#tiles"), blocks.map(function (b, bi) {
      return {
        key: "b:" + b.name,
        make: function () {
          var el = document.createElement("section");
          el.className = "gblock";
          el.innerHTML = '<header class="gb-head"><div class="gb-title"><p class="gb-step"></p><h3 class="gb-name"></h3><p class="gb-note"></p></div>' +
            '<div class="gb-sum"><p class="gb-avg"></p>' + Trend.barHTML("big") + "</div></header>" +
            '<div class="gb-tiles"></div>';
          return el;
        },
        update: function (el) { updateBlock(el, b, bi, blocks.length - (loose.length ? 1 : 0), notes[b.name] || ""); }
      };
    }));
  }
  function updateBlock(el, b, bi, n, note) {
    el.style.setProperty("--tiles", String(Math.min(b.qs.length, 4)));
    $(".gb-step", el).textContent = b.name ? (bi + 1) + " of " + n : "Not in a group";
    $(".gb-name", el).textContent = b.name || "No group";
    var noteEl = $(".gb-note", el);
    noteEl.textContent = note;
    noteEl.hidden = !note;
    var m = mean(b.qs);
    var p = m === null ? null : Math.round(m * 100);
    el.setAttribute("data-lean", p === null ? "none" : Trend.lean(p, 100 - p).kind);
    $(".gb-avg", el).innerHTML = p === null ? "No answers yet" : "<b>" + p + "%</b> " + esc(yesWords()) + ", on average";
    Trend.setBar($(".gb-sum .lean-bar", el), p === null ? 0 : p, p === null ? 0 : 100 - p);
    reconcile($(".gb-tiles", el), b.qs.map(function (q) {
      return { key: "t:" + q.id, make: makeTile, update: function (t) { updateTile(t, q); } };
    }));
  }
  function makeTile() {
    var el = document.createElement("button");
    el.type = "button";
    el.className = "gtile";
    el.innerHTML = '<span class="gt-tag"></span><span class="gt-num"><b class="gt-pct"></b><span class="gt-sign">%</span></span>' +
      '<span class="gt-what"></span>' + Trend.barHTML() +
      '<span class="gt-foot"><span class="gt-counts"></span><span class="gt-lean verdict"></span></span>';
    return el;
  }
  function updateTile(el, q) {
    var c = countsFor(q.id);
    var t = c.yes + c.no;
    var l = Trend.lean(c.yes, c.no);
    el.setAttribute("data-open-case", q.id);
    el.setAttribute("data-lean", l.kind);
    var tagHTML = inline(label(q));
    var tag = $(".gt-tag", el);
    if (tag.innerHTML !== tagHTML) tag.innerHTML = tagHTML;
    $(".gt-pct", el).textContent = t ? l.p : "–";
    $(".gt-sign", el).hidden = !t;
    $(".gt-what", el).textContent = t ? yesWords() : "No answers yet";
    Trend.setBar($(".lean-bar", el), c.yes, c.no);
    $(".gt-counts", el).textContent = c.yes + " yes · " + c.no + " no";
    $(".gt-lean", el).textContent = t ? leanWords(l.kind) : "";
    el.setAttribute("aria-label", plain(label(q)) + ": " + (t ? l.p + "% " + yesWords() + ", " + c.yes + " yes, " + c.no + " no" : "no answers yet") + ". Opens its real case.");
  }

  // ----- trends: the class against the courts

  function alignment() {
    var out = { agree: [], disagree: [], split: [], open: [], waiting: [] };
    visibleScenarios().forEach(function (q) {
      if (!q.verdict) return;
      var a = agreement(q);
      (a ? out[a.kind] : out.waiting).push(q);
    });
    return out;
  }
  function voteMatch() {
    var m = { match: 0, miss: 0 };
    visibleScenarios().forEach(function (q) {
      if (q.verdict !== "hacking" && q.verdict !== "not") return;
      var c = countsFor(q.id);
      var good = q.verdict === "hacking" ? c.yes : c.no;
      m.match += good;
      m.miss += c.yes + c.no - good;
    });
    return m;
  }
  function renderAlignment() {
    var a = alignment();
    var decided = a.agree.length + a.disagree.length + a.split.length;
    var v = voteMatch();
    var votes = v.match + v.miss;
    var note;
    if (!decided && !a.open.length) {
      note = a.waiting.length ? "Nobody has answered the scenarios with real cases yet." : "Add the real cases in the Builder to compare the class with the courts.";
    } else {
      note = "Of the " + plural(decided, "case") + " that came out one way or the other, the class’s majority matched the outcome on " + a.agree.length + "." +
        (votes ? " Of the " + plural(votes, "vote") + " on those cases, " + v.match + " (" + pct(v.match, votes) + "%) matched." : "");
    }
    var cards = [
      { kind: "agree", title: "Matched the outcome", qs: a.agree },
      { kind: "disagree", title: "Saw it the other way", qs: a.disagree },
      { kind: "split", title: "The class split", qs: a.split },
      { kind: "open", title: "Never settled", qs: a.open }
    ];
    var html = cards.map(function (k) {
      return '<article class="acard" data-kind="' + k.kind + '"><p class="ac-num">' + k.qs.length + '</p><h3 class="ac-title">' + esc(k.title) + "</h3>" +
        (k.qs.length ? '<ul class="ac-list">' + k.qs.map(function (q) {
          return '<li><button type="button" class="ac-case" data-open-case="' + esc(q.id) + '">' + inline(label(q)) + "</button></li>";
        }).join("") + "</ul>" : '<p class="ac-none">None</p>') + "</article>";
    }).join("");
    if (html + note === lastAlign) return;
    lastAlign = html + note;
    $("#align-note").textContent = note;
    $("#align-cards").innerHTML = html;
  }

  function loadTrendCharts() {
    loadHighcharts().then(function () {
      $("#tr-off").hidden = true;
      $("#tr-charts").hidden = false;
      renderTrendCharts();
    }, function () {
      $("#tr-off").hidden = false;
      $("#tr-charts").hidden = true;
    });
  }
  function renderTrendCharts() {
    if (currentView() !== "results" || rtab !== "trends" || !hcReady) return;
    sankeyChart();
    trendChart("r-trend", "ch-r-trend");
    matchChart();
    histChart("r-hist", "ch-r-hist");
  }

  // Every vote on a scenario with a real case, flowing to how it came out.
  function sankeyChart() {
    var flows = {};
    visibleScenarios().forEach(function (q) {
      if (!q.verdict) return;
      var c = countsFor(q.id);
      flows["yes>" + q.verdict] = (flows["yes>" + q.verdict] || 0) + c.yes;
      flows["no>" + q.verdict] = (flows["no>" + q.verdict] || 0) + c.no;
    });
    var links = [];
    ["yes", "no"].forEach(function (v) {
      ["hacking", "not", "unsettled"].forEach(function (o) {
        var w = flows[v + ">" + o] || 0;
        if (!w) return;
        var kind = o === "unsettled" ? "open" : (v === "yes") === (o === "hacking") ? "agree" : "miss";
        links.push({ from: "v-" + v, to: "o-" + o, weight: w, className: "lk-" + kind });
      });
    });
    var el = $("#ch-r-sankey");
    var empty = !links.length;
    el.classList.toggle("is-empty", empty);
    if (empty) {
      if (charts["r-sankey"]) { charts["r-sankey"].destroy(); delete charts["r-sankey"]; }
      el.innerHTML = '<p class="empty">No votes yet on scenarios with a real case.</p>';
      return;
    }
    if (!charts["r-sankey"]) el.innerHTML = "";
    var LEFT = { align: "left", verticalAlign: "middle", x: 26, inside: false };
    var RIGHT = { align: "right", verticalAlign: "middle", x: -26, inside: false };
    var nodes = [
      { id: "v-yes", name: hacky() ? "Called it hacking" : "Said yes", colorIndex: 0, column: 0, dataLabels: LEFT },
      { id: "v-no", name: hacky() ? "Said it isn’t" : "Said no", colorIndex: 1, column: 0, dataLabels: LEFT },
      { id: "o-hacking", name: "Called hacking", colorIndex: 2, column: 1, dataLabels: RIGHT },
      { id: "o-not", name: "Not hacking", colorIndex: 3, column: 1, dataLabels: RIGHT },
      { id: "o-unsettled", name: "Never settled", colorIndex: 4, column: 1, dataLabels: RIGHT }
    ];
    chart("r-sankey", "ch-r-sankey", function () {
      return {
        chart: { height: 380, spacing: [12, 6, 12, 6] },
        tooltip: { formatter: function () {
          var p = this.point;
          if (p.isNode) return "<b>" + esc(p.name) + "</b><br>" + plural(p.sum, "vote");
          return "<b>" + esc(p.fromNode.name) + " → " + esc(p.toNode.name) + "</b><br>" + plural(p.weight, "vote");
        } },
        series: [{
          type: "sankey", name: "Votes and outcomes", nodes: nodes, data: links,
          nodeWidth: 18, nodePadding: 22, curveFactor: 0.5, minLinkWidth: 2,
          dataLabels: { enabled: true, nodeFormat: "{point.name} · {point.sum}", format: "{point.weight}", crop: false, overflow: "allow" }
        }]
      };
    }, function (ch) {
      ch.series[0].update({ nodes: nodes, data: links }, false);
      ch.redraw({ duration: 400 });
    });
  }

  // How often each student's answers matched decided cases.
  function matchChart() {
    var decided = visibleScenarios().filter(function (q) { return q.verdict === "hacking" || q.verdict === "not"; });
    var bins = [0, 0, 0, 0, 0];
    data.grid.forEach(function (p) {
      var n = 0;
      var m = 0;
      decided.forEach(function (q) {
        var a = p.answers[q.id];
        if (a !== "yes" && a !== "no") return;
        n++;
        if ((a === "yes") === (q.verdict === "hacking")) m++;
      });
      if (n) bins[Math.min(4, Math.floor((5 * m) / n))]++;
    });
    var cats = ["Under 20%", "20–39%", "40–59%", "60–79%", "80% or more"];
    chart("r-match", "ch-r-match", function () {
      return {
        chart: { type: "column", height: 320 },
        xAxis: { categories: cats, title: { text: "Answers that matched the outcome" }, tickLength: 0 },
        yAxis: { allowDecimals: false, title: { text: "Students" }, min: 0 },
        legend: { enabled: false },
        tooltip: { formatter: function () { return "<b>" + plural(this.y, "student") + "</b><br>matched on " + this.key.toLowerCase() + " of their answers"; } },
        plotOptions: { column: { borderRadius: 4, pointPadding: 0.04, groupPadding: 0.04, dataLabels: { enabled: true, formatter: function () { return this.y || ""; } } } },
        series: [{ name: "Students", data: bins, className: "s-yes" }]
      };
    }, function (ch) { ch.series[0].setData(bins, true, { duration: 400 }); });
  }

  // ----- cases: each scenario's real story

  function caseOrder() {
    var scen = visibleScenarios();
    var out = [];
    data.groups.forEach(function (g) { scen.forEach(function (q) { if (q.group === g) out.push(q); }); });
    scen.forEach(function (q) { if (out.indexOf(q) === -1) out.push(q); });
    return out;
  }
  function renderCases() {
    var list = caseOrder();
    if (!list.some(function (q) { return q.id === caseId; })) caseId = list.length ? list[0].id : null;
    var html = "";
    var group = null;
    list.forEach(function (q) {
      if ((q.group || "") !== group) {
        group = q.group || "";
        html += '<p class="cl-group">' + esc(group || "No group") + "</p>";
      }
      var p = pctOf(countsFor(q.id));
      html += '<button type="button" class="cl-item" data-case="' + esc(q.id) + '"' + (q.id === caseId ? ' aria-current="true"' : "") + ">" +
        '<span class="cl-tag">' + inline(label(q)) + '</span><span class="cl-pct">' + (p === null ? "–" : p + "%") + "</span></button>";
    });
    if (!list.length) html = '<p class="empty">No scenarios are showing. Add or unhide some in the Builder.</p>';
    if (html !== lastCaseList) {
      $("#case-list").innerHTML = html;
      lastCaseList = html;
    }
    renderCase(list);
  }
  function renderCase(list) {
    var box = $("#case-detail");
    var i = -1;
    list.forEach(function (q, k) { if (q.id === caseId) i = k; });
    var q = list[i];
    var c = q ? countsFor(q.id) : null;
    var key = q ? JSON.stringify([q, c, data.settings.frame, i, list.length]) : "";
    if (key === lastCase) return;
    var notesOpen = !!$(".cd-notes[open]", box) && box.getAttribute("data-id") === (q && q.id);
    lastCase = key;
    box.hidden = !q;
    if (!q) { box.innerHTML = ""; return; }
    var t = c.yes + c.no;
    var l = Trend.lean(c.yes, c.no);
    function part(title, text, cls) {
      return text ? '<section class="cd-sec' + (cls ? " " + cls : "") + '"><h3 class="cd-h">' + title + '</h3><div class="cd-text">' + paragraphs(text) + "</div></section>" : "";
    }
    var told = q.event || q.legal_question || q.outcome || q.open_questions;
    box.setAttribute("data-id", q.id);
    box.innerHTML =
      '<header class="cd-head"><p class="cd-kicker">' + esc(q.group || "No group") + " · " + (i + 1) + " of " + list.length + "</p>" +
      '<h2 class="cd-title">' + inline(q.case_name || label(q)) + "</h2>" +
      (q.verdict ? '<p class="cd-verdict" data-verdict="' + esc(q.verdict) + '"><span>Was it hacking?</span> <b>' + esc(VERDICT_LABEL[q.verdict]) + "</b></p>" : "") +
      "</header>" +
      '<section class="cd-asked"><p class="cd-h">What students were asked</p><div class="cd-q">' + paragraphs(q.title) + (q.body ? paragraphs(q.body) : "") + "</div>" +
      '<div class="cd-class" data-lean="' + l.kind + '"><p class="cd-class-num">' + (t ? "<b>" + l.p + "%</b> of the class " + esc(yesWords()) : "No answers yet") +
      (t ? '<span class="cd-class-counts">' + c.yes + " yes · " + c.no + " no</span>" : "") + "</p>" + Trend.barHTML() + "</div></section>" +
      part("What really happened", q.event) +
      part("The CFAA question", q.legal_question, "cd-legal") +
      part("How it came out", q.outcome) +
      part("Still open under current law", q.open_questions, "cd-open") +
      (told ? "" : '<p class="empty">Add this scenario’s real case in the Builder: what happened, the CFAA question, how it came out, and what’s still open.</p>') +
      (q.cite || q.link ? '<footer class="cd-foot">' + (q.cite ? '<p class="cd-cite">' + inline(q.cite) + "</p>" : "") +
        (q.link ? '<a class="pill cd-link" href="' + esc(q.link) + '" target="_blank" rel="noopener noreferrer">Learn more <span aria-hidden="true">↗</span></a>' : "") + "</footer>" : "") +
      (q.notes ? '<details class="cd-notes"' + (notesOpen ? " open" : "") + '><summary>Your notes</summary><div class="cd-text">' + paragraphs(q.notes) + "</div></details>" : "") +
      '<nav class="cd-nav" aria-label="Other scenarios">' +
      '<button type="button" class="pill" data-case-step="-1"' + (i === 0 ? " disabled" : "") + '><span aria-hidden="true">←</span> Previous</button>' +
      '<button type="button" class="pill" data-case-step="1"' + (i === list.length - 1 ? " disabled" : "") + '>Next <span aria-hidden="true">→</span></button></nav>';
    Trend.setBar($(".cd-class .lean-bar", box), c.yes, c.no);
  }
  function openCase(id) {
    caseId = id;
    showRTab("cases");
    bringCaseIntoView();
  }
  function stepCase(d) {
    var list = caseOrder();
    var ids = list.map(function (q) { return q.id; });
    var next = list[ids.indexOf(caseId) + d];
    if (!next) return;
    caseId = next.id;
    renderCases();
    bringCaseIntoView();
  }
  function bringCaseIntoView() {
    var box = $("#case-detail");
    var top = box.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.5) box.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  $("#view-results").addEventListener("click", function (e) {
    var open = e.target.closest("[data-open-case]");
    if (open) { openCase(open.getAttribute("data-open-case")); return; }
    var item = e.target.closest("[data-case]");
    if (item) {
      caseId = item.getAttribute("data-case");
      renderCases();
      bringCaseIntoView();
      return;
    }
    var step = e.target.closest("[data-case-step]");
    if (step) stepCase(+step.getAttribute("data-case-step"));
  });
  document.addEventListener("keydown", function (e) {
    if (currentView() !== "results" || rtab !== "cases" || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    if (e.target.closest && e.target.closest(".rtabs")) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      stepCase(e.key === "ArrowRight" ? 1 : -1);
    }
  });

  function renderResults() {
    setNum("stat-opened", data.stats.opened);
    setNum("stat-started", data.stats.started);
    setNum("stat-completed", data.stats.completed);
    renderProgress();
    renderWarmups();
    renderHighlights();
    renderGrid();
    $$("[data-accepting]").forEach(function (box) { box.checked = !!data.settings.accepting; });
    renderTiles();
    renderAlignment();
    renderCases();
    renderTrendCharts();
  }

  function copyLink() {
    function fallback() {
      var range = document.createRange();
      range.selectNodeContents($("#share-url"));
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      try {
        document.execCommand("copy");
        toast("Link copied.");
      } catch (e) {
        toast("Press ⌘C or Ctrl+C to copy the selected link.");
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(STUDENT_URL).then(function () { toast("Link copied."); }, fallback);
    } else {
      fallback();
    }
  }
  $("#copy-link").addEventListener("click", copyLink);

  function saveSettings(patch) {
    return api("PUT", "/api/instructor/settings", patch).then(function (r) {
      apply(r.data);
      return r;
    }, function (err) {
      toast(err.message, "error");
      renderSettings(true);
      renderResults();
      throw err;
    });
  }

  $$("[data-accepting]").forEach(function (box) {
    box.addEventListener("change", function () {
      var on = box.checked;
      saveSettings({ accepting: on }).then(function () {
        toast(on ? "Accepting answers again." : "Answers are closed. The results are frozen.");
      }, function () {});
    });
  });

  // ---------------------------------------------------------------- present
  // The results dashboard, for showing the class: (1) who says they've
  // hacked, (2) the scale, from clearly not hacking to clearly hacking, with a
  // card per scenario, (3) the class against the courts, with the real cases,
  // and (4) insights. Charts are Highcharts, loaded the first time Present
  // opens; the numbers on the cards don't need them.

  var HC = "https://cdn.jsdelivr.net/npm/highcharts@11.4.8/";
  var HC_FILES = ["highcharts.js", "modules/item-series.js", "modules/sankey.js", "modules/accessibility.js"];
  // Hosted copy: when Highcharts can't load, the page waits this long before
  // each of three more tries, then gives up until it is reloaded. Until the
  // charts load, the views show their numbers without them.
  var HC_RETRY_MS = [10000, 30000, 90000];
  var hcReady = false; // every file loaded and set up
  var hcLoading = null; // the current try; after a failure, its rejection until the next try
  var hcTries = 0;
  var hcLoaded = {}; // the files that loaded, so a later try asks only for the rest
  var charts = {};
  var DASH = ["hacker", "scale", "courts", "insights"];
  var dashTab = "hacker";
  try { if (DASH.indexOf(localStorage.getItem("hq-dash-tab")) !== -1) dashTab = localStorage.getItem("hq-dash-tab"); } catch (e) {}
  var courtsShown = false;
  var dashKey = "";
  var VERDICT_LABEL = { hacking: "Called hacking", not: "Not hacking", unsettled: "Unsettled" };

  // Loads Highcharts once. Hosted copy: every refresh of Present asks for it,
  // so a failed try is not repeated on each refresh; it is repeated on its
  // own timer (HC_RETRY_MS), with the failed script tags taken out.
  function loadHighcharts() {
    if (hcReady) return Promise.resolve(window.Highcharts);
    if (hcLoading) return hcLoading;
    hcTries++;
    function add(file) {
      if (hcLoaded[file]) return Promise.resolve();
      return new Promise(function (resolve, reject) {
        var el = document.createElement("script");
        el.src = HC + file;
        el.async = false;
        el.onload = function () { hcLoaded[file] = true; resolve(); };
        el.onerror = function () { el.remove(); reject(new Error("Couldn’t load " + file)); };
        document.head.appendChild(el);
      });
    }
    hcLoading = add(HC_FILES[0])
      .then(function () { return Promise.all(HC_FILES.slice(1).map(add)); })
      .then(function () {
        window.Highcharts.setOptions({
          chart: { styledMode: true, animation: { duration: 500 }, spacing: [12, 8, 8, 8] },
          credits: { enabled: false },
          title: { text: null },
          exporting: { enabled: false },
          tooltip: { outside: false, shadow: false }
        });
        hcReady = true;
        $("#view-present").removeAttribute("data-charts");
        return window.Highcharts;
      }, function (err) {
        var wait = HC_RETRY_MS[hcTries - 1];
        if (wait) {
          setTimeout(function () {
            hcLoading = null;
            // Try again now if a view with charts is open; otherwise when one opens.
            if (currentView() === "present") renderPresent(false);
            else if (currentView() === "results" && rtab === "trends") loadTrendCharts();
          }, wait);
        }
        throw err;
      });
    return hcLoading;
  }

  function groupMembers(name) { return visibleScenarios().filter(function (q) { return q.group === name; }); }
  function hacky() { return /hack/i.test(data.settings.frame || ""); }
  function yesWords() { return hacky() ? "called it hacking" : "said yes"; }
  function pctOf(c) { var t = c.yes + c.no; return t ? Math.round((100 * c.yes) / t) : null; }
  function hasCase(q) { return !!(q.case_name || q.outcome || q.cite || q.verdict); }
  function leanWords(kind) {
    if (kind === "yes") return hacky() ? "Most called it hacking" : "Most said yes";
    if (kind === "no") return hacky() ? "Most said it isn’t" : "Most said no";
    if (kind === "split") return "The class split";
    return "No answers yet";
  }
  function brk(s) {
    // Two-word tags go on two lines under a column.
    s = plain(s);
    var i = s.indexOf(" ");
    return s.length > 9 && i > 0 ? esc(s.slice(0, i)) + "<br>" + esc(s.slice(i + 1)) : esc(s);
  }
  // Lady Justice for the dashboard: as much of her as the drawing has.
  function iconHTML() {
    var icon = $(".i-brand .hq-icon");
    if (!icon) return "";
    var art = icon.cloneNode(false);
    art.setAttribute("src", icon.getAttribute("data-full") || icon.getAttribute("src"));
    art.setAttribute("width", "644");
    art.setAttribute("height", "566");
    // She glitches here too, through the dashboard's own frames (icon.js).
    art.setAttribute("data-frames", icon.getAttribute("data-full-frames") || "");
    art.setAttribute("data-glitch", icon.getAttribute("data-full-glitch") || "");
    ["data-full", "data-full-frames", "data-full-glitch"].forEach(function (a) { art.removeAttribute(a); });
    return art.outerHTML;
  }

  // Answers from only some of the class: those whose warm-up answer was `a`.
  function countsWhere(test) {
    var out = {};
    data.grid.forEach(function (p) {
      if (!test(p)) return;
      Object.keys(p.answers).forEach(function (id) {
        var a = p.answers[id];
        var c = out[id] || (out[id] = { yes: 0, no: 0 });
        if (a === "yes" || a === "no") c[a]++;
      });
    });
    return out;
  }
  function meanFrom(counts, members) {
    var shares = members.map(function (q) { return share(counts[q.id] || { yes: 0, no: 0 }); }).filter(function (s) { return s !== null; });
    return shares.length ? shares.reduce(function (a, b) { return a + b; }, 0) / shares.length : null;
  }
  function agreement(q) {
    var c = countsFor(q.id);
    var l = Trend.lean(c.yes, c.no);
    if (!q.verdict || l.kind === "none") return null;
    if (q.verdict === "unsettled") return { kind: "open", text: "The courts never settled it" };
    if (l.kind === "split") return { kind: "split", text: "The class split" };
    return (l.kind === "yes" ? "hacking" : "not") === q.verdict
      ? { kind: "agree", text: "The class agreed with the outcome" }
      : { kind: "disagree", text: "The class saw it the other way" };
  }

  function dotsInto(el, yes, no) {
    var key = yes + ":" + no;
    if (!el || el.getAttribute("data-key") === key) return;
    el.setAttribute("data-key", key);
    var total = yes + no;
    el.setAttribute("aria-label", total ? yes + " said yes, " + no + " said no" : "No answers yet");
    if (total > 80) {
      el.innerHTML = Trend.barHTML("big");
      Trend.setBar(el.firstChild, yes, no);
      return;
    }
    var html = "";
    for (var k = 0; k < total; k++) html += '<i class="d ' + (k < yes ? "y" : "n") + '"></i>';
    el.innerHTML = html || '<span class="dots-empty">No answers yet</span>';
    Array.prototype.forEach.call(el.children, function (d, k) { d.style.setProperty("--k", k); });
  }

  // ----- the four panels

  function hackerHTML() {
    var warm = visibleWarmups();
    if (!warm.length) return '<p class="empty">Add a warm-up question in the Builder to show it here.</p>';
    var q = warm[0];
    return '<div class="dph">' +
      '<div class="dph-art" aria-hidden="true">' + iconHTML() + "</div>" +
      '<div class="dph-main">' +
      (data.settings.warmup_label ? '<p class="kicker">' + esc(data.settings.warmup_label) + "</p>" : "") +
      '<h2 class="dph-q">' + lines(q.title) + "</h2>" +
      '<p class="dph-big"><b class="dph-pct" data-k="w-pct">–</b><span>say they have</span></p>' +
      '<p class="dph-count" data-k="w-count"></p>' +
      "</div>" +
      '<div class="dph-chart"><div class="chart-box" id="ch-hacker"></div>' +
      '<p class="key-line"><span class="key yes"></span>Have <span class="key no"></span>Haven’t <span class="key-note">One dot for each of you</span></p></div>' +
      "</div>";
  }

  function scaleHTML() {
    var s = data.settings;
    var notes = s.group_notes || {};
    if (!data.groups.length) return '<p class="empty">Give the scenarios groups in the Builder to see the scale.</p>';
    return '<div class="dp-intro"><h2 class="dp-title">From <em>' + esc(s.scale_low.toLowerCase()) + "</em> to <em>" + esc(s.scale_high.toLowerCase()) + "</em></h2>" +
      '<p class="dp-note">Each bar is a scenario, in your groups’ order. The taller it is, the more of the class ' + esc(yesWords()) + ". Each group’s average is at the top of its band.</p></div>" +
      '<div class="chart-box ch-scale" id="ch-scale"></div>' +
      '<div class="scale-axis" aria-hidden="true"><span>' + esc(s.scale_low) + "</span><span>" + esc(s.scale_mid) + "</span><span>" + esc(s.scale_high) + "</span></div>" +
      '<div class="dgs">' + data.groups.map(function (name, i) {
        return '<section class="dg" data-group="' + esc(name) + '">' +
          '<header class="dg-head"><div class="dg-left"><p class="dg-step">' + (i + 1) + ' <span class="of">of ' + data.groups.length + "</span></p>" +
          '<div><h3 class="dg-name">' + esc(name) + "</h3>" + (notes[name] ? '<p class="dg-note">' + esc(notes[name]) + "</p>" : "") + "</div></div>" +
          '<p class="dg-avg"><b data-k="g-avg">–</b><span>' + esc(yesWords()) + ", on average</span></p></header>" +
          '<div class="dg-cards">' + groupMembers(name).map(function (q) {
            return '<article class="scard" data-id="' + esc(q.id) + '">' +
              '<p class="scard-tag">' + inline(label(q)) + "</p>" +
              '<p class="scard-q">' + lines(q.title) + "</p>" +
              '<div class="scard-result"><p class="scard-top"><b class="scard-pct"></b><span>' + esc(yesWords()) + "</span></p>" +
              '<span class="dots" role="img"></span>' +
              '<p class="scard-meta"><span class="scard-counts"></span><span class="verdict scard-lean"></span></p></div>' +
              "</article>";
          }).join("") + "</div></section>";
      }).join("") + "</div>";
  }

  function courtsHTML() {
    var cases = visibleScenarios().filter(hasCase);
    if (!cases.length) return '<p class="empty">Add the real cases in the Builder (under each scenario) to compare the class with the courts.</p>';
    return '<div class="dp-intro dp-intro-row"><div><h2 class="dp-title">The class <em>and</em> the courts</h2>' +
      '<p class="dp-note">Purple is how much of the class ' + esc(yesWords()) + '. The diamond is how the real case came out, under the three labels along the top: not hacking, unsettled, or called hacking.</p></div>' +
      '<button class="pill primary courts-reveal" type="button" id="courts-reveal">Show what the courts said</button></div>' +
      '<div class="chart-box ch-courts" id="ch-courts"></div>' +
      '<div class="ccards">' + cases.map(function (q) {
        return '<article class="ccard" data-id="' + esc(q.id) + '" data-verdict="' + esc(q.verdict) + '">' +
          '<header class="ccard-head"><p class="ccard-tag">' + inline(label(q)) + '</p><p class="ccard-agree"></p></header>' +
          '<div class="ccard-vs">' +
          '<div class="ccard-side"><p class="ccard-who">The class</p><p class="ccard-val"><b class="ccard-pct">–</b><span>' + esc(yesWords()) + "</span></p></div>" +
          '<div class="ccard-side court"><p class="ccard-who">The outcome</p><p class="ccard-val ccard-verdict" data-verdict="' + esc(q.verdict) + '">' +
          '<span class="when-hidden">?</span><span class="when-shown">' + esc(VERDICT_LABEL[q.verdict] || "No ruling") + "</span></p></div>" +
          "</div>" +
          '<div class="ccard-story">' +
          (q.case_name ? '<h3 class="ccard-name">' + inline(q.case_name) + "</h3>" : "") +
          (q.event ? '<div class="ccard-event">' + paragraphs(q.event) + "</div>" : "") +
          (q.outcome ? '<div class="ccard-outcome">' + paragraphs(q.outcome) + "</div>" : "") +
          (q.cite ? '<p class="ccard-cite">' + inline(q.cite) + "</p>" : "") +
          (q.link ? '<a class="ccard-link" href="' + esc(q.link) + '" target="_blank" rel="noopener noreferrer">Learn more <span aria-hidden="true">↗</span></a>' : "") +
          "</div></article>";
      }).join("") + "</div>";
  }

  function insightsHTML() {
    var S = visibleScenarios().length;
    return '<div class="dp-intro"><h2 class="dp-title">What your answers say</h2></div>' +
      '<div class="tiles" id="ins-tiles"></div>' +
      '<div class="ins-figs">' +
      '<figure class="ins-fig"><figcaption><h3>The trend across your groups</h3><p>Each group’s average, for the whole class and split by how people answered the warm-up.</p></figcaption><div class="chart-box ch-trend" id="ch-trend"></div></figure>' +
      '<figure class="ins-fig"><figcaption><h3>How strict each of you was</h3><p>How many of the ' + S + " scenarios each student called hacking.</p></figcaption>" +
      '<div class="chart-box ch-hist" id="ch-hist"></div></figure>' +
      "</div>";
  }

  // ----- numbers on the panels (no charts needed)

  function fillCard(el, c) {
    var total = c.yes + c.no;
    var l = Trend.lean(c.yes, c.no);
    el.setAttribute("data-lean", l.kind);
    var pctEl = el.querySelector(".scard-pct, .ccard-pct");
    if (pctEl) pctEl.textContent = total ? l.p + "%" : "–";
    dotsInto(el.querySelector(".dots"), c.yes, c.no);
    var counts = el.querySelector(".scard-counts");
    if (counts) counts.textContent = total ? c.yes + " yes · " + c.no + " no" : "No answers yet";
    var lean = el.querySelector(".scard-lean");
    if (lean) { lean.textContent = leanWords(l.kind); lean.setAttribute("data-lean", l.kind); }
  }

  function tiles() {
    var scen = visibleScenarios();
    var items = scen.map(function (q) { var c = countsFor(q.id); return { q: q, c: c, p: pctOf(c) }; }).filter(function (it) { return it.p !== null; });
    var out = [];
    var line = null;
    data.groups.some(function (name) { var m = mean(groupMembers(name)); if (m !== null && m >= 0.5) { line = name; return true; } return false; });
    out.push({ k: "Where you drew the line", v: line || "Nowhere", n: line ? "The first group most of you called hacking." : "No group got more yeses than noes." });
    if (items.length) {
      var divided = items.slice().sort(function (a, b) { return Math.abs(a.p - 50) - Math.abs(b.p - 50); })[0];
      var agreed = items.slice().sort(function (a, b) { return Math.abs(b.p - 50) - Math.abs(a.p - 50); })[0];
      out.push({ k: "Most divided", v: plain(label(divided.q)), n: divided.p + "% " + yesWords() + ", " + (100 - divided.p) + "% didn’t." });
      out.push({ k: "Most agreed", v: plain(label(agreed.q)), n: (agreed.p >= 50 ? agreed.p + "% " + yesWords() : 100 - agreed.p + "% said it isn’t") + "." });
    }
    var warm = visibleWarmups()[0];
    if (warm) {
      var hackers = countsWhere(function (p) { return p.answers[warm.id] === "yes"; });
      var others = countsWhere(function (p) { return p.answers[warm.id] === "no"; });
      var mh = meanFrom(hackers, scen);
      var mo = meanFrom(others, scen);
      if (mh !== null && mo !== null) {
        var d = Math.round((mh - mo) * 100);
        out.push({ k: "Self-described hackers", v: (d > 0 ? "+" : d < 0 ? "−" : "±") + Math.abs(d) + " points",
          n: d === 0 ? "They called things hacking as often as everyone else." : "Those who say they’ve hacked were " + (d > 0 ? "more" : "less") + " likely to call things hacking." });
      }
    }
    var decided = scen.filter(function (q) { return q.verdict === "hacking" || q.verdict === "not"; });
    if (decided.length) {
      var agree = decided.filter(function (q) { var a = agreement(q); return a && a.kind === "agree"; }).length;
      out.push(courtsShown
        ? { k: "You and the courts", v: agree + " of " + decided.length, n: "Cases where most of the class matched how it came out." }
        : { k: "You and the courts", v: "?", n: "Reveal the courts (tab 3) to see how often you matched them." });
    }
    return out;
  }

  function updateDash() {
    var s = data.settings;
    var n = data.stats.started;
    $("#dh-course").textContent = s.course;
    var words = s.title.split(/\s+/);
    var last = words.pop();
    var titleHTML = (words.length ? esc(words.join(" ")) + " " : "") + '<span class="circled" id="dh-circle">' + esc(last || "") + "</span>";
    var titleEl = $("#dh-title");
    if (titleEl.getAttribute("data-t") !== s.title) {
      titleEl.setAttribute("data-t", s.title);
      titleEl.innerHTML = titleHTML;
      var circle = $("#dh-circle");
      if (circle && window.HQPen) setTimeout(function () { if (circle.isConnected) window.HQPen.circle(circle, "draw"); }, 420);
    }
    $("#dh-sub").innerHTML = n ? "<b>" + n + "</b> " + (n === 1 ? "person has answered" : "of you answered") + ". Here’s where the class drew the line." : "Nobody has answered yet. The link and QR code are on the right.";
    $("#dh-url").textContent = SHORT_URL;

    var warm = visibleWarmups()[0];
    if (warm) {
      var c = countsFor(warm.id);
      var t = c.yes + c.no;
      var p = $('[data-k="w-pct"]');
      if (p) p.textContent = t ? pctOf(c) + "%" : "–";
      var cnt = $('[data-k="w-count"]');
      if (cnt) cnt.textContent = t ? c.yes + " of " + t + " say they’ve committed a hack. " + c.no + " say they haven’t." : "No answers yet.";
    }
    $$("#dp-scale .dg").forEach(function (sec) {
      var m = mean(groupMembers(sec.getAttribute("data-group")));
      $('[data-k="g-avg"]', sec).textContent = m === null ? "–" : Math.round(m * 100) + "%";
    });
    $$("#view-present .scard, #view-present .ccard").forEach(function (card) { fillCard(card, countsFor(card.getAttribute("data-id"))); });
    $$("#view-present .ccard").forEach(function (card) {
      var q = data.questions.filter(function (x) { return x.id === card.getAttribute("data-id"); })[0];
      var a = q && agreement(q);
      var el = $(".ccard-agree", card);
      el.textContent = a ? a.text : "";
      el.setAttribute("data-agree", a ? a.kind : "");
    });
    $("#view-present").setAttribute("data-courts", courtsShown ? "shown" : "hidden");
    var reveal = $("#courts-reveal");
    if (reveal) reveal.textContent = courtsShown ? "Hide what the courts said" : "Show what the courts said";
    var tilesEl = $("#ins-tiles");
    if (tilesEl) {
      tilesEl.innerHTML = tiles().map(function (t) {
        return '<div class="tile"><p class="tile-k">' + esc(t.k) + '</p><p class="tile-v">' + esc(t.v) + '</p><p class="tile-n">' + esc(t.n) + "</p></div>";
      }).join("");
    }
    renderCharts();
  }

  // ----- charts (Highcharts, styled with the page's own colors)

  var fit = typeof ResizeObserver === "function" ? new ResizeObserver(function (entries) {
    entries.forEach(function (entry) {
      var c = entry.target.hqChart;
      if (c && c.renderTo === entry.target && entry.contentRect.width && Math.abs(entry.contentRect.width - c.chartWidth) > 2) c.reflow();
    });
  }) : null;

  function chart(key, id, make, refresh) {
    var el = document.getElementById(id);
    if (!el || !hcReady || el.closest("[hidden]")) return;
    var existing = charts[key];
    if (existing && existing.renderTo !== el) { existing.destroy(); existing = null; }
    if (!existing) {
      charts[key] = el.hqChart = window.Highcharts.chart(el, make());
      if (fit) fit.observe(el);
      return;
    }
    refresh(existing);
  }

  function renderCharts() {
    if (currentView() !== "present" || !hcReady) return;
    if (dashTab === "hacker") hackerChart();
    if (dashTab === "scale") scaleChart();
    if (dashTab === "courts") courtsChart();
    if (dashTab === "insights") { trendChart(); histChart(); }
  }

  function hackerChart() {
    var q = visibleWarmups()[0];
    if (!q) return;
    var c = countsFor(q.id);
    var points = [
      { name: "Say they have", y: c.yes, className: "pt-yes" },
      { name: "Say they haven’t", y: c.no, className: "pt-no" }
    ];
    chart("hacker", "ch-hacker", function () {
      return {
        chart: { type: "item", height: 300, spacing: [0, 0, 0, 0] },
        legend: { enabled: false },
        tooltip: { pointFormat: "{point.y} of you" },
        accessibility: { description: plain(q.title) },
        series: [{ name: plain(q.title), data: points, center: ["50%", "86%"], size: "168%", startAngle: -100, endAngle: 100, marker: { symbol: "circle" }, dataLabels: { enabled: false } }]
      };
    }, function (ch) { ch.series[0].setData(points, true, { duration: 500 }); });
  }

  function scaleChart() {
    var cats = [];
    var bars = [];
    var bands = [];
    data.groups.forEach(function (name, gi) {
      var members = groupMembers(name);
      if (!members.length) return;
      var start = cats.length;
      members.forEach(function (q) {
        var c = countsFor(q.id);
        cats.push(brk(label(q)));
        bars.push({ y: pctOf(c), className: "lean-" + Trend.lean(c.yes, c.no).kind, custom: { yes: c.yes, no: c.no, tag: plain(label(q)) } });
      });
      var m = mean(members);
      var end = cats.length - 1;
      // Each group's average rides in its band's label, above the bars.
      bands.push({ from: start - 0.5, to: end + 0.5, className: "band band-" + (gi % 2 ? "b" : "a"),
        label: { text: brk(name) + "<br>" + (m === null ? "–" : Math.round(m * 100) + "% avg"), verticalAlign: "top", y: 20 } });
    });
    chart("scale", "ch-scale", function () {
      return {
        chart: { height: 470, marginTop: 70 },
        xAxis: { categories: cats, plotBands: bands, labels: { autoRotation: false, useHTML: false }, tickLength: 0 },
        yAxis: { min: 0, max: 100, tickInterval: 25, title: { text: null }, labels: { format: "{value}%" },
          plotLines: [{ value: 50, className: "half", zIndex: 3 }] },
        legend: { enabled: false },
        tooltip: { useHTML: false, formatter: function () {
          var cu = this.point.custom;
          return "<b>" + esc(cu.tag) + "</b><br>" + this.y + "% " + esc(yesWords()) + "<br>" + cu.yes + " yes · " + cu.no + " no";
        } },
        plotOptions: { column: { borderRadius: 4, pointPadding: 0.08, groupPadding: 0.1, dataLabels: { enabled: true, format: "{y}%" } } },
        series: [{ type: "column", name: "Share of the class that " + yesWords(), data: bars, className: "s-yes" }]
      };
    }, function (ch) {
      ch.series[0].setData(bars, false);
      ch.xAxis[0].update({ plotBands: bands }, false);
      ch.redraw({ duration: 400 });
    });
  }

  function courtsChart() {
    var cases = visibleScenarios().filter(hasCase);
    var cats = cases.map(function (q) { return esc(plain(label(q))); });
    var bars = cases.map(function (q) {
      var c = countsFor(q.id);
      return { y: pctOf(c), className: "lean-" + Trend.lean(c.yes, c.no).kind, custom: { yes: c.yes, no: c.no } };
    });
    var marks = cases.map(function (q, i) {
      var y = q.verdict === "hacking" ? 100 : q.verdict === "not" ? 0 : q.verdict === "unsettled" ? 50 : null;
      return { x: i, y: y, className: "court-" + (q.verdict || "none"), custom: { label: VERDICT_LABEL[q.verdict] || "" } };
    });
    var OUTCOMES = { 0: "Not hacking", 50: "Unsettled", 100: "Called hacking" };
    chart("courts", "ch-courts", function () {
      return {
        chart: { type: "bar", height: 130 + 46 * cases.length },
        xAxis: { categories: cats, tickLength: 0 },
        yAxis: [
          { min: 0, max: 100, tickInterval: 25, title: { text: null }, labels: { format: "{value}%" },
            plotLines: [{ value: 50, className: "half", zIndex: 3 }] },
          // The three ways a case came out, along the top, over 0, 50, and 100.
          { linkedTo: 0, opposite: true, tickPositions: [0, 50, 100], title: { text: null }, className: "outcome-axis",
            labels: { formatter: function () { return OUTCOMES[this.value] || ""; } } }
        ],
        legend: { enabled: true, align: "center", verticalAlign: "bottom" },
        tooltip: { formatter: function () {
          if (this.series.type === "scatter") return "<b>" + this.key + "</b><br>The outcome: " + esc(this.point.custom.label);
          return "<b>" + this.key + "</b><br>" + this.y + "% of the class " + esc(yesWords());
        } },
        plotOptions: { bar: { borderRadius: 4, pointPadding: 0.12, groupPadding: 0.08, dataLabels: { enabled: true, format: "{y}%" } } },
        series: [
          { type: "bar", name: "The class", data: bars, className: "s-yes" },
          { type: "scatter", name: "How the case came out", data: marks, className: "s-court", visible: courtsShown,
            marker: { symbol: "diamond", radius: 10 } }
        ]
      };
    }, function (ch) {
      ch.series[0].setData(bars, false);
      ch.series[1].setData(marks, false);
      if (ch.series[1].visible !== courtsShown) ch.series[1].setVisible(courtsShown, false);
      ch.redraw({ duration: 400 });
    });
  }

  function trendChart(key, id) {
    var warm = visibleWarmups()[0];
    var all = data.groups.map(function (name) { var m = mean(groupMembers(name)); return m === null ? null : Math.round(m * 100); });
    var series = [{ name: "Everyone", data: all, className: "s-all", dataLabels: { enabled: true, format: "{y}%", y: -14 } }];
    if (warm) {
      var h = countsWhere(function (p) { return p.answers[warm.id] === "yes"; });
      var o = countsWhere(function (p) { return p.answers[warm.id] === "no"; });
      function line(counts) { return data.groups.map(function (name) { var m = meanFrom(counts, groupMembers(name)); return m === null ? null : Math.round(m * 100); }); }
      series.push({ name: "Say they’ve hacked", data: line(h), className: "s-hackers" }, { name: "Say they haven’t", data: line(o), className: "s-others" });
    }
    chart(key || "trend", id || "ch-trend", function () {
      return {
        chart: { type: "line", height: 360 },
        xAxis: { categories: data.groups.map(function (g) { return brk(g); }), tickLength: 0 },
        yAxis: { min: 0, max: 100, tickInterval: 25, title: { text: null }, labels: { format: "{value}%" }, plotLines: [{ value: 50, className: "half", zIndex: 3 }] },
        legend: { enabled: true, align: "center", verticalAlign: "top" },
        tooltip: { shared: true, valueSuffix: "%" },
        plotOptions: { line: { marker: { enabled: true, radius: 5, symbol: "circle" } } },
        series: series
      };
    }, function (ch) {
      series.forEach(function (sr, i) { if (ch.series[i]) ch.series[i].setData(sr.data, false); });
      ch.redraw({ duration: 400 });
    });
  }

  function histChart(key, id) {
    var scen = visibleScenarios();
    var S = scen.length;
    var bins = [];
    for (var b = 0; b <= S; b++) bins.push(0);
    data.grid.forEach(function (p) {
      var answered = scen.filter(function (q) { return p.answers[q.id]; }).length;
      if (!answered) return;
      bins[scen.filter(function (q) { return p.answers[q.id] === "yes"; }).length]++;
    });
    chart(key || "hist", id || "ch-hist", function () {
      return {
        chart: { type: "column", height: 320 },
        xAxis: { categories: bins.map(function (_, k) { return String(k); }), title: { text: "Scenarios called hacking" }, tickLength: 0 },
        yAxis: { allowDecimals: false, title: { text: "Students" }, min: 0 },
        legend: { enabled: false },
        tooltip: { formatter: function () { return "<b>" + this.y + " student" + (this.y === 1 ? "" : "s") + "</b><br>called " + this.key + " of " + S + " hacking"; } },
        plotOptions: { column: { borderRadius: 4, pointPadding: 0.04, groupPadding: 0.04, dataLabels: { enabled: true, formatter: function () { return this.y || ""; } } } },
        series: [{ name: "Students", data: bins, className: "s-yes" }]
      };
    }, function (ch) { ch.series[0].setData(bins, true, { duration: 400 }); });
  }

  // ----- building, tabs, keys

  function dashStructure() {
    return JSON.stringify([data.settings.frame, data.settings.warmup_label, data.settings.scale_low, data.settings.scale_mid, data.settings.scale_high,
      data.settings.group_notes, data.groups, visibleQuestions().map(function (q) {
        return [q.id, q.kind, q.group, q.tag, q.title, q.case_name, q.event, q.legal_question, q.outcome, q.open_questions, q.cite, q.verdict, q.link];
      })]);
  }

  function buildDash() {
    Object.keys(charts).forEach(function (k) { charts[k].destroy(); delete charts[k]; });
    $("#dp-hacker").innerHTML = hackerHTML();
    $("#dp-scale").innerHTML = scaleHTML();
    $("#dp-courts").innerHTML = courtsHTML();
    $("#dp-insights").innerHTML = insightsHTML();
    drawQRs();
  }

  function showDashTab(name, focus) {
    if (DASH.indexOf(name) === -1) name = "hacker";
    dashTab = name;
    try { localStorage.setItem("hq-dash-tab", name); } catch (e) {}
    $$(".dash-tab").forEach(function (t) {
      var on = t.getAttribute("data-dash") === name;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    DASH.forEach(function (n) { $("#dp-" + n).hidden = n !== name; });
    renderCharts();
    Object.keys(charts).forEach(function (k) { if (charts[k].renderTo && !charts[k].renderTo.closest("[hidden]")) charts[k].reflow(); });
  }

  function renderPresent(force) {
    if (currentView() !== "present") return;
    var key = dashStructure();
    if (force || key !== dashKey) {
      dashKey = key;
      buildDash();
      showDashTab(dashTab);
    }
    updateDash();
    loadHighcharts().then(function () { renderCharts(); }, function () {
      $("#view-present").setAttribute("data-charts", "unavailable");
    });
  }

  function dashNext() {
    if (dashTab === "courts" && !courtsShown && $("#courts-reveal")) { courtsShown = true; updateDash(); return; }
    var i = DASH.indexOf(dashTab);
    if (i < DASH.length - 1) showDashTab(DASH[i + 1]);
  }
  function dashPrev() {
    var i = DASH.indexOf(dashTab);
    if (i > 0) showDashTab(DASH[i - 1]);
  }

  $$(".dash-tab").forEach(function (t) {
    t.addEventListener("click", function () { showDashTab(t.getAttribute("data-dash")); });
  });
  $("#view-present").addEventListener("click", function (e) {
    if (e.target.closest("#courts-reveal")) { courtsShown = !courtsShown; updateDash(); }
  });

  var presentEl = $("#view-present");
  var canFull = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  $("#dash-full").hidden = !canFull;
  function toggleFull() {
    if (!canFull) return;
    var active = document.fullscreenElement || document.webkitFullscreenElement;
    if (active) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      var req = presentEl.requestFullscreen || presentEl.webkitRequestFullscreen;
      var out = req.call(presentEl);
      if (out && out.catch) out.catch(function () {});
    }
  }
  function onFullChange() {
    var active = document.fullscreenElement || document.webkitFullscreenElement;
    $("#dash-full").textContent = active ? "Exit full screen" : "Full screen";
    setTimeout(function () { Object.keys(charts).forEach(function (k) { charts[k].reflow(); }); }, 120);
  }
  document.addEventListener("fullscreenchange", onFullChange);
  document.addEventListener("webkitfullscreenchange", onFullChange);
  $("#dash-full").addEventListener("click", toggleFull);

  document.addEventListener("keydown", function (e) {
    if (currentView() !== "present" || e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target;
    if (typing(t) || (window.HQTheme && window.HQTheme.isOpen())) return;
    var k = e.key;
    var onButton = t && t.tagName === "BUTTON" && !t.classList.contains("dash-tab");
    if (k === "ArrowRight" || k === "PageDown" || ((k === " " || k === "Enter") && !onButton)) {
      e.preventDefault();
      dashNext();
    } else if (k === "ArrowLeft" || k === "PageUp") {
      e.preventDefault();
      dashPrev();
    } else if (k >= "1" && k <= "4") {
      showDashTab(DASH[+k - 1]);
    } else if (k === "f" || k === "F") {
      toggleFull();
    }
  });

  // ---------------------------------------------------------------- builder
  // A draft of everything students see: the welcome screen's text, the
  // warm-ups, the line every scenario asks, and the scenarios by group. It
  // saves as one change.

  var SETTINGS_KEYS = ["course", "title", "intro", "warmup_label", "warmup_next", "frame", "scale_low", "scale_mid", "scale_high"];
  var draft = null;
  var dirty = false;
  var pvTarget = "welcome";

  function startDraft() {
    var s = {};
    SETTINGS_KEYS.forEach(function (k) { s[k] = data.settings[k] || ""; });
    s.group_notes = Object.assign({}, data.settings.group_notes || {});
    draft = { settings: s, questions: data.questions.map(function (q) { return Object.assign({}, q); }) };
    dirty = false;
    renderBuilder();
    updateSavebar();
  }

  function newId() { return "q-" + Math.random().toString(16).slice(2, 10); }
  function collapse(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function sectionKey(q) { return isWarmup(q) ? "w" : "s:" + (q.group || ""); }
  function draftGroups() {
    var names = [];
    draft.questions.forEach(function (q) {
      if (!isWarmup(q) && q.group && names.indexOf(q.group) === -1) names.push(q.group);
    });
    return names;
  }
  function indexesWhere(test) {
    var out = [];
    draft.questions.forEach(function (q, i) { if (test(q)) out.push(i); });
    return out;
  }

  function sfield(key, labelText, control, hint) {
    return '<div class="field"><label class="field-label" for="bs-' + key + '">' + labelText + "</label>" + control +
      (hint ? '<p class="hint">' + hint + "</p>" : "") + "</div>";
  }
  function sinput(key, max) {
    return '<input class="input" id="bs-' + key + '" data-setting-field="' + key + '" maxlength="' + max + '" value="' + esc(draft.settings[key]) + '">';
  }
  function sarea(key, max) {
    return '<textarea class="input" id="bs-' + key + '" data-setting-field="' + key + '" rows="2" maxlength="' + max + '">' + esc(draft.settings[key]) + "</textarea>";
  }
  function qfield(prefix, key, labelText, control) {
    return '<div class="field"><label class="field-label" for="' + prefix + "-" + key + '">' + labelText + "</label>" + control + "</div>";
  }

  function card(i) {
    var q = draft.questions[i];
    var key = esc(q.id);
    var warm = isWarmup(q);
    var c = countsFor(q.id);
    var mates = indexesWhere(function (x) { return sectionKey(x) === sectionKey(q); });
    var pos = mates.indexOf(i);
    return '<article class="b-card' + (q.hidden ? " is-hidden" : "") + '" data-index="' + i + '" data-id="' + key + '">' +
      '<div class="b-card-top">' +
      '<input class="input b-tag" id="tag-' + key + '" data-field="tag" maxlength="40" value="' + esc(q.tag) + '" placeholder="A short tag, for you" aria-label="Tag (only you see it)">' +
      '<span class="b-count" data-count-for="' + key + '">' + answerLabel(c.yes + c.no) + "</span>" +
      "</div>" +
      qfield("t", key, warm ? "Question" : "Scenario", '<textarea class="input b-title-input" id="t-' + key + '" data-field="title" rows="1" maxlength="400" required>' + esc(q.title) + "</textarea>") +
      qfield("b", key, 'Details <span class="opt">optional, always shown</span>', '<textarea class="input" id="b-' + key + '" data-field="body" rows="1" maxlength="2000">' + esc(q.body) + "</textarea>") +
      qfield("x", key, 'More about this <span class="opt">optional, behind a button students tap</span>', '<textarea class="input" id="x-' + key + '" data-field="extra" rows="1" maxlength="2000" placeholder="Background some students will want, like what a smart contract is">' + esc(q.extra) + "</textarea>") +
      qfield("n", key, 'Notes for you <span class="opt">nobody else sees these</span>', '<textarea class="input b-notes" id="n-' + key + '" data-field="notes" rows="1" maxlength="2000" placeholder="What to ask, where to take the discussion">' + esc(q.notes) + "</textarea>") +
      (warm ? "" : qfield("g", key, "Group", '<input class="input" id="g-' + key + '" data-field="group" maxlength="60" list="group-names" value="' + esc(q.group) + '" placeholder="No group">')) +
      (warm ? "" : caseFields(q, key)) +
      '<div class="b-card-tools">' +
      '<button type="button" class="icon-btn" data-act="up" aria-label="Move up"' + (pos === 0 ? " disabled" : "") + '><span aria-hidden="true">↑</span></button>' +
      '<button type="button" class="icon-btn" data-act="down" aria-label="Move down"' + (pos === mates.length - 1 ? " disabled" : "") + '><span aria-hidden="true">↓</span></button>' +
      '<button type="button" class="text-btn" data-act="preview">Preview</button>' +
      '<button type="button" class="text-btn" data-act="hide">' + (q.hidden ? "Show to students" : "Hide") + "</button>" +
      '<button type="button" class="text-btn danger" data-act="delete">Delete</button>' +
      (q.hidden ? '<span class="chip quiet">Hidden from students</span>' : "") +
      "</div></article>";
  }

  function caseFields(q, key) {
    var verdicts = [["", "Not set"], ["hacking", "Called hacking"], ["not", "Not hacking"], ["unsettled", "Unsettled"]];
    function area(prefix, field, max, labelText, hint) {
      return qfield(prefix, key, labelText, '<textarea class="input" id="' + prefix + "-" + key + '" data-field="' + field + '" rows="1" maxlength="' + max + '" placeholder="' + hint + '">' + esc(q[field]) + "</textarea>");
    }
    return '<details class="b-case"' + (q.case_name || q.event || q.outcome || q.cite || q.verdict || q.link ? " open" : "") + ">" +
      '<summary>The real case <span class="opt">shown under Results, Cases, and on Present</span></summary>' +
      '<div class="b-case-fields">' +
      qfield("cn", key, "What it was", '<input class="input" id="cn-' + key + '" data-field="case_name" maxlength="160" value="' + esc(q.case_name) + '" placeholder="The Morris worm, 1988">') +
      area("ev", "event", 2000, "What really happened", "The facts: who did what, when, and how") +
      area("lq", "legal_question", 1200, "The CFAA question", "What the hacking law had to decide here") +
      qfield("v", key, "Was it hacking?", '<select class="input" id="v-' + key + '" data-field="verdict">' + verdicts.map(function (v) {
        return '<option value="' + v[0] + '"' + (q.verdict === v[0] ? " selected" : "") + ">" + v[1] + "</option>";
      }).join("") + "</select>") +
      area("o", "outcome", 1200, "How it came out", "Who was charged, what the court decided, and why") +
      area("oq", "open_questions", 2000, "Still open under current law", "What the courts and Congress haven’t settled") +
      qfield("c", key, "Citation", '<input class="input" id="c-' + key + '" data-field="cite" maxlength="300" value="' + esc(q.cite) + '" placeholder="*United States v. Morris*, 928 F.2d 504 (2d Cir. 1991)">') +
      qfield("l", key, "Learn more", '<input class="input" type="url" id="l-' + key + '" data-field="link" maxlength="500" value="' + esc(q.link) + '" placeholder="https://">') +
      "</div></details>";
  }

  function renderBuilder(focusSelector) {
    var warm = indexesWhere(isWarmup);
    var groups = draftGroups();
    var html =
      '<section class="b-sec" data-sec="welcome">' +
      '<header class="b-sec-head"><h2 class="b-sec-title">Welcome screen</h2><p class="b-sec-note">The first thing students see.</p></header>' +
      '<div class="b-fields">' +
      sfield("course", "Course line", sinput("course", 120)) +
      sfield("title", "Title", sinput("title", 120), "Its last word gets circled.") +
      sfield("intro", "Introduction", sarea("intro", 600)) +
      "</div></section>" +

      '<section class="b-sec" data-sec="warmup">' +
      '<header class="b-sec-head"><h2 class="b-sec-title">Warm-up</h2><p class="b-sec-note">Asked first, about the student, in this order. Not shuffled, and not in any group.</p></header>' +
      '<div class="b-fields">' + sfield("warmup_label", "Line above each warm-up", sinput("warmup_label", 80), "Like “First, about you.” Leave it blank for none.") +
        sfield("warmup_next", "Line below the last warm-up", sarea("warmup_next", 200), "What every question after the warm-up asks. Leave it blank for none.") + "</div>" +
      warm.map(card).join("") +
      '<button type="button" class="btn b-add" data-add="warmup">+ Add a warm-up question</button>' +
      "</section>" +

      '<section class="b-sec" data-sec="scenarios">' +
      '<header class="b-sec-head"><h2 class="b-sec-title">Scenarios</h2><p class="b-sec-note">Shuffled for each student, and every one is answered as the question below. Groups never show to students: they order your results, in the order here.</p></header>' +
      '<div class="b-fields">' + sfield("frame", "The question every scenario asks", sinput("frame", 120)) +
      '<div class="b-scale">' +
      sfield("scale_low", "The scale’s first end", sinput("scale_low", 60)) +
      sfield("scale_mid", "Its middle", sinput("scale_mid", 60)) +
      sfield("scale_high", "Its far end", sinput("scale_high", 60)) +
      '</div><p class="hint">These label the scale on Present. Put your groups in order from one end to the other.</p></div>';
    groups.forEach(function (name, gi) {
      var idx = indexesWhere(function (q) { return !isWarmup(q) && q.group === name; });
      html += '<div class="b-group" data-group="' + esc(name) + '">' +
        '<div class="b-group-head">' +
        '<input class="b-group-name" value="' + esc(name) + '" data-rename="' + esc(name) + '" maxlength="60" aria-label="Group name">' +
        '<span class="b-group-count">' + plural(idx.length, "scenario") + "</span>" +
        '<span class="b-group-tools">' +
        '<button type="button" class="icon-btn" data-gmove="up" aria-label="Move this group up"' + (gi === 0 ? " disabled" : "") + '><span aria-hidden="true">↑</span></button>' +
        '<button type="button" class="icon-btn" data-gmove="down" aria-label="Move this group down"' + (gi === groups.length - 1 ? " disabled" : "") + '><span aria-hidden="true">↓</span></button>' +
        "</span>" +
        '<input class="input b-group-note" data-group-note="' + esc(name) + '" maxlength="160" value="' + esc(draft.settings.group_notes[name] || "") + '" placeholder="A line about this group, shown on Present" aria-label="A line about ' + esc(name) + '">' +
        "</div>" +
        idx.map(card).join("") +
        '<button type="button" class="text-btn b-add-in" data-add="scenario" data-group="' + esc(name) + '">+ Add a scenario to ' + esc(name) + "</button>" +
        "</div>";
    });
    var loose = indexesWhere(function (q) { return !isWarmup(q) && !q.group; });
    if (loose.length) {
      html += '<div class="b-group" data-group="">' +
        '<div class="b-group-head"><p class="b-group-name static">No group</p><span class="b-group-count">' + plural(loose.length, "scenario") + "</span></div>" +
        loose.map(card).join("") + "</div>";
    }
    html += '<button type="button" class="btn b-add" data-add="group">+ New group</button></section>';

    $("#builder").innerHTML = html;
    $$("#builder textarea").forEach(autoGrow);
    refreshGroupNames();
    renderPreview();
    if (focusSelector) {
      var el = $(focusSelector);
      if (el && !el.disabled) el.focus();
      else if (el) { var alt = el.parentNode.querySelector("button:not([disabled])"); if (alt) alt.focus(); }
    }
  }

  function autoGrow(el) {
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  }

  function refreshGroupNames() {
    $("#group-names").innerHTML = (draft ? draftGroups() : data.groups).map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join("");
  }

  function updateBuilderCounts() {
    $$("[data-count-for]").forEach(function (el) {
      var c = countsFor(el.getAttribute("data-count-for"));
      el.textContent = answerLabel(c.yes + c.no);
    });
  }

  function questionsChanged() {
    return draft && JSON.stringify(draft.questions) !== JSON.stringify(data.questions);
  }
  function settingsPatch() {
    var patch = {};
    if (!draft) return patch;
    SETTINGS_KEYS.forEach(function (k) {
      if (draft.settings[k] !== (data.settings[k] || "")) patch[k] = draft.settings[k];
    });
    function tidy(notes) {
      var out = {};
      Object.keys(notes || {}).sort().forEach(function (k) { var v = collapse(notes[k]); if (v) out[k] = v; });
      return out;
    }
    if (JSON.stringify(tidy(draft.settings.group_notes)) !== JSON.stringify(tidy(data.settings.group_notes))) patch.group_notes = tidy(draft.settings.group_notes);
    return patch;
  }

  function removedAnswers() {
    if (!draft) return 0;
    var keep = {};
    draft.questions.forEach(function (q) { keep[q.id] = true; });
    return data.questions.reduce(function (sum, q) {
      if (keep[q.id]) return sum;
      var c = countsFor(q.id);
      return sum + c.yes + c.no;
    }, 0);
  }

  function updateSavebar() {
    var bar = $("#savebar");
    bar.hidden = !dirty;
    if (!dirty) return;
    var lost = removedAnswers();
    $("#savebar-text").textContent = lost
      ? "Unsaved changes. Saving deletes " + plural(lost, "answer") + " to the questions you removed."
      : "Unsaved changes in the Builder.";
  }

  function markDirty() {
    dirty = true;
    updateSavebar();
  }

  // The preview: a phone showing the screen being edited, in the students'
  // starting colors and font.
  function studentTheme() {
    var t = data.settings.theme;
    if (t !== "auto") return t;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "paper";
  }
  function renderPreview() {
    var pv = $("#pv");
    if (!pv || !draft) return;
    var s = draft.settings;
    var font = data.settings.font || "yalenew";
    var q = pvTarget === "welcome" ? null : draft.questions.filter(function (x) { return x.id === pvTarget; })[0];
    var top = '<div class="pv-top"><span class="pv-mark">' + esc(s.title) + '</span><span class="pv-aa" aria-hidden="true">Aa</span></div>';
    var html;
    var step = "welcome";
    if (!q) {
      var words = s.title.split(/\s+/);
      var last = words.pop();
      html = top + '<div class="pv-main pv-welcome">' +
        '<p class="pv-eyebrow">' + esc(s.course) + "</p>" +
        '<p class="pv-hero">' + (words.length ? esc(words.join(" ")) + " " : "") + '<span class="pv-circled">' + esc(last || "") + "</span></p>" +
        '<p class="pv-lede" data-font-sample="' + font + '">' + lines(s.intro) + "</p>" +
        '</div><div class="pv-foot"><span class="pv-pill">Start →</span></div>';
      $("#pv-what").textContent = "· the welcome screen";
    } else {
      var warm = isWarmup(q);
      var scen = draft.questions.filter(function (x) { return !isWarmup(x) && !x.hidden; });
      var n = scen.indexOf(q) + 1;
      var eyebrowText = warm ? s.warmup_label : "Scenario " + (n || "·") + " of " + scen.length;
      var warmups = draft.questions.filter(function (x) { return isWarmup(x) && !x.hidden; });
      var next = warm && warmups[warmups.length - 1] === q && scen.length && s.warmup_next;
      step = warm ? "warmup" : "scenario";
      html = top + '<div class="pv-main">' +
        (eyebrowText ? '<p class="pv-eyebrow">' + esc(eyebrowText) + "</p>" : "") +
        '<p class="pv-title' + (warm ? " warm" : "") + '" data-font-sample="' + font + '">' + (q.title ? lines(q.title) : '<span class="pv-empty">The question goes here.</span>') + "</p>" +
        (q.body ? '<div class="pv-body" data-font-sample="' + font + '">' + paragraphs(q.body) + "</div>" : "") +
        (q.extra ? '<p class="pv-more">More about this <span aria-hidden="true">+</span></p>' : "") +
        (next ? '<p class="pv-next" data-font-sample="' + font + '">' + lines(s.warmup_next) + "</p>" : "") +
        '</div><div class="pv-dock">' +
        (warm ? "" : '<p class="pv-ask">' + esc(s.frame) + "</p>") +
        '<div class="pv-choices"><span class="pv-choice yes">Yes</span><span class="pv-choice no">No</span></div>' +
        '<div class="pv-nav"><span>← Back</span><span>Skip →</span></div></div>';
      $("#pv-what").textContent = "· " + (q.tag || (warm ? "warm-up" : "scenario")) + (q.hidden ? " (hidden)" : "");
    }
    pv.innerHTML = '<div class="pv-screen" data-theme="' + studentTheme() + '" data-step="' + step + '" data-font-sample="' + font + '">' + html + "</div>";
  }
  function previewFor(el) {
    var cardEl = el.closest(".b-card");
    if (cardEl) pvTarget = cardEl.getAttribute("data-id");
    else if (el.closest('[data-sec="welcome"]')) pvTarget = "welcome";
    else if (el.closest('[data-sec="warmup"]')) pvTarget = (draft.questions.filter(isWarmup)[0] || {}).id || "welcome";
    else if (el.closest('[data-sec="scenarios"]') && (pvTarget === "welcome" || !draft.questions.some(function (q) { return q.id === pvTarget && !isWarmup(q); }))) {
      pvTarget = (draft.questions.filter(function (q) { return !isWarmup(q); })[0] || {}).id || "welcome";
    }
    renderPreview();
  }

  var builderEl = $("#builder");
  builderEl.addEventListener("focusin", function (e) { previewFor(e.target); });
  builderEl.addEventListener("input", function (e) {
    var t = e.target;
    if (t.hasAttribute("data-setting-field")) {
      draft.settings[t.getAttribute("data-setting-field")] = t.value;
    } else if (t.hasAttribute("data-group-note")) {
      draft.settings.group_notes[t.getAttribute("data-group-note")] = t.value;
    } else if (t.hasAttribute("data-field")) {
      var cardEl = t.closest(".b-card");
      draft.questions[+cardEl.getAttribute("data-index")][t.getAttribute("data-field")] = t.value;
      if (t.getAttribute("data-field") === "tag") $("#pv-what").textContent = "· " + (t.value || "scenario");
    } else {
      return;
    }
    if (t.tagName === "TEXTAREA") autoGrow(t);
    markDirty();
    renderPreview();
  });
  builderEl.addEventListener("change", function (e) {
    var t = e.target;
    if (t.getAttribute("data-field") === "group") {
      // The card moves to its new group's section.
      var id = t.closest(".b-card").getAttribute("data-id");
      var q = draft.questions.filter(function (x) { return x.id === id; })[0];
      var name = collapse(t.value);
      var match = draftGroups().filter(function (g) { return g.toLowerCase() === name.toLowerCase(); })[0];
      q.group = match || name;
      // Keep it with its new group: right after that group's last scenario.
      var from = draft.questions.indexOf(q);
      draft.questions.splice(from, 1);
      var lastOfGroup = -1;
      draft.questions.forEach(function (x, i) { if (!isWarmup(x) && x.group === q.group) lastOfGroup = i; });
      draft.questions.splice(lastOfGroup === -1 ? draft.questions.length : lastOfGroup + 1, 0, q);
      markDirty();
      renderBuilder("#g-" + cssId(id));
    } else if (t.hasAttribute("data-rename")) {
      var old = t.getAttribute("data-rename");
      var next = collapse(t.value);
      if (!next) { t.value = old; return; }
      if (next === old) return;
      var existing = draftGroups().filter(function (g) { return g !== old && g.toLowerCase() === next.toLowerCase(); })[0];
      draft.questions.forEach(function (x) { if (!isWarmup(x) && x.group === old) x.group = existing || next; });
      var notes = draft.settings.group_notes;
      if (notes[old] !== undefined) {
        if (!notes[existing || next]) notes[existing || next] = notes[old];
        delete notes[old];
      }
      markDirty();
      renderBuilder('.b-group[data-group="' + cssAttr(existing || next) + '"] .b-group-name');
      toast(existing ? "Merged into " + existing + "." : "Renamed to " + next + ".");
    }
  });
  function cssId(id) { return window.CSS && CSS.escape ? CSS.escape(id) : id; }
  function cssAttr(s) { return String(s).replace(/["\\]/g, "\\$&"); }

  builderEl.addEventListener("click", function (e) {
    var add = e.target.closest("[data-add]");
    if (add) { addFrom(add); return; }
    var gmove = e.target.closest("[data-gmove]");
    if (gmove) { moveGroup(gmove.closest(".b-group").getAttribute("data-group"), gmove.getAttribute("data-gmove")); return; }
    var btn = e.target.closest("[data-act]");
    if (!btn) return;
    var cardEl = btn.closest(".b-card");
    var i = +cardEl.getAttribute("data-index");
    var q = draft.questions[i];
    var act = btn.getAttribute("data-act");
    var mates = indexesWhere(function (x) { return sectionKey(x) === sectionKey(q); });
    var pos = mates.indexOf(i);
    function at(id, which) { return '.b-card[data-id="' + cssAttr(id) + '"] [data-act="' + which + '"]'; }
    if ((act === "up" && pos > 0) || (act === "down" && pos < mates.length - 1)) {
      var j = mates[act === "up" ? pos - 1 : pos + 1];
      draft.questions[i] = draft.questions[j];
      draft.questions[j] = q;
      markDirty();
      renderBuilder(at(q.id, act));
    } else if (act === "preview") {
      pvTarget = q.id;
      renderPreview();
      var pane = $(".b-preview");
      if (pane && window.matchMedia("(max-width: 1099px)").matches) pane.scrollIntoView({ block: "start", behavior: reduceMotion.matches ? "auto" : "smooth" });
    } else if (act === "hide") {
      q.hidden = !q.hidden;
      markDirty();
      renderBuilder(at(q.id, "hide"));
    } else if (act === "delete") {
      if (btn.getAttribute("data-confirm") !== "1") {
        var c = countsFor(q.id);
        var n = c.yes + c.no;
        btn.setAttribute("data-confirm", "1");
        btn.textContent = n ? "Delete it and " + plural(n, "answer") + "?" : "Delete it?";
        setTimeout(function () {
          if (btn.isConnected) {
            btn.removeAttribute("data-confirm");
            btn.textContent = "Delete";
          }
        }, 4000);
        return;
      }
      draft.questions.splice(i, 1);
      if (pvTarget === q.id) pvTarget = "welcome";
      markDirty();
      renderBuilder();
      toast("Removed. Save to make it final, or discard to bring it back.");
    }
  });

  function addFrom(btn) {
    var kind = btn.getAttribute("data-add");
    var q = { id: newId(), kind: kind === "warmup" ? "warmup" : "scenario", tag: "", title: "", body: "", extra: "", notes: "",
      case_name: "", event: "", legal_question: "", outcome: "", open_questions: "", cite: "", verdict: "", link: "", group: "", hidden: false };
    var at = draft.questions.length;
    if (kind === "warmup") {
      at = indexesWhere(isWarmup).pop();
      at = at === undefined ? 0 : at + 1;
    } else if (kind === "scenario") {
      q.group = btn.getAttribute("data-group") || "";
      var lastOfGroup = indexesWhere(function (x) { return !isWarmup(x) && x.group === q.group; }).pop();
      at = lastOfGroup === undefined ? draft.questions.length : lastOfGroup + 1;
    } else {
      var base = "New group";
      var name = base;
      var k = 2;
      while (draftGroups().indexOf(name) !== -1) name = base + " " + k++;
      q.group = name;
      var looseStart = indexesWhere(function (x) { return !isWarmup(x) && !x.group; })[0];
      at = looseStart === undefined ? draft.questions.length : looseStart;
    }
    draft.questions.splice(at, 0, q);
    pvTarget = q.id;
    markDirty();
    if (kind === "group") {
      renderBuilder('.b-group[data-group="' + cssAttr(q.group) + '"] .b-group-name');
      var nameInput = $('.b-group[data-group="' + cssAttr(q.group) + '"] .b-group-name');
      if (nameInput) nameInput.select();
    } else {
      renderBuilder("#t-" + cssId(q.id));
    }
    var cardEl = $('.b-card[data-id="' + cssAttr(q.id) + '"]');
    if (cardEl) cardEl.scrollIntoView({ block: "center", behavior: reduceMotion.matches ? "auto" : "smooth" });
  }

  function moveGroup(name, dir) {
    var groups = draftGroups();
    var gi = groups.indexOf(name);
    var gj = dir === "up" ? gi - 1 : gi + 1;
    if (gi === -1 || gj < 0 || gj >= groups.length) return;
    groups[gi] = groups[gj];
    groups[gj] = name;
    var warm = draft.questions.filter(isWarmup);
    var ordered = [];
    groups.forEach(function (g) {
      draft.questions.forEach(function (q) { if (!isWarmup(q) && q.group === g) ordered.push(q); });
    });
    var loose = draft.questions.filter(function (q) { return !isWarmup(q) && !q.group; });
    draft.questions = warm.concat(ordered, loose);
    markDirty();
    renderBuilder('.b-group[data-group="' + cssAttr(name) + '"] [data-gmove="' + dir + '"]');
  }

  var saveBtn = $("#save");
  function saveBuilder() {
    if (!dirty || saveBtn.disabled) return;
    function stop(selector, message) {
      if (currentView() !== "builder") location.hash = "builder";
      var el = $(selector);
      if (el) el.focus();
      toast(message, "error");
    }
    if (!collapse(draft.settings.title)) return stop("#bs-title", "The welcome screen needs a title.");
    if (!collapse(draft.settings.frame)) return stop("#bs-frame", "Fill in the question every scenario asks.");
    for (var i = 0; i < draft.questions.length; i++) {
      if (!String(draft.questions[i].title).trim()) {
        return stop("#t-" + cssId(draft.questions[i].id), "One of the questions is empty. Write it, or delete it, before you save.");
      }
    }
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving…";
    var patch = settingsPatch();
    var step = Object.keys(patch).length ? api("PUT", "/api/instructor/settings", patch) : Promise.resolve(null);
    step.then(function (r) {
      if (questionsChanged()) return api("PUT", "/api/instructor/questions", { questions: draft.questions });
      return r || api("GET", "/api/instructor/results").then(function (d) { return { data: d }; });
    }).then(function (r) {
      dirty = false;
      apply(r.data);
      startDraft();
      toast("Saved. Students get the changes when they next answer a question or open the page.");
    }, function (err) {
      toast(err.message, "error");
      if (err.data && typeof err.data.index === "number" && draft.questions[err.data.index]) {
        var bad = $("#t-" + cssId(draft.questions[err.data.index].id));
        if (bad) bad.focus();
      }
    }).then(function () {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save changes";
    });
  }
  saveBtn.addEventListener("click", saveBuilder);
  $("#discard").addEventListener("click", function () {
    startDraft();
    toast("Changes discarded.");
  });
  // ⌘S (Ctrl+S on Windows) saves from any tab of this page, and never opens
  // the browser's own "Save page" box.
  document.addEventListener("keydown", function (e) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "s") return;
    e.preventDefault();
    if (e.repeat || saveBtn.disabled) return;
    // A field still being typed in (a group's new name, say) only reports
    // its change when it loses focus, so finish it first.
    var el = document.activeElement;
    if (el && builderEl.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
      el.blur();
      if (document.body.contains(el)) el.focus({ preventScroll: true });
    }
    if (dirty) saveBuilder();
    else toast("Everything’s saved.");
  });
  window.addEventListener("beforeunload", function (e) {
    if (dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  // --------------------------------------------------------------- settings

  function renderSettings() {
    var s = data.settings;
    $("#set-shuffle").checked = !!s.shuffle;
    $("#set-share").checked = !!s.share_results;
    var T = window.HQTheme;
    if (T) {
      var themeBox = $("#default-theme");
      if (!themeBox.children.length) {
        themeBox.innerHTML = T.THEMES.map(function (t) {
          return '<button type="button" class="look-theme" role="radio" aria-checked="false" data-pick="theme" data-id="' + t.id + '">' +
            T.swatch(t.id) + '<span class="lt-name">' + esc(t.name) + '</span><span class="lt-note">' + esc(t.note) + "</span></button>";
        }).join("");
        $("#default-font").innerHTML = T.FONTS.map(function (f) {
          return '<button type="button" class="look-font" role="radio" aria-checked="false" data-pick="font" data-id="' + f.id + '">' +
            '<span data-font-sample="' + f.id + '">' + esc(f.name) + "</span></button>";
        }).join("");
        $("#default-size").innerHTML = T.SIZES.map(function (z, i) {
          return '<button type="button" class="look-size" role="radio" aria-checked="false" data-pick="text_size" data-id="' + z.id + '" aria-label="' + z.name + '">' +
            '<span class="ls-a ls-' + i + '" aria-hidden="true">A</span><span class="ls-name">' + z.name + "</span></button>";
        }).join("");
      }
      var picked = { theme: s.theme, font: s.font, text_size: s.text_size };
      $$("[data-pick]").forEach(function (b) {
        b.setAttribute("aria-checked", String(b.getAttribute("data-id") === picked[b.getAttribute("data-pick")]));
      });
    }
  }

  $$("[data-setting]").forEach(function (box) {
    box.addEventListener("change", function () {
      var name = box.getAttribute("data-setting");
      var on = box.checked;
      var patch = {};
      patch[name] = on;
      var messages = {
        shuffle: on ? "Each student now gets the scenarios in a shuffled order." : "Everyone now sees the scenarios in your order.",
        share_results: on ? "Students can now see the results on their last screen." : "Students no longer see the results."
      };
      saveSettings(patch).then(function () { toast(messages[name]); }, function () {});
    });
  });

  $("#view-settings").addEventListener("click", function (e) {
    var b = e.target.closest("[data-pick]");
    if (!b) return;
    var kind = b.getAttribute("data-pick");
    var id = b.getAttribute("data-id");
    var patch = {};
    patch[kind] = id;
    saveSettings(patch).then(function () {
      var T = window.HQTheme;
      var list = kind === "theme" ? T.THEMES : kind === "font" ? T.FONTS : T.SIZES;
      var name = (list.filter(function (x) { return x.id === id; })[0] || {}).name || id;
      if (kind === "theme") {
        root.setAttribute("data-default-theme", id);
        var own = null;
        try { own = localStorage.getItem("hq-theme"); } catch (err) {}
        if (!own) {
          root.setAttribute("data-theme-choice", id);
          if (window.__hqResolveTheme) window.__hqResolveTheme();
        }
      } else {
        root.setAttribute("data-default-" + (kind === "font" ? "font" : "size"), id);
      }
      renderPreview();
      toast((kind === "theme" ? "Students now start in " : kind === "font" ? "Students now start with " : "Students’ text now starts at ") + name + (kind === "text_size" ? " size." : ". The preview in the Builder shows it."));
    }, function () {});
  });

  var resetQBtn = $("#reset-questions");
  var resetQTimer = 0;
  var resetQHint = $("#reset-hint").textContent;
  function resetResetQ() {
    clearTimeout(resetQTimer);
    resetQBtn.removeAttribute("data-confirm");
    resetQBtn.textContent = "Load the starting questions";
    $("#reset-hint").textContent = resetQHint;
  }
  resetQBtn.addEventListener("click", function () {
    if (resetQBtn.getAttribute("data-confirm") !== "1") {
      resetQBtn.setAttribute("data-confirm", "1");
      resetQBtn.textContent = "Yes, replace my questions";
      $("#reset-hint").textContent = "Click again to confirm. Your own edits to the questions will be replaced. Download the questions file first if you want a copy.";
      resetQTimer = setTimeout(resetResetQ, 6000);
      return;
    }
    resetResetQ();
    api("POST", "/api/instructor/questions/reset", { confirm: "reset" }).then(function (r) {
      apply(r.data);
      if (draft && !dirty) startDraft();
      toast("Loaded the starting questions" + (r.removed.length ? ", and removed " + plural(r.removed.length, "old question") : "") + ".");
    }, function (err) {
      toast(err.message, "error");
    });
  });

  var clearBtn = $("#clear-answers");
  var clearTimer = 0;
  var clearHint = $("#clear-hint").textContent;
  function resetClear() {
    clearTimeout(clearTimer);
    clearBtn.removeAttribute("data-confirm");
    clearBtn.textContent = "Clear all answers";
    $("#clear-hint").textContent = clearHint;
  }
  clearBtn.addEventListener("click", function () {
    if (clearBtn.getAttribute("data-confirm") !== "1") {
      var n = Object.keys(data.counts).reduce(function (sum, id) { return sum + data.counts[id].yes + data.counts[id].no; }, 0);
      clearBtn.setAttribute("data-confirm", "1");
      clearBtn.textContent = n ? "Yes, delete " + plural(n, "answer") : "Yes, start fresh";
      $("#clear-hint").textContent = "Click again to confirm. This can’t be undone, so download the CSV first if you want a copy.";
      clearTimer = setTimeout(resetClear, 6000);
      return;
    }
    resetClear();
    api("POST", "/api/instructor/clear", { confirm: "clear" }).then(function (r) {
      courtsShown = false;
      apply(r.data);
      toast("All answers cleared.");
    }, function (err) {
      toast(err.message, "error");
    });
  });

  // ------------------------------------------------------------------ start

  $("#share-url").textContent = SHORT_URL;
  renderResults();
  renderSettings();
  showView();
  if (window.cslQR) drawQRs();
  poll();
})();
