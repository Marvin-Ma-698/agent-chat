"use strict";
const $ = s => document.querySelector(s);
const PROVIDERS = { claude: "Claude", codex: "Codex", deepseek: "DeepSeek" };
const EFFORTS = [["", "默认"], ["low", "低（省额度）"], ["medium", "中"], ["high", "高"], ["xhigh", "很高"], ["max", "最高"], ["ultra", "ultra"], ["persistent", "persistent"]];
const EMOJI = "😀 😄 😂 🙂 😉 😍 🤔 😅 😭 😡 😴 👍 👎 👌 🙏 👏 💪 🎉 🔥 ❤️ ✅ ❌ ⚠️ ❓ 💡 📌 📎 🐛 🚀 ☕".split(" ");
const S = { tab: "chats", gid: Number(localStorage.gid || 0), groups: [], messages: [], agents: [], sessions: [], space: null,
  contact: null, defaults: {}, models: { claude: [], codex: [], deepseek: [] }, drafts: {}, pending: {}, seen: JSON.parse(localStorage.seen || "{}"), stamp: "", nodes: new Map(), at: 0 };

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return node;
}
function icon(path) {
  const span = el("span");
  span.innerHTML = `<svg viewBox="0 0 24 24"><path d="${path}"/></svg>`;   // 只用于写死的图标
  return span.firstChild;
}
const FOLDER = "M3 6.5c0-.8.7-1.5 1.5-1.5H9l2 2.2h8.5c.8 0 1.5.7 1.5 1.5v8.8c0 .8-.7 1.5-1.5 1.5h-15c-.8 0-1.5-.7-1.5-1.5z";
const btn = (label, onclick, cls = "") => el("button", { onclick, className: cls }, label);
const agent = id => S.agents.find(a => a.id === id);
const current = () => S.groups.find(g => g.id === S.gid);
const base = p => p.split("/").filter(Boolean).pop() || p;
const nameOf = m => m.from === "me" ? "我" : agent(m.from)?.name || m.name;

// 模型名写得短一点：claude-opus-5-5 → Opus 5.5
function pretty(model) {
  if (!model) return "默认模型";
  const m = model.replace(/\[.*?\]$/, "").match(/^(?:claude-)?(fable|opus|sonnet|haiku)(?:-(\d+)(?:-(\d{1,2}))?)?(?:-\d{8})?$/i);
  return m ? m[1][0].toUpperCase() + m[1].slice(1) + (m[2] ? " " + m[2] + (m[3] ? "." + m[3] : "") : "") : model;
}
const modelOf = a => pretty(a.model || S.defaults[a.provider]);
const roleOf = (g, a) => g?.roles?.[a.id] || a.role || "";
const tag = text => text ? el("span", { className: "tag" }, text) : null;

// 模型下拉：按版本列出全部型号，另可手动填写任意模型 ID；思考强度只列该模型支持的档位
function modelField(providerSel, current, effortSel) {
  const select = el("select"), custom = el("input", { placeholder: "输入模型 ID", hidden: true });
  let cur = current || "";
  const value = () => select.value === "__custom" ? custom.value.trim() : select.value;
  const efforts = () => {
    if (!effortSel) return;
    const list = S.models[providerSel.value] || [];
    const m = list.find(x => x.value === (value() || S.defaults[providerSel.value]));
    const allowed = m?.efforts || ["low", "medium", "high", "xhigh", "max"];
    const keep = effortSel.value;
    effortSel.replaceChildren(...EFFORTS.filter(([v]) => !v || allowed.includes(v)).map(([v, t]) => el("option", { value: v }, t)));
    effortSel.value = allowed.includes(keep) ? keep : "";
  };
  const build = () => {
    const list = S.models[providerSel.value] || [], groups = new Map();
    list.forEach(m => groups.set(m.group, [...(groups.get(m.group) || []), m]));
    select.replaceChildren(el("option", { value: "" }, `跟随默认（${pretty(S.defaults[providerSel.value])}）`));
    groups.forEach((items, g) => {
      const parent = g ? el("optgroup", { label: g }) : select;
      items.forEach(m => parent.append(el("option", { value: m.value }, m.label)));
      if (g) select.append(parent);
    });
    select.append(el("option", { value: "__custom" }, "其他（手动填写）…"));
    select.value = !cur || list.some(m => m.value === cur) ? cur : "__custom";
    custom.value = select.value === "__custom" ? cur : "";
    custom.hidden = select.value !== "__custom";
    efforts();
  };
  select.onchange = () => { custom.hidden = select.value !== "__custom"; if (!custom.hidden) custom.focus(); efforts(); };
  custom.oninput = efforts;
  providerSel.addEventListener("change", () => { cur = ""; build(); });
  build();
  return { node: el("div", {}, select, custom), value };
}

function avatar(who, cls = "") {
  if (who === "me") return el("div", { className: "avatar me " + cls }, "我");
  const a = typeof who === "string" ? agent(who) : who;
  const node = el("div", { className: `avatar ${a?.provider || ""} ${cls}` }, a ? a.avatar || [...a.name][0] : "?");
  if (a?.color) node.style.background = a.color;
  return node;
}
// 微信那样的九宫格群头像
function groupAvatar(g) {
  const list = g.members.filter(agent).slice(0, 9);
  if (!list.length) return el("div", { className: "grid n1" }, avatar({ name: "组", avatar: "组" }));
  return el("div", { className: `grid ${list.length === 1 ? "n1" : list.length > 4 ? "n9" : ""}` }, ...list.map(id => avatar(id)));
}
function shortTime(t) {
  const d = new Date(t * 1000), now = new Date();
  const hm = d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (d.toDateString() === now.toDateString()) return hm;
  if (d.toDateString() === new Date(now - 864e5).toDateString()) return "昨天";
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

async function api(path, body) {
  const res = await fetch("/api/" + path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: "服务没有响应" }));
  if (!res.ok) throw new Error(data.error);
  return data;
}
const act = (path, body) => api(path, body).catch(e => { alert(e.message); throw e; });

// 只处理代码块和行内代码，其余按纯文本显示
function rich(text) {
  const box = el("div", { className: "bubble" });
  text.split(/```[^\n]*\n?/).forEach((part, i) => {
    if (i % 2) return box.append(el("pre", {}, el("code", {}, part.replace(/\n$/, ""))));
    part.split(/`([^`\n]+)`/).forEach((s, j) => box.append(j % 2 ? el("code", {}, s) : s));
  });
  return box;
}

function popup(e, items) {
  e.preventDefault();
  const menu = $("#menu");
  menu.replaceChildren(...items.map(([label, fn]) => el("div", { onclick: () => { menu.hidden = true; fn(); } }, label)));
  menu.hidden = false;
  menu.style.left = Math.min(e.clientX, innerWidth - 160) + "px";
  menu.style.top = Math.min(e.clientY, innerHeight - 34 * items.length - 16) + "px";
}

// ---------- 左侧列表 ----------

function renderList() {
  const items = $("#items"), q = $("#search").value.trim().toLowerCase();
  const match = (...t) => !q || t.join(" ").toLowerCase().includes(q);
  const row = (props, pic, title, sub, time) => el("div", props, pic, el("div", { className: "txt" },
    el("div", { className: "line" }, el("span", {}, title), time ? el("time", {}, time) : null),
    el("div", { className: "line" }, el("small", {}, sub))));
  items.replaceChildren();
  $("#new").hidden = !["chats", "contacts"].includes(S.tab);
  if (S.tab === "chats") {
    [...S.groups].sort((a, b) => b.pinned - a.pinned || b.updated - a.updated).filter(g => match(g.name, g.dir, g.last)).forEach(g => {
      const unread = g.id === S.gid ? 0 : Math.max(0, g.count - (S.seen[g.id] || 0));
      const pic = groupAvatar(g);
      if (unread) pic.append(el("span", { className: "badge" }, unread > 99 ? "99+" : String(unread)));
      items.append(row({
        className: "item" + (g.pinned ? " pinned" : "") + (g.id === S.gid ? " on" : ""), onclick: () => openGroup(g.id),
        oncontextmenu: e => popup(e, [
          [g.pinned ? "取消置顶" : "置顶聊天", () => act("pin", { id: g.id, pinned: !g.pinned }).then(() => poll(true))],
          ["群聊信息", () => { openGroup(g.id); openDrawer(g.id); }],
          ["删除聊天", () => removeGroup(g)],
        ]),
      }, pic, g.name, g.busy ? "正在输入…" : g.last, shortTime(g.updated)));
    });
  } else if (S.tab === "contacts") {
    Object.entries(PROVIDERS).forEach(([p, label]) => {
      const list = S.agents.filter(a => a.provider === p && match(a.name, a.intro, a.model));
      if (!list.length) return;
      items.append(el("div", { className: "section" }, label), ...list.map(a => row(
        { className: "item" + (S.contact === a.id ? " on" : ""), onclick: () => { S.contact = a.id; render(); } },
        avatar(a), a.name, [a.role, modelOf(a)].filter(Boolean).join(" · "))));
    });
  } else if (S.tab === "spaces") {
    spaceMap().forEach((list, cwd) => {
      if (!match(cwd, ...list.map(s => s.title))) return;
      items.append(row({ className: "item" + (S.space === cwd ? " on" : ""), onclick: () => { S.space = cwd; render(); } },
        el("div", { className: "avatar" }, [...base(cwd)][0]), base(cwd), `${list.length} 个对话`, shortTime(list[0].time)));
    });
  }
}
function spaceMap() {
  const spaces = new Map();
  S.sessions.forEach(s => spaces.set(s.cwd, [...(spaces.get(s.cwd) || []), s]));
  return spaces;
}

// ---------- 聊天 ----------

function header(title, sub, ...buttons) {
  $("#title").textContent = title;
  $("#subtitle").textContent = sub || "";
  $("#actions").replaceChildren(...buttons.filter(Boolean));
}

function workspaceCard(r) {
  return el("div", { className: "filecard", title: r.path },
    el("div", { className: "top" }, el("div", {}, r.name, el("small", {}, r.path)), icon(FOLDER)),
    el("div", { className: "foot" }, "工作区"));
}

// 自动组队的方案卡片
function planCard(m) {
  const p = m.plan, g = current();
  const effort = v => v ? " · 思考 " + (EFFORTS.find(e => e[0] === v)?.[1] || v) : "";
  const sends = [...new Set(p.members.map(x => PROVIDERS[x.provider]))].join("、");
  const people = p.members.map(x => el("div", { className: "person" }, avatar({ name: x.name, provider: x.provider, avatar: "" }),
    el("div", {},
      el("div", {}, x.name, tag(x.manager ? "管理者" : ""), tag(x.role), el("span", { className: "tag plain" }, x.existing ? "已有成员" : "新建")),
      el("small", {}, `${PROVIDERS[x.provider]} · ${pretty(x.model || S.defaults[x.provider])}${effort(x.effort)}`),
      x.intro ? el("div", {}, x.intro) : null,
      el("div", {}, "本群职责：" + x.duty),
      x.why ? el("small", {}, "理由：" + x.why) : null,
      el("details", {}, el("summary", {}, x.existing ? "查看现有 Soul（不会改动）" : "查看 Soul"), el("div", { className: "digest" }, x.soul || "没有写")))));
  const tasks = el("ol", {}, ...p.tasks.map(t => el("li", {}, el("div", {}, `${t.title} → ${t.owner}`), el("small", {}, `交付：${t.deliverable}　完成标准：${t.done}`))));
  const open = !m.plan_old && g?.plan === "ready";
  return el("div", { className: "plan" },
    el("div", {}, p.summary), el("h4", {}, "团队"), ...people, el("h4", {}, "任务"), tasks,
    p.notes ? el("div", { className: "notes" }, "需要你留意：" + p.notes) : null,
    el("small", {}, `开工后，任务内容和成员读到的文件会发给：${sends}`),
    open ? el("div", { className: "row" },
      btn("取消", () => act("plan_cancel", { id: g.id }).then(() => poll(true))),
      btn("同意开工", e => { e.target.disabled = true; act("plan_approve", { id: g.id }).finally(() => poll(true)); }, "primary"))
      : el("small", {}, m.plan_old ? "这一版已经处理过了。" : ""));
}

function bubble(m, live) {
  if (m.from === "system" && m.plan) return el("div", { className: "system" }, m.text, planCard(m));
  if (m.from === "system") return el("div", { className: "system" }, m.text,
    m.summary ? el("details", {}, el("summary", {}, "查看摘要"), el("div", { className: "digest" }, m.summary)) : null);
  const mine = m.from === "me";
  const who = !mine && agent(m.from);
  const used = m.model ? pretty(m.model) : "";   // 只标回复时实际记录到的模型
  const body = el("div", { className: "body" }, mine ? null : el("div", { className: "who" },
    el("small", {}, nameOf(m)), tag(who && live ? roleOf(current(), who) : ""), used ? el("small", { className: "model" }, used) : null));
  if (m.steps?.length) body.append(el("details", {}, el("summary", {}, `做了 ${m.steps.length} 步操作`), ...m.steps.map(s => el("div", {}, s))));
  if (m.text) body.append(rich(m.text));
  else if (m.status === "run") body.append(el("div", { className: "bubble typing" }, "正在输入…"));
  (m.files || []).forEach(f => {
    const src = "/api/file?id=" + encodeURIComponent(f.id);
    body.append(el("img", { className: "photo", src, alt: f.name, onclick: () => { $("#lightbox img").src = src; $("#lightbox").hidden = false; }, onload: stick }));
  });
  (m.refs || []).forEach(r => body.append(workspaceCard(r)));
  const node = el("div", { className: `msg ${mine ? "me" : ""} ${m.status === "error" ? "error" : ""}` }, avatar(mine ? "me" : m.from), body);
  if (live && m.status !== "run") body.oncontextmenu = e => popup(e, [
    ["复制", () => navigator.clipboard.writeText(getSelection().toString() || m.text)],
    ["转发…", () => forwardDialog(m)],
    ["引用", () => { const i = $("#input"); i.value += `「${nameOf(m)}：${m.text.replace(/[@\n]/g, " ").slice(0, 60)}」\n`; i.focus(); updateSend(); }],
  ]);
  return node;
}

let atBottom = true;
function stick() { if (atBottom) $("#view").scrollTop = $("#view").scrollHeight; }

function renderChat() {
  const g = current(), view = $("#view");
  $("#composer").hidden = !g;
  if (!g) {
    header("群聊工作台");
    return view.replaceChildren(el("div", { className: "empty" }, el("img", { src: "/logo.svg", className: "brand", alt: "" }), el("br"), "点左上角的 ＋ 新建群聊，或到“工作区”里挑一个现有文件夹。"));
  }
  header(`${g.name}（${g.members.length + 1}）`, `${g.mode === "edit" ? "可改文件" : "只读"} · ${g.dir}`,
    g.busy && btn("停止", () => act("stop", { id: g.id }).then(() => poll(true))),
    btn("⋯", () => $("#drawer").hidden ? openDrawer(g.id) : closeDrawer(), "dots"));
  const fresh = view.dataset.gid !== String(g.id);
  atBottom = fresh || view.scrollHeight - view.scrollTop - view.clientHeight < 80;
  if (fresh) S.nodes.clear();
  const out = [];
  let last = 0;
  S.messages.forEach(m => {
    if (m.ts - last > 300) out.push(el("div", { className: "time" }, shortTime(m.ts) === "昨天" ? "昨天" : new Date(m.ts * 1000).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })));
    last = m.ts;
    const a = agent(m.from);
    const sig = JSON.stringify([m, a, g.roles?.[m.from], S.defaults, m.plan ? g.plan : ""]);
    let hit = S.nodes.get(m.id);
    if (!hit || hit.sig !== sig) {
      const node = bubble(m, true);
      const was = hit ? [...hit.node.querySelectorAll("details")] : [];
      node.querySelectorAll("details").forEach((d, i) => { if (was[i]?.open) d.open = true; });
      S.nodes.set(m.id, hit = { sig, node });
    }
    out.push(hit.node);
  });
  $("#roster").replaceChildren(...g.members.map(agent).filter(Boolean).map(a => el("div", { className: "who-chip", title: `${PROVIDERS[a.provider]} · ${a.intro || "还没写简介"}`, onclick: () => openDrawer(g.id) },
    avatar(a), el("div", {}, el("div", {}, a.name, tag(roleOf(g, a))), el("small", {}, modelOf(a))))),
    ...g.links.map(x => el("div", { className: "who-chip", title: x.path, onclick: spaceDialog },
      el("div", { className: "avatar folder" }, icon(FOLDER)), el("div", {}, el("div", {}, x.name), el("small", {}, x.edit && g.mode === "edit" ? "对接 · 可改" : "对接 · 只读")))));
  $("#roster").hidden = !g.members.length;
  view.replaceChildren(...out);
  view.dataset.gid = g.id;
  stick();
  const first = agent(g.members[0]);
  $("#input").placeholder = g.plan ? "回复“同意”开工，或直接说要改哪里" : first ? `不 @ 任何人时，由 ${first.name} 回复` : "群里还没有成员";
  renderPending();
}

// ---------- 输入区：图片、工作区附件、@ ----------

const pending = () => S.pending[S.gid] || (S.pending[S.gid] = { files: [] });
function updateSend() {
  const p = pending();
  $("#send").classList.toggle("ready", !!($("#input").value.trim() || p.files.length));
}
function renderPending() {
  const p = pending();
  const chip = (list, i, ...kids) => el("div", { className: "chip" }, ...kids, btn("✕", () => { list.splice(i, 1); renderPending(); }));
  $("#pending").replaceChildren(
    ...p.files.map((f, i) => chip(p.files, i, el("img", { src: "/api/file?id=" + encodeURIComponent(f.id), alt: f.name }))));
  updateSend();
}

async function addImages(files) {
  const gid = S.gid;
  if (!current()) return;
  for (const file of [...files].filter(f => f.type.startsWith("image/"))) {
    if (file.size > 10e6) { alert("图片不能超过 10 MB"); continue; }
    const url = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(file); });
    const saved = await act("upload", { id: gid, name: file.name, data: url.slice(url.indexOf(",") + 1) });
    (S.pending[gid] || (S.pending[gid] = { files: [] })).files.push(saved);
    if (gid === S.gid) renderPending();
  }
}

async function spaceDialog() {
  S.sessions = await act("sessions");
  const g = current(), canEdit = g.mode === "edit";
  const linked = new Map(g.links.map(x => [x.path, !!x.edit]));   // 路径 → 是否可改
  const custom = el("input", { placeholder: "或者直接填一个文件夹路径" });
  const chosen = () => {
    if (custom.value.trim() && !linked.has(custom.value.trim())) linked.set(custom.value.trim(), false);
    return [...linked].map(([path, edit]) => ({ path, edit }));
  };
  const save = () => act("links", { id: g.id, links: chosen() });
  const switchTo = async dir => {
    if (!dir.trim()) return;
    const risk = canEdit ? "\n这个群是“可改文件”，成员将可以直接修改那个文件夹里的文件。" : "";
    if (!confirm(`把本群的主工作区换成「${base(dir.trim())}」？聊天记录保留。${risk}`)) return;
    custom.value = "";
    await save();
    await act("switch_dir", { id: g.id, dir: dir.trim() });
    $("#dialog").close();
    closeDrawer();
    poll(true);
  };
  // 主工作区排第一，接着是已对接的、本群用过的，最后是本机其他工作区
  const paths = [...new Set([g.dir, ...linked.keys(), ...g.recent, ...spaceMap().keys()])];
  const list = el("div", { className: "picker" }, ...paths.map(c => {
    const here = c === g.dir;
    const write = el("input", { type: "checkbox", checked: !!linked.get(c), onchange: () => linked.set(c, write.checked) });
    const writeBox = el("label", { className: "writable", hidden: here || !canEdit || !linked.has(c), title: "允许成员修改这个文件夹" }, write, "可改");
    const box = el("input", { type: "checkbox", checked: here || linked.has(c), disabled: here, onchange: () => {
      if (box.checked) linked.set(c, write.checked); else linked.delete(c);
      writeBox.hidden = !canEdit || !box.checked;
    } });
    return el("div", { className: "space", title: c },
      el("label", {}, box, el("span", {}, base(c)), tag(here ? "主工作区" : g.links.some(x => x.path === c) ? "已对接" : ""), el("small", {}, c)),
      writeBox, here ? null : btn("设为主区", () => switchTo(c)));
  }));
  const typed = el("div", { className: "keyrow" }, custom, btn("设为主区", () => switchTo(custom.value)));
  dialog("对接工作区", [el("small", {}, `勾上的文件夹会一直对接在本群，所有成员随时能读${canEdit ? "，再勾“可改”才能修改" : ""}。主工作区是成员默认干活的地方。`),
    el("label", {}, "选择"), list, typed], async () => { await save(); await poll(true); if (!$("#drawer").hidden) openDrawer(g.id); });
}

function atChoices() {
  const g = current(), input = $("#input");
  const found = input.value.slice(0, input.selectionStart).match(/@([^\s@]{0,16})$/);
  if (!g || !found) return null;
  const q = found[1].toLowerCase();
  const list = g.members.map(agent).filter(a => a && a.name.toLowerCase().includes(q));
  if (g.members.length > 1 && "所有人".includes(q)) list.push({ name: "所有人", avatar: "@", intro: "" });
  return list.length ? { list, start: input.selectionStart - found[0].length } : null;
}
function renderAt() {
  const c = atChoices(), menu = $("#atmenu");
  menu.hidden = !c;
  if (!c) return;
  S.at = Math.min(S.at, c.list.length - 1);
  menu.replaceChildren(...c.list.map((a, i) => el("div", { className: i === S.at ? "on" : "", onmousedown: e => { e.preventDefault(); pickAt(i); } }, avatar(a), el("span", {}, a.name), a.provider ? el("small", {}, [roleOf(current(), a), modelOf(a)].filter(Boolean).join(" · ")) : null)));
}
function pickAt(i) {
  const c = atChoices(), input = $("#input");
  if (!c) return;
  input.setRangeText(`@${c.list[i].name} `, c.start, input.selectionStart, "end");
  $("#atmenu").hidden = true;
  input.focus();
  updateSend();
}

async function sendMessage() {
  const input = $("#input"), gid = S.gid, text = input.value.trim(), p = pending();
  if (!current() || !(text || p.files.length)) return;
  input.value = "";
  delete S.pending[gid];
  renderPending();
  await act("send", { id: gid, text, files: p.files }).catch(() => { S.pending[gid] = p; input.value = text; renderPending(); });
  atBottom = true;
  await poll(true);
  $("#view").scrollTop = $("#view").scrollHeight;
}

// ---------- 群聊信息抽屉 ----------

function closeDrawer() { $("#drawer").hidden = true; }
function openDrawer(gid) {
  const g = S.groups.find(x => x.id === gid), d = $("#drawer");
  if (!g) return closeDrawer();
  const update = changes => act("update", { id: g.id, ...changes }).finally(() => poll(true).then(() => openDrawer(g.id)));
  const name = el("input", { value: g.name, onchange: () => update({ name: name.value }) });
  const mode = el("select", { onchange: () => update({ mode: mode.value }) }, el("option", { value: "read" }, "只读"), el("option", { value: "edit" }, "可改文件"));
  mode.value = g.mode;
  const pin = el("input", { type: "checkbox", className: "switch", checked: g.pinned, onchange: () => act("pin", { id: g.id, pinned: pin.checked }).then(() => poll(true)) });
  const members = g.members.map(agent).filter(Boolean).map(a => {
    const role = el("input", { value: g.roles?.[a.id] || "", placeholder: a.role ? `本群身份（默认：${a.role}）` : "本群身份，如：主笔",
      maxLength: 12, onchange: () => act("role", { id: g.id, member: a.id, role: role.value }).then(() => poll(true)) });
    const face = avatar(a);
    face.title = "点击查看资料";
    face.onclick = () => { closeDrawer(); S.contact = a.id; switchTab("contacts"); };
    return el("div", { className: "member" }, face, el("div", {}, el("div", {}, a.name), el("small", {}, `${PROVIDERS[a.provider]} · ${modelOf(a)}`), role));
  });
  const add = btn("＋ 添加或移出成员", () => memberDialog(g), "wide");
  const tidy = el("select", { onchange: () => update({ compact: tidy.value }) },
    ...[["short", "勤（约 1 万字）"], ["normal", "标准（约 3 万字）"], ["long", "少（约 8 万字）"], ["off", "关闭"]].map(([v, t]) => el("option", { value: v }, t)));
  tidy.value = g.compact;
  d.replaceChildren(
    el("div", { className: "members" }, ...members, add),
    el("div", { className: "field" }, "群聊名称", name),
    el("div", { className: "field" }, "工作区", el("small", {}, g.dir), el("small", {}, g.links.length ? "另对接：" + g.links.map(x => x.name).join("、") : "还没对接其他工作区"), btn("管理工作区", spaceDialog, "wide")),
    el("div", { className: "field" }, "权限", mode),
    el("label", { className: "field toggle" }, "置顶聊天", pin),
    el("div", { className: "field" }, "自动整理上下文", tidy, el("small", {}, "较早的消息压成摘要，省额度；聊天记录不删。"),
      btn("现在整理", () => act("compact", { id: g.id }).then(() => { closeDrawer(); poll(true); }), "wide")),
    btn("删除聊天", () => removeGroup(g), "danger"));
  d.hidden = false;
}
async function removeGroup(g) {
  if (!confirm(`删除「${g.name}」的聊天记录？工作区文件夹和原来的历史对话不受影响。`)) return;
  await act("delete", { id: g.id });
  closeDrawer();
  if (S.gid === g.id) S.gid = 0;
  poll(true);
}

// ---------- 对话框 ----------

function dialog(title, content, ok, extra) {
  const d = $("#dialog");
  d.replaceChildren(el("h2", {}, title), ...content.filter(Boolean), el("div", { className: "row" }, extra || null,
    btn("取消", () => d.close()), btn("确定", async () => { await ok(); d.close(); }, "primary")));
  d.showModal();
}

function memberPicker(selected) {
  const boxes = [];
  const rows = el("div", { className: "picker" });
  const addRow = (a, checked) => {
    const box = el("input", { type: "checkbox", value: a.id, checked });
    boxes.push(box);
    rows.append(el("label", {}, box, avatar(a), el("span", {}, a.name), tag(a.role), el("small", {}, `${PROVIDERS[a.provider]} · ${modelOf(a)}`)));
  };
  S.agents.forEach(a => addRow(a, selected.includes(a.id)));
  let touched = false;
  rows.onchange = () => { touched = true; };
  const preset = on => { if (!touched) boxes.forEach(b => { b.checked = on && selected.includes(b.value); }); };

  const hint = el("small", {}, "没有想要的成员？", btn("去通讯录新建", () => { $("#dialog").close(); switchTab("contacts"); }, "link"));
  const node = el("div", {}, rows, hint);
  // 原有顺序在前（第一个是默认回复者），新加的排在后面
  const value = () => { const on = boxes.filter(b => b.checked).map(b => b.value); return [...selected.filter(x => on.includes(x)), ...on.filter(x => !selected.includes(x))]; };
  return { node, value, preset };
}
function memberDialog(g) {
  const picker = memberPicker(g.members);
  dialog("增减成员", [picker.node], async () => { await act("update", { id: g.id, members: picker.value() }); await poll(true); openDrawer(g.id); });
}

function newGroupDialog(dir) {
  const name = el("input", { value: dir ? base(dir) : "", placeholder: "不填则用文件夹名" });
  const path = el("input", { value: dir || "", placeholder: "/Users/…/项目文件夹" });
  path.setAttribute("list", "dirs");
  const dirs = el("datalist", { id: "dirs" }, ...[...spaceMap().keys()].map(c => el("option", { value: c })));
  const picker = memberPicker(S.agents.filter(a => ["claude", "codex"].includes(a.id)).map(a => a.id));
  const mode = el("select", {}, el("option", { value: "read" }, "只读：只讨论和看文件（推荐）"), el("option", { value: "edit" }, "可改文件：成员可直接修改这个文件夹"));
  const task = el("textarea", { rows: 4, placeholder: "写下要做什么，AI 会拆分任务、排好团队，方案发在群里等你同意。不填就自己拉人。" });
  const members = el("label", {}, "成员");
  task.oninput = () => {
    const auto = !!task.value.trim();
    members.textContent = auto ? "成员（不用选；勾上的人一定会进团队）" : "成员";
    picker.preset(!auto);
  };
  dialog("发起群聊", [el("label", {}, "任务（自动组队，可选）"), task, members, picker.node, el("label", {}, "群名"), name, el("label", {}, "工作区文件夹"), path, dirs, el("label", {}, "权限"), mode], async () => {
    const r = await act("create", { name: name.value, dir: path.value, mode: mode.value, members: picker.value(), task: task.value });
    await switchTab("chats");
    openGroup(r.id);
  });
}

async function agentDialog(a, preset = "claude") {
  const [models, soulData] = await Promise.all([act("models"), a ? act("soul?id=" + encodeURIComponent(a.id)) : { soul: "" }]);
  S.models = models;
  const name = el("input", { value: a?.name || "", placeholder: "例如：审稿人" });
  const face = el("input", { value: a?.avatar || "", placeholder: "留空用名字首字，可填 emoji" });
  const colors = [["", "按后端默认"], ["#07c160", "绿"], ["#576b95", "蓝灰"], ["#fa9d3b", "橙"], ["#8e5bd9", "紫"], ["#e75e8d", "粉"], ["#12a5a5", "青"]];
  const color = el("select", {}, ...colors.map(([v, t]) => el("option", { value: v }, t)));
  color.value = a?.color || "";
  const provider = el("select", { disabled: !!a }, ...Object.entries(PROVIDERS).map(([v, t]) => el("option", { value: v }, t)));
  provider.value = a?.provider || preset;
  const effort = el("select");
  effort.append(...EFFORTS.map(([v, t]) => el("option", { value: v }, t)));
  effort.value = a?.effort || "";
  const mf = modelField(provider, a?.model, effort);
  const role = el("input", { value: a?.role || "", maxLength: 12, placeholder: "如：主笔、审查、查资料（群里显示）" });
  // new-password + 先只读：避免浏览器把保存的登录密码自动填进来
  const key = el("input", { type: "password", name: "member-api-key", autocomplete: "new-password", readOnly: true, placeholder: a?.has_key ? "已保存，留空不改" : "留空 = 用本机已有的登录或配置" });
  key.onfocus = () => { key.readOnly = false; };
  const show = btn("显示", () => { key.type = key.type === "password" ? "text" : "password"; show.textContent = key.type === "password" ? "显示" : "隐藏"; });
  const saved = a?.has_key ? el("small", {}, `已保存的 Key：${a.key_hint}。想核对，请和服务商后台里的 Key 对比结尾和位数。`) : null;
  const base = el("input", { value: a?.base_url || "", placeholder: "接口地址（可选）" });
  const clear = el("input", { type: "checkbox" });
  const hints = {
    claude: "填 Anthropic API Key（sk-ant-…）即可；用中转或网关时再填接口地址。留空 = 用本机 Claude Code 的登录。",
    codex: "填 OpenAI 兼容的 API Key；接口地址留空 = https://api.openai.com/v1。留空 = 用本机 Codex 的配置。",
    deepseek: "填 DeepSeek API Key，接口地址留空即可。留空 = 用通用 key；没填通用 key 就沿用另一个 DeepSeek 成员的。",
  };
  const hint = el("small", {}, hints[provider.value]);
  provider.addEventListener("change", () => { hint.textContent = hints[provider.value]; });
  const result = el("div", { className: "testresult" });
  const test = btn("测试连接", async () => {
    result.textContent = "测试中…（最多 2 分钟，会真的发一条很短的消息）";
    try {
      const r = await api("agent_test", { id: a?.id, provider: provider.value, model: mf.value(), api_key: key.value, base_url: base.value });
      result.textContent = r.ok ? `✅ 连接成功${r.model ? "，模型 " + pretty(r.model) : ""}，回复：${r.text}` : "❌ " + r.error;
    } catch (e) { result.textContent = "❌ " + e.message; }
  });
  const intro = el("input", { value: a?.intro || "", placeholder: "一句话：擅长什么。群里其他成员看得到" });
  const soul = el("textarea", { rows: 9, value: soulData.soul, placeholder: "# 性格\n# 做事方式\n# 专长和边界\n\n例如：你是严格的审稿人，先指出最大的问题，结论要给出依据。" });
  const two = (l1, a1, l2, a2) => el("div", { className: "two" }, el("div", {}, el("label", {}, l1), a1), el("div", {}, el("label", {}, l2), a2));
  const remove = a && btn("删除成员", async () => {
    if (!confirm(`删除「${a.name}」？它会退出所有群，聊天记录保留。`)) return;
    await act("agent_delete", { id: a.id });
    $("#dialog").close();
    S.contact = null;
    poll(true);
  }, "left");
  dialog(a ? "编辑资料" : "新建成员", [
    two("名字（群里用它 @）", name, "后端", provider), two("模型", mf.node, "思考强度", effort),
    two("头像文字", face, "头像颜色", color), el("label", {}, "身份定位"), role, el("label", {}, "简介"), intro,
    el("label", {}, "API 配置"), hint, two("API Key", el("div", { className: "keyrow" }, key, show), "接口地址", base), saved,
    el("div", { className: "row-inline" }, test, a?.has_key ? el("label", { className: "inline" }, clear, " 清除已保存的 Key") : null), result,
    el("label", {}, "Soul 文件"), soul, soulData.path ? el("small", {}, soulData.path) : null,
  ], async () => {
    const r = await act("agent_save", { id: a?.id, name: name.value, provider: provider.value, model: mf.value(), effort: effort.value, avatar: face.value, color: color.value, intro: intro.value, role: role.value, soul: soul.value,
      api_key: key.value, base_url: base.value, clear_key: clear.checked });
    S.contact = r.id;
    await poll(true);
    render();
  }, remove);
}

function forwardDialog(m) {
  const others = S.groups.filter(g => g.id !== S.gid);
  if (!others.length) return alert("还没有别的群聊可以转发。");
  const to = el("select", {}, ...others.map(g => el("option", { value: g.id }, g.name)));
  const note = el("textarea", { rows: 2, placeholder: "附言（可以在这里 @ 某个成员）" });
  const from = S.gid;
  dialog("转发给", [el("label", {}, "群聊"), to, el("label", {}, "附言"), note], async () => {
    await act("forward", { id: Number(to.value), from, msg: m.id, note: note.value });
    openGroup(Number(to.value));
  });
}

// ---------- 通讯录、工作区、设置 ----------

async function renderContact() {
  $("#composer").hidden = true;
  $("#view").dataset.gid = "";
  const a = agent(S.contact);
  header("通讯录");
  if (!a) return $("#view").replaceChildren(el("div", { className: "empty" }, "在左边选一个成员，或点 ＋ 新建。同一个 AI 可以建多个成员，各用不同模型。"));
  const data = await act("soul?id=" + encodeURIComponent(a.id));
  if (S.tab !== "contacts" || S.contact !== a.id) return;
  const field = (label, value) => el("div", { className: "field" }, el("small", {}, label), value);
  $("#view").replaceChildren(el("div", { className: "card" },
    el("div", { className: "profile" }, avatar(a, "big"), el("div", {}, el("h2", {}, a.name), el("small", {}, PROVIDERS[a.provider]))),
    field("身份定位", a.role || "还没写"),
    field("模型", `${modelOf(a)}${a.model ? "" : "（默认）"} · 思考强度 ${EFFORTS.find(e => e[0] === a.effort)?.[1] || "默认"}`),
    field("简介", a.intro || "还没写"),
    field("API", a.has_key ? `自己的 Key ${a.key_hint}${a.base_url ? " · " + a.base_url : ""}` : "跟随本机设置"),
    field("Soul 文件", el("div", { className: "soul" }, data.soul || "还没写")),
    el("div", { className: "row" }, btn("编辑资料", () => agentDialog(a), "primary"),
      btn(`＋ 再建一个 ${PROVIDERS[a.provider]} 成员`, () => agentDialog(null, a.provider)))));
}

const importSession = s => act("import", { sid: s.sid }).then(async r => { await switchTab("chats"); openGroup(r.id); });

function renderSpaces() {
  $("#composer").hidden = true;
  $("#view").dataset.gid = "";
  const list = S.sessions.filter(s => s.cwd === S.space);
  if (!list.length) {
    header("工作区", "来自本机 Claude Code 和 Codex 的历史记录");
    return $("#view").replaceChildren(el("div", { className: "empty" }, "在左边选一个工作区。"));
  }
  header(base(S.space), S.space, btn("用这个文件夹建群", () => newGroupDialog(S.space), "primary"));
  $("#view").replaceChildren(...list.map(s => el("div", { className: "card" },
    el("div", {}, s.title), el("small", {}, `${PROVIDERS[s.agent]} · ${new Date(s.time * 1000).toLocaleString("zh-CN")}`),
    el("div", { className: "row" }, btn("查看", () => showSession(s)), btn("带进群聊继续", () => importSession(s))))));
  $("#view").scrollTop = 0;
}

async function showSession(s) {
  const msgs = await act("session?sid=" + encodeURIComponent(s.sid));
  header(s.title, `${PROVIDERS[s.agent]} · 最近 ${msgs.length} 条 · ${s.cwd}`, btn("返回", renderSpaces), btn("带进群聊继续", () => importSession(s), "primary"));
  $("#view").replaceChildren(...msgs.map(m => bubble({ ...m, name: PROVIDERS[m.from] }, false)));
  $("#view").scrollTop = $("#view").scrollHeight;
}

async function renderSettings() {
  $("#composer").hidden = true;
  $("#view").dataset.gid = "";
  header("设置");
  const status = await act("status");
  const key = el("input", { type: "password", name: "shared-api-key", placeholder: "sk-…", autocomplete: "new-password", readOnly: true });
  key.onfocus = () => { key.readOnly = false; };
  $("#view").replaceChildren(
    ...Object.entries(status).map(([id, a]) => el("div", { className: "card" },
      el("div", {}, `${a.ready ? "✅" : "⚠️"} ${PROVIDERS[id]}`), el("small", {}, a.note),
      id === "deepseek" ? el("div", {}, el("small", {}, "这是通用 key：成员没填自己的 Key 时用它。任意一个 DeepSeek 成员填过 Key 的话，这里可以不填。")) : null,
      a.provider ? el("div", {}, el("small", {}, `Codex 目前经由 ${a.provider}，发给它的内容会经过这个服务。`)) : null,
      id === "deepseek" ? el("div", { className: "row" }, key,
        btn("保存", () => act("settings", { deepseek_key: key.value }).then(renderSettings), "primary"),
        btn("删除 key", () => act("settings", { clear: true }).then(renderSettings))) : null)),
    el("div", { className: "card" }, el("small", {}, "DeepSeek 的 key 只保存在本机 agent-chat/data 里。DeepSeek 参与的群里，聊天内容和它读到的文件会发给 DeepSeek。")));
}

// ---------- 切换和刷新 ----------

function render() {
  renderList();
  if (S.tab !== "chats" || !current()) $("#roster").hidden = true;
  if (S.tab === "chats") renderChat();
  else if (S.tab === "contacts") renderContact();
  else if (S.tab === "spaces") renderSpaces();
}

async function switchTab(tab) {
  S.tab = tab;
  closeDrawer();
  $("#roster").hidden = true;
  document.querySelectorAll("#rail button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  render();
  if (tab === "settings") await renderSettings();
  if (tab === "spaces") { S.sessions = await act("sessions"); render(); }
}

function openGroup(id) {
  if (S.tab !== "chats") switchTab("chats");
  S.drafts[S.gid] = $("#input").value;
  S.gid = id;
  localStorage.gid = id;
  S.messages = [];
  S.nodes.clear();
  $("#view").dataset.gid = "";
  $("#input").value = S.drafts[id] || "";
  closeDrawer();
  poll(true);
}

async function poll(force) {
  const gid = S.gid;
  const data = await api("state?g=" + gid);
  if (gid !== S.gid) return;
  S.groups = data.groups;
  S.messages = data.messages;
  S.agents = data.agents;
  S.defaults = data.defaults;
  const g = current();
  if (g && S.tab === "chats") { S.seen[g.id] = g.count; localStorage.seen = JSON.stringify(S.seen); }
  const stamp = `${data.version}:${gid}`;
  if (force === true || stamp !== S.stamp) {
    S.stamp = stamp;
    if (S.tab === "chats" || force === true) render(); else renderList();
  }
}

document.querySelectorAll("#rail button").forEach(b => b.onclick = () => switchTab(b.dataset.tab));
$("#new").onclick = () => S.tab === "contacts" ? agentDialog(null) : newGroupDialog();
$("#search").oninput = renderList;
$("#send").onclick = sendMessage;
$("#t-image").onclick = () => $("#file").click();
$("#file").onchange = e => { addImages(e.target.files).finally(() => { e.target.value = ""; }); };
$("#t-space").onclick = spaceDialog;
$("#t-at").onclick = () => { const i = $("#input"); i.focus(); i.setRangeText("@", i.selectionStart, i.selectionEnd, "end"); S.at = 0; renderAt(); };
$("#t-emoji").onclick = () => { $("#emoji").hidden = !$("#emoji").hidden; };
$("#emoji").append(...EMOJI.map(x => btn(x, () => { const i = $("#input"); i.setRangeText(x, i.selectionStart, i.selectionEnd, "end"); $("#emoji").hidden = true; i.focus(); updateSend(); })));
$("#lightbox").onclick = () => { $("#lightbox").hidden = true; };
document.addEventListener("click", e => {
  if (!e.target.closest("#menu")) $("#menu").hidden = true;
  if (!e.target.closest("#emoji, #t-emoji")) $("#emoji").hidden = true;
});
$("#input").oninput = () => { S.at = 0; renderAt(); updateSend(); };
$("#input").onblur = () => { $("#atmenu").hidden = true; };
$("#input").onpaste = e => { if (e.clipboardData.files.length) { e.preventDefault(); addImages(e.clipboardData.files); } };
document.querySelector("main").ondragover = e => e.preventDefault();
document.querySelector("main").ondrop = e => { e.preventDefault(); if (S.tab === "chats") addImages(e.dataTransfer.files); };
$("#input").onkeydown = e => {
  // 中文输入法选字时的回车不发送
  if (e.isComposing || e.keyCode === 229) return;
  const c = !$("#atmenu").hidden && atChoices();
  if (c && ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) {
    e.preventDefault();
    if (e.key === "Escape") $("#atmenu").hidden = true;
    else if (e.key.startsWith("Arrow")) { S.at = (S.at + (e.key === "ArrowDown" ? 1 : c.list.length - 1)) % c.list.length; renderAt(); }
    else pickAt(S.at);
  } else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
};
(async () => {
  await poll(true);
  S.models = await api("models");
  S.sessions = await api("sessions");
  (function loop() {
    setTimeout(() => poll().catch(() => {}).finally(loop), current()?.busy ? 800 : 2500);
  })();
})();
