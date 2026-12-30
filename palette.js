// BetterToddle quick jump: press Alt+K on any Toddle page, type, Enter.
// Lists links that exist on the current page plus a few common pages. Runs only in your browser.
(() => {
  if (window.__btPalette) return; window.__btPalette = true;
  const host = document.createElement("div");
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483100;display:none;";
  const sh = host.attachShadow({ mode: "open" });
  sh.innerHTML = `<style>
  .bg{position:fixed;inset:0;background:rgba(3,8,18,.6);backdrop-filter:blur(3px);animation:f .15s ease-out}
  .box{position:fixed;left:50%;top:14vh;transform:translateX(-50%);width:min(560px,92vw);background:#0b1628;border:1px solid #2c4468;border-radius:16px;box-shadow:0 24px 70px rgba(0,0,0,.6);overflow:hidden;font:14px "BT Inter",Inter,system-ui,sans-serif;color:#e6edf7;animation:p .18s cubic-bezier(.2,.8,.2,1)}
  input{all:unset;box-sizing:border-box;width:100%;padding:16px 18px;font-size:16px;border-bottom:1px solid #22324f;color:#fff}
  ul{list-style:none;margin:0;padding:6px;max-height:50vh;overflow:auto}
  li{padding:10px 12px;border-radius:10px;cursor:pointer;display:flex;justify-content:space-between;gap:12px}
  li.on{background:#2a4272}
  li small{color:#8da2c0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:45%}
  .hint{padding:8px 14px;color:#8da2c0;font-size:12px;border-top:1px solid #22324f}
  @keyframes f{from{opacity:0}to{opacity:1}} @keyframes p{from{opacity:0;transform:translate(-50%,10px) scale(.98)}to{opacity:1;transform:translateX(-50%)}}
  </style><div class="bg"></div><div class="box"><input placeholder="Jump to… (class, page, announcement)" spellcheck="false"><ul></ul><div class="hint">↑↓ choose · Enter open · Esc close · Alt+K toggles</div></div>`;
  document.documentElement.appendChild(host);
  const inp = sh.querySelector("input"), ul = sh.querySelector("ul");
  let items = [], shown = [], sel = 0;
  const base = () => (location.pathname.match(/^\/platform\/[^/]+/) || [""])[0];
  const collect = () => {
    const seen = new Map();
    const add = (t, h) => { t = (t || "").replace(/\s+/g, " ").trim(); if (t && t.length < 90 && h && !seen.has(h + t)) seen.set(h + t, { t, h }); };
    document.querySelectorAll("a[href]").forEach((a) => {
      const h = a.href;
      if (/^https?:/.test(h) && new URL(h).host === location.host) add(a.textContent || a.getAttribute("aria-label"), h);
    });
    const b = base();
    if (b) [["Home", "/courses"], ["Messaging", "/messaging"], ["Announcements", "/circulars"], ["Calendar", "/courses/my-calendar"], ["Timetable", "/timetable"], ["To-do", "/todos"]]
      .forEach(([t, p]) => add(t + " (page)", location.origin + b + p));
    items = [...seen.values()];
  };
  const render = () => {
    const q = inp.value.toLowerCase().trim();
    shown = items.filter((i) => !q || q.split(" ").every((w) => i.t.toLowerCase().includes(w))).slice(0, 40);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    ul.innerHTML = "";
    shown.forEach((i, n) => {
      const li = document.createElement("li"); if (n === sel) li.className = "on";
      const s = document.createElement("span"); s.textContent = i.t;
      const m = document.createElement("small"); m.textContent = new URL(i.h).pathname.replace(/^\/platform\/[^/]+/, "");
      li.append(s, m); li.onclick = () => go(i); ul.appendChild(li);
    });
    const on = ul.querySelector(".on"); if (on) on.scrollIntoView({ block: "nearest" });
  };
  const go = (i) => { close(); location.assign(i.h); };
  const open = () => { collect(); inp.value = ""; sel = 0; host.style.display = "block"; render(); inp.focus(); };
  const close = () => { host.style.display = "none"; };
  inp.addEventListener("input", () => { sel = 0; render(); });
  sh.querySelector(".bg").onclick = close;
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown") { sel = Math.min(sel + 1, shown.length - 1); render(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); render(); e.preventDefault(); }
    else if (e.key === "Enter" && shown[sel]) go(shown[sel]);
    e.stopPropagation();
  });
  document.addEventListener("keydown", (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "k") { e.preventDefault(); host.style.display === "block" ? close() : open(); }
  }, true);
})();
