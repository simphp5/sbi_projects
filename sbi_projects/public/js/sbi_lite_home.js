// SBI: Lite ERP as the start page, and a guard for an empty Lite ERP page.
//
// 1. The first time a browser tab opens the site (/, /desk or /app, for example right after
//    login), it goes to Lite ERP. Later visits to /desk in the same tab (the "Desktop" link)
//    show the normal desktop of app icons.
// 2. If the Lite ERP page ever opens empty (its page block did not load), the page is
//    reloaded once so Lite ERP appears.
(function () {
	if (window.__sbi_lite_home) return;
	try {
		if (window.top !== window) return; // pages shown inside Lite ERP's own frame
	} catch (e) {
		return;
	}
	window.__sbi_lite_home = 1;

	var ROUTE = "lite-erp";
	var FIRST_KEY = "sbi_lite_first_open";
	var FIX_KEY = "sbi_lite_empty_reload";

	function store(k, v) {
		try {
			if (v === undefined) return window.sessionStorage.getItem(k);
			window.sessionStorage.setItem(k, v);
		} catch (e) {
			return null;
		}
	}

	var path = (window.location.pathname || "/").replace(/\/+$/, "");
	var startPage = path === "" || path === "/desk" || path === "/app";
	var firstOpen = !store(FIRST_KEY);
	store(FIRST_KEY, "1");

	function ready() {
		return window.frappe && frappe.boot && frappe.app && frappe.router && frappe.get_route;
	}

	function canSeeLite() {
		var list = (frappe.boot && frappe.boot.allowed_workspaces) || [];
		for (var i = 0; i < list.length; i++) {
			if (list[i] && (list[i].name === "Lite ERP" || list[i].title === "Lite ERP")) return true;
		}
		return false;
	}

	function onLite() {
		var r = frappe.get_route() || [];
		return /^\/(desk|app)\/lite-erp\/?$/.test(window.location.pathname) || r[0] === ROUTE || r[1] === "Lite ERP";
	}

	// ---- 1. first open goes to Lite ERP
	var tries = 0;
	function goFirst() {
		if (!ready()) {
			if (tries++ < 200) setTimeout(goFirst, 100);
			return;
		}
		if (!canSeeLite()) return;
		var r = frappe.get_route() || [];
		if (!r.length || r[0] === "" || r[0] === "desktop" || r[0] === "Workspaces" && !r[1]) {
			frappe.set_route(ROUTE);
		}
	}
	if (firstOpen && startPage) goFirst();

	// ---- 2. empty Lite ERP page: reload once
	function liteShown() {
		var hosts = document.querySelectorAll(".custom-block-widget-box *");
		for (var i = 0; i < hosts.length; i++) {
			var sr = hosts[i].shadowRoot;
			if (sr && sr.querySelector("#lx")) return true;
		}
		return false;
	}
	var timer = null;
	function check(left) {
		if (!ready() || !onLite()) return;
		if (liteShown()) return;
		if (left > 0) {
			timer = setTimeout(function () { check(left - 1); }, 1500);
			return;
		}
		var last = parseInt(store(FIX_KEY) || "0", 10);
		if (Date.now() - last < 120000) return; // reloaded a moment ago: do not loop
		store(FIX_KEY, String(Date.now()));
		window.location.reload();
	}
	function watch() {
		if (timer) clearTimeout(timer);
		timer = setTimeout(function () { check(8); }, 2000);
	}
	var hooked = 0;
	function hook() {
		if (!ready()) {
			if (hooked++ < 200) setTimeout(hook, 100);
			return;
		}
		if (frappe.router.on) frappe.router.on("change", watch);
		watch();
	}
	hook();
})();
