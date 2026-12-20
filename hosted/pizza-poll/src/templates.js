// templates/index.html and templates/_results.html as JavaScript functions. They produce
// the same HTML that Flask's Jinja templates produced, including whitespace, so the page
// looks and behaves as it did in class. Every interpolated value is escaped.

import { VARIANTS } from "./poll.js";

// Jinja's autoescape (MarkupSafe).
export function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&#34;", "'": "&#39;" })[c]);
}

// --- _results.html ------------------------------------------------------------------------

// c: { results, totalVoters, weighted, alwaysShowResults }
export function renderResults(c) {
  if (!(c.totalVoters > 0 || c.alwaysShowResults)) {
    return `
<p class="empty-state">No votes yet. Be the first to pick.</p>
`;
  }
  let h = `
<p class="voter-count">
    ${c.totalVoters} ${c.totalVoters === 1 ? "person has" : "people have"} voted
</p>

<div class="results-list">
    `;
  c.results.forEach((r, i) => {
    h += `
    <div class="result-row ${i === 0 ? "leader" : ""}">
        <div class="result-header">
            <span class="rank">${i + 1}</span>
            <span class="name">${esc(r.name)}</span>
            <span class="points">${r.points} pts</span>
        </div>
        <div class="bar-track">
            <div class="bar-fill" style="width: ${r.pct}%;"></div>
        </div>
        `;
    if (c.weighted) {
      h += `
        <p class="breakdown">
            ${r.votes} vote${r.votes !== 1 ? "s" : ""} &rarr;
            (${r.votes} + ${r.baseline}) &times; ${r.weight} = ${r.points} point${r.points !== 1 ? "s" : ""}
        </p>
        `;
    } else {
      h += `
        <p class="breakdown">
            Picked 1st by ${r.first} ${r.first === 1 ? "person" : "people"}, 2nd by ${r.second} ${r.second === 1 ? "person" : "people"}.
        </p>
        `;
    }
    h += `
    </div>
    `;
  });
  h += `
</div>
`;
  return h;
}

// --- index.html ---------------------------------------------------------------------------

// The Google Fonts stylesheet that the class version's style.css loaded with @import, written
// for an HTML attribute (&amp;).
const GOOGLE_FONTS = "https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700;800&amp;family=Work+Sans:wght@400;500;600;700&amp;display=swap";

// The formula is LaTeX, so it is kept raw: no backslash escapes.
const FORMULA_BLOCK = String.raw`
    <details class="formula-disclosure">
        <summary>How are these ranked?</summary>
        <div class="formula-block">
            <div class="katex-line" id="formula-main">
                <span class="latex-src" hidden>S_i = k\,(V_i + \beta_i)\,\omega_i</span>
            </div>
            <div class="katex-line katex-line-small" id="formula-omega">
                <span class="latex-src" hidden>\omega_i=\begin{cases}10, &amp; i=\text{Hawaiian}\\1, &amp; \text{otherwise}\end{cases}\quad k=1</span>
            </div>
            <div class="katex-line katex-line-small" id="formula-beta">
                <span class="latex-src" hidden>\beta_i=\begin{cases}1, &amp; i=\text{Hawaiian}\\0, &amp; \text{otherwise}\end{cases}</span>
            </div>
            <p class="formula-legend">S = preference score &middot; V = votes &middot; &beta; = baseline offset &middot; &omega; = weight coefficient &middot; k = normalization constant</p>
        </div>
    </details>
    `;

function pizzaOptions(pizzas, allowCustom) {
  let h = "";
  for (const pizza of pizzas) {
    h += `
                        <option value="${esc(pizza.name)}">${esc(pizza.name)}</option>
                        `;
  }
  h += `
                        `;
  if (allowCustom) {
    h += `
                        <option value="__other__">Other (type your own)</option>
                        `;
  }
  return h;
}

function customInput(field, allowCustom) {
  if (!allowCustom) return "";
  return `
                    <input type="text" name="${field}" id="${field}"
                           class="custom-input" placeholder="Type a pizza name" maxlength="40"
                           style="display:none;">
                    `;
}

// c: { variant, weighted, variantNote, allowCustom, alwaysShowResults, pizzas, resultsHtml,
//      totalVoters, closed, winners, messages, filteredRejections }
export function renderIndex(c) {
  const variant = esc(c.variant);
  let h = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>What Pizza Should We Order?</title>
`;
  // Hosted version: the stylesheets from other sites (KaTeX, Google Fonts) do not hold up the
  // page. Each starts as media="print" and applies to the screen once it has loaded; until then
  // the page uses the browser's fonts. KaTeX's script is async instead of defer, so it does not
  // hold up DOMContentLoaded, when the session bar is drawn. On a network that silently drops
  // traffic to those sites, the page still appears at once. Once they load, it looks as before.
  if (c.weighted) {
    h += `
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css" crossorigin="anonymous" media="print" onload="this.media='all'">
<script async src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js" crossorigin="anonymous"></script>
`;
  }
  h += `
<link rel="stylesheet" href="${GOOGLE_FONTS}" media="print" onload="this.media='all'">
<noscript><link rel="stylesheet" href="${GOOGLE_FONTS}"></noscript>
<link rel="stylesheet" href="/static/style.css">
<link rel="icon" href="data:,">
</head>
<body>
<div class="container">

    <div class="variant-bar">
        <label for="variant-select">Demo variant</label>
        <select id="variant-select" onchange="window.location.href = '/?variant=' + this.value;">
            `;
  for (const [key, meta] of Object.entries(VARIANTS)) {
    h += `
            <option value="${esc(key)}" ${key === c.variant ? "selected" : ""}>${esc(meta.label)}</option>
            `;
  }
  h += `
        </select>
    </div>

    <header>
        <h1>What Pizza Should We Order?</h1>
        <p class="subtitle">An app to help you and friends answer the toughest question of the night.</p>
        <p class="subtitle-fine">Pick your 1st and 2nd choice. No sign-in -- vote from as many phones as you like.</p>
    </header>

    `;
  if (c.variantNote) {
    h += `
    <p class="variant-note">${esc(c.variantNote)}</p>
    `;
  }
  h += `

    `;
  if (c.weighted) h += FORMULA_BLOCK;
  // The lines of {% set %} and {% with %}: whitespace only, so it is spelled out.
  h += "\n\n    \n    \n        ";
  if (c.messages.length) {
    h += `
        <div class="flash">
            `;
    for (const message of c.messages) {
      h += `
            <p>${esc(message)}</p>
            `;
    }
    h += `
        </div>
        `;
  }
  // The lines of {% endif %} and {% endwith %}: whitespace only, so it is spelled out.
  h += "\n    \n\n    ";
  if (!c.closed) {
    h += `
    <section class="vote-card">
        <h2>Cast your vote</h2>
        <form action="/vote" method="POST">
            <input type="hidden" name="variant" value="${variant}">
            <div class="picks">
                <div class="pick">
                    <label for="first_choice">1st choice</label>
                    <select name="first_choice" id="first_choice" required>
                        <option value="" disabled selected>Choose a pizza</option>
                        ${pizzaOptions(c.pizzas, c.allowCustom)}
                    </select>
                    ${customInput("first_choice_custom", c.allowCustom)}
                </div>
                <div class="pick">
                    <label for="second_choice">2nd choice</label>
                    <select name="second_choice" id="second_choice" required>
                        <option value="" disabled selected>Choose a pizza</option>
                        ${pizzaOptions(c.pizzas, c.allowCustom)}
                    </select>
                    ${customInput("second_choice_custom", c.allowCustom)}
                </div>
            </div>
            <button type="submit" class="btn btn-primary">Cast Vote</button>
        </form>
    </section>
    `;
  } else {
    h += `
    <section class="closed-banner">
        <h2>Poll is closed</h2>
        `;
    if (c.totalVoters > 0 || c.alwaysShowResults) {
      h += `
            `;
      if (c.winners.length > 1) {
        h += `
            <p class="winner-announcement">It's a tie between <strong>${c.winners.map(esc).join(" and ")}</strong>.</p>
            `;
      } else {
        h += `
            <p class="winner-announcement"><strong>${esc(c.winners[0] ?? "")}</strong> takes the crown.</p>
            `;
      }
      h += `
        `;
    } else {
      h += `
        <p class="winner-announcement">No votes were cast this time.</p>
        `;
    }
    h += `
    </section>
    `;
  }
  h += `

    <section class="results-card">
        <h2>${c.closed ? "Final results" : "Live results"}</h2>
        <div id="results-container">
            ${c.resultsHtml}
        </div>
    </section>

    <footer>
        `;
  if (!c.closed) {
    h += `
        <form action="/close" method="POST"
              onsubmit="return confirm('Close the poll? No more votes will be accepted.');">
            <input type="hidden" name="variant" value="${variant}">
            <button type="submit" class="btn btn-secondary">Close Poll</button>
        </form>
        `;
  }
  h += `
        <form action="/reset" method="POST"
              onsubmit="return confirm('Reset votes? This clears all current votes and any pizzas people added, and reopens the poll if it is closed.');">
            <input type="hidden" name="variant" value="${variant}">
            <button type="submit" class="btn btn-secondary">Reset Votes</button>
        </form>
    </footer>

</div>

`;
  if (c.filteredRejections.length) {
    h += `
<div id="filter-modal" class="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="filter-modal-title">
    <div class="modal-box">
        <h2 id="filter-modal-title">Suggestion not approved</h2>
        <p>&ldquo;<strong>${esc(c.filteredRejections[0])}</strong>&rdquo; didn&rsquo;t clear review this time.</p>
        <p class="modal-fineprint">In a lot of real products, that&rsquo;s where the explanation stops &mdash; a vague &ldquo;policy&rdquo; or &ldquo;compliance&rdquo; reason that&rsquo;s hard to argue with. Here&rsquo;s the real one: this happens completely at random, about 1 in 3 tries, no matter what you type. Try again &mdash; the odds are in your favor.</p>
        <button type="button" class="btn btn-primary" id="filter-modal-close">Try again</button>
    </div>
</div>
`;
  }
  h += `

<script>
    const firstSelect = document.getElementById('first_choice');
    const secondSelect = document.getElementById('second_choice');

    function syncOptions() {
        if (!firstSelect || !secondSelect) return;
        for (const opt of secondSelect.options) {
            if (opt.value === "" || opt.value === "__other__") continue;
            opt.disabled = opt.value === firstSelect.value;
        }
        for (const opt of firstSelect.options) {
            if (opt.value === "" || opt.value === "__other__") continue;
            opt.disabled = opt.value === secondSelect.value;
        }
    }

    if (firstSelect && secondSelect) {
        firstSelect.addEventListener('change', syncOptions);
        secondSelect.addEventListener('change', syncOptions);
    }

    // Show or hide the free-text field when "Other" is chosen.
    function setupCustomToggle(selectEl, inputEl) {
        if (!selectEl || !inputEl) return;
        function update() {
            const isOther = selectEl.value === "__other__";
            inputEl.style.display = isOther ? "block" : "none";
            inputEl.required = isOther;
            if (!isOther) inputEl.value = "";
        }
        selectEl.addEventListener('change', update);
        update();
    }
    setupCustomToggle(firstSelect, document.getElementById('first_choice_custom'));
    setupCustomToggle(secondSelect, document.getElementById('second_choice_custom'));

    // Refresh just the results panel every few seconds, so any open
    // window stays current without disturbing the form.
    // Hosted version: no requests while the tab is hidden, and a new one
    // only after the last one has finished. The session bar (bar.js) holds
    // the request while nobody has touched the page for 30 minutes and
    // sends it when someone does; until then the timer below does nothing.
    // A request with no answer is given up after 30 seconds (by bar.js, or
    // here if bar.js did not load). Once the page is out of date, the bar
    // answers nothing more and says so, and the next tick stops the timer.
    let refreshing = false;
    async function refreshResults() {
        if (window.cslSession && window.cslSession.stopped()) {
            clearInterval(refreshTimer);
            return;
        }
        if (document.hidden || refreshing) return;
        refreshing = true;
        try {
            const options = !window.cslSession && window.AbortSignal && AbortSignal.timeout
                ? { signal: AbortSignal.timeout(30000) } : undefined;
            const res = await fetch("/results-partial?variant=${variant}", options);
            if (res.ok) {
                document.getElementById("results-container").innerHTML = await res.text();
            }
        } catch (err) {
            // Ignore transient network hiccups.
        } finally {
            refreshing = false;
        }
    }
    const refreshTimer = setInterval(refreshResults, 4000);

    // Render the formula block, reading raw LaTeX from hidden spans so
    // no JS-string escaping of backslashes is needed anywhere.
    // Hosted version: if KaTeX has not loaded after 10 seconds, stop
    // checking for it and show the LaTeX source as plain text. If the
    // script arrives later, the formulas are drawn then.
    const formulaDeadline = performance.now() + 10000;
    function renderFormulas() {
        if (typeof katex === 'undefined') {
            if (performance.now() < formulaDeadline) {
                window.setTimeout(renderFormulas, 50);
            } else {
                document.querySelectorAll('.latex-src').forEach(function (srcEl) { srcEl.hidden = false; });
                const katexScript = document.querySelector('script[src*="katex"]');
                if (katexScript) katexScript.addEventListener('load', renderFormulas, { once: true });
            }
            return;
        }
        document.querySelectorAll('.katex-line').forEach(function (el) {
            const srcEl = el.querySelector('.latex-src');
            if (!srcEl) return;
            try {
                katex.render(srcEl.textContent, el, { throwOnError: false, displayMode: true });
            } catch (err) {
                // Leave the plain-text fallback in place if rendering fails.
                srcEl.hidden = false;
            }
        });
    }
    if (document.querySelector('.katex-line')) {
        renderFormulas();
    }

    // Filter-rejection popup: shown once per page load when a submission
    // was randomly rejected, dismissible by button, backdrop click, or Escape.
    const filterModal = document.getElementById('filter-modal');
    if (filterModal) {
        filterModal.style.display = 'flex';
        const filterCloseBtn = document.getElementById('filter-modal-close');
        function closeFilterModal() {
            filterModal.style.display = 'none';
        }
        if (filterCloseBtn) filterCloseBtn.addEventListener('click', closeFilterModal);
        filterModal.addEventListener('click', function (e) {
            if (e.target === filterModal) closeFilterModal();
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') closeFilterModal();
        });
    }
</script>
</body>
</html>`;
  return h;
}

// --- Werkzeug's own pages: errors and the redirect body --------------------------------

export function errorPage(code, name, description) {
  return `<!doctype html>
<html lang=en>
<title>${code} ${name}</title>
<h1>${name}</h1>
<p>${description}</p>
`;
}

export function redirectPage(location) {
  const l = esc(location);
  return `<!doctype html>
<html lang=en>
<title>Redirecting...</title>
<h1>Redirecting...</h1>
<p>You should be redirected automatically to the target URL: <a href="${l}">${l}</a>. If not, click the link.
`;
}
