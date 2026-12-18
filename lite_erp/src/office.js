// SBI Office - office staff punch app (web page /sbi_office). Punch IN / OUT with GPS + selfie, reminders before office time.
(function () {
	const API = "sbi_office_punch", APP = "/sbi_office";
	const SW = "/files/sbi_office_sw2.js", MANIFEST = "/files/sbi_office_manifest_v2.json", APPICON = "/files/sbi_office_icon_180.png", APK = "/files/SBI-Office-v1.6.apk", LATEST_APP = "1.6";
	// the screens and features (this page) – they reach every phone by themselves, without a new Android app
	const WEB_VER = "2.9", WEB_DATE = "18-12-2026";
	// inside the Android app, a link on erp.shiv-bharat.com stays in the app (which cannot download files);
	// a link on the Frappe Cloud address of the same site opens in Chrome, which downloads the APK
	const APK_EXT = "https://shivbharat.m.frappe.cloud" + APK;
	const S = { d: null, pos: null, gpsErr: "", stream: null, shot: "", watch: null, tab: "punch", csrf: "", month: null, back: 0, busy: false };
	const $ = (s) => document.querySelector(s);
	const esc = (v) => String(v === null || v === undefined ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	const km = (m) => (m >= 1000 ? (m / 1000).toFixed(2) + " km" : Math.round(m) + " m");
	const pad = (n) => ("0" + n).slice(-2);
	const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
	const dmy = (s) => (s ? s.slice(8, 10) + "-" + s.slice(5, 7) + "-" + s.slice(0, 4) : "");
	const ICON = {
		finger: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 11v3a8 8 0 0 1-1.5 4.7"/><path d="M8.5 9.5A4 4 0 0 1 16 11v2c0 2.4-.6 4.6-1.6 6.5"/><path d="M5.6 7.5A7 7 0 0 1 19 11v1.5"/><path d="M5 12v1a11 11 0 0 0 .9 4.4"/><path d="M8 12.5v.5a12 12 0 0 1-1 4.8"/></svg>`,
		home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
		cal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>`,
		site: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V11l7-5 7 5v10"/><path d="M9 21v-5h6v5"/><path d="M12 3v3"/></svg>`,
		team: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2a5 5 0 0 1 5.5 4.8"/></svg>`,
	};

	// ---------------------------------------------------------------- login + page setup
	function cookie(n) { const m = document.cookie.match("(^|;)\\s*" + n + "=([^;]*)"); return m ? decodeURIComponent(m[2]) : ""; }
	const who = cookie("user_id");
	if (!who || who === "Guest") {
		// signed out by the server (long time unused): this phone's saved sign-in logs in again by itself
		let dev = "";
		try { dev = localStorage.getItem("sbo-dev-token") || ""; } catch (e) { /* ignore */ }
		const toLogin = () => { window.location.href = "/login?redirect-to=" + encodeURIComponent(APP); };
		if (!dev || sessionStorage.getItem("sbo-dev-tried")) { toLogin(); return; }
		try { sessionStorage.setItem("sbo-dev-tried", "1"); } catch (e) { /* ignore */ }
		fetch("/api/method/sbi_projects.api.office_auth.login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" },
			body: JSON.stringify({ token: dev }) }).then((r) => r.json()).then((j) => {
			if (j && j.message && j.message.ok) location.reload();
			else { try { localStorage.removeItem(DEV_KEY); } catch (e) { /* ignore */ } toLogin(); }
		}).catch(toLogin);
		return;
	}
	try { sessionStorage.removeItem("sbo-dev-tried"); } catch (e) { /* ignore */ }
	document.body.classList.add("sbo-body");
	document.title = "SBI Office";
	[["manifest", MANIFEST], ["apple-touch-icon", APPICON], ["icon", APPICON]].forEach((x) => {
		const l = document.createElement("link"); l.rel = x[0]; l.href = x[1]; document.head.appendChild(l);
	});
	const IOS = /iphone|ipad|ipod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
	const STANDALONE = window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
	[["theme-color", "#c8102e"], ["mobile-web-app-capable", "yes"], ["apple-mobile-web-app-capable", "yes"], ["apple-mobile-web-app-title", "SBI Office"], ["apple-mobile-web-app-status-bar-style", "black-translucent"]].forEach((m) => {
		const t = document.createElement("meta"); t.name = m[0]; t.content = m[1]; document.head.appendChild(t);
	});
	let swReg = null;
	if ("serviceWorker" in navigator) {
		navigator.serviceWorker.register(SW, { scope: "/files/" }).then((r) => { swReg = r; }).catch(() => { /* reminders still work while the app is open */ });
	}

	// ---------------------------------------------------------------- server calls (CSRF-safe)
	async function token(fresh) {
		if (!fresh) {
			if (S.csrf) return S.csrf;
			if (window.frappe && window.frappe.csrf_token && window.frappe.csrf_token.indexOf("{") < 0) return window.frappe.csrf_token;
		}
		try {
			const t = await fetch(APP + "?_=" + Date.now(), { credentials: "same-origin", cache: "no-store" }).then((r) => r.text());
			const m = t.match(/csrf_token\s*[=:]\s*["']([^"'{}]+)["']/);
			S.csrf = m ? m[1] : "";
		} catch (e) { S.csrf = ""; }
		return S.csrf;
	}
	function serverMsg(j) {
		try {
			if (j._server_messages) return JSON.parse(j._server_messages).map((x) => { try { return JSON.parse(x).message; } catch (e) { return x; } }).join(" ").replace(/<[^>]+>/g, "");
		} catch (e) { /* ignore */ }
		return (j.exception || j.message || "Something went wrong").toString().replace(/^.*?Error:\s*/, "");
	}
	async function call(act, args, retried) {
		const base = { act: act };
		if (S.asEmp) base.as_employee = S.asEmp;
		const body = new URLSearchParams(Object.assign(base, args || {}));
		const r = await fetch("/api/method/" + API, { method: "POST", credentials: "same-origin", body: body,
			headers: { "Accept": "application/json", "X-Frappe-CSRF-Token": await token(retried), "X-Requested-With": "XMLHttpRequest" } });
		let j = {};
		try { j = await r.json(); } catch (e) { /* not json */ }
		if (!retried && r.status === 400 && /csrf/i.test(JSON.stringify(j))) return call(act, args, true);
		if (r.status === 401 || (r.status === 403 && /login|guest/i.test(JSON.stringify(j)))) { window.location.href = "/login?redirect-to=" + encodeURIComponent(APP); throw new Error("login"); }
		if (!r.ok) throw new Error(serverMsg(j));
		return j.message || {};
	}
	// staff self-service (leave, attendance request, password) – the same server rules as Lite ERP "My" screens, shown inside SBI Office
	async function selfApi(action, args, retried) {
		const body = new URLSearchParams(Object.assign({ action: action }, args || {}));
		const r = await fetch("/api/method/sbi_lite_erp", { method: "POST", credentials: "same-origin", body: body,
			headers: { "Accept": "application/json", "X-Frappe-CSRF-Token": await token(retried), "X-Requested-With": "XMLHttpRequest" } });
		let j = {};
		try { j = await r.json(); } catch (e) { /* not json */ }
		if (!retried && r.status === 400 && /csrf/i.test(JSON.stringify(j))) return selfApi(action, args, true);
		if (!r.ok) throw new Error(serverMsg(j));
		return j.message || {};
	}
	function toast(msg, kind) {
		const t = document.createElement("div");
		t.className = "sbo-toast sbo-banner " + (kind || "warn");
		t.style.cssText = "position:fixed;left:12px;right:12px;bottom:86px;z-index:70;max-width:536px;margin:0 auto;box-shadow:0 8px 24px rgba(0,0,0,.18)";
		t.innerHTML = esc(msg);
		document.body.appendChild(t);
		setTimeout(() => t.remove(), 6000);
	}

	// ---------------------------------------------------------------- GPS
	function distTo(o, p) {
		if (!o || !o.set || !p) return null;
		const k = Math.PI / 180, dLat = (p.lat - o.lat) * k, dLng = (p.lng - o.lng) * k;
		const a = Math.sin(dLat / 2) ** 2 + Math.cos(o.lat * k) * Math.cos(p.lat * k) * Math.sin(dLng / 2) ** 2;
		return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
	}
	// street / area / city for the current location (OpenStreetMap, then BigDataCloud as a backup)
	const ADDR = { key: "", busy: false, at: null };
	const JUNK = /^(ward|zone|division|block)\s*(no\.?)?\s*\d+/i;
	const clean = (v) => String(v || "").replace(/^zone\s*\d+\s*/i, "").trim();
	const good = (v) => !!v && !JUNK.test(String(v).trim());
	function uniq(list) {
		const seen = {}, out = [];
		list.forEach((v) => { v = clean(v); const k = v.toLowerCase(); if (v && good(v) && !seen[k]) { seen[k] = 1; out.push(v); } });
		return out;
	}
	function addrText(a) {
		if (!a) return "";
		return uniq([a.place, a.street, a.area, a.locality, a.city]).join(", ") + (a.pin ? " – " + a.pin : "");
	}
	async function overpass(q) {
		for (const host of ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]) {
			const ctl = window.AbortController ? new AbortController() : null;
			const tm = setTimeout(() => { try { ctl && ctl.abort(); } catch (e) { /* ignore */ } }, 7000);
			try {
				const r = await fetch(host, { method: "POST", signal: ctl ? ctl.signal : undefined, body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
				clearTimeout(tm);
				if (r.ok) return await r.json();
			} catch (e) { clearTimeout(tm); /* slow or down: try the next server */ }
		}
		return null;
	}
	async function nearbyPlace(p) {
		// 1) the building you are standing INSIDE (its outline contains your GPS point)
		const ll = p.lat + "," + p.lng;
		const inside = await overpass("[out:json][timeout:8];is_in(" + ll + ")->.a;(way(pivot.a)[building][name];relation(pivot.a)[building][name];" +
			"way(pivot.a)[name][amenity];way(pivot.a)[name][office];way(pivot.a)[name][landuse=commercial];);out tags 5;");
		const own = ((inside && inside.elements) || []).find((e) => e.tags && e.tags.name && (e.tags.building || e.tags.office));
		const any = ((inside && inside.elements) || []).find((e) => e.tags && e.tags.name);
		if (own || any) return { name: (own || any).tags.name, inside: true };
		// 2) otherwise the closest named building / office within 25 m, shown as "near ..."
		const r = Math.max(15, Math.min(25, p.acc || 25));
		const j = await overpass("[out:json][timeout:8];(nwr(around:" + r + "," + ll + ")[name][building];nwr(around:" + r + "," + ll + ")[name][office];);out tags center 10;");
		let best = null, bd = 1e9;
		((j && j.elements) || []).forEach((e) => {
			const la = e.lat || (e.center && e.center.lat), lo = e.lon || (e.center && e.center.lon);
			if (!la || !e.tags || !e.tags.name) return;
			const dd = distTo({ set: 1, lat: la, lng: lo }, p);
			if (dd < bd) { bd = dd; best = e.tags.name; }
		});
		return best ? { name: best, inside: false } : null;
	}
	async function geocode(force) {
		const p = S.pos;
		if (!p || ADDR.busy) return;
		if (!force && ADDR.at && distTo({ set: 1, lat: ADDR.at.lat, lng: ADDR.at.lng }, p) < 40 && !(ADDR.at.acc > 60 && p.acc < ADDR.at.acc / 2)) return;
		ADDR.busy = true;
		let a = null;
		try {
			const u = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&namedetails=1&accept-language=en&lat=" + p.lat + "&lon=" + p.lng;
			const ctl = window.AbortController ? new AbortController() : null;
			const tm = setTimeout(() => { try { ctl && ctl.abort(); } catch (e) { /* ignore */ } }, 8000);
			const j = await fetch(u, { headers: { "Accept": "application/json" }, signal: ctl ? ctl.signal : undefined }).then((r) => r.json()).finally(() => clearTimeout(tm));
			const x = j.address || {};
			let named = ["building", "amenity", "shop", "office", "tourism", "leisure", "healthcare", "craft"].indexOf(j.category) >= 0 ? j.name : "";
			const objD = j.lat ? distTo({ set: 1, lat: Number(j.lat), lng: Number(j.lon) }, p) : 0;
			if (named && objD > 20 && j.category !== "building") named = "";
			// pieces from the long name, without "Ward 178" / "Zone 13" parts
			const parts = String(j.display_name || "").split(",").map((s) => s.trim());
			a = {
				place: named || (objD <= 20 ? (x.building || x.office || x.amenity || "") : "") || x.residential || x.commercial || x.industrial || "",
				street: [x.house_number, x.road || x.pedestrian || x.footway || x.street].filter(Boolean).join(" "),
				area: [x.neighbourhood, x.quarter, x.residential, x.hamlet, x.village].find(good) || "",
				locality: [x.county, x.city_district, x.suburb, x.town].map(clean).find(good) || "",
				city: [x.city, x.town, x.municipality, x.state_district].map(clean).find(good) || "",
				state: x.state || "", pin: x.postcode || "", full: parts.filter(good).join(", "),
			};
			if (a.area && a.locality && a.area.toLowerCase() === a.locality.toLowerCase()) a.area = "";
		} catch (e) { a = null; }
		if (!a || !(a.street || a.area || a.locality || a.city)) {
			try {
				const j = await fetch("https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en&latitude=" + p.lat + "&longitude=" + p.lng).then((r) => r.json());
				const adm = ((j.localityInfo && j.localityInfo.administrative) || []).map((x) => x.name).filter(good);
				a = { place: "", street: "", area: "", locality: (adm[adm.length - 1] || j.locality || "").replace(/ taluk$/i, ""), city: j.city || "", state: j.principalSubdivision || "", pin: j.postcode || "" };
			} catch (e) { /* offline */ }
		}
		const of = (S.d && S.d.office) || {};
		const din = distTo(of, p);
		if (a && of.name && din !== null && din <= (of.radius || 200) + Math.min(p.acc || 0, 100)) a.place = of.name;
		if (a) a.acc = p.acc;
		ADDR.busy = false;
		if (a && (a.place || a.street || a.area || a.locality || a.city)) {
			S.addr = a;
			ADDR.at = { lat: p.lat, lng: p.lng, acc: p.acc };
			gpsPaint();
			if (!a.place || a.place === (a.area || "") || /complex|nagar|colony/i.test(a.place)) {
				nearbyPlace(p).then((near) => {
					if (!near || S.addr !== a) return;
					if (near.inside) a.place = near.name;
					else if (!a.place) a.place = "Near " + near.name;
					gpsPaint();
				}).catch(() => {});
			}
		}
	}
	function startGps() {
		if (!navigator.geolocation) { S.gpsErr = "This phone / browser has no GPS."; gpsPaint(); return; }
		if (S.watch !== null) return;
		S.watch = navigator.geolocation.watchPosition((p) => {
			S.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0), at: Date.now() };
			S.gpsErr = "";
			gpsPaint();
			geocode(false);
		}, (e) => {
			S.gpsErr = e.code === 1 ? "Location is blocked. Allow location for this app in the phone settings, then reload." : "Finding your location… (" + e.message + ")";
			gpsPaint();
		}, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
	}
	function gpsState() {
		const o = (S.d && S.d.office) || {}, e = (S.d && S.d.employee) || {};
		if (S.gpsErr && !S.pos) return { cls: "bad", txt: S.gpsErr, ok: !(o.block && o.set && !e.anywhere) };
		if (!S.pos) return { cls: "", txt: "Finding your location…", ok: !(o.block && o.set && !e.anywhere) };
		const d = distTo(o, S.pos);
		if (d === null) return { cls: "ok", txt: `Location found (±${S.pos.acc} m)${o.set ? "" : " · office place not set yet"}`, ok: true, d: null };
		const inside = d <= (o.radius || 200) + Math.min(S.pos.acc, 100);
		const strict = o.block && !e.anywhere;
		if (inside) return { cls: S.pos.acc > 150 ? "warn" : "ok", txt: `Inside ${esc(o.name || "the office")} · ${km(d)} away (±${S.pos.acc} m)`, ok: true, d: d, inside: true };
		return { cls: strict ? "bad" : "warn", d: d, inside: false, ok: !strict,
			txt: strict ? `You are ${km(d)} from ${esc(o.name || "the office")}. Punch works only within ${o.radius} m.`
				: `Outside ${esc(o.name || "the office")} · ${km(d)} away. The punch will be marked “outside”.` };
	}
	function gpsPaint() {
		const g = gpsState();
		const rough = S.pos && S.pos.acc > 60 ? `<br><span style="opacity:.8">⚠ Location is rough (±${S.pos.acc} m) – the building may be wrong. On a phone, turn on GPS / “precise location”; on a computer the place is only guessed from Wi-Fi.</span>` : "";
		const at = (S.addr ? `<br><b>📍 ${esc(addrText(S.addr))}</b>` : (S.pos ? `<br><span style="opacity:.75">📍 finding street name…</span>` : "")) + rough;
		document.querySelectorAll("[data-gps]").forEach((el) => { el.innerHTML = `<span class="sbo-dot ${g.cls}"></span><span>${g.txt}${at}</span>`; });
		const sh = $("#sbo-shutter");
		if (sh && !S.shot) sh.disabled = !g.ok;
		const ring = $(".sbo-ring:not(.done)");
		if (ring) {
			ring.classList.toggle("off", !g.ok);
			const sub = ring.querySelector("span");
			if (sub) sub.textContent = g.ok ? "tap \u00b7 selfie + location" : (S.pos ? "come inside the office" : "waiting for location\u2026");
		}
		const rw = $("#sbo-reason");
		if (rw) rw.classList.toggle("hide", !(g.d !== null && g.d !== undefined && g.inside === false && g.ok));
	}

	// ---------------------------------------------------------------- reminders (notifications)
	function remTargets() {
		const d = S.d || {}, o = d.office || {};
		const rem = Number(o.reminder || 0) || 10;
		if (!d.employee || d.is_holiday || S.asEmp || new Date().getDay() === 0) return [];
		const today = ymd(new Date()), out = [];
		const at = (hhmm, plus) => { const [h, m] = hhmm.split(":").map(Number); const x = new Date(); x.setHours(h, m + (plus === undefined ? -rem : plus), 0, 0); return x; };
		if (o.in_time && !(d.logs || []).length && !d.on_leave) lateTimes(o, new Date()).forEach((w, i) => out.push({ key: today + "-LATE" + (i + 1), when: w, late: 1,
			title: "You have not punched IN today", body: "Office started at " + o.in_time + ". Kindly apply leave for today, or punch IN now if you are at work." }));
		if (o.in_time && !(d.logs || []).length && !d.on_leave) out.push({ key: today + "-IN", when: at(o.in_time), title: "Punch IN in " + rem + " min", body: "Office starts at " + o.in_time + ". Open SBI Office and punch IN." });
		if (o.out_time && d.next === "OUT") out.push({ key: today + "-OUT", when: at(o.out_time), title: "Punch OUT in " + rem + " min", body: "Office ends at " + o.out_time + ". Punch OUT before you leave." });
		return out;
	}
	const NATIVE = window.SBIApp && typeof window.SBIApp.schedule === "function" ? window.SBIApp : null;
	const LATE_AFTER = 60, LATE_EVERY = 30, LATE_MAX = 16;
	// "not punched yet – kindly apply leave" reminder: once, when the late grace ends (e.g. 09:30)
	function lateTimes(o, day) {
		const [h, m] = o.in_time.split(":").map(Number);
		const t = new Date(day); t.setHours(h, m + (Number(o.grace) || 30), 0, 0);
		return [t];
	}
	const APP_VER = NATIVE ? (typeof NATIVE.version === "function" ? String(NATIVE.version()) : "1.0") : "";
	// app 1.2+: the phone asks the office server every few minutes and rings new reminders / attendance news itself
	// version numbers compared part by part (so 1.10 is newer than 1.9)
	function verLt(a, b) {
		const x = String(a || "0").split(".").map(Number), y = String(b || "0").split(".").map(Number);
		for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0; }
		return false;
	}
	// an older Android app must be updated before it can be used
	const NEED_UPDATE = !!NATIVE && verLt(APP_VER, LATEST_APP);
	// 1.6 is signed with a new key: an older app must be uninstalled before installing it
	const NEW_KEY = !!NATIVE && verLt(APP_VER, "1.6");
	const PUSH = NATIVE && !verLt(APP_VER, "1.2") && typeof NATIVE.startPush === "function";
	function nativeSchedule() {
		if (PUSH) {
			// the server sends the punch reminders now: old phone alarms are cleared so nothing rings twice
			if (!S.pushOn) {
				S.pushOn = true;
				const keys = ["IN-today", "OUT-today", "IN-next", "LATE-today", "LATE-next"];
				for (let n = 1; n <= LATE_MAX; n++) { keys.push("LATE" + n + "-today"); keys.push("LATE" + n + "-next"); }
				keys.forEach((k) => { try { NATIVE.cancel(k); } catch (e) { /* ignore */ } });
			}
			try { NATIVE.startPush(); } catch (e) { /* ignore */ }
			return;
		}
		// Android app 1.0 / 1.1: real phone alarms that ring even when the app is closed
		if (!NATIVE || !S.d || !S.d.employee || S.asEmp) return;
		const o = S.d.office || {}, rem = Number(o.reminder || 0) || 15;
		const keys = ["IN-today", "OUT-today", "IN-next", "LATE-today", "LATE-next"];
		for (let n = 1; n <= LATE_MAX; n++) { keys.push("LATE" + n + "-today"); keys.push("LATE" + n + "-next"); }
		keys.forEach((k) => { try { NATIVE.cancel(k); } catch (e) { /* ignore */ } });
		const now = Date.now();
		remTargets().forEach((t) => {
			if (t.when.getTime() > now) { try { NATIVE.schedule(t.key.slice(11) + "-today", String(t.when.getTime()), t.title, t.body); } catch (e) { /* ignore */ } }
		});
		const tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
		if (o.in_time && !S.d.tomorrow_holiday && !S.d.tomorrow_leave && tmr.getDay() !== 0) {
			const [h, m] = o.in_time.split(":").map(Number);
			const x = new Date(); x.setDate(x.getDate() + 1);
			if (rem) {
				x.setHours(h, m - rem, 0, 0);
				try { NATIVE.schedule("IN-next", String(x.getTime()), "Punch IN in " + rem + " min", "Office starts at " + o.in_time + ". Open SBI Office and punch IN."); } catch (e) { /* ignore */ }
			}
			lateTimes(o, x).forEach((w, i) => {
				try { NATIVE.schedule("LATE" + (i + 1) + "-next", String(w.getTime()), "You have not punched IN today", "Office started at " + o.in_time + ". Kindly apply leave for today, or punch IN now if you are at work."); } catch (e) { /* ignore */ }
			});
		}
	}
	// short alarm tone, played when a reminder comes while the app is open
	function soundOn() { try { return localStorage.getItem("sbo-sound") !== "off"; } catch (e) { return true; } }
	function chime() {
		if (!soundOn()) return;
		try {
			const AC = window.AudioContext || window.webkitAudioContext;
			if (!AC) return;
			const ac = S.ac || (S.ac = new AC());
			if (ac.state === "suspended") ac.resume();
			// one "ding" of one second, no repeat
			const t0 = ac.currentTime + 0.02;
			[[1320, 0.5], [2640, 0.15]].forEach((p) => {
				const o = ac.createOscillator(), g = ac.createGain();
				o.type = "sine"; o.frequency.value = p[0];
				g.gain.setValueAtTime(0.0001, t0);
				g.gain.exponentialRampToValueAtTime(p[1], t0 + 0.008);
				g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.98);
				o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + 1.0);
			});
		} catch (e) { /* no sound on this browser */ }
	}
	async function notify(t, quiet) {
		// one bell and one buzz per notification; several at once ring only once
		const now = Date.now();
		if (!quiet && now - (S.lastBell || 0) > 5000) {
			S.lastBell = now;
			try { navigator.vibrate && navigator.vibrate([400, 150, 400, 150, 400]); } catch (e) { /* ignore */ }
			if (!document.hidden) chime();
		}
		if (!document.hidden) toast(t.title + " – " + t.body, "warn");
		// app open on the screen: the short ding and the message are enough – no phone notification with the long app bell
		if (NATIVE && !document.hidden) return;
		if (NATIVE) { try { NATIVE.notify(t.title, t.body); return; } catch (e) { /* fall back */ } }
		if (!("Notification" in window) || Notification.permission !== "granted") { toast(t.title + " – " + t.body, "info"); return; }
		const opt = { body: t.body, tag: "sbo-" + t.key, renotify: true, icon: (S.d && S.d.logo) || undefined, data: { url: APP } };
		try {
			const reg = swReg || (navigator.serviceWorker && await navigator.serviceWorker.getRegistration("/files/"));
			if (reg) { await reg.showNotification(t.title, opt); return; }
		} catch (e) { /* fall back */ }
		try { new Notification(t.title, opt); } catch (e) { toast(t.title + " – " + t.body, "info"); }
	}
	function remTick() {
		if (S.asEmp || PUSH || (WEBPUSH && webPushOn())) return;
		const now = Date.now();
		remTargets().forEach((t) => {
			const due = t.when.getTime();
			let done = "";
			try { done = localStorage.getItem("sbo-rem-" + t.key) || ""; } catch (e) { /* private mode */ }
			if (!done && now >= due && now < due + 30 * 60000) {
				try { localStorage.setItem("sbo-rem-" + t.key, "1"); } catch (e) { /* ignore */ }
				notify(t);
			}
		});
	}
	// ---- web push: iPhone (SBI Office added to the Home Screen, iOS 16.4+) and phone / computer browsers
	const WEBPUSH = !window.SBIApp && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
	const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };
	async function swReady() {
		const reg = swReg || (await navigator.serviceWorker.getRegistration("/files/")) || (await navigator.serviceWorker.register(SW, { scope: "/files/" }));
		swReg = reg;
		if (!reg.active) {
			await new Promise((res) => {
				const w = reg.installing || reg.waiting;
				if (!w) return res();
				w.addEventListener("statechange", () => { if (w.state === "activated") res(); });
				setTimeout(res, 8000);
			});
		}
		return reg;
	}
	async function webPushSubscribe(quiet) {
		if (!WEBPUSH) return false;
		if (Notification.permission !== "granted") return false;
		try {
			const kr = await fetch("/api/method/sbi_projects.api.webpush.vapid_key", { credentials: "same-origin" }).then((r) => r.json()).catch(() => ({}));
			const key = kr && kr.message && kr.message.key;
			if (!key) { if (!quiet) toast("Phone notifications need the latest server update (Frappe Cloud → Update Now). Ask the admin.", "warn"); return false; }
			const reg = await swReady();
			let sub = await reg.pushManager.getSubscription();
			if (sub && localStorage.getItem("sbo-wp-key") && localStorage.getItem("sbo-wp-key") !== key) { try { await sub.unsubscribe(); } catch (e) { /* ignore */ } sub = null; }
			if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
			const tk = await token();
			const r = await fetch("/api/method/sbi_projects.api.webpush.subscribe", { method: "POST", credentials: "same-origin",
				headers: { "Content-Type": "application/json", "X-Frappe-CSRF-Token": tk, Accept: "application/json" },
				body: JSON.stringify({ sub: JSON.stringify(sub), user_agent: (navigator.userAgent || "").slice(0, 140) }) }).then((x) => x.json());
			if (!r.message || !r.message.ok) throw new Error("not saved");
			try { localStorage.setItem("sbo-wp-key", key); localStorage.setItem("sbo-wp-on", "1"); } catch (e) { /* ignore */ }
			return true;
		} catch (e) {
			if (!quiet) toast("Could not turn on notifications: " + (e.message || e), "warn");
			return false;
		}
	}
	function webPushOn() { try { return localStorage.getItem("sbo-wp-on") === "1" && Notification.permission === "granted"; } catch (e) { return false; } }
	async function askNotify() {
		if (!("Notification" in window)) { toast("This browser cannot show notifications.", "warn"); return; }
		if (IOS && !STANDALONE) { toast("On iPhone: first add SBI Office to the Home Screen (Safari → Share → Add to Home Screen), open it from there, then turn on notifications.", "warn"); return; }
		const p = await Notification.requestPermission();
		if (p === "granted") {
			const ok = await webPushSubscribe(false);
			toast(ok ? "Notifications are on. Reminders and alerts come even when SBI Office is closed." : "Reminders are on while SBI Office is open.", "ok");
			if (ok) { try { await call("push_test"); } catch (e) { /* ignore */ } }
		} else toast("Notifications were not allowed. On iPhone: Settings → Notifications → SBI Office → Allow.", "warn");
		render();
	}
	// a tapped web notification while the app is open: go to the punch / report
	if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (ev) => {
		const u = ev.data && ev.data.sboGo;
		if (u && u.indexOf("#") > 0) { location.hash = u.slice(u.indexOf("#")); }
	});

	// ---------------------------------------------------------------- screens
	function shell(inner) {
		const d = S.d || {};
		const tabs = [["punch", "Punch", ICON.finger], ["month", "My month", ICON.cal]];
		if ((d.sites || []).length) tabs.push(["site", "Site", ICON.site]);
		if (d.is_manager) tabs.push(["team", "Team", ICON.team]);
		return `<div class="sbo-top"><div class="sbo-logo">${d.logo ? `<img src="${esc(d.logo)}" alt="">` : "⏱"}</div>
			<div class="sbo-brand"><b>SBI Office</b><span>Staff attendance</span></div>
			<div class="sbo-clock"><b id="sbo-time"></b><span id="sbo-date"></span></div>
			<button class="sbo-menu-b" data-a="menu" aria-label="Menu">⋮</button></div>
			<div class="sbo-menu hide" id="sbo-menu"><div class="sbo-menu-u"><b>${esc((d.employee || {}).employee_name || d.user || "")}</b><span>${esc(d.user || "")}</span></div>
				${d.lite_ok ? `<a href="/desk/lite-erp">Open Lite ERP ›</a>` : ""}<a data-a="me" data-k="leave">Apply leave</a><a data-a="me" data-k="att">Attendance request</a><a data-a="me" data-k="list">My leave &amp; requests</a>
				<a data-a="pw">Change password</a><a data-a="settings">Settings</a><a data-a="about">About SBI Office</a><a data-a="logout" class="r">Log out</a></div>
			<div class="sbo-wrap">${inner}<div class="sbo-ver" data-a="about">SBI Office ${NATIVE ? "app " + esc(APP_VER) + " · " : ""}version ${WEB_VER} · ${WEB_DATE}</div></div>
			<nav class="sbo-nav">${tabs.map((t) => `<a data-a="tab" data-t="${t[0]}" class="${S.tab === t[0] ? "on" : ""}">${t[2]}${t[1]}</a>`).join("")}</nav>`;
	}
	// punching for someone else is not offered: HR marks attendance in Lite ERP → HR → Attendance
	function picker() { return ""; }
	function isLateNoPunch() {
		const d = S.d || {}, o = d.office || {};
		if (!d.employee || d.is_holiday || d.on_leave || (d.logs || []).length || !o.in_time || S.asEmp) return false;
		const [h, m] = o.in_time.split(":").map(Number); const x = new Date(); x.setHours(h, m + (Number(o.grace) || 30), 0, 0);
		return Date.now() >= x.getTime();
	}
	// first screen: the punch – who, status, the big button, GPS and office times
	function viewPunch() {
		const d = S.d, e = d.employee, o = d.office || {};
		if (!e && d.is_manager) return `<div class="sbo-card"><h3>Your login is not linked to an employee</h3><div class="sbo-mut">Your login (${esc(d.user)}) has no Employee record, so there is nothing to punch.
			Open <b>Team</b> to see everyone's attendance. To mark attendance for someone who could not punch, use <b>Lite ERP → HR → Attendance</b>.</div>
			<div class="sbo-row"><button class="sbo-btn" data-a="tab" data-t="team">Open Team</button>${d.lite_ok ? `<a class="sbo-btn" href="/desk/lite-erp" style="text-decoration:none">Open Lite ERP</a>` : ""}</div></div>`;
		if (!e) return `<div class="sbo-card"><h3>Your login is not linked to an employee</h3>
			<div class="sbo-mut">To punch, HR must open your <b>Employee</b> record and put your login (<b>${esc(d.user)}</b>) in the <b>User ID</b> field. Then reload this app.</div></div>`;
		const next = d.next || "IN";
		const ini = (e.employee_name || "?").split(" ").map((x) => x[0]).join("").slice(0, 2).toUpperCase();
		const logs = d.logs || [];
		const firstIn = logs.find((l) => l.log_type === "IN");
		const lastOut = logs.filter((l) => l.log_type === "OUT").pop();
		const hr = new Date().getHours();
		const hello = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
		const status = !logs.length ? (d.on_leave ? ["On leave today", "a"] : d.is_holiday ? ["Holiday today", "a"] : ["Not punched in yet", "r"])
			: next === "OUT" ? ["In office since " + (firstIn ? firstIn.t : ""), "g"] : next === "DONE" ? ["Today's attendance is complete · IN " + (firstIn ? firstIn.t : "") + " · OUT " + (lastOut ? lastOut.t : ""), "n"] : ["Punched out at " + (lastOut ? lastOut.t : ""), "n"];
		let h = picker();
		h += appBanner().replace(/<div class="sbo-row"[^]*?<\/div>/, "");
		if (isLateNoPunch()) h += `<div class="sbo-card sbo-late"><h3>⏰ You have not punched IN today</h3>
			<div class="sbo-mut">Office started at <b>${esc(o.in_time)}</b>. If you are at work, punch IN now. If you are on leave today, kindly apply leave.</div>
			<div class="sbo-row"><button class="sbo-btn pri" data-a="open">Punch IN now</button><button class="sbo-btn" data-a="me" data-k="leave">Apply leave</button>
			<button class="sbo-btn" data-a="me" data-k="att">Attendance request</button></div></div>`;
		if (!o.set) h += `<div class="sbo-banner warn">The office place is not set yet. ${d.is_manager ? "Open Team → Office place, stand inside the office and press “Set office here”." : "Ask HR to set it."}</div>`;
		h += `<div class="sbo-card sbo-hero">
			<div class="sbo-who"><div class="sbo-av">${e.image ? `<img src="${esc(e.image)}" alt="">` : esc(ini)}</div>
				<div style="min-width:0"><div class="sbo-mut">${hello},</div><div class="sbo-name">${esc(e.employee_name)}</div>
				<div class="sbo-mut">${esc([e.designation, e.department].filter(Boolean).join(" · ") || e.name)}</div></div></div>
			<div class="sbo-status ${status[1]}"><i></i>${esc(status[0])}${d.hours ? ` · ${d.hours.toFixed(1)} h` : ""}</div>
			<div class="sbo-punch">${next === "DONE" ? `<div class="sbo-ring done"><i class="sbo-ring-tick">✓</i><b>Day complete</b><small>IN and OUT recorded</small></div>`
				: `<button class="sbo-ring ${next === "OUT" ? "out" : ""}" data-a="open">${ICON.finger}<b>PUNCH ${next}</b><span>tap · selfie + location</span></button>`}</div>
			<div class="sbo-gps" data-gps></div>
			<div class="sbo-shift"><div><b>${esc(o.in_time || "–")}</b><span>office starts</span></div><div><b>${esc(o.out_time || "–")}</b><span>office ends</span></div>
				<div><b>${d.month || 0}</b><span>days this month</span></div></div>
			${e.face_check && !e.face_ready && !S.asEmp ? `<div class="sbo-note sbo-mut">📸 Before the first punch the app records your face once (front, left, right) – 20 seconds.</div>` : ""}</div>`;
		const quick = [["tab", "month", "📅", "My month"], ["me", "leave", "🌴", "Apply leave"], ["me", "att", "📝", "Attendance request"], ["me", "list", "📋", "My requests"]];
		if ((d.sites || []).length) quick[0] = ["tab", "site", "🏗", "Site"];
		h += `<div class="sbo-quick">${quick.map((x) => `<a data-a="${x[0]}" ${x[0] === "tab" ? `data-t="${x[1]}"` : `data-k="${x[1]}"`}><span>${x[2]}</span>${esc(x[3])}</a>`).join("")}</div>`;
		return h + viewToday(true);
	}
	// second screen: today's punches, holidays, face record, phone set-up
	function viewToday() {
		const d = S.d, e = d.employee;
		if (!e) return "";
		const logs = d.logs || [];
		let h = "";
		if (!NATIVE && "Notification" in window && !(IOS && !STANDALONE) && (Notification.permission === "default" || (WEBPUSH && Notification.permission === "granted" && !webPushOn())))
			h += `<div class="sbo-banner info">🔔 <span>Get punch reminders and alerts on this ${IOS ? "iPhone" : "phone"}, even when SBI Office is closed.</span><button class="sbo-btn sm pri" data-a="notify">Turn on</button></div>`;
		if (IOS && !STANDALONE) h += `<div class="sbo-banner warn">🔔 <span><b>iPhone notifications:</b> add SBI Office to the Home Screen first (Safari → Share → Add to Home Screen). Open it from the Home Screen and tap <b>Turn on</b> for notifications.</span></div>`;
		if (d.is_holiday) h += `<div class="sbo-banner info">Today is a holiday. You can still punch if you are working.</div>`;
		h += `<div class="sbo-card"><h3>🕘 Today's punches <span class="sbo-mut">${esc(new Date().toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" }))}</span></h3>${logs.length ? `<ul class="sbo-tl">${logs.map((l) => `<li><span class="sbo-tag ${l.log_type === "OUT" ? "out" : ""}">${esc(l.log_type)}</span>
			<span class="t">${esc(l.t)}</span><span class="m">${l.distance ? km(l.distance) + " from office" : ""}${l.within === 0 ? ` <span class="sbo-pill r">outside</span>` : ""}
			${l.address ? `<br>📍 ${esc(l.address)}` : ""}${l.photo ? `<br><a href="${esc(l.photo)}" target="_blank">selfie</a>` : ""}${l.latitude ? ` · <a href="https://maps.google.com/?q=${l.latitude},${l.longitude}" target="_blank">map</a>` : ""}</span></li>`).join("")}</ul>`
			: `<div class="sbo-mut">No punch yet today.</div>`}</div>`;
		if (PUSH || (WEBPUSH && webPushOn())) h += `<div class="sbo-row" style="justify-content:flex-end;margin:-4px 0 6px"><button class="sbo-btn sm" data-a="pushtest">🔔 Test notification</button></div>`;
		if (!NATIVE && /android/i.test(navigator.userAgent || "")) h += `<div class="sbo-banner info">📱 Install the SBI Office Android app for punch reminders.<a class="sbo-btn sm pri" href="${APK}" download>Download</a></div>`;
		if (IOS && !STANDALONE) h += `<div class="sbo-banner info">📱 <span><b>Install on iPhone:</b> open this page in <b>Safari</b>, tap <b>Share</b> (□↑) → <b>Add to Home Screen</b> → Add. SBI Office then opens like an app.</span></div>`;
		const hn = d.holidays_next || [];
		if (hn.length || d.is_manager) h += `<div class="sbo-card"><h3>🗓 Next holidays ${d.is_manager ? `<a class="sbo-mut" data-a="tab" data-t="team">Add / remove ›</a>` : ""}</h3>
			${hn.length ? `<ul class="sbo-hl">${hn.map((x) => `<li><b>${esc(dmy(x.d))}</b> <span class="sbo-mut">${esc(new Date(x.d + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" }))}</span> ${esc(x.description)}</li>`).join("")}</ul>` : `<div class="sbo-mut">No holidays added yet.</div>`}</div>`;
		h += e.enrolled ? `<div class="sbo-card"><h3>Face record <span class="sbo-mut">${esc(e.sbi_face_on ? "taken " + e.sbi_face_on : "")}</span></h3>
			<div class="sbo-faces">${["front", "left", "right"].map((k) => e["sbi_face_" + k] ? `<a href="${esc(e["sbi_face_" + k])}" target="_blank"><img src="${esc(e["sbi_face_" + k])}" alt=""><i>${k}</i></a>` : "").join("")}</div>
			${e.face_check ? `<div class="sbo-mut" style="margin-top:6px">${e.face_ready ? "✅ Face check is on: every punch selfie is matched with these photos." : "Face check needs these photos once more – taken at your next punch."}</div>` : ""}
			${d.is_manager ? `<div class="sbo-row"><button class="sbo-btn sm" data-a="resetface">Retake face photos</button></div>` : ""}</div>`
			: `<div class="sbo-banner info">📸 First punch: the app takes 3 face photos (front, left, right) for your record. It takes 20 seconds.</div>`;
		return h;
	}
	function viewMonth() {
		const m = S.month;
		if (!m) return `<div class="sbo-card"><div class="sbo-mut">Loading…</div></div>`;
		const days = m.days || [];
		return `<div class="sbo-card"><h3>My salary month <span class="sbo-mut">${dmy(m.from)} – ${dmy(m.to)}</span></h3>
			<div class="sbo-row" style="margin:0 0 10px"><button class="sbo-btn sm" data-a="mprev">‹ Previous</button>${m.back ? `<button class="sbo-btn sm" data-a="mnext">Next ›</button>` : ""}</div>
			<div class="sbo-sum"><div><b>${days.length}</b><span>days present</span></div><div><b>${(m.hours || 0).toFixed(1)}</b><span>hours</span></div><div><b>${m.late || 0}</b><span>late days</span></div></div>
			${days.length ? `<table class="sbo-tbl"><thead><tr><th>Date</th><th>In</th><th>Out</th><th class="r">Hours</th></tr></thead><tbody>
			${days.map((r) => `<tr><td>${dmy(r.d)}</td><td>${esc(r.first_in || "–")}${r.late ? ` <span class="sbo-pill a">late</span>` : ""}</td>
				<td>${esc(r.last_out || "–")}${r.outside ? ` <span class="sbo-pill r">outside</span>` : ""}</td><td class="r">${r.hours ? r.hours.toFixed(2) : "–"}</td></tr>`).join("")}</tbody></table>`
			: `<div class="sbo-mut">No punches in this month.</div>`}</div>`;
	}
	// ---- holidays: HR / owner add and remove them here
	function viewHolidays() {
		const H = S.hol;
		if (!H) { if (!S.holBusy) { S.holBusy = 1; holAction("holidays", {}); } return `<div class="sbo-card"><h3>🗓 Holidays</h3><div class="sbo-mut">Loading…</div></div>`; }
		const today = ymd(new Date());
		const yr = new Date().getFullYear();
		const lists = H.lists || [];
		const cur = lists.find((l) => l.name === H.list);
		const rows = (H.rows || []).filter((r) => S.holAll || r.d >= today);
		const named = rows.filter((r) => !r.weekly_off), weekly = rows.filter((r) => r.weekly_off);
		const hasNext = lists.some((l) => l.from_date <= (yr + 1) + "-01-01" && l.to_date >= (yr + 1) + "-01-01");
		let h = `<div class="sbo-card"><h3>🗓 Holidays <span class="sbo-mut">HR / owner</span></h3>`;
		if (!lists.length) return h + `<div class="sbo-mut">No holiday list yet.</div><div class="sbo-row"><button class="sbo-btn pri" data-a="hol-new" data-y="${yr}">Create holiday list for ${yr}</button></div></div>`;
		h += `<div class="sbo-rp-f"><select id="sbo-hol-l">${lists.map((l) => `<option value="${esc(l.name)}" ${l.name === H.list ? "selected" : ""}>${esc(l.name)}${l.is_default ? " (company default)" : ""}</option>`).join("")}</select></div>
			${cur ? `<div class="sbo-mut">Covers ${esc(dmy(cur.from_date))} to ${esc(dmy(cur.to_date))}. Staff are not reminded and not marked absent on these days.</div>` : ""}
			<div class="sbo-rp-f" style="margin-top:8px"><input type="date" id="sbo-hol-d" min="${cur ? esc(cur.from_date) : ""}" max="${cur ? esc(cur.to_date) : ""}">
				<input id="sbo-hol-n" placeholder="Holiday name, e.g. Pongal"><button class="sbo-btn pri" data-a="hol-add">Add holiday</button></div>
			<ul class="sbo-hl">${named.length ? named.map((r) => `<li><b>${esc(dmy(r.d))}</b> <span class="sbo-mut">${esc(new Date(r.d + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" }))}</span> ${esc(r.description)}
				${r.d >= today ? `<a class="sbo-x" data-a="hol-del" data-d="${esc(r.d)}" title="Remove">✕</a>` : ""}</li>`).join("") : `<li class="sbo-mut">No ${S.holAll ? "" : "coming "}festival holidays in this list.</li>`}</ul>
			<div class="sbo-mut">Weekly offs: ${weekly.length} ${S.holAll ? "" : "coming "}day(s)${weekly.length ? " (" + esc([...new Set(weekly.map((w) => w.description))].join(", ")) + ")" : ""}.
				<a data-a="hol-week" data-w="Sunday">+ all Sundays</a> · <a data-a="hol-week" data-w="Saturday">+ all Saturdays</a> · <a data-a="hol-all">${S.holAll ? "show coming only" : "show past too"}</a></div>
			${!hasNext && new Date().getMonth() >= 9 ? `<div class="sbo-row"><button class="sbo-btn" data-a="hol-new" data-y="${yr + 1}">New list for ${yr + 1}</button></div>` : ""}</div>`;
		return h;
	}
	async function holAction(act, args) {
		try {
			const r = await call(act, Object.assign({ holiday_list: (S.hol || {}).list || "" }, args || {}));
			S.hol = r.holiday_admin || S.hol;
			if (act === "holiday_add") toast("Holiday added", "ok");
			else if (act === "holiday_remove") toast("Holiday removed", "ok");
			else if (act === "holiday_weekly") toast((r.added || 0) + " day(s) added", "ok");
			else if (act === "holiday_list_new") toast("Holiday list ready", "ok");
		} catch (e) { toast(e.message || "Could not change the holidays", "warn"); if (!S.hol) S.hol = { lists: [], rows: [] }; }
		S.holBusy = 0;
		if (S.tab === "team") render();
		if (act !== "holidays") load().catch(() => {});
	}

	// ---- attendance & usage report (any dates)
	function repRange(p) {
		const t = new Date(); const y = t.getFullYear(), m = t.getMonth(), sd = Math.max(1, Math.min(28, Number((S.d || {}).start_day) || 1));
		if (p === "last") return [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m, 0))];
		if (p === "salary") { const s0 = t.getDate() >= sd ? new Date(y, m, sd) : new Date(y, m - 1, sd); return [ymd(s0), ymd(new Date(s0.getFullYear(), s0.getMonth() + 1, sd - 1))]; }
		if (p === "lastsalary") { const s0 = t.getDate() >= sd ? new Date(y, m - 1, sd) : new Date(y, m - 2, sd); return [ymd(s0), ymd(new Date(s0.getFullYear(), s0.getMonth() + 1, sd - 1))]; }
		if (p === "year") { const fy = m >= 3 ? y : y - 1; return [fy + "-04-01", ymd(t)]; }
		return [ymd(new Date(y, m, 1)), ymd(new Date(y, m + 1, 0))];
	}
	function niceRoute(r) {
		r = String(r || "");
		const p = r.split("/");
		const low = (p[0] || "").toLowerCase();
		if (low === "form" || low === "list" || low === "query-report" || low === "app") return (p[1] || "") + (low === "form" ? " (form)" : low === "list" ? " (list)" : low === "query-report" ? " (report)" : "");
		if (low === "workspaces") return (p[1] || "") + " (workspace)";
		return r;
	}
	function fmtN(v) { v = Number(v || 0); return v % 1 ? v.toFixed(1) : String(v); }
	function viewReport() {
		if (!S.rp) { const r = repRange("month"); S.rp = { preset: "month", from: r[0], to: r[1] }; }
		const R = S.rep;
		const presets = [["month", "This month"], ["last", "Last month"], ["salary", "Salary month"], ["lastsalary", "Last salary month"], ["year", "This year (Apr–)"], ["custom", "Custom dates"]];
		let h = `<div class="sbo-card"><h3>📊 Attendance report <span class="sbo-mut">present · absent · leave · holidays · logins · pages</span></h3>
			<div class="sbo-rp-f"><select id="sbo-rp-p">${presets.map((p) => `<option value="${p[0]}" ${S.rp.preset === p[0] ? "selected" : ""}>${p[1]}</option>`).join("")}</select>
				<input type="date" id="sbo-rp-from" value="${esc(S.rp.from)}"><input type="date" id="sbo-rp-to" value="${esc(S.rp.to)}">
				<button class="sbo-btn pri" data-a="rp-show">Show</button>${R ? `<button class="sbo-btn" data-a="rp-csv">⬇ Excel (CSV)</button>` : ""}</div>`;
		if (S.rpBusy) h += `<div class="sbo-mut">Working…</div>`;
		if (R) {
			const T = R.total || {};
			h += `<div class="sbo-mut" style="margin:6px 0">${esc(fd(R.from))} – ${esc(fd(R.to))}${R.upto < R.to ? ` · counted up to today (${esc(fd(R.upto))})` : ""} · ${R.rows.length} employees</div>
				<div class="sbo-sum rp">
					<div><b>${fmtN(T.present)}</b><span>present days</span></div><div><b class="${T.absent ? "neg" : ""}">${fmtN(T.absent)}</b><span>absent days</span></div>
					<div><b>${fmtN(T.leave)}</b><span>leave days</span></div><div><b>${fmtN(T.late)}</b><span>late days</span></div>
					<div><b>${fmtN(T.hours)}</b><span>hours</span></div><div><b>${fmtN(T.logins)}</b><span>logins</span></div></div>
				<div class="sbo-scroll"><table class="sbo-tbl rp"><thead><tr><th>Employee</th><th>Work days</th><th>Present</th><th>Absent</th><th>Leave</th><th>Holidays</th><th>Late</th><th>Hours</th><th>Logins</th><th>Most visited</th></tr></thead><tbody>
				${R.rows.map((r, i) => `<tr data-a="rp-row" data-i="${i}" style="cursor:pointer"><td><b>${esc(r.employee_name)}</b><div class="sbo-mut">${esc(r.employee_number || r.employee)}${r.designation ? " · " + esc(r.designation) : ""}${r.status !== "Active" ? " · " + esc(r.status) : ""}</div></td>
					<td>${r.work_days}</td><td><b>${fmtN(r.present)}</b></td><td>${r.absent ? `<span class="sbo-pill r">${fmtN(r.absent)}</span>` : "0"}</td><td>${fmtN(r.leave)}</td><td>${r.holidays}</td>
					<td>${r.late ? `<span class="sbo-pill a">${r.late}</span>` : "0"}</td><td>${fmtN(r.hours)}</td>
					<td>${r.user_id ? r.logins : `<span class="sbo-pill a">no login</span>`}</td><td>${r.top_pages.length ? esc(niceRoute(r.top_pages[0].route)) + ` <span class="sbo-mut">×${r.top_pages[0].n}</span>` : "–"}</td></tr>
					${S.rpOpen === i ? `<tr class="rp-x"><td colspan="10"><div class="rp-d"><div><b>Last login:</b> ${r.last_login ? esc(r.last_login.replace("T", " ")) : "–"} · <b>Pages opened:</b> ${r.page_views}${r.outside ? ` · <b>Punches outside office:</b> ${r.outside}` : ""}</div>
						${r.top_pages.length ? `<ol>${r.top_pages.map((p) => `<li>${esc(niceRoute(p.route))} <span class="sbo-mut">× ${p.n}</span></li>`).join("")}</ol>` : `<div class="sbo-mut">No pages opened in these dates.</div>`}
						</div></td></tr>` : ""}`).join("")}</tbody></table></div>
				<div class="sbo-mut" style="margin-top:6px">Present = punched IN or marked present (half day = ½). Absent = working day with no punch, no leave and no approved request. Pages = Lite ERP screens, ERPNext pages and SBI Office opened by the employee's login (kept 400 days).</div>`;
		}
		return h + `</div>`;
	}
	function fd(s) { const p = String(s || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "-" + p[1] + "-" + p[0] : s; }
	async function loadReport() {
		const f = ($("#sbo-rp-from") || {}).value || S.rp.from, t = ($("#sbo-rp-to") || {}).value || S.rp.to;
		if (!f || !t) { toast("Choose both dates", "warn"); return; }
		if (t < f) { toast("The To date is before the From date", "warn"); return; }
		S.rp.from = f; S.rp.to = t; S.rpBusy = 1; S.rpOpen = -1; render();
		try { const r = await call("report", { from_date: f, to_date: t }); S.rep = r.report; }
		catch (e) { toast(e.message || "Could not load the report", "warn"); }
		S.rpBusy = 0; render();
	}
	function reportCsv() {
		const R = S.rep; if (!R) return;
		const q = (v) => '"' + String(v === null || v === undefined ? "" : v).replace(/"/g, '""') + '"';
		const head = ["Employee", "ID No.", "Designation", "Status", "Work days", "Present", "Absent", "Leave", "Holidays", "Late days", "Hours", "Punches outside", "Logins", "Last login", "Pages opened", "Most visited pages"];
		const lines = [head.map(q).join(",")];
		R.rows.forEach((r) => lines.push([r.employee_name, r.employee_number || r.employee, r.designation, r.status, r.work_days, r.present, r.absent, r.leave, r.holidays, r.late, r.hours, r.outside,
			r.logins, r.last_login, r.page_views, r.top_pages.map((p) => niceRoute(p.route) + " x" + p.n).join("; ")].map(q).join(",")));
		const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob); a.download = "SBI-attendance-" + R.from + "-to-" + R.to + ".csv";
		document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
	}
	// app update / test notification (punch page and team page)
	function appBanner() {
		let h = "";
		if (NEED_UPDATE) h += `<div class="sbo-banner warn">📲 <span><b>New app version ${LATEST_APP}:</b> tapping a reminder opens the punch, tapping the attendance alert opens the report. Download and install it over this one.</span><a class="sbo-btn sm pri" href="${APK_EXT}" target="_blank" rel="noopener" data-a="dlapk">Update</a></div>`;
		if (PUSH || (WEBPUSH && webPushOn())) h += `<div class="sbo-row" style="justify-content:flex-end;margin:-4px 0 6px"><button class="sbo-btn sm" data-a="pushtest">🔔 Test notification</button></div>`;
		return h;
	}
	async function pushTest(btn) {
		btn.disabled = true;
		try {
			await call("push_test");
			try { if (NATIVE) NATIVE.startPush(); } catch (e) { /* ignore */ }
			toast("Test sent. The phone should ring in a few seconds. If nothing comes, allow notifications for SBI Office in the phone settings.", "ok");
		} catch (e) { toast(e.message || "Could not send the test."); }
		setTimeout(() => { btn.disabled = false; }, 8000);
	}
	function viewTeam() {
		const d = S.d, o = d.office || {}, team = d.team || [];
		const inn = team.filter((t) => t.last_type === "IN").length;
		let h = appBanner() + `<div class="sbo-card"><h3>Team today <span class="sbo-mut">${inn} in · ${team.filter((t) => t.punches).length}/${team.length} punched</span></h3>
			<table class="sbo-tbl"><thead><tr><th>Name</th><th>In</th><th>Out</th><th>Status</th></tr></thead><tbody>
			${team.map((t) => `<tr><td><b>${esc(t.employee_name)}</b><div class="sbo-mut">${esc(t.designation || t.employee)}</div></td><td>${esc(t.first_in || "–")}</td><td>${esc(t.last_out || "–")}</td>
				<td>${!t.punches ? (t.user_id ? `<span class="sbo-pill">not punched</span>` : `<span class="sbo-pill a">no login</span>`) : t.last_type === "IN" ? `<span class="sbo-pill g">in office</span>` : `<span class="sbo-pill">left</span>`}
				${t.outside ? ` <span class="sbo-pill r">${t.outside} outside</span>` : ""}</td></tr>`).join("")}</tbody></table>
			<div class="sbo-mut" style="margin-top:8px">Someone could not punch? Mark their attendance in Lite ERP → HR → Attendance${d.lite_ok ? ` (<a href="/desk/lite-erp">open</a>)` : " on a computer"}.</div></div>`;
		h += viewReport();
		h = viewHolidays() + h;
		h += `<div class="sbo-card"><h3>Office place <span class="sbo-mut">HR / owner</span></h3>
			<div class="sbo-mut">${o.set ? `${esc(o.name || "Office")} · ${Number(o.lat).toFixed(6)}, ${Number(o.lng).toFixed(6)} · allowed area ${o.radius} m ·
				<a href="https://maps.google.com/?q=${o.lat},${o.lng}" target="_blank">map</a>` : "Not set yet. Stand inside the office and press “Set office here”."}</div>
			<div class="sbo-gps" data-gps></div>
			<label>Office name</label><input id="sbo-oname" value="${esc(o.name || "")}" placeholder="e.g. Head office">
			<label>Allowed area (metres)</label><input id="sbo-orad" type="number" min="20" step="10" value="${o.radius || 200}">
			<div class="sbo-row"><button class="sbo-btn pri" data-a="setoffice">📍 Set office here</button></div>
			</div>
			<div class="sbo-card"><h3>⚙ Settings <span class="sbo-mut">HR / owner</span></h3>
			<div class="sbo-sum" style="grid-template-columns:1fr 1fr">
				<div><label style="margin:0">Office starts at</label><input id="sbo-in" type="time" value="${esc(o.in_time || "09:30")}"></div>
				<div><label style="margin:0">Office ends at</label><input id="sbo-out" type="time" value="${esc(o.out_time || "18:30")}"></div>
				<div><label style="margin:0">Late after (minutes)</label><input id="sbo-grace" type="number" min="0" max="240" value="${o.grace || 0}"></div>
				<div><label style="margin:0">Reminder before (minutes)</label><input id="sbo-rem" type="number" min="0" max="120" value="${o.reminder || 0}"></div>
				<div><label style="margin:0">Salary month starts on day</label><input id="sbo-sd" type="number" min="1" max="28" value="${d.start_day || 1}"></div>
				<div><label style="margin:0">Allowed area (metres)</label><input id="sbo-rad2" type="number" min="20" step="10" value="${o.radius || 200}"></div></div>
			<label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-size:13.5px"><input type="checkbox" id="sbo-block" style="width:auto" ${o.block ? "checked" : ""}> Allow punch only inside the office area</label>
			<div class="sbo-row"><button class="sbo-btn pri" data-a="savesettings">Save settings</button></div>
			<div class="sbo-mut" style="margin-top:6px">Tap a name in “Team today” to open that employee and punch for them.</div></div>
			<div class="sbo-card"><h3>📱 Android app</h3><div class="sbo-mut">Share this link with staff. They open it on their Android phone, install, and log in once.</div>
				<div class="sbo-row"><input readonly value="${esc(location.origin + APK)}" onclick="this.select()"><a class="sbo-btn pri" href="${NATIVE ? APK_EXT : APK}" ${NATIVE ? 'target="_blank" rel="noopener"' : "download"}>Download APK</a>
				<button class="sbo-btn" data-a="sharelink" data-u="${esc(location.origin + APK)}" data-t="SBI Office Android app">Share</button></div></div>
			<div class="sbo-card"><h3>🍎 iPhone app</h3><div class="sbo-mut">Share this link with staff who use an iPhone. They add it to the Home Screen once; then SBI Office opens like an app, full screen, with its own icon.</div>
				<div class="sbo-row"><input readonly value="${esc(location.origin + "/sbi_office")}" onclick="this.select()">
				<button class="sbo-btn pri" data-a="sharelink" data-u="${esc(location.origin + "/sbi_office")}" data-t="SBI Office for iPhone">Share link</button></div>
				<ol class="sbo-steps"><li>Open the link in <b>Safari</b> (not Chrome or WhatsApp's browser).</li>
					<li>Log in with the user id and password.</li>
					<li>Tap <b>Share</b> (□↑) at the bottom → <b>Add to Home Screen</b> → <b>Add</b>.</li>
					<li>Open <b>SBI Office</b> from the Home Screen and allow <b>Location</b> and <b>Camera</b> when asked.</li></ol>
				<div class="sbo-mut">Notifications (iOS 16.4 or newer): after opening SBI Office from the Home Screen, tap <b>Turn on</b> in the 🔔 box and <b>Allow</b>. Reminders and attendance alerts then come even when the app is closed.</div></div>`;
		return h;
	}
	function render() {
		if (!S.d) return;
		const body = S.tab === "month" ? viewMonth() : S.tab === "team" && S.d.is_manager ? viewTeam() : S.tab === "site" ? viewSite() : viewPunch();
		$("#sbo").innerHTML = shell(body);
		clock();
		gpsPaint();
	}
	function clock() {
		const n = new Date();
		const t = $("#sbo-time"), d = $("#sbo-date");
		if (t) t.textContent = n.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
		if (d) d.textContent = n.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" });
	}

	// ---------------------------------------------------------------- camera + punch
	// ---- photo helpers: GPS stamp burnt into the picture + GPS / time written into the JPEG (EXIF)
	function exifJpeg(dataUrl, m) {
		try {
			const bin = atob(dataUrl.split(",")[1]);
			const jpg = new Uint8Array(bin.length);
			for (let i = 0; i < bin.length; i++) jpg[i] = bin.charCodeAt(i);
			const asc = (s) => { const a = []; for (const ch of String(s)) { const c = ch.charCodeAt(0); a.push(c > 31 && c < 127 ? c : 63); } a.push(0); return a; };
			const u16 = (n) => [n & 255, (n >>> 8) & 255];
			const u32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
			const rat = (num, den) => u32(Math.round(num)).concat(u32(den));
			const dms = (v) => { v = Math.abs(v); const d = Math.floor(v), mm = Math.floor((v - d) * 60), ss = ((v - d) * 60 - mm) * 60; return rat(d, 1).concat(rat(mm, 1), rat(ss * 1000, 1000)); };
			const block = (entries, start) => {
				const head = u16(entries.length), data = [];
				const dataOff = start + 2 + 12 * entries.length + 4;
				entries.forEach(([tag, type, count, val]) => {
					head.push(...u16(tag), ...u16(type), ...u32(count));
					if (val.length <= 4) { const v = val.slice(); while (v.length < 4) v.push(0); head.push(...v); }
					else { head.push(...u32(dataOff + data.length)); data.push(...val); if (data.length % 2) data.push(0); }
				});
				return head.concat([0, 0, 0, 0], data);
			};
			const dt = m.when;
			const p2 = (n) => ("0" + n).slice(-2);
			const stamp = dt.getFullYear() + ":" + p2(dt.getMonth() + 1) + ":" + p2(dt.getDate()) + " " + p2(dt.getHours()) + ":" + p2(dt.getMinutes()) + ":" + p2(dt.getSeconds());
			const tz = -dt.getTimezoneOffset(), tzs = (tz >= 0 ? "+" : "-") + p2(Math.floor(Math.abs(tz) / 60)) + ":" + p2(Math.abs(tz) % 60);
			const desc = asc(m.desc || "SBI Office");
			const ifd0 = (ex, gp) => [[0x010E, 2, desc.length, desc], [0x010F, 2, 11, asc("SBI Office")], [0x0131, 2, 11, asc("SBI Office")],
				[0x0132, 2, 20, asc(stamp)], [0x8769, 4, 1, u32(ex)]].concat(m.lat !== undefined ? [[0x8825, 4, 1, u32(gp)]] : []);
			const exif = [[0x9003, 2, 20, asc(stamp)], [0x9011, 2, 7, asc(tzs)]];
			let b0 = block(ifd0(0, 0), 8);
			const exOff = 8 + b0.length;
			const bE = block(exif, exOff);
			const gpOff = exOff + bE.length;
			b0 = block(ifd0(exOff, gpOff), 8);
			let bG = [];
			if (m.lat !== undefined) {
				const gd = dt.getUTCFullYear() + ":" + p2(dt.getUTCMonth() + 1) + ":" + p2(dt.getUTCDate());
				const gps = [[0x0000, 1, 4, [2, 3, 0, 0]], [0x0001, 2, 2, asc(m.lat >= 0 ? "N" : "S")], [0x0002, 5, 3, dms(m.lat)],
					[0x0003, 2, 2, asc(m.lng >= 0 ? "E" : "W")], [0x0004, 5, 3, dms(m.lng)],
					[0x0007, 5, 3, rat(dt.getUTCHours(), 1).concat(rat(dt.getUTCMinutes(), 1), rat(dt.getUTCSeconds(), 1))],
					[0x001D, 2, 11, asc(gd)], [0x001F, 5, 1, rat((m.acc || 0) * 10, 10)]];
				bG = block(gps, gpOff);
			}
			const tiff = [0x49, 0x49, 0x2A, 0x00, 8, 0, 0, 0].concat(b0, bE, bG);
			const len = 2 + 6 + tiff.length;
			const app1 = [0xFF, 0xE1, (len >> 8) & 255, len & 255, 0x45, 0x78, 0x69, 0x66, 0, 0].concat(tiff);
			const out = new Uint8Array(jpg.length + app1.length);
			out.set(jpg.subarray(0, 2), 0); out.set(app1, 2); out.set(jpg.subarray(2), 2 + app1.length);
			let s = "";
			for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
			return "data:image/jpeg;base64," + btoa(s);
		} catch (e) { return dataUrl; }
	}
	function grab(maxW) {
		const v = $("#sbo-video");
		if (!S.stream || !v || !v.videoWidth) return null;
		const z = S.zoom > 1 ? S.zoom : 1;   // zoom out (below 1×) keeps the whole picture
		const sw = v.videoWidth / z, sh = v.videoHeight / z;
		const ccx = S.cx === null ? v.videoWidth / 2 : S.cx, ccy = S.cy === null ? v.videoHeight / 2 : S.cy;
		const sx = Math.max(0, Math.min(v.videoWidth - sw, ccx - sw / 2)), sy = Math.max(0, Math.min(v.videoHeight - sh, ccy - sh / 2));
		const w = Math.min(maxW, Math.round(sw) || maxW), h = Math.round(w * sh / sw);
		const c = document.createElement("canvas");
		c.width = w; c.height = h;
		const g = c.getContext("2d");
		g.translate(w, 0); g.scale(-1, 1); g.drawImage(v, sx, sy, sw, sh, 0, 0, w, h); g.setTransform(1, 0, 0, 1, 0, 0);
		return { c: c, g: g, w: w, h: h };
	}
	function wrapLines(g, text, maxW) {
		const words = String(text).split(" "), out = [];
		let line = "";
		words.forEach((wd) => {
			const t = line ? line + " " + wd : wd;
			if (g.measureText(t).width > maxW && line) { out.push(line); line = wd; } else line = t;
		});
		if (line) out.push(line);
		return out;
	}
	function snapPhoto() {
		const f = grab(1080);
		if (!f) return "";
		const { c, g, w, h } = f;
		const e = S.d.employee || {}, o = S.d.office || {}, p = S.pos, dd = distTo(o, p), now = new Date(), next = S.d.next || "IN";
		const base = Math.max(14, Math.round(w / 40));
		const pad = Math.round(base * 0.8);
		const when = now.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }) + "  " +
			now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) + "  GMT" + (-now.getTimezoneOffset() >= 0 ? "+" : "-") +
			("0" + Math.floor(Math.abs(now.getTimezoneOffset()) / 60)).slice(-2) + ":" + ("0" + Math.abs(now.getTimezoneOffset()) % 60).slice(-2);
		const tl = (S.d.logs || []).map((l) => l.log_type + " " + l.t).concat([next + " " + now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false })]);
		const rows = [];
		g.font = "bold " + Math.round(base * 1.25) + "px Arial";
		rows.push({ t: (e.employee_name || "") + "  ·  PUNCH " + next, f: g.font, c: next === "OUT" ? "#fecaca" : "#bbf7d0" });
		g.font = "bold " + base + "px Arial";
		const A = S.addr || {};
		const ad1 = uniq([A.place, A.street]).join(", ");
		const ad2 = uniq([A.area, A.locality]).join(", ");
		const ad3 = uniq([A.city, A.state]).join(", ") + (A.pin ? " – " + A.pin : "");
		if (!S.addr) rows.push({ t: "Address not found (no internet for maps)", f: g.font, c: "#fff" });
		[ad1, ad2, ad3].forEach((ln) => { if (ln.trim()) wrapLines(g, ln, w - pad * 2).forEach((t) => rows.push({ t: t, f: g.font, c: "#fff" })); });
		g.font = base + "px Arial";
		rows.push({ t: p ? "Lat " + p.lat.toFixed(6) + "°  Long " + p.lng.toFixed(6) + "°  ±" + p.acc + " m" : "GPS not available", f: g.font, c: "#e5e7eb" });
		if (dd !== null) rows.push({ t: km(dd) + " from " + (o.name || "office") + (dd <= (o.radius || 200) + Math.min((p && p.acc) || 0, 100) ? "  (inside)" : "  (outside)"), f: g.font, c: "#e5e7eb" });
		rows.push({ t: when, f: g.font, c: "#e5e7eb" });
		wrapLines(g, "Today: " + tl.join("  →  "), w - pad * 2).forEach((t) => rows.push({ t: t, f: g.font, c: "#fde68a" }));
		const lh = Math.round(base * 1.45);
		const bh = rows.length * lh + pad * 1.6;
		g.fillStyle = "rgba(0,0,0,.62)"; g.fillRect(0, h - bh, w, bh);
		g.fillStyle = "#c8102e"; g.fillRect(0, h - bh, Math.max(6, Math.round(base * 0.35)), bh);
		let y = h - bh + pad + base;
		rows.forEach((r) => { g.font = r.f; g.fillStyle = r.c; g.fillText(r.t, pad + Math.round(base * 0.4), y); y += lh; });
		g.font = "bold " + Math.round(base * 0.9) + "px Arial"; g.fillStyle = "rgba(255,255,255,.85)";
		const tag = "SBI Office";
		g.fillText(tag, w - pad - g.measureText(tag).width, pad + base);
		const url = c.toDataURL("image/jpeg", 0.8);
		return exifJpeg(url, { when: now, lat: p ? p.lat : undefined, lng: p ? p.lng : undefined, acc: p ? p.acc : 0,
			desc: (e.employee_name || "") + " PUNCH " + next + " | " + addrText(S.addr).replace("\u2013", "-") + (p ? " | " + p.lat.toFixed(6) + "," + p.lng.toFixed(6) : "") });
	}
	function snapFace(side) {
		const f = grab(720);
		if (!f) return "";
		const { c, g, w, h } = f;
		const base = Math.max(13, Math.round(w / 42));
		g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(0, h - base * 2.2, w, base * 2.2);
		g.fillStyle = "#fff"; g.font = "bold " + base + "px Arial";
		g.fillText(((S.d.employee || {}).employee_name || "") + " · face record · " + side + " · " + new Date().toLocaleString("en-IN"), base * 0.7, h - base * 0.75);
		return c.toDataURL("image/jpeg", 0.82);
	}

	// ---- camera overlay: first time = face record (front, left, right), then the punch selfie
	const FACE_STEPS = [
		{ k: "front", t: "1 of 3 · Look straight at the camera", arrow: "◉" },
		{ k: "left", t: "2 of 3 · Turn your face a little to your LEFT", arrow: "◀" },
		{ k: "right", t: "3 of 3 · Turn your face a little to your RIGHT", arrow: "▶" },
	];
	function camMsg(t) { const m = $("#sbo-cam-msg"); if (m) m.innerHTML = t; }
	function setMode(mode) {
		S.mode = mode;
		const d = S.d, next = d.next || "IN", e = d.employee || {};
		const enroll = mode === "enroll";
		$("#sbo-cam-title").textContent = enroll ? "Face record (one time)" : "Punch " + next;
		$("#sbo-thumbs").classList.toggle("hide", !enroll);
		$("#sbo-reason-wrap").classList.toggle("hide", enroll);
		document.querySelectorAll("#sbo-cam [data-gps]").forEach((x) => x.classList.toggle("hide", enroll));
		const sh = $("#sbo-shutter");
		sh.classList.toggle("out", !enroll && next === "OUT");
		sh.classList.toggle("enroll", enroll);
		$("#sbo-save-face").classList.add("hide");
		showLive();
		if (enroll) {
			S.faces = S.faces || {};
			const step = FACE_STEPS.find((s) => !S.faces[s.k]);
			paintThumbs();
			if (step) {
				$("#sbo-arrow").textContent = step.arrow;
				$("#sbo-arrow").classList.toggle("hide", step.k === "front");
				camMsg(`<b>${esc(step.t)}</b><br>${esc(e.employee_name || "")} – we keep these 3 photos as your record. The app fits your face in the circle by itself (use <b>−</b> / <b>+</b> if needed). Then tap the button.`);
				sh.disabled = !S.stream;
			} else {
				$("#sbo-arrow").classList.add("hide");
				camMsg("<b>All 3 photos taken.</b> Tap a photo to take it again, or save.");
				sh.disabled = true;
				$("#sbo-save-face").classList.remove("hide");
			}
		} else {
			$("#sbo-arrow").classList.add("hide");
			camMsg("Look at the camera – your face is fitted into the circle automatically (use <b>−</b> / <b>+</b> if needed). Then tap the button.");
			gpsPaint();
		}
	}
	function paintThumbs() {
		$("#sbo-thumbs").innerHTML = FACE_STEPS.map((s) => `<div class="sbo-th ${S.faces[s.k] ? "ok" : ""}" data-a="refacet" data-k="${s.k}">
			${S.faces[s.k] ? `<img src="${S.faces[s.k]}" alt="">` : `<span>${s.arrow}</span>`}<i>${s.k}</i></div>`).join("");
	}
	function showLive() {
		S.shot = "";
		const im = $("#sbo-shot");
		if (im) im.classList.add("hide");
		$("#sbo-video").classList.remove("hide");
		$("#sbo-oval").classList.remove("hide");
		$("#sbo-retake").classList.add("hide");
		$("#sbo-spacer").classList.remove("hide");
		const zb = $("#sbo-zoombar");
		if (zb && S.stream) zb.classList.remove("hide");
	}
	// ---- camera zoom + auto fit: the face is found and zoomed / moved into the circle; the user can still zoom by hand
	const FACEAPI = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/dist/face-api.js";
	const FACEMODEL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model";
	let faceLib = null;
	function loadFaceApi() {
		if (faceLib) return faceLib;
		faceLib = new Promise((res) => {
			const go = async () => { try { await window.faceapi.nets.tinyFaceDetector.loadFromUri(FACEMODEL); res({ kind: "faceapi" }); } catch (e) { res(null); } };
			if (window.faceapi) { go(); return; }
			const s = document.createElement("script");
			s.src = FACEAPI; s.async = true;
			s.onload = go; s.onerror = () => res(null);
			document.head.appendChild(s);
		});
		return faceLib;
	}
	// face check: tiny face landmarks + the face-recognition model (about 6 MB, downloaded once and kept by the phone)
	let recLib = null;
	function loadFaceRec() {
		if (recLib) return recLib;
		recLib = (async () => {
			const base = await loadFaceApi();
			if (!base) return null;
			try {
				await Promise.all([window.faceapi.nets.faceLandmark68TinyNet.loadFromUri(FACEMODEL), window.faceapi.nets.faceRecognitionNet.loadFromUri(FACEMODEL)]);
				return true;
			} catch (e) { recLib = null; return null; }
		})();
		return recLib;
	}
	// the face "fingerprint" (128 numbers) of the face in front of the camera, or null when no clear face is seen
	async function faceDesc() {
		const v = $("#sbo-video");
		if (!v || !v.videoWidth || !(await loadFaceRec())) return null;
		for (const size of [320, 416]) {
			try {
				const r = await window.faceapi.detectSingleFace(v, new window.faceapi.TinyFaceDetectorOptions({ inputSize: size, scoreThreshold: 0.35 })).withFaceLandmarks(true).withFaceDescriptor();
				if (r && r.descriptor) return Array.prototype.map.call(r.descriptor, (x) => Math.round(x * 100000) / 100000);
			} catch (e) { /* try the next size */ }
		}
		return null;
	}
	const FACE_ON = () => { const e = (S.d || {}).employee || {}; return !!e.face_check && !S.asEmp; };
	async function faceLibrary() {
		if (window.FaceDetector) {
			try { return { kind: "native", fd: new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 }) }; } catch (e) { /* not on this device */ }
		}
		return loadFaceApi();
	}
	async function detectFace(v, lib) {
		if (lib.kind === "native") {
			const r = await lib.fd.detect(v);
			return r && r[0] ? { x: r[0].boundingBox.x, y: r[0].boundingBox.y, w: r[0].boundingBox.width, h: r[0].boundingBox.height } : null;
		}
		const r = await window.faceapi.detectSingleFace(v, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.4 }));
		return r ? { x: r.box.x, y: r.box.y, w: r.box.width, h: r.box.height } : null;
	}
	const ZMIN = 0.1, ZMAX = 4;
	function zoomSetup() {
		S.zoom = 1; S.cx = null; S.cy = null; S.autoFit = true; S.faceSeen = 0;
		const tr = S.stream && S.stream.getVideoTracks()[0];
		try {
			// hardware auto focus where the camera supports it
			const caps = tr && tr.getCapabilities ? tr.getCapabilities() : {};
			if (caps && caps.focusMode && caps.focusMode.indexOf("continuous") >= 0) tr.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
		} catch (e) { /* ignore */ }
		const r = $("#sbo-zoom");
		if (!r) return;
		r.min = ZMIN; r.max = ZMAX; r.step = 0.05; r.value = 1;
		$("#sbo-zoombar").classList.remove("hide");
		zoomApply(1, true);
		autoFitLoop();
	}
	function viewTransform() {
		const v = $("#sbo-video"), st = $("#sbo-cam .sbo-stage"), ov = $("#sbo-oval");
		if (!v || !st) return;
		const vw = v.videoWidth || 1, vh = v.videoHeight || 1;
		const base = Math.min(st.clientWidth / vw, st.clientHeight / vh);
		const z = S.zoom || 1;
		let tx = 0, ty = 0;
		if (S.cx !== null && S.cy !== null && ov) {
			const sr = st.getBoundingClientRect(), orr = ov.getBoundingClientRect();
			const ovalDY = (orr.top + orr.height / 2) - (sr.top + sr.height / 2);
			tx = (S.cx - vw / 2) * base * z;
			ty = -(S.cy - vh / 2) * base * z + ovalDY;
		}
		v.style.transform = "translate(" + tx.toFixed(1) + "px," + ty.toFixed(1) + "px) scaleX(-1) scale(" + z + ")";
	}
	function zoomApply(z, auto) {
		if (!auto) S.autoFit = false;
		z = Math.max(ZMIN, Math.min(ZMAX, Number(z) || 1));
		S.zoom = Math.round(z * 100) / 100;
		const r = $("#sbo-zoom"), lb = $("#sbo-zoomv");
		if (r) r.value = S.zoom;
		if (lb) lb.textContent = (S.autoFit ? "Auto " : "") + (S.zoom < 1 ? S.zoom.toFixed(2).replace(/0$/, "") : S.zoom.toFixed(1)) + "×";
		document.querySelectorAll(".sbo-zp button").forEach((b) => b.classList.toggle("on", b.dataset.a === "zauto" ? !!S.autoFit : !S.autoFit && Math.abs(Number(b.dataset.z) - S.zoom) < 0.01));
		viewTransform();
	}
	function fitTo(f) {
		const v = $("#sbo-video"), st = $("#sbo-cam .sbo-stage"), ov = $("#sbo-oval");
		if (!v || !st || !ov || !v.videoWidth) return;
		const base = Math.min(st.clientWidth / v.videoWidth, st.clientHeight / v.videoHeight);
		// face box (forehead to chin) should fill about 60% of the circle height
		const want = Math.max(ZMIN, Math.min(ZMAX, 0.6 * ov.clientHeight / (f.h * base)));
		const fx = f.x + f.w / 2, fy = f.y + f.h / 2;
		const first = S.cx === null;
		const nz = first ? want : S.zoom + (want - S.zoom) * 0.5;
		S.cx = first ? fx : S.cx + (fx - S.cx) * 0.5;
		S.cy = first ? fy : S.cy + (fy - S.cy) * 0.5;
		if (first || Math.abs(nz - S.zoom) / S.zoom > 0.04) zoomApply(nz, true); else viewTransform();
	}
	async function autoFitLoop() {
		if (S.fitRun) return;
		S.fitRun = true;
		let lib = await faceLibrary();
		const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
		while (S.stream && $("#sbo-cam")) {
			const v = $("#sbo-video");
			if (lib && S.autoFit && !S.shot && v && v.videoWidth && !v.classList.contains("hide")) {
				try {
					const f = await detectFace(v, lib);
					if (f && f.h > 20) { S.faceSeen = Date.now(); fitTo(f); }
				} catch (e) {
					// the built-in detector is not available here: switch to the downloaded one
					if (lib.kind === "native") lib = await loadFaceApi(); else lib = null;
				}
			}
			await sleep(300);
		}
		S.fitRun = false;
	}
	function pinchStart(ev) {
		if (ev.touches && ev.touches.length === 2) {
			const t = ev.touches;
			S.pinch = { d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), z: S.zoom || 1 };
		}
	}
	function pinchMove(ev) {
		if (!S.pinch || !ev.touches || ev.touches.length !== 2) return;
		ev.preventDefault();
		const t = ev.touches;
		const d = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
		zoomApply(S.pinch.z * d / S.pinch.d);
	}
	async function openCam() {
		const d = S.d, e = d.employee || {};
		S.shot = "";
		S.faces = {};
		const ov = document.createElement("div");
		ov.className = "sbo-cam";
		ov.id = "sbo-cam";
		ov.innerHTML = `<div class="sbo-cam-top"><b id="sbo-cam-title"></b><span style="color:#ddd">${esc(e.employee_name || "")}</span><span style="margin-left:auto" id="sbo-cam-clock"></span></div>
			<div class="sbo-stage"><video id="sbo-video" playsinline autoplay muted></video><img id="sbo-shot" class="hide" alt="">
				<div class="sbo-oval" id="sbo-oval"></div><div class="sbo-arrow hide" id="sbo-arrow"></div>
				<div class="sbo-zoombar hide" id="sbo-zoombar">
					<div class="sbo-zp"><button data-a="zauto" class="on">Auto</button>${[0.1, 0.3, 0.6, 0.8, 1, 2].map((z) => `<button data-a="zset" data-z="${z}">${z}×</button>`).join("")}</div>
					<button data-a="zout" aria-label="Zoom out">−</button>
					<input type="range" id="sbo-zoom" min="1" max="4" step="0.1" value="1" aria-label="Zoom"><button data-a="zin" aria-label="Zoom in">+</button><b id="sbo-zoomv">1.0×</b></div></div>
			<div class="sbo-cam-msg" id="sbo-cam-msg"></div>
			<div class="sbo-thumbs hide" id="sbo-thumbs"></div>
			<div class="sbo-cam-low">
				<div class="sbo-cam-reason hide" id="sbo-reason-wrap"><div class="hide" id="sbo-reason"><input id="sbo-reason-in" placeholder="You are outside – reason (e.g. client visit)"></div></div>
				<div class="sbo-cam-gps" data-gps></div>
				<div class="sbo-cam-bar"><button class="sbo-btn" data-a="cancel">Cancel</button>
					<button class="sbo-shutter" id="sbo-shutter" data-a="snap" aria-label="Take photo"></button>
					<button class="sbo-btn hide" data-a="retake" id="sbo-retake">Retake</button><button class="sbo-btn pri hide" data-a="saveface" id="sbo-save-face">Save photos</button>
					<button class="sbo-btn" data-a="noop" id="sbo-spacer" style="visibility:hidden">.</button></div></div>`;
		document.body.appendChild(ov);
		$("#sbo-cam-clock").textContent = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
		S.faceDescs = {};
		S.faceTries = 0;
		setMode(e.enrolled === 0 || (e.face_check && !e.face_ready && !S.asEmp) ? "enroll" : "punch");
		if (FACE_ON()) { camMsg((e.enrolled && !e.face_ready ? "<b>Face check is new.</b> Record your face once more (3 photos). " : "") + "Preparing face check…"); loadFaceRec().then(() => { if ($("#sbo-cam")) setMode(S.mode); }); }
		try {
			S.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
			$("#sbo-video").srcObject = S.stream;
			setMode(S.mode);
			zoomSetup();
			const st = ov.querySelector(".sbo-stage");
			st.addEventListener("touchstart", pinchStart, { passive: true });
			st.addEventListener("touchmove", pinchMove, { passive: false });
			st.addEventListener("touchend", () => { S.pinch = null; });
		} catch (err) {
			S.stream = null;
			camMsg("Camera is not allowed (" + esc(err.message || err.name) + "). Allow the camera for this app and try again.");
			$("#sbo-shutter").disabled = true;
		}
		geocode(true);
	}
	function closeCam() {
		if (S.stream) S.stream.getTracks().forEach((t) => t.stop());
		S.stream = null;
		const c = $("#sbo-cam");
		if (c) c.remove();
	}
	async function saveFaces() {
		if (S.busy) return;
		S.busy = true;
		$("#sbo-save-face").disabled = true;
		camMsg("Saving your face photos…");
		try {
			const r = await call("enroll", { photo_front: S.faces.front, photo_left: S.faces.left, photo_right: S.faces.right, face_desc: JSON.stringify(S.faceDescs || {}) });
			S.d.employee = Object.assign(S.d.employee || {}, r.employee || {}, { enrolled: 1 });
			S.busy = false;
			toast("Face photos saved. Now take your punch selfie.", "ok");
			setMode("punch");
		} catch (err) {
			S.busy = false;
			$("#sbo-save-face").disabled = false;
			camMsg(esc(err.message || "Could not save. Check the internet and try again."));
		}
	}
	async function doPunch() {
		if (S.busy) return;
		if (S.mode === "enroll") {
			const step = FACE_STEPS.find((s) => !S.faces[s.k]);
			if (!step) return;
			let dsc = null;
			if (FACE_ON()) {
				S.busy = true;
				camMsg("Reading your face…");
				dsc = await faceDesc();
				S.busy = false;
				if (!dsc) { camMsg("<b>No clear face found.</b> Keep your whole face inside the circle, in good light, and tap again."); try { navigator.vibrate && navigator.vibrate([80, 60, 80]); } catch (e) { /* ignore */ } return; }
			}
			const ph = snapFace(step.k);
			if (!ph) { toast("Camera is not ready yet. Wait a second and tap again.", "warn"); return; }
			S.faces[step.k] = ph;
			if (dsc) S.faceDescs[step.k] = dsc;
			try { navigator.vibrate && navigator.vibrate(60); } catch (e) { /* ignore */ }
			setMode("enroll");
			return;
		}
		const g = gpsState();
		if (!g.ok) { toast(g.txt.replace(/<[^>]+>/g, ""), "warn"); return; }
		if ((S.d.next || "IN") === "DONE") { closeCam(); toast("Today's attendance is already recorded – IN and OUT.", "ok"); return; }
		// 1) one tap: read the face and take the selfie
		if (FACE_ON()) {
			S.busy = true;
			camMsg("Checking your face…");
			S.shotDesc = await faceDesc();
			S.busy = false;
			if (!S.shotDesc && S.faceTries < 2) {
				S.faceTries++;
				camMsg(`<b>No face found</b> (try ${S.faceTries} of 3). Look straight at the camera in good light and tap again.`);
				try { navigator.vibrate && navigator.vibrate([80, 60, 80]); } catch (e) { /* ignore */ }
				return;
			}
		}
		S.shot = snapPhoto();
		if (!S.shot) { toast("Camera is not ready yet. Wait a second and tap again.", "warn"); return; }
		$("#sbo-shot").src = S.shot; $("#sbo-shot").classList.remove("hide"); $("#sbo-video").classList.add("hide"); $("#sbo-oval").classList.add("hide");
		$("#sbo-zoombar").classList.add("hide");
		const sh = $("#sbo-shutter");
		if (sh) sh.disabled = true;
		S.busy = true;
		camMsg("Verifying your photo…");
		// 2) verify the face and the time on the server (nothing is saved yet)
		let v;
		try {
			v = await call("verify", { log_type: S.d.next || "IN", face_desc: S.shotDesc ? JSON.stringify(S.shotDesc) : "", face_tries: S.faceTries || 0 });
		} catch (e) {
			S.busy = false;
			if (sh) sh.disabled = false;
			punchFail(String(e.message || ""));
			return;
		}
		S.busy = false;
		S.verified = v;
		// 3) on time → record straight away; otherwise ask first
		if (v.time_state === "ok") { recordPunch(); return; }
		punchConfirm(v);
	}
	function punchFail(m) {
		if (/FACE_(MISMATCH|NOFACE)/.test(m)) {
			S.faceTries = (S.faceTries || 0) + 1;
			showLive();
			gpsPaint();
			try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (x) { /* ignore */ }
			camMsg(`<b>${esc(m.replace(/^.*FACE_(MISMATCH|NOFACE):\s*/, ""))}</b><br>Try ${Math.min(S.faceTries, 3)} of 3.` +
				(S.faceTries >= 3 ? " The next photo will be accepted and <b>marked for HR to check</b>." : ""));
			return;
		}
		if (/DONE:/.test(m)) {
			closeCam();
			S.d.next = "DONE";
			render();
			toast(m.replace(/^.*DONE:\s*/, ""), "ok");
			return;
		}
		showLive();
		camMsg(esc(m || "Could not check. Check the internet and try again."));
	}
	// out of the normal time: show the photo, the time and the warning; the employee presses Done to record
	function punchConfirm(v) {
		const old = $("#sbo-pc");
		if (old) old.remove();
		const lt = v.log_type || S.d.next || "IN";
		const t = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
		const head = { early: "Too early to punch IN", late: "Late punch IN", early_out: "Early punch OUT", late_out: "Late punch OUT" }[v.time_state] || "Please confirm";
		const el = document.createElement("div");
		el.className = "sbo-pc";
		el.id = "sbo-pc";
		el.innerHTML = `<div class="sbo-pc-box">
			<div class="sbo-pc-warn"><span>⚠️</span><div><b>${esc(head)}</b><div>${esc(v.time_msg || "")}</div></div></div>
			<img src="${S.shot}" alt="">
			<div class="sbo-pc-row"><div><span>Punch</span><b class="${lt === "OUT" ? "r" : "g"}">${esc(lt)}</b></div><div><span>Time</span><b>${esc(t)}</b></div>
				<div><span>Face</span><b>${v.face === "Matched" ? "✅ Matched" : /allowed/.test(v.face || "") ? "⚠️ For HR check" : "–"}</b></div></div>
			<div class="sbo-mut" style="text-align:center">This can be recorded <b>only once</b> today. Press <b>Done</b> to record it.</div>
			<div class="sbo-pc-btns"><button class="sbo-btn" data-a="pc-cancel">Cancel</button><button class="sbo-btn" data-a="pc-retake">Retake</button>
				<button class="sbo-btn pri" data-a="pc-done">Done</button></div></div>`;
		document.body.appendChild(el);
		try { navigator.vibrate && navigator.vibrate([120, 80, 120]); } catch (e) { /* ignore */ }
		el.addEventListener("click", (ev) => {
			const b = ev.target.closest("button[data-a]");
			if (!b) return;
			const a = b.dataset.a;
			if (a === "pc-done") { b.disabled = true; b.textContent = "Recording…"; recordPunch(); }
			else if (a === "pc-retake") { el.remove(); showLive(); gpsPaint(); const sh = $("#sbo-shutter"); if (sh) sh.disabled = false; camMsg("Keep your face inside the circle and tap the button."); }
			else if (a === "pc-cancel") { el.remove(); closeCam(); }
		});
	}
	async function recordPunch() {
		if (S.busy) return;
		S.busy = true;
		const sh = $("#sbo-shutter");
		if (sh) sh.disabled = true;
		camMsg("Recording your attendance…");
		try {
			const next = (S.verified && S.verified.log_type) || S.d.next || "IN";
			const r = await call("punch", { log_type: next, latitude: S.pos ? S.pos.lat : "", longitude: S.pos ? S.pos.lng : "", accuracy: S.pos ? S.pos.acc : "",
				photo: S.shot, address: addrText(S.addr), remarks: ($("#sbo-reason-in") || {}).value || "", device: (navigator.userAgent || "").slice(0, 80),
				face_desc: S.shotDesc ? JSON.stringify(S.shotDesc) : "", face_tries: S.faceTries || 0 });
			const p = r.punched || {};
			const shot = S.shot;
			const pc = $("#sbo-pc");
			if (pc) pc.remove();
			closeCam();
			S.d = Object.assign(S.d, r);
			S.busy = false;
			S.verified = null;
			render();
			nativeSchedule();
			const ok = document.createElement("div");
			ok.className = "sbo-done " + (p.log_type === "OUT" ? "out" : "");
			const note = p.late ? "Recorded as late by " + p.late + " min" : p.early ? "Recorded as leaving " + p.early + " min early" : p.log_type === "IN" ? "You are on time. Have a productive day!" : "Thank you for today. See you tomorrow!";
			ok.innerHTML = `<div class="tick">✓</div><b>Attendance recorded successfully</b>
				<div class="sbo-done-sub">Punch ${esc(p.log_type)} · ${esc(p.time)} · ${new Date().toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" })}</div>
				${shot ? `<img src="${shot}" alt="">` : ""}
				${p.face === "Matched" ? `<div>✅ Face verified</div>` : /allowed/.test(p.face || "") ? `<div>⚠️ Face not matched – sent to HR for checking</div>` : ""}
				<div>${esc(note)}</div>
				${S.addr ? `<div>📍 ${esc(addrText(S.addr))}</div>` : ""}
				${p.within === 0 ? `<div>Marked outside the office (${km(p.distance)} away)</div>` : p.distance ? `<div>${km(p.distance)} from office</div>` : ""}
				<div class="sbo-done-tap">Tap anywhere to close</div>`;
			document.body.appendChild(ok);
			try { navigator.vibrate && navigator.vibrate(120); } catch (e) { /* ignore */ }
			setTimeout(() => ok.remove(), 4500);
			ok.addEventListener("click", () => ok.remove());
		} catch (e) {
			S.busy = false;
			if (sh) sh.disabled = false;
			const pc = $("#sbo-pc");
			if (pc) pc.remove();
			punchFail(String(e.message || ""));
		}
	}
	// ---------------------------------------------------------------- SITE: one app for the site in-charge (labour, expenses, material, requests)
	const SITE_TOOLS = [
		{ k: "labour", ic: "👷", t: "Labour attendance", d: "Camera opens straight away – face punch IN / OUT, new worker registers here", native: 1 },
		{ k: "workers", ic: "👥", t: "Workers", d: "Worker list, edit details, Aadhaar, move to this site", url: (p) => "/sbi_site?project=" + encodeURIComponent(p), click: "#btnWorkers" },
		{ k: "exp", ic: "🚜", t: "Expenses & equipment", d: "Equipment rent / hire, diesel, subcontract, transport", url: (p) => "/sbi_ops?project=" + encodeURIComponent(p), tab: "exp" },
		{ k: "prg", ic: "📈", t: "Work progress", d: "Today's work done against the stage", url: (p) => "/sbi_ops?project=" + encodeURIComponent(p), tab: "prg" },
		{ k: "mat", ic: "📦", t: "Material issue", d: "Issue material from the site store", url: (p) => "/sbi_ops?project=" + encodeURIComponent(p), tab: "mat" },
		{ k: "rcv", ic: "🚚", t: "Receive material", d: "Goods that came against a purchase order", url: (p) => "/sbi_ops?project=" + encodeURIComponent(p), tab: "rcv" },
		{ k: "ver", ic: "✍️", t: "Customer sign-off", d: "Work verified and signed by the customer", url: (p) => "/sbi_ops?project=" + encodeURIComponent(p), tab: "ver" },
		{ k: "day", ic: "🧾", t: "Today at site", d: "Site cash, expenses and entries of today", url: (p) => "/sbi_ops?project=" + encodeURIComponent(p), tab: "day" },
	];
	function curSite() {
		const sites = (S.d || {}).sites || [];
		if (!sites.length) return null;
		if (sites.length === 1) return sites[0];
		let k = S.site;
		if (!k) { try { k = localStorage.getItem("sbo-site") || ""; } catch (e) { /* ignore */ } }
		return sites.find((x) => x.name === k) || null;
	}
	// first time (or "Change site"): pick the site once; the phone remembers it
	function siteChooser() {
		const sites = (S.d || {}).sites || [];
		const cur = curSite();
		const mine = sites.filter((x) => x.mine), rest = sites.filter((x) => !x.mine);
		const card = (x) => `<a class="sbo-sitepick ${cur && cur.name === x.name ? "on" : ""}" data-a="site-pick" data-s="${esc(x.name)}"><span class="ic">🏗</span>
			<span><b>${esc(x.project_name || x.name)}</b><span class="sbo-mut">${esc(x.name)}${x.mine ? " · you are the site in-charge" : ""}</span></span>${cur && cur.name === x.name ? "<i>✓</i>" : ""}</a>`;
		return `<div class="sbo-card"><h3>🏗 Choose your site <span class="sbo-mut">${cur ? `<a data-a="site-cancel">Cancel</a>` : "once – the app remembers it"}</span></h3>
			${mine.length ? `<div class="sbo-mut" style="margin:2px 0 6px">Your sites</div>${mine.map(card).join("")}` : ""}
			${rest.length ? `<div class="sbo-mut" style="margin:10px 0 6px">${mine.length ? "Other sites" : "Sites"}</div>${rest.map(card).join("")}` : ""}</div>`;
	}
	function viewSite() {
		const sites = (S.d || {}).sites || [];
		if (!sites.length) return `<div class="sbo-card"><h3>Site</h3><div class="sbo-mut">No site is assigned to you. When you are made site in-charge of a project, the site tools appear here.</div></div>`;
		const s = curSite();
		if (!s || S.sitePick) return siteChooser();
		let h = `<div class="sbo-card sbo-site-head"><div class="sbo-site-ic">🏗</div><div style="flex:1;min-width:0"><div class="sbo-mut">Site</div>
			<b class="sbo-site-n">${esc(s.project_name || s.name)}</b>
			<div class="sbo-mut">${esc(s.name)}${s.mine ? " · you are the site in-charge" : ""}</div></div>
			${sites.length > 1 ? `<button class="sbo-btn sm" data-a="site-change">Change site</button>` : ""}</div>`;
		h += cashCard(s);
		h += `<div class="sbo-tools">${SITE_TOOLS.map((t) => `<a class="sbo-tool" data-a="site-open" data-k="${t.k}"><span class="ic">${t.ic}</span><b>${esc(t.t)}</b><span class="sbo-mut">${esc(t.d)}</span></a>`).join("")}
			<a class="sbo-tool hot" data-a="mr-new"><span class="ic">📝</span><b>Request material / equipment</b><span class="sbo-mut">Goes to purchase for RFQ and PO</span></a></div>`;
		const R = S.reqs;
		h += `<div class="sbo-card"><h3>📝 My requests <span class="sbo-mut"><a data-a="mr-reload">refresh</a></span></h3>`;
		if (!R) { if (!S.reqBusy) { S.reqBusy = 1; call("mr_list").then((r) => { S.reqs = r.requests || []; S.reqBusy = 0; if (S.tab === "site") render(); }).catch(() => { S.reqBusy = 0; }); } h += `<div class="sbo-mut">Loading…</div>`; }
		else if (!R.length) h += `<div class="sbo-mut">No requests yet. Tap <b>Request material / equipment</b> above.</div>`;
		else h += `<ul class="sbo-req">${R.map((r) => `<li><div><b>${esc(r.name)}</b> <span class="sbo-pill ${/Ordered|Received/.test(r.status) ? "g" : /Cancel|Stopped/.test(r.status) ? "r" : "a"}">${esc(mrStatus(r))}</span></div>
			<div class="sbo-mut">${esc(r.items || "")}</div><div class="sbo-mut">Asked ${esc(dmy(String(r.transaction_date)))} · needed by ${esc(dmy(String(r.schedule_date)))}</div></li>`).join("")}</ul>`;
		return h + `</div>`;
	}
	// petty cash wallet of the site: balance, cash received, spent from site cash, history; add expense / ask for cash
	const inr = (v) => "₹ " + Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
	function cashCard(s) {
		const C = S.cash && S.cash.project === s.name ? S.cash : null;
		if (!C) {
			if (!S.cashBusy) { S.cashBusy = 1; call("cash", { project: s.name }).then((r) => { S.cash = r.cash; S.cashBusy = 0; if (S.tab === "site") render(); }).catch((e) => { S.cashBusy = 0; S.cash = { project: s.name, err: e.message }; if (S.tab === "site") render(); }); }
			return `<div class="sbo-card sbo-wallet"><div class="sbo-mut">Petty cash · loading…</div></div>`;
		}
		if (C.err) return `<div class="sbo-card sbo-wallet"><div class="sbo-mut">Petty cash: ${esc(C.err)}</div></div>`;
		const none = !C.issued && !C.spent;
		const low = !none && C.balance < 2000;
		const mv = C.moves || [];
		return `<div class="sbo-card sbo-wallet ${C.balance < 0 ? "neg" : low ? "low" : ""}">
			<div class="sbo-w-top"><div><div class="sbo-w-l">👛 Petty cash at site</div><div class="sbo-w-b">${inr(C.balance)}</div>
				<div class="sbo-w-s">${none ? "No cash given to this site yet" : C.balance < 0 ? "More spent than received – ask the office for cash" : low ? "Running low" : "Cash in hand"}</div></div>
				<div class="sbo-w-k"><div><span>Received</span><b>${inr(C.issued)}</b></div><div><span>Spent</span><b>${inr(C.spent)}</b></div><div><span>This month</span><b>${inr(C.month)}</b></div></div></div>
			<div class="sbo-row"><button class="sbo-btn pri" data-a="site-open" data-k="exp">＋ Add expense</button><button class="sbo-btn" data-a="cash-ask">Ask office for cash</button>
				<button class="sbo-btn" data-a="cash-hist">${S.cashHist ? "Hide" : "History"}</button></div>
			${S.cashHist ? (mv.length ? `<ul class="sbo-cashl">${mv.map((m) => `<li class="${m.kind}"><div><b>${esc(m.t)}</b><span class="sbo-mut">${esc(dmy(m.d))}${m.by ? " · by " + esc(m.by) : ""}</span>${m.m ? `<span class="sbo-mut">${esc(m.m)}</span>` : ""}</div>
				<em>${m.kind === "in" ? "+" : "−"} ${inr(m.amount)}</em></li>`).join("")}</ul>` : `<div class="sbo-mut" style="margin-top:8px">No cash received or spent yet.</div>`) : ""}</div>`;
	}
	function cashAsk() {
		const s = curSite();
		if (!s) return;
		const ov = document.createElement("div");
		ov.className = "sbo-sheet";
		ov.id = "sbo-cashask";
		ov.innerHTML = `<div class="sbo-sheet-in"><div class="sbo-sheet-h"><b>Ask for petty cash · ${esc(s.project_name || s.name)}</b><button data-a="cash-close" aria-label="Close">✕</button></div>
			<label class="sbo-lbl">Amount needed (₹)<input id="sbo-ca-amt" type="number" min="0" inputmode="numeric" placeholder="e.g. 10000"></label>
			<label class="sbo-lbl">For what<textarea id="sbo-ca-why" rows="2" placeholder="e.g. labour advance, diesel for JCB, small tools"></textarea></label>
			<div class="sbo-mut">The owner and accounts get a notification. When they give the cash (Lite ERP → Cash Flow → Give cash to site), it shows here as received.</div>
			<div class="sbo-row"><button class="sbo-btn pri" data-a="cash-send">Send request</button></div></div>`;
		document.body.appendChild(ov);
		setTimeout(() => { const a = $("#sbo-ca-amt"); if (a) a.focus(); }, 50);
	}
	async function cashSend(btn) {
		btn.disabled = true;
		try {
			const r = await call("cash_request", { project: curSite().name, amount: $("#sbo-ca-amt").value, reason: $("#sbo-ca-why").value });
			const o = $("#sbo-cashask"); if (o) o.remove();
			toast("Cash request sent" + (r.sent_to ? " to " + r.sent_to + " person(s)" : "") + ".", "ok");
		} catch (e) { btn.disabled = false; toast(e.message, "warn"); }
	}
	function mrStatus(r) {
		const p = Number(r.per_ordered || 0);
		if (r.status === "Pending" && p > 0) return "Partly ordered";
		if (r.status === "Pending") return "With purchase";
		return r.status || "";
	}
	// a site page (labour app / site ops) opened inside SBI Office, with our own top bar
	function siteOpen(k) {
		const s = curSite(), t = SITE_TOOLS.find((x) => x.k === k);
		if (!s || !t) return;
		if (t.native) { labOpen(); return; }
		const ov = document.createElement("div");
		ov.className = "sbo-frame";
		ov.innerHTML = `<div class="sbo-frame-top"><button data-a="frame-close" aria-label="Back">‹</button><div><b>${esc(t.t)}</b><span>${esc(s.project_name || s.name)}</span></div></div>
			<div class="sbo-frame-load"><div class="sbo-spin"></div></div>
			<iframe src="${t.url(s.name)}" allow="camera; geolocation; microphone" title="${esc(t.t)}"></iframe>`;
		document.body.appendChild(ov);
		document.body.classList.add("sbo-noscroll");
		navGap();
		const fr = ov.querySelector("iframe");
		fr.addEventListener("load", () => {
			ov.querySelector(".sbo-frame-load").remove();
			try {
				const doc = fr.contentDocument;
				// the site page's own header is replaced by ours; open the asked tab
				const st = doc.createElement("style");
				st.textContent = "header,.topbar,.hdr,.app-header,.sbiNav,.tabs{display:none!important} body{padding-top:0!important;padding-bottom:16px!important}";
				doc.head.appendChild(st);
				if (t.click) { const c0 = () => { const b = doc.querySelector(t.click); if (b) b.click(); return !!b; }; if (!c0()) setTimeout(c0, 900); }
				if (t.tab) { const b = doc.querySelector('[data-t="' + t.tab + '"]'); if (b) b.click(); else setTimeout(() => { const b2 = doc.querySelector('[data-t="' + t.tab + '"]'); if (b2) b2.click(); }, 800); }
			} catch (e) { /* different page: leave it as it is */ }
		});
	}
	function frameClose() {
		const f = document.querySelector(".sbo-frame");
		if (f) f.remove();
		document.body.classList.remove("sbo-noscroll");
		if (S.tab === "site") { S.reqs = null; S.cash = null; render(); }
	}
	// the footer stays visible under the site screens
	function navGap() {
		const n = document.querySelector(".sbo-nav");
		document.documentElement.style.setProperty("--navh", (n ? n.offsetHeight : 0) + "px");
	}
	// ---------------------------------------------------------------- LABOUR ATTENDANCE (camera opens at once; only IN and OUT)
	const SITE_API = "/api/method/sbi_projects.sbi_projects.sbi_site_api.";
	async function siteApi(m, args, retried) {
		const r = await fetch(SITE_API + m, { method: "POST", credentials: "same-origin",
			headers: { "Content-Type": "application/json", "Accept": "application/json", "X-Frappe-CSRF-Token": await token(retried) }, body: JSON.stringify(args || {}) });
		let j = {};
		try { j = await r.json(); } catch (e) { /* not json */ }
		if (!retried && r.status === 400 && /csrf/i.test(JSON.stringify(j))) return siteApi(m, args, true);
		if (!r.ok) throw new Error(serverMsg(j));
		return j.message;
	}
	// labour faces were recorded with the full landmark model: use the same one here so the match is exact
	let labLib = null;
	function loadLabFace() {
		if (labLib) return labLib;
		labLib = (async () => {
			if (!(await loadFaceApi())) return null;
			try { await Promise.all([window.faceapi.nets.faceLandmark68Net.loadFromUri(FACEMODEL), window.faceapi.nets.faceRecognitionNet.loadFromUri(FACEMODEL)]); return true; }
			catch (e) { labLib = null; return null; }
		})();
		return labLib;
	}
	function labMsg(t, sub, tone) {
		const b = $("#lab-who"), s2 = $("#lab-sub"), st = $("#lab-stage");
		if (b) b.textContent = t || "";
		if (s2) s2.textContent = sub || "";
		if (st) st.dataset.tone = tone || "";
	}
	async function labOpen() {
		const s = curSite();
		if (!s) return;
		labClose(true);
		let facing = "user";
		try { facing = localStorage.getItem("sbo-lab-cam") || "user"; } catch (e) { /* ignore */ }
		S.lab = { site: s, facing: facing, stream: null, busy: false, good: 0, miss: 0, cool: {}, done: [], roster: null, timer: null };
		startGps();
		const ov = document.createElement("div");
		ov.className = "sbo-frame sbo-lab";
		ov.id = "sbo-lab";
		ov.innerHTML = `<div class="sbo-frame-top"><button data-a="lab-close" aria-label="Back">‹</button><div style="flex:1;min-width:0"><b>Labour attendance</b><span>${esc(s.project_name || s.name)}</span></div>
				<button data-a="lab-flip" aria-label="Switch camera" title="Switch front / back camera">⇆</button></div>
			<div class="sbo-lab-body">
				<div class="sbo-lab-stage" id="lab-stage"><video id="lab-video" playsinline autoplay muted></video><div class="sbo-lab-ring"></div>
					<div class="sbo-lab-count hide" id="lab-count"></div>
					<div class="sbo-lab-badge"><b id="lab-who">Starting the camera…</b><span id="lab-sub">Getting face check ready</span></div></div>
				<div class="sbo-lab-act hide" id="lab-act"></div>
				<div class="sbo-lab-info"><div class="sbo-lab-onsite" id="lab-onsite">Workers at this site: loading…</div><a data-a="lab-workers">All workers ›</a></div>
				<ul class="sbo-lab-today" id="lab-today"><li class="sbo-mut hint">Show each worker's face to the camera. The first punch of the day is <b>IN</b>, the next is <b>OUT</b>.</li></ul>
			</div>`;
		document.body.appendChild(ov);
		document.body.classList.add("sbo-noscroll");
		navGap();
		labRoster();
		siteApi("enroll_options").then((o) => { if (S.lab) S.lab.opts = o || {}; }).catch(() => {});
		await labCam();
		const ok = await loadLabFace();
		if (!S.lab) return;
		if (!ok) { labMsg("Face check could not load", "Check the internet and open again.", "err"); return; }
		if (S.lab.stream) labMsg("Show the face to the camera", "Hold the phone at arm's length, face inside the circle.");
		labLoop();
	}
	async function labCam() {
		const L = S.lab;
		if (!L) return;
		if (L.stream) L.stream.getTracks().forEach((t) => t.stop());
		try {
			L.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: L.facing, width: { ideal: 960 }, height: { ideal: 1280 } }, audio: false });
			const v = $("#lab-video");
			v.srcObject = L.stream;
			v.classList.toggle("mirror", L.facing === "user");
		} catch (e) {
			L.stream = null;
			labMsg("Camera is not allowed", "Allow the camera for this app and open again.", "err");
		}
	}
	function labFlip() {
		const L = S.lab;
		if (!L) return;
		L.facing = L.facing === "user" ? "environment" : "user";
		try { localStorage.setItem("sbo-lab-cam", L.facing); } catch (e) { /* ignore */ }
		labCam();
	}
	function labClose(quiet) {
		const L = S.lab;
		if (L) { if (L.stream) L.stream.getTracks().forEach((t) => t.stop()); clearInterval(L.timer); }
		S.lab = null;
		const o = $("#sbo-lab");
		if (o) o.remove();
		if (!quiet) document.body.classList.remove("sbo-noscroll");
	}
	async function labRoster() {
		const L = S.lab;
		if (!L) return;
		try {
			const r = await siteApi("roster", { project: L.site.name });
			if (!S.lab) return;
			L.roster = r || [];
			const on = L.roster.filter((x) => x.on_site).length, inn = L.roster.filter((x) => x.last).length;
			const el = $("#lab-onsite");
			if (el) el.innerHTML = `<b>${L.roster.length}</b> workers · <b>${inn}</b> came today · <b class="g">${on}</b> on site now`;
		} catch (e) { const el = $("#lab-onsite"); if (el) el.textContent = "Workers: " + e.message; }
	}
	async function labLoop() {
		const L = S.lab;
		if (!L) return;
		const v = $("#lab-video");
		if (!L.busy && L.stream && v && v.videoWidth) {
			try {
				const det = await window.faceapi.detectSingleFace(v, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }));
				if (S.lab !== L) return;
				if (det && det.box.width / v.videoWidth >= 0.16 && det.score >= 0.55) {
					L.good++;
					labMsg("Hold still…", "Reading the face", "near");
					if (L.good >= 2) {
						L.busy = true;
						L.good = 0;
						const r = await window.faceapi.detectSingleFace(v, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 })).withFaceLandmarks().withFaceDescriptor();
						if (r && r.descriptor) await labMatch(Array.prototype.map.call(r.descriptor, (x) => Math.round(x * 100000) / 100000));
						else L.busy = false;
					}
				} else if (det) { L.good = 0; labMsg("Come a little closer", "Fill the circle with the face.", "near"); }
				else { L.good = 0; labMsg("Show the face to the camera", "Hold the phone at arm's length, face inside the circle."); }
			} catch (e) { L.busy = false; }
		}
		if (S.lab === L) setTimeout(labLoop, 220);
	}
	function labRelease(ms) { const L = S.lab; setTimeout(() => { if (S.lab === L && L) { L.busy = false; L.good = 0; } }, ms || 600); }
	function labPhoto(name, lt) {
		const v = $("#lab-video");
		if (!v || !v.videoWidth) return "";
		const w = Math.min(900, v.videoWidth), h = Math.round(w * v.videoHeight / v.videoWidth);
		const c = document.createElement("canvas");
		c.width = w; c.height = h;
		const g = c.getContext("2d");
		if (S.lab && S.lab.facing === "user") { g.translate(w, 0); g.scale(-1, 1); }
		g.drawImage(v, 0, 0, w, h);
		g.setTransform(1, 0, 0, 1, 0, 0);
		if (name) {
			const s = (S.lab || {}).site || {}, p = S.pos, now = new Date();
			const fs = Math.max(14, Math.round(w / 30)), lh = Math.round(fs * 1.35);
			const rows = [[name + (lt ? "  ·  " + lt : ""), "bold " + Math.round(fs * 1.15) + "px Arial", lt === "OUT" ? "#fecaca" : "#bbf7d0"],
				[now.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) + "  " + now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }), fs + "px Arial", "#fff"],
				[(s.project_name || s.name || "") + (p ? "  ·  " + p.lat.toFixed(5) + ", " + p.lng.toFixed(5) + " ±" + p.acc + "m" : "  ·  GPS not found"), fs + "px Arial", "#e5e7eb"]];
			const bh = rows.length * lh + fs;
			g.fillStyle = "rgba(0,0,0,.6)"; g.fillRect(0, h - bh, w, bh);
			g.fillStyle = "#c8102e"; g.fillRect(0, h - bh, Math.round(fs * 0.35), bh);
			rows.forEach((r, i) => { g.font = r[1]; g.fillStyle = r[2]; g.fillText(r[0], fs * 0.8, h - bh + fs * 0.6 + lh * (i + 0.75)); });
			g.font = "bold " + Math.round(fs * 0.8) + "px Arial"; g.fillStyle = "rgba(255,255,255,.85)"; g.fillText("SBI Office", w - fs * 5.5, fs * 1.4);
		}
		return c.toDataURL("image/jpeg", 0.8);
	}
	function labAct(html) {
		const a = $("#lab-act");
		if (!a) return;
		a.innerHTML = html || "";
		a.classList.toggle("hide", !html);
		const b = document.querySelector(".sbo-lab-body");
		if (b) b.classList.toggle("asking", !!html && /sbo-lbl/.test(html));
		if (html) setTimeout(() => a.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
	}
	async function labMatch(desc) {
		const L = S.lab;
		labMsg("Checking…", "Finding the worker", "near");
		let m = null;
		try { m = await siteApi("match", { embedding: desc, project: L.site.name }); }
		catch (e) { labMsg("Could not check", e.message, "err"); labRelease(2500); return; }
		if (S.lab !== L) return;
		if (m) { L.miss = 0; return labDecide(m); }
		// not at this site: maybe registered at another site, else a new worker
		L.miss++;
		if (L.miss < 2) { labMsg("Not recognised yet", "Hold still – checking again", "warn"); labRelease(700); return; }
		L.miss = 0;
		let any = null;
		try { any = await siteApi("match_any", { embedding: desc }); } catch (e) { /* ignore */ }
		if (S.lab !== L) return;
		L.desc = desc;
		L.facePhoto = labPhoto("", "");
		if (any) {
			L.other = any;
			labMsg(any.name, "Registered at another site", "warn");
			labAct(`<div class="sbo-lab-q"><img src="${L.facePhoto}" alt=""><div><b>${esc(any.name)}</b> is registered at another site.<div class="sbo-mut">Move this worker to ${esc(L.site.project_name || L.site.name)} and punch IN?</div></div></div>
				<div class="sbo-row"><button class="sbo-btn" data-a="lab-cancel">Not this person</button><button class="sbo-btn pri" data-a="lab-move">Move here &amp; punch IN</button></div>`);
			return;
		}
		labMsg("New worker", "Not registered at this site", "warn");
		labNewForm();
	}
	function labNewForm() {
		const L = S.lab, o = L.opts || {};
		const sel = (id, arr, ph) => `<select id="${id}">${ph ? `<option value="">${esc(ph)}</option>` : ""}${(arr || []).map((x) => `<option>${esc(x)}</option>`).join("")}</select>`;
		labAct(`<div class="sbo-lab-q"><img src="${L.facePhoto}" alt=""><div><b>New worker – not registered here</b><div class="sbo-mut">This photo will be saved as the worker's face. Fill the details and register – the IN punch is recorded at once.</div></div></div>
			<div class="sbo-seg"><a data-a="lab-wt" data-k="Labour" class="on">Labour</a><a data-a="lab-wt" data-k="Employee">Staff (employee)</a></div>
			<label class="sbo-lbl">Name *<input id="lab-n" placeholder="Full name" autocomplete="off"></label>
			<div class="sbo-me-2"><label class="sbo-lbl">Gender${sel("lab-g", o.gender || ["Male", "Female", "Other"])}</label><label class="sbo-lbl">Mobile<input id="lab-ph" type="tel" inputmode="tel" placeholder="10 digits"></label></div>
			<div class="sbo-me-2"><label class="sbo-lbl">Skill${sel("lab-sk", o.skill, "–")}</label><label class="sbo-lbl">Wage type${sel("lab-wty", o.wage_types, "–")}</label></div>
			<label class="sbo-lbl">Wage (₹ per day / unit)<input id="lab-wr" type="number" inputmode="decimal" min="0"></label>
			<div class="sbo-row"><button class="sbo-btn" data-a="lab-cancel">Retake / cancel</button><button class="sbo-btn pri" data-a="lab-reg">Register &amp; punch IN</button></div>`);
		setTimeout(() => { const n = $("#lab-n"); if (n) n.focus(); }, 60);
	}
	function labCancel() {
		const L = S.lab;
		if (!L) return;
		clearInterval(L.timer);
		$("#lab-count") && $("#lab-count").classList.add("hide");
		labAct("");
		L.pending = null;
		labMsg("Show the face to the camera", "Hold the phone at arm's length, face inside the circle.");
		labRelease(1200);
	}
	async function labMove(btn) {
		const L = S.lab;
		if (!L || !L.other) return;
		btn.disabled = true;
		try {
			await siteApi("assign_site", { worker_type: L.other.type, worker_id: L.other.id, project: L.site.name });
			labAct("");
			labRoster();
			labDecide(L.other);
		} catch (e) { btn.disabled = false; toast(e.message, "warn"); }
	}
	async function labRegister(btn) {
		const L = S.lab;
		const name = ($("#lab-n").value || "").trim();
		if (!name) { toast("Type the worker's name.", "warn"); $("#lab-n").focus(); return; }
		const ph = ($("#lab-ph").value || "").replace(/\D/g, "");
		if (ph && ph.length !== 10) { toast("The mobile number must have 10 digits.", "warn"); return; }
		const wt = (document.querySelector("[data-a=lab-wt].on") || {}).dataset ? document.querySelector("[data-a=lab-wt].on").dataset.k : "Labour";
		btn.disabled = true;
		btn.textContent = "Registering…";
		try {
			const r = await siteApi("enroll", { worker_type: wt, name: name, embedding: L.desc, photo: L.facePhoto, project: L.site.name,
				gender: $("#lab-g").value, skill: $("#lab-sk").value, wage_type: $("#lab-wty").value, wage_rate: $("#lab-wr").value || 0, phone: ph });
			if (r && r.duplicate) {
				L.other = r;
				labAct(`<div class="sbo-lab-q"><img src="${L.facePhoto}" alt=""><div>This face is already registered as <b>${esc(r.name)}</b>.<div class="sbo-mut">Move ${esc(r.name)} to this site and punch IN?</div></div></div>
					<div class="sbo-row"><button class="sbo-btn" data-a="lab-cancel">Cancel</button><button class="sbo-btn pri" data-a="lab-move">Move here &amp; punch IN</button></div>`);
				return;
			}
			toast(name + " registered at this site.", "ok");
			labAct("");
			labRoster();
			labDecide({ type: r.type, id: r.id, name: r.name });
		} catch (e) { btn.disabled = false; btn.textContent = "Register & punch IN"; toast(e.message, "warn"); }
	}
	// IN if the worker has no IN today, else OUT; both done = nothing more today
	async function labDecide(m) {
		const L = S.lab;
		if (!L) return;
		const last = L.cool[m.id];
		if (last && Date.now() - last < 25000) { labMsg(m.name, "Just recorded – next worker please", "ok"); labRelease(1500); return; }
		let ds = {};
		try { ds = await siteApi("day_status", { worker_type: m.type, worker_id: m.id, project: L.site.name }) || {}; }
		catch (e) { labMsg("Could not check", e.message, "err"); labRelease(2500); return; }
		if (S.lab !== L) return;
		const P = ds.punches || [];
		const inP = P.find((x) => x.log_type === "IN"), outP = P.find((x) => x.log_type === "OUT");
		if (inP && outP) {
			L.cool[m.id] = Date.now();
			labMsg(m.name, "Today's IN " + inP.time + " and OUT " + outP.time + " are already recorded", "warn");
			try { navigator.vibrate && navigator.vibrate([80, 60, 80]); } catch (e) { /* ignore */ }
			labRelease(2500);
			return;
		}
		const lt = inP ? "OUT" : "IN";
		L.pending = { m: m, lt: lt, photo: labPhoto(m.name, lt) };
		if (lt === "OUT" && inP) {
			const n = new Date(), t = inP.time.split(":");
			const mins = (n.getHours() * 60 + n.getMinutes()) - (Number(t[0]) * 60 + Number(t[1]));
			if (mins < 60) {
				labMsg(m.name, "Punched IN at " + inP.time, "warn");
				labAct(`<div class="sbo-lab-q"><img src="${L.pending.photo}" alt=""><div><b>${esc(m.name)}</b> punched IN only ${mins} min ago (${esc(inP.time)}).<div class="sbo-mut">Record OUT now? Press Done only if the worker is leaving the site.</div></div></div>
					<div class="sbo-row"><button class="sbo-btn" data-a="lab-cancel">Cancel</button><button class="sbo-btn pri" data-a="lab-go">Done – record OUT</button></div>`);
				return;
			}
		}
		// on time: short countdown with Cancel, then recorded by itself
		let n = 2;
		const cnt = $("#lab-count");
		labMsg(m.name, "Punch " + lt + " – recording…", "ok");
		labAct(`<div class="sbo-lab-q"><img src="${L.pending.photo}" alt=""><div><b>${esc(m.name)}</b> · Punch <b class="${lt === "OUT" ? "r" : "g"}">${lt}</b>${inP ? `<div class="sbo-mut">IN was at ${esc(inP.time)}</div>` : ""}</div></div>
			<div class="sbo-row"><button class="sbo-btn" data-a="lab-cancel">Cancel – not this person</button></div>`);
		if (cnt) { cnt.textContent = n; cnt.classList.remove("hide"); }
		clearInterval(L.timer);
		L.timer = setInterval(() => {
			n--;
			if (n <= 0) { clearInterval(L.timer); if (cnt) cnt.classList.add("hide"); labRecord(); }
			else if (cnt) cnt.textContent = n;
		}, 1000);
	}
	function labGo(btn) { if (btn) btn.disabled = true; labRecord(); }
	async function labRecord() {
		const L = S.lab;
		if (!L || !L.pending) return;
		const P = L.pending, p = S.pos;
		L.pending = null;
		labMsg(P.m.name, "Saving…", "ok");
		try {
			const r = await siteApi("punch", { worker_type: P.m.type, worker_id: P.m.id, project: L.site.name, log_type: P.lt,
				latitude: p ? p.lat : null, longitude: p ? p.lng : null, photo: P.photo });
			if (S.lab !== L) return;
			L.cool[P.m.id] = Date.now();
			labAct("");
			if (r && r.already) { labMsg(r.name, "Already punched " + r.log_type + " today", "warn"); labRelease(2500); return; }
			L.done.unshift({ name: r.name, lt: r.log_type, t: r.time, off: r.within_geofence === 0, photo: P.photo });
			const st = $("#lab-stage");
			const ok = document.createElement("div");
			ok.className = "sbo-lab-ok " + (r.log_type === "OUT" ? "out" : "");
			ok.innerHTML = `<div class="tick">✓</div><b>${esc(r.name)}</b><span>Punch ${esc(r.log_type)} · ${esc(r.time || "")}</span><small>${r.within_geofence === 0 ? "Recorded – outside the site area (" + km(r.distance) + ")" : "Attendance recorded successfully"}</small>`;
			if (st) st.appendChild(ok);
			try { navigator.vibrate && navigator.vibrate(120); } catch (e) { /* ignore */ }
			setTimeout(() => ok.remove(), 2200);
			const ul = $("#lab-today");
			if (ul) ul.innerHTML = L.done.slice(0, 30).map((x) => `<li><img src="${x.photo}" alt=""><div><b>${esc(x.name)}</b><span class="sbo-mut">${x.off ? "outside site area" : "recorded"}</span></div>
				<span class="sbo-pill ${x.lt === "OUT" ? "r" : "g"}">${esc(x.lt)} ${esc(x.t)}</span></li>`).join("");
			labRoster();
			labMsg("Next worker", "Show the next face to the camera");
			labRelease(2300);
		} catch (e) { labAct(""); labMsg("Not saved", e.message, "err"); labRelease(3000); }
	}
	// ---- request material / equipment from the site: becomes a Material Request; purchase makes the RFQ / PO
	function mrForm() {
		const s = curSite();
		if (!s) return;
		S.mr = { rows: [{ item_code: "", item_name: "", uom: "", qty: "", remarks: "" }], kind: "Material" };
		const ov = document.createElement("div");
		ov.className = "sbo-sheet";
		ov.id = "sbo-mr";
		const d3 = new Date(); d3.setDate(d3.getDate() + 3);
		ov.innerHTML = `<div class="sbo-sheet-in"><div class="sbo-sheet-h"><b>Request for ${esc(s.project_name || s.name)}</b><button data-a="mr-close" aria-label="Close">✕</button></div>
			<div class="sbo-seg" id="sbo-mr-kind">${["Material", "Equipment hire", "Service / labour"].map((k, i) => `<a data-a="mr-kind" data-k="${k}" class="${i ? "" : "on"}">${k}</a>`).join("")}</div>
			<label class="sbo-lbl">Needed by<input type="date" id="sbo-mr-date" value="${ymd(d3)}" min="${ymd(new Date())}"></label>
			<div id="sbo-mr-rows"></div>
			<button class="sbo-btn sm" data-a="mr-add">＋ Add another item</button>
			<label class="sbo-lbl">Note for purchase (optional)<textarea id="sbo-mr-note" rows="2" placeholder="e.g. JCB for 2 days for excavation, 20 bags OPC 53"></textarea></label>
			<div class="sbo-row"><button class="sbo-btn pri" data-a="mr-send">Send to purchase</button></div></div>`;
		document.body.appendChild(ov);
		mrRows();
	}
	function mrRows() {
		const box = $("#sbo-mr-rows");
		if (!box) return;
		box.innerHTML = S.mr.rows.map((r, i) => `<div class="sbo-mrrow" data-i="${i}">
			<div class="sbo-mr-item"><input class="mr-q" data-i="${i}" placeholder="Search item (cement, steel, JCB…)" value="${esc(r.item_name || "")}" autocomplete="off">
				<div class="sbo-sug hide" id="sbo-sug-${i}"></div></div>
			<div class="sbo-mr-qty"><input class="mr-qty" data-i="${i}" type="number" min="0" step="any" placeholder="Qty" value="${esc(r.qty)}"><span>${esc(r.uom || "")}</span></div>
			<input class="mr-rem" data-i="${i}" placeholder="Size / spec / note" value="${esc(r.remarks)}">
			${S.mr.rows.length > 1 ? `<a class="sbo-x" data-a="mr-del" data-i="${i}">✕</a>` : ""}</div>`).join("");
	}
	async function mrSearch(i, q) {
		const box = $("#sbo-sug-" + i);
		if (!box) return;
		if (!q || q.length < 2) { box.classList.add("hide"); return; }
		S.mrQ = q;
		const r = await call("mr_items", { q: q }).catch(() => ({ items: [] }));
		if (S.mrQ !== q) return;
		const it = r.items || [];
		box.innerHTML = it.length ? it.map((x) => `<a data-a="mr-pick" data-i="${i}" data-c="${esc(x.name)}" data-n="${esc(x.item_name)}" data-u="${esc(x.uom)}"><b>${esc(x.item_name)}</b><span>${esc(x.name)} · ${esc(x.uom)}</span></a>`).join("")
			: `<div class="sbo-mut" style="padding:8px">No item found. Type another word, or ask purchase to add the item.</div>`;
		box.classList.remove("hide");
	}
	async function mrSend(btn) {
		const rows = S.mr.rows.filter((r) => r.item_code && Number(r.qty) > 0);
		if (!rows.length) { toast("Pick an item from the list and give the quantity.", "warn"); return; }
		if (rows.length < S.mr.rows.filter((r) => r.item_name || r.qty).length) { toast("Each line needs an item picked from the list and a quantity.", "warn"); return; }
		btn.disabled = true;
		try {
			const r = await call("mr_create", { project: curSite().name, schedule_date: $("#sbo-mr-date").value, kind: S.mr.kind, remarks: $("#sbo-mr-note").value,
				items: JSON.stringify(rows.map((x) => ({ item_code: x.item_code, qty: x.qty, remarks: x.remarks }))) });
			S.reqs = r.requests || null;
			const o = $("#sbo-mr"); if (o) o.remove();
			toast("Request " + r.mr + " sent to purchase.", "ok");
			render();
		} catch (e) { btn.disabled = false; toast(e.message, "warn"); }
	}

	// ---------------------------------------------------------------- stay signed in on this phone until Logout
	const DEV_KEY = "sbo-dev-token";
	async function deviceRegister() {
		try {
			if (localStorage.getItem(DEV_KEY)) return;
			const r = await fetch("/api/method/sbi_projects.api.office_auth.register", { method: "POST", credentials: "same-origin",
				headers: { "Content-Type": "application/json", Accept: "application/json", "X-Frappe-CSRF-Token": await token() },
				body: JSON.stringify({ device: (NATIVE ? "SBI Office app " + APP_VER : "") + " " + (navigator.userAgent || "").slice(0, 100) }) }).then((x) => x.json()).catch(() => ({}));
			if (r && r.message && r.message.token) localStorage.setItem(DEV_KEY, r.message.token);
		} catch (e) { /* the server update is not there yet: the normal login still works */ }
	}
	async function logout() {
		if (!window.confirm("Log out of SBI Office on this phone? You will need your user id and password again.")) return;
		try {
			const tk = localStorage.getItem(DEV_KEY);
			if (tk) await fetch("/api/method/sbi_projects.api.office_auth.forget", { method: "POST", credentials: "same-origin",
				headers: { "Content-Type": "application/json", Accept: "application/json", "X-Frappe-CSRF-Token": await token() }, body: JSON.stringify({ token: tk }) }).catch(() => {});
			localStorage.removeItem(DEV_KEY);
		} catch (e) { /* ignore */ }
		try { await fetch("/api/method/logout", { method: "POST", credentials: "same-origin", headers: { "X-Frappe-CSRF-Token": await token() } }); } catch (e) { /* ignore */ }
		location.href = "/login?redirect-to=" + encodeURIComponent(APP);
	}

	async function loadMonth() {
		S.month = null;
		render();
		try { const r = await call("month", { back: S.back }); S.month = r.month_view || { days: [] }; } catch (e) { S.month = { days: [] }; toast(e.message); }
		render();
	}
	// ---- when the app opens: 1) a newer app? (phone notification that opens the download) 2) notifications and GPS allowed?
	function appIssues() {
		const out = [];
		if (!NATIVE) return out;
		if (NEED_UPDATE) out.push({ k: "upd", t: "New SBI Office app " + LATEST_APP + " is ready", d: "Download it and install it over this one. Your login stays.", b: "Download update", a: "dlapk" });
		if (typeof NATIVE.notifEnabled === "function") {
			let n = true, lp = true, lo = true;
			try { n = NATIVE.notifEnabled(); lp = NATIVE.locPerm(); lo = NATIVE.locOn(); } catch (e) { /* ignore */ }
			if (!n) out.push({ k: "notif", t: "Notifications are off", d: "Punch reminders and attendance alerts cannot ring on this phone.", b: "Turn on notifications", a: "set-notif" });
			if (!lp) out.push({ k: "locp", t: "Location is not allowed for SBI Office", d: "The app needs your location to punch IN / OUT.", b: "Allow location", a: "ask-perm" });
			else if (!lo) out.push({ k: "locon", t: "GPS / Location is switched off", d: "Switch on Location so the punch can find the office.", b: "Turn on GPS", a: "set-loc" });
		} else if (S.gpsErr && /blocked/i.test(S.gpsErr)) {
			out.push({ k: "locp", t: "Location is blocked", d: "Open phone Settings → Apps → SBI Office → Permissions → Location → Allow.", b: "", a: "" });
		}
		return out;
	}
	// Settings: sound on / off, and the phone's notification and location status
	function settings() {
		const old = $("#sbo-set");
		if (old) old.remove();
		let n = null, lp = null, lo = null;
		if (NATIVE && typeof NATIVE.notifEnabled === "function") { try { n = NATIVE.notifEnabled(); lp = NATIVE.locPerm(); lo = NATIVE.locOn(); } catch (e) { /* ignore */ } }
		else if ("Notification" in window) n = Notification.permission === "granted";
		const st = (v) => v === null ? `<span class="sbo-pill n">–</span>` : v ? `<span class="sbo-pill g">On</span>` : `<span class="sbo-pill r">Off</span>`;
		const ov = document.createElement("div");
		ov.className = "sbo-sheet";
		ov.id = "sbo-set";
		ov.innerHTML = `<div class="sbo-sheet-in"><div class="sbo-sheet-h"><b>Settings</b><button data-a="set-close" aria-label="Close">✕</button></div>
			<div class="sbo-set-row"><div><b>Notification sound</b><div class="sbo-mut">One short ding when a reminder or alert comes. Vibration stays on.</div></div>
				<label class="sbo-switch"><input type="checkbox" id="set-sound" ${soundOn() ? "checked" : ""}><span></span></label></div>
			${NATIVE ? `<div class="sbo-mut" style="margin:-4px 0 8px">When SBI Office is closed, Android plays its own alert sound. To switch that off too: <a data-a="set-notif">Phone sound settings ›</a></div>` : ""}
			<div class="sbo-set-row"><div><b>Notifications</b><div class="sbo-mut">Needed for punch reminders and alerts.</div></div>${st(n)}</div>
			${n === false ? `<button class="sbo-btn pri" data-a="${NATIVE ? "set-notif" : "ask-notif-web"}">Turn on notifications</button>` : ""}
			<div class="sbo-set-row"><div><b>Location (GPS)</b><div class="sbo-mut">Needed to punch IN / OUT.</div></div>${st(lp === null ? (S.gpsErr ? false : (S.pos ? true : null)) : (lp && lo))}</div>
			${lp === false ? `<button class="sbo-btn pri" data-a="ask-perm">Allow location</button>` : lo === false ? `<button class="sbo-btn pri" data-a="set-loc">Turn on GPS</button>` : ""}
			<div class="sbo-set-row"><div><b>Test</b><div class="sbo-mut">Play the sound and vibrate once.</div></div><button class="sbo-btn" data-a="set-test">Test</button></div></div>`;
		document.body.appendChild(ov);
		ov.querySelector("#set-sound").addEventListener("change", (e) => {
			try { localStorage.setItem("sbo-sound", e.target.checked ? "on" : "off"); } catch (x) { /* ignore */ }
			toast(e.target.checked ? "Sound on" : "Sound off – only vibration", "ok");
			if (e.target.checked) chime();
		});
	}
	// About: which app is installed, which version of the screens is running, is it the latest
	function about() {
		const d = S.d || {};
		let signed = "";
		try { signed = localStorage.getItem("sbo-dev-token") ? "Yes – stays signed in until Log out" : "Only until the server session ends"; } catch (e) { signed = "–"; }
		const rows = [
			["Android app", NATIVE ? APP_VER + (NEED_UPDATE ? " (update to " + LATEST_APP + " needed)" : " – latest") : (IOS ? (STANDALONE ? "iPhone Home Screen app" : "iPhone Safari") : "Browser (not the Android app)")],
			["Latest Android app", LATEST_APP],
			["Screens & features", WEB_VER + " · " + WEB_DATE + " (always the newest – loaded from the server)"],
			["Signed in as", (d.employee || {}).employee_name ? d.employee.employee_name + " · " + (d.user || "") : (d.user || "")],
			["This phone", signed],
			["Server", location.host],
		];
		const ov = document.createElement("div");
		ov.className = "sbo-sheet";
		ov.id = "sbo-about";
		ov.innerHTML = `<div class="sbo-sheet-in"><div class="sbo-sheet-h"><b>About SBI Office</b><button data-a="about-close" aria-label="Close">✕</button></div>
			<div class="sbo-about-logo">${d.logo ? `<img src="${esc(d.logo)}" alt="">` : "⏱"}</div>
			<div style="text-align:center;margin-bottom:12px"><b style="font-size:17px">SBI Office</b><div class="sbo-mut">Attendance and site app – Shiv Bharat</div></div>
			<table class="sbo-tbl sbo-about-t"><tbody>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td><b>${esc(r[1])}</b></td></tr>`).join("")}</tbody></table>
			${NATIVE && NEED_UPDATE ? `<a class="sbo-btn pri" style="display:block;text-align:center;margin-top:12px;text-decoration:none;color:#fff" href="${APK_EXT}" target="_blank" rel="noopener" data-a="dlapk">Download app ${esc(LATEST_APP)}</a>` : ""}
			<div class="sbo-mut" style="margin-top:12px">New screens and features come to every phone by themselves. A new Android app download is asked for only when the phone part of the app changes.</div></div>`;
		document.body.appendChild(ov);
	}
	// ---------------------------------------------------------------- MY LEAVE & REQUESTS (inside the app)
	async function meOpen(tab) {
		if (!(S.d || {}).employee) { toast("Your login is not linked to an employee. Ask HR to put your login on your Employee record.", "warn"); return; }
		const old = $("#sbo-me");
		if (old) old.remove();
		S.me = { tab: tab || "leave", d: null };
		const ov = document.createElement("div");
		ov.className = "sbo-sheet";
		ov.id = "sbo-me";
		ov.innerHTML = `<div class="sbo-sheet-in" id="sbo-me-in"><div class="sbo-me-load"><div class="sbo-spin"></div></div></div>`;
		document.body.appendChild(ov);
		try { S.me.d = await selfApi("me_home"); } catch (e) { ov.remove(); toast(e.message, "warn"); return; }
		meDraw();
	}
	function meStatus(r, kind) {
		if (kind === "leave") {
			if (r.docstatus === 2 || r.status === "Cancelled") return ["Cancelled", "n"];
			if (r.status === "Approved") return ["Approved", "g"];
			if (r.status === "Rejected") return ["Rejected", "r"];
			return ["Waiting for approval", "a"];
		}
		const st = r.sbi_status || (r.docstatus === 1 ? "Approved" : "Pending");
		return st === "Approved" ? ["Approved", "g"] : st === "Rejected" ? ["Rejected", "r"] : ["Waiting for approval", "a"];
	}
	function meDraw() {
		const box = $("#sbo-me-in");
		if (!box || !S.me) return;
		const d = S.me.d || {}, t = S.me.tab, today = ymd(new Date());
		const tabs = [["leave", "Apply leave"], ["att", "Attendance request"], ["list", "My requests"]];
		let h = `<div class="sbo-sheet-h"><b>${esc((tabs.find((x) => x[0] === t) || tabs[0])[1])}</b><button data-a="me-close" aria-label="Close">✕</button></div>
			<div class="sbo-seg">${tabs.map((x) => `<a data-a="me-tab" data-k="${x[0]}" class="${x[0] === t ? "on" : ""}">${esc(x[1])}</a>`).join("")}</div>`;
		if (t === "leave") {
			const bal = d.leave_balance || [];
			if (bal.length) h += `<div class="sbo-me-bal">${bal.map((b) => `<div><b>${Number(b.left).toFixed(b.left % 1 ? 1 : 0)}</b><span>${esc(b.leave_type)}</span><i>${Number(b.used)} used of ${Number(b.allocated)}</i></div>`).join("")}</div>`;
			// only the leave types this person can take: types with a balance, and Leave Without Pay
			const free = d.leave_types_free || (d.leave_types || []).filter((x) => /without pay/i.test(x));
			const lt = bal.filter((b) => Number(b.left) > 0).map((b) => b.leave_type).concat(free.filter((x) => !bal.some((b) => b.leave_type === x && Number(b.left) > 0)));
			if (!bal.some((b) => Number(b.left) > 0)) h += `<div class="sbo-banner warn" style="margin-bottom:6px">You have no paid leave balance yet, so only <b>${esc(free.join(" / ") || "Leave Without Pay")}</b> can be applied. Ask HR to give your yearly leave (Casual / Sick).</div>`;
			h += `<label class="sbo-lbl">Leave type<select id="me-lt">${lt.map((x) => `<option${/casual/i.test(x) ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
				<div class="sbo-me-2"><label class="sbo-lbl">From<input id="me-from" type="date" value="${today}"></label><label class="sbo-lbl">To<input id="me-to" type="date" value="${today}"></label></div>
				<label class="sbo-tick"><input id="me-half" type="checkbox"> Half day (on the From date)</label>
				<label class="sbo-lbl">Reason<textarea id="me-why" rows="2" placeholder="e.g. family function, not feeling well"></textarea></label>
				<div class="sbo-mut">Your leave goes to HR / your leave approver. You get a notification when it is approved.</div>
				<div class="sbo-row"><button class="sbo-btn pri" data-a="me-send" data-k="leave">Apply leave</button></div>`;
		} else if (t === "att") {
			const rs = (d.att_reasons && d.att_reasons.length) ? d.att_reasons : ["On Duty", "Work From Home"];
			h += `<div class="sbo-mut" style="margin-bottom:8px">Use this when you could not punch – forgot to punch, on duty at a client / site, travel, work from home or a phone problem. HR approves it and your attendance is marked.</div>
				<label class="sbo-lbl">Type<select id="me-rs">${rs.map((x) => `<option>${esc(x)}</option>`).join("")}</select></label>
				<div class="sbo-me-2"><label class="sbo-lbl">From<input id="me-from" type="date" value="${today}"></label><label class="sbo-lbl">To<input id="me-to" type="date" value="${today}"></label></div>
				<label class="sbo-tick"><input id="me-half" type="checkbox"> Half day (on the From date)</label>
				<label class="sbo-lbl">Where were you and what work<textarea id="me-why" rows="2" placeholder="e.g. Forgot to punch IN – reached office 9:05. / Site visit at Oragadam with the client."></textarea></label>
				<div class="sbo-row"><button class="sbo-btn pri" data-a="me-send" data-k="att">Send request</button></div>`;
		} else {
			const L = (d.leaves || []).map((r) => Object.assign({ kind: "leave" }, r)).concat((d.att_requests || []).map((r) => Object.assign({ kind: "att" }, r)));
			L.sort((a, b) => String(b.from_date).localeCompare(String(a.from_date)));
			if (!L.length) h += `<div class="sbo-empty">No leave or attendance requests yet.</div>`;
			h += L.map((r) => {
				const st = meStatus(r, r.kind);
				const days = r.kind === "leave" ? (Number(r.total_leave_days || 0) + " day" + (Number(r.total_leave_days) === 1 ? "" : "s")) : (r.half_day ? "Half day" : "");
				const can = r.docstatus === 0 && st[0] === "Waiting for approval";
				return `<div class="sbo-me-req"><div class="sbo-me-ic">${r.kind === "leave" ? "🌴" : "📝"}</div><div style="flex:1;min-width:0">
					<b>${esc(r.kind === "leave" ? r.leave_type : "Attendance · " + (r.reason || ""))}</b>
					<div class="sbo-mut">${esc(dmy(r.from_date))}${r.to_date && String(r.to_date) !== String(r.from_date) ? " to " + esc(dmy(r.to_date)) : ""}${days ? " · " + esc(days) : ""}</div>
					${(r.description || r.explanation) ? `<div class="sbo-mut sbo-me-why">${esc(r.description || r.explanation)}</div>` : ""}
					${r.hr_remarks ? `<div class="sbo-mut">HR: ${esc(r.hr_remarks)}</div>` : ""}</div>
					<div class="sbo-me-st"><span class="sbo-pill ${st[1]}">${esc(st[0])}</span>${can ? `<button class="sbo-btn sm" data-a="me-wd" data-kind="${r.kind}" data-n="${esc(r.name)}">Withdraw</button>` : ""}</div></div>`;
			}).join("");
		}
		box.innerHTML = h;
	}
	async function meSend(btn) {
		const k = btn.dataset.k, f = ($("#me-from") || {}).value, to = ($("#me-to") || {}).value || f, why = (($("#me-why") || {}).value || "").trim(), half = $("#me-half") && $("#me-half").checked ? 1 : 0;
		if (!f) { toast("Choose the date.", "warn"); return; }
		if (to < f) { toast("The To date is before the From date.", "warn"); return; }
		if (!why) { toast(k === "leave" ? "Write the reason for the leave." : "Write where you were and what work.", "warn"); return; }
		btn.disabled = true;
		const lbl = btn.textContent;
		btn.textContent = "Sending…";
		try {
			if (k === "leave") await selfApi("me_leave_req", { leave_type: $("#me-lt").value, from_date: f, to_date: to, half_day: half, description: why });
			else await selfApi("me_att_req", { reason: $("#me-rs").value, from_date: f, to_date: to, half_day: half, explanation: why });
			toast(k === "leave" ? "Leave applied. HR will approve it – you will get a notification." : "Attendance request sent to HR.", "ok");
			S.me.d = await selfApi("me_home");
			S.me.tab = "list";
			meDraw();
		} catch (e) {
			btn.disabled = false; btn.textContent = lbl;
			let m = String(e.message || "");
			if (/allocation period|Insufficient leave balance|no leave allocation/i.test(m)) m = "You do not have enough " + (($("#me-lt") || {}).value || "leave") + " balance for these days. Choose another leave type, or ask HR to give your leave.";
			else if (/Holiday List/i.test(m)) m = "The holiday calendar is not set for your company. Please inform HR.";
			else if (/overlap|already applied|Attendance Request.*exist/i.test(m)) m = "You already have a request for these dates. See “My requests”.";
			toast(m, "warn");
		}
	}
	async function meWithdraw(btn) {
		if (!window.confirm("Withdraw this request?")) return;
		btn.disabled = true;
		try {
			await selfApi("me_cancel_req", { kind: btn.dataset.kind, name: btn.dataset.n });
			toast("Request withdrawn.", "ok");
			S.me.d = await selfApi("me_home");
			meDraw();
		} catch (e) { btn.disabled = false; toast(e.message, "warn"); }
	}
	// ---------------------------------------------------------------- PASSWORD (inside the app; forced on the first login)
	function pwSheet(forced) {
		const old = $("#sbo-pw");
		if (old) old.remove();
		const ov = document.createElement("div");
		ov.className = "sbo-sheet" + (forced ? " forced" : "");
		ov.id = "sbo-pw";
		ov.innerHTML = `<div class="sbo-sheet-in"><div class="sbo-sheet-h"><b>${forced ? "Set your own password" : "Change password"}</b>${forced ? "" : `<button data-a="pw-close" aria-label="Close">✕</button>`}</div>
			${forced ? `<div class="sbo-banner warn" style="margin-bottom:10px">You signed in with the starting password. Please set your own password to continue.</div>` : ""}
			<label class="sbo-lbl">New password<input id="pw-1" type="password" autocomplete="new-password" placeholder="At least 8, letters and numbers"></label>
			<label class="sbo-lbl">Type it again<input id="pw-2" type="password" autocomplete="new-password"></label>
			<label class="sbo-tick"><input id="pw-show" type="checkbox" onchange="document.getElementById('pw-1').type=document.getElementById('pw-2').type=this.checked?'text':'password'"> Show password</label>
			<div class="sbo-mut">Example: Ravi@4521. This phone stays signed in; other phones will need the new password.</div>
			<div class="sbo-row"><button class="sbo-btn pri" data-a="pw-save" data-f="${forced ? 1 : 0}">Save password</button>${forced ? `<button class="sbo-btn" data-a="logout">Log out</button>` : ""}</div></div>`;
		document.body.appendChild(ov);
		setTimeout(() => { const a = $("#pw-1"); if (a) a.focus(); }, 50);
	}
	async function pwSave(btn) {
		const a = $("#pw-1").value, b = $("#pw-2").value;
		if (a.length < 8) { toast("The password must have at least 8 letters / numbers.", "warn"); return; }
		if (a !== b) { toast("The two passwords are not the same.", "warn"); return; }
		btn.disabled = true;
		try {
			await selfApi("set_password", { new_password: a });
			const o = $("#sbo-pw"); if (o) o.remove();
			toast("Password changed.", "ok");
			// the saved phone sign-in is tied to the old password: register this phone again
			try { localStorage.removeItem(DEV_KEY); } catch (e) { /* ignore */ }
			if (btn.dataset.f === "1") { load(); } else { deviceRegister(); }
		} catch (e) { btn.disabled = false; toast(e.message, "warn"); }
	}
	function webCheck() {
		const PH = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
		if (!PH) return;
		const list = [];
		const canNotif = "Notification" in window && !(IOS && !STANDALONE);
		if (canNotif && Notification.permission !== "granted") {
			list.push(Notification.permission === "denied"
				? { k: "notif", t: "Notifications are blocked", d: "Open the browser's site settings for this page → Notifications → Allow, then come back.", b: "", a: "" }
				: { k: "notif", t: "Notifications are off", d: "Punch reminders and alerts need notifications.", b: "Turn on notifications", a: "ask-notif-web" });
		}
		if (S.gpsErr && /blocked|denied|not allowed/i.test(S.gpsErr)) list.push({ k: "locp", t: "Location is blocked", d: "Allow location for this site (browser site settings → Location → Allow), then come back.", b: "", a: "" });
		let ov = $("#sbo-check");
		if (!list.length) { if (ov) { ov.remove(); document.body.classList.remove("sbo-noscroll"); } return; }
		if (!ov) { ov = document.createElement("div"); ov.id = "sbo-check"; ov.className = "sbo-check"; document.body.appendChild(ov); }
		ov.innerHTML = `<div class="sbo-card"><h3>Before you start</h3>
			${list.map((x) => `<div class="sbo-chk"><b>⚠️ ${esc(x.t)}</b><div class="sbo-mut">${esc(x.d)}</div>${x.a ? `<button class="sbo-btn pri" data-a="${x.a}">${esc(x.b)}</button>` : ""}</div>`).join("")}
			<div class="sbo-row" style="justify-content:flex-end"><button class="sbo-btn" data-a="chk-again">Check again</button></div></div>`;
		document.body.classList.add("sbo-noscroll");
	}
	// the update screen: covers the whole app until the new version is installed (no "Later")
	function updateWall() {
		let ov = $("#sbo-upd");
		if (!ov) { ov = document.createElement("div"); ov.id = "sbo-upd"; ov.className = "sbo-upd"; document.body.appendChild(ov); }
		const ck = $("#sbo-check"); if (ck) ck.remove();
		ov.innerHTML = `<div class="sbo-upd-in"><div class="sbo-upd-logo">📲</div>
			<h2>Update SBI Office</h2>
			<p>A new version of the app is needed before you can punch.<br><span>Your version ${esc(APP_VER || "?")} → new version <b>${esc(LATEST_APP)}</b></span></p>
			<a class="sbo-btn pri big" href="${APK_EXT}" target="_blank" rel="noopener" data-a="dlapk">Download update</a>
			${NEW_KEY ? `<ol><li>Tap <b>Download update</b> – Chrome downloads the app. Wait until it finishes.</li>
				<li><b>Remove the old app once:</b> long-press the SBI Office icon → <b>Uninstall</b> (or App info → Uninstall).</li>
				<li>Open Chrome → ⋮ → <b>Downloads</b> → tap <b>SBI-Office-v${esc(LATEST_APP)}.apk</b> → <b>Install</b>. If asked, allow “Install unknown apps” for Chrome.</li>
				<li>Open SBI Office, sign in again and allow camera, location and notifications.</li></ol>
				<p class="sbo-mut">This one time the old app must be removed first – otherwise the phone says “App not installed”. Your punches and records are safe on the server.</p>`
			: `<ol><li>Tap <b>Download update</b> – Chrome downloads the app.</li><li>Open the downloaded file (SBI-Office-v${esc(LATEST_APP)}.apk).</li>
				<li>Tap <b>Install</b> / <b>Update</b>. If asked, allow “Install unknown apps” for Chrome.</li><li>Open SBI Office again. Your login stays.</li></ol>
			<button class="sbo-btn" data-a="upd-check">I have installed it – open again</button>`}</div>`;
		document.body.classList.add("sbo-noscroll");
	}
	function appCheck() {
		if (!NATIVE) { webCheck(); return; }
		if (NEED_UPDATE) {
			let last = 0;
			try { last = Number(localStorage.getItem("sbo-upd-note") || 0); } catch (e) { /* ignore */ }
			if (Date.now() - last > 6 * 3600 * 1000) {
				try { localStorage.setItem("sbo-upd-note", String(Date.now())); } catch (e) { /* ignore */ }
				try {
					if (typeof NATIVE.notifyLink === "function") NATIVE.notifyLink("SBI Office update " + LATEST_APP, NEW_KEY ? "Tap to download. Then uninstall the old SBI Office once and install the downloaded file." : "Tap here to download the new app, then open the downloaded file and install it.", APK_EXT);
					else NATIVE.notify("SBI Office update " + LATEST_APP + " is ready", "Open SBI Office and tap Download update.");
				} catch (e) { /* ignore */ }
			}
			updateWall();
			return;
		}
		const list = appIssues();
		let ov = $("#sbo-check");
		if (!list.length) { if (ov) { ov.remove(); document.body.classList.remove("sbo-noscroll"); toast("All set: notifications and GPS are on.", "ok"); } return; }
		if (!ov) { ov = document.createElement("div"); ov.id = "sbo-check"; ov.className = "sbo-check"; document.body.appendChild(ov); }
		ov.innerHTML = `<div class="sbo-card"><h3>Before you start</h3>
			${list.map((x) => `<div class="sbo-chk ${x.k === "upd" ? "upd" : ""}"><b>${x.k === "upd" ? "📲" : "⚠️"} ${esc(x.t)}</b><div class="sbo-mut">${esc(x.d)}</div>
				${x.a === "dlapk" ? `<a class="sbo-btn pri" href="${APK_EXT}" target="_blank" rel="noopener" data-a="dlapk">${esc(x.b)}</a>` : x.a ? `<button class="sbo-btn pri" data-a="${x.a}">${esc(x.b)}</button>` : ""}</div>`).join("")}
			<div class="sbo-mut" style="margin-top:6px">SBI Office needs both to work. After turning them on, come back here.</div>
			<div class="sbo-row" style="justify-content:flex-end"><button class="sbo-btn" data-a="chk-again">I have turned them on – check again</button></div></div>`;
		document.body.classList.add("sbo-noscroll");
	}
	async function load() {
		appCheck();
		if (NEED_UPDATE) return;
		if (WEBPUSH && Notification.permission === "granted" && !S.wpDone) { S.wpDone = true; webPushSubscribe(true); }
		S.d = await call("status");
		if (S.d.must_change) { pwSheet(true); return; }
		deviceRegister();
		if (!S.d.employee && S.d.is_manager && S.tab === "punch" && !S.chosen) S.tab = "team";
		render();
		remTick();
		nativeSchedule();
		showAlerts();
		goHash();
	}
	// a tapped notification opens the app at #punch (punch now) or #report (today's attendance report)
	async function goHash() {
		const h = (location.hash || "").replace("#", "");
		if (!h || !S.d) return;
		try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
		if (h === "report" && S.d.is_manager) {
			S.tab = "team";
			const t = ymd(new Date());
			S.rp = { preset: "custom", from: t, to: t };
			render();
			await loadReport();
			const c = [...document.querySelectorAll(".sbo-card h3")].find((x) => /Attendance report/.test(x.textContent));
			if (c) c.scrollIntoView({ behavior: "smooth", block: "start" });
		} else if (h === "leave" && S.d.employee) {
			meOpen("leave");
		} else if (h === "punch" && S.d.employee) {
			S.tab = "punch";
			render();
			// open the camera as soon as the location is found (up to 20 seconds)
			for (let i = 0; i < 40; i++) {
				if ($("#sbo-cam")) return;
				const g = gpsState();
				if (g.ok) { openCam(); return; }
				await new Promise((r) => setTimeout(r, 500));
			}
			toast("Waiting for your location… tap PUNCH when it is found.", "warn");
		}
	}
	window.addEventListener("hashchange", () => { if (S.d) goHash(); });
	// leave / attendance request approved or rejected: show it once as a phone notification
	function showAlerts() {
		const al = (S.d && S.d.alerts) || [];
		if (!al.length) return;
		al.forEach((a, i) => setTimeout(() => notify({ key: "alert-" + a.name, title: /REJECTED/.test(a.subject) ? "Request rejected" : "Request approved", body: a.subject }), i * 1500));
		call("seen", { names: JSON.stringify(al.map((a) => a.name)) }).catch(() => {});
		S.d.alerts = [];
	}

	function mrRead() {
		document.querySelectorAll("#sbo-mr-rows .sbo-mrrow").forEach((row) => {
			const r = S.mr.rows[Number(row.dataset.i)];
			if (!r) return;
			const nm = row.querySelector(".mr-q").value;
			if (nm !== r.item_name) { r.item_name = nm; r.item_code = ""; r.uom = ""; }
			r.qty = row.querySelector(".mr-qty").value;
			r.remarks = row.querySelector(".mr-rem").value;
		});
	}
	document.addEventListener("input", (ev) => {
		const t = ev.target;
		if (t.classList && t.classList.contains("mr-q")) {
			const i = Number(t.dataset.i), r = S.mr.rows[i];
			if (r) { r.item_code = ""; r.uom = ""; r.item_name = t.value; }
			clearTimeout(S.mrT);
			S.mrT = setTimeout(() => mrSearch(i, t.value.trim()), 250);
		}
	});
	document.addEventListener("change", (ev) => {
		if (ev.target.id === "sbo-site") { S.site = ev.target.value; try { localStorage.setItem("sbo-site", S.site); } catch (e) { /* ignore */ } S.reqs = null; render(); }
	});
	document.addEventListener("click", async (ev) => {
		const mn = $("#sbo-menu");
		if (mn && !mn.classList.contains("hide") && !ev.target.closest("#sbo-menu, [data-a=menu]")) mn.classList.add("hide");
		const el = ev.target.closest("[data-a]");
		if (!el || !el.closest(".sbo, .sbo-cam, .sbo-check, .sbo-frame, .sbo-sheet, .sbo-upd")) return;
		if (el.classList.contains("sbo-sheet") && ev.target === el && !el.classList.contains("forced")) { el.remove(); return; }
		const a = el.dataset.a;
		if (a === "tab") { if (document.querySelector(".sbo-frame")) frameClose(); if (S.lab) labClose(); S.tab = el.dataset.t; if (S.tab === "month") loadMonth(); else render(); window.scrollTo(0, 0); }
		else if (a === "menu") { const m = $("#sbo-menu"); if (m) m.classList.toggle("hide"); return; }
		else if (a === "logout") logout();
		else if (a === "upd-check") { location.reload(); }
		else if (a === "about") { const m = $("#sbo-menu"); if (m) m.classList.add("hide"); about(); }
		else if (a === "about-close") { const o = $("#sbo-about"); if (o) o.remove(); }
		else if (a === "site-open") siteOpen(el.dataset.k);
		else if (a === "lab-close") labClose();
		else if (a === "lab-flip") labFlip();
		else if (a === "lab-cancel") labCancel();
		else if (a === "lab-go") labGo(el);
		else if (a === "lab-reg") labRegister(el);
		else if (a === "lab-move") labMove(el);
		else if (a === "lab-wt") { document.querySelectorAll("[data-a=lab-wt]").forEach((x) => x.classList.toggle("on", x === el)); }
		else if (a === "lab-workers") { labClose(); siteOpen("workers"); }
		else if (a === "cash-ask") cashAsk();
		else if (a === "cash-close") { const o = $("#sbo-cashask"); if (o) o.remove(); }
		else if (a === "cash-send") cashSend(el);
		else if (a === "cash-hist") { S.cashHist = !S.cashHist; render(); }
		else if (a === "site-change") { S.sitePick = 1; render(); window.scrollTo(0, 0); }
		else if (a === "site-cancel") { S.sitePick = 0; render(); }
		else if (a === "site-pick") { S.site = el.dataset.s; S.sitePick = 0; S.cash = null; try { localStorage.setItem("sbo-site", S.site); } catch (e) { /* ignore */ } S.reqs = null; render(); window.scrollTo(0, 0); toast("Site set: " + ((((S.d || {}).sites || []).find((x) => x.name === S.site) || {}).project_name || S.site), "ok"); }
		else if (a === "frame-close") frameClose();
		else if (a === "mr-new") mrForm();
		else if (a === "mr-close") { const o = $("#sbo-mr"); if (o) o.remove(); }
		else if (a === "mr-reload") { S.reqs = null; render(); }
		else if (a === "mr-kind") { S.mr.kind = el.dataset.k; document.querySelectorAll("#sbo-mr-kind a").forEach((x) => x.classList.toggle("on", x === el)); }
		else if (a === "mr-add") { mrRead(); S.mr.rows.push({ item_code: "", item_name: "", uom: "", qty: "", remarks: "" }); mrRows(); }
		else if (a === "mr-del") { mrRead(); S.mr.rows.splice(Number(el.dataset.i), 1); mrRows(); }
		else if (a === "mr-pick") { mrRead(); const r = S.mr.rows[Number(el.dataset.i)]; r.item_code = el.dataset.c; r.item_name = el.dataset.n; r.uom = el.dataset.u; mrRows(); const qn = document.querySelector('.mr-qty[data-i="' + el.dataset.i + '"]'); if (qn) qn.focus(); }
		else if (a === "mr-send") { mrRead(); mrSend(el); }
		else if (a === "open") {
			if ((S.d || {}).next === "DONE") { toast("Today's attendance is already recorded – IN and OUT.", "ok"); return; }
			const g = gpsState();
			if (!g.ok) { toast(g.txt.replace(/<[^>]+>/g, ""), "warn"); return; }
			openCam();
		}
		else if (a === "cancel") closeCam();
		else if (a === "snap") doPunch();
		else if (a === "retake") { showLive(); camMsg("Keep your face inside the circle and tap the button."); gpsPaint(); }
		else if (a === "refacet") { if (S.faces) { delete S.faces[el.dataset.k]; setMode("enroll"); } }
		else if (a === "saveface") saveFaces();
		else if (a === "zset") { S.cx = null; S.cy = null; zoomApply(Number(el.dataset.z)); }
		else if (a === "zauto") { S.autoFit = true; zoomApply(S.zoom, true); }
		else if (a === "zin") zoomApply((S.zoom || 1) + ((S.zoom || 1) < 1 ? 0.1 : 0.25));
		else if (a === "zout") zoomApply((S.zoom || 1) - ((S.zoom || 1) <= 1 ? 0.1 : 0.25));
		else if (a === "resetface") {
			if (!window.confirm("Clear this employee's face photos? They will take new ones at the next punch.")) return;
			try { const r = await call("reset_face"); S.d.employee = Object.assign(S.d.employee || {}, r.employee || {}); render(); toast("Face photos cleared.", "ok"); } catch (e) { toast(e.message); }
		}
		else if (a === "notify") askNotify();
		else if (a === "pushtest") pushTest(el);
		else if (a === "dlapk") {
			// the app opens the download in Chrome (the in-app page cannot save files)
			if (NATIVE && typeof NATIVE.openUrl === "function") { ev.preventDefault(); NATIVE.openUrl(APK_EXT); }
			toast("Downloading the app… When it finishes, open the file and tap Install (allow “Install unknown apps” for Chrome if asked).", "info");
		}
		else if (a === "set-notif") { try { NATIVE.openSettings("notif"); } catch (e) { /* ignore */ } }
		else if (a === "set-loc") { try { NATIVE.openSettings("loc"); } catch (e) { /* ignore */ } }
		else if (a === "ask-perm") {
			try { NATIVE.askPerms(); } catch (e) { /* ignore */ }
			// asked before and "don't ask again": no dialog comes, so open the app's settings page
			setTimeout(() => { try { if (!NATIVE.locPerm()) NATIVE.openSettings("app"); } catch (e) { /* ignore */ } }, 2500);
		}
		else if (a === "settings") settings();
		else if (a === "set-close") { const o = $("#sbo-set"); if (o) o.remove(); }
		else if (a === "set-test") { chime(); try { navigator.vibrate && navigator.vibrate([400, 150, 400, 150, 400]); } catch (x) { /* ignore */ } }
		else if (a === "ask-notif-web") { if ("Notification" in window) Notification.requestPermission().then(() => { appCheck(); const o = $("#sbo-set"); if (o) settings(); }); }
		else if (a === "chk-again") appCheck();
		else if (a === "chk-later") { S.later = {}; appIssues().forEach((x) => { S.later[x.k] = 1; }); const ov = $("#sbo-check"); if (ov) ov.remove(); }
		else if (a === "me") meOpen(el.dataset.k);
		else if (a === "me-tab") { S.me.tab = el.dataset.k; meDraw(); }
		else if (a === "me-send") meSend(el);
		else if (a === "me-wd") meWithdraw(el);
		else if (a === "me-close" || a === "pw-close") { const o = el.closest(".sbo-sheet"); if (o) o.remove(); }
		else if (a === "pw") pwSheet(false);
		else if (a === "pw-save") pwSave(el);
		else if (a === "hol-add") holAction("holiday_add", { date: ($("#sbo-hol-d") || {}).value, description: (($("#sbo-hol-n") || {}).value || "").trim() });
		else if (a === "hol-del") { if (confirm("Remove the holiday on " + dmy(el.dataset.d) + "?")) holAction("holiday_remove", { date: el.dataset.d }); }
		else if (a === "hol-week") { if (confirm("Add every " + el.dataset.w + " of this list as a holiday?")) holAction("holiday_weekly", { weekday: el.dataset.w }); }
		else if (a === "hol-new") holAction("holiday_list_new", { year: el.dataset.y });
		else if (a === "hol-all") { S.holAll = !S.holAll; render(); }
		else if (a === "rp-show") loadReport();
		else if (a === "rp-csv") reportCsv();
		else if (a === "rp-row") { const i = Number(el.dataset.i); S.rpOpen = S.rpOpen === i ? -1 : i; render(); }
		else if (a === "sharelink") {
			const u = el.dataset.u, t = el.dataset.t || "SBI Office";
			const msg = t + ": " + u;
			if (navigator.share) { navigator.share({ title: t, text: t, url: u }).catch(() => {}); }
			else if (navigator.clipboard) { navigator.clipboard.writeText(msg).then(() => toast("Link copied – paste it in WhatsApp")).catch(() => window.prompt("Copy this link", u)); }
			else window.prompt("Copy this link", u);
		}
		else if (a === "savesettings") {
			try {
				const r = await call("save_settings", { in_time: $("#sbo-in").value, out_time: $("#sbo-out").value, grace: $("#sbo-grace").value, reminder: $("#sbo-rem").value,
					start_day: $("#sbo-sd").value, radius: $("#sbo-rad2").value, block: $("#sbo-block").checked ? 1 : 0, office_name: $("#sbo-oname").value });
				S.d = Object.assign(S.d, r);
				render();
				toast("Settings saved.", "ok");
			} catch (e) { toast(e.message); }
		}
		else if (a === "mprev") { S.back += 1; loadMonth(); }
		else if (a === "mnext") { S.back = Math.max(0, S.back - 1); loadMonth(); }
		else if (a === "setoffice") {
			if (!S.pos) { toast("Your location is not found yet. Wait a few seconds and try again."); return; }
			if (!window.confirm("Set the office to where you are standing now (±" + S.pos.acc + " m)?")) return;
			try {
				const r = await call("set_office", { latitude: S.pos.lat, longitude: S.pos.lng, radius: $("#sbo-orad").value, office_name: $("#sbo-oname").value });
				S.d = Object.assign(S.d, r);
				render();
				toast("Office place saved.", "ok");
			} catch (e) { toast(e.message); }
		}
	});
	document.addEventListener("input", (ev) => { if (ev.target && ev.target.id === "sbo-zoom") zoomApply(ev.target.value); });
	document.addEventListener("change", (ev) => {
		if (ev.target.id === "sbo-hol-l") { S.hol.list = ev.target.value; holAction("holidays", { holiday_list: ev.target.value }); return; }
		if (ev.target.id === "sbo-rp-p") {
			const p = ev.target.value; S.rp.preset = p;
			if (p !== "custom") { const r = repRange(p); S.rp.from = r[0]; S.rp.to = r[1]; $("#sbo-rp-from").value = r[0]; $("#sbo-rp-to").value = r[1]; loadReport(); }
			return;
		}
		if (ev.target.id === "sbo-rp-from" || ev.target.id === "sbo-rp-to") { S.rp.preset = "custom"; const sel = $("#sbo-rp-p"); if (sel) sel.value = "custom"; return; }

	});
	window.addEventListener("resize", () => { if ($("#sbo-cam")) viewTransform(); });
	document.addEventListener("visibilitychange", () => { if (!document.hidden && S.d && !$("#sbo-cam")) load().catch(() => {}); });

	function start() {
		setInterval(clock, 10000);
		setInterval(remTick, 30000);
		startGps();
		load().catch((e) => { if (e.message !== "login" && $("#sbo")) $("#sbo").innerHTML = `<div class="sbo-wrap"><div class="sbo-card"><div class="sbo-banner warn">${esc(e.message || "Could not load.")} Check the internet and reload.</div></div></div>`; });
	}
	// wait for the page to finish (the login token is written after this script)
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
