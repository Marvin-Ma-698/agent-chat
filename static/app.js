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
// 成员在某个群里的样子：有本群称呼就用本群的名字和头像
const face = (g, id) => {
  const a = agent(id), nick = g?.nicks?.[id];
  return a && nick ? { ...a, ...nick, original: a.name } : a;
};
const nameOf = m => m.from === "me" ? "我" : (S.tab !== "spaces" && face(current(), m.from)?.name) || m.name || agent(m.from)?.name;
const isChat = () => S.tab === "chats" || S.tab === "dms";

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
  return el("div", { className: `grid ${list.length === 1 ? "n1" : list.length > 4 ? "n9" : ""}` }, ...list.map(id => avatar(face(g, id))));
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
// 只认常见的几种排版：代码、加粗、标题、表格。全部用 DOM 节点拼，消息里的内容不会被当成网页代码
function inline(box, text) {
  text.split(/(`[^`\n]+`|\*\*(?:(?!\*\*)[^\n])+\*\*)/).forEach((s, i) => {
    if (i % 2 === 0) return box.append(s);
    if (s[0] === "`") return box.append(el("code", {}, s.slice(1, -1)));
    const bold = el("strong");
    inline(bold, s.slice(2, -2));
    box.append(bold);
  });
}
const cells = line => line.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
const isRow = line => /^\s*\|.*\|\s*$/.test(line || "");
const isRule = line => isRow(line) && cells(line).every(c => /^:?-+:?$/.test(c));
function blocks(box, text) {
  const lines = text.split("\n");
  let plain = [];
  const flush = () => { if (plain.length) inline(box, plain.join("\n")); plain = []; };
  for (let i = 0; i < lines.length; i++) {
    const heading = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (isRow(lines[i]) && isRule(lines[i + 1])) {
      flush();
      const row = (line, tag) => el("tr", {}, ...cells(line).map(c => { const td = el(tag); inline(td, c); return td; }));
      const table = el("table", {}, row(lines[i], "th"));
      for (i += 2; isRow(lines[i]); i++) table.append(row(lines[i], "td"));
      i--;
      box.append(el("div", { className: "table" }, table));
    } else if (heading) {
      flush();
      const title = el("div", { className: "heading" });
      inline(title, heading[1]);
      box.append(title);
    } else plain.push(lines[i]);
  }
  flush();
}
function rich(text) {
  const box = el("div", { className: "bubble" });
  text.split(/```[^\n]*\n?/).forEach((part, i) => {
    if (i % 2) return box.append(el("pre", {}, el("code", {}, part.replace(/\n$/, ""))));
    blocks(box, part);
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

const dmUnread = g => g.boss ? Math.max(0, g.dm_count - (S.seen["dm" + g.id] || 0)) : 0;
const spacesOf = g => [base(g.dir), ...g.links.map(x => x.name)].join("、");
function renderDmBadge() {
  const n = S.groups.reduce((sum, g) => sum + (S.tab === "dms" && g.id === S.gid ? 0 : dmUnread(g)), 0);
  $("#dm-badge").hidden = !n;
  $("#dm-badge").textContent = n > 99 ? "99+" : n;
}

function renderList() {
  const items = $("#items"), q = $("#search").value.trim().toLowerCase();
  const match = (...t) => !q || t.join(" ").toLowerCase().includes(q);
  const row = (props, pic, title, sub, time) => el("div", props, pic, el("div", { className: "txt" },
    el("div", { className: "line" }, el("span", {}, title), time ? el("time", {}, time) : null),
    el("div", { className: "line" }, el("small", {}, sub))));
  items.replaceChildren();
  $("#new").hidden = !["chats", "contacts"].includes(S.tab);
  renderDmBadge();
  if (isChat()) {
    const dm = S.tab === "dms";
    const list = S.groups.filter(g => !dm || g.boss);
    const time = g => dm ? g.dm_ts || g.updated : g.updated;
    list.sort((a, b) => b.pinned - a.pinned || (dm ? !!b.dm_ts - !!a.dm_ts : 0) || time(b) - time(a)).forEach(g => {
      const boss = face(g, g.boss), on = g.id === S.gid;
      const title = g.name;
      if (!match(title, g.dir, spacesOf(g), dm ? g.dm_last : g.last)) return;
      const unread = on ? 0 : dm ? dmUnread(g) : Math.max(0, g.count - (S.seen[g.id] || 0));
      const pic = dm ? avatar(boss || { name: "管", avatar: "管" }) : groupAvatar(g);
      // 开了私聊汇报的群不再弹红色数字，有新消息只点一个小灰点
      if (unread) pic.append(!dm && g.report ? el("span", { className: "quiet" }) : el("span", { className: "badge" }, unread > 99 ? "99+" : String(unread)));
      const now = g.now, mine = now && dm === ["dm", "report"].includes(now.kind);
      const sub = mine ? (now.kind === "plan" ? "正在排方案…" : now.kind === "compact" ? "正在整理…" : now.kind === "report" ? "正在写汇报…"
        : dm ? "正在输入…" : `${face(g, now.aid)?.name || "成员"} 运行中…`) : (dm ? g.dm_last || "还没有汇报" : g.last).replace(/\*\*|`|^#+ /g, "");
      const node = row({
        className: "item" + (g.pinned ? " pinned" : "") + (on ? " on" : ""), onclick: () => openGroup(g.id, dm),
        oncontextmenu: e => popup(e, [
          [g.pinned ? "取消置顶" : "置顶聊天", () => act("pin", { id: g.id, pinned: !g.pinned }).then(() => poll(true))],
          ["群聊信息", () => { openGroup(g.id); openDrawer(g.id); }],
          ["删除聊天", () => removeGroup(g)],
        ]),
      }, pic, title, sub, dm && !g.dm_ts ? "" : shortTime(time(g)));
      items.append(node);
    });
    if (dm && !list.length) items.append(el("div", { className: "section" }, "还没有管理员。在群里点“⚡ 自动分工”组队后会出现在这里。"));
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
      x.label ? el("small", {}, `本群称呼：${x.label}${x.manager ? "总管" : "专员"}`) : null,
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

const isAudio = f => f.id.endsWith(".wav");
const span = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// 播放语音：用 Web Audio，一次只放一条
let playing = null, audioCtx = null;
async function playVoice(button, id) {
  const same = playing?.button === button;
  if (playing) { playing.source.onended = null; playing.source.stop(); playing.button.classList.remove("on"); playing = null; }
  if (same) return;
  audioCtx = audioCtx || new AudioContext();
  await audioCtx.resume();
  const data = await (await fetch("/api/file?id=" + encodeURIComponent(id))).arrayBuffer();
  const source = audioCtx.createBufferSource();
  source.buffer = await audioCtx.decodeAudioData(data);
  source.connect(audioCtx.destination);
  source.onended = () => { button.classList.remove("on"); playing = null; };
  button.classList.add("on");
  playing = { button, source };
  source.start();
}
function voiceBar(f) {
  const node = btn("", () => playVoice(node, f.id), "voice");
  node.style.width = `${Math.min(240, 80 + (f.secs || 1) * 5)}px`;
  node.append(el("span", {}, "▶"), el("span", {}, span(f.secs || 1)));
  return node;
}

function bubble(m, live) {
  if (m.from === "system" && m.plan) return el("div", { className: "system" }, m.text, planCard(m));
  if (m.from === "system") return el("div", { className: "system" }, m.text,
    m.summary ? el("details", {}, el("summary", {}, "查看摘要"), el("div", { className: "digest" }, m.summary)) : null);
  const mine = m.from === "me";
  const who = !mine && S.tab !== "spaces" && face(current(), m.from);
  const used = m.model ? pretty(m.model) : "";   // 只标回复时实际记录到的模型
  const body = el("div", { className: "body" }, mine ? null : el("div", { className: "who" },
    el("small", {}, nameOf(m)), tag(who && live ? roleOf(current(), who) : ""), used ? el("small", { className: "model" }, used) : null,
    m.status === "run" ? el("small", { className: "model" }, "已用 ", ticking(m.ts)) : m.secs ? el("small", { className: "model" }, "用时 " + span(m.secs)) : null));
  if (m.steps?.length) body.append(el("details", {}, el("summary", {}, `做了 ${m.steps.length} 步操作`), ...m.steps.map(s => el("div", {}, s))));
  const voices = (m.files || []).filter(isAudio);
  voices.forEach(f => body.append(voiceBar(f)));
  if (m.text) {
    const said = rich(m.text);
    if (voices.length) said.classList.add("transcript");
    body.append(said);
  } else if (m.status === "run") body.append(el("div", { className: "bubble typing" }, "正在输入…"));
  (m.files || []).filter(f => !isAudio(f)).forEach(f => {
    const src = "/api/file?id=" + encodeURIComponent(f.id);
    body.append(el("img", { className: "photo", src, alt: f.name, onclick: () => { $("#lightbox img").src = src; $("#lightbox").hidden = false; }, onload: stick }));
  });
  (m.refs || []).forEach(r => body.append(workspaceCard(r)));
  const node = el("div", { className: `msg ${mine ? "me" : ""} ${m.status === "error" ? "error" : ""}` }, avatar(mine ? "me" : who || m.from), body);
  if (live && m.status !== "run") body.oncontextmenu = e => popup(e, [
    ["复制", () => navigator.clipboard.writeText(getSelection().toString() || m.text)],
    ["转发…", () => forwardDialog(m)],
    ["引用", () => { const i = $("#input"); i.value += `「${nameOf(m)}：${m.text.replace(/[@\n]/g, " ").slice(0, 60)}」\n`; i.focus(); updateSend(); }],
  ]);
  return node;
}

const clock = since => {
  const n = Math.max(0, Math.floor(Date.now() / 1000 - since));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
};
const WORK = { chat: "运行中", dm: "回私聊", report: "写汇报", plan: "排方案", compact: "整理中" };
// 每秒自己走的计时
const ticking = since => {
  const node = el("b", { className: "since" }, clock(since));
  node.dataset.since = since;
  return node;
};

// 顶部状态栏里一个成员的那行字：运行中 / 排队 / 出错 / 空闲
function memberStatus(g, a) {
  const line = (cls, ...kids) => el("small", { className: "status " + cls }, el("i", {}), ...kids);
  const now = g.now, took = g.took[a.id];
  if (now && now.aid === a.id) return line("run", WORK[now.kind] + " ", ticking(now.since), now.step ? " · " + now.step.replace(/\/\S+\//g, "") : "");
  if (g.queue.includes(a.id)) return line("wait", "排队中 · " + modelOf(a));
  if (g.failed.includes(a.id)) return line("bad", "上次出错" + (took ? " · 用时 " + span(took) : ""));
  return line("idle", "空闲 · " + (took ? "上次 " + span(took) : modelOf(a)));
}

// 工作区一行：主工作区排第一，后面是对接的
function spaceRow(g) {
  const chip = (name, path, edit, main) => el("div", { className: "space-chip", title: path, onclick: spaceDialog },
    icon(FOLDER), el("span", {}, name), main ? tag("主") : null, el("small", {}, edit ? "可改" : "只读"));
  const can = g.mode === "edit";
  return el("div", { className: "row-spaces" }, el("small", {}, "工作区"), chip(base(g.dir), g.dir, can, true),
    ...g.links.map(x => chip(x.name, x.path, can && x.edit)));
}

// 私聊标题下面那一行：只显示管理员在干什么
function bossStatus(g) {
  const line = (cls, ...kids) => el("span", { className: "status " + cls }, el("i", {}), ...kids);
  const now = g.now, took = g.took[g.boss];
  if (now) return line("run", now.aid === g.boss ? WORK[now.kind] + " " : "群里运行中 ", ticking(now.since));
  if (g.queue.includes(g.boss)) return line("wait", "排队中");
  if (g.failed.includes(g.boss)) return line("bad", "上次出错");
  return line("idle", "空闲" + (took ? " · 上次 " + span(took) : ""));
}

function renderRoster(g) {
  $("#roster").hidden = false;
  if (S.dm) return $("#roster").replaceChildren(spaceRow(g));      // 私聊里不再放成员卡
  const chips = g.members.map(id => face(g, id)).filter(Boolean).map(a => el("div", {
    className: "who-chip" + (g.now?.aid === a.id ? " running" : ""), onclick: () => openDrawer(g.id),
    title: [a.original ? `通讯录名称：${a.original}` : "", `${PROVIDERS[a.provider]} · ${modelOf(a)}`, roleOf(g, a) || a.intro, g.now?.aid === a.id ? g.now.step : ""].filter(Boolean).join("\n") },
    avatar(a), el("div", {}, el("div", { className: "name" }, a.name), memberStatus(g, a))));
  if (g.now && !g.now.aid) chips.unshift(el("div", { className: "who-chip running" }, el("div", { className: "avatar" }, "…"),
    el("div", {}, el("div", { className: "name" }, g.now.kind === "plan" ? "组队规划" : "整理上下文"),
      el("small", { className: "status run" }, el("i", {}), WORK[g.now.kind] + " ", ticking(g.now.since)))));
  $("#roster").replaceChildren(el("div", { className: "row-agents" }, ...chips), spaceRow(g));
}
setInterval(() => document.querySelectorAll(".since").forEach(x => { x.textContent = clock(+x.dataset.since); }), 1000);

let atBottom = true;
function stick() { if (atBottom) $("#view").scrollTop = $("#view").scrollHeight; }

function renderChat() {
  const g = current(), view = $("#view");
  $("#composer").hidden = !g;
  if (!g) {
    header("群聊工作台");
    return view.replaceChildren(el("div", { className: "empty" }, el("img", { src: "/logo.svg", className: "brand", alt: "" }), el("br"), "点左上角的 ＋ 新建群聊，或到“工作区”里挑一个现有文件夹。"));
  }
  const stop = g.busy && btn("停止", () => act("stop", { id: g.id }).then(() => poll(true)));
  const boss = face(g, g.boss);
  if (S.dm && !boss) {
    header("私聊");
    $("#composer").hidden = true;
    $("#roster").hidden = true;
    view.dataset.gid = "";
    return view.replaceChildren(el("div", { className: "empty" }, "在左边选一个有管理员的群。"));
  }
  if (S.dm) {
    header(g.name, "", stop, btn("进群看看", () => openGroup(g.id)));
    $("#subtitle").replaceChildren(boss.name + "　", bossStatus(g));
  }
  else header(`${g.name}（${g.members.length + 1}）`, `${g.mode === "edit" ? "可改文件" : "只读"} · ${g.dir}`, stop,
    boss && btn("私聊管理员", () => openGroup(g.id, true)),
    btn("⋯", () => $("#drawer").hidden ? openDrawer(g.id) : closeDrawer(), "dots"));
  $("#composer").classList.toggle("dm", !!S.dm);
  const key = `${g.id}:${S.dm ? 1 : 0}`;
  const fresh = view.dataset.gid !== key;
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
      const node = bubble(m, !S.dm);
      const was = hit ? [...hit.node.querySelectorAll("details")] : [];
      node.querySelectorAll("details").forEach((d, i) => { if (was[i]?.open) d.open = true; });
      S.nodes.set(m.id, hit = { sig, node });
    }
    out.push(hit.node);
  });
  renderRoster(g);
  const ready = g.plan === "ready" && !S.dm;
  $("#teambar").hidden = !!S.dm;
  $("#t-team").hidden = ready;
  $("#t-team").disabled = g.busy || !!g.plan;
  $("#t-team").textContent = g.plan === "planning" ? "⚡ 正在排方案…" : "⚡ 自动分工";
  $("#t-team").title = g.busy ? "群里正忙，等它结束" : "按输入框里写的要求分工；不写就按最近的聊天分工";
  $("#t-approve").hidden = $("#t-reject").hidden = !ready;
  $("#t-approve").disabled = g.busy;
  if (!out.length && S.dm) out.push(el("div", { className: "empty" }, "管理员干完一轮会在这里汇报。也可以直接在下面问他进度、让他派活。"));
  view.replaceChildren(...out);
  view.dataset.gid = key;
  stick();
  const first = face(g, g.members[0]);
  $("#input").placeholder = S.dm ? `给 ${boss?.name || "管理员"} 发私聊` : g.plan ? "回复“同意”开工，或直接说要改哪里" : first ? `不 @ 任何人时，由 ${first.name} 回复` : "群里还没有成员";
  renderPending();
}

// ---------- 输入区：图片、工作区附件、@ ----------

const pending = () => S.pending[S.gid] || (S.pending[S.gid] = { files: [] });
function updateSend() {
  const p = pending();
  $("#send").classList.toggle("ready", !!($("#input").value.trim() || (!S.dm && p.files.length)));
}
function renderPending() {
  const p = S.dm ? { files: [] } : pending();
  const chip = (list, i, ...kids) => el("div", { className: "chip" }, ...kids, btn("✕", () => { list.splice(i, 1); renderPending(); }));
  $("#pending").replaceChildren(
    ...p.files.map((f, i) => chip(p.files, i, el("img", { src: "/api/file?id=" + encodeURIComponent(f.id), alt: f.name }))));
  updateSend();
}

async function addImages(files) {
  const gid = S.gid;
  if (!current() || S.dm) return;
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
  const list = g.members.map(id => face(g, id)).filter(a => a && (a.name + " " + (a.original || "")).toLowerCase().includes(q));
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
  if (S.dm) {
    if (!current() || !text) return;
    input.value = "";
    updateSend();
    await act("dm_send", { id: gid, text }).catch(() => { input.value = text; });
    atBottom = true;
    await poll(true);
    $("#view").scrollTop = $("#view").scrollHeight;
    return;
  }
  if (!current() || !(text || p.files.length)) return;
  input.value = "";
  delete S.pending[gid];
  renderPending();
  await act("send", { id: gid, text, files: p.files }).catch(() => { S.pending[gid] = p; input.value = text; renderPending(); });
  atBottom = true;
  await poll(true);
  $("#view").scrollTop = $("#view").scrollHeight;
}

// ---------- 语音 ----------

let rec = null;
const recShow = (text, waiting) => {
  $("#recbar").hidden = false;
  $("#rec-state").textContent = text;
  $("#rec-text").disabled = $("#rec-send").disabled = !!waiting;
};
function recEnd() {
  if (!rec) return;
  clearInterval(rec.timer);
  if (rec.recorder.state !== "inactive") rec.recorder.stop();
  rec.stream.getTracks().forEach(t => t.stop());
  rec = null;
  $("#recbar").hidden = true;
}
async function recStart() {
  if (rec || !current()) return;
  if (!navigator.mediaDevices?.getUserMedia) return alert("这个窗口拿不到麦克风。请重新运行 macapp/build.sh 更新应用。");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return alert("没拿到麦克风。请到“系统设置 → 隐私与安全性 → 麦克风”里允许“群聊工作台”。"); }
  if (rec) return stream.getTracks().forEach(t => t.stop());
  const recorder = new MediaRecorder(stream), chunks = [], started = Date.now();
  recorder.ondataavailable = e => chunks.push(e.data);
  recorder.start();
  rec = { recorder, stream, chunks, started, gid: S.gid, dm: !!S.dm };
  const tick = () => {
    const secs = Math.floor((Date.now() - started) / 1000);
    recShow("● 录音中 " + span(secs));
    if (secs >= 180) recFinish(false);
  };
  rec.timer = setInterval(tick, 500);
  tick();
}
// 录音统一转成 16kHz 单声道 WAV，识别和播放都用它
async function toWav(blob) {
  const ctx = new AudioContext(), input = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close();
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(input.duration * 16000)), 16000), source = off.createBufferSource();
  source.buffer = input;
  source.connect(off.destination);
  source.start();
  const samples = (await off.startRendering()).getChannelData(0), view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const put = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  put(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); put(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  put(36, "data"); view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  return { blob: new Blob([view], { type: "audio/wav" }), secs: Math.max(1, Math.round(input.duration)) };
}
const base64 = blob => new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result.slice(r.result.indexOf(",") + 1)); r.readAsDataURL(blob); });

async function recFinish(asVoice) {
  const job = rec;
  if (!job || job.busy) return;
  job.busy = true;
  clearInterval(job.timer);
  recShow("识别中…", true);
  try {
    await new Promise(done => { job.recorder.onstop = done; job.recorder.stop(); });
    job.stream.getTracks().forEach(t => t.stop());      // 录完就放开麦克风
    const wav = await toWav(new Blob(job.chunks, { type: job.recorder.mimeType }));
    const file = { ...await api("upload", { id: job.gid, name: "语音.wav", data: await base64(wav.blob) }), secs: wav.secs };
    const { text } = await api("transcribe", { id: job.gid, file, lang: $("#rec-lang").value, discard: !asVoice });
    if (rec !== job) return;                       // 中途点了取消或换了群
    if (!text) throw new Error("没听到说话声");
    if (asVoice) await api(job.dm ? "dm_send" : "send", { id: job.gid, text, files: [file] });
    else {
      const i = $("#input");
      i.setRangeText(text, i.selectionStart, i.selectionEnd, "end");
      i.focus();
    }
    recEnd();
    updateSend();
    atBottom = true;
    await poll(true);
    if (asVoice) $("#view").scrollTop = $("#view").scrollHeight;
  } catch (e) {
    if (rec !== job) return;
    recEnd();
    alert(e.message);
  }
}

async function autoTeam() {
  const g = current(), input = $("#input"), text = input.value.trim();
  if (!g) return;
  $("#t-team").disabled = true;
  input.value = "";
  updateSend();
  await act("team", { id: g.id, text }).catch(() => { input.value = text; updateSend(); });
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
  const members = g.members.map(id => face(g, id)).filter(Boolean).map(a => {
    const role = el("input", { value: g.roles?.[a.id] || "", placeholder: a.role ? `本群身份（默认：${a.role}）` : "本群身份，如：主笔",
      maxLength: 12, onchange: () => act("role", { id: g.id, member: a.id, role: role.value }).then(() => poll(true)) });
    const face = avatar(a);
    face.title = "点击查看资料";
    face.onclick = () => { closeDrawer(); S.contact = a.id; switchTab("contacts"); };
    return el("div", { className: "member" }, face, el("div", {}, el("div", {}, a.name), el("small", {}, `${a.original ? "通讯录：" + a.original + " · " : ""}${PROVIDERS[a.provider]} · ${modelOf(a)}`), role));
  });
  const add = btn("＋ 添加或移出成员", () => memberDialog(g), "wide");
  const tidy = el("select", { onchange: () => update({ compact: tidy.value }) },
    ...[["short", "勤（约 1 万字）"], ["normal", "标准（约 3 万字）"], ["long", "少（约 8 万字）"], ["off", "关闭"]].map(([v, t]) => el("option", { value: v }, t)));
  tidy.value = g.compact;
  const boss = el("select", { onchange: () => update({ manager: boss.value }) }, ...g.members.map(id => face(g, id)).filter(Boolean).map(a => el("option", { value: a.id }, a.name)));
  boss.prepend(el("option", { value: "" }, "不指定（没有私聊汇报）"));
  boss.value = g.boss;
  const report = el("input", { type: "checkbox", className: "switch", checked: g.report, disabled: !g.boss, onchange: () => update({ report: report.checked }) });

  d.replaceChildren(
    el("div", { className: "members" }, ...members, add),
    el("div", { className: "field" }, "管理员", boss),
    el("label", { className: "field toggle" }, "管理员私聊汇报", report),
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
  const picker = memberPicker(S.agents.filter(a => (S.preferred ? [S.preferred] : ["claude", "codex"]).includes(a.id)).map(a => a.id));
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

async function agentDialog(a, preset = S.preferred || "claude") {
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
  const preferred = el("select", { onchange: () => act("settings", { default_provider: preferred.value }).then(() => poll()) },
    ...[["", "自动（按任务挑合适的）"], ["claude", "Anthropic（Claude）"], ["codex", "OpenAI（Codex）"], ["deepseek", "DeepSeek"]].map(([v, t]) => el("option", { value: v }, t)));
  preferred.value = S.preferred || "";
  $("#view").replaceChildren(
    el("div", { className: "card" }, el("div", {}, "员工默认使用的公司"), preferred,
      el("small", {}, "以后自动分工时，新建员工只用这家的模型，排方案也用它；通讯录里已有的成员照常可以拉进群，同样合适时优先挑这家的。已经建好的员工不变。")),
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
  if (!isChat() || !current()) $("#roster").hidden = true;
  if (isChat()) renderChat();
  else if (S.tab === "contacts") renderContact();
  else if (S.tab === "spaces") renderSpaces();
}

const markRail = () => document.querySelectorAll("#rail button").forEach(b => b.classList.toggle("on", b.dataset.tab === S.tab));
const keepDraft = () => { if (isChat()) S.drafts[draftKey()] = $("#input").value; };

// 进入群聊（chats）或某个群管理员的私聊（dms）
function showChat(tab, id) {
  recEnd();
  keepDraft();
  S.tab = tab;
  S.dm = tab === "dms";
  if (id) { S.gid = id; localStorage.gid = id; }
  S.messages = [];
  S.nodes.clear();
  $("#view").dataset.gid = "";
  $("#input").value = S.drafts[draftKey()] || "";
  $("#pending").replaceChildren();
  closeDrawer();
  markRail();
  $("#roster").hidden = true;
  render();
  poll(true);
}

async function switchTab(tab) {
  if (tab === "chats") return showChat(tab);
  if (tab === "dms") {
    const waiting = S.groups.filter(dmUnread).sort((a, b) => b.dm_ts - a.dm_ts)[0];     // 先打开有新汇报的
    return showChat(tab, waiting?.id);
  }
  recEnd();
  keepDraft();
  S.tab = tab;
  closeDrawer();
  $("#roster").hidden = true;
  markRail();
  render();
  if (tab === "settings") await renderSettings();
  if (tab === "spaces") { S.sessions = await act("sessions"); render(); }
}

const openGroup = (id, dm = false) => showChat(dm ? "dms" : "chats", id);

const draftKey = () => (S.dm ? "dm" : "") + S.gid;

async function poll(force) {
  const gid = S.gid, dm = !!S.dm;
  const data = await api(`state?g=${gid}${dm ? "&dm=1" : ""}`);
  if (gid !== S.gid || dm !== !!S.dm) return;
  S.groups = data.groups;
  S.messages = data.messages;
  S.agents = data.agents;
  S.defaults = data.defaults;
  S.preferred = data.default_provider;
  const g = current();
  if (g && isChat()) { S.seen[dm ? "dm" + g.id : g.id] = dm ? g.dm_count : g.count; localStorage.seen = JSON.stringify(S.seen); }
  const stamp = `${data.version}:${gid}:${dm}`;
  if (force === true || stamp !== S.stamp) {
    S.stamp = stamp;
    if (isChat() || force === true) render(); else renderList();
  }
}

// ---------- 用量小组件 ----------

const SVG = "http://www.w3.org/2000/svg";
// 像苹果的电量小组件：圆环画“还剩多少”。外圈是 5 小时，内圈是一周
function ring(five, week, letter, cls) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 44 44");
  svg.classList.add("ring");
  const circle = (r, width, left, track) => {
    const c = document.createElementNS(SVG, "circle"), length = 2 * Math.PI * r;
    Object.entries({ cx: 22, cy: 22, r, "stroke-width": width }).forEach(([k, v]) => c.setAttribute(k, v));
    c.setAttribute("class", track ? "track" : "left " + (left <= 20 ? "low" : left <= 40 ? "mid" : "ok"));
    if (!track) c.setAttribute("stroke-dasharray", `${length * left / 100} ${length}`);
    svg.append(c);
  };
  [[19, 4, five], [13.5, 3, week]].forEach(([r, width, used]) => {
    circle(r, width, 0, true);
    if (used !== undefined && used < 100) circle(r, width, 100 - used);
  });
  return el("div", { className: "gauge " + cls }, svg, el("b", {}, letter));
}
const many = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n || 0);
const money = (value, currency) => ({ CNY: "¥", USD: "$" })[currency] !== undefined ? ({ CNY: "¥", USD: "$" })[currency] + (+value).toFixed(1) : "余" + (+value).toFixed(1);
function renderUsage(u) {
  const column = (p, letter) => {
    const d = u[p], five = d.five?.used, week = d.week?.used, lines = [];
    if (five !== undefined) lines.push(`5h ${100 - five}%`);
    if (week !== undefined) lines.push(`周 ${100 - week}%`);
    if (p === "codex" && !lines.length) lines.push(d.credits !== undefined ? money(d.credits) : "无数据");
    if (p === "deepseek") lines.push(d.balance !== undefined ? money(d.balance, d.currency) : !d.has_key ? "没填Key" : d.error ? "没查到" : "查询中");
    if (p === "claude" && !lines.length) lines.push(d.error ? "没拿到" : "读取中");
    const tip = [PROVIDERS[p], d.five ? `5 小时剩 ${100 - five}%${d.five.reset ? "，" + d.five.reset + " 重置" : ""}` : "",
      d.week ? `本周剩 ${100 - week}%${d.week.reset ? "，" + d.week.reset + " 重置" : ""}` : "",
      p === "codex" && d.credits !== undefined ? `剩余点数 ${d.credits}（你用的接口报的数，截至最近一次使用）` : "",
      p === "deepseek" && d.balance !== undefined ? `账户余额 ${d.balance} ${d.currency}` : "",
      `token：5 小时 ${many(d.tokens5)}，一周 ${many(d.tokens7)}（${p === "codex" ? "本机所有 Codex 会话" : "只算本应用"}）`,
      d.error || "", "点一下刷新"].filter(Boolean).join("\n");
    return el("div", { className: "meter", title: tip, onclick: () => loadUsage(true) },
      ring(five, week, letter, p), ...lines.map(t => el("small", {}, t)));
  };
  $("#usage").replaceChildren(column("claude", "C"), column("codex", "X"), column("deepseek", "D"));
}
let usageTimer = null;
async function loadUsage(force) {
  clearTimeout(usageTimer);
  let wait = 60000;
  try {
    const u = await api("usage" + (force ? "?force=1" : ""));
    renderUsage(u);
    if (u.loading) wait = 4000;
  } catch { /* 下次再试 */ }
  usageTimer = setTimeout(loadUsage, wait);
}
loadUsage();

document.querySelectorAll("#rail button").forEach(b => b.onclick = () => switchTab(b.dataset.tab));
$("#new").onclick = () => S.tab === "contacts" ? agentDialog(null) : newGroupDialog();
$("#search").oninput = renderList;
$("#send").onclick = sendMessage;
$("#t-mic").onclick = () => rec ? recEnd() : recStart();
$("#rec-cancel").onclick = recEnd;
$("#rec-text").onclick = () => recFinish(false);
$("#rec-send").onclick = () => recFinish(true);
$("#rec-lang").value = localStorage.lang || "zh-CN";
$("#rec-lang").onchange = e => { localStorage.lang = e.target.value; };
$("#t-team").onclick = autoTeam;
$("#t-approve").onclick = () => { $("#t-approve").disabled = true; act("plan_approve", { id: S.gid }).finally(() => poll(true)); };
$("#t-reject").onclick = () => act("plan_cancel", { id: S.gid }).then(() => poll(true));
document.addEventListener("keydown", e => { if (e.key === "Escape" && rec) recEnd(); });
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
