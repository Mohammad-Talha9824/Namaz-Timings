/* =========================================
   Islamic Prayer Times & Events - script.js
   Pure vanilla JS. localStorage persistence.
   Firebase CDN optional (placeholder config below).
   ========================================= */

const ADMIN_PASSWORD = "admin123";
const STORAGE_KEY_SETTINGS = "ipt_settings";
const STORAGE_KEY_EVENTS = "ipt_events";

/* ---------------- Default Data ---------------- */
const DEFAULT_PRAYERS = {
  fajr:   { time: "05:15", subtitle: "Adhan Fajr Madina" },
  sunrise:{ time: "06:45", subtitle: "Sunrise" },
  dhuhr:  { time: "12:30", subtitle: "Adhan Dhuhr Madina" },
  asr:    { time: "15:45", subtitle: "Adhan Asr Madina" },
  maghrib:{ time: "18:20", subtitle: "Adhan Maghrib (Sunset) Madina" },
  isha:   { time: "19:45", subtitle: "Adhan Isha Madina" }
};

const DEFAULT_SETTINGS = {
  location: "New Delhi, India",
  prayers: JSON.parse(JSON.stringify(DEFAULT_PRAYERS)),
  muted: { fajr:false, sunrise:false, dhuhr:false, asr:false, maghrib:false, isha:false }
};

const DEFAULT_EVENTS = [
  { id: "evt-1", title: "Jummah Khutbah", date: new Date().toISOString().slice(0, 10), time: "13:00", description: "Weekly Friday sermon.", category: "Jummah" },
  { id: "evt-2", title: "Taraweeh Prayers", date: new Date().toISOString().slice(0, 10), time: "20:15", description: "Special nightly prayers.", category: "Taraweeh" },
  { id: "evt-3", title: "Community Iftar", date: new Date().toISOString().slice(0, 10), time: "18:30", description: "Breaking fast together.", category: "Iftar" }
];

/* ---------------- State ---------------- */
let settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
let events = JSON.parse(JSON.stringify(DEFAULT_EVENTS));
let adminAuthed = false;
let editEventId = null;

/* ---------------- Helpers ---------------- */
function todayISO() { return new Date().toISOString().slice(0, 10); }

function toMinutes(t){
  try{
    const parts = String(t||"00:00").split(":");
    return (Number(parts[0])||0) * 60 + (Number(parts[1])||0);
  }catch(e){ return 0; }
}
function format12(t){
  try{
    if(!t) return "--:--";
    const parts = String(t).split(":");
    let h = Number(parts[0])||0;
    const m = Number(parts[1])||0;
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return h12 + ":" + String(m).padStart(2,"0") + " " + ampm;
  }catch(e){ return "--:--"; }
}
function nowMin(){
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function getNextPrayer(){
  const order = ["fajr","sunrise","dhuhr","asr","maghrib","isha"];
  const nm = nowMin();
  for(let i = 0; i < order.length; i++){
    const k = order[i];
    const m = toMinutes(settings.prayers[k].time);
    if(m > nm){
      return { key: k, name: label(k), time: settings.prayers[k].time, minutesLeft: m - nm };
    }
  }
  const first = order[0];
  const m = toMinutes(settings.prayers[first].time) + 24 * 60 - nowMin();
  return { key: first, name: label(first), time: settings.prayers[first].time, minutesLeft: m };
}
function label(k){
  const L = {
    fajr: "Fajr",
    sunrise: "Sunrise",
    dhuhr: "Dhuhr",
    asr: "Asr",
    maghrib: "Maghrib (Sunset)",
    isha: "Isha"
  };
  return L[k] || k;
}

/* Hijri (approximate) */
const HIJRI_MONTHS = [
  "Muharram","Safar","Rabi' al-Awwal","Rabi' al-Thani",
  "Jumada al-Awwal","Jumada al-Thani","Rajab","Sha'ban",
  "Ramadan","Shawwal","Dhu al-Qi'dah","Dhu al-Hijjah"
];
function gregorianToHijri(date){
  const ref = new Date(Date.UTC(2024, 6, 7));
  const msPerDay = 86400000;
  const days = Math.floor((date.getTime() - ref.getTime()) / msPerDay);
  let year = 1446, month = 0, day = 1 + days;
  while(day >= 30){ day -= 30; month++; if(month >= 12){ month -= 12; year++; } }
  while(day < 1){ month--; if(month < 0){ month += 12; year--; } day += 30; }
  return { year: year, monthName: HIJRI_MONTHS[month], day: day };
}

/* ---------------- Persistence ---------------- */
function persist(){
  try{
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    localStorage.setItem(STORAGE_KEY_EVENTS, JSON.stringify(events));
  }catch(e){}
}
function saveSettings(){ persist(); renderAll(); }
function saveEvents(){ persist(); renderAll(); }

function loadLocal(){
  try{
    const s = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if(s){
      const parsed = JSON.parse(s);
      if(parsed.location) settings.location = parsed.location;
      if(parsed.prayers) settings.prayers = Object.assign({}, DEFAULT_PRAYERS, parsed.prayers);
      if(parsed.muted) settings.muted = Object.assign({}, DEFAULT_SETTINGS.muted, parsed.muted);
    }
    const e = localStorage.getItem(STORAGE_KEY_EVENTS);
    if(e) events = JSON.parse(e);
  }catch(e){ console.warn("loadLocal error", e); }
}

/* ---------------- Clocks ---------------- */
function renderDigitalClock(){
  try{
    const d = new Date();
    let h = d.getHours();
    const m = d.getMinutes();
    const s = d.getSeconds();
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    const el = document.getElementById("digitalTime");
    if(el) el.textContent = h12 + ":" + String(m).padStart(2,"0") + ":" + String(s).padStart(2,"0") + " " + ampm;
    const el2 = document.getElementById("digitalDate");
    if(el2) el2.textContent = d.toLocaleDateString(undefined, { weekday: "short" });
  }catch(e){ console.error("digital clock error", e); }
}

/* ---------- Hesitant Clock (exact, adapted to sage/gold palette) ---------- */
let hourHand, minuteHand, secondHand;

function createClockFace() {
  const clockEl = document.getElementById('analogClock');
  if (!clockEl) return;
  clockEl.innerHTML = '';
  const clockRect = clockEl.getBoundingClientRect();
  const clockSize = Math.min(clockRect.width, clockRect.height);
  const radius = clockSize / 2;

  hourHand = document.createElement('div');
  hourHand.className = 'hand hour-hand';
  hourHand.id = 'hourHand';
  clockEl.appendChild(hourHand);

  minuteHand = document.createElement('div');
  minuteHand.className = 'hand minute-hand';
  minuteHand.id = 'minuteHand';
  clockEl.appendChild(minuteHand);

  secondHand = document.createElement('div');
  secondHand.className = 'hand second-hand';
  secondHand.id = 'secondHand';
  clockEl.appendChild(secondHand);

  const centerDot = document.createElement('div');
  centerDot.className = 'center-dot';
  clockEl.appendChild(centerDot);

  const tickDistance = `${-(radius * 0.9)}px`;
  clockEl.style.setProperty('--tick-distance', tickDistance);

  const goldHours = [12, 3, 6, 9];
  for (let i = 0; i < 60; i++) {
    const angle = i * 6;
    const tick = document.createElement('div');
    tick.classList.add('tick');
    const tickLine = document.createElement('div');
    tickLine.classList.add('tick-line');
    if (i % 15 === 0) {
      tick.classList.add('long');
    } else if (i % 5 === 0) {
      tick.classList.add('medium');
    } else {
      tick.classList.add('short');
    }
    tick.style.transform = `rotate(${angle}deg)`;
    tick.appendChild(tickLine);
    clockEl.appendChild(tick);
  }
}

function renderAnalogClock() {
  try {
    const clockEl = document.getElementById('analogClock');
    const hHand = document.getElementById('hourHand');
    const mHand = document.getElementById('minuteHand');
    const sHand = document.getElementById('secondHand');
    if (!clockEl || !hHand || !mHand || !sHand) return;
    const d = new Date();
    const ms = d.getMilliseconds();
    const seconds = d.getSeconds();
    const minutes = d.getMinutes();
    const hours = d.getHours();

    const secFloat = seconds + ms / 1000;

    const secondDegrees = secFloat * 6;
    sHand.style.transform = `translateX(-50%) rotate(${secondDegrees}deg)`;

    const minuteDegrees = (minutes * 6) + (secFloat * 0.1);
    mHand.style.transform = `translateX(-50%) rotate(${minuteDegrees}deg)`;

    const hourDegrees = (hours % 12 * 30) + (minutes * 0.5) + (secFloat * (0.5 / 60));
    hHand.style.transform = `translateX(-50%) rotate(${hourDegrees}deg)`;

    // Rim seconds arc (sage/gold)
    document.documentElement.style.setProperty('--sweep', `${secFloat * 6}deg`);
  } catch (e) {
    console.error('analog clock error', e);
  }
}

/* ---------------- Render ---------------- */
function renderBrand(){
  const el = document.getElementById("brandTitle");
  if(el) el.textContent = settings.location;
}
function renderDate(){
  try{
    const d = new Date();
    const h = gregorianToHijri(d);
    const el = document.getElementById("hijriDate");
    if(el) el.textContent = h.day + " " + h.monthName + " " + h.year + " AH";
    const el2 = document.getElementById("gregorianDate");
    if(el2) el2.textContent = d.toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "long", day: "numeric" });
  }catch(e){ console.error("date error", e); }
}
function renderLocation(){
  const el = document.getElementById("locationName");
  if(el) el.textContent = settings.location;
}
function renderNextPrayer(){
  try{
    const np = getNextPrayer();
    const el = document.getElementById("nextPrayerName");
    if(el) el.textContent = np.name;
    const el2 = document.getElementById("countdownLeft");
    if(el2){
      const hr = Math.floor(np.minutesLeft / 60);
      const mn = np.minutesLeft % 60;
      el2.textContent = "Time left: " + hr + " hr " + mn + " min";
    }
  }catch(e){ console.error("next prayer error", e); }
}
function renderPrayers(){
  try{
    const list = document.getElementById("prayerList");
    if(!list) return;
    list.innerHTML = "";
    const order = ["fajr","sunrise","dhuhr","asr","maghrib","isha"];
    const nextKey = getNextPrayer().key;
    const iconMap = { fajr:"sunrise", sunrise:"sun", dhuhr:"mosque", asr:"sunset", maghrib:"sunset", isha:"moon" };
    const colorMap = { fajr:"#8b5cf6", sunrise:"#f59e0b", dhuhr:"#3b82f6", asr:"#10b981", maghrib:"#ef4444", isha:"#6366f1" };
    for(let i = 0; i < order.length; i++){
      const key = order[i];
      const e = settings.prayers[key] || { time: "--:--", subtitle: "" };
      const isNext = (nextKey === key);
      const muted = settings.muted[key];
      const iconColor = isNext ? "#27AE60" : colorMap[key];
      const row = document.createElement("div");
      row.className = "prayer-row prayer-" + key + (isNext ? " active" : "");
      row.innerHTML =
        '<div class="prayer-left">' +
          '<div class="prayer-icon">' + iconHtml(iconMap[key], iconColor) + '</div>' +
          '<div class="prayer-info">' +
            '<span class="prayer-name prayer-color-' + key + '">' + label(key) + '</span>' +
            '<span class="prayer-sub">' + e.subtitle + '</span>' +
          '</div>' +
        '</div>' +
        '<span class="prayer-time">' + format12(e.time) + '</span>';
      list.appendChild(row);
    }
  }catch(e){ console.error("prayers error", e); }
}
function iconHtml(name, color){
  const c = color || "currentColor";
  const map = {
    sunrise: '<path d="M12 3L12 9M12 15L12 21M4.22 4.22l1.42 1.42M18.36 4.22l-1.42 1.42M4.22 19.78l1.42-1.42M18.36 19.78l-1.42-1.42" stroke="' + c + '" stroke-width="2" stroke-linecap="round"/>',
    sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 4.22l-1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 19.78l-1.42-1.42" stroke="' + c + '" stroke-width="2" stroke-linecap="round"/>',
    mosque: '<path d="M3 6l3-3 3 3 3-3 3 3H21v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6z"/><path d="M12 12v8M12 6v8" stroke="' + c + '" stroke-width="2" stroke-linecap="round"/>',
    sunset: '<path d="M12 3L12 9M12 15L12 21M4.22 4.22l1.42 1.42M18.36 4.22l-1.42 1.42M4.22 19.78l1.42-1.42M18.36 19.78l-1.42-1.42" stroke="' + c + '" stroke-width="2" stroke-linecap="round"/>',
    moon: '<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" fill="none" stroke="' + c + '" stroke-width="2" stroke-linecap="round"/>'
  };
  return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="' + c + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (map[name] || map.sun) + '</svg>';
}
function renderEvents(){
  try{
    const list = document.getElementById("eventsList");
    if(!list) return;
    list.innerHTML = "";
    const sorted = events.slice().sort(function(a,b){
      return (a.date||"").localeCompare(b.date||"");
    });
    for(let i = 0; i < sorted.length; i++){
      const ev = sorted[i];
      const isToday = (ev.date === todayISO());
      const card = document.createElement("div");
      card.className = "event-card";
      card.innerHTML =
        '<div class="event-date">' +
          '<span class="event-day">' + (ev.date.split("-")[2] || "") + '</span>' +
          '<span class="event-month">' + new Date(ev.date).toLocaleDateString(undefined, { month: "short" }).toUpperCase() + '</span>' +
        '</div>' +
        '<div class="event-info">' +
          '<span class="event-title">' + ev.title + '</span>' +
          '<span class="event-meta">' + ev.time + " \u2022 " + ev.category + (isToday ? " \u2022 Today" : "") + '</span>' +
          (ev.description ? '<span class="event-meta" style="margin-top:2px;display:block">' + ev.description + '</span>' : "") +
        '</div>';
      list.appendChild(card);
    }
  }catch(e){ console.error("events error", e); }
}
function renderAll(){
  renderBrand();
  renderDate();
  renderLocation();
  renderNextPrayer();
  renderPrayers();
  renderEvents();
}

/* ---------------- Admin ---------------- */
function openLogin(){
  try{
    document.getElementById("loginBackdrop").classList.add("visible");
    document.getElementById("adminLogin").classList.add("visible");
    document.getElementById("adminPassword").value="";
    document.getElementById("loginError").textContent="";
  }catch(e){ console.error("openLogin error", e); }
}
function closeLogin(){
  try{
    document.getElementById("loginBackdrop").classList.remove("visible");
    document.getElementById("adminLogin").classList.remove("visible");
  }catch(e){}
}
function openAdmin(){
  try{
    document.getElementById("adminBackdrop").classList.add("visible");
    document.getElementById("adminPanel").classList.add("visible");
    renderAdmin();
  }catch(e){ console.error("openAdmin error", e); }
}
function closeAdmin(){
  try{
    document.getElementById("adminBackdrop").classList.remove("visible");
    document.getElementById("adminPanel").classList.remove("visible");
  }catch(e){}
}
function logout(){
  adminAuthed = false;
  try{ sessionStorage.removeItem("ipt_admin"); }catch(e){}
  closeAdmin();
}

function renderAdmin(){
  try{
    const locIn = document.getElementById("adminLocation");
    if(locIn) locIn.value = settings.location;
    renderAdminPrayerGrid();
    renderAdminEvents();
    activateTab("timings");
  }catch(e){ console.error("renderAdmin error", e); }
}
function activateTab(name){
  try{
    const tabs = document.querySelectorAll(".tab");
    for(let i = 0; i < tabs.length; i++) tabs[i].classList.remove("active");
    const active = document.querySelector('[data-tab="' + name + '"]');
    if(active) active.classList.add("active");
    const t1 = document.getElementById("tabTimings");
    const t2 = document.getElementById("tabEvents");
    if(t1) t1.style.display = (name === "timings") ? "flex" : "none";
    if(t2) t2.style.display = (name === "events") ? "flex" : "none";
  }catch(e){ console.error("activateTab error", e); }
}
function renderAdminPrayerGrid(){
  try{
    const grid = document.getElementById("adminPrayerGrid");
    if(!grid) return;
    grid.innerHTML = "";
    const order = ["fajr","sunrise","dhuhr","asr","maghrib","isha"];
    for(let i = 0; i < order.length; i++){
      const key = order[i];
      const e = settings.prayers[key] || { time: "--:--", subtitle: "" };
      const muted = settings.muted[key];
      const wrap = document.createElement("div");
      wrap.className = "prayer-editor";
      wrap.innerHTML =
        '<div class="prayer-editor-row">' +
          '<span class="prayer-editor-label">' + label(key) + '</span>' +
          '<button class="mute-toggle' + (muted ? " active" : "") + '" data-prayer="' + key + '"></button>' +
        '</div>' +
        '<input type="time" data-prayer="' + key + '" data-field="time" value="' + (e.time || "") + '" title="' + (e.time || "") + '" />' +
        '<input type="text" data-prayer="' + key + '" data-field="subtitle" placeholder="Adhan label" value="' + (e.subtitle || "") + '" title="' + (e.subtitle || "") + '" />';
      grid.appendChild(wrap);
    }
    const toggles = grid.querySelectorAll(".mute-toggle");
    for(let i = 0; i < toggles.length; i++){
      toggles[i].onclick = function(){
        const k = this.getAttribute("data-prayer");
        app.toggleAdminMute(k);
      };
    }
    const inputs = grid.querySelectorAll("input");
    for(let i = 0; i < inputs.length; i++){
      inputs[i].onchange = function(){
        const k = this.getAttribute("data-prayer");
        const f = this.getAttribute("data-field");
        app.editAdminPrayer(k, f, this.value);
      };
    }
  }catch(e){ console.error("adminPrayerGrid error", e); }
}
function renderAdminEvents(){
  try{
    const list = document.getElementById("eventsAdminList");
    if(!list) return;
    list.innerHTML = "";
    for(let i = 0; i < events.length; i++){
      const ev = events[i];
      const row = document.createElement("div");
      row.className = "event-admin-row";
      row.innerHTML =
        '<div class="event-admin-info">' +
          '<span class="event-admin-title">' + ev.title + '</span>' +
          '<span class="event-admin-meta">' + ev.date + " " + ev.time + " \u2022 " + ev.category + '</span>' +
        '</div>' +
        '<button class="icon-btn edit" title="Edit">\u270e</button>' +
        '<button class="icon-btn delete" title="Delete">\u2716</button>';
      list.appendChild(row);
    }
  }catch(e){ console.error("adminEvents error", e); }
}

const app = {
  toggleAdminMute: function(key){
    settings.muted[key] = !settings.muted[key];
    saveSettings();
  },
  editAdminPrayer: function(key, field, value){
    if(settings.prayers[key]) settings.prayers[key][field] = value;
    saveSettings();
  },
  saveTimings: function(){
    const loc = document.getElementById("adminLocation");
    if(loc && loc.value.trim()) settings.location = loc.value.trim();
    saveSettings();
    const btn = document.getElementById("saveTimingsBtn");
    const orig = btn ? btn.textContent : "";
    if(btn) btn.textContent = "Saved!";
    setTimeout(function(){ if(btn) btn.textContent = orig; }, 1200);
    openAdmin();
  },
  openAddEvent: function(){
    editEventId = null;
    const form = document.getElementById("addEventForm");
    if(form) form.style.display = "block";
    const ti = document.getElementById("evtTitle"); if(ti) ti.value="";
    const da = document.getElementById("evtDate"); if(da) da.value=todayISO();
    const ti2 = document.getElementById("evtTime"); if(ti2) ti2.value="";
    const de = document.getElementById("evtDesc"); if(de) de.value="";
    const sa = document.getElementById("saveAddEvent"); if(sa) sa.textContent="Create Event";
  },
  cancelAddEvent: function(){
    const form = document.getElementById("addEventForm");
    if(form) form.style.display = "none";
    editEventId = null;
    const sa = document.getElementById("saveAddEvent"); if(sa) sa.textContent="Create Event";
  },
  saveAddEvent: function(){
    const title = document.getElementById("evtTitle").value.trim();
    const date = document.getElementById("evtDate").value;
    const time = document.getElementById("evtTime").value;
    const desc = document.getElementById("evtDesc").value.trim();
    const catEl = document.getElementById("evtCategory");
    const category = (catEl ? catEl.value : "Community") || "Community";
    if(!title || !date || !time) return;
    if(editEventId){
      const ev = events.find(function(e){ return e.id === editEventId; });
      if(ev){ ev.title = title; ev.date = date; ev.time = time; ev.description = desc; ev.category = category; }
    } else {
      events.push({ id: "evt-" + Date.now(), title: title, date: date, time: time, description: desc, category: category });
    }
    saveEvents();
    const form = document.getElementById("addEventForm");
    if(form) form.style.display = "none";
    editEventId = null;
    const sa = document.getElementById("saveAddEvent"); if(sa) sa.textContent="Create Event";
  },
  editEvent: function(id){
    const ev = events.find(function(e){ return e.id === id; });
    if(!ev) return;
    editEventId = id;
    const ti = document.getElementById("evtTitle"); if(ti) ti.value = ev.title;
    const da = document.getElementById("evtDate"); if(da) da.value = ev.date;
    const ti2 = document.getElementById("evtTime"); if(ti2) ti2.value = ev.time;
    const de = document.getElementById("evtDesc"); if(de) de.value = ev.description || "";
    const form = document.getElementById("addEventForm");
    if(form) form.style.display = "block";
    const sa = document.getElementById("saveAddEvent"); if(sa) sa.textContent = "Save Changes";
    activateTab("events");
  },
  deleteEvent: function(id){
    if(!confirm("Delete this event?")) return;
    events = events.filter(function(e){ return e.id !== id; });
    saveEvents();
  }
};

// Expose app globally
window.app = app;

/* ---------------- Init ---------------- */
function init(){
  try{
    console.log("[Namaz] init() starting");
    loadLocal();

    // Start clocks immediately
    renderDigitalClock();
    createClockFace();
    window.addEventListener('resize', createClockFace);
    renderAnalogClock();
    setInterval(renderDigitalClock, 1000);
    setInterval(renderAnalogClock, 1000);
    setInterval(function(){
      renderNextPrayer();
      renderPrayers();
    }, 60000);

    // Initial render
    renderAll();

    // Wire up admin login
    const adminBtn = document.getElementById("adminBtn");
    if(adminBtn){
      adminBtn.onclick = function(e){
        e.preventDefault();
        openLogin();
      };
    }

    // Dark mode toggle
    const themeToggle = document.getElementById("themeToggle");
    const THEME_KEY = "ipt_theme";
    function applyTheme(theme){
      const isDark = theme === "dark";
      document.body.classList.toggle("dark", isDark);
      document.documentElement.classList.toggle("dark", isDark);
      if(themeToggle){
        const span = themeToggle.querySelector("span");
        if(span) span.textContent = isDark ? "Light" : "Dark";
      }
    }
    try{
      const saved = localStorage.getItem(THEME_KEY);
      if(saved) applyTheme(saved);
      else if(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) applyTheme("dark");
      else applyTheme("light");
    }catch(e){}
    if(themeToggle){
      themeToggle.onclick = function(){
        const isDark = document.body.classList.toggle("dark");
        document.documentElement.classList.toggle("dark", isDark);
        applyTheme(isDark ? "dark" : "light");
        try{ localStorage.setItem(THEME_KEY, isDark ? "dark" : "light"); }catch(e){}
      };
    }

    const loginForm = document.getElementById("loginForm");
    if(loginForm){
      loginForm.onsubmit = function(e){
        e.preventDefault();
        const pw = document.getElementById("adminPassword");
        if(pw && pw.value === ADMIN_PASSWORD){
          adminAuthed = true;
          try{ sessionStorage.setItem("ipt_admin", "true"); }catch(e){}
          closeLogin();
          openAdmin();
        } else {
          const err = document.getElementById("loginError");
          if(err) err.textContent = "Incorrect password.";
        }
      };
    }

    const logoutBtn = document.getElementById("logoutBtn");
    if(logoutBtn) logoutBtn.onclick = logout;

    // Admin tabs
    const tabs = document.querySelectorAll(".tab");
    for(let i = 0; i < tabs.length; i++){
      tabs[i].onclick = function(){
        activateTab(this.getAttribute("data-tab"));
      };
    }

    // Admin actions
    const saveBtn = document.getElementById("saveTimingsBtn");
    if(saveBtn) saveBtn.onclick = function(){ app.saveTimings(); };

    const openAddBtn = document.getElementById("openAddEventBtn");
    if(openAddBtn) openAddBtn.onclick = function(){ app.openAddEvent(); };

    const cancelBtn = document.getElementById("cancelAddEvent");
    if(cancelBtn) cancelBtn.onclick = function(){ app.cancelAddEvent(); };

    const saveAddBtn = document.getElementById("saveAddEvent");
    if(saveAddBtn) saveAddBtn.onclick = function(){ app.saveAddEvent(); };

    // Restore admin session
    try{
      if(sessionStorage.getItem("ipt_admin") === "true"){
        adminAuthed = true;
        openAdmin();
      }
    }catch(e){}

    console.log("[Namaz] init() complete");
  }catch(e){
    console.error("init error", e);
  }
}

// Start when ready
if(document.readyState === "loading"){
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
