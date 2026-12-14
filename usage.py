"""侧边栏的用量小组件：各家 5 小时 / 一周的额度、余额和 token 数。只读本机能合法拿到的数据。"""
import glob
import json
import os
import re
import subprocess
import tempfile
import threading
import time
import urllib.request
from datetime import datetime

WEEK, FIVE_HOURS = 7 * 86400, 5 * 3600
BALANCE_URL = os.environ.get("AGENT_CHAT_BALANCE_URL", "https://api.deepseek.com/user/balance")
CACHE = {"claude": {}, "claude_at": 0, "claude_busy": False, "codex": {}, "codex_at": 0,
         "balance": {}, "balance_at": 0, "balance_busy": False}
FILES = {}              # 会话记录路径 -> ((修改时间, 大小), 解析结果)
LOCK = threading.Lock()


def parse_claude(text):
    """`claude -p /usage` 的输出。百分比是“已用”。"""
    out = {}
    for name, key in (("Current session", "five"), (r"Current week \(all models\)", "week")):
        m = re.search(name + r":\s*(\d+)% used(?:\s*·\s*resets ([^\n(]+))?", text)
        if m:
            out[key] = {"used": int(m[1]), "reset": (m[2] or "").strip()}
    return out


def refresh_claude(exe, env):
    """问一次 Claude Code 自带的 /usage。这是本地命令，不调用模型、不花额度。"""
    try:
        with tempfile.TemporaryDirectory(prefix="agent-chat-usage-") as work:
            done = subprocess.run([exe, "-p", "/usage", "--no-session-persistence", "--strict-mcp-config"], cwd=work,
                                  env=dict(env, CLAUDE_CODE_DISABLE_CLAUDE_MDS="1", CLAUDE_CODE_DISABLE_AUTO_MEMORY="1"),
                                  stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60)
        found = parse_claude(done.stdout)
        with LOCK:
            CACHE["claude"] = dict(found, at=time.time()) if found else {"error": "没拿到订阅额度（可能没有用订阅账号登录）"}
    except Exception as e:
        with LOCK:
            CACHE["claude"] = {"error": str(e)[:200]}
    finally:
        with LOCK:
            CACHE["claude_at"], CACHE["claude_busy"] = time.time(), False


def parse_rollout(path):
    """一个 Codex 会话记录里的 token 用量和最后一次的额度信息。"""
    used, limits = [], None
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if '"token_count"' not in line:
                continue
            try:
                d = json.loads(line)
                at = datetime.fromisoformat(d["timestamp"].replace("Z", "+00:00")).timestamp()
                payload = d["payload"]
            except (ValueError, KeyError, AttributeError):
                continue
            last = (payload.get("info") or {}).get("last_token_usage") or {}
            if last.get("total_tokens"):
                used.append((at, last["total_tokens"]))
            if payload.get("rate_limits"):
                limits = (at, payload["rate_limits"])
    return used, limits


def codex_usage(home):
    """从本机 Codex 的会话记录里汇总（包括在别处用的 Codex）。"""
    now, used, latest = time.time(), [], None
    for path in glob.glob(os.path.join(home, ".codex", "sessions", "*", "*", "*", "rollout-*.jsonl")):
        try:
            stat = os.stat(path)
            if now - stat.st_mtime > WEEK:
                continue
            key = (stat.st_mtime, stat.st_size)
            if FILES.get(path, (None,))[0] != key:
                FILES[path] = (key, parse_rollout(path))
        except OSError:
            continue
        rows, limits = FILES[path][1]
        used += rows
        if limits and (not latest or limits[0] > latest[0]):
            latest = limits
    out = {"tokens5": sum(n for at, n in used if now - at <= FIVE_HOURS),
           "tokens7": sum(n for at, n in used if now - at <= WEEK)}
    if latest:
        at, limits = latest
        out["at"] = at
        for part in (limits.get("primary"), limits.get("secondary")):
            if part and part.get("used_percent") is not None:
                key = "five" if (part.get("window_minutes") or 0) <= 600 else "week"
                reset = part.get("resets_at")
                if reset and reset < now:          # 窗口已经过去，记录里的百分比作废
                    out[key] = {"used": 0, "reset": ""}
                else:
                    out[key] = {"used": round(part["used_percent"]),
                                "reset": time.strftime("%m/%d %H:%M", time.localtime(reset)) if reset else ""}
        balance = (limits.get("credits") or {}).get("balance")
        if balance is not None:
            out["credits"] = str(balance)
    return out


def tally(records, provider):
    """本应用自己记下的 token 数。"""
    now = time.time()
    mine = [(at, n) for at, who, n in records if who == provider]
    return {"tokens5": sum(n for at, n in mine if now - at <= FIVE_HOURS),
            "tokens7": sum(n for at, n in mine if now - at <= WEEK)}


def snapshot(home, claude_exe, env, records, key="", force=False):
    """给界面的数据。慢的部分放到后台刷新，先回上一次的结果。"""
    now = time.time()
    with LOCK:
        stale = now - CACHE["claude_at"] > (30 if force else 300)
        if claude_exe and stale and not CACHE["claude_busy"]:
            CACHE["claude_busy"] = True
            threading.Thread(target=refresh_claude, args=(claude_exe, env), daemon=True).start()
        if key and now - CACHE["balance_at"] > (30 if force else 600) and not CACHE["balance_busy"]:
            CACHE["balance_busy"] = True
            threading.Thread(target=deepseek_balance, args=(key,), daemon=True).start()
        if force or now - CACHE["codex_at"] > 60:
            CACHE["codex"], CACHE["codex_at"] = codex_usage(home), now
        return {"claude": dict(CACHE["claude"], **tally(records, "claude")), "codex": dict(CACHE["codex"]),
                "deepseek": dict(tally(records, "deepseek"), **(CACHE["balance"] if key else {}), has_key=bool(key)),
                "loading": CACHE["claude_busy"] or CACHE["balance_busy"]}


def deepseek_balance(key):
    """向 DeepSeek 官方接口查余额。Key 只发给官方地址。"""
    try:
        request = urllib.request.Request(BALANCE_URL, headers={"Authorization": "Bearer " + key, "Accept": "application/json"})
        with urllib.request.urlopen(request, timeout=15) as reply:
            data = json.load(reply)
        info = (data.get("balance_infos") or [{}])[0]
        if info.get("total_balance") is None:
            raise ValueError("接口没有返回余额")
        found = {"balance": str(info["total_balance"]), "currency": info.get("currency", ""), "at": time.time()}
    except Exception as e:
        found = {"error": "查余额失败：" + str(e).replace(key, "***")[:150]}
    with LOCK:
        CACHE["balance"] = found
        CACHE["balance_at"], CACHE["balance_busy"] = time.time(), False
