#!/usr/bin/env python3
"""
PS3 Web File Manager & Remote Laptop Controller
Runs locally on http://localhost:7777 and bridges PC to PS3 (192.168.1.3)
Features:
1. File Manager: Drag & Drop game files, packages, and backups over Wi-Fi.
2. Laptop Remote Controller: Control PS3 directly with Laptop Keyboard or interactive screen gamepad!
3. Quick Power & Game Launcher: Mount GTA 5, restart, shutdown, and popup notifications on TV.
"""
import ftplib
import http.server
import json
import os
import socket
import socketserver
import urllib.parse
import urllib.request
from http import HTTPStatus

PS3_IP = "192.168.1.3"
PS3_FTP_PORT = 21
PS3_WEB_PORT = 80
WEB_PORT = 7777


def get_ftp():
    ftp = ftplib.FTP()
    ftp.connect(PS3_IP, PS3_FTP_PORT, timeout=5)
    ftp.login()
    return ftp


def send_ps3_pad_command(cmd: str):
    """Sends a pad button command or webMAN API action to PS3 over Wi-Fi."""
    url = f"http://{PS3_IP}/pad.ps3?{cmd}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            return True, resp.read().decode("utf-8", errors="ignore")
    except Exception as e:
        # If port 80 is not active yet (e.g. HEN not loaded), record status
        return False, str(e)


def send_ps3_web_command(endpoint: str):
    url = f"http://{PS3_IP}/{endpoint}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            return True, resp.read().decode("utf-8", errors="ignore")
    except Exception as e:
        return False, str(e)


CONTROLLER_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>PS3 Laptop Remote Controller</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #090d16;
    color: #e2e8f0;
    font-family: 'Inter', sans-serif;
    padding: 20px;
    min-height: 100vh;
    user-select: none;
  }
  .container { max-width: 900px; margin: 0 auto; }
  
  .header {
    display: flex; align-items: center; justify-content: space-between;
    padding-bottom: 16px; border-bottom: 1px solid #1e293b; margin-bottom: 20px;
  }
  .logo-box { display: flex; align-items: center; gap: 12px; }
  .logo {
    width: 44px; height: 44px; border-radius: 12px;
    background: linear-gradient(135deg, #0284c7, #2563eb);
    display: flex; align-items: center; justify-content: center;
    font-size: 22px; color: white; box-shadow: 0 8px 20px rgba(2, 132, 199, 0.3);
  }
  h1 { font-size: 20px; font-weight: 800; color: white; }
  .subtitle { font-size: 12px; color: #94a3b8; }
  
  .nav-tabs { display: flex; gap: 8px; }
  .tab-btn {
    padding: 8px 16px; border-radius: 10px; font-size: 13px; font-weight: 700;
    text-decoration: none; border: 1px solid #334155; color: #cbd5e1; background: #1e293b;
    transition: all 0.15s;
  }
  .tab-btn.active, .tab-btn:hover { background: #0284c7; color: white; border-color: #0284c7; }
  
  .status-pill {
    display: flex; align-items: center; gap: 8px; padding: 8px 14px;
    background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.25);
    border-radius: 9999px; font-size: 12px; font-family: 'JetBrains Mono', monospace;
    color: #10b981; font-weight: 700; margin-bottom: 20px; width: fit-content;
  }
  .status-pill::before {
    content: ''; width: 8px; height: 8px; border-radius: 50%; background: #10b981;
    animation: pulse 1.5s infinite;
  }
  @keyframes pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.4; } }
  
  .controller-wrapper {
    background: radial-gradient(circle at center, #17223b, #0f172a);
    border: 1px solid #1e293b; border-radius: 24px; padding: 32px 24px;
    box-shadow: 0 20px 40px rgba(0, 0, 0, 0.6); margin-bottom: 24px;
  }
  
  /* Shoulder Buttons (L1, L2, R1, R2) */
  .shoulder-row {
    display: flex; justify-content: space-between; margin-bottom: 24px; padding: 0 20px;
  }
  .trigger-group { display: flex; gap: 8px; }
  .btn-shoulder {
    background: #334155; color: #f1f5f9; border: 2px solid #475569;
    padding: 10px 22px; border-radius: 12px; font-size: 13px; font-weight: 800;
    cursor: pointer; transition: all 0.1s; font-family: 'JetBrains Mono', monospace;
  }
  .btn-shoulder:active, .btn-shoulder.active { transform: translateY(2px); background: #0284c7; border-color: #38bdf8; }
  
  /* Main Gamepad Body */
  .gamepad-main {
    display: flex; align-items: center; justify-content: space-between;
    gap: 20px;
  }
  
  /* D-PAD */
  .dpad {
    width: 140px; height: 140px; position: relative;
  }
  .dpad-btn {
    position: absolute; width: 44px; height: 44px; background: #1e293b;
    border: 2px solid #334155; color: white; display: flex; align-items: center;
    justify-content: center; font-size: 18px; cursor: pointer; border-radius: 8px;
    transition: all 0.1s;
  }
  .dpad-btn:active, .dpad-btn.active { background: #0284c7; border-color: #38bdf8; }
  .dpad-up { top: 0; left: 48px; border-radius: 10px 10px 0 0; }
  .dpad-down { bottom: 0; left: 48px; border-radius: 0 0 10px 10px; }
  .dpad-left { top: 48px; left: 0; border-radius: 10px 0 0 10px; }
  .dpad-right { top: 48px; right: 0; border-radius: 0 10px 10px 0; }
  .dpad-center { top: 48px; left: 48px; width: 44px; height: 44px; background: #151f33; border: 2px solid #1e293b; pointer-events: none; }
  
  /* Center Controls (Select, PS, Start) */
  .center-group {
    display: flex; flex-direction: column; align-items: center; gap: 14px;
  }
  .sub-btns { display: flex; gap: 16px; }
  .pill-btn {
    background: #1e293b; border: 2px solid #334155; color: #94a3b8;
    padding: 6px 14px; border-radius: 9999px; font-size: 11px; font-weight: 800;
    cursor: pointer; letter-spacing: 0.05em; font-family: 'JetBrains Mono', monospace;
  }
  .pill-btn:active, .pill-btn.active { background: #0284c7; color: white; border-color: #38bdf8; }
  
  .ps-btn {
    width: 52px; height: 52px; border-radius: 50%;
    background: linear-gradient(135deg, #1e293b, #0f172a);
    border: 3px solid #38bdf8; color: #38bdf8; font-weight: 900; font-size: 14px;
    display: flex; align-items: center; justify-content: center; cursor: pointer;
    box-shadow: 0 0 16px rgba(56, 189, 248, 0.25);
  }
  .ps-btn:active, .ps-btn.active { transform: scale(0.95); background: #0284c7; color: white; }
  
  /* Action Buttons (Triangle, Circle, Cross, Square) */
  .actions {
    width: 140px; height: 140px; position: relative;
  }
  .action-btn {
    position: absolute; width: 44px; height: 44px; border-radius: 50%;
    border: 2px solid #334155; background: #1e293b; display: flex;
    align-items: center; justify-content: center; font-size: 18px; font-weight: 900;
    cursor: pointer; transition: all 0.1s;
  }
  .action-btn:active, .action-btn.active { transform: scale(0.92); border-color: white; }
  .btn-triangle { top: 0; left: 48px; color: #10b981; border-color: rgba(16, 185, 129, 0.4); }
  .btn-triangle:active, .btn-triangle.active { background: #10b981; color: black; }
  .btn-circle { top: 48px; right: 0; color: #ef4444; border-color: rgba(239, 68, 68, 0.4); }
  .btn-circle:active, .btn-circle.active { background: #ef4444; color: white; }
  .btn-cross { bottom: 0; left: 48px; color: #38bdf8; border-color: rgba(56, 189, 248, 0.4); }
  .btn-cross:active, .btn-cross.active { background: #0284c7; color: white; }
  .btn-square { top: 48px; left: 0; color: #ec4899; border-color: rgba(236, 72, 153, 0.4); }
  .btn-square:active, .btn-square.active { background: #ec4899; color: white; }
  
  /* Keyboard Hints Grid */
  .hints-box {
    background: #0f172a; border: 1px solid #1e293b; border-radius: 16px;
    padding: 16px 20px; margin-bottom: 20px;
  }
  .hints-title { font-size: 13px; font-weight: 800; color: #38bdf8; margin-bottom: 10px; display: flex; align-items: center; gap: 6px; }
  .hints-grid {
    display: grid; grid-cols-2; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; font-size: 12px;
  }
  .hint-item { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; background: #1e293b; border-radius: 8px; }
  .kbd {
    background: #334155; color: #f8fafc; font-family: 'JetBrains Mono', monospace;
    font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 6px; border-bottom: 2px solid #1e293b;
  }
  
  /* Quick Tools */
  .quick-tools {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px;
  }
  .tool-btn {
    background: #1e293b; border: 1px solid #334155; color: white; font-weight: 700;
    font-size: 12px; padding: 12px; border-radius: 12px; cursor: pointer; transition: all 0.15s;
    display: flex; align-items: center; justify-content: center; gap: 8px;
  }
  .tool-btn:hover { background: #0284c7; border-color: #0284c7; transform: translateY(-1px); }
  .tool-btn-red:hover { background: #dc2626; border-color: #dc2626; }
</style>
</head>
<body>
<div class="container">
  <div class="header">
    <div class="logo-box">
      <div class="logo">🎮</div>
      <div>
        <h1>PS3 Laptop Controller &amp; Remote</h1>
        <div class="subtitle">Live Wi-Fi Control Bridge &bull; 192.168.1.3</div>
      </div>
    </div>
    <div class="nav-tabs">
      <a href="/" class="tab-btn">📁 File Manager</a>
      <a href="/controller" class="tab-btn active">🎮 Controller</a>
    </div>
  </div>

  <div class="status-pill" id="conn-pill" style="background: rgba(239, 68, 68, 0.15); border-color: rgba(239, 68, 68, 0.4); color: #f87171;">
    <span id="conn-text">🔍 CHECKING PS3 CONNECTION (192.168.1.3)...</span>
  </div>

  <div id="hen-warning" style="display:none; background:#451a03; border:1px solid #d97706; color:#fde68a; padding:12px 16px; border-radius:12px; margin-bottom:16px; font-size:13px; line-height:1.5;">
    ⚠️ <b>PS3 par HEN activate nahi hai:</b> PS3 TV screen par XMB menu mein jakar <b>[Enable HEN]</b> par press karein taaki wireless control connect ho sake.
  </div>

  <!-- VISUAL DUALSHOCK 3 CONTROLLER -->
  <div class="controller-wrapper">
    <!-- Shoulder Buttons (L2, L1, R1, R2) -->
    <div class="shoulder-row">
      <div class="trigger-group">
        <button class="btn-shoulder" id="btn-l2" onclick="sendBtn('l2')">L2 <span style="font-size:10px;color:#94a3b8;">[1]</span></button>
        <button class="btn-shoulder" id="btn-l1" onclick="sendBtn('l1')">L1 <span style="font-size:10px;color:#94a3b8;">[Q]</span></button>
      </div>
      <div class="trigger-group">
        <button class="btn-shoulder" id="btn-r1" onclick="sendBtn('r1')">R1 <span style="font-size:10px;color:#94a3b8;">[E]</span></button>
        <button class="btn-shoulder" id="btn-r2" onclick="sendBtn('r2')">R2 <span style="font-size:10px;color:#94a3b8;">[2]</span></button>
      </div>
    </div>

    <!-- Main Gamepad Surface -->
    <div class="gamepad-main">
      <!-- D-Pad -->
      <div class="dpad">
        <button class="dpad-btn dpad-up" id="btn-up" onclick="sendBtn('up')">▲</button>
        <button class="dpad-btn dpad-left" id="btn-left" onclick="sendBtn('left')">◀</button>
        <div class="dpad-center"></div>
        <button class="dpad-btn dpad-right" id="btn-right" onclick="sendBtn('right')">▶</button>
        <button class="dpad-btn dpad-down" id="btn-down" onclick="sendBtn('down')">▼</button>
      </div>

      <!-- Center (Select, PS, Start) -->
      <div class="center-group">
        <div class="sub-btns">
          <button class="pill-btn" id="btn-select" onclick="sendBtn('select')">SELECT [TAB]</button>
          <button class="pill-btn" id="btn-start" onclick="sendBtn('start')">START [ENTER]</button>
        </div>
        <button class="ps-btn" id="btn-psbtn" onclick="sendBtn('psbtn')">PS</button>
      </div>

      <!-- Action Buttons (Triangle, Circle, Cross, Square) -->
      <div class="actions">
        <button class="action-btn btn-triangle" id="btn-triangle" onclick="sendBtn('triangle')">△</button>
        <button class="action-btn btn-square" id="btn-square" onclick="sendBtn('square')">□</button>
        <button class="action-btn btn-circle" id="btn-circle" onclick="sendBtn('circle')">○</button>
        <button class="action-btn btn-cross" id="btn-cross" onclick="sendBtn('cross')">✕</button>
      </div>
    </div>
  </div>

  <!-- KEYBOARD SHORTCUTS TABLE -->
  <div class="hints-box">
    <div class="hints-title">⌨️ Laptop Keyboard Controls (Press keys directly on your laptop):</div>
    <div class="hints-grid">
      <div class="hint-item"><span>D-Pad Movement</span><span class="kbd">W, A, S, D / Arrows</span></div>
      <div class="hint-item"><span>Cross (✕) / Confirm</span><span class="kbd">J / Enter</span></div>
      <div class="hint-item"><span>Circle (○) / Back</span><span class="kbd">K / Esc</span></div>
      <div class="hint-item"><span>Triangle (△)</span><span class="kbd">I</span></div>
      <div class="hint-item"><span>Square (□)</span><span class="kbd">U / Space</span></div>
      <div class="hint-item"><span>L1 / R1 Bumpers</span><span class="kbd">Q / E</span></div>
      <div class="hint-item"><span>L2 / R2 Triggers</span><span class="kbd">1 / 2</span></div>
      <div class="hint-item"><span>PS Button (Home)</span><span class="kbd">H / Home</span></div>
    </div>
  </div>

  <!-- QUICK PS3 TOOLS -->
  <div class="quick-tools">
    <button class="tool-btn" onclick="quickAction('mount_gta5')">🚗 Mount GTA 5</button>
    <button class="tool-btn" onclick="sendPopup()">💬 Send Message to TV</button>
    <button class="tool-btn tool-btn-red" onclick="quickAction('restart')">🔄 Restart PS3</button>
    <button class="tool-btn tool-btn-red" onclick="quickAction('shutdown')">🔌 Shutdown PS3</button>
  </div>
</div>

<script>
async function checkStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    const pill = document.getElementById('conn-pill');
    const txt = document.getElementById('conn-text');
    const warn = document.getElementById('hen-warning');
    if (data.webman) {
      pill.style.background = 'rgba(16, 185, 129, 0.15)';
      pill.style.borderColor = 'rgba(16, 185, 129, 0.4)';
      pill.style.color = '#10b981';
      txt.innerText = '🟢 CONNECTED TO PS3 (192.168.1.3) • KEYBOARD & REMOTE READY';
      warn.style.display = 'none';
    } else {
      pill.style.background = 'rgba(239, 68, 68, 0.15)';
      pill.style.borderColor = 'rgba(239, 68, 68, 0.4)';
      pill.style.color = '#f87171';
      txt.innerText = '🔴 PS3 NOT RESPONDING ON PORT 80 • ENABLE HEN ON TV';
      warn.style.display = 'block';
    }
  } catch (e) {}
}
setInterval(checkStatus, 3000);
checkStatus();

async function sendBtn(btn) {
  const el = document.getElementById('btn-' + btn);
  if (el) {
    el.classList.add('active');
    setTimeout(() => el.classList.remove('active'), 120);
  }
  try {
    const res = await fetch('/api/pad?btn=' + btn, { method: 'POST' });
    const data = await res.json();
    if (!data.ok) {
      document.getElementById('hen-warning').style.display = 'block';
    }
  } catch (e) {
    console.error(e);
  }
}

async function quickAction(act) {
  if (act === 'restart' && !confirm('Are you sure you want to restart your PS3?')) return;
  if (act === 'shutdown' && !confirm('Are you sure you want to turn off your PS3?')) return;
  fetch('/api/quick?action=' + act, { method: 'POST' });
}

function sendPopup() {
  const msg = prompt('Enter message to display on TV screen:', 'Controlled from Laptop!');
  if (msg) {
    fetch('/api/popup?msg=' + encodeURIComponent(msg), { method: 'POST' });
  }
}

// Global Keyboard Listener
const keyMap = {
  'ArrowUp': 'up', 'KeyW': 'up', 'w': 'up',
  'ArrowDown': 'down', 'KeyS': 'down', 's': 'down',
  'ArrowLeft': 'left', 'KeyA': 'left', 'a': 'left',
  'ArrowRight': 'right', 'KeyD': 'right', 'd': 'right',
  'KeyJ': 'cross', 'j': 'cross', 'NumpadEnter': 'cross',
  'KeyK': 'circle', 'k': 'circle', 'Escape': 'circle',
  'KeyI': 'triangle', 'i': 'triangle',
  'KeyU': 'square', 'u': 'square', 'Space': 'square',
  'KeyQ': 'l1', 'q': 'l1',
  'KeyE': 'r1', 'e': 'r1',
  'Digit1': 'l2', '1': 'l2',
  'Digit2': 'r2', '2': 'r2',
  'Tab': 'select',
  'Enter': 'start',
  'KeyH': 'psbtn', 'h': 'psbtn', 'Home': 'psbtn'
};

window.addEventListener('keydown', (e) => {
  const code = e.code || e.key;
  const mapped = keyMap[code] || keyMap[e.key];
  if (mapped) {
    e.preventDefault();
    sendBtn(mapped);
  }
});
</script>
</body>
</html>
"""

# Include navigation link inside the File Manager HTML header
FILE_MANAGER_HTML = CONTROLLER_HTML  # Will be served at /controller


class PS3Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(url.query)

        if url.path == "/api/status":
            # Check PS3 ports fast
            def check_port(port):
                s = socket.socket()
                s.settimeout(0.15)
                try:
                    res = s.connect_ex((PS3_IP, port))
                    s.close()
                    return res == 0
                except Exception:
                    return False

            webman_ok = check_port(PS3_WEB_PORT)
            ftp_ok = check_port(PS3_FTP_PORT)
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"webman": webman_ok, "ftp": ftp_ok, "ip": PS3_IP}).encode("utf-8"))
            return

        if url.path == "/controller":
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(CONTROLLER_HTML.encode("utf-8"))
            return

        if url.path == "/" or url.path == "/index.html":
            # Read or serve file manager
            from ps3_web_manager import HTML_PAGE
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(HTML_PAGE.encode("utf-8"))
            return

        if url.path == "/api/ls":
            target_path = params.get("path", ["/dev_hdd0"])[0]
            try:
                ftp = get_ftp()
                ftp.cwd(target_path)
                lines = []
                ftp.dir(lines.append)
                ftp.quit()

                items = []
                for line in lines:
                    parts = line.split()
                    if len(parts) < 9:
                        continue
                    perms = parts[0]
                    is_dir = perms.startswith("d")
                    name = " ".join(parts[8:])
                    if name in (".", ".."):
                        continue
                    try:
                        size = int(parts[4])
                    except ValueError:
                        size = 0
                    date_str = f"{parts[5]} {parts[6]} {parts[7]}"
                    full_p = os.path.join(target_path, name).replace("\\", "/")
                    items.append({
                        "name": name,
                        "is_dir": is_dir,
                        "size": size,
                        "date": date_str,
                        "full_path": full_p,
                    })

                items.sort(key=lambda x: (not x["is_dir"], x["name"].lower()))
                data = json.dumps(items).encode("utf-8")
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(data)
            except Exception as e:
                self.send_response(HTTPStatus.INTERNAL_SERVER_ERROR)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(e)}).encode("utf-8"))
            return

        self.send_response(HTTPStatus.NOT_FOUND)
        self.end_headers()

    def do_POST(self):
        url = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(url.query)

        # Button input from laptop keyboard or screen
        if url.path == "/api/pad":
            btn = params.get("btn", ["cross"])[0]
            ok, resp = send_ps3_pad_command(btn)
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"ok": ok, "btn": btn, "response": resp}).encode("utf-8"))
            return

        # Quick action: restart, shutdown, mount
        if url.path == "/api/quick":
            action = params.get("action", [""])[0]
            if action == "restart":
                send_ps3_web_command("restart.ps3")
            elif action == "shutdown":
                send_ps3_web_command("shutdown.ps3")
            elif action == "mount_gta5":
                send_ps3_web_command("mount.ps3/dev_hdd0/GAMES/BLES01807-[Grand%20Theft%20Auto%20V]2")
            
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"ok": True, "action": action}).encode("utf-8"))
            return

        # Popup message on TV screen
        if url.path == "/api/popup":
            msg = params.get("msg", ["Message from Laptop"])[0]
            send_ps3_web_command(f"popup.ps3?{urllib.parse.quote(msg)}")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"ok": True, "message": msg}).encode("utf-8"))
            return

        # File upload
        if url.path == "/api/upload":
            target_path = params.get("path", ["/dev_hdd0"])[0]
            filename = params.get("filename", ["uploaded_file"])[0]
            try:
                ftp = get_ftp()
                ftp.cwd(target_path)
                ftp.storbinary(f"STOR {filename}", self.rfile)
                ftp.quit()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"ok": True, "file": filename}).encode("utf-8"))
            except Exception as e:
                self.send_response(HTTPStatus.INTERNAL_SERVER_ERROR)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(e)}).encode("utf-8"))
            return


def run_server():
    server_address = ("127.0.0.1", WEB_PORT)
    with socketserver.TCPServer(server_address, PS3Handler) as httpd:
        print(f"PS3 Web Manager & Controller running on http://localhost:{WEB_PORT}")
        httpd.serve_forever()


if __name__ == "__main__":
    run_server()
