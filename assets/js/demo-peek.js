/* CS&Law demo: Peek inside print("hi"). One line of Python, layer by layer. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var form = $("pk-form"), input = $("pk-src"), go = $("pk-go"), status = $("py-status");

  var PY = String.raw`
import dis, json, io, contextlib, traceback

def _peek(src):
    out = {"src": src, "src_bytes": list(src.encode("utf-8"))}
    try:
        code = compile(src, "<your code>", "exec")
    except SyntaxError as e:
        out["syntax"] = "SyntaxError: " + str(e.msg)
        return json.dumps(out)
    raw = list(code.co_code)
    ins = list(dis.get_instructions(code))
    rows = []
    for k, i in enumerate(ins):
        end = ins[k + 1].offset if k + 1 < len(ins) else len(raw)
        rows.append({"off": i.offset, "end": end, "op": i.opname, "opcode": i.opcode,
                     "arg": i.arg, "argrepr": i.argrepr})
    buf, err, ns = io.StringIO(), None, {"__name__": "__main__"}
    try:
        try:
            runner = compile(src, "<your code>", "single")   # show values, like the >>> prompt
        except SyntaxError:
            runner = code
        with contextlib.redirect_stdout(buf):
            exec(runner, ns)
    except BaseException as e:
        err = "".join(traceback.format_exception_only(type(e), e)).strip()
    mem = [[k, repr(v)[:80]] for k, v in ns.items() if not k.startswith("__")]
    out.update(raw=raw, ins=rows, consts=[repr(c) for c in code.co_consts], names=list(code.co_names),
               stdout=buf.getvalue(), err=err, mem=mem)
    return json.dumps(out)
`;

  var py = PyRun.create({ worker: "../../assets/js/pyrun-worker.js" });
  py.onstate = function (s, t) {
    status.className = "status is-" + (s === "busy" ? "boot" : s);
    status.lastChild.textContent = s === "ok" ? t + " · in this tab" : t;
  };
  py.ready.then(function (info) {
    document.querySelectorAll("[data-pyver]").forEach(function (el) { el.textContent = info.python; });
    return py.run(PY, { ns: "peek" });
  }).then(function () { go.disabled = false; peek(); }, function (err) {
    $("pk-source").innerHTML = '<p class="pk-err">Python could not start in this browser: ' + esc(err.message) + "</p>";
  });

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function hex(b) { return (b < 16 ? "0" : "") + b.toString(16).toUpperCase(); }
  function bits(b) { return ("0000000" + b.toString(2)).slice(-8); }

  form.addEventListener("submit", function (e) { e.preventDefault(); peek(); });
  document.querySelectorAll("[data-ex]").forEach(function (b) {
    b.addEventListener("click", function () { input.value = b.getAttribute("data-ex"); peek(); input.focus(); });
  });

  var busy = false;
  function peek() {
    if (busy || go.disabled) return;
    var src = input.value.replace(/\s+$/, "");
    if (!src) return;
    busy = true;
    document.getElementById("pk-out").classList.add("is-busy");
    py.run("_peek(" + JSON.stringify(src) + ")", { ns: "peek", timeout: 5000 }).then(function (r) {
      busy = false;
      document.getElementById("pk-out").classList.remove("is-busy");
      if (r.error && !r.value) return fail(r.error);
      render(JSON.parse(r.value));
    }, function (err) { busy = false; fail(err.message); });
  }

  function fail(msg) {
    $("pk-run").innerHTML = '<pre class="pk-err">' + esc(msg) + "</pre>";
    if (/restarted/.test(msg)) py.ready.then(function () { return py.run(PY, { ns: "peek" }); });
  }

  function render(d) {
    // 1. Source, and the text's own bytes
    $("pk-source").innerHTML = '<div class="pk-src">' + esc(d.src) + "</div>" +
      '<p class="pk-note">Stored as text, those characters are these bytes (UTF-8):</p><div class="pk-hexrow">' +
      d.src_bytes.map(function (b) { return "<span>" + hex(b) + "</span>"; }).join("") + "</div>";

    if (d.syntax) {
      $("pk-bytes").innerHTML = '<p class="pk-err">' + esc(d.syntax) + "</p><p class=\"pk-note\">The compiler refuses the line, so there is no bytecode to show. Nothing below this layer happens.</p>";
      $("pk-bits").innerHTML = $("pk-asm").innerHTML = '<span class="pk-wait">&mdash;</span>';
      $("pk-run").innerHTML = '<pre class="pk-err">' + esc(d.syntax) + "</pre>";
      return;
    }

    // which instruction owns each byte; which bytes are the opcode, the argument, or cache
    var owner = [], role = [];
    d.ins.forEach(function (ins, i) {
      for (var o = ins.off; o < ins.end; o++) { owner[o] = i; role[o] = o === ins.off ? "op" : o === ins.off + 1 ? "arg" : "cache"; }
    });
    function cell(b, o, txt) {
      return '<span class="pk-b pk-b--' + role[o] + '" data-i="' + owner[o] + '" title="byte ' + o + ": " +
        (role[o] === "op" ? "opcode " + b + " = " + d.ins[owner[o]].op : role[o] === "arg" ? "argument " + b : "cache (scratch space)") + '">' + txt + "</span>";
    }

    // 2. Bytecode
    $("pk-bytes").innerHTML = '<div class="pk-hexrow pk-hexrow--code">' + d.raw.map(function (b, o) { return cell(b, o, hex(b)); }).join("") +
      '</div><p class="pk-note">' + d.raw.length + " bytes. Each instruction is an <b class=\"pk-k pk-k--op\">opcode</b> and an <b class=\"pk-k pk-k--arg\">argument</b>, " +
      "sometimes followed by <b class=\"pk-k pk-k--cache\">cache</b> bytes that Python uses to speed itself up.</p>";

    // 3. Bits
    $("pk-bits").innerHTML = '<div class="pk-bitrow">' + d.raw.map(function (b, o) { return cell(b, o, bits(b)); }).join("") +
      '</div><p class="pk-note">' + d.raw.length * 8 + " bits: the switches from the first class. This is as far down as software goes.</p>";

    // 4. Assembly
    var rows = d.ins.map(function (ins, i) {
      return '<tr data-i="' + i + '"><td class="o">' + ins.off + '</td><td class="b">' +
        d.raw.slice(ins.off, ins.off + 2).map(hex).join(" ") + (ins.end - ins.off > 2 ? ' <i>+' + (ins.end - ins.off - 2) + "</i>" : "") +
        '</td><td class="op">' + esc(ins.op) + '</td><td class="a">' + (ins.arg === null ? "" : ins.arg) + '</td><td class="r">' + esc(ins.argrepr) + "</td></tr>";
    }).join("");
    var lists = '<div class="pk-lists"><div><b>Constants</b>' + (d.consts.length ? d.consts.map(function (c, i) { return "<span><i>" + i + "</i>" + esc(c) + "</span>"; }).join("") : "<span>none</span>") +
      '</div><div><b>Names</b>' + (d.names.length ? d.names.map(function (n, i) { return "<span><i>" + i + "</i>" + esc(n) + "</span>"; }).join("") : "<span>none</span>") + "</div></div>";
    $("pk-asm").innerHTML = '<table class="pk-asm"><thead><tr><th>Byte</th><th>Bytes</th><th>Instruction</th><th>Arg</th><th>Meaning</th></tr></thead><tbody>' + rows + "</tbody></table>" + lists +
      '<p class="pk-note">An argument is often a position in one of these two lists: the program refers to <code>print</code> by number, not by name.</p>';

    // 5. Running it
    var run = "";
    if (d.stdout) run += '<pre class="pk-stdout">' + esc(d.stdout.replace(/\n$/, "")) + "</pre>";
    if (d.err) run += '<pre class="pk-err">' + esc(d.err) + "</pre>";
    if (!d.stdout && !d.err) run += '<p class="pk-note">It ran, and printed nothing.</p>';
    if (d.mem.length) run += '<p class="pk-note">Afterward, memory holds:</p><div class="pk-mem">' + d.mem.map(function (m) { return "<span><b>" + esc(m[0]) + "</b> = " + esc(m[1]) + "</span>"; }).join("") + "</div>";
    $("pk-run").innerHTML = run;
  }

  // hover: link an instruction to its bytes and bits
  var out = $("pk-out"), lit = null;
  function light(i) {
    if (lit === i) return;
    lit = i;
    out.querySelectorAll(".is-lit").forEach(function (el) { el.classList.remove("is-lit"); });
    if (i === null) return;
    out.querySelectorAll('[data-i="' + i + '"]').forEach(function (el) { el.classList.add("is-lit"); });
  }
  out.addEventListener("mouseover", function (e) {
    var t = e.target.closest("[data-i]");
    light(t ? t.getAttribute("data-i") : null);
  });
  out.addEventListener("mouseleave", function () { light(null); });
})();
