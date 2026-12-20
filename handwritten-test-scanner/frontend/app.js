"use strict";
// Minimal interfeys: framework yo'q. Sahifalar hash bo'yicha: #scan, #review/<id>, #key, #results/<id>

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STATUS = { accepted: "Qabul", needs_review: "Ko'rib chiqish", unreadable: "O'qilmadi", duplicate: "Takror", out_of_range: "Diapazondan tashqari", missing: "Yo'q" };
const state = { scan: null, file: null, highlight: null };

async function api(path, opts = {}) {
  const res = await fetch(path, opts);
  const ct = res.headers.get("content-type") || "";
  const body = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok) {
    const d = body && body.detail;
    throw new Error(typeof d === "string" ? d : Array.isArray(d) ? d.map((x) => x.msg).join("; ") : `Xato ${res.status}`);
  }
  return body;
}

function toast(msg, err = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = err ? "err" : "";
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 3500);
}

// ---------- marshrut
function route() {
  const [page, id] = (location.hash.slice(1) || "scan").split("/");
  document.querySelectorAll(".page").forEach((p) => (p.hidden = p.id !== `page-${page}`));
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("active", a.dataset.page === page));
  if (page === "scan") loadScanList();
  if (page === "review") loadReview(id || state.scan?.scan_id);
  if (page === "key") { renderKeyGrid(); loadKeyList(); }
  if (page === "results") loadResultsPage(id || state.scan?.scan_id);
}
window.addEventListener("hashchange", route);

// ---------- 1. Skanerlash
function pickFile(f) {
  if (!f) return;
  state.file = f;
  $("#file-name").textContent = `${f.name} (${(f.size / 1024 / 1024).toFixed(1)} MB)`;
  const p = $("#preview");
  p.src = URL.createObjectURL(f);
  p.hidden = false;
  $("#start").disabled = false;
}
$("#file-camera").addEventListener("change", (e) => pickFile(e.target.files[0]));
$("#file-upload").addEventListener("change", (e) => pickFile(e.target.files[0]));

$("#scan-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.file) return;
  const n = Number($("#expected").value);
  if (!(n >= 1 && n <= 100)) return toast("Savollar soni 1 dan 100 gacha", true);
  const fd = new FormData();
  fd.append("file", state.file);
  fd.append("expected_question_count", String(n));
  fd.append("recognition_mode", $("#mode").value);
  fd.append("debug", $("#debug").checked ? "true" : "false");
  $("#start").disabled = true;
  $("#scan-status").textContent = "Tanilmoqda…";
  try {
    const r = await api("/api/recognize", { method: "POST", body: fd });
    state.scan = r;
    $("#scan-status").textContent = `${r.answers.length} ta juftlik, ${r.processing_time_ms} ms`;
    location.hash = `review/${r.scan_id}`;
  } catch (err) {
    $("#scan-status").textContent = "";
    toast(err.message, true);
  } finally {
    $("#start").disabled = false;
  }
});

async function loadScanList() {
  try {
    const list = await api("/api/scans");
    $("#scan-list").innerHTML = list.length
      ? list.map((s) => `<li><a href="#review/${esc(s.id)}">${esc(s.id)}</a> · ${new Date(s.created_at * 1000).toLocaleString()} · ${esc(s.mode)} · ${s.expected ?? "?"} savol</li>`).join("")
      : `<li class="muted">Hali skan yo'q</li>`;
  } catch (e) { /* bo'sh */ }
}

// ---------- 2. Ko'rib chiqish
async function loadReview(id) {
  if (!id) { $("#review-id").textContent = "— avval rasm skanerlang"; return; }
  let data;
  try { data = await api(`/api/scans/${encodeURIComponent(id)}`); } catch (e) { return toast(e.message, true); }
  state.scan = data.raw;
  state.effective = data.effective_answers;
  const r = data.raw;
  $("#review-id").textContent = r.scan_id;
  const q = r.quality;
  $("#review-summary").innerHTML = [
    chip("Juftliklar", r.answers.length), chip("Qabul qilingan", r.accepted_count), chip("Ko'rib chiqish", r.review_count),
    chip("Yo'q savollar", r.missing_questions.length), chip("Takrorlar", r.duplicates.length), chip("Vaqt", `${r.processing_time_ms} ms`),
    chip("Rejim", r.recognition_mode),
    ...(q.warnings || []).map((w) => `<span class="chip pill needs_review">${esc(w)}</span>`),
  ].join("");
  setImage();
  renderAnswers();
}
const chip = (k, v) => `<span class="chip">${esc(k)}: <b>${esc(v)}</b></span>`;

function setImage() {
  const r = state.scan;
  const v = document.querySelector("input[name=imgv]:checked").value;
  const img = $("#review-img");
  img.src = v === "original" ? r.original_image_url : r.annotated_image_url;
  const svg = $("#overlay");
  svg.setAttribute("viewBox", `0 0 ${r.image.width} ${r.image.height}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.style.display = v === "original" ? "" : "none";
  const color = { accepted: "#1f9d55", needs_review: "#d99a00", duplicate: "#d99a00" };
  svg.innerHTML = r.answers.map((a) => {
    const [x, y, w, h] = a.bounding_box;
    return `<rect data-pair="${a.pair_id}" x="${x}" y="${y}" width="${w}" height="${h}" stroke="${color[a.status] || "#d64545"}"><title>${esc(a.question_text)}${esc(a.answer)}</title></rect>`;
  }).join("") + r.unmatched_components.map((u) => {
    const [x, y, w, h] = u.bounding_box;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" stroke="#3a7bd5" stroke-dasharray="6 4"><title>${esc(u.kind)}</title></rect>`;
  }).join("");
}
document.querySelectorAll("input[name=imgv]").forEach((r) => r.addEventListener("change", setImage));
$("#overlay").addEventListener("click", (e) => { const p = e.target.dataset?.pair; if (p !== undefined) highlight(Number(p), true); });

function highlight(pairId, scroll = false) {
  state.highlight = pairId;
  document.querySelectorAll("#overlay rect").forEach((r) => r.classList.toggle("hl", Number(r.dataset.pair) === pairId));
  document.querySelectorAll("#answers tbody tr").forEach((tr) => tr.classList.toggle("hl", Number(tr.dataset.pair) === pairId));
  if (scroll) document.querySelector(`#answers tr[data-pair="${pairId}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  else document.querySelector(`#overlay rect[data-pair="${pairId}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
}

const bar = (v, title) => {
  const c = v >= 0.9 ? "#1f9d55" : v >= 0.5 ? "#d99a00" : "#d64545";
  return `<div class="bar" title="${title}: ${v.toFixed(2)}"><i style="width:${Math.round(v * 100)}%;background:${c}"></i></div>`;
};

function renderAnswers() {
  const r = state.scan;
  const eff = new Map(state.effective.filter((a) => a.pair_id !== null).map((a) => [a.pair_id, a]));
  const rows = r.answers.map((a) => {
    const e = eff.get(a.pair_id);
    const rejected = !e;
    const src = e && e.source !== "auto" ? `<span class="pill ${esc(e.source)}">${e.source === "confirmed" ? "tasdiqlandi" : "tuzatildi"}</span>` : "";
    const q = e ? (e.question ?? `${a.question_text}?`) : a.question ?? `${a.question_text}?`;
    const ans = e ? e.answer : a.answer;
    const review = a.status !== "accepted";
    return `<tr data-pair="${a.pair_id}" class="st-${esc(a.status)}" ${rejected ? 'style="opacity:.4"' : ""}>
      <td>${a.pair_id}</td>
      <td><b>${esc(q)}</b>${a.number_alternatives?.length ? `<div class="muted">yoki ${esc(a.number_alternatives.join(", "))}</div>` : ""}</td>
      <td><b>${esc(ans)}</b>${review ? `<div class="muted">${esc(a.alternatives.slice(1).join(", "))}</div>` : ""}</td>
      <td><div class="bars">${bar(a.number_score, "son")}${bar(a.letter_score, "harf")}${bar(a.association_score, "juftlash")}</div></td>
      <td><span class="pill ${esc(a.status)}">${STATUS[a.status] || esc(a.status)}</span> ${src}
        ${a.notes.length ? `<div class="notes">${esc(a.notes.join("; "))}</div>` : ""}
        ${review ? `<img class="crop" loading="lazy" src="/api/scans/${esc(r.scan_id)}/crops/${a.pair_id}" alt="kesma">` : ""}</td>
      <td>${rejected ? `<button class="btn small" data-act="confirm">Qaytarish</button>` : `
        <div class="edit">
          <input type="number" min="1" max="100" value="${e.question ?? ""}" data-f="q" title="Savol">
          <select data-f="a">${["A", "B", "C", "D"].map((l) => `<option ${l === ans ? "selected" : ""}>${l}</option>`).join("")}</select>
        </div>
        <button class="btn small" data-act="set" title="Tuzatib tasdiqlash">✓ Saqlash</button>
        <button class="btn small" data-act="reject" title="Bu juftlik noto'g'ri">✗</button>
        <button class="btn small" data-act="label" title="Belgilarni datasetga qo'shish">+data</button>`}
      </td></tr>`;
  });
  $("#answers tbody").innerHTML = rows.join("") || `<tr><td colspan="6" class="muted">Juftlik topilmadi</td></tr>`;
  const manual = state.effective.filter((a) => a.source === "manual");
  $("#missing-box").innerHTML = `
    <h2 style="margin-top:14px">Yo'q savollar</h2>
    <p>${r.missing_questions.length ? r.missing_questions.map((q) => `<span class="pill missing">${q}</span>`).join(" ") : '<span class="muted">yo\'q</span>'}</p>
    ${manual.length ? `<p class="muted">Qo'lda qo'shilgan: ${manual.map((m) => `${m.question}${m.answer}`).join(", ")}</p>` : ""}
    <div class="row"><label>Savol <input type="number" id="add-q" min="1" max="100" style="width:80px"></label>
      <label>Javob <select id="add-a"><option>A</option><option>B</option><option>C</option><option>D</option></select></label>
      <button class="btn small" id="add-btn">Qo'lda qo'shish</button></div>
    <p><a class="btn primary" href="#results/${esc(r.scan_id)}">Baholashga o'tish →</a></p>`;
  $("#unmatched-box").innerHTML = r.unmatched_components.length
    ? `<h2>Juftlanmagan belgilar</h2><ul class="plain">${r.unmatched_components.map((u) => `<li>${esc({ orphan_letter: "raqamsiz harf", number_without_letter: "harfsiz son", unknown: "noma'lum" }[u.kind] || u.kind)}: ${u.candidates.map((c) => `${esc(c[0])} (${c[1]})`).join(", ")}</li>`).join("")}</ul>` : "";
  $("#add-btn").onclick = () => {
    const q = Number($("#add-q").value);
    if (!(q >= 1 && q <= 100)) return toast("Savol 1..100", true);
    correct([{ action: "add", question: q, answer: $("#add-a").value }]);
  };
}

$("#answers").addEventListener("click", async (e) => {
  const tr = e.target.closest("tr[data-pair]");
  if (!tr) return;
  const pid = Number(tr.dataset.pair);
  const act = e.target.dataset?.act;
  if (!act) return highlight(pid);
  if (act === "reject") return correct([{ action: "reject", pair_id: pid }]);
  if (act === "confirm") return correct([{ action: "confirm", pair_id: pid }]);
  const q = Number($('[data-f="q"]', tr).value);
  const a = $('[data-f="a"]', tr).value;
  if (!(q >= 1 && q <= 100)) return toast("Savol raqamini kiriting (1..100)", true);
  if (act === "set") return correct([{ action: "set", pair_id: pid, question: q, answer: a }]);
  if (act === "label") {
    const letter = prompt("Harf qanday yozilgan? (a, b, c, d yoki A, B, C, D)", a.toLowerCase());
    if (!letter) return;
    const writer = prompt("Yozuvchi (o'quvchi) nomi yoki kodi — dataset yozuvchi bo'yicha bo'linadi", "unknown") || "unknown";
    try {
      const res = await api(`/api/scans/${state.scan.scan_id}/label`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pair_id: pid, number: String(q), letter, writer }) });
      toast(`Datasetga ${res.saved.length} ta belgi qo'shildi`);
    } catch (err) { toast(err.message, true); }
  }
});

async function correct(items) {
  try {
    const res = await api(`/api/scans/${state.scan.scan_id}/corrections`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ corrections: items }) });
    state.effective = res.effective_answers;
    renderAnswers();
    if (state.highlight !== null) highlight(state.highlight);
    toast("Saqlandi");
  } catch (e) { toast(e.message, true); }
}

// ---------- 3. Javob kaliti
const key = { answers: {} };
function renderKeyGrid() {
  const n = Math.max(1, Math.min(100, Number($("#key-count").value) || 1));
  $("#key-grid").innerHTML = Array.from({ length: n }, (_, i) => i + 1).map((q) => `<div><span>${q}.</span>${["A", "B", "C", "D"].map((l) => `<button data-q="${q}" data-l="${l}" class="${key.answers[q] === l ? "on" : ""}">${l}</button>`).join("")}</div>`).join("");
  const filled = Object.keys(key.answers).filter((q) => q <= n).length;
  $("#key-status").textContent = filled === n ? `Hammasi to'ldirildi (${n})` : `To'ldirilgan: ${filled} / ${n}`;
}
$("#key-grid").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-q]");
  if (!b) return;
  key.answers[b.dataset.q] = b.dataset.l;
  renderKeyGrid();
});
$("#key-count").addEventListener("input", renderKeyGrid);
$("#key-paste").addEventListener("input", (e) => {
  const v = e.target.value.trim();
  const pairs = [...v.matchAll(/(\d{1,3})\s*[.)\-:]?\s*([abcdABCD])/g)];
  if (pairs.length) pairs.forEach((m) => (key.answers[Number(m[1])] = m[2].toUpperCase()));
  else [...v.replace(/[^abcdABCD]/g, "")].forEach((c, i) => (key.answers[i + 1] = c.toUpperCase()));
  const maxQ = Math.max(0, ...Object.keys(key.answers).map(Number));
  if (maxQ > Number($("#key-count").value)) $("#key-count").value = Math.min(100, maxQ);
  renderKeyGrid();
});
$("#key-save").addEventListener("click", async () => {
  const n = Number($("#key-count").value);
  const answers = Object.fromEntries(Object.entries(key.answers).filter(([q]) => Number(q) <= n));
  const missing = Array.from({ length: n }, (_, i) => i + 1).filter((q) => !answers[q]);
  if (missing.length && !confirm(`Kalitda javobi yo'q savollar: ${missing.join(", ")}. Baribir saqlaysizmi?`)) return;
  try {
    const r = await api("/api/answer-keys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: $("#key-name").value || "Kalit", answers }) });
    toast(`Saqlandi: ${r.id}`);
    loadKeyList();
  } catch (e) { toast(e.message, true); }
});
async function loadKeyList() {
  const list = await api("/api/answer-keys");
  $("#key-list").innerHTML = list.map((k) => `<li><b>${esc(k.name)}</b> · ${k.count} savol · <code>${esc(k.id)}</code></li>`).join("") || `<li class="muted">Hali kalit yo'q</li>`;
}

// ---------- 4. Natija
async function loadResultsPage(scanId) {
  const [scans, keys] = await Promise.all([api("/api/scans"), api("/api/answer-keys")]);
  $("#res-scan").innerHTML = scans.map((s) => `<option value="${esc(s.id)}" ${s.id === scanId ? "selected" : ""}>${esc(s.id)} (${s.expected ?? "?"} savol)</option>`).join("");
  $("#res-key").innerHTML = keys.map((k) => `<option value="${esc(k.id)}">${esc(k.name)} (${k.count})</option>`).join("");
  $("#res-out").innerHTML = keys.length ? "" : `<div class="card muted">Avval "Javob kaliti" sahifasida kalit yarating.</div>`;
}
$("#res-grade").addEventListener("click", async () => {
  const scan = $("#res-scan").value, keyId = $("#res-key").value;
  if (!scan || !keyId) return toast("Skan va kalitni tanlang", true);
  try {
    const r = await api(`/api/scans/${scan}/grade`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer_key_id: keyId }) });
    renderResult(r, scan);
  } catch (e) { toast(e.message, true); }
});

function renderResult(r, scan) {
  const st = { correct: "To'g'ri", incorrect: "Noto'g'ri", unanswered: "Javobsiz", unresolved: "Hal qilinmagan", no_key: "Kalitda yo'q" };
  $("#res-out").innerHTML = `
    <div class="card">
      <div class="row" style="align-items:center">
        <div class="big-num">${r.percentage}%</div>
        <div>${r.final ? '<span class="pill correct">Yakuniy</span>' : `<span class="pill unresolved">Yakuniy emas</span> <span class="muted">${esc(r.note)}</span>`}</div>
      </div>
      <div class="chips">${chip("Jami", r.total_questions)}${chip("To'g'ri", r.correct)}${chip("Noto'g'ri", r.incorrect)}${chip("Javobsiz", r.unanswered)}${chip("Hal qilinmagan", r.unresolved + r.unmapped_unresolved)}</div>
      <div class="row"><button class="btn" id="exp-csv">CSV yuklab olish</button><button class="btn" id="exp-json">JSON yuklab olish</button>
        ${r.final ? "" : `<a class="btn" href="#review/${esc(scan)}">Ko'rib chiqishga qaytish</a>`}</div>
      <table><thead><tr><th>Savol</th><th>O'quvchi</th><th>Kalit</th><th>Natija</th></tr></thead><tbody>
      ${r.details.map((d) => `<tr><td>${d.question}</td><td>${esc(d.student ?? (d.candidates ? d.candidates.join(" / ") + " ?" : "—"))}</td><td>${esc(d.correct ?? "—")}</td><td><span class="pill ${esc(d.status)}">${st[d.status] || esc(d.status)}</span></td></tr>`).join("")}
      </tbody></table>
    </div>`;
  const dl = (name, text, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); };
  $("#exp-json").onclick = () => dl(`natija_${scan}.json`, JSON.stringify(r, null, 2), "application/json");
  $("#exp-csv").onclick = () => dl(`natija_${scan}.csv`, "savol,oquvchi,kalit,natija\n" + r.details.map((d) => [d.question, d.student ?? "", d.correct ?? "", d.status].join(",")).join("\n"), "text/csv");
}

// ---------- boshlash
api("/api/health").then((h) => {
  const ready = Object.entries(h.models_ready).filter(([, v]) => v).map(([k]) => k);
  $("#health").textContent = ready.length ? `Modellar: ${ready.join(", ")}` : "Modellar yo'q: README'ni qarang";
  $("#mode").value = h.default_mode;
}).catch(() => ($("#health").textContent = "Server bilan aloqa yo'q"));
route();
