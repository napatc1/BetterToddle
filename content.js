// BetterToddle — content script (unofficial; not affiliated with Toddle)
// Runs on *.toddleapp.com. It changes only how the page looks and how it loads.
// It does not read, store or send any login details.

(function () {
  "use strict";

  const SETTINGS_KEY = "settings";
  const STATS_KEY = "reactionStats";
  const MAX_STATS = 50;

  const REACTION_SELECTOR = [
    '[aria-label*="react" i]',
    '[title*="react" i]',
    '[data-testid*="react" i]',
    '[class*="reaction" i]',
    '[aria-label*="emoji" i]'
  ].join(",");

  let settings = {
    darkMode: false,
    reduceMotion: false,
    animations: true,
    modernLook: true,
    fasterList: true,
    lazyImages: true,
    measure: true
  };
  let pendingClickAt = null;

  // ---- settings ---------------------------------------------------------------

  // Returns true when the page background is already dark (perceived luminance < 0.4).
  function pageIsDark() {
    const body = document.body;
    if (!body) return false;
    const m = getComputedStyle(body).backgroundColor.match(/\d+(\.\d+)?/g);
    if (!m || m.length < 3) return false;
    const [r, g, b] = m.slice(0, 3).map(Number);
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return luminance < 0.4;
  }

  // Whether the page was already dark before we changed anything. Recorded once,
  // because our own dark styles would otherwise make the page look dark later.
  let pageDarkAtLoad = null;

  function applySettings() {
    const root = document.documentElement;
    if (pageDarkAtLoad === null && document.body && !root.classList.contains("bt-dark")) {
      pageDarkAtLoad = pageIsDark();
    }
    // Skip dark mode on pages that were already dark (e.g. Toddle's dark home screen).
    const invert = !!settings.darkMode && pageDarkAtLoad === false;
    root.classList.toggle("bt-dark", invert);
    root.classList.toggle("bt-nomotion", !!settings.reduceMotion);
    root.classList.toggle("bt-anim", !!settings.animations && !settings.reduceMotion);
    root.classList.toggle("tdx-cv", !!settings.fasterList);
    root.classList.toggle("bt-modern", !!settings.modernLook);
    root.classList.remove("bt-early");
  }

  // Apply the last-known look straight away, so the page is dark from the first
  // paint instead of waiting for extension storage to load.
  try {
    if (localStorage.getItem("bt-modern") !== "0") document.documentElement.classList.add("bt-modern", "bt-early");
  } catch (e) {}

  chrome.storage.local.get(SETTINGS_KEY).then((data) => {
    if (data[SETTINGS_KEY]) settings = { ...settings, ...data[SETTINGS_KEY] };
    try { localStorage.setItem("bt-modern", settings.modernLook ? "1" : "0"); } catch (e) {}
    applySettings();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[SETTINGS_KEY]) {
      settings = { ...settings, ...changes[SETTINGS_KEY].newValue };
      applySettings();
    }
  });

  // ---- dark mode for light boxes ----------------------------------------------
  // Cards and panels with their own white backgrounds stay light even with the
  // dark theme, so turn light backgrounds dark and dark text light. Throttled to
  // about once a second because it checks every element on the page.
  let lastDarken = 0;
  function luminanceOf(rgb) {
    const m = rgb.match(/[\d.]+/g);
    if (!m || m.length < 3) return null;
    return (0.2126 * Number(m[0]) + 0.7152 * Number(m[1]) + 0.0722 * Number(m[2])) / 255;
  }
  // Luminance of the first non-transparent background above an element.
  function effectiveBgLuminance(el) {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const bg = getComputedStyle(p).backgroundColor;
      if (bg && bg !== "rgba(0, 0, 0, 0)") return luminanceOf(bg);
    }
    return null;
  }
  // Toddle's loading ball: a small, round, animated element. Mark it so CSS can
  // hide it and show a sliding line instead.
  function markSpinner(el) {
    // Only inside the signed-in app, and never on buttons, links or tabs (sign-in page icons animate too).
    if (!/\/platform\//.test(location.pathname)) return;
    if (el.closest("button, a, [role=button], [role=tab], [role=link]")) return;
    if (el.classList.contains("bt-spinner") || el.closest(".bt-spinner, .emoji-mart, #bt-quickbar")) return;
    const r = el.getBoundingClientRect();
    if (r.width < 16 || r.width > 80 || Math.abs(r.width - r.height) > 6) return;
    const cs = getComputedStyle(el);
    const loops = (n) => getComputedStyle(n).animationIterationCount.split(",").some((v) => v.trim() === "infinite") &&
      getComputedStyle(n).animationName !== "none";
    const animated = loops(el) || Array.from(el.querySelectorAll("*")).some(loops) ||
      cs.animationName !== "none" || Array.from(el.querySelectorAll("*")).some((c) => getComputedStyle(c).animationName !== "none");
    if (!animated) return;
    const round = parseFloat(cs.borderRadius) >= r.width / 2 - 1 || el.tagName.toLowerCase() === "svg";
    if (!round) return;
    // The page loader sits in the middle of the screen. A ball anywhere else (for
    // example inside a card while its tabs reload) must loop forever to count, so
    // tile icons with one-off entrance animations are left alone.
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const centred = Math.abs(cx - innerWidth / 2) <= innerWidth * 0.12 && Math.abs(cy - innerHeight / 2) <= innerHeight * 0.15;
    if (!centred && !(loops(el) || Array.from(el.querySelectorAll("*")).some(loops))) return;
    el.classList.add("bt-spinner");
    if (centred) showLoaderLine();
    else addInlineLine(el);
  }

  // A small sliding line drawn over a ball that is not in the middle of the screen.
  const inlineLines = new Map();
  let inlineWatch = null;
  function addInlineLine(el) {
    el.classList.add("bt-spinner-inline");
    const line = document.createElement("div");
    line.className = "bt-inline-loader";
    line.innerHTML = "<span></span>";
    document.documentElement.appendChild(line);
    inlineLines.set(el, line);
    if (inlineWatch) return;
    inlineWatch = setInterval(() => {
      inlineLines.forEach((ln, ball) => {
        const r = ball.getBoundingClientRect();
        if (!ball.isConnected || r.width === 0 || r.height === 0) {
          ln.remove();
          inlineLines.delete(ball);
          return;
        }
        ln.style.left = r.left + r.width / 2 - 32 + "px";
        ln.style.top = r.top + r.height / 2 - 1.5 + "px";
      });
      if (!inlineLines.size) { clearInterval(inlineWatch); inlineWatch = null; }
    }, 100);
    // Place it immediately too.
    const r0 = el.getBoundingClientRect();
    line.style.left = r0.left + r0.width / 2 - 32 + "px";
    line.style.top = r0.top + r0.height / 2 - 1.5 + "px";
  }

  // A real line element in the middle of the screen, shown while any loader is
  // on the page. (Pseudo-elements don't draw on images or SVGs.)
  let loaderWatch = null;
  function showLoaderLine() {
    if (!document.getElementById("bt-loader")) {
      const bar = document.createElement("div");
      bar.id = "bt-loader";
      bar.innerHTML = "<span></span>";
      document.documentElement.appendChild(bar);
    }
    if (loaderWatch) return;
    loaderWatch = setInterval(() => {
      const visible = Array.from(document.querySelectorAll(".bt-spinner:not(.bt-spinner-inline)")).some((el) => {
        const r = el.getBoundingClientRect();
        return el.isConnected && r.width > 0 && r.height > 0;
      });
      if (!visible) {
        clearInterval(loaderWatch);
        loaderWatch = null;
        const bar = document.getElementById("bt-loader");
        if (bar) bar.remove();
      }
    }, 150);
  }

  // Look for the loader from the start of page load, on every newly added element.
  function scanSpinners(root) {
    if (!document.documentElement.classList.contains("bt-modern")) return;
    if (root.nodeType !== 1) return;
    markSpinner(root);
    root.querySelectorAll("*").forEach((el) => markSpinner(el));
  }
  // New elements are queued and handled once per frame, so a busy page isn't
  // scanned again and again for every single insertion.
  const pendingNodes = new Set();
  let flushScheduled = false;
  function flushNodes() {
    flushScheduled = false;
    const modern = document.documentElement.classList.contains("bt-modern");
    let budget = 1500; // elements per frame; the rest waits for the next frame
    for (const n of pendingNodes) {
      pendingNodes.delete(n);
      if (!n.isConnected) continue;
      scanSpinners(n);
      if (modern) {
        darkenBackground(n);
        const all = n.querySelectorAll("*");
        for (let i = 0; i < all.length && budget > 0; i++, budget--) darkenBackground(all[i]);
      }
      if (budget <= 0) break;
    }
    if (pendingNodes.size) scheduleFlush();
  }
  function scheduleFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    requestAnimationFrame(flushNodes);
  }
  new MutationObserver((muts) => {
    muts.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) pendingNodes.add(n); }));
    if (pendingNodes.size) scheduleFlush();
  }).observe(document.documentElement, { childList: true, subtree: true });

  // Fast check for new elements: only turns light backgrounds navy, so white
  // panels never get painted. Text colours are fixed by the full pass after.
  function darkenBackground(el) {
    if (el.tagName === "IMG" || el.tagName === "VIDEO" || el.tagName.toLowerCase() === "svg") return;
    const cs = getComputedStyle(el);
    const bg = cs.backgroundColor;
    if (!bg || bg === "rgba(0, 0, 0, 0)" || cs.backgroundImage !== "none") return;
    const l = luminanceOf(bg);
    if (l !== null && l > 0.75) el.style.setProperty("background-color", smallLabel(el) ? "transparent" : "#0b1628", "important");
  }

  // Hover and selected states turn white after an element is already on the page,
  // so also check an element (and the boxes around it) when it's hovered or when
  // Toddle changes its classes.
  function darkenAround(el) {
    if (!document.documentElement.classList.contains("bt-modern")) return;
    for (let p = el, i = 0; p && p.nodeType === 1 && p !== document.body && i < 8; p = p.parentElement, i++) {
      darkenBackground(p);
    }
  }
  document.addEventListener("mouseover", (e) => {
    const t = e.target;
    if (t && t.nodeType === 1) {
      // Check now and again after Toddle's hover fade has finished.
      requestAnimationFrame(() => darkenAround(t));
      setTimeout(() => darkenAround(t), 120);
      setTimeout(() => darkenAround(t), 350);
    }
  }, true);
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t && t.nodeType === 1) setTimeout(() => darkenAround(t), 50);
  }, true);
  const classChanged = new Set();
  let classFlush = false;
  new MutationObserver((muts) => {
    if (!document.documentElement.classList.contains("bt-modern")) return;
    muts.forEach((m) => { if (m.target.nodeType === 1) classChanged.add(m.target); });
    if (classFlush || !classChanged.size) return;
    classFlush = true;
    requestAnimationFrame(() => {
      classFlush = false;
      classChanged.forEach((el) => { if (el.isConnected) darkenBackground(el); });
      classChanged.clear();
    });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"], subtree: true });

  // Small light labels (dates, tags like "All day") become transparent rather
  // than navy, so they don't turn into dark pills.
  function smallLabel(el) {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.height < 30 && el.tagName !== "INPUT" && el.tagName !== "TEXTAREA";
  }

  let darkenTimer = null;
  function darkenLightBoxes() {
    const now = Date.now();
    if (now - lastDarken < 300) {
      clearTimeout(darkenTimer);
      darkenTimer = setTimeout(darkenLightBoxes, 320);
      return;
    }
    lastDarken = now;
    document.querySelectorAll("body *").forEach(darkenEl);
  }

  // Readable text colour on navy that keeps Toddle's own emphasis: main text is
  // near-white, grey secondary text stays softer, coloured text keeps its hue.
  function lightTextFor(color, lum) {
    const m = color.match(/[\d.]+/g).slice(0, 3).map(Number);
    if (Math.max(...m) - Math.min(...m) > 70) {
      return "rgb(" + m.map((v) => Math.round(v + (255 - v) * 0.5)).join(",") + ")";
    }
    return lum < 0.3 ? "#eaf1fb" : "#a3b5d1";
  }

  // Darkens one element: light background to navy, and text colour to match.
  function darkenEl(el) {
      if (el.tagName === "IMG" || el.tagName === "SVG" || el.tagName === "VIDEO") return;
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor;
      if (bg && bg !== "rgba(0, 0, 0, 0)" && cs.backgroundImage === "none") {
        const l = luminanceOf(bg);
        if (l !== null && l > 0.75) el.style.setProperty("background-color", smallLabel(el) ? "transparent" : "#0b1628", "important");
      }
      // Pick text colour from the background behind it: white on dark, dark on light.
      const fg = luminanceOf(cs.color);
      const ownBg = cs.backgroundColor;
      const behind = ownBg && ownBg !== "rgba(0, 0, 0, 0)" ? luminanceOf(ownBg) : effectiveBgLuminance(el);
      const ownText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
      if (behind !== null && (el.children.length === 0 || ownText) && fg !== null) {
        if (behind > 0.6 && fg > 0.6) el.style.setProperty("color", "#1c1f26", "important");
        else if (behind < 0.4 && fg < 0.6) el.style.setProperty("color", lightTextFor(cs.color, fg), "important");
      }
  }

  // ---- home tiles as a list ---------------------------------------------------
  // Finds the smallest element that contains two of the given text leaves.
  function commonAncestor(a, b) {
    for (let p = a.parentElement; p && p !== document.body; p = p.parentElement) {
      if (p.contains(b)) return p;
    }
    return null;
  }
  function leaves(re) {
    return Array.from(document.querySelectorAll("body *")).filter(
      (el) => el.children.length === 0 && re.test(el.textContent.trim())
    );
  }

  // Inside one list item, find the row that holds the icon and the text side by
  // side, so CSS can lay it out horizontally.
  function markRow(item, labelRe) {
    const label = Array.from(item.querySelectorAll("*")).find(
      (el) => el.children.length === 0 && labelRe.test(el.textContent.trim())
    );
    let icon = item.querySelector("img, svg");
    let row = label && icon ? commonAncestor(icon, label) : null;
    if (!row && label) {
      // No picture (e.g. a letter avatar): step into single-child wrappers to the
      // element that holds the avatar and the text side by side.
      row = item;
      while (row.children.length === 1) row = row.children[0];
      icon = row.children[0];
      if (!icon || icon.contains(label)) return;
    }
    if (!row) return;
    row.classList.add("bt-row");
    Array.from(row.children).forEach((c) => {
      if (c.contains(icon)) c.classList.add("bt-row-icon");
      else if (c.contains(label)) c.classList.add("bt-row-text");
    });
  }

  function makeList(gridLabels, labelRe) {
    if (gridLabels.length < 2) return;
    const grid = commonAncestor(gridLabels[0], gridLabels[1]);
    if (!grid || grid.classList.contains("bt-home-list")) return;
    grid.classList.add("bt-home-list");
    Array.from(grid.children).forEach((c, i) => {
      c.classList.add("bt-home-item");
      c.style.setProperty("--bt-i", i);
      markRow(c, labelRe);
      markBadge(c);
    });
  }

  // Number badges (like 59 or 3) on a list item: mark them so CSS can move them
  // to the right side of the row.
  function markBadge(item) {
    Array.from(item.querySelectorAll("*")).forEach((el) => {
      if (el.children.length === 0 && /^\d{1,3}\+?$/.test(el.textContent.trim())) {
        let b = el;
        // Use the round coloured box around the number, if there is one.
        for (let p = el; p && p !== item; p = p.parentElement) {
          const bg = getComputedStyle(p).backgroundColor;
          if (bg && bg !== "rgba(0, 0, 0, 0)") { b = p; break; }
        }
        b.classList.add("bt-badge");
      }
    });
  }

  // Cards at the top of the Home page: unread messages, notifications, daily
  // calendar. They only read the numbers on Toddle's own badges, and clicking one
  // presses Toddle's own button.
  const HOME_CARDS = [
    {
      id: "messages", hint: "Open messages", hasCount: true,
      find: () => Array.from(document.querySelectorAll('[class*="ButtonCard__container"]'))
        .find((c) => /messag/i.test((c.querySelector('[class*="ButtonCard__label"]') || {}).textContent || "")),
      count: (b) => b.querySelector('[class*="ButtonCard__badgeWrapper"] span'),
      label: (n) => (n === "0" ? "No unread messages" : n === "1" ? "unread message" : "unread messages")
    },
    {
      id: "notifications", hint: "Open", hasCount: true,
      find: () => document.querySelector('[class*="Header__iconGroup"] button[aria-label="Notification"]'),
      count: (b) => b.querySelector("span"),
      label: (n) => (n === "0" ? "No new notifications" : n === "1" ? "notification" : "notifications")
    },
    {
      id: "calendar", hint: "Open", hasCount: false,
      find: () => document.querySelector('[class*="Header__iconGroup"] button[aria-label="Open daily calendar"]'),
      label: () => "Daily calendar"
    }
  ];
  // Same events as a real click, because some of Toddle's menus open on press.
  function pressReal(btn) {
    const o = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true };
    btn.dispatchEvent(new PointerEvent("pointerdown", { ...o, buttons: 1 }));
    btn.dispatchEvent(new MouseEvent("mousedown", { ...o, buttons: 1 }));
    btn.dispatchEvent(new PointerEvent("pointerup", o));
    btn.dispatchEvent(new MouseEvent("mouseup", o));
    btn.click();
  }
  function updateUnread() {
    const root = document.documentElement;
    const right = document.querySelector('[class*="StudentCourses__deadlinesWidgetContainerV2"]');
    let moved = 0;
    if (right) {
      let row = right.querySelector(".bt-cards");
      if (!row) {
        row = document.createElement("div");
        row.className = "bt-cards";
        right.insertBefore(row, right.firstChild);
      }
      HOME_CARDS.forEach((c) => {
        const btn = c.find();
        let el = row.querySelector('[data-bt-card="' + c.id + '"]');
        if (!btn) { if (el) el.remove(); return; }
        if (!el) {
          el = document.createElement("div");
          el.className = "bt-unread";
          el.dataset.btCard = c.id;
          el.setAttribute("role", "button");
          el.tabIndex = 0;
          el.innerHTML = '<span class="bt-n"></span><span class="bt-t"></span><small></small>';
          el.querySelector("small").textContent = c.hint;
          el.addEventListener("click", () => { const b = c.find(); if (b) pressReal(b); });
          el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); } });
          row.appendChild(el);
        }
        if (c.id !== "messages") moved++;
        const badge = c.hasCount ? c.count(btn) : null;
        const n = c.hasCount ? ((badge && badge.textContent.match(/\d+\+?/)) || ["0"])[0] : String(new Date().getDate());
        // Only write when the number changed: every write counts as a page change,
        // and rewriting on each page change would loop forever and freeze the page.
        if (el.dataset.btCount === n) return;
        el.dataset.btCount = n;
        el.classList.toggle("bt-zero", n === "0");
        el.querySelector(".bt-n").textContent = n;
        el.querySelector(".bt-t").textContent = c.label(n);
      });
    }
    // Hide the header buttons only while both of their cards are on the page.
    if (root.classList.contains("bt-cards-on") !== (moved === 2)) root.classList.toggle("bt-cards-on", moved === 2);
  }

  function applyHomeList() {
    if (!settings.modernLook) return;
    try { updateUnread(); } catch (e) {}
    const real = !!document.querySelector('[class*="StudentCourses__container"]');
    if (!real) makeList(leaves(/^(School announcements|Messaging)$/), /\S{3,}/);
    // Sidebar class list: each has a "NN members" line.
    makeList(leaves(/^\d+ members$/), /\S{3,}/);
    const chatLabel = leaves(/^\d+ members$/)[0];
    const chatList = chatLabel && chatLabel.closest(".bt-home-list");
    if (chatList) chatList.classList.add("bt-chat-list");
    // My Classes cards on the home page: the grid under the "My Classes" heading.
    const heading = leaves(/^My Classes$/)[0];
    if (heading && !real) {
      for (let p = heading.parentElement; p && p !== document.body; p = p.parentElement) {
        const grid = Array.from(p.querySelectorAll("*")).find(
          (el) =>
            !el.contains(heading) &&
            el.children.length >= 3 &&
            Array.from(el.children).filter((c) => c.querySelector("img, svg")).length >= 3
        );
        if (grid) {
          if (!grid.classList.contains("bt-home-list")) {
            grid.classList.add("bt-home-list", "bt-class-list");
            Array.from(grid.children).forEach((c, i) => {
              c.classList.add("bt-home-item");
              c.style.setProperty("--bt-i", i);
              markRow(c, /\S{3,}/);
            });
          }
          break;
        }
      }
    }
  }

  // ---- lazy images ------------------------------------------------------------

  function tuneImages(root) {
    if (!settings.lazyImages) return;
    root.querySelectorAll("img:not([data-bt])").forEach((img) => {
      img.setAttribute("data-bt", "1");
      if (!img.hasAttribute("loading")) img.loading = "lazy";
      img.decoding = "async";
    });
  }

  let imageScanQueued = false;
  function queueImageScan() {
    if (imageScanQueued) return;
    imageScanQueued = true;
    requestAnimationFrame(() => {
      imageScanQueued = false;
      tuneImages(document);
    });
  }

  // Short on-screen notice.
  function notify(text, ms = 1800) {
    const el = document.createElement("div");
    el.className = "bt-notice";
    el.textContent = text;
    document.documentElement.appendChild(el);
    setTimeout(() => el.remove(), ms);
  }

  // ---- paste images into messages --------------------------------------------
  // When an image is pasted into a message box, hand it to Toddle's own file
  // input (the one behind the + button), so Toddle uploads it as an attachment.
  function findFileInput() {
    const inputs = Array.from(document.querySelectorAll('input[type="file"]'));
    return (
      inputs.find((i) => /image|\*/.test(i.accept || "")) ||
      inputs.find((i) => !i.accept) ||
      inputs[0] ||
      null
    );
  }

  function attachFiles(files) {
    const input = findFileInput();
    if (!input) return false;
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  document.addEventListener(
    "paste",
    (event) => {
      const t = event.target;
      if (!t || !t.closest) return;
      // Only in editable message boxes.
      const box = t.closest('textarea, [contenteditable="true"], [contenteditable=""], input[type="text"]');
      if (!box || !event.clipboardData) return;
      const files = Array.from(event.clipboardData.items || [])
        .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
        .map((it, i) => {
          const f = it.getAsFile();
          if (!f) return null;
          const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg");
          // Pasted images have no name, so give each one.
          return new File([f], f.name && f.name !== "image.png" ? f.name : `pasted-${Date.now()}-${i}.${ext}`, { type: f.type });
        })
        .filter(Boolean);
      if (!files.length) return;
      if (attachFiles(files)) {
        event.preventDefault();
        notify("Attached " + files.length + " image" + (files.length > 1 ? "s" : "") + ".");
      } else {
        notify("Couldn't find Toddle's attach button. Click + once, then paste again.", 4000);
      }
    },
    true
  );

  // ---- reaction timing --------------------------------------------------------

  document.addEventListener(
    "click",
    (event) => {
      if (!settings.measure) return;
      const target = event.target;
      const reaction = target && target.closest && target.closest(REACTION_SELECTOR);
      if (reaction) {
        pendingClickAt = performance.now();
        if (settings.animations && !settings.reduceMotion) {
          reaction.classList.remove("bt-pop");
          void reaction.offsetWidth; // restart the animation if clicked again
          reaction.classList.add("bt-pop");
          reaction.addEventListener("animationend", () => reaction.classList.remove("bt-pop"), { once: true });
        }
      }
    },
    true
  );

  // At most one Home layout pass every 150 ms, however busy the page is.
  let homeTimer = null;
  function queueHomeList() {
    if (homeTimer) return;
    homeTimer = setTimeout(() => { homeTimer = null; applyHomeList(); }, 150);
  }

  const observer = new MutationObserver(() => {
    queueImageScan();
    if (settings.darkMode || settings.modernLook) darkenLightBoxes();
    queueHomeList();
    if (pendingClickAt === null) return;
    const startedAt = pendingClickAt;
    pendingClickAt = null;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => recordStat(Math.round(performance.now() - startedAt)))
    );
  });

  async function recordStat(ms) {
    console.debug("[BetterToddle] reaction painted in", ms, "ms");
    const data = await chrome.storage.local.get(STATS_KEY);
    const list = data[STATS_KEY] || [];
    list.push({ ms, at: Date.now() });
    while (list.length > MAX_STATS) list.shift();
    await chrome.storage.local.set({ [STATS_KEY]: list });
  }

  function start() {
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
    tuneImages(document);
    // The page's background can be set after load, so re-check the dark-page decision.
    applySettings();
    setTimeout(applySettings, 1500);
    darkenLightBoxes();
    setTimeout(() => { if (settings.darkMode || settings.modernLook) darkenLightBoxes(); applyHomeList(); }, 400);
    watchPageChanges();
    // Badge numbers can change without adding elements, so re-read them now and then.
    setInterval(() => { if (settings.modernLook && !document.hidden) try { updateUnread(); } catch (e) {} }, 2000);
  }

  // ---- page change animation --------------------------------------------------
  // Toddle changes sections (assignments, messages, announcements) without a full
  // reload, so we watch the address and play a short fade on the new page.
  let lastPath = location.pathname;
  function watchPageChanges() {
    new MutationObserver(() => {
      if (location.pathname === lastPath) return;
      lastPath = location.pathname;
      if (!settings.animations || settings.reduceMotion) return;
      const root = document.documentElement;
      root.classList.remove("bt-page-enter");
      void root.offsetWidth; // restart the animation
      root.classList.add("bt-page-enter");
      setTimeout(() => root.classList.remove("bt-page-enter"), 400);
    }).observe(document.body || document.documentElement, { childList: true, subtree: true });
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();

// ---- Page and chat change animations (BetterToddle) ----
(() => {
  const h = document.documentElement;
  let flip = 0, timer = 0, chatTimer = 0, lastHref = location.href;
  const on = () => h.classList.contains("bt-anim");
  function routeAnim() {
    if (!on()) return;
    flip ^= 1;
    h.classList.remove("bt-route-a", "bt-route-b");
    void h.offsetWidth;
    h.classList.add(flip ? "bt-route-a" : "bt-route-b");
    clearTimeout(timer);
    timer = setTimeout(() => h.classList.remove("bt-route-a", "bt-route-b"), 900);
  }
  function chatAnim() {
    if (!on()) return;
    flip ^= 1;
    h.classList.remove("bt-chat-a", "bt-chat-b");
    void h.offsetWidth;
    h.classList.add(flip ? "bt-chat-a" : "bt-chat-b");
    clearTimeout(chatTimer);
    chatTimer = setTimeout(() => h.classList.remove("bt-chat-a", "bt-chat-b"), 900);
  }
  setInterval(() => { if (location.href !== lastHref) { lastHref = location.href; routeAnim(); } }, 120);
  window.addEventListener("popstate", () => setTimeout(routeAnim, 0));
  // Clicking a chat in the list: animate the conversation that opens.
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t && t.closest && t.closest(".bt-chat-list .bt-home-item, [class*='ChatList'] [role='button'], [class*='Conversation'] [role='button']")) setTimeout(chatAnim, 60);
  }, true);
})();
