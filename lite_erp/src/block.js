// SBI Lite ERP - single page: fixed top menu, drill-down screens, ERPNext forms open inside the page.
// root_element is the block's shadow root (given by Frappe).
const R = root_element;
// Typing in our boxes must not reach the desk: inside the shadow root the desk sees the key as typed on the page
// itself and opens the search bar / runs keyboard shortcuts. Plain keys stop here; Ctrl / Cmd / Alt shortcuts still pass.
["keydown", "keypress", "keyup"].forEach((evName) => {
	R.addEventListener(evName, (ev) => {
		const t = ev.composedPath ? ev.composedPath()[0] : ev.target;
		const editable = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ""));
		if (!editable || ev.ctrlKey || ev.metaKey || ev.altKey || ev.key === "Escape") return;
		ev.stopPropagation();
	});
});
const q = (s) => R.querySelector(s);
const API = "sbi_lite_erp";
// v16 desk lives at /desk (older sites use /app)
const BASE = window.location.pathname.indexOf("/app") === 0 ? "/app" : "/desk";

// ------------------------------------------------------------------ helpers
const esc = (v) => frappe.utils.escape_html(v === null || v === undefined ? "" : String(v));
const money = (v) => {
	// amounts are hidden for everyone except Administrator and the owner: the server sends none, so show a dash
	if (typeof S !== "undefined" && S.hideAmt && (v === null || v === undefined || !Number(v))) return "—";
	const n = Number(v || 0);
	return (n < 0 ? "-" : "") + "₹ " + Math.abs(Math.round(n)).toLocaleString("en-IN");
};
// short amount for cards: ₹ 25.58 L / ₹ 2.04 Cr (below one lakh as it is); hover shows the exact amount
const moneyS = (v) => {
	const full = money(v);
	const n = Number(v || 0), a = Math.abs(n);
	if (full === "—" || a < 100000) return full;
	const short = a >= 10000000 ? (a / 10000000).toFixed(2).replace(/\.?0+$/, "") + " Cr" : (a / 100000).toFixed(2).replace(/\.?0+$/, "") + " L";
	return `<span class="amt-s" title="${full}">${n < 0 ? "-" : ""}₹ ${short}</span>`;
};
const num = (v) => {
	const n = Math.round(Number(v || 0) * 1000) / 1000;
	return n.toLocaleString("en-IN");
};
const dt = (d) => (d ? frappe.datetime.str_to_user(String(d).slice(0, 10)) : "");
const dtm = (d) => (d ? dt(d) + " " + String(d).slice(11, 16) : "");
const slug = (doctype) => doctype.toLowerCase().replace(/ /g, "-");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Administrator: ?staff_view=1 shows Lite ERP the way staff see it (amounts hidden) until the tab is closed
try { if (/[?&]staff_view=1/.test(window.location.search)) sessionStorage.setItem("sbi_lite_staff_view", "1"); if (/[?&]staff_view=0/.test(window.location.search)) sessionStorage.removeItem("sbi_lite_staff_view"); } catch (e) { /* ignore */ }
const STAFF_VIEW = (() => { try { return sessionStorage.getItem("sbi_lite_staff_view") === "1"; } catch (e) { return false; } })();
const call = (action, args) =>
	frappe.call({ method: API, args: Object.assign({ action: action, company: S.company, fy: S.fy || "", fy_from: (S.fyr || [])[0] || "", fy_to: (S.fyr || [])[1] || "" }, STAFF_VIEW ? { preview_staff: 1 } : {}, args || {}) })
		.then((r) => (r && r.message) || {});
const statusPill = (s, docstatus) => {
	if (docstatus === 0) return `<span class="pill orange">Draft</span>`;
	const t = String(s || "");
	const cls = /paid|completed|fully|submitted/i.test(t) ? "green" : /overdue|unpaid|cancel/i.test(t) ? "red" : /partly|partial|draft/i.test(t) ? "orange" : "";
	return `<span class="pill ${cls}">${esc(t || "-")}</span>`;
};
async function waitFor(fn, ms) {
	const end = Date.now() + (ms || 15000);
	while (Date.now() < end) {
		let v = null;
		try { v = fn(); } catch (e) { v = null; }
		if (v) return v;
		await sleep(150);
	}
	throw new Error("Timed out");
}

// ------------------------------------------------------------------ icons (simple stroke icons)
const ICON_PATHS = {
	book: "M4 4h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4zM8 4v16M11 9h5M11 13h5",
	home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
	folder: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
	receipt: "M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4",
	cart: "M3 4h2l2.5 11h11L21 7H7M9 20h.01M18 20h.01",
	wallet: "M20 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6M16 13h.01",
	bank: "M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18",
	map: "M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
	users: "M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
	percent: "M19 5L5 19M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
	upload: "M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
	download: "M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
	info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01",
	trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
	inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z",
	outbox: "M12 3v10M8 7l4-4 4 4M2 13h6l2 3h4l2-3h6v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z",
	clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2",
	check: "M20 6L9 17l-5-5",
	alert: "M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
	calendar: "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M8 2v4M16 2v4",
	plus: "M12 5v14M5 12h14",
	search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
	user: "M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
	crm: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5",
};
const ICON = (n, cls) => `<svg class="ic ${cls || ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON_PATHS[n] || ICON_PATHS.info}"/></svg>`;
const MENU_ICON = { me: "user", crm: "crm", home: "home", projects: "folder", sales: "receipt", purchase: "cart", cash: "wallet", bank: "bank", site: "map", hr: "users", gst: "percent", dc: "book" };

// ------------------------------------------------------------------ small charts (plain SVG, no library)
function barChart(rows, keys, colors, names) {
	const W = 640, H = 230, L = 64, B = 30, T = 14;
	const realMax = Math.max(0, ...rows.map((r) => Math.max(...keys.map((k) => Number(r[k] || 0)))));
	if (!realMax) return `<div class="chart-empty">${ICON("trend")}<span>No sales or purchase bills in the last 6 months yet.<br>The chart fills in as bills are submitted.</span></div>`;
	const max = realMax;
	const step = Math.pow(10, Math.floor(Math.log10(max)));
	const top = Math.ceil(max / step) * step;
	const gw = (W - L - 10) / rows.length, bw = Math.min(26, (gw - 16) / keys.length);
	const short = (v) => v >= 1e7 ? (v / 1e7).toFixed(v >= 1e8 ? 0 : 1) + " Cr" : v >= 1e5 ? (v / 1e5).toFixed(v >= 1e6 ? 0 : 1) + " L" : v >= 1e3 ? Math.round(v / 1e3) + " K" : String(Math.round(v));
	let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">`;
	for (let i = 0; i <= 4; i++) {
		const y = T + (H - T - B) * (1 - i / 4);
		s += `<line x1="${L}" x2="${W - 6}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" class="ax">${short(top * i / 4)}</text>`;
	}
	rows.forEach((r, i) => {
		const x0 = L + i * gw + (gw - bw * keys.length - 4 * (keys.length - 1)) / 2;
		keys.forEach((k, j) => {
			const v = Number(r[k] || 0), h = (H - T - B) * v / top;
			s += `<rect x="${x0 + j * (bw + 4)}" y="${H - B - h}" width="${bw}" height="${Math.max(h, v ? 2 : 0)}" rx="3" fill="${colors[j]}"><title>${names[j]} ${money(v)}</title></rect>`;
		});
		s += `<text x="${L + i * gw + gw / 2}" y="${H - 9}" text-anchor="middle" class="ax">${moment(r.month + "-01").format("MMM")}</text>`;
	});
	s += `</svg><div class="legend">${names.map((n, j) => `<span><i style="background:${colors[j]}"></i>${n}</span>`).join("")}</div>`;
	return s;
}

const AGE = [["not_due", "Not yet due", "#16a34a"], ["d30", "1–30 days late", "#eab308"], ["d60", "31–60", "#f97316"], ["d90", "61–90", "#ef4444"], ["d90p", "Over 90", "#991b1b"]];
function ageBar(label, a, go) {
	const tot = AGE.reduce((s, x) => s + Number(a[x[0]] || 0), 0);
	let h = `<div class="age" ${go ? `data-go="${go}"` : ""}><div class="age-h"><b>${label}</b><span>${money(tot)}</span></div><div class="age-bar">`;
	if (!tot) h += `<div class="age-empty">nothing outstanding</div>`;
	AGE.forEach((x) => { const v = Number(a[x[0]] || 0); if (v > 0) h += `<div style="width:${Math.max(2, v * 100 / tot)}%;background:${x[2]}" title="${x[1]}: ${money(v)}"></div>`; });
	h += `</div><div class="age-l">${AGE.map((x) => Number(a[x[0]] || 0) > 0 ? `<span><i style="background:${x[2]}"></i>${x[1]} <b>${money(a[x[0]])}</b></span>` : "").join("")}</div></div>`;
	return h;
}
const progress = (part, whole, cls) => {
	const p = whole > 0 ? Math.max(0, Math.min(100, part * 100 / whole)) : 0;
	return `<div class="prog ${cls || ""}"><div style="width:${p.toFixed(1)}%"></div></div>`;
};

const S = { companies: [], projects: [], company: "", period: "fy", from: "", to: "", includeBank: false, crumbs: [], menu: "" };

// ------------------------------------------------------------------ menu
const MENUS = [
	{ id: "me", label: "My work", items: [
		["me", "My attendance", "This month: punches, hours, leave"],
		["punch", "Punch IN / OUT", "SBI Office – GPS + selfie"],
		["me-att", "Attendance request", "Forgot punch, on duty, work from home…"],
		["me-leave", "Leave request", "Apply leave, see leave left"],
		["me-profile", "My details", "Phone, address, bank, photo – HR approves"],
		["me-slips", "My salary slips", ""],
		["me-pw", "Change password", ""],
	] },
	{ id: "projects", label: "Projects", items: [
		["projects", "All projects", "Money in and out for each project"],
		["project-new", "New project", "ID, customer + GST, addresses, site GPS, budget"],
		["boq", "Project BOQ", "Project \u2192 stage \u2192 type or upload the BOQ"],
		["list:Project BOQ", "All BOQ records", ""],
	] },
	{ id: "crm", label: "CRM", items: [
		["crm", "CRM board", "Leads → opportunities → quotations → orders"],
		["new:Lead", "New lead", "A new enquiry"],
		["new:Opportunity", "New opportunity", ""],
		["new:Quotation", "New quotation", ""],
		["crm-make", "Make from…", "Lead, opportunity, quotation, project or order → the next document"],
		["list:Lead", "All leads", ""],
		["list:Opportunity", "All opportunities", ""],
		["list:Quotation", "All quotations", ""],
		["parties:sales", "Customers", "Add, edit or remove customers (GSTIN, address, mobile)"],
		["report:Lead Details", "Lead report", ""],
	] },
	{ id: "sales", label: "Sales", items: [
		["sales", "Bill a milestone", "Project \u2192 order \u2192 milestone (MS lines)"],
		["sales-nonms", "Non-MS bill", "Lines not in any milestone (MS = No)"],
		["so-new", "New sales order", "Sl, description, area, unit, cost, MS"],
		["list:Sales Order", "All sales orders", ""],
		["sales-direct", "Direct invoice", "Bill without a sales order"],
		["list:Sales Invoice", "All sales invoices", ""],
		["receive", "Receive payment", ""],
	] },
	{ id: "purchase", label: "Purchase", items: [
		["site-req", "Site requests → RFQ → PO", "Material / equipment asked from sites in SBI Office"],
		["parties:purchase", "Suppliers", "Add, edit or remove suppliers (GSTIN, address, mobile)"],
		["list:Request for Quotation", "All RFQs", "Quotation requests sent to suppliers"],
		["list:Supplier Quotation", "Supplier quotations", "Rates received from suppliers"],
		["report:Supplier Quotation Comparison", "Compare quotations", "Supplier rates side by side"],
		["po-bill", "Purchase orders \u2192 invoice", "Order \u2192 supplier invoice \u2192 pay / journal \u2192 Tally"],
		["po-new", "New purchase order", "Sl, description, area, unit, cost"],
		["list:Purchase Order", "All purchase orders", ""],
		["purchase", "Purchase from BOQ", "Project \u2192 stage \u2192 BOQ items not yet bought"],
		["purchase-direct", "Direct purchase bill", "Project \u2192 stage \u2192 blank bill"],
		["list:Purchase Invoice", "All purchase invoices", ""],
		["pay", "Pay supplier", ""],
		["po-tally", "Send to Tally", "Purchase invoices, payments, journals \u2192 Tally"],
	] },
	{ id: "cash", label: "Cash Flow", items: [
		["cash-give", "Give cash to site", ""],
		["cash-expense", "Site expense", ""],
		["cash-tally", "Import from Tally", "Tally cash payments → site"],
		["page:cash-flow", "Owner dashboard", "Charts and reports"],
	] },
	{ id: "bank", label: "Bank", items: [
		["bank", "Daily bank check", "Match each entry to a GST invoice, or remark it"],
		["bank-upload", "Upload bank statement", "Excel or CSV from the bank, every day"],
		["bank-accounts", "Bank accounts", "Last statement and what is left to check"],
		["bank-acc-new", "Add bank account", "Bank, last 6 digits, type, what it is used for"],
		["bank-noinv", "Entries without invoice", "Reasons and remarks given"],
		["route:bank-reconciliation-tool", "ERPNext reconciliation tool", "For the accounts team"],
	] },
	{ id: "site", label: "Site Summary", items: [
		["sites", "All sites", "Billed, received, spent, margin"],
		["cash-position", "Cash with each site", ""],
	] },
	{ id: "dc", label: "Data Centre", items: [
		["dc:clients", "Clients & customers", "Clients (enquiry, quotation) and customers (sales order): contacts, quotations, POs, files"],
		["dc:vendors", "Vendors & suppliers", "Suppliers: contact persons, POs, bills, files"],
		["dc:subs", "Subcontractors", "Contact persons, work orders, bills, files"],
		["dc:sbi", "SBI documents", "GSTIN, MSME / Udyam, PAN … can be locked with a password"],
		["dc:access", "Who can see this", "Owner only: choose staff and their level"],
	] },
	{ id: "hr", label: "HR", items: [
		["hr-dash", "HR dashboard", "Today's attendance; tap a person for the month"],
		["hr-emps", "Add / edit employee", "ID No., photo, login and allowed areas"],
		["hr-req", "Requests to approve", "Attendance, leave and detail changes"],
		["hr", "Attendance", "Day, salary month or custom dates"],
		["report:Monthly Attendance Sheet", "Attendance report", "Month sheet for all staff"],
		["letter:SBI Appointment Order", "Appointment order", "Print for an employee"],
		["letter:SBI Relieving Order", "Relieving order", "Print for an employee who leaves"],
		["list:Appointment Letter", "Appointment letters (HRMS)", ""],
		["list:Salary Structure Assignment", "Payroll details", "Salary of each employee"],
		["list:Salary Structure", "Salary structures", ""],
		["ext:/sbi_office", "SBI Office – staff punch app", "Opens the punch app (GPS + selfie)"],
		["hr-settings", "Salary month & office settings", "Month start day, office time, GPS area, reminders"],
		["list:Employee Checkin", "Office punches", "Every office punch"],
		["list:Labour", "Labour register", "Site labour, wages, face enrolment"],
		["list:Labour Attendance Log", "Labour punches", "Every punch from the site app"],
		["list:Employee", "Employees", ""],
		["list:Attendance", "Staff attendance", ""],
		["list:Leave Application", "Leave applications", ""],
		["list:Expense Claim", "Expense claims", ""],
		["list:Employee Advance", "Employee advances", ""],
		["new:Payroll Entry", "Run payroll", ""],
		["list:Salary Slip", "Salary slips", ""],
		["report:Salary Register", "Salary register", ""],
		["list:Leave Allocation", "Leave allocation", "Leave given to each employee"],
		["list:Holiday List", "Holidays", ""],
	] },
	{ id: "gst", label: "GST", items: [
		["gst", "GST to pay", "Output, input credit, paid, balance"],
		["report:Sales Register", "Sales register", ""],
		["report:Purchase Register", "Purchase register", ""],
		["list:e-Waybill Log", "e-Way bills", ""],
		["route:gst-india", "GST returns", "India Compliance (GSTR-1, 3B)"],
	] },
];

const NO_COMPANY = ["Project BOQ", "e-Waybill Log", "Labour", "Labour Attendance Log"];

// a dropdown fits the window: exact height when it opens, and a shadow at the bottom while there is more to scroll
function fitMenu(sub) {
	if (!sub) return;
	const top = sub.getBoundingClientRect().top;
	if (top <= 0) return;
	sub.style.maxHeight = Math.max(180, window.innerHeight - top - 12) + "px";
	sub.classList.toggle("more", sub.scrollHeight - sub.scrollTop - sub.clientHeight > 4);
}
function drawMenu() {
	const menu = q("#menu");
	if (!menu.dataset.fit) {
		menu.dataset.fit = "1";
		menu.addEventListener("mouseover", (e) => { const m = e.target.closest(".m"); if (m) requestAnimationFrame(() => fitMenu(m.querySelector(".m-sub"))); });
		menu.addEventListener("click", (e) => { const m = e.target.closest(".m"); if (m) setTimeout(() => fitMenu(m.querySelector(".m-sub")), 30); });
		menu.addEventListener("scroll", (e) => { if (e.target.classList && e.target.classList.contains("m-sub")) fitMenu(e.target); }, true);
	}
	menu.innerHTML = MENUS.map((m) => `
		<div class="m ${S.menu === m.id ? "active" : ""}" data-menu="${m.id}">
			<button class="m-btn" data-go="${m.items[0][0]}" data-m="${m.id}">${ICON(MENU_ICON[m.id] || "info", "mi")}<span>${esc(m.label)}</span>${m.items.length > 1 ? ` <span class="car">\u25bc</span>` : ""}</button>
			${m.items.length > 1 ? `<div class="m-sub">${m.items.map((i) => `<a data-go="${esc(i[0])}" data-m="${m.id}">${esc(i[1])}${i[2] ? `<span class="d">${esc(i[2])}</span>` : ""}</a>`).join("")}
				<a class="m-help" data-act="help-drawer" data-h="${m.id}">${ICON("info")} How to use ${esc(m.label)}</a></div>` : ""}
		</div>`).join("");
}

function setMenu(id) {
	S.menu = id;
	R.querySelectorAll(".m").forEach((el) => el.classList.toggle("active", el.dataset.menu === id));
	const hb = q("#helpbtn");
	if (hb) hb.classList.toggle("on", id === "help");
	const brand = q(".lx-brand span");
	if (brand) brand.classList.toggle("on", id === "home");
	R.querySelectorAll(".m.open").forEach((el) => el.classList.remove("open"));
}

// crumbs: [[label, fn|null], ...]; right: extra html on the right
function crumbs(list, right) {
	S.crumbs = list;
	q("#crumbs").innerHTML = list.map((c, i) => (i ? `<span class="sep">›</span>` : "") +
		(c[1] && i < list.length - 1 ? `<a data-crumb="${i}">${esc(c[0])}</a>` : `<b>${esc(c[0])}</b>`)).join("") +
		`<span class="right">${S.phoneOnly ? `<a class="hpill" href="/sbi_office">‹ Back to SBI Office</a>` : ""}${right || ""}${S.phoneOnly ? "" : fyPicker()}${S.menu !== "help" ? `<a class="hpill" data-act="help-drawer">${ICON("info")} How this works</a>` : ""}</span>`;
}

function showView(html) {
	q("#framewrap").classList.add("hide");
	q("#view").classList.remove("hide");
	if (html !== undefined) q("#view").innerHTML = html;
	if (html !== undefined && html.indexOf('class="skel"') < 0) screenStep();
	const h2 = q("#view h2.t");
	if (h2 && !h2.querySelector("svg") && !h2.closest(".emp-head")) h2.insertAdjacentHTML("afterbegin", `<span class="ti">${ICON(MENU_ICON[S.menu] || "info")}</span>`);
	q("#view").scrollTop = 0;
}
const loading = () => showView(`<div class="skel"><div class="sk sk-t"></div><div class="sk sk-s"></div>
	<div class="sk-row">${"<div class='sk sk-c'></div>".repeat(4)}</div><div class="sk sk-b"></div><div class="sk sk-b short"></div></div>`);

// ------------------------------------------------------------------ embedded ERPNext (forms, lists, reports)
const FRAME_CSS = `
	header.navbar, .navbar.navbar-expand, .body-sidebar-container, .body-sidebar, .layout-side-section,
	.desk-sidebar, .sidebar-toggle-btn, .page-head .sidebar-toggle-btn { display: none !important; }
	.page-head { top: 0 !important; }
	body { padding-top: 0 !important; }
	.main-section, .page-container, .layout-main-section-wrapper { margin-left: 0 !important; }
	.page-body, .container.page-body { max-width: 100% !important; width: 100% !important; }
	.page-head .custom-actions.hidden-md, .page-head .custom-actions.hidden-xs { display: flex !important; flex-wrap: wrap; gap: 4px; }`;

function frameStyle() {
	try {
		const d = q("#frame").contentDocument;
		if (d && d.head && !d.getElementById("lx-frame-css")) {
			const st = d.createElement("style");
			st.id = "lx-frame-css";
			st.textContent = FRAME_CSS;
			d.head.appendChild(st);
		}
	} catch (e) { /* not same origin yet */ }
}

// ERPNext's own breadcrumbs inside the embedded page point to desk workspaces ("Selling / Employee", "Home"):
// they would take the user out of Lite ERP. Re-point them to the Lite ERP menu the page was opened from.
function frameCrumbs() {
	let w;
	try { w = q("#frame").contentWindow; } catch (e) { return; }
	if (!w || !w.document || !w.document.body || w.__lx_crumbs) return;
	w.__lx_crumbs = true;
	const d = w.document;
	const slug = (t) => { try { return w.frappe.router.slug(t); } catch (e) { return String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-"); } };
	const isDoc = (seg) => {
		if (!seg) return false;
		try {
			const r = w.frappe.get_route() || [];
			if (r[1] && slug(r[1]) === seg) return true;
			return Object.keys(w.locals.DocType || {}).some((dt) => slug(dt) === seg);
		} catch (e) { return false; }
	};
	const menuOf = () => MENUS.find((m) => m.id === S.menu) || null;
	const fix = () => {
		d.querySelectorAll("ul.navbar-breadcrumbs a, #navbar-breadcrumbs a").forEach((a) => {
			const href = a.getAttribute("href") || "";
			if (a.dataset.lx === href + "|" + (S.menu || "")) return;
			const path = href.split("?")[0].split("#")[0].replace(/\/+$/, "");
			// /desk/<doctype>, /desk/<doctype>/view/List, /desk/<doctype>/<name>: the first part after /desk is what it opens
			const parts = path.split("/").filter(Boolean);
			const seg = decodeURIComponent((parts[0] === "app" || parts[0] === "desk" ? parts[1] : parts[0]) || "");
			const homeLink = !seg || !a.textContent.trim();
			if (!homeLink && isDoc(seg)) { a.dataset.lx = href + "|" + (S.menu || ""); return; }
			a.dataset.lxGo = homeLink ? "home" : "menu";
			if (!homeLink) { const m = menuOf(); if (m) a.textContent = m.label; }
			a.title = homeLink ? "Lite ERP home" : "Back to the Lite ERP menu";
			a.dataset.lx = href + "|" + (S.menu || "");
		});
	};
	// clicks on those crumbs stay in Lite ERP
	w.addEventListener("click", (e) => {
		const a = e.target.closest && e.target.closest("a[data-lx-go]");
		if (!a) return;
		e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
		if (a.dataset.lxGo === "home") { leaveGuard(() => go("home", "home")); return; }
		const back = (S.crumbs || []).slice(0, -1).reverse().find((c) => c[1]);
		if (back) { leaveGuard(back[1]); return; }
		const m = menuOf();
		leaveGuard(() => (m ? go(m.items[0][0], m.id) : go("home", "home")));
	}, true);
	let t = 0;
	new w.MutationObserver(() => { clearTimeout(t); t = setTimeout(fix, 120); }).observe(d.body, { childList: true, subtree: true });
	fix();
}

// amounts inside the embedded desk (forms, lists, reports): hidden for everyone except Administrator and the owner,
// unless the document was made by this user (a new document, or one they created)
function frameAmounts() {
	if (!S.hideAmt) return;
	let w;
	try { w = q("#frame").contentWindow; } catch (e) { return; }
	if (!w || !w.frappe || !w.frappe.form || !w.frappe.form.formatters || w.__lx_amt) return;
	w.__lx_amt = true;
	const me = frappe.session.user;
	// doctypes whose amounts this login may see (e.g. purchase, for a purchase person)
	const okDt = (dt) => !!dt && (S.amtDoctypes || []).indexOf(dt) >= 0;
	const own = (doc) => {
		try {
			const r = w.frappe.get_route() || [];
			if ((r[0] === "List" || r[0] === "Form" || r[0] === "print") && okDt(r[1])) return true;
			if (doc && (okDt(doc.doctype) || okDt(doc.parenttype))) return true;
			if (!doc) return false;
			if (doc.__islocal || doc.owner === me) return true;
			const c = w.cur_frm;
			if (c && c.doc && (c.doc.__islocal || c.doc.owner === me) && (doc.parent === c.doc.name || doc.name === c.doc.name)) return true;
		} catch (e) { /* ignore */ }
		return false;
	};
	const F = w.frappe.form.formatters;
	const orig = F.Currency;
	if (orig) {
		F.Currency = function (value, df, options, doc) {
			if (own(doc)) return orig.apply(this, arguments);
			return value === null || value === undefined || value === "" ? "" : `<span class="text-muted" title="Amount hidden">—</span>`;
		};
	}
	// someone else's document: amount boxes become read-only, so they show the dash too
	const lock = (frm) => {
		try {
			if (!frm || !frm.doc || own(frm.doc)) return;
			(frm.meta.fields || []).forEach((df) => {
				if (df.fieldtype === "Currency") frm.set_df_property(df.fieldname, "read_only", 1);
				if (df.fieldtype === "Table" && frm.fields_dict[df.fieldname] && frm.fields_dict[df.fieldname].grid) {
					const cm = w.frappe.get_meta(df.options);
					(cm ? cm.fields : []).forEach((cf) => { if (cf.fieldtype === "Currency") frm.fields_dict[df.fieldname].grid.update_docfield_property(cf.fieldname, "read_only", 1); });
				}
			});
		} catch (e) { /* ignore */ }
	};
	if (w.$) w.$(w.document).on("form-refresh", (e, frm) => lock(frm || w.cur_frm));
	lock(w.cur_frm);
	// the desk's own print screen would print the amounts: use Lite ERP's print (amounts hidden) instead
	try {
		w.frappe.router.on("change", () => {
			const r = w.frappe.get_route() || [];
			if (r[0] === "print" && r[1] && r[2]) {
				const c = w.cur_frm;
				if (c && c.doc && c.doc.name === r[2] && own(c.doc)) return;
				w.frappe.set_route("Form", r[1], r[2]);
				setTimeout(() => docPrint(), 900);
			}
		});
	} catch (e) { /* ignore */ }
}
// purchase order / purchase invoice inside Lite ERP: a short form (site, supplier, items, taxes, totals) with
// "Show all fields" to see everything, and "Create purchase tax invoice" on a saved purchase order
const SIMPLE_FORMS = {
	// the 8 numbered parts of the purchase order (the installer puts the boxes in this order)
	"Purchase Order": { keep: ["supplier", "supplier_name", "supplier_gstin", "gst_category", "supplier_address", "address_display", "contact_person", "contact_display",
		"contact_mobile", "contact_email", "shipping_address", "shipping_address_display", "set_warehouse", "schedule_date", "billing_address", "billing_address_display",
		"company_gstin", "place_of_supply", "items", "total_qty", "total", "apply_discount_on", "additional_discount_percentage", "discount_amount",
		"taxes_and_charges", "tax_category", "taxes", "net_total", "total_taxes_and_charges", "rounding_adjustment", "grand_total", "rounded_total", "in_words",
		"sbi_po_terms_btns", "payment_terms_template", "payment_schedule", "tc_name", "terms", "project", "cost_center", "transaction_date", "company",
		"naming_series", "order_confirmation_no", "order_confirmation_date", "sbi_fab_category", "is_reverse_charge", "per_billed", "per_received",
		"sbi_subcontract", "sbi_bank_txn"],
		labels: { set_warehouse: "Deliver to (site store)", schedule_date: "Required by", taxes_and_charges: "GST template", shipping_address: "Site address (deliver to)",
			project: "Project (needed before submit)",
			billing_address: "SBI billing address", tc_name: "Terms & conditions", payment_terms_template: "Payment terms" } },
	"Purchase Invoice": { keep: ["supplier", "supplier_name", "supplier_gstin", "bill_no", "bill_date", "posting_date", "due_date", "company", "project", "sbi_stage",
		"sbi_source_purchase_order", "items", "total_qty", "total", "net_total", "taxes_and_charges", "taxes", "total_taxes_and_charges", "grand_total", "rounded_total", "outstanding_amount",
		"sbi_subcontract", "sbi_bank_txn"],
		labels: { bill_no: "Supplier invoice no.", bill_date: "Supplier invoice date", project: "Project (needed before submit)", taxes_and_charges: "GST", accounting_dimensions_section: "Site" } },
};
function frameForms() {
	let w;
	try { w = q("#frame").contentWindow; } catch (e) { return; }
	if (!w || !w.frappe || !w.$ || w.__lx_forms) return;
	w.__lx_forms = true;
	const full = () => { try { return w.localStorage.getItem("lx_full_form") === "1"; } catch (e) { return false; } };
	const shape = (frm) => {
		const cfg = frm && SIMPLE_FORMS[frm.doctype];
		if (!cfg) return;
		const show = full();
		const keep = cfg.keep;
		let tab = null, sec = null, tabKeep = {};
		(frm.meta.fields || []).forEach((df) => {
			if (df.fieldtype === "Tab Break") { tab = df.fieldname; sec = null; return; }
			if (df.fieldtype === "Section Break") { sec = df; return; }
			if (keep.indexOf(df.fieldname) >= 0) {
				if (tab) tabKeep[tab] = 1;
				// a kept box inside a section that is hidden by default (project sits in "Accounting dimensions")
				if (sec && sec.collapsible) {
					frm.__lx_open = frm.__lx_open || {};
					if (!frm.__lx_open[frm.docname + "|" + sec.fieldname]) { frm.__lx_open[frm.docname + "|" + sec.fieldname] = 1; frm.set_df_property(sec.fieldname, "collapsible", 0); }
					try { const sd0 = frm.fields_dict[sec.fieldname]; if (sd0 && sd0.collapse) sd0.collapse(false); } catch (x) { /* ignore */ }
				}
				if (sec && sec.hidden) { frm.__lx_secs = frm.__lx_secs || {}; if (!frm.__lx_secs[frm.docname + "|" + sec.fieldname]) { frm.__lx_secs[frm.docname + "|" + sec.fieldname] = 1; frm.set_df_property(sec.fieldname, "hidden", 0);
					try { const sd = frm.fields_dict[sec.fieldname]; if (sd && sd.collapse) sd.collapse(false); } catch (x) { /* ignore */ } } }
			}
		});
		(frm.meta.fields || []).forEach((df) => {
			if (["Section Break", "Column Break"].indexOf(df.fieldtype) >= 0) return;
			if (df.fieldtype === "Tab Break") { if (!tabKeep[df.fieldname]) frm.toggle_display(df.fieldname, show); return; }
			if (keep.indexOf(df.fieldname) >= 0) return;
			if (df.hidden) return;
			// a mandatory box that is still empty stays visible, so the form can always be saved
			if (df.reqd && !frm.doc[df.fieldname]) return;
			frm.toggle_display(df.fieldname, show);
		});
		if (frm.__lx_labels !== frm.docname) { frm.__lx_labels = frm.docname; Object.keys(cfg.labels || {}).forEach((f) => { if (frm.fields_dict[f]) frm.set_df_property(f, "label", cfg.labels[f]); }); }
		// "Show all fields" / "Short form" link on top of the form
		const wrap = frm.layout && frm.layout.wrapper ? (frm.layout.wrapper.get ? frm.layout.wrapper.get(0) : frm.layout.wrapper) : null;
		if (wrap) {
			let bar = wrap.querySelector(":scope > .lx-formbar");
			if (!bar) {
				bar = w.document.createElement("div");
				bar.className = "lx-formbar";
				bar.style.cssText = "display:flex;justify-content:flex-end;gap:10px;padding:6px 16px 0;font-size:12.5px";
				wrap.insertBefore(bar, wrap.firstChild);
				bar.addEventListener("click", (ev) => {
					if (!ev.target.closest("a")) return;
					ev.preventDefault();
					try { w.localStorage.setItem("lx_full_form", full() ? "0" : "1"); } catch (x) { /* ignore */ }
					shape(frm);
				});
			}
			bar.innerHTML = `<span class="text-muted">${show ? "All fields shown" : "Short form – only what is needed"}</span><a href="#" style="font-weight:600">${show ? "Short form" : "Show all fields"}</a>`;
		}
		// part 7: add a payment stage, or new terms & conditions, without leaving the order
		const tb = frm.doctype === "Purchase Order" && frm.fields_dict.sbi_po_terms_btns;
		if (tb && tb.$wrapper) {
			if (frm.doc.docstatus !== 0) tb.$wrapper.html("");
			else if (!tb.$wrapper.find(".lx-tbtns").length) {
				tb.$wrapper.html(`<div class="lx-tbtns" style="display:flex;gap:8px;flex-wrap:wrap;margin:2px 0 10px">
					<button type="button" class="btn btn-default btn-sm" data-lx="pay">+ Add payment stage</button>
					<button type="button" class="btn btn-default btn-sm" data-lx="tc">+ New terms &amp; conditions</button></div>`);
				tb.$wrapper.on("click", "button[data-lx]", (ev) => {
					const k = ev.currentTarget.dataset.lx;
					if (k === "pay") {
						const used = (frm.doc.payment_schedule || []).reduce((a, r) => a + Number(r.invoice_portion || 0), 0);
						const dlg = new w.frappe.ui.Dialog({ title: "Add payment stage", fields: [
							{ fieldname: "description", fieldtype: "Data", label: "Stage", default: used ? "" : "Advance", description: "e.g. Advance, On delivery, After installation" },
							{ fieldname: "pct", fieldtype: "Percent", label: "% of the order value", reqd: 1, default: Math.max(0, 100 - used) },
							{ fieldname: "days", fieldtype: "Int", label: "Days after the order date", default: 0 },
						], primary_action_label: "Add", primary_action: (v) => {
							const due = w.frappe.datetime.add_days(frm.doc.transaction_date || w.frappe.datetime.get_today(), Number(v.days || 0));
							const row = frm.add_child("payment_schedule", { description: v.description || "", due_date: due });
							w.frappe.model.set_value(row.doctype, row.name, "invoice_portion", Number(v.pct || 0));
							frm.refresh_field("payment_schedule");
							dlg.hide();
						} });
						dlg.show();
					} else if (k === "tc") {
						const dlg = new w.frappe.ui.Dialog({ title: "New terms & conditions", fields: [
							{ fieldname: "title", fieldtype: "Data", label: "Short name", reqd: 1, description: "e.g. Steel supply terms" },
							{ fieldname: "terms", fieldtype: "Text Editor", label: "Terms", reqd: 1 },
						], primary_action_label: "Save and use", primary_action: async (v) => {
							try {
								const r = await call("tc_new", { kind: "purchase", title: v.title, terms: v.terms });
								await frm.set_value("tc_name", r.name);
								dlg.hide();
								w.frappe.show_alert({ message: "Terms added to this order.", indicator: "green" }, 4);
							} catch (e) { /* message shown */ }
						} });
						dlg.show();
					}
				});
			}
		}
		// a new item code (item master) – staff logins cannot add items in the desk itself
		if (["Purchase Order", "Purchase Invoice", "Sales Order", "Sales Invoice", "Quotation", "Supplier Quotation", "Material Request", "Purchase Receipt", "Delivery Note"].indexOf(frm.doctype) >= 0 && frm.doc.docstatus < 2) {
			frm.remove_custom_button("+ New item code");
			frm.add_custom_button("+ New item code", () => { w.__lx_newItem(); });
		}
		// submitted order / invoice: item code and HSN can still be corrected (amounts stay locked)
		if (["Purchase Order", "Purchase Invoice", "Sales Order", "Sales Invoice"].indexOf(frm.doctype) >= 0 && frm.doc.docstatus === 1) {
			frm.remove_custom_button("Change item / HSN");
			frm.add_custom_button("Change item / HSN", () => { itemFix(frm); });
		}
		if (frm.doctype === "Purchase Order" && frm.doc.docstatus < 2 && frm.doc.supplier) {
			frm.remove_custom_button("Check in Tally");
			frm.add_custom_button("Check in Tally", () => { w.__lx_tallyCheck && w.__lx_tallyCheck(frm, false); });
		}
		// a saved purchase order: make its purchase tax invoice from the top bar
		if (frm.doctype === "Purchase Order" && !frm.doc.__islocal && frm.doc.docstatus < 2 && Number(frm.doc.per_billed || 0) < 100) {
			const make = () => { w.frappe.model.open_mapped_doc({ method: "erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_invoice", frm: frm }); };
			frm.remove_custom_button("Create purchase tax invoice");
			const b = frm.add_custom_button("Create purchase tax invoice", async () => {
				// the bill may already be in Tally: use that one instead of a second invoice
				try {
					const t = await call("tally_bills", { kind: "purchase", supplier: frm.doc.supplier, po: frm.doc.name });
					if ((t.mine || []).length) { w.frappe.msgprint(`This order already has its Tally bill ${esc(t.mine[0].name)} (${esc(t.mine[0].bill_no || "")}). Open that bill instead of making a new invoice.`); return; }
					if ((t.free || []).some((x) => x.near)) {
						w.frappe.confirm("A bill of this supplier with the same amount came from Tally and is not tied to any order. Check it first? (No = make a new invoice)",
							() => w.__lx_tallyCheck(frm, false), () => proceed());
						return;
					}
				} catch (e) { /* go on */ }
				proceed();
			});
			const proceed = () => {
				if (frm.doc.docstatus === 1) { make(); return; }
				w.frappe.confirm("The purchase order is submitted first (it cannot be changed after that), then its purchase tax invoice opens. Continue?",
					() => frm.savesubmit(null, () => setTimeout(make, 600)));
			};
			if (b && b.addClass) b.addClass("btn-primary");
		}
		// a purchase invoice made from an order: remind about the supplier's bill number
		if (frm.doctype === "Purchase Invoice" && frm.doc.__islocal && !frm.doc.bill_no && S.prefBill && S.prefBill.kind === "purchase" && Date.now() - S.prefBill.t < 15 * 60000) {
			const pb = S.prefBill.bill;
			S.prefBill = null;
			frm.set_value("bill_no", pb);
		}
		if (frm.doctype === "Purchase Invoice" && frm.doc.__islocal && !frm.doc.bill_no && frm.__lx_billhint !== frm.docname) {
			frm.__lx_billhint = frm.docname;
			w.frappe.show_alert({ message: "Type the supplier's invoice number and date, check the items and GST, then Save.", indicator: "blue" }, 7);
		}
	};
	// project chosen on a purchase order / bill: its site address becomes the "deliver to" (shipping) address
	const siteAddr = async (frm) => {
		if (!frm || frm.doc.docstatus !== 0 || !frm.doc.project) return;
		try {
			const r = await w.frappe.db.get_value("Project", frm.doc.project, ["sbi_site_address_name", "sbi_site_address", "project_name"]);
			const pv = (r && r.message) || {};
			if (pv.sbi_site_address_name) {
				if (frm.doc.shipping_address !== pv.sbi_site_address_name) await frm.set_value("shipping_address", pv.sbi_site_address_name);
			} else if (pv.sbi_site_address && frm.fields_dict.shipping_address_display) {
				await frm.set_value("shipping_address", "");
				frm.set_value("shipping_address_display", (pv.project_name ? pv.project_name + " (site)\n" : "") + pv.sbi_site_address);
			} else {
				w.frappe.show_alert({ message: "This project has no site address yet – add it in the project (Lite ERP → Projects), or choose the deliver-to address.", indicator: "orange" }, 7);
			}
		} catch (e) { /* ignore */ }
	};
	["Purchase Order", "Purchase Invoice"].forEach((dt) => w.frappe.ui.form.on(dt, { project: (frm) => siteAddr(frm) }));
	// supplier invoice number typed: is it already here (imported from Tally, or entered before)?
	const dupCheck = async (frm) => {
		if (!frm || frm.doc.docstatus !== 0 || !frm.doc.bill_no) return;
		const key = frm.doc.supplier + "|" + frm.doc.bill_no;
		if (frm.__lx_dup === key) return;
		frm.__lx_dup = key;
		try {
			const r = await call("pi_dup_check", { kind: "purchase", bill_no: frm.doc.bill_no, supplier: frm.doc.supplier || "", name: frm.doc.__islocal ? "" : frm.doc.name });
			const rows = r.rows || [];
			if (!rows.length) { w.frappe.show_alert({ message: "Supplier invoice " + frm.doc.bill_no + " is not in the system yet – OK to enter.", indicator: "green" }, 4); return; }
			const tl = rows.find((x) => x.from_tally);
			const mine = frm.doc.__islocal ? "" : frm.doc.name;
			const dd = new w.frappe.ui.Dialog({
				title: "Already in the system",
				fields: [{ fieldname: "h", fieldtype: "HTML", options: `Supplier invoice <b>${esc(frm.doc.bill_no)}</b> is already entered:<br><br>` +
					rows.map((x) => `• <a href="${BASE}/purchase-invoice/${encodeURIComponent(x.name)}"><b>${esc(x.name)}</b></a> – ${esc(x.supplier)}, ${esc(frappe.datetime.str_to_user(x.posting_date))}` +
						`${x.grand_total ? ", " + money(x.grand_total) : ""}${x.from_tally ? " · <b>imported from Tally</b>" : ""}${x.docstatus === 1 ? " · submitted" : " · draft"}${x.project ? " · " + esc(x.project) : " · no project yet"}`).join("<br>") +
					(tl ? `<br><br><b>Resolve</b>: keep the Tally bill ${esc(tl.name)}, delete the copies typed by hand${mine ? " (this one too)" : ""}, and make the purchase order + invoice from the Tally bill – you check everything in the next popup.`
						: `<br><br><b>Resolve</b>: choose which one to keep. Saving the same bill twice is stopped.`) }],
				primary_action_label: "Resolve",
				primary_action: () => {
					dd.hide();
					if (tl) {
						resolveDlg("purchase", tl.name, (x) => frameForm(x.doctype, x.name, [["Purchase", () => go("purchase", "purchase")]]));
						return;
					}
					const old = rows[0];
					const d2 = new w.frappe.ui.Dialog({
						title: "Which one to keep?",
						fields: [{ fieldname: "h", fieldtype: "HTML", options: `<b>${esc(old.name)}</b> (${old.docstatus === 1 ? "submitted" : "draft"}${old.project ? ", " + esc(old.project) : ""}) is the same bill as this ${frm.doc.__islocal ? "new entry" : "one, " + esc(frm.doc.name)}.` }],
						primary_action_label: "Keep " + old.name + " (open it)",
						primary_action: () => { d2.hide(); frameForm("Purchase Invoice", old.name, [["Purchase", () => go("purchase", "purchase")]]); },
						secondary_action_label: "Delete " + old.name + ", keep this one",
						secondary_action: async () => {
							d2.hide();
							try { await call("dup_drop", { kind: "purchase", name: old.name }); } catch (e) { return; }
							frm.__lx_dup = "";
							w.frappe.show_alert({ message: old.name + " deleted – now Save this one.", indicator: "green" }, 7);
						},
					});
					d2.show();
				},
				secondary_action_label: "Close",
				secondary_action: () => dd.hide(),
			});
			dd.show();
		} catch (e) { /* ignore */ }
	};
	w.frappe.ui.form.on("Purchase Invoice", { bill_no: (frm) => dupCheck(frm), supplier: (frm) => { frm.__lx_dup = ""; dupCheck(frm); } });
	// purchase order: is the supplier's bill already in Tally? (bills imported from Tally that are not tied to any order)
	const tallyCheck = async (frm, quiet) => {
		if (!frm || !frm.doc.supplier) { if (!quiet) w.frappe.msgprint("Choose the supplier first."); return; }
		let r;
		try { r = await call("tally_bills", { kind: "purchase", supplier: frm.doc.supplier, po: frm.doc.__islocal ? "" : frm.doc.name }); } catch (e) { return; }
		if (quiet) {
			if (r.count) w.frappe.show_alert({ message: `${r.count} bill(s) of ${frm.doc.supplier} came from Tally and are not tied to any order. Click “Check in Tally” before making a new order or invoice.`, indicator: "orange" }, 10);
			return;
		}
		const canUse = !frm.doc.__islocal && frm.doc.docstatus < 2;
		const row = (x, used) => `<tr data-lx-bill="${esc(((x.bill_no || "") + " " + x.name).toLowerCase())}" data-lx-amt="${esc(x.grand_total == null ? "" : String(Math.round(Number(x.grand_total) * 100) / 100))}"
			data-lx-date="${esc(frappe.datetime.str_to_user(x.bill_date || x.posting_date) + " " + (x.bill_date || x.posting_date || ""))}"><td><b>${esc(x.bill_no || "–")}</b><div class="text-muted small">${esc(x.name)}</div></td>
			<td>${esc(frappe.datetime.str_to_user(x.bill_date || x.posting_date))}</td><td style="text-align:right">${money(x.grand_total)}${x.near ? `<div><span class="indicator-pill green">amount matches</span></div>` : ""}</td>
			<td>${esc(x.project || "no project")}<div class="text-muted small">${x.docstatus === 1 ? "submitted" : "draft"}</div></td>
			<td style="white-space:nowrap"><a class="btn btn-xs btn-default" href="${BASE}/purchase-invoice/${encodeURIComponent(x.name)}" data-lx-open="1">Open</a>
				${used ? `<span class="indicator-pill blue">used for this order</span>` : canUse ? ` <button class="btn btn-xs btn-primary" data-lx-use="${esc(x.name)}">Use for this order</button>` : ""}</td></tr>`;
		const dlg = new w.frappe.ui.Dialog({ title: "Check in Tally – " + frm.doc.supplier, size: "extra-large", fields: [{ fieldname: "h", fieldtype: "HTML" }] });
		dlg.fields_dict.h.$wrapper.html(
			((r.mine || []).length ? `<div class="alert alert-info">This order already has its Tally bill: ${(r.mine || []).map((x) => esc(x.name + " (" + (x.bill_no || "") + ")")).join(", ")}. Do not make another invoice for the same bill.</div>` : "") +
			((r.free || []).length ? `<p>Bills of this supplier imported from Tally and <b>not tied to any order</b> (the one whose amount matches this order is first).
				${canUse ? "If the supplier's bill is here, click <b>Use for this order</b> – no new invoice is needed." : "Save the order first, then you can use one of these bills for it."}</p>`
				: `<div class="alert alert-success" data-lx-free>No bill of ${esc(frm.doc.supplier)} from Tally is waiting. You can still search all Tally bills below; if nothing is found, make the invoice with “Create purchase tax invoice”.</div>`) +
			`<div class="row" style="margin:0 -6px 8px">
					<div class="col-sm-5" style="padding:0 6px"><input class="form-control input-sm" data-lx-f="bill" placeholder="Search supplier bill no. (e.g. NOV-26/204)"></div>
					<div class="col-sm-3" style="padding:0 6px"><input class="form-control input-sm" data-lx-f="amt" inputmode="decimal" placeholder="Amount (e.g. 41536)"></div>
					<div class="col-sm-3" style="padding:0 6px"><input class="form-control input-sm" data-lx-f="date" placeholder="Date (e.g. 10-11-2026 or 11-2026)"></div>
					<div class="col-sm-1 text-muted small" style="padding:6px 6px 0" data-lx-cnt></div></div>
				<label style="font-weight:normal;margin:0 0 8px"><input type="checkbox" data-lx-all${(r.free || []).length ? "" : " checked"}> Search <b>all Tally bills</b> (every supplier – finds the bill even if Tally has the supplier under another name)</label>
				<div data-lx-allres></div>` +
			((r.free || []).length || (r.mine || []).length ? `<table class="table table-bordered table-sm" data-lx-free><thead><tr><th>Supplier bill no.</th><th>Date</th><th>Amount</th><th>Project</th><th></th></tr></thead>
				<tbody>${(r.mine || []).map((x) => row(x, true)).join("")}${(r.free || []).map((x) => row(x, false)).join("")}</tbody></table>` : ""));
		// search by bill no. / amount / date
		const filt = () => {
			const v = (k) => String(dlg.$wrapper.find(`[data-lx-f="${k}"]`).val() || "").trim().toLowerCase();
			const bill = v("bill"), amt = v("amt").replace(/[₹,\s]/g, ""), date = v("date").replace(/[./]/g, "-");
			let shown = 0, all = 0;
			dlg.$wrapper.find("table[data-lx-free] tbody tr[data-lx-bill]").each((i, tr) => {
				all++;
				const a = tr.dataset.lxAmt || "";
				const okA = !amt || a.indexOf(amt) >= 0 || (Number(amt) && a && Math.abs(Number(a) - Number(amt)) <= 1);
				const ok = (!bill || tr.dataset.lxBill.indexOf(bill) >= 0) && okA && (!date || tr.dataset.lxDate.indexOf(date) >= 0);
				tr.style.display = ok ? "" : "none";
				if (ok) shown++;
			});
			dlg.$wrapper.find("[data-lx-cnt]").text(shown + " / " + all);
			let nm = dlg.$wrapper.find("tr[data-lx-none]");
			if (!nm.length) { nm = w.$(`<tr data-lx-none="1"><td colspan="5" class="text-muted">No Tally bill matches this search – the bill is not in Tally yet. Make the invoice with “Create purchase tax invoice”.</td></tr>`); dlg.$wrapper.find("table[data-lx-free] tbody").append(nm); }
			nm.toggle(!shown && all > 0);
		};
		// all suppliers: ask the server
		let allT = null, allSeq = 0;
		const allSearch = async () => {
			const box = dlg.$wrapper.find("[data-lx-allres]");
			const v = (k) => String(dlg.$wrapper.find(`[data-lx-f="${k}"]`).val() || "").trim();
			if (!v("bill") && !v("amt") && !v("date")) { box.html(`<div class="text-muted small" style="margin-bottom:8px">Type a supplier bill no., amount or date above.</div>`); return; }
			const seq = ++allSeq;
			box.html(`<div class="text-muted small" style="margin-bottom:8px">Searching all Tally bills…</div>`);
			let r;
			try { r = await call("tally_search", { kind: "purchase", bill: v("bill"), amt: v("amt"), date: v("date") }); } catch (e) { box.html(""); return; }
			if (seq !== allSeq) return;
			const rows = r.rows || [];
			const same = (x) => x.supplier === frm.doc.supplier;
			box.html(rows.length ? `<table class="table table-bordered table-sm"><thead><tr><th>Supplier bill no.</th><th>Supplier</th><th>Date</th><th>Amount</th><th>Tied to</th><th></th></tr></thead><tbody>${rows.map((x) => `<tr>
				<td><b>${esc(x.bill_no || "–")}</b><div class="text-muted small">${esc(x.name)}</div></td>
				<td>${esc(x.supplier)}${same(x) ? "" : `<div><span class="indicator-pill orange">different supplier</span></div>`}<div class="text-muted small">${esc(x.company || "")}</div></td>
				<td>${esc(frappe.datetime.str_to_user(x.bill_date || x.posting_date))}</td><td style="text-align:right">${money(x.grand_total)}</td>
				<td>${x.linked ? esc(x.linked) : `<span class="text-muted">no order</span>`}<div class="text-muted small">${x.docstatus === 1 ? "submitted" : "draft"}</div></td>
				<td style="white-space:nowrap"><a class="btn btn-xs btn-default" href="${BASE}/purchase-invoice/${encodeURIComponent(x.name)}" data-lx-open="1">Open</a>
					${same(x) && !x.linked && canUse ? ` <button class="btn btn-xs btn-primary" data-lx-use="${esc(x.name)}">Use for this order</button>` : ""}</td></tr>`).join("")}</tbody></table>
				${r.more ? `<div class="text-muted small">Showing the first 100 – type more of the bill no. to narrow it.</div>` : ""}
				${rows.some((x) => !same(x)) ? `<div class="alert alert-warning small">A bill under a <b>different supplier</b> may be the same company with another name in Tally. Do not make a new invoice for it – ask accounts to correct the supplier on that bill first.</div>` : ""}`
				: `<div class="alert alert-success small">No bill in Tally matches this search (all suppliers). The bill is not in Tally yet – make it with “Create purchase tax invoice”.</div>`);
		};
		const onInput = () => {
			if (!dlg.$wrapper.find("[data-lx-all]").prop("checked")) return filt();
			clearTimeout(allT); allT = setTimeout(allSearch, 500);
		};
		dlg.$wrapper.on("change", "[data-lx-all]", (ev) => {
			const on = ev.currentTarget.checked;
			dlg.$wrapper.find("table[data-lx-free]").toggle(!on);
			dlg.$wrapper.find("[data-lx-cnt]").toggle(!on);
			if (on) allSearch(); else { dlg.$wrapper.find("[data-lx-allres]").html(""); filt(); }
		});
		dlg.$wrapper.on("input", "[data-lx-f]", onInput);
		dlg.$wrapper.on("click", "[data-lx-open]", () => dlg.hide());
		dlg.$wrapper.on("click", "[data-lx-use]", async (ev) => {
			const pin = ev.currentTarget.dataset.lxUse;
			try {
				await call("tally_link", { kind: "purchase", pi: pin, po: frm.doc.name });
				dlg.hide();
				w.frappe.msgprint({ title: "Tally bill used", indicator: "green", message: `Bill <b>${esc(pin)}</b> is now this order's invoice${frm.doc.project ? " and has its project" : ""}.
					<a href="${BASE}/purchase-invoice/${encodeURIComponent(pin)}">Open the bill</a> to check the project / stage and submit it.` });
				frm.reload_doc();
			} catch (e) { /* message shown */ }
		});
		dlg.show();
		if (dlg.$wrapper.find("[data-lx-all]").prop("checked")) { dlg.$wrapper.find("[data-lx-cnt]").hide(); allSearch(); } else filt();
		setTimeout(() => dlg.$wrapper.find('[data-lx-f="bill"]').trigger("focus"), 300);
	};
	w.frappe.ui.form.on("Purchase Order", { supplier: (frm) => {
		if (!frm.doc.supplier || frm.doc.docstatus !== 0 || frm.__lx_tq === frm.docname + "|" + frm.doc.supplier) return;
		frm.__lx_tq = frm.docname + "|" + frm.doc.supplier;
		tallyCheck(frm, true);
	} });
	w.__lx_tallyCheck = tallyCheck;
	// ERPNext's Report View fixes its table height when it is built; built while Lite ERP's page area was hidden it is
	// 0 px tall and the rows never draw (the list looks empty). Give it its height back once it can be seen.
	if (!w.__lx_dtFix) {
		w.__lx_dtFix = w.setInterval(() => {
			try {
				const lv = w.cur_list, tbl = lv && lv.datatable;
				if (!tbl || !tbl.bodyScrollable || !tbl.bodyScrollable.offsetParent) return;
				const rows = tbl.datamanager && tbl.datamanager.getRows ? tbl.datamanager.getRows() : [];
				if (tbl.bodyScrollable.clientHeight === 0 && rows.length) {
					tbl.bodyScrollable.style.height = "";
					tbl.refresh(rows);
				}
			} catch (e) { /* next tick */ }
		}, 700);
	}
	// choosing the project puts that project's own site store on the rows (the save does the same, see "SBI Store From Project")
	const storeFollow = async (frm, rows) => {
		const pr = (r) => (r && r.project) || frm.doc.project;
		const need = {};
		(rows || frm.doc.items || []).forEach((r) => { if (pr(r)) need[pr(r)] = 1; });
		const own = {};
		for (const p of Object.keys(need)) {
			try { const v = await w.frappe.db.get_value("Project", p, "sbi_warehouse"); own[p] = (v && v.message && v.message.sbi_warehouse) || ""; } catch (e) { own[p] = ""; }
		}
		let n = 0;
		for (const r of rows || frm.doc.items || []) {
			const st = own[pr(r)];
			if (st && r.warehouse !== st) { await w.frappe.model.set_value(r.doctype, r.name, "warehouse", st); n++; }
		}
		if (!rows && frm.doc.project && own[frm.doc.project] && frm.fields_dict.set_warehouse && frm.doc.set_warehouse !== own[frm.doc.project]) await frm.set_value("set_warehouse", own[frm.doc.project]);
		if (n) w.frappe.show_alert({ message: `Store set to the project's site store on ${n} row(s).`, indicator: "blue" }, 4);
	};
	["Purchase Order", "Purchase Receipt", "Material Request"].forEach((dt) => {
		w.frappe.ui.form.on(dt, { project: (frm) => { if (frm.doc.docstatus === 0 && frm.doc.project) storeFollow(frm); } });
		w.frappe.ui.form.on(dt + " Item", { project: (frm, cdt, cdn) => { const r = w.locals[cdt][cdn]; if (frm.doc.docstatus === 0 && r && r.project) storeFollow(frm, [r]); } });
	});
	// remember the last Item Code box the user was in, so a new item can be put straight into it
	let lastItemBox = null;
	// staff cannot create items in the desk, so the Item Code list has no "Create a new Item": add our own line at its end
	const itemListAdd = (inp) => {
		if (inp.__lxObs) return;
		const lid = inp.getAttribute("aria-owns") || inp.getAttribute("aria-controls");
		const ul = (lid && w.document.getElementById(lid)) || (inp.parentElement && inp.parentElement.querySelector("ul"));
		if (!ul || !w.MutationObserver) return;
		const add = () => {
			if (ul.querySelector("[data-lx-new]")) return;
			if (w.frappe.model.can_create && w.frappe.model.can_create("Item")) return;
			const li = w.document.createElement("li");
			li.setAttribute("data-lx-new", "1");
			li.setAttribute("role", "option");
			li.innerHTML = `<a style="display:block;padding:6px 0;font-weight:600;color:var(--primary,#2490ef)">+ New item code (not in this list? add it)</a>`;
			li.addEventListener("mousedown", (ev) => { ev.preventDefault(); ev.stopPropagation(); lastItemBox = inp; newItem(inp.value); });
			ul.appendChild(li);
		};
		inp.__lxObs = new w.MutationObserver(add);
		inp.__lxObs.observe(ul, { childList: true });
		add();
	};
	w.$(w.document).on("focusin input", 'input[data-fieldname="item_code"]', (e) => { lastItemBox = e.target; setTimeout(() => itemListAdd(e.target), 200); setTimeout(() => itemListAdd(e.target), 1200); });
	let itemOpts = null;
	const newItem = async (prefill) => {
		if (!itemOpts) { try { itemOpts = await call("item_new_opts", { kind: "purchase" }); } catch (e) { return; } }
		const box = lastItemBox;
		const typed = prefill || (box && box.value) || "";
		const d = new w.frappe.ui.Dialog({
			title: "New item code",
			fields: [
				{ fieldname: "item_code", fieldtype: "Data", label: "Item code", reqd: 1, default: typed, description: "Short and clear, e.g. M 7.5 GRADE READY MIX CONCRETE" },
				{ fieldname: "item_name", fieldtype: "Data", label: "Item name (if different)" },
				{ fieldname: "c1", fieldtype: "Column Break" },
				{ fieldname: "stock_uom", fieldtype: "Select", label: "Unit (UOM)", reqd: 1, options: itemOpts.uoms.join("\n"), default: itemOpts.uoms[0] },
				{ fieldname: "item_group", fieldtype: "Select", label: "Item group", reqd: 1, options: itemOpts.groups.join("\n"), default: itemOpts.groups[0] },
				{ fieldname: "s1", fieldtype: "Section Break" },
				{ fieldname: "gst_hsn_code", fieldtype: "Data", label: "HSN / SAC code", description: "4, 6 or 8 digits (e.g. 3824 for ready-mix concrete, 995414 for civil work)" },
				{ fieldname: "c2", fieldtype: "Column Break" },
				{ fieldname: "is_stock_item", fieldtype: "Check", label: "Material kept in stock", default: 1, description: "Untick for services / labour / hire" },
				{ fieldname: "s2", fieldtype: "Section Break" },
				{ fieldname: "description", fieldtype: "Small Text", label: "Description (optional)" },
			],
			primary_action_label: "Create item",
			primary_action: async (v) => {
				let r;
				try { r = await call("item_new", { kind: "purchase", item_code: v.item_code, item_name: v.item_name || "", stock_uom: v.stock_uom, item_group: v.item_group,
					gst_hsn_code: v.gst_hsn_code || "", is_stock_item: v.is_stock_item ? 1 : 0, description: v.description || "" }); } catch (e) { return; }
				d.hide();
				// put it into the Item Code box the user was in
				if (box && w.document.body.contains(box)) {
					try { box.focus(); box.value = r.name; w.$(box).trigger("input"); setTimeout(() => { w.$(box).trigger("change").trigger("blur"); }, 300); } catch (e) { /* type it */ }
				}
				w.frappe.show_alert({ message: `Item <b>${esc(r.name)}</b> created${r.gst_hsn_code ? " (HSN " + esc(r.gst_hsn_code) + ")" : ""}. Choose it in Item Code if it is not filled in.`, indicator: "green" }, 8);
			},
		});
		d.show();
	};
	w.__lx_newItem = newItem;
	// "+ New item code" inside ERPNext's Update Items window and our Change item / HSN window
	w.$(w.document).on("shown.bs.modal", ".modal", (e) => {
		const m = w.$(e.target);
		const t = m.find(".modal-title").first().text().trim();
		if (!/^Update Items$|^Change item code/.test(t) || m.find("[data-lx-newitem]").length) return;
		const b = w.$(`<button class="btn btn-default btn-sm" data-lx-newitem="1" style="margin-right:auto">+ New item code</button>`);
		b.on("click", (ev) => { ev.preventDefault(); newItem(); });
		m.find(".modal-footer").prepend(b);
	});
	// change item code / HSN of a submitted document; qty, rate, amount and taxes are not touched
	const itemFix = (frm) => {
		const rows = (frm.doc.items || []).map((it) => ({ row: it.name, idx: it.idx, old_item: it.item_code, item_code: it.item_code,
			gst_hsn_code: it.gst_hsn_code || "", qty: `${it.qty} ${it.uom || ""}` }));
		const dlg = new w.frappe.ui.Dialog({
			title: "Change item code / HSN – " + frm.doc.name, size: "extra-large",
			fields: [
				{ fieldtype: "HTML", options: `<p class="text-muted">Only the <b>item code</b> and <b>HSN / SAC</b> change. Quantity, rate, amount and taxes stay exactly as they are.
					The same row in documents made from this one (e.g. the invoice made from this order) is corrected too.
					An item that is not in the list: click <b>+ New item code</b> at the bottom, then choose it here.</p>` },
				{ fieldname: "rows", fieldtype: "Table", label: "Items", cannot_add_rows: 1, cannot_delete_rows: 1, in_place_edit: 1, data: rows,
					fields: [
						{ fieldname: "idx", fieldtype: "Int", label: "No.", read_only: 1, in_list_view: 1, columns: 1 },
						{ fieldname: "old_item", fieldtype: "Data", label: "Now", read_only: 1, in_list_view: 1, columns: 3 },
						{ fieldname: "item_code", fieldtype: "Link", options: "Item", label: "Item code", reqd: 1, in_list_view: 1, columns: 3 },
						{ fieldname: "gst_hsn_code", fieldtype: "Data", label: "HSN / SAC", in_list_view: 1, columns: 2 },
						{ fieldname: "qty", fieldtype: "Data", label: "Qty", read_only: 1, in_list_view: 1, columns: 1 },
						{ fieldname: "row", fieldtype: "Data", hidden: 1 },
					] },
			],
			primary_action_label: "Save changes",
			primary_action: async () => {
				const data = (dlg.get_value("rows") || []).map((x) => ({ row: x.row, item_code: x.item_code, gst_hsn_code: x.gst_hsn_code }));
				let r;
				try { r = await call("item_fix", { doctype: frm.doctype, name: frm.doc.name, rows: JSON.stringify(data) }); } catch (e) { return; }
				dlg.hide();
				w.frappe.show_alert({ message: r.changed && r.changed.length ? "Changed: " + r.changed.join("; ") : "Nothing changed.", indicator: r.changed && r.changed.length ? "green" : "blue" }, 8);
				frm.reload_doc();
			},
		});
		dlg.show();
	};
	w.$(w.document).on("form-refresh", (e, frm) => { const f = frm || w.cur_frm; setTimeout(() => shape(f), 50); setTimeout(() => shape(f), 800); setTimeout(() => shape(f), 2500); });
	if (w.cur_frm) shape(w.cur_frm);
}
// is the document open in the embedded desk this user's own?
function frameDocMine() {
	try { const c = q("#frame").contentWindow.cur_frm; return !!(c && c.doc && (c.doc.owner === frappe.session.user || c.doc.__islocal || (S.amtDoctypes || []).indexOf(c.doctype) >= 0)); } catch (e) { return false; }
}
// a print without amounts: the desk's print page, amounts replaced by a dash
function maskAmountsIn(doc) {
	const MONEY = /(₹|Rs\.?|INR)\s?-?\(?[\d,]+(\.\d+)?\)?/g;
	const WORDS = /\b(Rupees|INR)\b[^<>]{3,}?\bOnly\b/gi;
	const walk = doc.createTreeWalker(doc.body, 4);
	const nodes = [];
	while (walk.nextNode()) nodes.push(walk.currentNode);
	// any figure written like money (1,24,342.40 or 98098.00) – not percentages
	const DEC = /(?<![\d.,])\d+(?:,\d{2,3})*\.\d{2}(?![\d%]|\s?%)/g;
	nodes.forEach((n) => { const t = n.nodeValue; const x = t.replace(MONEY, "—").replace(WORDS, "—").replace(DEC, "—"); if (x !== t) n.nodeValue = x; });
	// table columns named rate / amount / total / tax …: plain numbers there are amounts too
	doc.querySelectorAll("table").forEach((tb) => {
		const head = tb.querySelector("thead tr") || tb.querySelector("tr");
		if (!head) return;
		const cols = [];
		Array.from(head.children).forEach((th, i) => { if (/rate|amount|amt|total|value|price|tax|gst|cess|discount|net/i.test(th.textContent || "")) cols.push(i); });
		if (!cols.length) return;
		tb.querySelectorAll("tr").forEach((tr) => {
			if (tr === head) return;
			cols.forEach((i) => { const td = tr.children[i]; if (td && /^[\s₹,.\d()-]+$/.test(td.textContent || "") && /\d/.test(td.textContent || "")) td.textContent = "—"; });
		});
	});
	// "Grand Total 1,23,456.00" style lines outside tables
	doc.querySelectorAll(".data-field, .value, td, div").forEach((el) => {
		if (el.children.length) return;
		const prev = el.previousElementSibling;
		if (prev && /total|amount|tax|gst|balance|outstanding|paid|rate/i.test(prev.textContent || "") && /^[\s,.\d()-]+$/.test(el.textContent || "") && /\d/.test(el.textContent || "")) el.textContent = "—";
	});
}
async function maskedPrint(p, how) {
	p.set("trigger_print", 0);
	const html = await fetch("/printview?" + p.toString(), { credentials: "same-origin" }).then((r) => r.text());
	const doc = new DOMParser().parseFromString(html, "text/html");
	maskAmountsIn(doc);
	const base = doc.createElement("base");
	base.href = window.location.origin + "/";
	doc.head.insertBefore(base, doc.head.firstChild);
	doc.querySelectorAll("script").forEach((x) => x.remove());
	if (how === "print") { const sc = doc.createElement("script"); sc.textContent = "window.addEventListener('load', function () { setTimeout(function () { window.print(); }, 500); });"; doc.body.appendChild(sc); }
	const win = window.open("", "_blank");
	if (!win) { frappe.msgprint(__("Allow pop-ups for this site to print.")); return; }
	win.document.open();
	win.document.write("<!DOCTYPE html>" + doc.documentElement.outerHTML);
	win.document.close();
}

function frameReady() {
	try {
		const w = q("#frame").contentWindow;
		if (w && w.frappe && w.frappe.set_route && w.frappe.model && w.frappe.model.get_new_doc &&
			w.frappe.boot && w.frappe.boot.user && w.document.readyState === "complete") {
			frameHist(w);
			frameStyle();
			frameCrumbs();
			frameAmounts();
			frameForms();
			return w;
		}
	} catch (e) { /* loading */ }
	return null;
}

function frameWin() {
	const w = frameReady();
	if (w) return Promise.resolve(w);
	const f = q("#frame");
	if (!f.getAttribute("src")) f.setAttribute("src", BASE + "/sales-invoice");
	return waitFor(frameReady, 40000).then(async (w2) => { await sleep(400); return w2; });
}

function showFrame() {
	q("#view").classList.add("hide");
	q("#framewrap").classList.remove("hide");
}

function openTabLink() {
	setTimeout(syncDocTools, 300);
	return `<span class="dtools hide"><a data-act="doc-print" title="Print or download this document as PDF">🖨 Print</a>
		<a data-act="doc-rename" title="Change this document's ID">✎ Rename ID</a>
		<a data-act="doc-files" title="Scanned invoice copy, customer PO, quotation, drawings and other files – can be locked with a password">📎 Files / scan</a></span>
		<a data-act="newtab" title="Open the same page in a new browser tab">Open in new tab ↗</a>`;
}
// the document open in the embedded desk: [doctype, name] of a saved form, or null
function frameDoc() {
	try {
		const w = q("#frame").contentWindow;
		const r = w.frappe.get_route();
		if (r && r[0] === "Form" && r[1] && r[2]) {
			const d = w.cur_frm && w.cur_frm.doctype === r[1] ? w.cur_frm.doc : null;
			if (d && (d.__islocal || d.__unsaved && String(d.name || "").startsWith("new-"))) return null;
			if (String(r[2]).startsWith("new-")) return null;
			return [r[1], d ? d.name : r[2]];
		}
	} catch (e) { /* not loaded */ }
	return null;
}
// Report view inside the page sometimes draws its table while the tab is in the background (the browser then skips the
// drawing) and stays empty although it says "8 of 8": when the rows are missing, draw it again
function frameHeal() {
	try {
		const w = q("#frame").contentWindow;
		const r = w.frappe.get_route();
		const lv = w.cur_list;
		if (!(r && r[0] === "List" && r[2] === "Report" && lv && (lv.data || []).length)) return;
		const shown = w.document.querySelectorAll(".report-view .dt-scrollable .dt-row, .dt-scrollable .dt-row").length;
		if (!shown && !lv.__lx_healed) { lv.__lx_healed = true; lv.refresh(); setTimeout(() => { lv.__lx_healed = false; }, 4000); }
	} catch (e) { /* ignore */ }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(frameHeal, 300); });
function syncDocTools() {
	const box = q("#crumbs .dtools");
	if (!box) return;
	const fr = q("#framewrap");
	box.classList.toggle("hide", !(fr && !fr.classList.contains("hide") && frameDoc()));
	try {
		const w = q("#frame").contentWindow;
		if (w && w.frappe && w.frappe.router && !w.__lx_tools) {
			w.__lx_tools = true;
			w.frappe.router.on("change", () => { setTimeout(syncDocTools, 400); setTimeout(frameHeal, 1500); setTimeout(frameHeal, 4000); });
			if (w.$) w.$(w.document).on("form-refresh form-load", () => setTimeout(syncDocTools, 200));
		}
	} catch (e) { /* ignore */ }
}
async function docPrint() {
	const d = frameDoc();
	if (!d) return frappe.msgprint(__("Open a saved document first."));
	const o = await call("doc_print_opts", { doctype: d[0], name: d[1] });
	if (Number(o.docstatus) === 0 && !Number(o.draft_ok)) frappe.show_alert({ message: __("This is a draft. It prints with a DRAFT mark, or submit it first."), indicator: "orange" }, 6);
	const formats = ["Standard"].concat(o.formats.filter((f) => f !== "Standard"));
	let lastF = "", lastL = "";
	try { lastF = localStorage.getItem("sbi_lite_pf_" + d[0]) || ""; lastL = localStorage.getItem("sbi_lite_lh") || ""; } catch (x) { /* ignore */ }
	const dlg = new frappe.ui.Dialog({ title: __("Print {0} {1}", [__(d[0]), d[1]]), fields: [
		{ fieldname: "format", fieldtype: "Select", label: __("Print format"), options: formats.join("\n"), default: formats.indexOf(lastF) >= 0 ? lastF : (formats.indexOf(o.default_format) >= 0 ? o.default_format : formats[0]) },
		{ fieldname: "letterhead", fieldtype: "Select", label: __("Letter head"), options: ["", __("No letter head")].concat(o.letterheads).join("\n"),
			default: lastL && (o.letterheads.indexOf(lastL) >= 0 || lastL === __("No letter head")) ? lastL : (o.default_letterhead || "") },
	], primary_action_label: __("🖨 Print"), primary_action: (v) => docPrintGo(d, v, "print"), secondary_action_label: __("⬇ Download PDF"),
		secondary_action: () => docPrintGo(d, dlg.get_values(true), "pdf") });
	dlg.add_custom_action(__("Preview"), () => docPrintGo(d, dlg.get_values(true), "view"));
	dlg.show();
	S.printDlg = dlg;
}
function docPrintGo(d, v, how) {
	v = v || {};
	const hide = S.hideAmt && !frameDocMine();
	try { localStorage.setItem("sbi_lite_pf_" + d[0], v.format || ""); localStorage.setItem("sbi_lite_lh", v.letterhead || ""); } catch (x) { /* ignore */ }
	const noLh = !v.letterhead || v.letterhead === __("No letter head");
	const p = new URLSearchParams({ doctype: d[0], name: d[1], format: v.format || "Standard", no_letterhead: noLh ? 1 : 0, _lang: frappe.boot.lang || "en" });
	if (!noLh) p.set("letterhead", v.letterhead);
	if (hide) {
		if (S.printDlg) S.printDlg.hide();
		if (how === "pdf") frappe.show_alert({ message: __("Amounts are hidden on this print. In the print window choose “Save as PDF”."), indicator: "blue" }, 7);
		maskedPrint(p, how === "view" ? "view" : "print");
		return;
	}
	if (how === "pdf") {
		window.open("/api/method/frappe.utils.print_format.download_pdf?" + p.toString(), "_blank");
		return;
	}
	p.set("trigger_print", how === "print" ? 1 : 0);
	window.open("/printview?" + p.toString(), "_blank");
	if (S.printDlg && how !== "view") S.printDlg.hide();
}
// ------------------------------------------------------------------ documents on a record: customer PO, quotation, drawings, other – optionally locked with a password
// A locked file is encrypted here in the browser (AES-GCM 256, key from the password by PBKDF2-SHA256) before it is uploaded;
// the server keeps only the scrambled file and the salt / iv. Without the password nobody – not even an administrator – can open it.
const FILE_CATS = ["Customer PO", "Quotation", "Drawing", "Scanned copy", "Other"];
const LOCK_IT = 250000;
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function lockKey(pw, salt, it) {
	const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
	return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: it, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function lockFile(file, pw) {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const key = await lockKey(pw, salt, LOCK_IT);
	const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, await file.arrayBuffer());
	return { blob: new Blob([ct], { type: "application/octet-stream" }),
		crypto: JSON.stringify({ v: 1, alg: "AES-GCM-256", kdf: "PBKDF2-SHA256", it: LOCK_IT, salt: b64(salt), iv: b64(iv), name: file.name, type: file.type || "application/octet-stream", size: file.size }) };
}
const fileSize = (n) => { n = Number(n) || 0; return n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : n > 1024 ? Math.round(n / 1024) + " KB" : n + " B"; };
// upload picked files (each {file, category}) to a record; pw = lock password or ""
async function filesUpload(dt, dn, picks, pw, onStep) {
	const done = [];
	for (let i = 0; i < picks.length; i++) {
		const p = picks[i];
		if (onStep) onStep(i + 1, picks.length, p.file.name);
		let blob = p.file, fname = p.file.name, cr = "";
		if (pw) { const L = await lockFile(p.file, pw); blob = L.blob; fname = p.file.name + ".locked"; cr = L.crypto; }
		const fdx = new FormData();
		fdx.append("file", blob, fname);
		fdx.append("is_private", "1");
		fdx.append("doctype", dt);
		fdx.append("docname", dn);
		fdx.append("folder", "Home/Attachments");
		const r = await fetch("/api/method/upload_file", { method: "POST", headers: { "X-Frappe-CSRF-Token": frappe.csrf_token, Accept: "application/json" }, body: fdx, credentials: "same-origin" });
		let j = {};
		try { j = await r.json(); } catch (x) { /* ignore */ }
		if (!r.ok || !j.message || !j.message.name) {
			let m = "";
			try { m = JSON.parse(JSON.parse(j._server_messages)[0]).message; } catch (x) { m = j.exception || ("HTTP " + r.status); }
			throw new Error(p.file.name + ": " + String(m).replace(/<[^>]+>/g, ""));
		}
		await call("doc_file_cat", { doctype: dt, name: dn, file: j.message.name, category: p.category, protected: pw ? 1 : 0, crypto: cr });
		done.push(j.message.name);
	}
	return done;
}
// open a file; a locked one asks for its password and is unlocked in this browser only
function fileOpen(f) {
	if (!Number(f.protected)) { window.open(f.file_url, "_blank"); return; }
	let c = {};
	try { c = JSON.parse(f.crypto || "{}"); } catch (x) { /* ignore */ }
	if (!c.salt || !c.iv) return frappe.msgprint(__("The lock details of this file are missing."));
	const viewable = /^(application\/pdf|image\/|text\/)/.test(c.type || "");
	const dlg = new frappe.ui.Dialog({ title: __("🔒 {0}", [c.name || f.file_name]), fields: [
		{ fieldname: "pw", fieldtype: "Password", label: __("Password"), reqd: 1 },
		{ fieldtype: "HTML", options: `<div class="text-muted small">${__("The file is unlocked in this browser only. The password is never sent to the server.")}</div>` },
	], primary_action_label: viewable ? __("Unlock and open") : __("Unlock and download"), primary_action: async (v) => {
		const win = viewable ? window.open("", "_blank") : null; // opened now, while the click still counts, so the browser allows it
		dlg.disable_primary_action();
		try {
			const buf = await fetch(f.file_url, { credentials: "same-origin" }).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); });
			let plain;
			try {
				plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(c.iv) }, await lockKey(v.pw, unb64(c.salt), Number(c.it) || LOCK_IT), buf);
			} catch (x) {
				if (win) win.close();
				dlg.enable_primary_action();
				dlg.set_value("pw", "");
				return frappe.show_alert({ message: __("Wrong password."), indicator: "red" }, 5);
			}
			const url = URL.createObjectURL(new Blob([plain], { type: c.type || "application/octet-stream" }));
			if (win) win.location.href = url;
			else { const a = document.createElement("a"); a.href = url; a.download = c.name || "file"; document.body.appendChild(a); a.click(); a.remove(); }
			setTimeout(() => URL.revokeObjectURL(url), 120000);
			dlg.hide();
		} catch (e) {
			if (win) win.close();
			dlg.enable_primary_action();
			frappe.msgprint(__("Could not open the file: {0}", [esc(e.message || e)]));
		}
	} });
	dlg.show();
}
// the "add files" block: one picker per kind, and an optional password lock
function filePickHtml(px, compact, cats) {
	return `<div class="fpick ${compact ? "compact" : ""}" data-px="${px}">
		<div class="fgrid">${(cats || FILE_CATS).map((c) => `<label class="fcat"><span>${esc(c)}${c === "Other" ? " files" : c === "Drawing" ? "s" : ""}</span>
			<input type="file" multiple class="fp-in" data-cat="${esc(c)}"></label>`).join("")}</div>
		<label class="fl-lock"><input type="checkbox" class="fp-lock"> 🔒 Lock these files with a password</label>
		<div class="fp-pw hide"><input type="password" class="fp-p1" placeholder="Password (at least 6 characters)" autocomplete="new-password">
			<input type="password" class="fp-p2" placeholder="Type the password again" autocomplete="new-password">
			<div class="warn small">Keep the password safe: a locked file cannot be opened without it — not even by the administrator.</div></div></div>`;
}
// read a picker: {picks:[{file, category}], pw} or {error}
function filePickRead(root) {
	const picks = [];
	root.querySelectorAll(".fp-in").forEach((inp) => [...(inp.files || [])].forEach((f) => picks.push({ file: f, category: inp.dataset.cat })));
	const lock = root.querySelector(".fp-lock");
	let pw = "";
	if (lock && lock.checked && picks.length) {
		pw = root.querySelector(".fp-p1").value;
		if (pw.length < 6) return { error: __("The password needs at least 6 characters.") };
		if (pw !== root.querySelector(".fp-p2").value) return { error: __("The two passwords are not the same.") };
	}
	const big = picks.find((p) => p.file.size > 25 * 1048576);
	if (big) return { error: __("{0} is bigger than 25 MB.", [big.file.name]) };
	return { picks: picks, pw: pw };
}
function fileListHtml(files, canEdit, cats) {
	if (!files.length) return `<div class="text-muted">${__("No documents yet.")}</div>`;
	cats = (cats || FILE_CATS).slice();
	files.forEach((f) => { if (cats.indexOf(f.category || "Other") < 0) cats.push(f.category || "Other"); });
	const groups = cats.map((c) => [c, files.filter((f) => (f.category || "Other") === c)]).filter((g) => g[1].length);
	return groups.map((g) => `<div class="fgrp"><div class="fgh">${esc(g[0])} <span class="text-muted">(${g[1].length})</span></div>
		${g[1].map((f) => {
			let c = {};
			try { c = JSON.parse(f.crypto || "{}"); } catch (x) { /* ignore */ }
			const nm = Number(f.protected) ? (c.name || f.file_name.replace(/\.locked$/, "")) : f.file_name;
			return `<div class="frow"><a data-dx="open" data-f="${esc(f.name)}">${Number(f.protected) ? "🔒 " : "📄 "}${esc(nm)}</a>
				<span class="text-muted small">${fileSize(Number(f.protected) ? c.size : f.file_size)} · ${esc(f.by || "")} · ${esc(frappe.datetime.str_to_user(String(f.creation).slice(0, 10)))}</span>
				${canEdit ? `<select data-dx="cat" data-f="${esc(f.name)}" class="fcatsel">${cats.map((x) => `<option ${x === (f.category || "Other") ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
				<a class="text-danger" data-dx="del" data-f="${esc(f.name)}" title="${__("Remove")}">✕</a>` : ""}</div>`;
		}).join("")}</div>`).join("");
}
async function filesDialog(dt, dn, after) {
	let d = await call("doc_files", { doctype: dt, name: dn });
	const dlg = new frappe.ui.Dialog({ title: __("📎 Documents · {0} {1}", [__(dt), dn]), size: "large", fields: [
		{ fieldname: "list", fieldtype: "HTML" },
		{ fieldtype: "Section Break", label: __("Add files"), hidden: d.can_edit ? 0 : 1 },
		{ fieldname: "add", fieldtype: "HTML", options: `<style>${FILE_CSS}</style>${filePickHtml("dl", false, d.categories)}` },
	], primary_action_label: __("Upload"), primary_action: async () => {
		const box = dlg.$wrapper[0].querySelector(".fpick");
		const rd = filePickRead(box);
		if (rd.error) return frappe.msgprint(rd.error);
		if (!rd.picks.length) return frappe.msgprint(__("Choose at least one file."));
		dlg.disable_primary_action();
		try {
			await filesUpload(dt, dn, rd.picks, rd.pw, (i, n, nm) => dlg.set_title(__("Uploading {0} of {1}: {2}", [i, n, nm])));
			frappe.show_alert({ message: __("{0} file(s) added{1}.", [rd.picks.length, rd.pw ? __(" and locked") : ""]), indicator: "green" }, 6);
			box.querySelectorAll("input").forEach((x) => { if (x.type === "checkbox") x.checked = false; else x.value = ""; });
			box.querySelector(".fp-pw").classList.add("hide");
			await refresh();
		} catch (e) { frappe.msgprint(esc(e.message || String(e))); }
		dlg.set_title(__("📎 Documents · {0} {1}", [__(dt), dn]));
		dlg.enable_primary_action();
	} });
	const refresh = async () => {
		d = await call("doc_files", { doctype: dt, name: dn });
		dlg.fields_dict.list.$wrapper.html(`<style>${FILE_CSS}</style>${d.po_no ? `<div class="fpo">${__("Customer PO")}: <b>${esc(d.po_no)}</b>${d.po_date ? " · " + esc(frappe.datetime.str_to_user(d.po_date)) : ""}</div>` : ""}${fileListHtml(d.files || [], d.can_edit, d.categories)}`);
		if (after) after(d);
	};
	if (!d.can_edit) dlg.get_primary_btn().addClass("hide");
	dlg.$wrapper.on("change", ".fp-lock", (e) => dlg.$wrapper.find(".fp-pw").toggleClass("hide", !e.target.checked));
	dlg.$wrapper.on("click", "[data-dx=open]", (e) => { const f = (d.files || []).find((x) => x.name === e.currentTarget.dataset.f); if (f) fileOpen(f); });
	dlg.$wrapper.on("change", "[data-dx=cat]", async (e) => { await call("doc_file_cat", { doctype: dt, name: dn, file: e.target.dataset.f, category: e.target.value }); frappe.show_alert({ message: __("Saved"), indicator: "green" }, 2); });
	dlg.$wrapper.on("click", "[data-dx=del]", (e) => {
		const f = (d.files || []).find((x) => x.name === e.currentTarget.dataset.f);
		if (!f) return;
		frappe.confirm(__("Remove {0}? It cannot be brought back.", [esc(f.file_name)]), async () => { await call("doc_file_del", { doctype: dt, name: dn, file: f.name }); await refresh(); });
	});
	await refresh();
	dlg.show();
}
const FILE_CSS = `.fpick .fgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.fpick .fcat{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;border:1px dashed #cbd5e1;border-radius:8px;padding:8px}
	.fpick .fcat input{font-weight:400;font-size:12px;max-width:100%}.fpick .fl-lock{display:flex;gap:6px;align-items:center;margin:10px 0 6px;font-weight:600}
	.fpick .fp-pw{display:grid;grid-template-columns:1fr 1fr;gap:8px}.fpick .fp-pw .warn{grid-column:1/-1;color:#b45309}.fpick .fp-pw input{padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px}.fpick .hide{display:none}
	.fgrp{margin-bottom:10px}.fgh{font-weight:600;margin-bottom:4px}.frow{display:flex;align-items:center;gap:10px;padding:5px 0;border-bottom:1px solid #eef0f3}.frow a{cursor:pointer}
	.frow>a:first-child{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fcatsel{font-size:12px;padding:2px 4px}.fpo{margin-bottom:8px}`;

async function docRename(dt0, name0, after) {
	const d = dt0 ? [dt0, name0] : frameDoc();
	if (!d) return frappe.msgprint(__("Open a saved document first."));
	const o = await call("doc_print_opts", { doctype: d[0], name: d[1] });
	if (!Number(o.can_rename)) return frappe.msgprint(__("You cannot rename this {0}.", [__(d[0])]));
	const si = d[0] === "Sales Invoice";
	const dlg = new frappe.ui.Dialog({ title: __("Rename {0} {1}", [__(d[0]), d[1]]), fields: [
		{ fieldtype: "HTML", options: `<div class="text-muted small">${si ? "GST rule: up to 16 characters – letters, digits, / and - only; must not start with 0, / or -. Rename only invoices not yet filed in GSTR-1." : "All links to it (payments, journals, reports) move to the new ID."}</div>` },
		{ fieldname: "new_name", fieldtype: "Data", label: __("New ID"), reqd: 1, default: d[1] },
	], primary_action_label: __("Rename"), primary_action: async (v) => {
		const nn = (v.new_name || "").trim();
		if (!nn || nn === d[1]) return frappe.msgprint(__("Type the new ID."));
		if (si && (nn.length > 16 || !/^[A-Za-z1-9][A-Za-z0-9\/-]*$/.test(nn))) return frappe.msgprint(__("For GST, use at most 16 characters: letters, digits, / and - only, not starting with 0, / or -."));
		dlg.disable_primary_action();
		frappe.dom.freeze(__("Renaming… links are being updated"));
		try {
			const r = await call("doc_rename", { doctype: d[0], name: d[1], new_name: nn });
			frappe.dom.unfreeze();
			dlg.hide();
			frappe.show_alert({ message: __("{0} renamed to {1}", [d[1], r.name]), indicator: "green" }, 6);
			if (after) return after(r.name);
			const last = S.crumbs.slice(0, -1);
			frameForm(d[0], r.name, last);
		} catch (e) { frappe.dom.unfreeze(); dlg.enable_primary_action(); }
	} });
	dlg.show();
}

// go to a desk route inside the page: args for frappe.set_route, url for a cold start
// args are plain route parts ("List", "Project BOQ"); opts become list / report filters
async function frameGo(args, url, opts) {
	showFrame();
	const w = frameReady();
	const has = opts && Object.keys(opts).length;
	if (w) {
		w.frappe.route_options = has ? Object.assign({}, opts) : null;
		w.frappe.set_route.apply(w.frappe, args);
		return w;
	}
	if (has && Object.keys(opts).some((k) => Array.isArray(opts[k]))) {
		// a range filter cannot go in the address: start the desk, then open the route with its filters
		if (!q("#frame").getAttribute("src")) q("#frame").setAttribute("src", BASE);
		const w2 = await frameWin();
		w2.frappe.route_options = Object.assign({}, opts);
		w2.frappe.set_route.apply(w2.frappe, args);
		return w2;
	}
	const qs = has ? "?" + Object.keys(opts).map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(opts[k])).join("&") : "";
	frameSrc(url + qs);
	return frameWin();
}

function frameForm(doctype, name, back) {
	saveNav({ v: "form", dt: doctype, name: name, menu: S.menu || "" });
	crumbs((back || []).concat([[doctype + " " + name, null]]), openTabLink());
	return frameGo(["Form", doctype, name], BASE + "/" + slug(doctype) + "/" + encodeURIComponent(name));
}

// financial year picker on the right of the breadcrumb bar, on every screen
function fyPicker() {
	if (!(S.fys || []).length) return "";
	return `<select id="fy" title="Financial year: lists, reports, CRM and totals show this year">${S.fys.map((f) =>
		`<option value="${esc(f.name)}" ${f.name === S.fy ? "selected" : ""}>FY ${esc(f.label || f.name)}${f.name === S.curFy ? " (current)" : ""}</option>`).join("")}</select>`;
}
function fyLabel() { const f = (S.fys || []).find((x) => x.name === S.fy); return f ? f.label || f.name : ""; }
function fySet(name) {
	const f = (S.fys || []).find((x) => x.name === name);
	S.fy = f ? f.name : "";
	S.fyr = f ? [f.from, f.to] : null;
	const el = q("#fy");
	if (el && f) el.value = f.name;
	try { sessionStorage.setItem("sbi_lite_fy", S.fy); } catch (x) { /* ignore */ }
}
// date field each list is filtered on for the chosen financial year (masters such as Customer or Item are not filtered)
const FY_FIELD = { "Sales Invoice": "posting_date", "Purchase Invoice": "posting_date", "Payment Entry": "posting_date", "Journal Entry": "posting_date",
	"Delivery Note": "posting_date", "Purchase Receipt": "posting_date", "Stock Entry": "posting_date", "Expense Claim": "posting_date",
	"Employee Advance": "posting_date", "Sales Order": "transaction_date", "Purchase Order": "transaction_date", "Quotation": "transaction_date",
	"Opportunity": "transaction_date", "Material Request": "transaction_date", "Supplier Quotation": "transaction_date", "Lead": "creation",
	"Attendance": "attendance_date", "Leave Application": "from_date", "Attendance Request": "from_date", "Salary Slip": "start_date",
	"Daily Work Log": "date" };
// staff open these lists showing only what they created themselves; removing the "Created By" filter shows all
const MINE_FIRST = ["Quotation", "Sales Order", "Sales Invoice", "Delivery Note", "Purchase Order", "Purchase Invoice", "Purchase Receipt",
	"Material Request", "Request for Quotation", "Supplier Quotation", "Payment Entry", "Journal Entry", "Lead", "Opportunity", "Project BOQ"];
function frameList(doctype, filters, label) {
	const f = Object.assign({}, filters || {});
	if (S.hideAmt && MINE_FIRST.indexOf(doctype) >= 0 && !("owner" in f)) {
		// staff see their own entries from both companies (the company picker would hide the other company's)
		f.owner = frappe.session.user;
		delete f.company;
	}
	const fld = FY_FIELD[doctype];
	if (fld && S.fyr && !(fld in f)) f[fld] = ["Between", S.fyr.slice()];
	crumbs([[(label || doctype) + (fld && S.fy ? " · FY " + fyLabel() : ""), null]], openTabLink());
	if (REPORT_VIEW.indexOf(doctype) >= 0) return frameGo(["List", doctype, "Report"], BASE + "/" + slug(doctype) + "/view/report", f).then((w) => { reportWidths(doctype); return w; });
	return frameGo(["List", doctype], BASE + "/" + slug(doctype), f);
}
// lists that open as a report (table with columns) instead of the plain list
const REPORT_VIEW = ["Lead"];
// report view: the ID column wide enough for the whole number, the name column wider (applied again after each refresh)
const REPORT_WIDTHS = { name: 150, title: 240 };
async function reportWidths(doctype) {
	let w = null;
	const lv = await waitFor(() => { try { w = q("#frame").contentWindow; const l = w.cur_list; return l && l.doctype === doctype && l.datatable && (l.data || []).length ? l : null; } catch (e) { return null; } }, 20000).catch(() => null);
	if (!lv) return;
	const apply = () => {
		try {
			const dtb = lv.datatable;
			dtb.getColumns().forEach((c, i) => {
				const want = REPORT_WIDTHS[c.id];
				if (!want) return;
				const col = dtb.getColumn(i);
				if (col && Number(col.width || 0) < want) col.width = want;
				dtb.columnmanager.setColumnHeaderWidth(i);
				dtb.columnmanager.setColumnWidth(i, Math.max(want, Number(col && col.width) || 0));
			});
		} catch (e) { /* ignore */ }
	};
	const later = () => [100, 600, 1500].forEach((ms) => setTimeout(apply, ms));
	later();
	if (!lv.__lx_w) {
		lv.__lx_w = true;
		const orig = lv.render.bind(lv);
		lv.render = function () { const r = orig.apply(null, arguments); later(); return r; };
	}
}

// new form inside the page, values set through the form so ERPNext's own triggers run
async function frameNew(doctype, values, after, back) {
	crumbs((back || []).concat([["New " + doctype, null]]), openTabLink());
	showFrame();
	const fz = frappe.dom.freeze(__("Opening {0}…", [__(doctype)]));
	try {
		const w = await frameWin();
		await new Promise((res) => w.frappe.model.with_doctype(doctype, res));
		const d = w.frappe.model.get_new_doc(doctype);
		w.frappe.set_route("Form", doctype, d.name);
		const frm = await waitFor(() => (w.cur_frm && w.cur_frm.doctype === doctype && w.cur_frm.docname === d.name ? w.cur_frm : null), 20000);
		await sleep(300);
		for (const k of Object.keys(values || {})) {
			if (values[k] === undefined || values[k] === null || values[k] === "") continue;
			if (!frm.fields_dict[k]) continue;
			await frm.set_value(k, values[k]);
		}
		if (after) await after(frm, w);
		return frm;
	} catch (e) {
		frappe.msgprint(__("Could not open the form inside the page. Please try again."));
		throw e;
	} finally {
		frappe.dom.unfreeze();
	}
}

// ------------------------------------------------------------------ project picker
function projectsForCompany() {
	return S.projects.filter((p) => !S.company || !p.company || p.company === S.company);
}
function pLabel(p) {
	return p.project_name && p.project_name !== p.name ? p.project_name : p.name;
}
function findProject(name) {
	return S.projects.find((p) => p.name === name) || { name: name, project_name: name };
}

// ------------------------------------------------------------------ new order / bill: customer or supplier first (GSTIN or name), then the project
// the party picked here fills the next screen (once, within a few minutes)
function prefParty(kind) {
	const x = S.prefParty;
	return x && x.kind === kind && Date.now() - x.t < 15 * 60000 ? x.party : "";
}
function partyFirst(kind, word, back, withProject, noProject) {
	const who = kind === "purchase" ? "supplier" : "customer";
	S.pf = { kind: kind, word: word, back: back, withProject: withProject, noProject: noProject, party: null, projects: [] };
	crumbs(back.concat([["New " + word, null]]));
	const sal = kind === "sales";
	showView(`<h2 class="t">New ${esc(word)}</h2><div class="sub">Step 1: the ${sal ? "invoice" : "supplier's invoice"} no. – so the same bill is not entered twice (Tally or ERP). Then the ${who}.</div>
		<div class="fm" id="pf-inv"><div class="t"><span class="num">1</span> ${sal ? "Invoice no. (if already made in Tally)" : "Supplier's invoice no. (on the bill)"}</div>
			<div class="g g2"><label>${sal ? "Invoice no." : "Supplier invoice no."}<input id="pf-bill" placeholder="${sal ? "e.g. SBI/012/2026-27" : "e.g. ES/BK/JUL-26/111"}" autocomplete="off" autocapitalize="characters"></label>
				<div style="align-self:end"><button class="btn pri" data-act="pf-bill-check">Check</button> <button class="btn" data-act="pf-bill-skip">${sal ? "New invoice – skip" : "No bill yet – skip"}</button></div></div>
			<div id="pf-bres"></div></div>
		<div class="fm hide" id="pf-party"><div class="t"><span class="num">2</span> ${who === "customer" ? "Customer" : "Supplier"}</div>
			<div class="g g2"><label>GSTIN or ${who} name<input id="pf-q" placeholder="e.g. 33AABCS1234Q1Z5 or ABC Builders" autocomplete="off" autocapitalize="characters"></label>
				<div style="align-self:end"><button class="btn" data-act="pf-find">Find</button></div></div>
			<div id="pf-res"></div></div>
		<div class="fm hide" id="pf-proj"></div>`);
	const inp = q("#pf-q");
	let t = 0;
	inp.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => pfFind(), 450); });
	inp.addEventListener("keydown", (e) => { if (e.key === "Enter") pfFind(); });
	const bi = q("#pf-bill");
	bi.focus();
	bi.addEventListener("keydown", (e) => { if (e.key === "Enter") pfBillCheck(); });
}
// step 1: invoice no. – in Tally (make the order + invoice from it), already in ERP (open it), or new (go on)
function pfShowParty(bill) {
	const P = S.pf;
	if (!P) return;
	P.bill = bill || "";
	S.prefBill = bill ? { kind: P.kind, bill: bill, t: Date.now() } : null;
	q("#pf-party").classList.remove("hide");
	q("#pf-q").focus();
}
async function pfBillCheck() {
	const P = S.pf;
	if (!P) return;
	const bill = val("#pf-bill");
	const box = q("#pf-bres");
	if (!bill) { box.innerHTML = `<div class="warn">Type the ${P.kind === "sales" ? "invoice" : "supplier's invoice"} no., or press “skip”.</div>`; return; }
	box.innerHTML = `<div class="hint">Checking Tally and ERP…</div>`;
	let r;
	try { r = await call("inv_check", { kind: P.kind, bill: bill }); } catch (e) { box.innerHTML = ""; return; }
	if (S.pf !== P) return;
	const sal = P.kind === "sales";
	const idt = sal ? "Sales Invoice" : "Purchase Invoice";
	const st = (x) => (x.docstatus === 1 ? `<span class="pill">submitted</span>` : `<span class="pill blue">draft</span>`);
	const line = (x) => `<b>${esc(x.name)}</b> · ${esc(x.pname || x.party)} · ${esc(dt(x.bill_date || x.posting_date))} · ${money(x.grand_total)} ${st(x)}
		${x.project ? " · " + esc(x.project) : ""}${(x.orders || []).length ? " · order " + esc(x.orders.join(", ")) : ""}<div class="muted small">by ${esc(x.by || "")}${x.bill_no ? " · bill no. " + esc(x.bill_no) : ""}</div>`;
	let h = "";
	if ((r.tally || []).length) {
		h += `<div class="warn"><b>This bill is already in Tally.</b> Don't type it again – make the ${sal ? "sales order" : "purchase order"} and the invoice from it. Check everything in the popup, then press Create.</div>
			<div class="cards">${r.tally.map((x) => `<div class="card"><div class="n"><span class="pill" style="background:#fde68a;color:#92400e">From Tally</span> ${line(x)}</div>
				<div class="bar"><button class="btn pri" data-act="pf-resolve" data-n="${esc(x.name)}">Make ${sal ? "SO" : "PO"} + invoice from this Tally bill</button>
				<button class="btn" data-act="pf-open" data-dt="${esc(idt)}" data-n="${esc(x.name)}">Open</button></div></div>`).join("")}</div>`;
		if ((r.erp || []).length) h += `<div class="hint">Also typed in ERP (will be deleted when you make it from the Tally bill): ${r.erp.map((x) => `<b>${esc(x.name)}</b> by ${esc(x.by)}`).join(", ")}</div>`;
		h += `<div class="bar"><button class="btn" data-act="pf-bill-go">${sal ? "Another customer's" : "Another supplier's"} bill with the same no. – continue</button></div>`;
	} else if ((r.erp || []).length) {
		h += `<div class="warn"><b>Already entered in ERP.</b> Open it and carry on there – don't enter the same bill again.</div>
			<div class="cards">${r.erp.map((x) => `<div class="card"><div class="n">${line(x)}</div>
				<div class="bar"><button class="btn pri" data-act="pf-open" data-dt="${esc(idt)}" data-n="${esc(x.name)}">Open ${esc(x.name)}</button></div></div>`).join("")}</div>
			<div class="bar"><button class="btn" data-act="pf-bill-go">It is a different bill – continue</button></div>`;
	}
	if ((r.je || []).length) {
		h += `<div class="hint"><b>In Tally as a journal entry</b> (accounts only, no item lines): ${r.je.map((x) => `<a data-act="pf-open" data-dt="Journal Entry" data-n="${esc(x.name)}"><b>${esc(x.name)}</b></a> ${esc(dt(x.posting_date))} ${money(x.total_debit)}`).join(", ")}.
			It is already in the accounts – a new invoice would count it twice. Ask accounts before going on.</div>
			${!(r.tally || []).length && !(r.erp || []).length ? `<div class="bar"><button class="btn" data-act="pf-bill-go">Continue anyway</button></div>` : ""}`;
	}
	if (!h) {
		h = `<div class="hint ok">✔ <b>${esc(bill)}</b> is not in Tally or ERP – go ahead. Step 2: the ${sal ? "customer" : "supplier"}.</div>`;
		box.innerHTML = h;
		pfShowParty(bill);
		return;
	}
	box.innerHTML = h;
}
// the Tally bill is kept: check it, pick the project, delete the copies typed by hand, make the order, submit
async function resolveDlg(kind, keep, after) {
	let r;
	try { r = await call("dup_resolve_get", { kind: kind, keep: keep }); } catch (e) { return; }
	const k = r.doc;
	const sal = kind === "sales";
	const OW = sal ? "sales order" : "purchase order";
	const hasO = (k.orders || []).length > 0;
	const draft = k.docstatus === 0;
	const itemsH = `<table class="table table-bordered table-sm" style="font-size:12px"><thead><tr><th>Item</th><th style="text-align:right">Qty</th><th style="text-align:right">Rate</th><th style="text-align:right">Amount</th><th>GST</th></tr></thead><tbody>
		${k.items.map((i) => `<tr><td><b>${esc(i.item_name || i.item_code)}</b>${i.item_name !== i.item_code ? `<div class="text-muted small">${esc(i.item_code)}</div>` : ""}${i.description && i.description !== i.item_name ? `<div class="text-muted small">${esc(i.description)}</div>` : ""}</td>
			<td style="text-align:right">${esc(i.qty)} ${esc(i.uom || "")}</td><td style="text-align:right">${money(i.rate)}</td><td style="text-align:right">${money(i.amount)}</td><td class="small">${esc(i.tax || "")}</td></tr>`).join("")}
		${k.taxes.map((t) => `<tr><td colspan="3" style="text-align:right">${esc(t.description)}${t.rate ? " " + esc(t.rate) + "%" : ""}</td><td style="text-align:right">${money(t.amount)}</td><td></td></tr>`).join("")}
		<tr><td colspan="3" style="text-align:right"><b>Total</b></td><td style="text-align:right"><b>${money(k.grand_total)}</b></td><td></td></tr></tbody></table>`;
	const head = `<div style="margin-bottom:8px"><span class="indicator-pill ${k.from_tally ? "orange" : "blue"}">${k.from_tally ? "From Tally" : "Kept"}</span>
		<b>${esc(k.name)}</b> · ${esc(k.pname)} · ${sal ? "invoice" : "bill"} no. <b>${esc(k.bill_no || "–")}</b> · ${esc(dt(k.bill_date))}${k.tally_voucher ? `<div class="text-muted small">Tally: ${esc(k.tally_voucher)}</div>` : ""}</div>`;
	const subm = (x) => (x.docstatus === 1 ? ` <span class="indicator-pill red">submitted – will be cancelled</span>` : ` <span class="indicator-pill gray">draft</span>`);
	const dropsH = (r.drops || []).length || (r.drop_orders || []).length ? `<div style="margin-top:6px"><b>Typed again by hand – delete these</b> (tick off to keep one):
		${(r.drops || []).map((x) => `<label style="display:block;font-weight:normal;margin:4px 0"><input type="checkbox" data-rs-drop="${esc(x.name)}" checked>
			<b>${esc(x.name)}</b> · by ${esc(x.by)} · ${esc(dt(x.posting_date))} · ${money(x.grand_total)}${subm(x)}${x.project ? " · " + esc(x.project) : ""}</label>`).join("")}
		${(r.drop_orders || []).map((o) => `<label style="display:block;font-weight:normal;margin:4px 0"><input type="checkbox" data-rs-order="${esc(o.name)}" ${o.delete ? "checked" : "disabled"}>
			${esc(OW)} <b>${esc(o.name)}</b> · by ${esc(o.by)} · ${money(o.grand_total)}${subm(o)}${o.other_bills.length ? ` · <span class="text-muted">kept – used by ${esc(o.other_bills.join(", "))}</span>` : ""}</label>`).join("")}</div>` :
		`<div class="text-muted small">No other entry of this bill in ERP.</div>`;
	const d = new frappe.ui.Dialog({
		title: k.from_tally ? __("Make {0} + invoice from the Tally bill", [sal ? "SO" : "PO"]) : __("Resolve duplicate bill"),
		size: "large",
		fields: [
			{ fieldname: "info", fieldtype: "HTML", options: head + itemsH },
			{ fieldname: "drops", fieldtype: "HTML", options: dropsH },
			{ fieldname: "s1", fieldtype: "Section Break", label: "Project" },
			{ fieldname: "project", fieldtype: "Link", options: "Project", label: "Project / site", default: r.project || "", reqd: !sal && draft,
				get_query: () => ({ filters: { company: k.company } }),
				onchange: async () => {
					const pj = d.get_value("project");
					if (!pj) return;
					try { const v = await frappe.db.get_value("Project", pj, "cost_center"); if (v && v.message && v.message.cost_center) d.set_value("cost_center", v.message.cost_center); } catch (e) { /* ignore */ }
				} },
			{ fieldname: "c1", fieldtype: "Column Break" },
			{ fieldname: "cost_center", fieldtype: "Link", options: "Cost Center", label: "Cost centre (optional)", get_query: () => ({ filters: { company: k.company, is_group: 0 } }) },
			{ fieldname: "s2", fieldtype: "Section Break" },
			{ fieldname: "make_order", fieldtype: "Check", label: hasO ? __("{0} {1} is already made for this bill – it gets the project", [OW, k.orders.map((o) => o.name).join(", ")]) : __("Make the {0} from this bill (submitted)", [OW]),
				default: 1, read_only: hasO ? 1 : 0, hidden: draft ? 0 : 1 },
			{ fieldname: "submit", fieldtype: "Check", label: __("Submit the invoice now"), default: 1, hidden: draft ? 0 : 1 },
			{ fieldname: "subcontract", fieldtype: "Check", label: __("Subcontract work"), default: k.subcontract || 0, hidden: sal || !draft ? 1 : 0 },
			{ fieldname: "note", fieldtype: "HTML", options: draft ? "" : `<div class="text-muted small">This invoice is already submitted – only the copies above are deleted.</div>` },
		],
		primary_action_label: draft ? __("Create & submit") : __("Delete the copies"),
		primary_action: async (v) => {
			const drop = [], dor = [];
			d.$wrapper.find("[data-rs-drop]:checked").each(function () { drop.push(this.dataset.rsDrop); });
			d.$wrapper.find("[data-rs-order]:checked").each(function () { dor.push(this.dataset.rsOrder); });
			d.disable_primary_action();
			let x;
			try {
				x = await call("dup_resolve", { kind: kind, keep: keep, drop: JSON.stringify(drop), drop_orders: JSON.stringify(dor), project: v.project || "",
					cost_center: v.cost_center || "", make_order: v.make_order ? 1 : 0, submit: v.submit ? 1 : 0, subcontract: v.subcontract ? 1 : 0 });
			} catch (e) { d.enable_primary_action(); return; }
			d.hide();
			frappe.msgprint({ title: __("Done"), indicator: "green", message: `<b>${esc(x.name)}</b> ${x.submitted ? "is submitted" : "is kept (draft)"}${x.order ? `, with ${esc(OW)} <b>${esc(x.order)}</b>` : ""}.` +
				(x.deleted.length ? `<br><br>Deleted:<br>• ${x.deleted.map(esc).join("<br>• ")}` : "") });
			if (after) after(x);
		},
	});
	d.fields_dict.submit.$input && d.fields_dict.submit.$input.on("change", () => d.set_primary_action(d.get_value("submit") ? __("Create & submit") : __("Create (invoice stays draft)"), d.primary_action));
	d.show();
}
// add / edit a supplier or customer in a popup (used by the Suppliers / Customers pages and new PO / SO / invoice)
async function partyDialog(kind, party, pre, done) {
	const who = kind === "purchase" ? "supplier" : "customer";
	let cur = {};
	if (party) { try { cur = await call("party_gst", { kind: kind, party: party, company: S.company || "" }); } catch (e) { return; } }
	const a = cur.addr || {};
	const d = new frappe.ui.Dialog({
		title: party ? __("Edit {0}: {1}", [who, party]) : __("New {0}", [who]),
		fields: [
			{ fieldname: "party_name", fieldtype: "Data", label: "Name (as on the GST certificate / bill)", reqd: 1,
				default: party ? (cur.party_name || party) : (pre || {}).party_name || "" },
			{ fieldname: "gstin", fieldtype: "Data", label: "GSTIN (leave empty if not registered)", default: party ? cur.gstin || "" : (pre || {}).gstin || "",
				description: "15 letters / numbers, e.g. 33AACCD9016E1Z2. Name and address are filled from the GST portal.",
				onchange: () => gstinFill(d, party, cur) },
			{ fieldname: "ginfo", fieldtype: "HTML" },
			{ fieldname: "s1", fieldtype: "Section Break", label: "Billing address" },
			{ fieldname: "address_line1", fieldtype: "Data", label: "Street (door no., street, area)", default: a.address_line1 || "" },
			{ fieldname: "address_line2", fieldtype: "Data", label: "Street line 2", default: a.address_line2 || "" },
			{ fieldname: "c1", fieldtype: "Column Break" },
			{ fieldname: "city", fieldtype: "Data", label: "City", default: a.city || "" },
			{ fieldname: "pincode", fieldtype: "Data", label: "PIN code", default: a.pincode || "" },
			{ fieldname: "s2", fieldtype: "Section Break", label: "Contact" },
			{ fieldname: "mobile", fieldtype: "Data", label: "Mobile", default: cur.mobile || "" },
			{ fieldname: "c2", fieldtype: "Column Break" },
			{ fieldname: "email", fieldtype: "Data", label: "E-mail", options: "Email", default: cur.email || "" },
		],
		primary_action_label: party ? __("Save changes") : __("Add {0}", [who]),
		primary_action: async (v) => {
			const gin = (v.gstin || "").toUpperCase().replace(/\s/g, "");
			if (gin && !/^\d{2}[A-Z0-9]{13}$/.test(gin)) { frappe.msgprint(__("GSTIN must have 15 letters / numbers and start with the 2-digit state code.")); return; }
			if (gin && (!(v.address_line1 || "").trim() || !(v.city || "").trim())) { frappe.msgprint(__("With a GSTIN, give the billing address (street and city) as on the bill.")); return; }
			if (v.pincode && !/^\d{6}$/.test(v.pincode.trim())) { frappe.msgprint(__("PIN code must be 6 digits.")); return; }
			const base = { kind: kind, company: S.company || "", gstin: gin, address_line1: v.address_line1 || "", address_line2: v.address_line2 || "",
				city: v.city || "", pincode: (v.pincode || "").trim(), email: v.email || "", mobile: v.mobile || "" };
			let r;
			try {
				if (party) {
					r = await call("party_update", Object.assign({ party: party, party_name: v.party_name, address_name: a.name || "" }, base));
				} else {
					r = await call("party_new", Object.assign({ party_name: v.party_name }, base));
					if ((v.email || v.mobile) && r.party) {
						await call("party_update", { kind: kind, company: S.company || "", party: r.party, email: v.email || "", mobile: v.mobile || "" });
					}
				}
			} catch (e) { return; }
			d.hide();
			const nm = (r && r.party) || party || v.party_name;
			frappe.show_alert({ message: party ? __("{0} saved.", [nm]) : r && r.reused ? __("{0} was already in the list – details added to it.", [nm]) : __("{0} added.", [nm]), indicator: "green" }, 6);
			if (done) done(nm);
		},
	});
	d.show();
	if (!party && (d.get_value("gstin") || "").length === 15) gstinFill(d, party, cur);
}
// GSTIN typed: fetch the registered name and addresses from the GST portal (India Compliance) and fill the form
async function gstinFill(d, party, cur) {
	const g = String(d.get_value("gstin") || "").toUpperCase().replace(/\s/g, "");
	const w = d.fields_dict.ginfo.$wrapper;
	if (g !== (d.get_value("gstin") || "")) { d.set_value("gstin", g); return; }
	if (!/^\d{2}[A-Z0-9]{13}$/.test(g)) { w.html(g ? `<div class="small text-muted" style="margin:-6px 0 8px">Type all 15 letters / numbers.</div>` : ""); d.__gLast = ""; return; }
	if (d.__gLast === g) return;
	d.__gLast = g;
	w.html(`<div class="small text-muted" style="margin:-6px 0 8px">Looking up ${frappe.utils.escape_html(g)} on the GST portal…</div>`);
	let info = null;
	try { info = (await frappe.call({ method: "india_compliance.gst_india.utils.gstin_info.get_gstin_info", args: { gstin: g }, freeze: false })).message; } catch (e) { info = null; }
	if (d.__gLast !== g) return;
	if (!info || !info.business_name) { w.html(`<div class="small text-warning" style="margin:-6px 0 8px">Could not get details for this GSTIN from the GST portal. Check the number, or type the address yourself.</div>`); return; }
	const E = frappe.utils.escape_html;
	const addrs = (info.all_addresses || []).length ? info.all_addresses : (info.permanent_address ? [info.permanent_address] : []);
	const put = (a) => {
		if (!a) return;
		d.set_value("address_line1", a.address_line1 || "");
		d.set_value("address_line2", a.address_line2 || "");
		d.set_value("city", a.city || "");
		d.set_value("pincode", a.pincode || "");
	};
	// a new party, or the GSTIN changed: take the portal's name and main address; otherwise keep what is there unless empty
	const changed = !party || String(cur.gstin || "").toUpperCase() !== g;
	if (changed || !(d.get_value("address_line1") || "").trim()) put(info.permanent_address || addrs[0]);
	if (!party && !(d.get_value("party_name") || "").trim()) await d.set_value("party_name", info.business_name);
	const active = String(info.status || "").toLowerCase() === "active";
	w.html(`<div class="small" style="margin:-6px 0 10px;padding:8px 10px;border-radius:8px;background:${active ? "#effaf3" : "#fef2f2"}">
		${active ? "✔" : "⚠"} <b>${E(info.business_name)}</b> · ${E(info.gst_category || "")} · <b class="${active ? "text-success" : "text-danger"}">${E(info.status || "")}</b>
		${!active ? `<div class="text-danger">This GSTIN is not active – check with the ${party ? "party" : "supplier / customer"} before billing.</div>` : ""}
		${(d.get_value("party_name") || "").trim().toLowerCase() !== String(info.business_name).toLowerCase() ? `<div>Name on the GST portal is different. <a data-gx="name">Use “${E(info.business_name)}”</a></div>` : ""}
		${addrs.length > 1 ? `<div style="margin-top:4px">${addrs.length} addresses on the portal – pick one: ${addrs.map((a, i) => `<a data-gx="addr" data-i="${i}" style="display:block">${E([a.address_line1, a.address_line2, a.city, a.pincode].filter(Boolean).join(", "))}</a>`).join("")}</div>` : ""}
		</div>`);
	w.find("[data-gx=name]").on("click", () => { d.set_value("party_name", info.business_name); w.find("[data-gx=name]").parent().remove(); });
	w.find("[data-gx=addr]").on("click", (e) => put(addrs[Number(e.currentTarget.dataset.i)]));
}
// Suppliers / Customers page
// ------------------------------------------------------------------ DATA CENTRE
// one place for client, vendor and subcontractor details (contact persons, quotations given, customer POs, POs, bills, files)
// and SBI's own documents. Owner + Administrator always; others at the level the owner gives (view / edit / full).
const DC_KINDS = { clients: ["Clients & customers", "client"], vendors: ["Vendors", "vendor"], subs: ["Subcontractors", "subcontractor"] };
async function viewDc(kind) {
	const K = DC_KINDS[kind] || DC_KINDS.clients;
	S.dcKind = kind;
	S.here = () => viewDc(kind);
	S.current = S.here;
	setMenu("dc");
	crumbs([["Data Centre", null], [K[0], null]]);
	S.dcQ = S.dcQ || {};
	const qv = S.dcQ[kind] || "", off = S.dcOff && S.dcOff[kind];
	if (!S.dcKeep) loading();
	S.dcKeep = false;
	let r;
	try { r = await call("dc_list", { kind: kind, q: qv, show_inactive: off ? 1 : 0 }); } catch (e) { showView(`<div class="hint">Could not open the Data Centre.</div>`); return; }
	S.dcCan = r;
	S.dcRows = r.rows || [];
	S.dcView = S.dcView || {};
	S.dcView[kind] = S.dcView[kind] || { type: "all", sort: "type" };
	const fyL = (r.fy || [])[0] ? "FY " + String(r.fy[0]).slice(0, 4) + "-" + String(r.fy[1]).slice(2, 4) : "This FY";
	const pyL = (r.py || [])[0] ? "FY " + String(r.py[0]).slice(0, 4) + "-" + String(r.py[1]).slice(2, 4) : "Last FY";
	S.dcFyL = [fyL, pyL];
	const rows = S.dcRows;
	const nCust = rows.filter((x) => x.stage === "customer").length, nLead = rows.filter((x) => x.stage === "client").length;
	const nPo = rows.filter((x) => x.stage === "vendor").length, nBill = rows.filter((x) => x.stage === "bills").length, nNone = rows.filter((x) => x.stage === "none").length;
	const word = kind === "clients" ? "billed" : "purchases";
	let h = `<h2 class="t">${esc(K[0])} <span class="muted">${rows.length}${kind === "clients" ? ` · ${nCust} customers, ${nLead} clients` : ` · ${nPo} with a PO`}</span></h2>
		<div class="sub">${kind === "clients" ? "<b>Client</b> = enquiry, opportunity or quotation – no sales order yet. <b>Customer</b> = has a sales order with SBI (or was billed). Click a name to see contact persons, quotations SBI gave, customer POs and files."
			: kind === "subs" ? "Suppliers marked Subcontractor, or given a purchase order marked Subcontract. <b>Vendor</b> = has a purchase order from SBI. Click a name for contact persons, work orders, bills and files."
			: "<b>Vendor</b> = has a purchase order from SBI. “Bills only” = bills / Tally entries but no PO. Click a name for contact persons, purchase orders, bills and files."}
			${r.hide_amounts ? "" : ` Amounts: ${kind === "clients" ? "billed to the client" : "purchases booked"} in ${esc(fyL)} and ${esc(pyL)} (ERP bills and Tally entries, both companies).`}</div>
		<div class="bar"><input id="dc-q" value="${esc(qv)}" placeholder="Search name, GSTIN, mobile or e-mail" style="min-width:280px">
			<button class="btn" data-act="dc-search" data-k="${kind}">Search</button>
			<label class="muted" style="margin:0 8px"><input type="checkbox" data-act="dc-off" data-k="${kind}" ${off ? "checked" : ""}> show inactive</label>
			<span style="flex:1"></span>
			${r.can_edit ? (kind === "clients" ? `<button class="btn" data-act="dc-new-lead">+ New lead</button> <button class="btn pri" data-act="dc-new" data-k="${kind}">+ New customer</button>`
				: `<button class="btn pri" data-act="dc-new" data-k="${kind}">+ New ${esc(K[1])}</button>`) : ""}</div>
		<div class="dc-filt"><span class="muted">Show</span>
				${(kind === "clients" ? [["all", "All " + rows.length], ["customer", "Customers " + nCust], ["client", "Clients " + nLead]]
					: [["all", "All " + rows.length], ["vendor", "Vendors (with PO) " + nPo], ["bills", "Bills only " + nBill], ["none", "No business yet " + nNone]])
					.map((t) => `<button class="chip ${S.dcView[kind].type === t[0] ? "on" : ""}" data-act="dc-type" data-k="${kind}" data-t="${t[0]}">${esc(t[1])}</button>`).join("")}
			<span class="muted" style="margin-left:14px">Made in</span>
				${[["all", "All"], ["tally", "Tally " + rows.filter((x) => x.src === "tally").length], ["erp", "ERP " + rows.filter((x) => x.src !== "tally").length]]
					.map((t) => `<button class="chip ${(S.dcView[kind].src || "all") === t[0] ? "on" : ""}" data-act="dc-src" data-k="${kind}" data-t="${t[0]}">${esc(t[1])}</button>`).join("")}
			<span class="muted" style="margin-left:14px">Sort by</span>
			<select id="dc-sort" data-k="${kind}">${[["type", kind === "clients" ? "Customers first, then clients" : "Vendors with PO first"], ["name", "Name A–Z"], ...(r.hide_amounts ? [] : [["fy", "Highest " + (kind === "clients" ? "billing" : "purchase") + " – " + fyL], ["py", "Highest " + (kind === "clients" ? "billing" : "purchase") + " – " + pyL]]),
				["orders", kind === "clients" ? "Most POs / quotations" : "Most orders"], ["files", "Most files"], ["contact", "Has a contact person"]].filter((o, i, arr) => arr.findIndex((y) => y[0] === o[0]) === i)
				.map((o) => `<option value="${o[0]}" ${S.dcView[kind].sort === o[0] ? "selected" : ""}>${esc(o[1])}</option>`).join("")}</select>
			<span class="muted dc-count"></span></div>
		<div class="box dcl"><table><thead><tr><th>Name</th><th>Contact person</th><th>Mobile / e-mail</th><th>Referred by</th>
			${r.hide_amounts ? "" : `<th class="r">${esc(fyL)}<div class="muted">${word}</div></th><th class="r">${esc(pyL)}<div class="muted">${word}</div></th>`}
			<th class="r">${kind === "clients" ? "Quot. · POs" : "Orders"}</th><th class="r">Files</th></tr></thead><tbody id="dc-body"></tbody></table></div>`;
	showView(h);
	dcRender(kind);
	const box = q("#dc-q");
	if (box) box.addEventListener("keydown", (e) => { if (e.key === "Enter") { S.dcQ[kind] = box.value.trim(); viewDc(kind); } });
	if (box && qv) { box.focus(); box.setSelectionRange(qv.length, qv.length); }
	const so = q("#dc-sort");
	if (so) so.addEventListener("change", () => { S.dcView[kind].sort = so.value; dcRender(kind); });
}
// list rows: filter by type, sort, draw (no reload)
function dcRender(kind) {
	const r = S.dcCan || {}, V = (S.dcView || {})[kind] || { type: "all", sort: "type" };
	if (V.type === "Customer") V.type = "customer";
	if (V.type === "Lead") V.type = "client";
	let rows = (S.dcRows || []).filter((x) => (V.type === "all" || x.stage === V.type) && (!V.src || V.src === "all" || (V.src === "tally" ? x.src === "tally" : x.src !== "tally")));
	const SR = { customer: 0, client: 1, vendor: 0, bills: 1, none: 2 };
	const nm = (x) => String(x.pname || x.name).toLowerCase();
	const by = {
		type: (a, b) => ((SR[a.stage] || 0) - (SR[b.stage] || 0)) || nm(a).localeCompare(nm(b)),
		name: (a, b) => nm(a).localeCompare(nm(b)),
		fy: (a, b) => (Number(b.v_fy) - Number(a.v_fy)) || (Number(b.v_py) - Number(a.v_py)) || nm(a).localeCompare(nm(b)),
		py: (a, b) => (Number(b.v_py) - Number(a.v_py)) || (Number(b.v_fy) - Number(a.v_fy)) || nm(a).localeCompare(nm(b)),
		orders: (a, b) => ((b.orders || 0) + (b.quotations || 0)) - ((a.orders || 0) + (a.quotations || 0)) || nm(a).localeCompare(nm(b)),
		files: (a, b) => (b.files || 0) - (a.files || 0) || nm(a).localeCompare(nm(b)),
		contact: (a, b) => (b.contact ? 1 : 0) - (a.contact ? 1 : 0) || nm(a).localeCompare(nm(b)),
	};
	rows = rows.slice().sort(by[V.sort] || by.type);
	const v = (n) => (Number(n) ? moneyS(n) : `<span class="muted">—</span>`);
	let h = "", tf = 0, tp = 0;
	rows.forEach((x) => {
		tf += Number(x.v_fy || 0); tp += Number(x.v_py || 0);
		h += `<tr class="dc-row" data-act="dc-open" data-dt="${esc(x.dt)}" data-n="${esc(x.name)}"${x.disabled ? ` style="opacity:.55"` : ""}>
			<td><b>${esc(x.pname || x.name)}</b> ${x.stage === "customer" ? `<span class="pill green" title="${esc(x.stage_note || "")}">customer</span>`
				: x.stage === "client" ? `<span class="pill blue" title="No sales order yet">client · ${esc(x.stage_note || "")}</span>`
				: x.stage === "vendor" ? `<span class="pill green" title="${esc(x.stage_note || "")}">vendor</span>`
				: x.stage === "bills" ? `<span class="pill">bills only</span>` : ""}
				${x.src === "tally" ? `<span class="pill" style="background:#fde68a;color:#92400e" title="Made by the Tally sync from a Tally ledger">from Tally</span>`
					: x.src === "linked" ? `<span class="pill" style="background:#fef3c7;color:#92400e" title="Made in ERP, tied to the Tally ledger ${esc(x.tally_ledger || "")}">ERP + Tally</span>` : ""}
				${x.stage === "customer" && x.stage_note ? `<span class="muted small">${esc(x.stage_note)}</span>` : ""}
				${x.disabled ? `<span class="pill">inactive</span>` : ""}
				<div class="muted">${x.gstin ? "GSTIN " + esc(x.gstin) : x.dt === "Lead" ? esc(x.name) : `<span class="neg">no GSTIN</span>`}</div></td>
			<td>${esc(x.contact || "")}${x.designation ? `<div class="muted">${esc(x.designation)}</div>` : ""}${x.contacts > 1 ? `<div class="muted">+${x.contacts - 1} more</div>` : ""}</td>
			<td>${x.mobile ? `<a href="tel:${esc(x.mobile)}" onclick="event.stopPropagation()">${esc(x.mobile)}</a>` : ""}${x.email ? `<div class="muted">${esc(x.email)}</div>` : ""}</td>
			<td>${esc(x.referred || "")}</td>
			${r.hide_amounts ? "" : `<td class="r">${v(x.v_fy)}</td><td class="r">${v(x.v_py)}</td>`}
			<td class="r">${kind === "clients" ? `${x.quotations || 0} · ${x.orders || 0}` : (x.orders || 0)}</td>
			<td class="r">${x.files ? `📎 ${x.files}` : ""}</td></tr>`;
	});
	if (!rows.length) h = `<tr><td colspan="8" class="hint">Nothing found.</td></tr>`;
	else if (!r.hide_amounts) h += `<tr class="tot"><td colspan="4"><b>Total of ${rows.length} shown</b></td><td class="r"><b>${moneyS(tf)}</b></td><td class="r"><b>${moneyS(tp)}</b></td><td colspan="2"></td></tr>`;
	const body = q("#dc-body");
	if (body) body.innerHTML = h;
	const c = q(".dc-count");
	if (c) c.textContent = rows.length + " shown";
	R.querySelectorAll('[data-act="dc-type"]').forEach((b) => b.classList.toggle("on", b.dataset.t === V.type));
	R.querySelectorAll('[data-act="dc-src"]').forEach((b) => b.classList.toggle("on", b.dataset.t === (V.src || "all")));
}

async function dcDetail(pdt, name, kind) {
	S.here = () => dcDetail(pdt, name, kind);
	S.current = S.here;
	setMenu("dc");
	kind = kind || (pdt === "Supplier" ? (S.dcKind === "subs" ? "subs" : "vendors") : "clients");
	saveNav({ v: "dc", dt: pdt, name: name, kind: kind, menu: "dc" });
	loading();
	let r;
	try { r = await call("dc_get", { doctype: pdt, name: name }); } catch (e) { return; }
	const x = r.rec, K = DC_KINDS[kind] || DC_KINDS.clients;
	S.dcRec = r;
	crumbs([["Data Centre", null], [K[0], () => viewDc(kind)], [x.pname, null]]);
	const amt = (v) => (r.hide_amounts ? "" : money(v));
	const docRow = (d0, ddt, extra) => `<tr><td><a data-act="open" data-dt="${ddt}" data-name="${esc(d0.name)}"><b>${esc(d0.name)}</b></a>${extra || ""}</td><td>${dt0(d0.date)}</td>
		<td>${esc(d0.project ? pLabel(findProject(d0.project) || { name: d0.project }) : "")}</td><td class="r">${amt(d0.g)}</td><td>${statusPill(d0.status, d0.docstatus)}</td></tr>`;
	const dt0 = (v) => (v ? dt(v) : "");
	const table = (title, rows, ddt, hd, fn) => `<div class="box"><h3>${title} <span class="muted">${rows.length}</span></h3>${rows.length
		? `<table><thead><tr><th>${hd || "No."}</th><th>Date</th><th>Project</th><th class="r">${r.hide_amounts ? "" : "Amount"}</th><th>Status</th></tr></thead><tbody>${rows.map((d0) => docRow(d0, ddt, fn ? fn(d0) : "")).join("")}</tbody></table>`
		: `<div class="hint">None yet.</div>`}</div>`;
	const contacts = (x.contacts || []).slice();
	if (pdt === "Lead" && x.lead_contact && x.lead_contact.name && !contacts.length) contacts.push({ first_name: x.lead_contact.name, mobile: x.lead_contact.mobile, email: x.lead_contact.email, designation: x.lead_contact.designation, is_primary: 1, lead: 1 });
	let h = `<div class="dc-head"><div><h2 class="t">${esc(x.pname)}</h2>
			<div class="dc-tags">${pdt === "Lead" ? `<span class="pill blue">Client · lead ${esc(x.lead_status || "")}</span>`
				: x.stage === "customer" ? `<span class="pill green">Customer – ${esc(x.stage_note || "has a sales order")}</span>` : x.stage === "client" ? `<span class="pill blue">Client – no sales order yet</span>`
				: x.stage === "vendor" ? `<span class="pill green">Vendor – has a purchase order</span>` : `<span class="pill">Supplier – no purchase order yet</span>`}
				${x.src === "tally" ? `<span class="pill" style="background:#fde68a;color:#92400e">From Tally${x.tally_ledger ? " · ledger " + esc(x.tally_ledger) : ""}</span>`
					: x.src === "linked" ? `<span class="pill" style="background:#fef3c7;color:#92400e">Made in ERP · Tally ledger ${esc(x.tally_ledger)}</span>` : pdt !== "Lead" ? `<span class="pill">Made in ERP</span>` : ""}
				${x.subcontractor ? `<span class="pill orange">Subcontractor</span>` : ""}
				${x.disabled ? `<span class="pill red">Inactive</span>` : `<span class="pill green">Active</span>`}
				${x.gstin ? `<span class="muted">GSTIN <b>${esc(x.gstin)}</b></span>` : pdt !== "Lead" ? `<span class="neg">no GSTIN</span>` : ""}
				<span class="muted">· ${esc(x.name)}</span></div></div>
			<div class="dc-acts">${r.can_edit ? `<button class="btn pri" data-act="dc-edit">✎ Edit details &amp; contacts</button>` : ""}
				<button class="btn" data-act="dc-files">📎 Files (${(x.files || []).length})</button>
				${pdt !== "Lead" && r.can_edit ? `<button class="btn" data-act="dc-gst">GSTIN / address</button>` : ""}
				<button class="btn" data-act="dc-form">Open full form ↗</button></div></div>
		<div class="grid2"><div class="box"><h3>Contact persons <span class="muted">${contacts.length}</span></h3>${contacts.length ? `<table><thead><tr><th>Name</th><th>Designation</th><th>Mobile</th><th>E-mail</th></tr></thead><tbody>${contacts.map((c) => `<tr>
				<td><b>${esc((c.first_name || "") + " " + (c.last_name || ""))}</b>${Number(c.is_primary) ? ` <span class="pill green">main</span>` : ""}</td><td>${esc(c.designation || "")}</td>
				<td>${c.mobile ? `<a href="tel:${esc(c.mobile)}">${esc(c.mobile)}</a>` : ""}</td><td>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ""}</td></tr>`).join("")}</tbody></table>`
				: `<div class="hint">No contact person yet.${r.can_edit ? " Click “Edit details & contacts” to add." : ""}</div>`}
			${pdt === "Lead" && (x.contact2 || {}).name ? `<div class="muted" style="margin-top:6px">2nd contact: <b>${esc(x.contact2.name)}</b> ${esc(x.contact2.mobile || "")}</div>` : ""}
			${pdt === "Lead" && (x.architect || {}).name ? `<div class="muted">Architect / consultant: <b>${esc(x.architect.name)}</b> ${esc(x.architect.mobile || "")} ${esc(x.architect.email || "")}</div>` : ""}</div>
			<div class="box"><h3>Details</h3><table class="kv"><tbody>
				<tr><td>Referred by</td><td><b>${esc(x.referred_by || "—")}</b>${x.referred_mobile ? " · " + esc(x.referred_mobile) : ""}</td></tr>
				<tr><td>Status</td><td>${x.disabled ? "Inactive" : "Active"}</td></tr>
				${(x.addresses || []).map((a) => `<tr><td>Address</td><td>${esc([a.address_line1, a.address_line2, a.city, a.state, a.pincode].filter(Boolean).join(", "))}${a.gstin ? `<div class="muted">GSTIN ${esc(a.gstin)}</div>` : ""}</td></tr>`).join("")}
				<tr><td>Remarks</td><td>${x.remarks ? esc(x.remarks).replace(/\n/g, "<br>") : `<span class="muted">—</span>`}</td></tr></tbody></table></div></div>`;
	if (pdt === "Customer" || pdt === "Lead") h += table("Quotations given by SBI", x.quotations || [], "Quotation", "Quotation");
	if (pdt === "Customer") {
		h += table("Customer POs / sales orders (work given to SBI)", x.orders || [], "Sales Order", "Sales order", (d0) => `${d0.po_no ? `<div class="muted">Customer PO <b>${esc(d0.po_no)}</b>${d0.po_date ? " · " + dt(d0.po_date) : ""}</div>` : ""}${d0.files ? ` <a class="muted" data-act="dc-docfiles" data-dt="Sales Order" data-n="${esc(d0.name)}">📎 ${d0.files}</a>` : ""}`);
		h += table("Sales invoices", x.invoices || [], "Sales Invoice", "Invoice");
	}
	if (pdt === "Supplier") {
		h += table(x.subcontractor ? "Work orders / purchase orders" : "Purchase orders", x.orders || [], "Purchase Order", "PO", (d0) => (Number(d0.subcontract) ? ` <span class="pill orange">subcontract</span>` : ""));
		h += table("Bills (purchase invoices)", x.invoices || [], "Purchase Invoice", "Bill", (d0) => (d0.bill_no ? `<div class="muted">bill ${esc(d0.bill_no)}</div>` : ""));
	}
	h += `<div class="box"><h3>Files <span class="muted">${(x.files || []).length}</span> <button class="btn sm" data-act="dc-files" style="margin-left:8px">${r.can_edit ? "Add / manage files" : "Open files"}</button></h3>
		<style>${FILE_CSS}</style><div class="dc-files">${fileListHtml(x.files || [], false, r.file_cats)}</div></div>`;
	showView(h);
	q("#view").querySelectorAll(".dc-files [data-dx=open]").forEach((a) => a.addEventListener("click", () => { const f = (x.files || []).find((y) => y.name === a.dataset.f); if (f) fileOpen(f); }));
}

function dcEdit() {
	const r = S.dcRec;
	if (!r) return;
	const x = r.rec, dt = x.doctype;
	const rows = (x.contacts || []).map((c) => ({ name: c.name, first_name: c.first_name, last_name: c.last_name, designation: c.designation, mobile: c.mobile, email: c.email, is_primary: Number(c.is_primary) ? 1 : 0 }));
	if (!rows.length && dt === "Lead" && x.lead_contact && x.lead_contact.name) rows.push({ first_name: x.lead_contact.name, mobile: x.lead_contact.mobile, email: x.lead_contact.email, is_primary: 1 });
	const d = new frappe.ui.Dialog({ title: __("Edit · {0}", [x.pname]), size: "extra-large", fields: [
		{ fieldtype: "Check", fieldname: "active", label: __("Active (uncheck when no longer working with them)"), default: x.disabled ? 0 : 1 },
		dt === "Supplier" ? { fieldtype: "Check", fieldname: "subcontractor", label: __("Subcontractor (labour / job work, not material)"), default: x.subcontractor ? 1 : 0 } : { fieldtype: "HTML", fieldname: "sp" },
		{ fieldtype: "Column Break" },
		{ fieldtype: "Data", fieldname: "referred_by", label: __("Referred by"), default: x.referred_by || "", description: __("Who introduced them to SBI") },
		{ fieldtype: "Section Break", label: __("Contact persons") },
		{ fieldtype: "Table", fieldname: "contacts", in_place_edit: true, data: rows, fields: [
			{ fieldtype: "Data", fieldname: "name", label: "ID", hidden: 1 },
			{ fieldtype: "Data", fieldname: "first_name", label: __("Name"), in_list_view: 1, reqd: 1, columns: 2 },
			{ fieldtype: "Data", fieldname: "designation", label: __("Designation"), in_list_view: 1, columns: 2 },
			{ fieldtype: "Data", fieldname: "mobile", label: __("Contact no."), in_list_view: 1, columns: 2 },
			{ fieldtype: "Data", fieldname: "email", label: __("E-mail"), in_list_view: 1, columns: 3 },
			{ fieldtype: "Check", fieldname: "is_primary", label: __("Main"), in_list_view: 1, columns: 1 },
		] },
		{ fieldtype: "HTML", options: `<div class="small text-muted">${__("Removing a row only takes the person off this list; the contact record itself stays.")}</div>` },
		{ fieldtype: "Section Break", label: __("Remarks") },
		{ fieldtype: "Small Text", fieldname: "remarks", default: x.remarks || "" },
	], primary_action_label: __("Save"), primary_action: async (v) => {
		d.disable_primary_action();
		try {
			await call("dc_save", { doctype: dt, name: x.name, data: JSON.stringify({ active: v.active ? 1 : 0, subcontractor: v.subcontractor ? 1 : 0,
				referred_by: v.referred_by || "", remarks: v.remarks || "",
				contacts: (v.contacts || []).filter((c) => c.first_name).map((c) => ({ name: c.name || "", first_name: c.first_name, designation: c.designation || "",
					mobile: c.mobile || "", email: c.email || "", is_primary: c.is_primary ? 1 : 0 })) }) });
			d.hide();
			frappe.show_alert({ message: __("Saved"), indicator: "green" }, 3);
			dcDetail(dt, x.name);
		} catch (e) { d.enable_primary_action(); }
	} });
	d.show();
}

async function viewDcSbi() {
	S.here = () => viewDcSbi();
	S.current = S.here;
	setMenu("dc");
	crumbs([["Data Centre", null], ["SBI documents", null]]);
	loading();
	let r;
	try { r = await call("dc_company_files", {}); } catch (e) { showView(`<div class="hint">Only the owner, or staff given full Data Centre access, can see SBI documents.</div>`); return; }
	S.dcCo = r;
	let h = `<h2 class="t">SBI documents</h2>
		<div class="sub">The company's own papers: GST certificate, MSME / Udyam, PAN / TAN, bank letters, ISO, insurance, tender profile … Tick “Lock these files with a password” when uploading anything private — a locked file opens only with its password.</div>`;
	(r.companies || []).forEach((c) => {
		h += `<div class="box"><h3>🏢 ${esc(c.name)} ${c.gstin ? `<span class="muted">GSTIN ${esc(c.gstin)}</span>` : ""}
			<button class="btn sm pri" data-act="dc-co-files" data-c="${esc(c.name)}" style="margin-left:8px">${r.can_company ? "Add / manage files" : "Open files"}</button></h3>
			<style>${FILE_CSS}</style><div class="dc-cofiles" data-c="${esc(c.name)}">${fileListHtml(c.files || [], false, r.file_cats)}</div></div>`;
	});
	showView(h);
	q("#view").querySelectorAll(".dc-cofiles").forEach((wrap) => {
		const c = (r.companies || []).find((y) => y.name === wrap.dataset.c) || { files: [] };
		wrap.querySelectorAll("[data-dx=open]").forEach((a) => a.addEventListener("click", () => { const f = c.files.find((y) => y.name === a.dataset.f); if (f) fileOpen(f); }));
	});
}

async function viewDcAccess() {
	S.here = () => viewDcAccess();
	S.current = S.here;
	setMenu("dc");
	crumbs([["Data Centre", null], ["Who can see this", null]]);
	loading();
	let r;
	try { r = await call("dc_access_get", {}); } catch (e) { showView(`<div class="hint">Only the owner or Administrator can choose who sees the Data Centre.</div>`); return; }
	const LV = [["", "No access"], ["view", "View – see details and open files"], ["edit", "Edit – also add / change details, contacts and files"], ["full", "Full – also SBI's own documents"]];
	let h = `<h2 class="t">Who can see the Data Centre</h2>
		<div class="sub">You (the owner) and Administrator always see everything. Pick a level for each person who needs it; everyone else does not see the Data Centre menu at all.
			A file locked with a password still needs its password, whatever the level.</div>
		<div class="bar"><input id="dca-q" placeholder="Search a name" style="min-width:240px"><span style="flex:1"></span><button class="btn pri" data-act="dc-acc-save">Save</button></div>
		<div class="box"><table><thead><tr><th>Person</th><th>Login</th><th>Level</th></tr></thead><tbody>`;
	(r.users || []).forEach((u) => {
		h += `<tr class="dca-row" data-s="${esc(((u.full_name || "") + " " + u.name + " " + (u.designation || "")).toLowerCase())}"><td><b>${esc(u.full_name || u.name)}</b>${u.designation ? `<div class="muted">${esc(u.designation)}</div>` : ""}</td>
			<td class="muted">${esc(u.name)}</td>
			<td>${u.level === "owner" ? `<span class="pill green">Owner – everything</span>` : `<select class="dca-lv" data-u="${esc(u.name)}">${LV.map((l) => `<option value="${l[0]}" ${l[0] === (u.level || "") ? "selected" : ""}>${esc(l[1])}</option>`).join("")}</select>`}</td></tr>`;
	});
	h += `</tbody></table></div>`;
	showView(h);
	const s0 = q("#dca-q");
	if (s0) s0.addEventListener("input", () => { const t = s0.value.toLowerCase().trim(); R.querySelectorAll(".dca-row").forEach((tr) => tr.classList.toggle("hide", !!t && tr.dataset.s.indexOf(t) < 0)); });
}
async function dcAccessSave() {
	const data = {};
	R.querySelectorAll(".dca-lv").forEach((sel) => { if (sel.value) data[sel.dataset.u] = sel.value; });
	const r = await call("dc_access_save", { data: JSON.stringify(data) });
	frappe.show_alert({ message: __("Saved – {0} people have Data Centre access", [r.count || 0]), indicator: "green" }, 5);
}

async function viewParties(kind) {
	const who = kind === "purchase" ? "Suppliers" : "Customers", one = kind === "purchase" ? "supplier" : "customer";
	S.here = () => viewParties(kind);
	S.current = S.here;
	setMenu(kind === "purchase" ? "purchase" : "crm");
	crumbs([[who, null]]);
	S.ptQ = S.ptQ || {};
	const qv = S.ptQ[kind] || "", showOff = S.ptOff && S.ptOff[kind];
	loading();
	let r;
	try { r = await call("party_list", { kind: kind, q: qv, show_disabled: showOff ? 1 : 0 }); } catch (e) { showView(`<div class="hint">Could not load the ${one}s.</div>`); return; }
	const rows = r.rows || [];
	let h = `<h2 class="t">${who} <span class="muted">${rows.length}${rows.length >= 300 ? "+" : ""}</span></h2>
		<div class="bar"><input id="pt-q" value="${esc(qv)}" placeholder="Search name, GSTIN or mobile" style="min-width:280px">
			<button class="btn" data-act="pt-search" data-k="${kind}">Search</button>
			<label class="muted" style="margin:0 8px"><input type="checkbox" id="pt-off" data-act="pt-off" data-k="${kind}" ${showOff ? "checked" : ""}> show inactive</label>
			<span style="flex:1"></span><button class="btn pri" data-act="pt-new" data-k="${kind}">+ New ${one}</button></div>
		<div class="box"><table><thead><tr><th>Name</th><th>GSTIN</th><th>City</th><th>Mobile / e-mail</th><th class="r">Orders / bills</th><th></th></tr></thead><tbody>`;
	rows.forEach((x) => {
		h += `<tr${x.disabled ? ` style="opacity:.55"` : ""}><td><b>${esc(x.pname || x.name)}</b>${x.pname && x.pname !== x.name ? `<div class="muted">${esc(x.name)}</div>` : ""}${x.disabled ? ` <span class="pill">inactive</span>` : ""}</td>
			<td>${x.gstin ? esc(x.gstin) : `<span class="pill orange">no GSTIN</span>`}</td><td>${esc(x.city || "")}</td>
			<td>${esc(x.mobile || "")}${x.email ? `<div class="muted">${esc(x.email)}</div>` : ""}</td><td class="r">${x.docs || 0}</td>
			<td style="white-space:nowrap"><button class="btn sm" data-act="pt-edit" data-k="${kind}" data-p="${esc(x.name)}">Edit</button>
				${x.disabled ? `<button class="btn sm" data-act="pt-on" data-k="${kind}" data-p="${esc(x.name)}">Make active</button>`
					: `<button class="btn sm" data-act="pt-del" data-k="${kind}" data-p="${esc(x.name)}" data-n="${x.docs || 0}">${x.docs ? "Make inactive" : "Delete"}</button>`}</td></tr>`;
	});
	if (!rows.length) h += `<tr><td colspan="6" class="hint">No ${one} found${qv ? " for “" + esc(qv) + "”" : ""}.</td></tr>`;
	h += `</tbody></table></div>`;
	showView(h);
	const box = q("#pt-q");
	if (box) box.addEventListener("keydown", (e) => { if (e.key === "Enter") { S.ptQ[kind] = box.value.trim(); viewParties(kind); } });
}
async function partyRemove(kind, party, n) {
	const one = kind === "purchase" ? "supplier" : "customer";
	if (Number(n)) {
		frappe.confirm(__("{0} is used in {1} order(s) / bill(s), so it cannot be deleted. Make it inactive? It will no longer be offered for new entries; old entries keep it.", [party, n]), async () => {
			await call("party_delete", { kind: kind, party: party, mode: "disable" });
			frappe.show_alert({ message: __("{0} made inactive.", [party]), indicator: "orange" }, 5);
			viewParties(kind);
		});
		return;
	}
	frappe.confirm(__("Delete {0} {1}? Its address and contact are removed too. This cannot be undone.", [one, party]), async () => {
		const r = await call("party_delete", { kind: kind, party: party, mode: "delete" });
		if (r.used && r.used.length) {
			frappe.confirm(__("{0} is used in: {1}. It cannot be deleted. Make it inactive instead?", [party, r.used.join(", ")]), async () => {
				await call("party_delete", { kind: kind, party: party, mode: "disable" });
				viewParties(kind);
			});
			return;
		}
		frappe.show_alert({ message: __("{0} deleted.", [party]), indicator: "green" }, 5);
		viewParties(kind);
	});
}
async function pfFind(party) {
	const P = S.pf;
	if (!P) return;
	const qv = (val("#pf-q") || "").trim();
	if (!party && qv.length < 2) { q("#pf-res").innerHTML = ""; return; }
	const r = await call("party_find", { kind: P.kind, q: qv, party: party || "" });
	if (S.pf !== P) return;
	const who = P.kind === "purchase" ? "supplier" : "customer";
	const rows = r.rows || [];
	const gin = qv.toUpperCase().replace(/\s/g, "");
	const isGin = /^\d{2}[A-Z0-9]{13}$/.test(gin);
	if (rows.length === 1 || party) {
		P.party = rows[0] ? rows[0].name : party;
		P.projects = r.projects || [];
		const noG = rows[0] && !rows[0].gstin;
		const sim = r.similar || [];
		q("#pf-res").innerHTML = `<div class="hint ok">✔ <b>${esc(rows[0] ? rows[0].pname || rows[0].name : party)}</b>${rows[0] && rows[0].gstin ? " · GSTIN " + esc(rows[0].gstin) : " · no GSTIN"}
			<a data-act="pf-change">change</a></div>` + (noG ? `<div class="warn"><b>This ${who} has no GSTIN, so no GST will be added</b> to the ${esc(P.word)}.
			${sim.length ? `Did you mean ${sim.map((x) => `<a data-act="pf-pick" data-n="${esc(x.name)}"><b>${esc(x.pname || x.name)}</b> (GSTIN ${esc(x.gstin)})</a>`).join(" or ")}? Click it to use that one.`
				: `If the bill has GST, add the GSTIN first: Purchase → Suppliers → Edit.`}</div>` : "");
		pfProjects();
		return;
	}
	P.party = null;
	q("#pf-proj").classList.add("hide");
	q("#pf-res").innerHTML = (rows.length ? `<div class="muted small">Choose one:</div><div class="cards">${rows.map((x) => `<div class="card" data-act="pf-pick" data-n="${esc(x.name)}">
			<div class="n">${esc(x.pname || x.name)}</div><div class="c">${x.gstin ? esc(x.gstin) : `<span class="neg">no GSTIN – no GST</span>`}</div></div>`).join("")}</div>` : `<div class="hint">No ${who} found for “${esc(qv)}”.</div>`) +
		`<div class="bar"><button class="btn pri" data-act="pf-new">+ Add new ${who}${isGin ? " with GSTIN " + esc(gin) : qv ? " “" + esc(qv) + "”" : ""}</button></div>`;
}
async function pfNew() {
	const P = S.pf;
	const qv = (val("#pf-q") || "").trim(), gin = qv.toUpperCase().replace(/\s/g, "");
	const isGin = /^\d{2}[A-Z0-9]{13}$/.test(gin);
	partyDialog(P.kind, null, { party_name: isGin ? "" : qv, gstin: isGin ? gin : "" }, (made) => pfFind(made));
}
function pfProjects() {
	const P = S.pf;
	const box = q("#pf-proj");
	const list = P.projects || [];
	box.classList.remove("hide");
	box.innerHTML = `<div class="t"><span class="num">3</span> Project</div>
		<div class="opts"><label class="opt"><input type="radio" name="pf-p" value="__later" checked><b>I will add the project later</b><span>The ${esc(P.word)} opens now; fill the Project field when you know it${P.kind === "purchase" ? " – it is needed before Submit" : ""}</span></label></div>
		${list.length ? `<div class="muted small">Or choose a project of this ${P.kind === "purchase" ? "supplier" : "customer"}:</div>
			<div class="opts">${list.map((p, i) => `<label class="opt"><input type="radio" name="pf-p" value="${esc(p.name)}">
				<b>${esc(p.project_name || p.name)}</b><span>${esc(p.name)} · ${esc(p.status || "")}</span></label>`).join("")}`
			: `<div class="hint">No project yet with this ${P.kind === "purchase" ? "supplier" : "customer"}.</div><div class="opts">`}
		<label class="opt"><input type="radio" name="pf-p" value="__other"><b>Another project…</b><span>Choose from all projects</span></label>
		${P.kind === "purchase" ? "" : `<label class="opt"><input type="radio" name="pf-p" value="__none"><b>No project for this ${esc(P.word)}</b><span>Tick only if it does not belong to any project</span></label>`}</div>
		<div class="bar"><button class="btn pri big" data-act="pf-go">Next: ${esc(P.word)} details →</button></div>`;
}
function pfGo() {
	const P = S.pf;
	if (!P || !P.party) return;
	const sel = R.querySelector("input[name=pf-p]:checked");
	const v = sel ? sel.value : "";
	if (!v) { frappe.msgprint(__("Choose the project, or tick “No project”.")); return; }
	S.prefParty = { kind: P.kind, party: P.party, t: Date.now() };
	if (v === "__none") return P.noProject(P.party);
	if (v === "__later") {
		frappe.show_alert({ message: __("Project left empty – add it later in the Project field of this {0}.", [P.word]), indicator: "orange" }, 8);
		return P.noProject(P.party);
	}
	if (v === "__other") return pickProject("New " + P.word, "Pick the project.", P.back, (p) => P.withProject(p));
	const p = findProject(v);
	if (!p) { frappe.msgprint(__("This project is not in your list for {0}. Choose the company at the top first.", [S.company])); return; }
	return P.withProject(p);
}

function pickProject(title, sub, back, next) {
	crumbs(back.concat([["Pick a project", null]]));
	const list = projectsForCompany().slice().sort((a, b) => (a.status === "Open" ? 0 : 1) - (b.status === "Open" ? 0 : 1));
	showView(`<h2 class="t">${esc(title)}</h2><div class="sub">${esc(sub)}</div>
		<input class="search" id="psearch" placeholder="Search project or customer…" autocomplete="off">
		<div class="cards" id="pcards">${list.map((p) => `
			<div class="card ${p.status !== "Open" ? "done" : ""}" data-pick="${esc(p.name)}" data-s="${esc((p.name + " " + (p.project_name || "") + " " + (p.customer || "")).toLowerCase())}">
				<div class="n">${esc(pLabel(p))}</div>
				<div class="c">${esc(p.name)}${p.customer ? " · " + esc(p.customer) : ""}</div>
				${p.status !== "Open" ? `<div class="c"><span class="pill">${esc(p.status)}</span></div>` : ""}
			</div>`).join("") || `<div class="hint">No projects for this company.</div>`}</div>`);
	S.onPick = next;
	const s = q("#psearch");
	s.focus();
	s.addEventListener("input", () => {
		const t = s.value.toLowerCase().trim();
		R.querySelectorAll("#pcards .card").forEach((c) => c.classList.toggle("hide", !!t && c.dataset.s.indexOf(t) < 0));
	});
}

// ------------------------------------------------------------------ router
// each Lite ERP screen opened counts as a page visit (Route History) for the HR usage report
function trackView(key) {
	let label = key;
	MENUS.forEach((m) => m.items.forEach((it) => { if (it[0] === key) label = m.label + " › " + it[1]; }));
	if (key === "home") label = "Home";
	const route = "Lite ERP › " + label;
	const now = Date.now();
	if (S.lastTrack && S.lastTrack[0] === route && now - S.lastTrack[1] < 60000) return;
	S.lastTrack = [route, now];
	try {
		frappe.call({ method: "frappe.desk.doctype.route_history.route_history.deferred_insert",
			args: { routes: JSON.stringify([{ route: route, creation: frappe.datetime.now_datetime() }]) }, freeze: false }).catch(() => {});
	} catch (e) { /* tracking never blocks the page */ }
}
// remember the screen, so a browser refresh comes back to it (per browser tab)
function saveNav(n) { try { sessionStorage.setItem("sbi_lite_nav", JSON.stringify(n)); } catch (x) { /* ignore */ } S.navSavedAt = Date.now(); histPush(n); }
// every screen gets its own Back step: screens that do not save a place of their own are remembered by what they show
// (menu + breadcrumb); Back re-opens them, after a reload Back goes to the last saved place
function screenStep() {
	const sig = (S.menu || "") + "|" + (S.crumbs || []).map((c) => c[0]).join(" › ");
	const t = Date.now();
	const saved = (S.navSavedAt || 0) > (S.lastShowAt || 0);
	S.lastShowAt = t;
	if (sig === S.lastSig) return;
	S.lastSig = sig;
	if (saved || S.popping || typeof S.here !== "function") return;
	S.histFns = S.histFns || {};
	S.histSeq = (S.histSeq || 0) + 1;
	const id = "s" + t + "-" + S.histSeq;
	S.histFns[id] = S.here;
	histPush({ v: "fn", id: id, sig: sig, menu: S.menu || "", parent: readNav() });
}
// ---- browser Back / Forward stay inside Lite ERP
// every Lite ERP screen is one entry in the browser history; pages inside the form area do not add their own
// entries (their pushState is turned into replaceState), they report to Lite ERP instead.
function histPush(n) {
	if (S.popping || !n) return;
	try {
		const cur = history.state && history.state.lx;
		if (cur && JSON.stringify(cur) === JSON.stringify(n)) return;
		S.lastPush = Date.now();
		history.pushState(Object.assign({}, history.state || {}, { lx: n }), "", window.location.href);
	} catch (e) { /* ignore */ }
}
function frameHist(w) {
	try {
		if (!w || !w.history || w.__lx_hist) return;
		w.__lx_hist = 1;
		const rep = w.history.replaceState.bind(w.history);
		w.history.pushState = function (st, t, u) {
			rep(st, t, u);
			try { framePushed(u); } catch (e) { /* ignore */ }
		};
	} catch (e) { /* ignore */ }
}
function framePushed(u) {
	if (S.popping || !u) return;
	// the move that Lite ERP itself started a moment ago is already in the history
	if (S.lastPush && Date.now() - S.lastPush < 2500) return;
	let url;
	try { const x = new URL(u, window.location.origin); url = x.pathname + x.search; } catch (e) { return; }
	const n = { v: "furl", url: url, menu: S.menu || "", label: ((S.crumbs || []).slice(-1)[0] || [""])[0] || "" };
	try { sessionStorage.setItem("sbi_lite_nav", JSON.stringify(n)); } catch (x) { /* ignore */ }
	histPush(n);
}
function frameSrc(url) {
	const f = q("#frame");
	try {
		if (f.getAttribute("src") && f.contentWindow && f.contentWindow.location && f.contentWindow.location.href !== "about:blank") {
			f.contentWindow.location.replace(url);
			return;
		}
	} catch (e) { /* not reachable: set the address */ }
	f.setAttribute("src", url);
}
async function frameUrl(n) {
	if (n.menu) setMenu(n.menu);
	const seg = decodeURIComponent((n.url.split("?")[0].split("/").filter(Boolean)[1] || "")).replace(/-/g, " ");
	crumbs([[n.label || seg.replace(/\b\w/g, (c) => c.toUpperCase()), null]], openTabLink());
	showFrame();
	const w = frameReady();
	if (w && w.frappe && w.frappe.router) {
		w.history.replaceState(null, "", n.url);
		w.frappe.router.route();
		return w;
	}
	frameSrc(n.url);
	return frameWin();
}
// one listener only, even when the page block is drawn again
if (window.__lx_pop) window.removeEventListener("popstate", window.__lx_pop, true);
window.__lx_pop = (e) => {
	const n = e.state && e.state.lx;
	if (!n || !/\/(desk|app)\/lite-erp/.test(window.location.pathname)) return;
	// Lite ERP handles its own entries; the desk must not re-draw the page
	e.stopImmediatePropagation();
	S.popping = true;
	try { sessionStorage.setItem("sbi_lite_nav", JSON.stringify(n)); } catch (x) { /* ignore */ }
	clearTimeout(S.popT);
	S.popT = setTimeout(() => { S.popping = false; }, 6000);
	const done = () => { clearTimeout(S.popT); S.popT = setTimeout(() => { S.popping = false; }, 1500); };
	leaveGuard(() => Promise.resolve(n.v === "furl" ? frameUrl(n) : restoreNav(n)).then(done, done));
};
window.addEventListener("popstate", window.__lx_pop, true);
function readNav() { try { return JSON.parse(sessionStorage.getItem("sbi_lite_nav") || "null"); } catch (x) { return null; } }
async function restoreNav(n) {
	try {
		if (n.v === "order") return await viewOrderForm(findProject(n.p), n.kind);
		if (n.v === "orders") return await viewOrders(findProject(n.p), n.kind, n.mode);
		if (n.v === "po") return await viewPo(findProject(n.p));
		if (n.v === "msedit") return await viewMsEdit(findProject(n.p), n.o);
		if (n.v === "lead") return await viewLead(n.n || null);
		if (n.v === "po-tally") return await viewTallySend();
		if (n.v === "project") return await viewProject(n.name);
		if (n.v === "crm") return await viewCrm(n.project || "");
		if (n.v === "empmonth") return await viewEmpMonth(n.emp);
		if (n.v === "empform") return await viewEmpForm(n.name || "");
		if (n.v === "form") { if (n.menu) setMenu(n.menu); return await frameForm(n.dt, n.name); }
		if (n.v === "go" && n.key) return go(n.key, n.menu);
		if (n.v === "dc" && n.dt) return await dcDetail(n.dt, n.name, n.kind);
		if (n.v === "fn") {
			const f = (S.histFns || {})[n.id];
			if (f) { if (n.menu) setMenu(n.menu); return await f(); }
			if (n.parent) return await restoreNav(n.parent);
		}
		if (n.v === "furl" && n.url) return await frameUrl(n);
	} catch (x) { /* fall back to home */ }
	go("home", "home");
}
function go(key, menuId) {
	if (S.scope !== "all" && S.scope && key === "home") { key = S.homeKey || "me"; menuId = S.homeMenu || "me"; }
	if (key.indexOf("ext:") !== 0) saveNav({ v: "go", key: key, menu: menuId || S.menu || "" });
	helpClose();
	if (menuId) setMenu(menuId);
	const [kind, arg] = key.indexOf(":") > 0 ? [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)] : [key, ""];
	trackView(key);
	if (kind === "ext") { window.open(arg, "_blank"); return; }
	if (kind === "letter") return pickEmployee(arg.replace("SBI ", ""), (emp) => openLetter(arg, emp));
	if (kind === "new" && arg === "Lead") return viewLead(null);
	if (kind === "new") return frameNew(arg, { company: S.company });
	if (kind === "parties") return viewParties(arg === "sales" ? "sales" : "purchase");
	if (kind === "dc") return arg === "sbi" ? viewDcSbi() : arg === "access" ? viewDcAccess() : viewDc(arg || "clients");
	if (kind === "list") return frameList(arg, S.company && NO_COMPANY.indexOf(arg) < 0 ? { company: S.company } : {}, arg);
	if (kind === "report") {
		crumbs([[arg, null]], openTabLink());
		const ro = S.company ? { company: S.company } : {};
		if (S.fyr) { ro.fiscal_year = S.fy; ro.from_date = S.fyr[0]; ro.to_date = S.fyr[1]; ro.period_start_date = S.fyr[0]; ro.period_end_date = S.fyr[1]; }
		return frameGo(["query-report", arg], BASE + "/query-report/" + encodeURIComponent(arg), ro);
	}
	if (kind === "page" || kind === "route") {
		let lbl = arg;
		MENUS.forEach((mm) => mm.items.forEach((it) => { if (it[0] === key) lbl = it[1]; }));
		crumbs([[lbl, null]], openTabLink());
		return frameGo([arg], BASE + "/" + arg);
	}
	const V = {
		home: viewHome,
		help: () => viewHelp(),
		"hr-settings": () => viewHrSettings(),
		me: () => { S.mBack = 0; return viewMe(); },
		punch: () => { window.location.href = "/sbi_office"; },
		"me-att": viewMeAtt,
		"me-leave": viewMeLeave,
		"me-profile": viewMeProfile,
		"me-slips": viewMeSlips,
		"me-pw": () => viewChangePw(false),
		"hr-dash": viewHrDash,
		crm: () => viewCrm(),
		"crm-make": crmMakeFrom,
		"hr-emps": viewHrDash,
		"hr-req": () => viewReqs(),
		boq: () => pickProject("Project BOQ", "Pick the project for the BOQ.", [["Project BOQ", () => go("boq", "projects")]], (p) => viewBoqStages(p)),
		bank: () => bankGo("check"),
		"bank-upload": () => bankGo("upload"),
		"bank-accounts": () => viewBankAccounts("overview"),
		"bank-acc-new": () => viewBankAccForm(null),
		"project-new": () => viewProjectNew(),
		"site-req": () => viewSiteRequests(),
		"bank-noinv": viewBankNoInv,
		hr: () => viewHr(),
		projects: viewProjects,
		sites: viewSites,
		"cash-position": viewCashPosition,
		gst: viewGst,
		"cash-tally": viewTally,
		sales: () => pickProject("Bill a milestone", "Pick the project to bill.", [["Sales", () => go("sales", "sales")]], (p) => viewOrders(p, "sales", "ms")),
		"sales-nonms": () => pickProject("Non-MS bill", "Pick the project.", [["Sales", () => go("sales-nonms", "sales")]], (p) => viewOrders(p, "sales", "nonms")),
		"so-new": () => partyFirst("sales", "sales order", [["Sales", () => go("sales", "sales")]],
			(p) => viewOrderForm(p, "sales"), (party) => frameNew("Sales Order", { company: S.company, customer: party }, null, [["Sales", () => go("sales", "sales")]])),
		"po-bill": () => pickProject("Purchase orders", "Pick the project.", [["Purchase", () => go("po-bill", "purchase")]], (p) => viewPo(p)),
		"po-nonms": () => pickProject("Purchase orders", "Pick the project.", [["Purchase", () => go("po-bill", "purchase")]], (p) => viewPo(p)),
		"po-tally": () => viewTallySend(),
		"po-new": () => partyFirst("purchase", "purchase order", [["Purchase", () => go("po-bill", "purchase")]],
			(p) => viewOrderForm(p, "purchase"), (party) => frameNew("Purchase Order", { company: S.company, supplier: party }, null, [["Purchase", () => go("po-bill", "purchase")]])),
		"sales-direct": () => partyFirst("sales", "invoice", [["Sales", () => go("sales", "sales")]],
			(p) => directSales(p), (party) => frameNew("Sales Invoice", { company: S.company, customer: party, sbi_direct_invoice: 1 }, null, [["Sales", () => go("sales", "sales")]])),
		receive: () => frameNew("Payment Entry", { payment_type: "Receive", company: S.company }, null, [["Sales", () => go("sales", "sales")]]),
		purchase: () => pickProject("Purchase Invoice", "Pick the project you are buying for.", [["Purchase", () => go("purchase", "purchase")]], (p) => viewStages(p, false)),
		"purchase-direct": () => partyFirst("purchase", "purchase bill", [["Purchase", () => go("purchase", "purchase")]],
			(p) => viewStages(p, true), (party) => frameNew("Purchase Invoice", { company: S.company, supplier: party }, null, [["Purchase", () => go("purchase", "purchase")]])),
		pay: () => frameNew("Payment Entry", { payment_type: "Pay", company: S.company }, null, [["Purchase", () => go("purchase", "purchase")]]),
		"cash-give": () => pickProject("Give cash to site", "Pick the site.", [["Cash Flow", () => go("cash-give", "cash")]], (p) => viewCash(p, "give")),
		"cash-expense": () => pickProject("Site expense", "Pick the site.", [["Cash Flow", () => go("cash-give", "cash")]], (p) => viewCash(p, "expense")),
	};
	S.current = () => go(key, menuId);
	return (V[kind] || viewHome)();
}

// ------------------------------------------------------------------ SALES + PURCHASE: orders with MS lines, milestone bills, non-MS bills
const KD = {
	sales: { title: "Sales", menu: "sales", order: "Sales Order", inv: "Sales Invoice", party: "Customer", who: "customer",
		msKey: "sales", nonKey: "sales-nonms", newKey: "so-new", word: "sales order", bill: "invoice" },
	purchase: { title: "Purchase", menu: "purchase", order: "Purchase Order", inv: "Purchase Invoice", party: "Supplier", who: "supplier",
		msKey: "po-bill", nonKey: "po-nonms", newKey: "po-new", word: "purchase order", bill: "purchase bill" },
};
const UOM_LABEL = { "Square Foot": "sq.ft", "Square Meter": "sq.m", "Running Meter": "rmt", "Cubic Meter": "cu.m", "Lump Sum": "LS", "Sq Feet": "sq.ft (Sq Feet)", "Sqm": "sq.m (Sqm)" };
function ordersBack(p, kind, mode) {
	const k = KD[kind];
	return [[k.title, () => go(mode === "nonms" ? k.nonKey : k.msKey, k.menu)], [pLabel(p), () => viewOrders(p, kind, mode || "ms")]];
}
// old name kept for the other screens that link back to billing
function salesBack(p) { return ordersBack(p, "sales", "ms"); }
function viewMilestones(p) { return viewOrders(p, "sales", "ms"); }

function directSales(p) {
	setMenu("sales");
	return frameNew("Sales Invoice", { company: p.company || S.company, project: p.name, sbi_direct_invoice: 1, customer: prefParty("sales") }, null, ordersBack(p, "sales", "ms"));
}

async function viewOrders(p, kind, mode) {
	if (kind === "purchase") return viewPo(p);
	const k = KD[kind];
	S.here = () => viewOrders(p, kind, mode);
	saveNav({ v: "orders", p: p.name, kind: kind, mode: mode });
	setMenu(k.menu);
	crumbs([[k.title, () => go(mode === "nonms" ? k.nonKey : k.msKey, k.menu)], [pLabel(p), null]]);
	loading();
	const d = await call("orders", { kind: kind, project: p.name });
	const orders = d.orders || [];
	let h = `<h2 class="t">${esc(pLabel(p))}</h2>
		<div class="sub">${mode === "nonms" ? `Lines with <b>MS = No</b> are not part of any milestone. Bill them here whenever the work is done.`
			: `Lines with <b>MS = Yes</b> are billed by milestone. Click a milestone card to make its ${k.bill}.`}</div>
		<div class="bar"><div class="seg">
			<a class="${mode !== "nonms" ? "on" : ""}" data-act="o-mode" data-kind="${kind}" data-mode="ms" data-p="${esc(p.name)}">Milestone (MS) bills</a>
			<a class="${mode === "nonms" ? "on" : ""}" data-act="o-mode" data-kind="${kind}" data-mode="nonms" data-p="${esc(p.name)}">Non-MS bills</a></div>
			${kind === "sales" && orders.length ? "" : `<button class="btn" data-act="o-new" data-kind="${kind}" data-p="${esc(p.name)}">＋ New ${k.word}</button>`}</div>`;
	if (!orders.length) {
		h += `<div class="box msempty"><div class="ico">🧾</div><h3>This project has no ${k.word} yet</h3>
			<div class="muted">Make the ${k.word} once: one line per item with area, unit, cost per unit, and <b>MS</b> Yes / No.<br>
			MS = Yes lines are billed by milestones. MS = No lines are billed separately as non-MS bills.</div>
			<div class="bar c"><button class="btn pri big" data-act="o-new" data-kind="${kind}" data-p="${esc(p.name)}">＋ Create ${k.word}</button>
			${kind === "sales" ? `<button class="btn" data-act="direct-si" data-p="${esc(p.name)}">Make a direct invoice instead</button>`
				: `<button class="btn" data-act="p-buy" data-p="${esc(p.name)}">Purchase from BOQ instead</button>`}</div></div>`;
	}
	orders.forEach((o) => {
		const head = `<h3>${esc(o.name)} <span class="muted">${esc(o.party)} · ${money(o.grand_total)} with GST · ${o.ms_count ? `milestones billed <b>${o.ms_billed} of ${o.ms_count}</b> · ` : ""}invoiced ${Math.round(o.per_billed || 0)}%</span>
			<a class="muted" data-act="open" data-dt="${k.order}" data-name="${esc(o.name)}">open order</a>
			<a class="hpill" data-act="o-docs" data-dt="${k.order}" data-name="${esc(o.name)}" title="Customer PO, quotation, drawings, other files">📎 Documents${o.doc_count ? ` <span class="dn">(${o.doc_count})</span>` : ""}</a>
			${kind === "sales" && o.ms_net ? `<a class="hpill" data-act="o-msedit" data-o="${esc(o.name)}" data-p="${esc(p.name)}" title="Change stages and %, or split them by building">✎ Edit milestones</a>` : ""}
			${o.ms_pending ? `<a class="hpill pend" data-act="o-msedit" data-o="${esc(o.name)}" data-p="${esc(p.name)}" title="Milestones saved as pending – not applied yet">⏳ Milestones pending</a>` : ""}</h3>
			<div class="chips"><span class="chip ms">MS work ${money(o.ms_net)}</span><span class="chip non">Non-MS ${money(o.non_net)}</span></div>`;
		if (o.docstatus === 0) {
			h += `<div class="box mswait"><div class="ico">⏳</div><div><b>${esc(o.name)} is waiting for your “Submit”.</b>
				<div class="muted">${esc(o.party)} · ${money(o.grand_total)} · ${o.lines.length} line(s). Open it, check it, then click <b>Submit</b>. Billing starts after that.</div></div>
				<button class="btn pri" data-act="open" data-dt="${k.order}" data-name="${esc(o.name)}">Open and submit</button>
				<button class="btn" data-act="o-docs" data-dt="${k.order}" data-name="${esc(o.name)}">📎 Documents${o.doc_count ? " (" + o.doc_count + ")" : ""}</button></div>`;
			return;
		}
		h += `<div class="box">${head}`;
		if (mode === "nonms") {
			const non = o.lines.filter((l) => Number(l.ms) === 0);
			if (!non.length) { h += `<div class="hint">No MS = No lines in this order. Everything is billed by milestone.</div></div>`; return; }
			let pend = 0;
			h += `<table><thead><tr><th>Sl</th><th>Description</th><th class="r">Area / Qty</th><th>Unit</th><th class="r">Cost / unit</th><th class="r">Total</th><th class="r">Billed</th><th class="r">To bill</th></tr></thead><tbody>`;
			non.forEach((l) => {
				const left = Math.max(0, (l.amount || 0) - (l.billed || 0));
				pend += left;
				h += `<tr><td>${esc(l.sl || l.idx)}</td><td>${esc(l.description)}</td><td class="r">${Number(l.qty)}</td><td>${esc(UOM_LABEL[l.uom] || l.uom)}</td>
					<td class="r">${money(l.rate)}</td><td class="r">${money(l.amount)}</td><td class="r">${money(l.billed)}</td><td class="r"><b>${money(left)}</b></td></tr>`;
			});
			h += `</tbody></table><div class="bar">`;
			const dr = (o.nonms_invoices || []).filter((x) => x.docstatus === 0);
			if (dr.length) h += `<button class="btn pri" data-act="open" data-dt="${k.inv}" data-name="${esc(dr[0].name)}">Open draft non-MS bill ${esc(dr[0].name)}</button>`;
			else if (pend > 0.5) h += `<button class="btn pri" data-act="o-nonms" data-kind="${kind}" data-o="${esc(o.name)}" data-p="${esc(p.name)}">Make non-MS ${k.bill} (${money(pend)} before GST)</button>`;
			else h += `<span class="pill green">All non-MS lines billed</span>`;
			(o.nonms_invoices || []).filter((x) => x.docstatus === 1).forEach((x) => { h += ` <a class="pill" data-act="open" data-dt="${k.inv}" data-name="${esc(x.name)}">${esc(x.name)}</a>`; });
			h += `</div><div class="muted small">The bill opens with what is left. You can lower the quantity if only part of the work is done.</div></div>`;
			return;
		}
		const terms = (o.terms || []).filter((t) => !t.non_ms);
		if (!o.ms_net) { h += `<div class="hint">No MS = Yes lines in this order. Use “Non-MS bills”.</div></div>`; return; }
		if (!terms.length) { h += `<div class="warn">This order has no milestones (payment terms). Make a new ${k.word} from Lite ERP, or add a Payment Terms Template to it.</div></div>`; return; }
		const openTerms = terms.filter((t) => !t.invoice && !t.draft_invoice);
		(o.unlinked || []).forEach((x) => {
			h += `<div class="warn">${Number(x.docstatus) === 1 ? "Invoice" : "Draft invoice"} <a data-act="open" data-dt="${k.inv}" data-name="${esc(x.name)}">${esc(x.name)}</a>
				(${money(x.net)} before GST, ${dt(x.posting_date)}) was made from this order without a milestone, so the milestones below do not show it.
				${openTerms.length ? `Which milestone is it for? <select class="ml-row">${openTerms.map((t) => `<option value="${esc(t.row_name)}">${t.idx}. ${esc(t.stage || t.payment_term || t.description)} – ${money(t.amount)}</option>`).join("")}</select>
				<button class="btn sm pri" data-act="ms-link" data-kind="${kind}" data-o="${esc(o.name)}" data-i="${esc(x.name)}" data-p="${esc(p.name)}">Link</button>` : ""}</div>`;
		});
		// milestones grouped by building when the order was made "by building"
		const groups = [];
		terms.forEach((t) => {
			const g = groups.find((x) => x.name === (t.building || ""));
			if (g) g.terms.push(t); else groups.push({ name: t.building || "", budget: t.building_budget, terms: [t] });
		});
		groups.forEach((g) => {
			if (g.name) {
				const nb = g.terms.filter((t) => t.invoice).length;
				const billed = g.terms.filter((t) => t.invoice).reduce((a, t) => a + Number(t.amount || 0), 0);
				h += `<div class="bldh"><b>🏢 ${esc(g.name)}</b> <span class="muted">budget ${money(g.budget || g.terms.reduce((a, t) => a + Number(t.amount || 0), 0))} · stages billed ${nb} of ${g.terms.length} · billed ${money(billed)}</span></div>`;
			}
		h += `<div class="cards">`;
		g.terms.forEach((t) => {
			if (t.stage === MS_PENDING && !t.invoice && !t.draft_invoice) {
				h += `<div class="card ms ms-pend" data-act="o-msedit" data-o="${esc(o.name)}" data-p="${esc(p.name)}"><div class="n">⏳ Milestones pending</div>
					<div class="c">The stages are not finished yet. Click to add them.</div><div class="f"><b>${money(t.amount)}</b><span>before GST</span></div></div>`;
				return;
			}
			const inv = t.invoice || t.draft_invoice;
			const state = t.invoice ? `<span class="pill green">Billed</span>` : t.draft_invoice ? `<span class="pill orange">Draft bill</span>` : `<span class="pill blue">Ready to bill</span>`;
			h += `<div class="card ms ${t.invoice ? "done ms-done" : t.draft_invoice ? "ms-draft" : "ms-ready"}" data-act="${inv ? "open" : "o-bill"}" data-dt="${k.inv}" data-name="${esc(inv || "")}"
					data-kind="${kind}" data-o="${esc(o.name)}" data-row="${esc(t.row_name)}" data-p="${esc(p.name)}">
				<div class="n">${g.name ? g.terms.indexOf(t) + 1 : t.idx}. ${esc(t.stage || t.payment_term || t.description)}</div>
				<div class="c">${g.name ? Math.round(Number(t.building_pct) * 100) / 100 + "% of the building" : t.pct + "% of MS work"}</div>
				${msOwnDesc(t) ? `<div class="c muted">${esc(msOwnDesc(t))}</div>` : ""}
				<div class="f"><b>${money(t.amount)}</b><span>before GST</span></div>
				<div class="f">${state}<span>${inv ? esc(inv) : "click to create"}</span></div>
				${t.received ? `<div class="c">received ${money(t.received)}</div>` : ""}
				${!inv && kind === "sales" ? `<label class="mspk" title="Pick several stages to bill them in one invoice"><input type="checkbox" class="ms-pick" data-o="${esc(o.name)}" data-row="${esc(t.row_name)}" data-amt="${Number(t.amount || 0)}" data-p="${esc(p.name)}"> pick</label>` : ""}
				${t.draft_invoice && !t.invoice && kind === "sales" ? `<a class="msredo" data-act="ms-redo" data-o="${esc(o.name)}" data-name="${esc(t.draft_invoice)}" data-p="${esc(p.name)}" title="Make this draft again with only its own stage, building and description">↻ Rebuild draft</a>` : ""}
			</div>`;
		});
		h += `</div>`;
		});
		h += `</div>`;
	});
	if (kind === "sales" && orders.length) h += `<div class="bar"><button class="btn" data-act="direct-si" data-p="${esc(p.name)}">+ Direct invoice for this project</button></div>`;
	if ((d.invoices || []).length) {
		h += `<div class="box"><h3>${k.inv}s of this project</h3><table><thead><tr><th>Bill</th><th>Date</th><th>${k.party}</th><th>Milestone</th>
			<th class="r">Amount</th><th class="r">Outstanding</th><th>Status</th></tr></thead><tbody>`;
		d.invoices.forEach((i) => {
			h += `<tr class="click" data-act="open" data-dt="${k.inv}" data-name="${esc(i.name)}"><td>${esc(i.name)}</td><td>${dt(i.posting_date)}</td><td>${esc(i.party)}</td>
				<td>${esc(i.stage)}</td><td class="r">${money(i.grand_total)}</td><td class="r">${money(i.outstanding_amount)}</td><td>${statusPill(i.status, i.docstatus)}</td></tr>`;
		});
		h += `</tbody></table></div>`;
	}
	showView(h);
}

// the description the user typed for a stage (Lite ERP adds "30% of the building" / "% of milestone work" in front)
function msOwnDesc(t) {
	const d = t.description || "";
	let i = d.indexOf("of the building) - ");
	if (i > 0) return d.slice(i + 19);
	i = d.indexOf("% of milestone work - ");
	if (i > 0) { const rest = d.slice(i + 22), nm = t.stage || ""; return nm && rest.indexOf(nm + " - ") === 0 ? rest.slice(nm.length + 3) : ""; }
	return "";
}
// several stages picked: one invoice for all of them
function msPickBar() {
	const picks = [...R.querySelectorAll(".ms-pick:checked")];
	let bar = q("#ms-selbar");
	if (!picks.length) { if (bar) bar.remove(); return; }
	if (!bar) { bar = document.createElement("div"); bar.id = "ms-selbar"; q("#view").appendChild(bar); }
	const tot = picks.reduce((a, x) => a + Number(x.dataset.amt || 0), 0);
	bar.innerHTML = `<b>${picks.length} stage(s) picked</b> · ${money(tot)} before GST · ${esc(picks[0].dataset.o)}
		<button class="btn pri" data-act="ms-bill-picked">Make one invoice</button><button class="btn" data-act="ms-pick-clear">Clear</button>`;
}
async function msBillPicked() {
	const picks = [...R.querySelectorAll(".ms-pick:checked")];
	if (!picks.length) return;
	const o = picks[0].dataset.o, pn = picks[0].dataset.p, p = findProject(pn);
	frappe.dom.freeze(__("Making the bill…"));
	try {
		const r = await call("ms_bill", { kind: "sales", order: o, rows: JSON.stringify(picks.map((x) => x.dataset.row)), project: pn });
		frappe.dom.unfreeze();
		frappe.show_alert({ message: __("{0} made for {1} stage(s)", [r.name, picks.length]), indicator: "green" }, 6);
		frameForm(r.doctype, r.name, ordersBack(p, "sales", "ms"));
	} catch (e) { frappe.dom.unfreeze(); }
}
async function msRedo(el) {
	const p = findProject(el.dataset.p);
	if (!(await askP(__("Make draft {0} again? Its lines are replaced: only its own stage(s) – building, stage and description – with the amount of that stage.", [esc(el.dataset.name)])))) return;
	frappe.dom.freeze(__("Making the bill again…"));
	try {
		const r = await call("ms_bill", { kind: "sales", order: el.dataset.o, redo: el.dataset.name, project: el.dataset.p || "" });
		frappe.dom.unfreeze();
		frappe.show_alert({ message: __("{0} made again", [r.name]), indicator: "green" }, 5);
		frameForm(r.doctype, r.name, ordersBack(p, "sales", "ms"));
	} catch (e) { frappe.dom.unfreeze(); }
}
async function orderBill(el, act) {
	const p = findProject(el.dataset.p);
	const kind = el.dataset.kind;
	frappe.dom.freeze(__("Making the bill…"));
	try {
		const r = await call(act, { kind: kind, order: el.dataset.o, row: el.dataset.row || "", project: el.dataset.p || "" });
		frappe.dom.unfreeze();
		if (r.existing) frappe.show_alert({ message: __("A bill was already started: {0}", [r.name]), indicator: "orange" }, 5);
		frameForm(r.doctype, r.name, ordersBack(p, kind, act === "nonms_bill" ? "nonms" : "ms"));
	} catch (e) { frappe.dom.unfreeze(); }
}

// ------------------------------------------------------------------ PURCHASE: order → invoice → payment / journal entry → Tally
function tallyPill(x, T) {
	if (!T || !T.on) return "";
	if (Number(x.from_tally)) return `<span class="pill" title="This entry came from Tally">from Tally</span>`;
	const s = x.tally_status || "";
	if (s === "Synced") return `<span class="pill green" title="${esc(x.tally_on ? "Sent " + x.tally_on : "")}">In Tally ✓</span>`;
	if (s === "Send") return `<span class="pill blue" title="Goes to Tally on the connector's next run">Waiting for Tally</span>`;
	if (s === "Retry") return `<span class="pill orange">Will retry</span>`;
	if (s === "Failed") return `<a class="pill red" data-act="tl-err" data-e="${esc(x.tally_error || "")}" title="${esc(x.tally_error || "")}">Tally failed – why?</a>`;
	if (s === "Skip") return `<span class="pill">Not for Tally</span>`;
	if (Number(x.docstatus) !== 1) return "";
	return T.direction && T.direction !== "Tally to ERPNext only" ? `<span class="pill blue">Waiting for Tally</span>` : `<span class="pill">Not in Tally</span>`;
}
function tallyCanSend(x, T) {
	return T && T.on && Number(x.docstatus) === 1 && !Number(x.from_tally) && ["Synced", "Send", "Skip"].indexOf(x.tally_status || "") < 0;
}
function tallyStrip(T) {
	if (!T || !T.on) return "";
	const seen = T.minutes === null || T.minutes === undefined ? "never" : T.minutes < 2 ? "just now" : T.minutes < 120 ? T.minutes + " min ago" : T.minutes < 2880 ? Math.round(T.minutes / 60) + " h ago" : Math.round(T.minutes / 1440) + " days ago";
	return `<div class="tstrip ${T.online ? "ok" : "off"}"><b>Tally</b> ${T.tally_company ? "· company <b>" + esc(T.tally_company) + "</b>" : `· <span class="warn-t">this company is not linked to a Tally company in Tally Settings</span>`}
		· connector ${T.online ? `<span class="pill green">online</span>` : `<span class="pill red">offline</span>`} <span class="muted">(last seen ${esc(seen)})</span>
		${T.online ? "" : `<div class="muted small">Vouchers you send wait here and go to Tally when TallyPrime and the Tally agent are running on the Tally PC.${T.error ? " Last message: " + esc(T.error.slice(0, 160)) : ""}</div>`}
		${T.send_ready ? "" : `<div class="warn-t small">Send to Tally needs the Lite ERP update to finish (run it once more).</div>`}</div>`;
}
function poDocRow(kind, x, T, cls, label, amount, extra) {
	const dtn = { pay: "Payment Entry", jv: "Journal Entry" }[kind];
	return `<tr class="${cls}"><td>${label} <a data-act="open" data-dt="${dtn}" data-name="${esc(x.name)}">${esc(x.name)}</a></td><td>${dt(x.posting_date)}</td>
		<td colspan="2" class="muted">${esc(extra || "")}</td><td class="r">${money(amount)}</td><td>${Number(x.docstatus) === 0 ? `<span class="pill orange">Draft</span>` : ""}</td>
		<td>${tallyPill(x, T)}</td><td class="acts">${Number(x.docstatus) === 0 ? `<button class="btn sm" data-act="open" data-dt="${dtn}" data-name="${esc(x.name)}">Open and submit</button>` : ""}
		${tallyCanSend(x, T) && S.po.d.can_pay ? `<button class="btn sm" data-act="tl-send" data-docs="${esc(JSON.stringify([[dtn, x.name]]))}">Send to Tally</button>` : ""}</td></tr>`;
}
function poBills(bills, T) {
	if (!bills.length) return "";
	const canPay = S.po.d.can_pay;
	let h = `<table class="pobills"><thead><tr><th>Invoice</th><th>Date</th><th>Supplier bill</th><th>Status</th><th class="r">Amount</th><th class="r">To pay</th><th>Tally</th><th></th></tr></thead><tbody>`;
	bills.forEach((b) => {
		const all = [["Purchase Invoice", b.name]];
		const sub = Number(b.docstatus) === 1;
		h += `<tr class="pib"><td><b><a data-act="open" data-dt="Purchase Invoice" data-name="${esc(b.name)}">${esc(b.name)}</a></b></td><td>${dt(b.posting_date)}</td>
			<td>${esc(b.bill_no)}${b.bill_date ? ` <span class="muted">${dt(b.bill_date)}</span>` : ""}</td><td>${statusPill(b.status, b.docstatus)}${Number(b.rcm) ? ` <span class="pill orange" title="Reverse charge">RCM</span>` : ""}</td>
			<td class="r">${money(b.grand_total)}</td><td class="r">${sub ? money(b.outstanding_amount) : "–"}</td><td>${tallyPill(b, T)}</td>
			<td class="acts">${!sub ? `<button class="btn sm pri" data-act="open" data-dt="Purchase Invoice" data-name="${esc(b.name)}">Open and submit</button>` : ""}
			${sub && canPay && Number(b.outstanding_amount) > 0.5 ? `<button class="btn sm pri" data-act="pi-pay" data-i="${esc(b.name)}">💳 Pay</button>` : ""}
			${sub && canPay ? `<button class="btn sm" data-act="pi-jv" data-i="${esc(b.name)}">Journal entry</button>` : ""}
			${tallyCanSend(b, T) && canPay ? `<button class="btn sm" data-act="tl-send" data-docs="${esc(JSON.stringify([["Purchase Invoice", b.name]]))}">Send to Tally</button>` : ""}</td></tr>`;
		(b.payments || []).forEach((x) => { h += poDocRow("pay", x, T, "pich", "↳ Payment", x.amount, [x.account, x.reference_no].filter(Boolean).join(" · ")); if (tallyCanSend(x, T)) all.push(["Payment Entry", x.name]); });
		(b.journals || []).forEach((x) => { h += poDocRow("jv", x, T, "pich", "↳ Journal", x.amount, (x.remark || "").slice(0, 80)); if (tallyCanSend(x, T)) all.push(["Journal Entry", x.name]); });
		if (canPay && T.on && all.length > 1 && (tallyCanSend(b, T) || all.length > 1)) {
			const list = all.filter((p, i) => i > 0 || tallyCanSend(b, T));
			if (list.length > 1) h += `<tr class="pich"><td colspan="8" class="r"><button class="btn sm" data-act="tl-send" data-docs="${esc(JSON.stringify(list))}">Send invoice + payments + journals to Tally (${list.length})</button></td></tr>`;
		}
	});
	return h + `</tbody></table>`;
}
async function viewPo(p, open) {
	S.here = () => viewPo(p);
	saveNav({ v: "po", p: p.name });
	setMenu("purchase");
	crumbs([["Purchase", () => go("po-bill", "purchase")], [pLabel(p), null]]);
	loading();
	const d = await call("po_board", { project: p.name });
	S.po = { p: p, d: d };
	const T = d.tally || {};
	const orders = d.orders || [];
	let h = `<h2 class="t">${esc(pLabel(p))} · purchase</h2>
		<div class="sub">Make the supplier's invoice from the purchase order. Then pay it or make a journal entry (TDS, deduction…), and send them to Tally.</div>
		<div class="bar"><button class="btn pri" data-act="o-new" data-kind="purchase" data-p="${esc(p.name)}">＋ New purchase order</button>
			<button class="btn" data-act="p-buy" data-p="${esc(p.name)}">Purchase from BOQ</button>
			<button class="btn" data-act="po-direct" data-p="${esc(p.name)}">Direct purchase bill</button>
			${d.can_pay && T.on ? `<button class="btn" data-go="po-tally" data-m="purchase">Send to Tally…</button>` : ""}</div>
		${tallyStrip(T)}`;
	if (!orders.length) h += `<div class="box msempty"><div class="ico">🧾</div><h3>This project has no purchase order yet</h3>
		<div class="muted">Make the purchase order once: one line per item with area / quantity, unit and cost per unit. Then make the supplier's invoice from it.</div>
		<div class="bar c"><button class="btn pri big" data-act="o-new" data-kind="purchase" data-p="${esc(p.name)}">＋ Create purchase order</button></div></div>`;
	orders.forEach((o) => {
		if (Number(o.docstatus) === 0) {
			h += `<div class="box mswait"><div class="ico">⏳</div><div><b>${esc(o.name)} is waiting for your “Submit”.</b>
				<div class="muted">${esc(o.party || "")} · ${money(o.grand_total)} · ${o.lines.length} line(s). Open it, check it, then click <b>Submit</b>. Invoices can be made after that.</div></div>
				<button class="btn pri" data-act="open" data-dt="Purchase Order" data-name="${esc(o.name)}">Open and submit</button></div>`;
			return;
		}
		const left = o.lines.reduce((a, l) => a + Number(l.left_qty || 0) * Number(l.rate || 0), 0);
		h += `<div class="box po" id="po-${esc(o.name)}"><h3>${esc(o.name)}${Number(o.rcm) ? ` <span class="pill orange" title="Reverse charge: we pay the GST">RCM</span>` : ""} <span class="muted">${esc(o.party)} · ${money(o.grand_total)} ${Number(o.rcm) ? "(GST paid by us under RCM)" : "with GST"} · billed ${Math.round(o.per_billed || 0)}%</span>
			<a class="muted" data-act="open" data-dt="Purchase Order" data-name="${esc(o.name)}">open order</a></h3>
			<table><thead><tr><th>Sl</th><th>Description</th><th class="r">Area / Qty</th><th>Unit</th><th class="r">Cost / unit</th><th class="r">Total</th><th class="r">Billed qty</th><th class="r">Left to bill</th></tr></thead><tbody>
			${o.lines.map((l) => `<tr><td>${esc(l.sl || l.idx)}</td><td>${esc(l.description)}</td><td class="r">${num(l.qty)}</td><td>${esc(UOM_LABEL[l.uom] || l.uom)}</td>
				<td class="r">${money(l.rate)}</td><td class="r">${money(l.amount)}</td><td class="r">${num(l.billed_qty)}</td><td class="r"><b>${num(l.left_qty)}</b></td></tr>`).join("")}</tbody></table>
			<div class="bar">${left > 0.5 ? `<button class="btn pri" data-act="poi-open" data-o="${esc(o.name)}">🧾 Create invoice from this order (${money(left)} left before GST)</button>`
				: `<span class="pill green">Fully billed</span>`}</div>
			<div class="poi fm hide" id="poi-${esc(o.name)}"></div>
			${poBills(o.invoices || [], T)}</div>`;
	});
	if ((d.other || []).length) h += `<div class="box"><h3>Other purchase bills of this project <span class="muted">(not from a purchase order)</span></h3>${poBills(d.other, T)}</div>`;
	showView(h);
	if (open) poInvForm(open);
}
function poInvForm(oname) {
	const o = (S.po.d.orders || []).find((x) => x.name === oname);
	const box = q("#poi-" + CSS.escape(oname));
	if (!o || !box) return;
	if (!box.classList.contains("hide")) { box.classList.add("hide"); return; }
	const today = S.po.d.today || frappe.datetime.get_today();
	box.classList.remove("hide");
	box.innerHTML = `<div class="t">Supplier's invoice for ${esc(o.name)}</div>
		<div class="g g4"><label>Supplier invoice no. *<input id="pi-billno" placeholder="as printed on the bill"></label>
			<label>Supplier invoice date *<input id="pi-billdate" type="date" max="${today}" value="${today}"></label>
			<label>Posting date<input id="pi-post" type="date" value="${today}"></label><div></div></div>
		<table class="olt"><thead><tr><th>Sl</th><th>Description</th><th class="r">Left to bill</th><th class="r">Bill now</th><th>Unit</th><th class="r">Cost / unit</th><th class="r">Amount</th></tr></thead><tbody>
		${o.lines.filter((l) => Number(l.left_qty) > 0).map((l) => `<tr data-row="${esc(l.name)}" data-rate="${Number(l.rate)}"><td>${esc(l.sl || l.idx)}</td><td>${esc(l.description)}</td>
			<td class="r">${num(l.left_qty)}</td><td class="r"><input class="ol-in q pi-q" type="number" min="0" max="${Number(l.left_qty)}" step="any" value="${Number(l.left_qty)}"></td>
			<td>${esc(UOM_LABEL[l.uom] || l.uom)}</td><td class="r">${money(l.rate)}</td><td class="r pi-a"></td></tr>`).join("")}</tbody></table>
		<div class="bar"><span class="otot" id="pi-tot"></span></div>
		<div class="muted small">Lower “Bill now” if the supplier billed only part of the work. GST is added as in the order.</div>
		<div class="bar"><button class="btn pri" data-act="poi-save" data-o="${esc(o.name)}" data-submit="1">Save and submit invoice</button>
			<button class="btn" data-act="poi-save" data-o="${esc(o.name)}" data-submit="0">Save as draft</button>
			<button class="btn ghost" data-act="poi-open" data-o="${esc(o.name)}">Cancel</button></div>`;
	poInvTotals(box);
	q("#pi-billno").focus();
}
function poInvTotals(box) {
	let t = 0;
	box.querySelectorAll("tr[data-row]").forEach((tr) => {
		const a = Number(tr.querySelector(".pi-q").value || 0) * Number(tr.dataset.rate || 0);
		t += a;
		tr.querySelector(".pi-a").textContent = money(a);
	});
	const el = box.querySelector("#pi-tot");
	if (el) el.innerHTML = `<b>Invoice ${money(t)}</b> <span class="muted">before GST</span>`;
}
async function poInvSave(btn) {
	const oname = btn.dataset.o;
	const box = q("#poi-" + CSS.escape(oname));
	const lines = [...box.querySelectorAll("tr[data-row]")].map((tr) => ({ row: tr.dataset.row, qty: Number(tr.querySelector(".pi-q").value || 0) }));
	if (!val("#pi-billno")) return frappe.msgprint(__("Type the supplier's invoice number."));
	if (!val("#pi-billdate")) return frappe.msgprint(__("Give the supplier's invoice date."));
	if (!lines.some((l) => l.qty > 0)) return frappe.msgprint(__("Give the quantity to bill on at least one line."));
	const over = [...box.querySelectorAll("tr[data-row]")].find((tr) => Number(tr.querySelector(".pi-q").value || 0) > Number(tr.querySelector(".pi-q").max) + 0.0001);
	if (over) return frappe.msgprint(__("“Bill now” is more than what is left on a line."));
	btn.disabled = true;
	frappe.dom.freeze(__("Making the invoice…"));
	try {
		const r = await call("po_invoice", { order: oname, bill_no: val("#pi-billno"), bill_date: val("#pi-billdate"), posting_date: val("#pi-post"),
			lines: JSON.stringify(lines), submit: btn.dataset.submit });
		frappe.dom.unfreeze();
		frappe.show_alert({ message: r.docstatus === 1 ? __("Invoice {0} submitted", [r.name]) : __("Draft invoice {0} saved", [r.name]), indicator: "green" }, 6);
		viewPo(S.po.p);
	} catch (e) { frappe.dom.unfreeze(); btn.disabled = false; }
}
function poFind(inv) {
	const all = [].concat(...(S.po.d.orders || []).map((o) => o.invoices || []), S.po.d.other || []);
	return all.find((b) => b.name === inv);
}
function piPay(inv) {
	const b = poFind(inv);
	if (!b) return;
	const acc = S.po.d.acc || {};
	const banks = (acc.banks || []).map((a) => a.name);
	let last = "";
	try { last = localStorage.getItem("sbi_lite_payacc_" + (S.po.d.company || "")) || ""; } catch (x) { /* ignore */ }
	const dlg = new frappe.ui.Dialog({ title: __("Pay {0} – {1}", [b.party, b.name]), size: "large", fields: [
		{ fieldtype: "HTML", options: `<div class="text-muted">Supplier bill ${esc(b.bill_no || "-")} · invoice ${money(b.grand_total)} · <b>to pay ${money(b.outstanding_amount)}</b></div>` },
		{ fieldname: "amount", fieldtype: "Currency", label: __("Amount paid"), reqd: 1, default: Number(b.outstanding_amount) },
		{ fieldname: "account", fieldtype: "Select", label: __("Paid from (bank / cash)"), reqd: 1, options: [""].concat(banks).join("\n"), default: banks.indexOf(last) >= 0 ? last : "" },
		{ fieldtype: "Column Break" },
		{ fieldname: "posting_date", fieldtype: "Date", label: __("Payment date"), reqd: 1, default: frappe.datetime.get_today() },
		{ fieldname: "reference_no", fieldtype: "Data", label: __("Cheque / UTR / reference no."), description: __("Needed for bank payments") },
		{ fieldname: "reference_date", fieldtype: "Date", label: __("Cheque / transfer date"), default: frappe.datetime.get_today() },
		{ fieldtype: "Section Break" },
		{ fieldname: "remark", fieldtype: "Data", label: __("Remark (optional)") },
		{ fieldname: "submit", fieldtype: "Check", label: __("Submit now"), default: 1 },
	], primary_action_label: __("Save payment"), primary_action: async (v) => {
		if (v.amount > Number(b.outstanding_amount) + 0.5) return frappe.msgprint(__("Only {0} is still to pay.", [money(b.outstanding_amount)]));
		const isBank = ((acc.banks || []).find((a) => a.name === v.account) || {}).account_type === "Bank";
		if (isBank && !v.reference_no) return frappe.msgprint(__("Type the cheque / UTR / reference number of the bank payment."));
		dlg.disable_primary_action();
		try {
			const r = await call("pi_pay", Object.assign({ invoice: b.name }, v, { submit: v.submit ? 1 : 0 }));
			try { localStorage.setItem("sbi_lite_payacc_" + (S.po.d.company || ""), v.account); } catch (x) { /* ignore */ }
			dlg.hide();
			frappe.show_alert({ message: __("Payment {0} {1}", [r.name, r.docstatus === 1 ? __("submitted") : __("saved as draft")]), indicator: "green" }, 6);
			viewPo(S.po.p);
		} catch (e) { dlg.enable_primary_action(); }
	} });
	dlg.show();
}
// TDS ledger: "TDS On Contract", "TDS Payable"… not expense ledgers like "Labour Cost (With TDS)"
const tdsLedger = (ls) => ls.find((l) => /^tds\b/i.test(l) && /contract|payable|194/i.test(l)) || ls.find((l) => /^tds\b/i.test(l)) || ls.find((l) => /tds (payable|deducted)/i.test(l));
const JV_KINDS = [["TDS deducted", "less", "tds"], ["Retention held", "less", "retention"], ["Deduction / penalty / debit note", "less", null],
	["Extra charges payable (adds to the bill)", "more", null], ["Other", "less", null]];
function piJv(inv) {
	const b = poFind(inv);
	if (!b) return;
	const ledgers = (S.po.d.acc || {}).ledgers || [];
	const dlg = new frappe.ui.Dialog({ title: __("Journal entry for {0} – {1}", [b.party, b.name]), size: "large", fields: [
		{ fieldtype: "HTML", options: `<div class="text-muted">Supplier bill ${esc(b.bill_no || "-")} · invoice ${money(b.grand_total)} · to pay ${money(b.outstanding_amount)}</div>` },
		{ fieldname: "kind", fieldtype: "Select", label: __("What is it?"), reqd: 1, options: JV_KINDS.map((k) => k[0]).join("\n"), default: JV_KINDS[0][0],
			onchange: () => {
				const k = JV_KINDS.find((x) => x[0] === dlg.get_value("kind")) || JV_KINDS[0];
				dlg.set_value("side", k[1]);
				if (k[2]) { const hit = k[2] === "tds" ? tdsLedger(ledgers) : ledgers.find((l) => /retention/i.test(l)); if (hit) dlg.set_value("account", hit); }
				if (!dlg.get_value("remark") || JV_KINDS.some((x) => x[0] === dlg.get_value("remark"))) dlg.set_value("remark", k[0] === "Other" ? "" : k[0]);
			} },
		{ fieldname: "side", fieldtype: "Select", label: __("Effect on what we owe the supplier"), reqd: 1, default: "less",
			options: [{ value: "less", label: __("Reduces it (supplier debited)") }, { value: "more", label: __("Adds to it (supplier credited)") }] },
		{ fieldname: "account", fieldtype: "Autocomplete", label: __("Other account"), reqd: 1, options: ledgers, description: __("e.g. TDS Payable, Retention, Discount received") },
		{ fieldtype: "Column Break" },
		{ fieldname: "amount", fieldtype: "Currency", label: __("Amount"), reqd: 1 },
		{ fieldname: "posting_date", fieldtype: "Date", label: __("Date"), reqd: 1, default: frappe.datetime.get_today() },
		{ fieldname: "remark", fieldtype: "Data", label: __("Remark"), reqd: 1, default: JV_KINDS[0][0] },
		{ fieldname: "submit", fieldtype: "Check", label: __("Submit now"), default: 1 },
	], primary_action_label: __("Save journal entry"), primary_action: async (v) => {
		if (ledgers.indexOf(v.account) < 0) return frappe.msgprint(__("Choose the account from the list."));
		if (v.side === "less" && v.amount > Number(b.outstanding_amount) + 0.5) return frappe.msgprint(__("Only {0} is outstanding on this invoice.", [money(b.outstanding_amount)]));
		dlg.disable_primary_action();
		try {
			const r = await call("pi_jv", { invoice: b.name, account: v.account, amount: v.amount, side: v.side, posting_date: v.posting_date, remark: v.remark, submit: v.submit ? 1 : 0 });
			dlg.hide();
			frappe.show_alert({ message: __("Journal entry {0} {1}", [r.name, r.docstatus === 1 ? __("submitted") : __("saved as draft")]), indicator: "green" }, 6);
			viewPo(S.po.p);
		} catch (e) { dlg.enable_primary_action(); }
	} });
	dlg.show();
	setTimeout(() => { const hit = tdsLedger(ledgers); if (hit) dlg.set_value("account", hit); }, 50);
}
async function tallySend(docs, after) {
	const T = (S.po && S.po.d && S.po.d.tally) || (S.tl && S.tl.tally) || {};
	const go2 = async () => {
		frappe.dom.freeze(__("Marking for Tally…"));
		try {
			const r = await call("tally_send", { docs: JSON.stringify(docs) });
			frappe.dom.unfreeze();
			const n = (r.queued || []).length;
			let msg = n ? __("{0} voucher(s) will go to Tally{1}.", [n, T.tally_company ? " (" + T.tally_company + ")" : ""]) + (T.online ? " " + __("Usually within 2–3 minutes.") : " " + __("The Tally connector is offline now – they go when TallyPrime and the agent run on the Tally PC.")) : "";
			if ((r.skipped || []).length) msg += (msg ? "<br><br>" : "") + __("Not sent:") + "<br>" + r.skipped.map(esc).join("<br>");
			frappe.msgprint({ title: __("Send to Tally"), message: msg || __("Nothing to send."), indicator: n ? "green" : "orange" });
			if (after) after();
		} catch (e) { frappe.dom.unfreeze(); }
	};
	frappe.confirm(__("Send {0} voucher(s) to Tally?<br><br><b>Only send entries that are not typed in Tally already</b>, or they will be there twice.", [docs.length]), go2);
}
async function viewTallySend() {
	S.here = viewTallySend;
	S.current = viewTallySend;
	saveNav({ v: "po-tally" });
	setMenu("purchase");
	crumbs([["Purchase", () => go("po-bill", "purchase")], ["Send to Tally", null]]);
	loading();
	const r = periodRange(S.period);
	const d = await call("tally_list", { from_date: r[0], to_date: r[1] });
	S.tl = d;
	const T = d.tally || {};
	const show = S.tlShow || "todo";
	const rows = (d.rows || []).filter((x) => show === "all" || (show === "todo" ? tallyCanSend(x, T) : show === "fail" ? x.tally_status === "Failed" : x.tally_status === "Synced" || x.tally_status === "Send"));
	let h = `<h2 class="t">Send purchase entries to Tally</h2>
		<div class="sub">Purchase invoices, supplier payments and supplier journal entries made in ERPNext. Tick the ones that are <b>not</b> typed in Tally and send them.</div>
		${periodBar(`<span class="seg">${[["todo", "Not in Tally"], ["fail", "Failed"], ["done", "Sent / waiting"], ["all", "All"]].map((x) => `<a class="${show === x[0] ? "on" : ""}" data-act="tl-show" data-s="${x[0]}">${x[1]}</a>`).join("")}</span>`)}
		${tallyStrip(T)}`;
	if (!T.on) h += `<div class="hint">The Tally connector is not set up on this site.</div>`;
	else if (!rows.length) h += `<div class="hint">Nothing here for this period.</div>`;
	else {
		h += `<div class="bar"><button class="btn pri" data-act="tl-sendpick">Send ticked to Tally</button><span class="muted" id="tl-n"></span></div>
			<div class="box"><table><thead><tr><th><input type="checkbox" id="tl-all"></th><th>Type</th><th>Entry</th><th>Date</th><th>Supplier</th><th>Reference</th><th class="r">Amount</th><th>Tally</th></tr></thead><tbody>`;
		rows.forEach((x) => {
			const can = tallyCanSend(x, T);
			h += `<tr><td>${can ? `<input type="checkbox" class="tl-pick" data-dt="${esc(x.dt)}" data-n="${esc(x.name)}">` : ""}</td>
				<td>${esc({ "Purchase Invoice": "Purchase invoice", "Payment Entry": "Payment", "Journal Entry": "Journal" }[x.dt] || x.dt)}</td>
				<td><a data-act="open" data-dt="${esc(x.dt)}" data-name="${esc(x.name)}">${esc(x.name)}</a></td><td>${dt(x.posting_date)}</td><td>${esc(x.party || "")}</td>
				<td class="muted">${esc((x.ref || "").slice(0, 60))}</td><td class="r">${money(x.amount)}</td><td>${tallyPill(x, T)}</td></tr>`;
		});
		h += `</tbody></table></div>`;
	}
	showView(h);
}

// ---- new order form: lines (Sl, description, area, unit, cost/unit, total, MS) + milestones of the MS work
const MS_PRESETS = {
	a: [["Advance", 10], ["Foundation", 30], ["Structure", 40], ["Handover", 20]],
	b: [["Foundation", 30], ["Structure", 40], ["Finishing", 30]],
	c: [["Part 1", 25], ["Part 2", 25], ["Part 3", 25], ["Part 4", 25]],
	d: [["Full work", 100]],
};
function msDates(n) { return Array.from({ length: n }, (_, i) => frappe.datetime.add_days(frappe.datetime.get_today(), 30 * (i + 1))); }
function msPreset(k) {
	const P = MS_PRESETS[k] || MS_PRESETS.b;
	const dd = msDates(P.length);
	S.ms.rows = P.map((x, i) => ({ name: x[0], percent: x[1], due_date: dd[i] }));
	R.querySelectorAll(".imp").forEach((b) => b.classList.remove("on"));
	msRender();
}
function uomOptions(sel) {
	const d = S.ms.d;
	const opt = (u) => `<option value="${esc(u)}" ${u === sel ? "selected" : ""}>${esc(UOM_LABEL[u] || u)}</option>`;
	return (d.uoms || []).map(opt).join("") + ((d.uoms_more || []).length ? `<optgroup label="Other units">${d.uoms_more.map(opt).join("")}</optgroup>` : "");
}
// ---- customer / supplier GST from the order form
async function partyInfo(apply) {
	const box = q("#o-pinfo"), party = val("#o-party");
	if (!box) return;
	if (!party) { box.innerHTML = ""; partyCard(null); return; }
	box.innerHTML = `<span class="muted">checking GST…</span>`;
	try {
		const r = await call("party_gst", { kind: S.ms.kind, party: party, company: S.ms.d.company || "" });
		partyShow(r, apply);
	} catch (e) { box.innerHTML = ""; }
}
function partyCard(r, editing) {
	const c = q("#o-pcard");
	if (!c) return;
	if (!r || !r.party) { c.classList.add("hide"); c.innerHTML = ""; return; }
	S.pcard = r;
	const a = r.addr || {};
	c.classList.remove("hide");
	if (!editing) {
		const lines = [a.address_line1, a.address_line2, [a.city, a.state].filter(Boolean).join(", ") + (a.pincode ? " – " + a.pincode : "")].filter((x) => (x || "").trim());
		c.innerHTML = `<div class="pc-h"><b>${esc(r.party)}</b>${r.gstin ? ` <span class="muted">· GSTIN ${esc(r.gstin)}</span>` : ""}
			<button class="btn sm" data-act="pc-edit">✎ Edit</button></div>
			<div class="pc-g"><div><div class="l">Address</div><div>${lines.length ? lines.map(esc).join("<br>") : `<span class="muted">no address</span>`}</div></div>
			<div><div class="l">E-mail</div><div>${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : `<span class="muted">–</span>`}</div></div>
			<div><div class="l">Mobile</div><div>${r.mobile ? `<a href="tel:${esc(r.mobile)}">${esc(r.mobile)}</a>` : `<span class="muted">–</span>`}</div></div></div>`;
		return;
	}
	c.innerHTML = `<div class="pc-h"><b>Edit ${esc(r.party)}</b></div>
		<div class="g g4"><label>Address line 1 *<input id="pc-a1" value="${esc(a.address_line1 || "")}"></label>
			<label>Address line 2<input id="pc-a2" value="${esc(a.address_line2 || "")}"></label>
			<label>City *<input id="pc-city" value="${esc(a.city || "")}"></label>
			<label>Pincode<input id="pc-pin" maxlength="6" inputmode="numeric" value="${esc(a.pincode || "")}"></label>
			<label>State<input id="pc-state" value="${esc(a.state || r.state || "")}" ${a.gstin ? "disabled title='Comes from the GSTIN'" : ""}></label>
			<label>E-mail<input id="pc-mail" type="email" value="${esc(r.email || "")}"></label>
			<label>Mobile<input id="pc-mob" inputmode="tel" value="${esc(r.mobile || "")}"></label></div>
		<div class="bar"><button class="btn pri sm" data-act="pc-save">Save</button><button class="btn sm" data-act="pc-cancel">Cancel</button></div>`;
}
async function partyCardSave(btn) {
	const r = S.pcard || {};
	if (!val("#pc-a1") || !val("#pc-city")) { frappe.msgprint(__("Address line 1 and city are needed.")); return; }
	btn.disabled = true;
	try {
		const x = await call("party_update", { kind: S.ms.kind, company: S.ms.d.company || "", party: r.party, address_name: (r.addr || {}).name || "",
			address_line1: val("#pc-a1"), address_line2: val("#pc-a2"), city: val("#pc-city"), pincode: val("#pc-pin"),
			state: (r.addr || {}).gstin ? "" : val("#pc-state"), email: val("#pc-mail"), mobile: val("#pc-mob") });
		partyShow(x, false);
		frappe.show_alert({ message: __("Saved"), indicator: "green" });
	} catch (e) { btn.disabled = false; }
}
function partyShow(r, apply) {
	partyCard(r, false);
	const box = q("#o-pinfo");
	if (!box) return;
	const kindTxt = r.same_state ? "In-state: CGST + SGST" : "Out-of-state: IGST";
	box.innerHTML = r.gstin ? `<b>GSTIN ${esc(r.gstin)}</b> · ${esc(r.state || "")} · ${kindTxt}`
		: `<span class="warn-t">No GSTIN</span> (unregistered${r.state ? ", " + esc(r.state) : ""}) · ${kindTxt} · <a data-act="pg-open">add GSTIN</a>`;
	const rc = q("#o-rcm");
	if (rc) {
		rc.checked = !!Number(r.rcm);
		const al = q("#o-rcm-al");
		if (al) al.checked = !!Number(r.rcm);
		if (Number(r.rcm)) box.innerHTML += ` · <span class="pill orange">RCM supplier</span>`;
	}
	if (apply !== false && q("#o-tax")) {
		const t = rc && rc.checked ? r.rcm_template : r.template;
		if (t) q("#o-tax").value = t;
	}
}
// reverse charge ticked / unticked: switch the GST template to the RCM one or back
function rcmToggle() {
	const rc = q("#o-rcm"), r = S.pcard || {};
	if (!rc || !q("#o-tax")) return;
	const t = rc.checked ? r.rcm_template : r.template;
	if (rc.checked && !r.rcm_template) frappe.msgprint(__("No RCM GST template found for this company. Choose “Input GST RCM In-state / Out-state” in GST."));
	if (t) q("#o-tax").value = t;
}
function pnForm(mode) {
	const box = q("#pn-box");
	S.gstDone = ""; S.gstInfo = null; S.gstAddrs = [];
	const party = val("#o-party");
	if (mode === "gstin" && !party) { frappe.msgprint(__("Choose the {0} first.", [S.partyWord.toLowerCase()])); return; }
	box.classList.remove("hide");
	box.innerHTML = `<div class="t">${mode === "new" ? "New " + esc(S.partyWord.toLowerCase()) : "Add GSTIN to " + esc(party)}</div>
		<div class="g g4">${mode === "new" ? `<label>${esc(S.partyWord)} name *<input id="pn-name" placeholder="e.g. Metecno India Private Limited"></label>` : ""}
			<label>GSTIN<input id="pn-gstin" maxlength="15" placeholder="33AABCM1234Q1Z5" style="text-transform:uppercase"><span class="plinks" id="pn-st"></span></label>
			<label>Address line 1 *<input id="pn-a1" placeholder="Door no., street"></label>
			<label>Address line 2<input id="pn-a2" placeholder="Area"></label>
			<label>City *<input id="pn-city"></label>
			<label>Pincode<input id="pn-pin" maxlength="6" inputmode="numeric"></label>
			${mode === "new" ? `<label>Mobile<input id="pn-mob" inputmode="tel"></label><label>E-mail<input id="pn-mail" type="email"></label>` : ""}</div>
		<div class="muted small">With a GSTIN the state comes from its first two digits, and GST becomes CGST + SGST (same state as your company) or IGST (other state). Leave GSTIN empty for an unregistered ${esc(S.partyWord.toLowerCase())}.</div>
		<div class="bar"><button class="btn pri" data-act="pn-save" data-m="${mode}">Save</button><button class="btn" data-act="pn-close">Cancel</button></div>`;
	const f = q(mode === "new" ? "#pn-name" : "#pn-gstin");
	if (f) f.focus();
}
const GST_STATE_NAMES = { "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi",
	"08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura",
	"17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
	"26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep Islands", "32": "Kerala", "33": "Tamil Nadu",
	"34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory" };
// GSTIN typed: get the registered name, address, state and GST type from the GST portal (India Compliance)
async function gstinFetch(g) {
	S.gstDone = g;
	const st = q("#pn-st");
	if (st) st.innerHTML = `<span class="muted">getting details from the GST portal…</span>`;
	// already in the system?
	try {
		const ex = await frappe.call({ method: "frappe.client.get_value", args: { doctype: S.ms.kind === "purchase" ? "Supplier" : "Customer", filters: { gstin: g }, fieldname: "name" } });
		const nm = ex && ex.message && ex.message.name;
		if (nm) {
			const sel = q("#o-party");
			if (sel) { if (![...sel.options].some((o) => o.value === nm || o.textContent === nm)) { const o = document.createElement("option"); o.textContent = nm; sel.appendChild(o); } sel.value = nm; }
			q("#pn-box").classList.add("hide");
			frappe.show_alert({ message: __("{0} already has this GSTIN – selected it", [nm]), indicator: "blue" });
			partyInfo(true);
			return;
		}
	} catch (e) { /* carry on */ }
	let info = null, why = "";
	try {
		const x = await fetch("/api/method/india_compliance.gst_india.utils.gstin_info.get_gstin_info", { method: "POST",
			headers: { "X-Frappe-CSRF-Token": frappe.csrf_token, "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify({ gstin: g }) });
		const t = await x.json();
		if (x.ok) info = t.message;
		else {
			try { why = JSON.parse(t._server_messages || "[]").map((m) => { try { return JSON.parse(m).message; } catch (e) { return m; } }).join(" "); } catch (e) { /* ignore */ }
			why = String(why || t.exception || "").replace(/<[^>]+>/g, "").replace(/^.*?Error: /, "");
		}
	} catch (e) { why = "no connection"; }
	if (!st || val("#pn-gstin").toUpperCase().replace(/\s/g, "") !== g) return;
	if (!info || !(info.business_name || info.permanent_address)) {
		st.innerHTML = `${esc(GST_STATE_NAMES[g.slice(0, 2)] || "")} · <span class="warn-t">could not get the details from the GST portal${why ? ": " + esc(why) : ""}</span> – type them below.
			${/credit/i.test(why) ? ` <a href="/app/india-compliance-account" target="_blank">Recharge India Compliance credits ↗</a>` : ""}`;
		return;
	}
	S.gstInfo = info;
	const nameBox = q("#pn-name");
	if (nameBox && (!nameBox.value || nameBox.dataset.auto)) { nameBox.value = info.business_name || info.legal_name || ""; nameBox.dataset.auto = "1"; }
	const addrs = info.all_addresses || (info.permanent_address ? [info.permanent_address] : []);
	const fill = (a) => {
		if (!a) return;
		const set = (id, v) => { const x = q(id); if (x) x.value = v || ""; };
		set("#pn-a1", a.address_line1); set("#pn-a2", a.address_line2); set("#pn-city", a.city); set("#pn-pin", a.pincode);
	};
	fill(addrs[0]);
	const bad = info.status && !/active/i.test(info.status);
	st.innerHTML = `<b>${esc(info.business_name || "")}</b>${info.trade_name && info.trade_name !== info.business_name ? " (" + esc(info.trade_name) + ")" : ""} ·
		${esc(GST_STATE_NAMES[g.slice(0, 2)] || "")} · ${esc(info.gst_category || "")} · ${bad ? `<span class="warn-t">GSTIN ${esc(info.status)}</span>` : `<span style="color:#16a34a">${esc(info.status || "Active")}</span>`}
		${addrs.length > 1 ? `<br>Address: <select id="pn-addr">${addrs.map((a, i) => `<option value="${i}">${esc([a.address_line1, a.city].filter(Boolean).join(", "))}${i === 0 ? " (main)" : ""}</option>`).join("")}</select>` : ""}`;
	S.gstAddrs = addrs;
}
async function pnSave(btn) {
	const mode = btn.dataset.m;
	const gstin = val("#pn-gstin").toUpperCase().replace(/\s/g, "");
	if (mode === "new" && !val("#pn-name")) { frappe.msgprint(__("Type the name.")); return; }
	if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) { frappe.msgprint(__("GSTIN must be 15 letters / numbers, starting with the 2-digit state code.")); return; }
	if (mode === "gstin" && !gstin) { frappe.msgprint(__("Type the GSTIN.")); return; }
	if ((gstin || mode === "gstin") && (!val("#pn-a1") || !val("#pn-city"))) { frappe.msgprint(__("Give the billing address (street and city) for the GSTIN.")); return; }
	btn.disabled = true;
	try {
		const r = await call(mode === "new" ? "party_new" : "party_gstin", { kind: S.ms.kind, company: S.ms.d.company || "", party: val("#o-party"),
			party_name: val("#pn-name"), gstin: gstin, address_line1: val("#pn-a1"), address_line2: val("#pn-a2"), city: val("#pn-city"),
			pincode: val("#pn-pin"), mobile: val("#pn-mob"), email: val("#pn-mail"),
			gst_category: (S.gstInfo && S.gstInfo.gstin === gstin && S.gstInfo.gst_category) || "" });
		const sel = q("#o-party");
		if (r.created && sel) { const o = document.createElement("option"); o.textContent = r.party; sel.appendChild(o); (S.ms.d.parties || []).push(r.party); }
		if (sel) sel.value = r.party;
		q("#pn-box").classList.add("hide");
		partyShow(r, true);
		olMemSave();
		frappe.show_alert({ message: r.created ? __("{0} created", [r.party]) : __("GSTIN added"), indicator: "green" });
	} catch (e) { btn.disabled = false; }
}
function olBlank() { return { sl: "", description: "", qty: "", uom: (S.ms.d.uoms || [])[0] || "Nos", rate: "", ms: S.ms.noMs ? 0 : 1 }; }

async function viewOrderForm(p, kind) {
	const k = KD[kind];
	S.here = () => viewOrderForm(p, kind);
	saveNav({ v: "order", p: p.name, kind: kind });
	setMenu(k.menu);
	crumbs([[k.title, () => go(k.msKey, k.menu)], [pLabel(p), () => viewOrders(p, kind, "ms")], ["New " + k.word, null]]);
	loading();
	const d = await call("order_setup", { kind: kind, project: p.name });
	if (kind === "sales" && (d.existing || []).length) {
		// a project has one sales order: show it instead of making another
		const ex = d.existing[0];
		frappe.show_alert({ message: __("This project already has sales order {0}. Opening it.", [ex.name]), indicator: "blue" }, 6);
		return viewOrders(p, "sales", "ms");
	}
	const noMs = kind === "purchase";
	S.ms = { p: p, kind: kind, d: d, rows: [], lines: [], lump: false, noMs: noMs };
	const draft = olDraftGet(kind, p.name);
	const mem = olMemGet(kind, p.name);
	setTimeout(() => partyInfo(!draft && !mem.tax), 50);
	for (let i = 0; i < 3; i++) S.ms.lines.push(olBlank());
	S.ms.lines.forEach((l, i) => (l.sl = String(i + 1)));
	const pp = prefParty(kind);
	if (pp && (d.parties || []).indexOf(pp) >= 0) d.default_party = pp;
	const partyOpts = (d.parties || []).map((c) => `<option ${c === d.default_party ? "selected" : ""}>${esc(c)}</option>`).join("");
	const itemOpts = (d.items || []).map((i) => `<option value="${esc(i.name)}" ${i.name === d.default_item ? "selected" : ""}>${esc(i.item_name || i.name)}${i.hsn ? " · HSN " + esc(i.hsn) : ""}</option>`).join("");
	const taxOpts = `<option value="">No GST</option>` + (d.templates || []).map((t) => `<option ${t === d.default_template ? "selected" : ""}>${esc(t)}</option>`).join("");
	const imps = d.imports || [];
	const impBtns = impButtons(imps);
	S.partyWord = k.party;
	showView(`<h2 class="t">New ${k.word} · ${esc(pLabel(p))}</h2>
		<div class="sub">${noMs ? "Write one line per item with area / quantity, unit and cost per unit. The supplier's invoices are made from this order later."
			: "Write one line per item. Mark <b>MS = Yes</b> if the line is billed by milestones, <b>No</b> if it is billed separately."}</div>
		<div class="fm"><div class="t"><span class="num">1</span> ${k.party} and GST</div><div class="g g4">
			<label>${k.party}<select id="o-party"><option value="">— choose —</option>${partyOpts}</select>
				<span class="plinks"><a data-act="pn-open">＋ New ${k.party.toLowerCase()} with GSTIN</a> · <a data-act="pg-open">Add GSTIN</a></span></label>
			<label>Item code (HSN for GST)<select id="o-item"><option value="">— choose —</option>${itemOpts}</select></label>
			<label>GST<select id="o-tax">${taxOpts}</select><span class="plinks" id="o-pinfo"></span></label>
			<label>Company<input value="${esc(d.company || "")}" disabled></label></div>
			${kind === "purchase" ? `<div class="rcmrow"><label class="fl-lock"><input type="checkbox" id="o-rcm"> <b>Reverse charge (RCM)</b> – we pay this GST to the government, the supplier is paid without GST</label>
				<label class="fl-lock muted"><input type="checkbox" id="o-rcm-al"> Always for this supplier</label></div>` : ""}
			<div id="o-pcard" class="pcard hide"></div>
			<div id="pn-box" class="pnbox hide"></div></div>
		<div class="fm"><div class="t"><span class="num">2</span> Lines</div>
			<div class="omode"><label><input type="radio" name="o-mode2" value="each" checked> Area and rate for each line</label>
				<label><input type="radio" name="o-mode2" value="lump"> One total area and cost for all lines</label></div>
			<table class="olt ${noMs ? "noms" : ""}" id="o-table"><thead><tr><th>Sl. No.</th><th>Description</th><th class="r">Area / Qty</th><th>Unit</th><th class="r">Cost per unit (₹)</th><th class="r">Total cost</th><th>MS</th><th></th></tr></thead>
			<tbody id="o-lines"></tbody></table>
			<div class="bar"><button class="btn sm" data-act="ol-add">＋ Add line</button>
				${(d.boq_lines || []).length ? `<button class="btn sm" data-act="ol-boq">Bring ${d.boq_lines.length} line(s) from the project BOQ</button>` : ""}
				<span id="o-tot" class="otot"></span></div>
			<div id="o-lump" class="olump hide"><div class="g g4">
				<label>Total area / qty<input id="ol-lq" type="number" min="0" step="any" placeholder="e.g. 12500"></label>
				<label>Unit<select id="ol-lu">${uomOptions((d.uoms || [])[0] || "Nos")}</select></label>
				<label>Total cost (₹, before GST)<input id="ol-lc" type="number" min="0" step="any" placeholder="e.g. 4500000"></label>
				<label class="${noMs ? "hide" : ""}">MS (milestone)<select id="ol-lms">${noMs ? `<option value="0">No</option>` : `<option value="1">Yes – billed by milestones</option><option value="0">No – billed separately</option>`}</select></label></div>
				<div class="muted small" id="ol-lrate"></div>
				<div class="muted small">The order gets one line: all the descriptions above (numbered) with this total area and cost.</div></div></div>
		<div class="fm ${noMs ? "hide" : ""}" id="ms-box"><div class="t"><span class="num">3</span> Milestones of the MS work (saved as payment terms)</div>
			${kind === "sales" ? `<div class="seg msmode"><a class="on" data-act="ms-mode" data-m="list">One list of milestones</a><a data-act="ms-mode" data-m="bld">By building – each with its own budget and stages</a></div>` : ""}
			<div id="ms-list">
			<div class="presets imps" id="ms-imps" ${imps.length ? "" : 'style="display:none"'}><span class="muted">Bring in from:</span>${impBtns}</div>
			<div class="presets"><span class="muted">Or quick start:</span>
				<button class="btn sm" data-act="ms-preset" data-k="a">Advance + 3 parts</button>
				<button class="btn sm" data-act="ms-preset" data-k="b">3 parts 30/40/30</button>
				<button class="btn sm" data-act="ms-preset" data-k="c">4 equal parts</button>
				<button class="btn sm" data-act="ms-preset" data-k="d">One bill (100%)</button></div>
			<datalist id="ms-stages">${(d.stages || []).map((s) => `<option value="${esc(s)}">`).join("")}</datalist>
			<table class="mst"><thead><tr><th></th><th>#</th><th>Milestone name</th><th class="r">% of MS work</th><th class="r">Amount (before GST)</th><th></th></tr></thead>
			<tbody id="ms-rows"></tbody></table>
			<div class="bar"><button class="btn sm" data-act="ms-add">＋ Add milestone</button>
				<button class="btn sm" data-act="ms-blank">Type my own milestones</button>
				<button class="btn sm" data-act="ms-setsave">💾 Save these milestones for future use</button>
				<span id="ms-total" class="mstot"></span></div></div>
			<div id="ms-bld" class="hide"></div></div>
		${kind === "sales" ? `<div class="fm" id="od-box"><div class="t"><span class="num">4</span> Customer PO and documents <span class="muted">(optional)</span></div>
			<div class="g g4"><label>Customer PO no.<input id="od-pono" placeholder="as on the customer's PO"></label>
				<label>Customer PO date<input id="od-podate" type="date"></label><div></div><div></div></div>
			<div class="muted small">Attach the customer's PO, the quotation, drawings and any other files. Several files at a time are fine.</div>
			${filePickHtml("od")}</div>` : ""}
		<div class="bar"><button class="btn pri big" data-act="o-save">Create ${k.word}</button>
			<button class="btn" data-act="o-mode" data-kind="${kind}" data-mode="ms" data-p="${esc(p.name)}">Cancel</button></div>
		<div class="hint">${noMs ? "After you click <b>Create</b>, the order opens below. Check it and click <b>Submit</b> once. Then make the supplier's invoice from it under Purchase → Purchase orders."
			: "After you click <b>Create</b>, the order opens below. Check it and click <b>Submit</b> once. Then MS lines are billed by milestone cards and MS = No lines by “Non-MS bills”."}</div>`);
	if (draft) olDraftApply(draft);
	else {
		// customer, item code and GST chosen before stay until the user changes them
		const set = (id, v) => { const x = q(id); if (x && v && [...x.options].some((o) => (o.value || o.textContent) === v)) x.value = v; };
		set("#o-party", mem.party); set("#o-item", mem.item);
		if (mem.tax !== undefined && q("#o-tax") && [...q("#o-tax").options].some((o) => (o.value || o.textContent) === mem.tax)) q("#o-tax").value = mem.tax;
		olRender(); if (!noMs) { if (imps.length) msImport(0); else msPreset("b"); }
	}
}
// last customer / item / GST used: per project, falling back to the last one used anywhere (kept in this browser)
function olMemGet(kind, p) {
	let a = {}, b = {};
	try { a = JSON.parse(localStorage.getItem("sbi_lite_pick_" + kind + "_" + p) || "{}"); b = JSON.parse(localStorage.getItem("sbi_lite_pick_" + kind) || "{}"); } catch (x) { /* ignore */ }
	return { party: a.party || "", item: a.item || b.item || "", tax: a.tax !== undefined ? a.tax : b.tax };
}
function olMemSave() {
	if (!S.ms || !S.ms.p) return;
	const v = { party: val("#o-party"), item: val("#o-item"), tax: (q("#o-tax") || {}).value || "" };
	try {
		localStorage.setItem("sbi_lite_pick_" + S.ms.kind + "_" + S.ms.p.name, JSON.stringify(v));
		localStorage.setItem("sbi_lite_pick_" + S.ms.kind, JSON.stringify({ item: v.item, tax: v.tax }));
	} catch (x) { /* ignore */ }
}
function impButtons(imps) {
	return imps.map((m, i) => `<span class="impw"><button class="btn sm imp ${m.saved ? "saved" : ""}" data-act="ms-import" data-i="${i}" title="${m.saved ? "Your saved milestone set" : "Payment terms"}">${m.saved ? "★ " : ""}${esc(m.label)} <span class="pill">${m.items.length}</span></button>${m.saved ? `<a class="impx" data-act="ms-setdel" data-n="${esc(m.label)}" title="Remove this saved set">✕</a>` : ""}</span>`).join("");
}
function impRedraw() {
	const box = q("#ms-imps");
	if (!box) return;
	const imps = S.ms.d.imports || [];
	box.style.display = imps.length ? "" : "none";
	box.innerHTML = `<span class="muted">Bring in from:</span>` + impButtons(imps);
}
function msSetSave() {
	msRead();
	const rows = S.ms.rows.filter((r) => (r.name || "").trim() || Number(r.percent));
	if (!rows.length) { frappe.msgprint(__("Type the milestones first (name and %).")); return; }
	if (rows.some((r) => !(r.name || "").trim())) { frappe.msgprint(__("Every milestone needs a name.")); return; }
	const tot = Math.round(rows.reduce((a, r) => a + Number(r.percent || 0), 0) * 100) / 100;
	if (Math.abs(tot - 100) > 0.01) { frappe.msgprint(__("The milestones add up to {0}% – make them 100% first.", [tot])); return; }
	const today = frappe.datetime.get_today();
	const payload = rows.map((r) => ({ name: r.name.trim(), percent: Number(r.percent), days: r.due_date ? Math.max(0, frappe.datetime.get_day_diff(r.due_date, today)) : 0 }));
	const imps = S.ms.d.imports || [];
	frappe.prompt([{ fieldname: "set_name", fieldtype: "Data", label: __("Name for this milestone set"), reqd: 1,
		description: __("e.g. PEB civil 9 stages. It will be under “Bring in from” for every new order.") }], async (v) => {
		const name = (v.set_name || "").trim();
		const exists = imps.find((m) => m.saved && m.label === name);
		const send = async (over) => {
			const r = await call("ms_set_save", { kind: S.ms.kind, set_name: name, rows: JSON.stringify(payload), overwrite: over ? 1 : 0 });
			const list = (S.ms.d.imports || []).filter((m) => m.key !== r.import.key);
			const firstOther = list.findIndex((m) => !m.saved);
			if (firstOther < 0) list.push(r.import); else list.splice(firstOther, 0, r.import);
			S.ms.d.imports = list;
			impRedraw();
			R.querySelectorAll(".imp").forEach((b) => b.classList.toggle("on", (S.ms.d.imports[Number(b.dataset.i)] || {}).key === r.import.key));
			frappe.show_alert({ message: __("Saved as “{0}” – it is under Bring in from for new orders.", [r.name]), indicator: "green" }, 6);
		};
		if (exists) frappe.confirm(__("A milestone set named “{0}” exists. Replace it with these milestones?", [name]), () => send(true));
		else send(false);
	}, __("Save milestones for future use"), __("Save"));
}
function olDraftKey(kind, p) { return "sbi_lite_draft_" + kind + "_" + p; }
function olDraftGet(kind, p) { try { return JSON.parse(sessionStorage.getItem(olDraftKey(kind, p)) || "null"); } catch (x) { return null; } }
function olDraftSave() {
	if (!S.ms || !S.ms.p || !q("#o-lines")) return;
	olRead(); msRead();
	if (S.ms.bmode) bldRead();
	const d = { party: val("#o-party"), item: val("#o-item"), tax: (q("#o-tax") || {}).value || "", lines: S.ms.lines, rows: S.ms.rows, lump: !!S.ms.lump,
		bmode: !!S.ms.bmode, blds: S.ms.blds || [],
		lq: val("#ol-lq"), lu: val("#ol-lu"), lc: val("#ol-lc"), lms: val("#ol-lms") };
	try { sessionStorage.setItem(olDraftKey(S.ms.kind, S.ms.p.name), JSON.stringify(d)); } catch (x) { /* ignore */ }
}
function olDraftClear() { try { sessionStorage.removeItem(olDraftKey(S.ms.kind, S.ms.p.name)); } catch (x) { /* ignore */ } }
function olDraftApply(d) {
	const set = (id, v) => { const x = q(id); if (x && v !== undefined && v !== null && v !== "") x.value = v; };
	set("#o-party", d.party); set("#o-item", d.item);
	if (q("#o-tax")) q("#o-tax").value = d.tax || "";
	S.ms.lines = (d.lines && d.lines.length) ? d.lines : S.ms.lines;
	S.ms.rows = d.rows || [];
	set("#ol-lq", d.lq); set("#ol-lu", d.lu); set("#ol-lc", d.lc); set("#ol-lms", d.lms);
	olSetLump(!!d.lump);
	olRender(); msRender();
	if (d.bmode) { S.ms.blds = d.blds || []; bldSetMode("bld"); }
	const t = q("#o-table");
	if (t) t.insertAdjacentHTML("beforebegin", `<div class="hint" id="o-restored">Restored what you typed before the page was reloaded. <a data-act="o-fresh">Start fresh</a></div>`);
}
function olSetLump(on) {
	S.ms.lump = on;
	const t = q("#o-table"), lb = q("#o-lump");
	if (t) t.classList.toggle("lump", on);
	if (lb) lb.classList.toggle("hide", !on);
	R.querySelectorAll('input[name="o-mode2"]').forEach((x) => (x.checked = x.value === (on ? "lump" : "each")));
	olTotals();
}
function olRead() {
	R.querySelectorAll("#o-lines tr").forEach((tr) => {
		const l = S.ms.lines[Number(tr.dataset.i)];
		if (!l) return;
		tr.querySelectorAll("[data-f]").forEach((x) => { l[x.dataset.f] = x.value; });
	});
}
function olRender() {
	const b = q("#o-lines");
	if (!b) return;
	b.innerHTML = S.ms.lines.map((l, i) => `<tr data-i="${i}" class="${String(l.ms) === "0" ? "nonms" : ""}">
		<td><input class="ol-in sl" data-f="sl" value="${esc(l.sl)}"></td>
		<td><input class="ol-in" data-f="description" value="${esc(l.description)}" placeholder="e.g. PEB shed erection"></td>
		<td class="r"><input class="ol-in q" data-f="qty" type="number" min="0" step="any" value="${esc(l.qty)}"></td>
		<td><select class="ol-in" data-f="uom">${uomOptions(l.uom)}</select></td>
		<td class="r"><input class="ol-in q" data-f="rate" type="number" min="0" step="any" value="${esc(l.rate)}"></td>
		<td class="r ol-t">–</td>
		<td><select class="ol-in msel" data-f="ms"><option value="1" ${String(l.ms) !== "0" ? "selected" : ""}>Yes</option><option value="0" ${String(l.ms) === "0" ? "selected" : ""}>No</option></select></td>
		<td><button class="btn sm ghost" data-act="ol-del" data-i="${i}" title="Remove">✕</button></td></tr>`).join("");
	olTotals();
}
function olTotals() {
	let msn = 0, non = 0;
	R.querySelectorAll("#o-lines tr").forEach((tr) => {
		const v = (f) => (tr.querySelector(`[data-f="${f}"]`) || {}).value;
		const t = Number(v("qty") || 0) * Number(v("rate") || 0);
		const isMs = v("ms") !== "0";
		tr.classList.toggle("nonms", !isMs);
		tr.querySelector(".ol-t").textContent = t ? money(t) : "–";
		if (isMs) msn += t; else non += t;
	});
	if (S.ms.lump) {
		const lq = Number(val("#ol-lq") || 0), lc = Number(val("#ol-lc") || 0);
		msn = 0; non = 0;
		if (val("#ol-lms") === "0") non = lc; else msn = lc;
		const lr = q("#ol-lrate");
		if (lr) lr.textContent = lq && lc ? "= " + money(lc / lq) + " per " + (UOM_LABEL[val("#ol-lu")] || val("#ol-lu")) : "";
	}
	S.ms.msNet = msn;
	const el = q("#o-tot");
	if (el) el.innerHTML = (S.ms.noMs ? "" : `<span class="chip ms">MS work ${money(msn)}</span><span class="chip non">Non-MS ${money(non)}</span>`) + `<b>Order ${money(msn + non)}</b> <span class="muted">before GST</span>`;
	const box = q("#ms-box");
	if (box) box.classList.toggle("dim", !msn);
	msTotals();
	bldTotals();
}
function olFromBoq() {
	olRead();
	const keep = S.ms.lines.filter((l) => (l.description || "").trim() || Number(l.qty) || Number(l.rate));
	const add = (S.ms.d.boq_lines || []).map((b, i) => ({ sl: b.sl || String(keep.length + i + 1), description: b.description, qty: b.qty, uom: b.uom, rate: b.rate, ms: S.ms.noMs ? 0 : 1 }));
	S.ms.lines = keep.concat(add);
	olRender();
	frappe.show_alert({ message: S.ms.noMs ? __("{0} line(s) added from the BOQ.", [add.length]) : __("{0} line(s) added from the BOQ. Set MS = No for lines billed separately.", [add.length]), indicator: "blue" }, 6);
}
function msImport(i) {
	const m = (S.ms.d.imports || [])[i];
	if (!m || !m.items.length) return;
	const today = frappe.datetime.get_today();
	const tot = m.items.reduce((a, x) => a + (Number(x.weight) || 0), 0);
	let used = 0;
	S.ms.rows = m.items.map((x, k) => {
		let pc = tot > 0 ? Math.round((Number(x.weight) || 0) / tot * 10000) / 100 : Math.round(10000 / m.items.length) / 100;
		if (k === m.items.length - 1) pc = Math.round((100 - used) * 100) / 100;
		used += pc;
		const due = Number(x.days) > 0 ? frappe.datetime.add_days(today, Number(x.days)) : (x.due_date && x.due_date >= today ? x.due_date : frappe.datetime.add_days(today, 30 * (k + 1)));
		return { name: x.name, percent: pc, due_date: due };
	});
	R.querySelectorAll(".imp").forEach((b) => b.classList.toggle("on", b.dataset.i === String(i)));
	msRender();
}
function msRead() {
	R.querySelectorAll("#ms-rows tr").forEach((tr) => {
		const r = S.ms.rows[Number(tr.dataset.i)];
		if (!r) return;
		r.name = tr.querySelector(".ms-n").value;
		r.percent = Number(tr.querySelector(".ms-p").value || 0);
	});
}
function msTotals() {
	const v = Number(S.ms.msNet || 0);
	let tot = 0;
	R.querySelectorAll("#ms-rows tr").forEach((tr) => {
		const pc = Number(tr.querySelector(".ms-p").value || 0);
		tot += pc;
		tr.querySelector(".ms-a").textContent = v ? money(v * pc / 100) : "–";
	});
	tot = Math.round(tot * 100) / 100;
	const el = q("#ms-total");
	if (!el) return tot;
	const ok = Math.abs(tot - 100) < 0.01;
	el.className = "mstot " + (ok ? "ok" : "bad");
	el.innerHTML = ok ? `✔ Total 100% · ${money(v)}` : `Total ${tot}% – must be 100% (${tot < 100 ? "add " + Math.round((100 - tot) * 100) / 100 + "% more" : "remove " + Math.round((tot - 100) * 100) / 100 + "%"})`;
	return tot;
}
function msRender() {
	const b = q("#ms-rows");
	if (!b) return;
	b.innerHTML = S.ms.rows.map((r, i) => `<tr data-i="${i}">${DRAG_TD}<td>${i + 1}</td>
		<td><input class="ms-in ms-n" list="ms-stages" value="${esc(r.name)}" placeholder="Stage ${i + 1}"></td>
		<td class="r"><input class="ms-in ms-p q" type="number" min="0" max="100" step="0.01" value="${r.percent || ""}"></td>
		<td class="r ms-a">–</td>
		<td><button class="btn sm ghost" data-act="ms-del" data-i="${i}" title="Remove">✕</button></td></tr>`).join("");
	msTotals();
}
const MS_PENDING = "Milestones pending";
const DRAG_TD = `<td class="drag" draggable="true" title="Drag to change the order">⋮⋮</td>`;
// default names "Stage 1, Stage 2 …" follow the position (names typed by the user are left alone)
function stageRenum(list) {
	list.forEach((x, i) => { if (!x.locked && !x.billed && /^Stage \d+$/.test((x.name || "").trim())) x.name = "Stage " + (i + 1); });
}
// the table a stage row belongs to: its list, how to read it and how to draw it again
function stageTable(tb) {
	if (!tb || !S.ms) return null;
	if (tb.id === "ms-rows") return { list: () => S.ms.rows, read: msRead, render: msRender, pct: ".ms-p", totals: msTotals };
	if (tb.closest("#ms-list") && S.ms.edit) return { list: () => S.ms.erows, read: emsRead, render: emsRender, pct: ".e-pct", totals: emsTotals };
	const bl = tb.closest("#ms-bld .bld");
	if (bl) return { list: () => S.ms.blds[Number(bl.dataset.b)].stages, read: bldRead, render: bldRender, pct: ".s-pct", totals: bldTotals };
	return null;
}
function stageDraftSave() { if (S.ms && !S.ms.edit && q("#o-lines")) { clearTimeout(S.dT); S.dT = setTimeout(olDraftSave, 400); } }
// a % was changed: the last open stage below it takes the rest, so the stages never go over 100%
function stagePctBalance(inp) {
	const tb = inp.closest("tbody"), T = stageTable(tb);
	if (!T) return;
	const all = [...tb.querySelectorAll(T.pct)], k = all.indexOf(inp), r2 = (x) => Math.round(x * 100) / 100;
	let absorb = null;
	for (let i = all.length - 1; i > k; i--) if (!all[i].disabled) { absorb = all[i]; break; }
	const others = all.reduce((a, x) => a + (x === inp || x === absorb ? 0 : Number(x.value || 0)), 0);
	let v = Number(inp.value || 0);
	const max = r2(Math.max(0, 100 - others));
	if (v > max) { v = max; inp.value = v; frappe.show_alert({ message: __("Set to {0}% – the stages cannot go over 100%", [v]), indicator: "orange" }, 5); }
	if (absorb) absorb.value = r2(Math.max(0, 100 - others - v));
	T.totals();
	stageDraftSave();
}
// a building budget was changed: the last building below it takes the rest of the MS work
function bldBudgetBalance(inp) {
	const all = [...R.querySelectorAll("#ms-bld .b-budget")], k = all.indexOf(inp), r2 = (x) => Math.round(x * 100) / 100;
	const total = Number(S.ms.msNet || 0);
	const absorb = k < all.length - 1 ? all[all.length - 1] : null;
	const others = all.reduce((a, x) => a + (x === inp || x === absorb ? 0 : Number(x.value || 0)), 0);
	let v = Number(inp.value || 0);
	const max = r2(Math.max(0, total - others));
	if (v > max) { v = max; inp.value = v; frappe.show_alert({ message: __("Set to {0} – the buildings cannot go over the MS work", [money(v)]), indicator: "orange" }, 5); }
	if (absorb) absorb.value = r2(Math.max(0, total - others - v));
	bldTotals();
	stageDraftSave();
}
R.addEventListener("dragstart", (e) => {
	const h = e.target.closest && e.target.closest("td.drag");
	if (!h) return;
	const tr = h.closest("tr");
	S.drag = { tb: tr.parentElement, from: [...tr.parentElement.children].indexOf(tr) };
	try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "stage"); e.dataTransfer.setDragImage(tr, 12, 12); } catch (x) { /* ignore */ }
	tr.classList.add("dragging");
});
R.addEventListener("dragover", (e) => {
	if (!S.drag) return;
	const tr = e.target.closest && e.target.closest("tr");
	if (!tr || tr.parentElement !== S.drag.tb) return;
	e.preventDefault();
	S.drag.tb.querySelectorAll("tr.dragover").forEach((x) => x !== tr && x.classList.remove("dragover"));
	tr.classList.add("dragover");
});
R.addEventListener("drop", (e) => {
	if (!S.drag) return;
	const tr = e.target.closest && e.target.closest("tr");
	const dr = S.drag;
	S.drag = null;
	if (!tr || tr.parentElement !== dr.tb) return;
	e.preventDefault();
	const to = [...dr.tb.children].indexOf(tr), T = stageTable(dr.tb);
	if (!T || to === dr.from) { T && T.render(); return; }
	T.read();
	const L = T.list();
	const [x] = L.splice(dr.from, 1);
	L.splice(to, 0, x);
	stageRenum(L);
	T.render();
	stageDraftSave();
});
R.addEventListener("dragend", () => { S.drag = null; R.querySelectorAll("tr.dragging, tr.dragover").forEach((x) => x.classList.remove("dragging", "dragover")); });

// ---- milestones by building: each building (block) has its own budget and its own stages (% of that building)
function bldBlank(n, budget) { return { name: n ? "Building " + n : "", budget: budget === undefined ? "" : budget, stages: [] }; }
function bldLeft() { const used = (S.ms.blds || []).reduce((a, b) => a + Number(b.budget || 0), 0); return Math.max(0, Math.round((Number(S.ms.msNet || 0) - used) * 100) / 100); }
function bldDate(i) { return frappe.datetime.add_days(frappe.datetime.get_today(), 30 * (i + 1)); }
function bldSetMode(m) {
	S.ms.bmode = m === "bld";
	const L = q("#ms-list"), B = q("#ms-bld");
	if (L) L.classList.toggle("hide", S.ms.bmode);
	if (B) B.classList.toggle("hide", !S.ms.bmode);
	R.querySelectorAll('[data-act="ms-mode"]').forEach((x) => x.classList.toggle("on", (x.dataset.m === "bld") === S.ms.bmode));
	if (S.ms.bmode && !(S.ms.blds || []).length) S.ms.blds = [bldBlank(1, Math.round(Number(S.ms.msNet || 0) * 100) / 100 || "")];
	if (S.ms.bmode) bldRender();
}
function bldRender() {
	const box = q("#ms-bld");
	if (!box) return;
	const B = S.ms.blds || [];
	box.innerHTML = `<div class="muted small">Give each building its own budget (before GST) – the budgets must add up to the MS work. Then give the number of stages and click <b>Make stages</b>.
		Each stage's % is of its building's budget and the stages of a building must make 100%. When you change a % (or a budget), the last one below takes the rest. Drag ⋮⋮ to change the order. The description is optional.</div>` +
		B.map((b, bi) => `<div class="bld" data-b="${bi}">
			<div class="bld-h"><span class="num">${bi + 1}</span>
				<label class="bn">Building name<input class="b-name" value="${esc(b.name)}" placeholder="e.g. Building 1 – Civil"></label>
				<label>Budget ₹ (before GST)<input class="b-budget" type="number" min="0" step="any" value="${esc(b.budget)}" placeholder="e.g. 10000000"></label>
				<label>No. of stages<input class="b-n" type="number" min="1" max="40" value="${b.stages.length || ""}" placeholder="e.g. 8"></label>
				<button class="btn sm" data-act="b-make" data-b="${bi}">Make stages</button>
				${B.length > 1 ? `<button class="btn sm ghost" data-act="b-del" data-b="${bi}" title="Remove this building">✕</button>` : ""}</div>
			${b.stages.length ? `<table class="mst bst"><thead><tr><th></th><th>#</th><th>Stage name</th><th class="r">% of building</th><th class="r">Amount</th><th>Description (optional)</th><th></th></tr></thead><tbody>
				${b.stages.map((st, si) => `<tr data-s="${si}">${DRAG_TD}<td>${si + 1}</td>
					<td><input class="ms-in s-name" list="ms-stages" value="${esc(st.name)}" placeholder="Stage ${si + 1}"></td>
					<td class="r"><input class="ms-in s-pct q" type="number" min="0" max="100" step="0.01" value="${st.pct === "" || st.pct === undefined ? "" : esc(st.pct)}" ${st.locked ? "disabled" : ""}></td>
					<td class="r s-amt">–</td>
					<td><input class="ms-in s-desc" value="${esc(st.desc || "")}" placeholder="optional"></td>
					<td>${st.locked ? `<span class="pill green" title="${esc(st.inv || "")}">🔒 billed</span>` : `<button class="btn sm ghost" data-act="s-del" data-b="${bi}" data-s="${si}" title="Remove">✕</button>`}</td></tr>`).join("")}</tbody></table>` : ""}
			<div class="bar"><button class="btn sm" data-act="s-add" data-b="${bi}">＋ Add stage</button>
				${b.stages.length ? `<button class="btn sm" data-act="s-eq" data-b="${bi}">Split 100% equally</button>` : ""}<span class="mstot b-tot"></span></div></div>`).join("") +
		`<div class="bar"><button class="btn" data-act="b-add">＋ Add building</button><span id="bld-total" class="mstot"></span></div>`;
	bldTotals();
}
function bldRead() {
	R.querySelectorAll("#ms-bld .bld").forEach((el) => {
		const b = (S.ms.blds || [])[Number(el.dataset.b)];
		if (!b) return;
		b.name = el.querySelector(".b-name").value;
		b.budget = el.querySelector(".b-budget").value;
		el.querySelectorAll("tr[data-s]").forEach((tr) => {
			const st = b.stages[Number(tr.dataset.s)];
			if (!st) return;
			st.name = tr.querySelector(".s-name").value;
			st.pct = tr.querySelector(".s-pct").value;
			st.desc = tr.querySelector(".s-desc").value;
		});
	});
}
function bldTotals() {
	if (!S.ms || !S.ms.bmode) return;
	let tb = 0;
	R.querySelectorAll("#ms-bld .bld").forEach((el) => {
		const bud = Number(el.querySelector(".b-budget").value || 0);
		tb += bud;
		let tp = 0;
		el.querySelectorAll("tr[data-s]").forEach((tr) => {
			const p = Number(tr.querySelector(".s-pct").value || 0);
			tp += p;
			tr.querySelector(".s-amt").textContent = p && bud ? money(bud * p / 100) : "–";
		});
		tp = Math.round(tp * 100) / 100;
		const t = el.querySelector(".b-tot");
		if (!el.querySelector("tr[data-s]")) { t.className = "mstot b-tot"; t.textContent = ""; return; }
		const ok = Math.abs(tp - 100) < 0.01;
		t.className = "mstot b-tot " + (ok ? "ok" : "bad");
		t.textContent = ok ? `✔ Stages 100% · ${money(bud)}` : `Stages ${tp}% – must be 100%`;
	});
	const ms = Number(S.ms.msNet || 0), el = q("#bld-total");
	if (!el) return;
	const diff = Math.round((ms - tb) * 100) / 100, ok = Math.abs(diff) < 1 && tb > 0;
	el.className = "mstot " + (ok ? "ok" : "bad");
	el.innerHTML = ok ? `✔ Buildings ${money(tb)} = MS work` : `Buildings ${money(tb)} of MS work ${money(ms)} · ${diff > 0 ? "short by" : "over by"} ${money(Math.abs(diff))}`;
}
function bldAct(a, el) {
	bldRead();
	const B = S.ms.blds;
	const bi = Number(el.dataset.b), b = B[bi];
	if (a === "b-add") B.push(bldBlank(B.length + 1, bldLeft() || ""));
	else if (a === "b-del") { if (b.stages.some((st) => st.locked)) return frappe.msgprint(__("This building has billed stages and cannot be removed.")); B.splice(bi, 1); }
	else if (a === "b-make") {
		if (b.stages.some((st) => st.locked)) return frappe.msgprint(__("This building has billed stages – add or remove stages one by one."));
		const n = Math.max(1, Math.min(40, Number(R.querySelector(`#ms-bld .bld[data-b="${bi}"] .b-n`).value || 0)));
		if (!n) return frappe.msgprint(__("Give the number of stages."));
		const eq = Math.floor(10000 / n) / 100;
		const old = b.stages;
		b.stages = [];
		for (let i = 0; i < n; i++) {
			const o = old[i] || {};
			b.stages.push({ row: o.row || "", name: o.name || "Stage " + (i + 1), pct: i === n - 1 ? Math.round((100 - eq * (n - 1)) * 100) / 100 : eq, desc: o.desc || "" });
		}
	} else if (a === "s-add") {
		const left = Math.round((100 - b.stages.reduce((x, st) => x + Number(st.pct || 0), 0)) * 100) / 100;
		b.stages.push({ name: "Stage " + (b.stages.length + 1), pct: left > 0 ? left : "", desc: "" });
	} else if (a === "s-del") { b.stages.splice(Number(el.dataset.s), 1); stageRenum(b.stages); }
	else if (a === "s-eq") {
		const n = b.stages.length, eq = Math.floor(10000 / n) / 100;
		if (b.stages.some((st) => st.locked)) return frappe.msgprint(__("This building has billed stages – change the open stages by hand."));
		b.stages.forEach((st, i) => (st.pct = i === n - 1 ? Math.round((100 - eq * (n - 1)) * 100) / 100 : eq));
	}
	bldRender();
	clearTimeout(S.dT); S.dT = setTimeout(olDraftSave, 400);
}
// the rows sent to the server: one per stage, with its building and budget
function bldRows() {
	bldRead();
	const rows = [], names = {};
	for (const b of S.ms.blds || []) {
		const bn = (b.name || "").trim();
		if (!bn) return { error: __("Step 3: every building needs a name.") };
		if (names[bn.toLowerCase()]) return { error: __("Step 3: building name {0} is used twice.", [esc(bn)]) };
		names[bn.toLowerCase()] = 1;
		if (!(Number(b.budget) > 0)) return { error: __("Step 3: give the budget of {0}.", [esc(bn)]) };
		if (!b.stages.length) return { error: __("Step 3: {0} has no stages. Give the number of stages and click Make stages.", [esc(bn)]) };
		let tp = 0;
		for (const st of b.stages) {
			if (!(st.name || "").trim()) return { error: __("Step 3: {0} – every stage needs a name.", [esc(bn)]) };
			if (!(Number(st.pct) > 0)) return { error: __("Step 3: {0} – {1} needs a %.", [esc(bn), esc(st.name)]) };
			tp += Number(st.pct);
			rows.push({ row: st.row || "", building: bn, budget: Number(b.budget), name: st.name.trim(), percent: Number(st.pct), description: (st.desc || "").trim() });
		}
		if (Math.abs(tp - 100) > 0.01) return { error: __("Step 3: the stages of {0} add up to {1}% – they must make 100%.", [esc(bn), Math.round(tp * 100) / 100]) };
	}
	const tb = (S.ms.blds || []).reduce((a, b) => a + Number(b.budget || 0), 0);
	if (Math.abs(tb - Number(S.ms.msNet || 0)) >= 1) return { error: __("Step 3: the building budgets ({0}) must add up to the MS work ({1}).", [money(tb), money(S.ms.msNet || 0)]) };
	return { rows: rows };
}

// ---- edit the milestones of an existing sales order: one list, or stages by building (billed stages stay as they are)
async function viewMsEdit(p, oname) {
	S.here = () => viewMsEdit(p, oname);
	saveNav({ v: "msedit", p: p.name, o: oname });
	setMenu("sales");
	crumbs([["Sales", () => go("sales", "sales")], [pLabel(p), () => viewOrders(p, "sales", "ms")], ["Edit milestones", null]]);
	loading();
	const d = await call("ms_get", { kind: "sales", order: oname });
	const P = d.pending;
	const real = d.rows.filter((r) => r.name !== MS_PENDING);
	let hasB = P ? P.mode === "bld" : real.some((r) => r.building);
	S.ms = { p: p, kind: "sales", edit: oname, d: d, msNet: d.ms_net, rows: [], lines: [], bmode: false, blds: [],
		erows: real.map((r) => ({ row: r.row, name: r.name, pct: Math.round(r.pct * 10000) / 10000, desc: msDescOnly(r), billed: r.billed })) };
	if (P) {
		// pending (saved but not applied): show what was typed; billed marks are taken fresh from the order
		const bl = {};
		d.rows.forEach((r) => (bl[r.row] = r.billed || ""));
		S.ms.erows = (P.erows || []).map((r) => ({ row: r.row || "", name: r.name || "", pct: r.pct, desc: r.desc || "", billed: bl[r.row] || "" }));
		S.ms.blds = (P.blds || []).map((b) => ({ name: b.name || "", budget: b.budget, stages: (b.stages || []).map((st) => ({ row: st.row || "", name: st.name || "", pct: st.pct, desc: st.desc || "", locked: !!bl[st.row], inv: bl[st.row] || "" })) }));
	} else if (hasB) {
		real.forEach((r) => {
			let b = S.ms.blds.find((x) => x.name === r.building);
			if (!b) { b = { name: r.building, budget: r.budget || "", stages: [] }; S.ms.blds.push(b); }
			b.stages.push({ row: r.row, name: r.name, pct: Math.round((r.bpct || 0) * 100) / 100, desc: msDescOnly(r), locked: !!r.billed, inv: r.billed });
		});
	}
	showView(`<h2 class="t">Edit milestones · ${esc(oname)}</h2>
		<div class="sub">${esc(d.party || "")} · MS work ${money(d.ms_net)}${d.non_net ? " · non-MS " + money(d.non_net) : ""}${d.docstatus === 1 ? " · submitted order" : " · draft order"}.
			Stages that are already billed (🔒) keep their share; you can still rename them or add a description.
			When you change a %, the last stage below takes the rest. Drag ⋮⋮ to change the order.</div>
		${P ? `<div class="warn">⏳ <b>Milestones pending.</b> These stages were saved but are not applied to the order yet – the order still has its old milestones.
			Finish them and click <b>Save milestones</b>. <a data-act="mse-discard">Discard pending</a></div>` : ""}
		<div class="fm" id="ms-box">
			<div class="seg msmode"><a class="${hasB ? "" : "on"}" data-act="ms-mode" data-m="list">Stages only</a><a class="${hasB ? "on" : ""}" data-act="ms-mode" data-m="bld">Stages with building category</a></div>
			<datalist id="ms-stages">${(d.stages || []).map((s) => `<option value="${esc(s)}">`).join("")}</datalist>
			<div id="ms-list" class="${hasB ? "hide" : ""}"></div>
			<div id="ms-bld" class="${hasB ? "" : "hide"}"></div></div>
		<div class="bar"><button class="btn pri big" data-act="mse-save">Save milestones</button>
			<button class="btn" data-act="mse-pend" title="Keep what you typed without checking the totals. The order is not changed until you finish.">Save as pending</button>
			<button class="btn" data-act="o-mode" data-kind="sales" data-mode="ms" data-p="${esc(p.name)}">Cancel</button></div>`);
	emsRender();
	if (hasB) { S.ms.bmode = true; bldRender(); }
}
// the user's own description, without the text Lite ERP adds ("40% of the building", "of milestone work")
function msDescOnly(r) {
	const t = r.description || "";
	let i = t.indexOf("of the building) - ");
	if (i > 0) return t.slice(i + 19);
	i = t.indexOf("% of milestone work - ");
	if (i > 0) { const rest = t.slice(i + 22); const j = rest.indexOf(" - "); return j > 0 && rest.slice(0, j) === r.name ? rest.slice(j + 3) : ""; }
	return "";
}
function emsRender() {
	const box = q("#ms-list");
	if (!box) return;
	const R2 = S.ms.erows;
	box.innerHTML = `<table class="mst bst"><thead><tr><th></th><th>#</th><th>Stage name</th><th class="r">% of MS work</th><th class="r">Amount</th><th>Description (optional)</th><th></th></tr></thead><tbody>
		${R2.map((r, i) => `<tr data-e="${i}">${DRAG_TD}<td>${i + 1}</td>
			<td><input class="ms-in e-name" list="ms-stages" value="${esc(r.name)}" placeholder="Stage ${i + 1}"></td>
			<td class="r"><input class="ms-in e-pct q" type="number" min="0" max="100" step="0.01" value="${esc(r.pct)}" ${r.billed ? "disabled" : ""}></td>
			<td class="r e-amt">–</td>
			<td><input class="ms-in e-desc" value="${esc(r.desc || "")}" placeholder="optional"></td>
			<td>${r.billed ? `<span class="pill green" title="${esc(r.billed)}">🔒 billed</span>` : `<button class="btn sm ghost" data-act="e-del" data-i="${i}">✕</button>`}</td></tr>`).join("")}</tbody></table>
		<div class="bar"><button class="btn sm" data-act="e-add">＋ Add stage</button><span id="e-total" class="mstot"></span></div>`;
	emsTotals();
}
function emsRead() {
	R.querySelectorAll("#ms-list tr[data-e]").forEach((tr) => {
		const r = S.ms.erows[Number(tr.dataset.e)];
		r.name = tr.querySelector(".e-name").value;
		r.pct = tr.querySelector(".e-pct").value;
		r.desc = tr.querySelector(".e-desc").value;
	});
}
function emsTotals() {
	let t = 0;
	R.querySelectorAll("#ms-list tr[data-e]").forEach((tr) => {
		const p = Number(tr.querySelector(".e-pct").value || 0);
		t += p;
		tr.querySelector(".e-amt").textContent = p ? money(S.ms.msNet * p / 100) : "–";
	});
	t = Math.round(t * 100) / 100;
	const el = q("#e-total");
	if (!el) return;
	const okk = Math.abs(t - 100) < 0.01;
	el.className = "mstot " + (okk ? "ok" : "bad");
	el.textContent = okk ? `✔ Total 100% · ${money(S.ms.msNet)}` : `Total ${t}% – must be 100%`;
}
// switching between the two ways keeps the stages: one list ⇄ all in "Building 1"
function msEditSwitch(m) {
	if (m === "bld" && !S.ms.bmode) {
		emsRead();
		if (!(S.ms.blds || []).length) S.ms.blds = [{ name: "Building 1", budget: Math.round(S.ms.msNet * 100) / 100, stages: S.ms.erows.map((r) => ({ row: r.row, name: r.name, pct: r.pct, desc: r.desc, locked: !!r.billed, inv: r.billed })) }];
	} else if (m === "list" && S.ms.bmode) {
		bldRead();
		const rows = [];
		S.ms.blds.forEach((b) => b.stages.forEach((st) => rows.push({ row: st.row, name: st.name, pct: Math.round(Number(b.budget || 0) * Number(st.pct || 0) / (S.ms.msNet || 1) * 10000) / 10000, desc: st.desc, billed: st.inv || "" })));
		S.ms.erows = rows;
		emsRender();
	}
	bldSetMode(m);
}
function askP(msg) { return new Promise((res) => frappe.confirm(msg, () => res(true), () => res(false))); }
// what was typed, kept as it is (pending): both ways of entering, the one in use is "mode"
function msEditState() {
	if (S.ms.bmode) bldRead(); else emsRead();
	return { mode: S.ms.bmode ? "bld" : "list",
		erows: (S.ms.erows || []).map((r) => ({ row: r.row || "", name: r.name || "", pct: r.pct, desc: r.desc || "" })),
		blds: (S.ms.blds || []).map((b) => ({ name: b.name || "", budget: b.budget, stages: b.stages.map((st) => ({ row: st.row || "", name: st.name || "", pct: st.pct, desc: st.desc || "" })) })) };
}
async function msEditPending(btn, state) {
	btn.disabled = true;
	try {
		await call("ms_save", { kind: "sales", order: S.ms.edit, pending: state === "clear" ? "clear" : JSON.stringify(state) });
		frappe.show_alert({ message: state === "clear" ? __("Pending milestones discarded") : __("Saved as pending – {0} keeps its old milestones until you finish", [S.ms.edit]), indicator: "orange" }, 7);
		viewOrders(S.ms.p, "sales", "ms");
	} catch (e) { btn.disabled = false; }
}
async function msEditSave(btn, pendingOnly) {
	if (pendingOnly) return msEditPending(btn, msEditState());
	let rows, err = "";
	if (S.ms.bmode) {
		const br = bldRows();
		if (br.error) err = br.error.replace("Step 3: ", "");
		else rows = br.rows;
	} else {
		emsRead();
		rows = S.ms.erows.map((r) => ({ row: r.row || "", name: (r.name || "").trim(), percent: Number(r.pct || 0), description: (r.desc || "").trim() }));
		const t = rows.reduce((a, r) => a + r.percent, 0);
		if (!rows.length) err = __("There are no stages.");
		else if (rows.some((r) => !r.name)) err = __("Every stage needs a name.");
		else if (rows.some((r) => !(r.percent > 0))) err = __("Every stage needs a % more than 0.");
		else if (Math.abs(t - 100) > 0.01) err = __("The stages add up to {0}% – they must make 100% of the MS work.", [Math.round(t * 100) / 100]);
	}
	if (err) {
		if (await askP(err + "<br><br>" + __("Save as <b>pending</b> for now? Nothing on the order changes until the stages add up."))) return msEditPending(btn, msEditState());
		return;
	}
	btn.disabled = true;
	try {
		await call("ms_save", { kind: "sales", order: S.ms.edit, mode: S.ms.bmode ? "bld" : "list", rows: JSON.stringify(rows) });
		frappe.show_alert({ message: __("Milestones of {0} saved", [S.ms.edit]), indicator: "green" }, 6);
		viewOrders(S.ms.p, "sales", "ms");
	} catch (e) { btn.disabled = false; }
}

async function orderSave(btn) {
	olRead(); msRead(); olTotals();
	const { p, kind } = S.ms;
	const k = KD[kind];
	let lines = S.ms.lines.filter((l) => (l.description || "").trim() || Number(l.qty) || Number(l.rate));
	if (S.ms.lump) {
		const descs = lines.filter((l) => (l.description || "").trim());
		if (!descs.length) return frappe.msgprint(__("Step 2: write at least one description."));
		const lq = Number(val("#ol-lq") || 0), lc = Number(val("#ol-lc") || 0);
		if (!(lq > 0)) return frappe.msgprint(__("Step 2: give the total area / quantity."));
		if (!(lc > 0)) return frappe.msgprint(__("Step 2: give the total cost."));
		lines = [{ sl: "1", title: descs.length === 1 ? descs[0].description.trim() : descs[0].description.trim() + " and " + (descs.length - 1) + " more",
			description: descs.map((l, i) => (l.sl || i + 1) + ". " + esc(l.description.trim())).join("<br>"),
			qty: lq, uom: val("#ol-lu"), rate: Math.round(lc / lq * 1000000) / 1000000, ms: val("#ol-lms") === "0" ? 0 : 1, lump_total: lc }];
	}
	const args = { kind: kind, project: p.name, party: q("#o-party").value, item: q("#o-item").value, template: q("#o-tax").value,
		rcm: q("#o-rcm") && q("#o-rcm").checked ? 1 : 0, rcm_always: q("#o-rcm-al") && q("#o-rcm-al").checked ? 1 : 0,
		lines: JSON.stringify(S.ms.noMs ? lines.map((l) => Object.assign({}, l, { ms: 0 })) : lines), rows: JSON.stringify(S.ms.msNet && !S.ms.noMs ? S.ms.rows.map((r) => ({ name: r.name, percent: r.percent })) : []) };
	if (!args.party) return frappe.msgprint(__("Step 1: choose the {0}.", [k.who]));
	if (!args.item) return frappe.msgprint(__("Step 1: choose the item code (it carries the HSN for GST)."));
	if (args.rcm && !/rcm|reverse/i.test(args.template || "")) return frappe.msgprint(__("Step 1: reverse charge is ticked – choose an RCM GST template."));
	if (!lines.length) return frappe.msgprint(__("Step 2: add at least one line."));
	const bad = lines.find((l) => !(l.description || "").trim() || !(Number(l.qty) > 0));
	if (bad) return frappe.msgprint(__("Step 2: every line needs a description and an area / quantity."));
	let msErr = "";
	if (S.ms.bmode && S.ms.msNet && !S.ms.noMs) {
		const br = bldRows();
		if (br.error) msErr = br.error;
		else { args.rows = JSON.stringify(br.rows); args.ms_mode = "bld"; }
	} else if (S.ms.msNet && !S.ms.noMs) {
		const t = msTotals();
		const used = S.ms.rows.filter((r) => (r.name || "").trim() || Number(r.percent));
		if (!used.length) msErr = __("Step 3: there are no milestones.");
		else if (used.some((r) => !(r.name || "").trim())) msErr = __("Step 3: every milestone needs a name.");
		else if (Math.abs(t - 100) > 0.01) msErr = __("Step 3: the milestones add up to {0}% – they must make 100% of the MS work.", [t]);
	}
	if (msErr) {
		if (kind !== "sales") return frappe.msgprint(msErr);
		if (!(await askP(msErr + "<br><br>" + __("Make the order now and finish the milestones later? They are kept as <b>pending</b> – open <b>Edit milestones</b> on the project to finish them. A pending order cannot be billed by milestone until then.")))) return;
		const st = S.ms.bmode ? { mode: "bld", erows: [], blds: (S.ms.blds || []).map((b) => ({ name: b.name || "", budget: b.budget, stages: b.stages.map((x) => ({ row: "", name: x.name || "", pct: x.pct, desc: x.desc || "" })) })) }
			: { mode: "list", erows: S.ms.rows.map((r) => ({ row: "", name: r.name || "", pct: r.percent, desc: "" })), blds: [] };
		args.ms_pending = JSON.stringify(st);
		args.rows = JSON.stringify([{ name: MS_PENDING, percent: 100 }]);
		delete args.ms_mode;
	}
	const odBox = q("#od-box");
	const od = odBox ? filePickRead(odBox) : { picks: [], pw: "" };
	if (od.error) return frappe.msgprint(__("Step 4: {0}", [od.error]));
	if (odBox) { args.po_no = val("#od-pono"); args.po_date = val("#od-podate"); }
	btn.disabled = true;
	try {
		const r = await call("order_create", args);
		olDraftClear();
		if (od.picks.length) {
			try {
				await filesUpload(r.doctype, r.name, od.picks, od.pw, (i, n, nm) => frappe.dom.freeze(__("Attaching document {0} of {1}: {2}", [i, n, esc(nm)])));
				frappe.dom.unfreeze();
			} catch (e) {
				frappe.dom.unfreeze();
				frappe.msgprint(__("{0} was made, but a file could not be attached: {1}. Add it again with 📎 Documents.", [r.name, esc(e.message || String(e))]));
			}
		}
		frappe.show_alert({ message: __("{0} made with {1} line(s) and {2} milestone(s){3}. Check it and click Submit.", [r.name, r.lines, r.milestones, od.picks.length ? __(", {0} document(s) attached", [od.picks.length]) : ""]), indicator: "green" }, 8);
		frameForm(r.doctype, r.name, ordersBack(p, kind, "ms"));
	} catch (x) { btn.disabled = false; }
}

// ------------------------------------------------------------------ PURCHASE: project -> stage -> BOQ items -> bill
function purchaseBack(p, direct) {
	return [["Purchase", () => go(direct ? "purchase-direct" : "purchase", "purchase")], [pLabel(p), () => viewStages(p, direct)]];
}

async function viewStages(p, direct) {
	S.here = () => viewStages(p, direct);
	setMenu("purchase");
	crumbs([["Purchase", () => go(direct ? "purchase-direct" : "purchase", "purchase")], [pLabel(p), null]]);
	loading();
	const d = await call("purchase_stages", { project: p.name });
	const stages = d.stages || [];
	let h = `<h2 class="t">${esc(pLabel(p))} — pick the stage</h2>
		<div class="sub">${direct ? "A blank purchase bill opens with project and stage filled in." :
			d.boq ? "Click a stage to see its BOQ items not yet bought. Use “Direct bill” for anything outside the BOQ." :
			"This project has no Project BOQ yet, so bills open blank with project and stage filled in."}</div>`;
	h += `<div class="cards">`;
	if (!direct && d.boq) {
		h += `<div class="card" data-act="boq" data-p="${esc(p.name)}" data-stage=""><div class="n">All stages</div><div class="c">Whole BOQ ${esc(d.boq)}</div></div>`;
	}
	stages.forEach((s) => {
		const useBoq = !direct && s.from_boq;
		h += `<div class="card" data-act="${useBoq ? "boq" : "direct-pi"}" data-p="${esc(p.name)}" data-stage="${esc(s.stage)}">
			<div class="n">${esc(s.stage)}</div>
			<div class="c">${s.from_boq ? s.lines + " BOQ line(s) · material " + money(s.material) : "not in BOQ"}</div>
			<div class="f"><span>bought</span><b>${money(s.purchased)}</b></div>
			${s.material ? progress(s.purchased, s.material, s.purchased > s.material ? "over" : "") : ""}
			<div class="f"><span>${s.bills} bill(s)</span>${useBoq ? `<a data-act="direct-pi" data-p="${esc(p.name)}" data-stage="${esc(s.stage)}">Direct bill</a>` : `<span class="pill blue">blank bill</span>`}</div>
		</div>`;
	});
	h += `<div class="card" data-act="direct-pi" data-p="${esc(p.name)}" data-stage=""><div class="n">No stage</div>
		<div class="c">General purchase for this project</div>
		<div class="f"><span>${(d.no_stage || {}).bills || 0} bill(s)</span><b>${money((d.no_stage || {}).purchased)}</b></div></div>`;
	h += `</div>`;
	if (!stages.length) h += `<div class="hint">No stages found for this project (from its BOQ or tasks).</div>`;
	showView(h);
}

async function viewBoq(p, stage) {
	S.here = () => viewBoq(p, stage);
	setMenu("purchase");
	const back = purchaseBack(p, false);
	crumbs(back.concat([[stage || "All stages", null]]));
	loading();
	const d = await call("boq_pending", { project: p.name, stage: stage });
	S.boq = { p: p, stage: stage, cc: d.cost_center, company: d.company || p.company || S.company, rows: d.rows || [] };
	const open = S.boq.rows.filter((r) => r.pending > 0.0005);
	const closed = S.boq.rows.filter((r) => r.pending <= 0.0005);
	const row = (r, i, on) => `<tr class="${on ? "" : "off"}">
		<td><input type="checkbox" class="b-pick" data-i="${i}" ${on ? "checked" : ""}></td>
		<td><b>${esc(r.item_name)}</b><div class="muted">${esc(r.item_code)}${r.activities ? " · " + esc(r.activities).slice(0, 80) : ""}</div></td>
		<td>${esc(r.uom)}</td><td class="r">${num(r.required)}</td><td class="r">${num(r.purchased)}</td>
		<td class="r">${r.in_draft ? `<span class="pill orange">${num(r.in_draft)}</span>` : "0"}</td><td class="r"><b>${num(r.pending)}</b></td>
		<td class="r"><input class="q b-qty" data-i="${i}" type="number" step="any" min="0" value="${on ? Math.round(r.pending * 1000) / 1000 : ""}"></td>
		<td class="r"><input class="q b-rate" data-i="${i}" type="number" step="any" min="0" value="${r.rate || ""}"></td></tr>`;
	let h = `<h2 class="t">${esc(pLabel(p))} · ${esc(stage || "All stages")}</h2>
		<div class="sub">BOQ materials still to buy (needed − already on purchase bills). Tick, adjust quantity or rate, then create the bill.
		The supplier and bill number are filled in on the bill.</div>
		<div class="bar"><button class="btn pri" data-act="make-pi">Create purchase bill with ticked items</button>
		<button class="btn" data-act="direct-pi" data-p="${esc(p.name)}" data-stage="${esc(stage)}">Direct bill (not from BOQ)</button>
		<span class="muted" id="b-total"></span></div>`;
	if (!d.boq) h += `<div class="warn">No Project BOQ for this project. Import the BOQ, or use Direct bill.</div>`;
	if (S.boq.rows.length) {
		h += `<div class="box"><table><thead><tr><th><input type="checkbox" id="b-all" checked></th><th>Item</th><th>Unit</th><th class="r">Needed</th><th class="r">Bought</th>
			<th class="r">In draft bills</th><th class="r">To buy</th><th class="r">Qty on this bill</th><th class="r">Rate</th></tr></thead><tbody>`;
		S.boq.rows.forEach((r, i) => { if (r.pending > 0.0005) h += row(r, i, true); });
		h += `</tbody></table>${!open.length ? `<div class="hint">Everything in the BOQ for this stage is already on purchase bills.</div>` : ""}</div>`;
		if (closed.length) {
			h += `<details><summary>${closed.length} item(s) already fully bought</summary><div class="box"><table><tbody>`;
			S.boq.rows.forEach((r, i) => { if (r.pending <= 0.0005) h += row(r, i, false); });
			h += `</tbody></table></div></details>`;
		}
	} else if (d.boq) {
		h += `<div class="hint">No material items are linked to the BOQ activities for this stage (Site Activity → resources → item).</div>`;
	}
	if ((d.other || []).length) {
		h += `<details><summary>${d.other.length} other BOQ line(s) (typed lines, subcontract, labour, equipment) \u2014 buy these with a direct bill</summary><div class="box"><table>
			<thead><tr><th>Activity</th><th>Unit</th><th class="r">Qty</th><th class="r">Subcontract</th><th class="r">Labour</th><th class="r">Equipment</th><th class="r">Amount</th></tr></thead><tbody>`;
		d.other.forEach((o) => {
			h += `<tr><td>${esc(o.description || o.activity)}${o.type ? ` <span class="pill">${esc(o.type)}</span>` : ""}</td><td>${esc(o.unit)}</td><td class="r">${num(o.qty)}</td><td class="r">${money(o.subcontract_amount)}</td>
				<td class="r">${money(o.labour_amount)}</td><td class="r">${money(o.equipment_amount)}</td><td class="r">${money(o.amount)}</td></tr>`;
		});
		h += `</tbody></table></div></details>`;
	}
	showView(h);
	boqTotal();
}

function boqTotal() {
	let t = 0, n = 0;
	R.querySelectorAll(".b-pick:checked").forEach((c) => {
		const i = c.dataset.i;
		const qv = Number((R.querySelector(`.b-qty[data-i="${i}"]`) || {}).value || 0);
		const rv = Number((R.querySelector(`.b-rate[data-i="${i}"]`) || {}).value || 0);
		if (qv > 0) { t += qv * rv; n++; }
	});
	const el = q("#b-total");
	if (el) el.textContent = n ? n + " item(s), about " + money(t) + " before tax" : "";
}

function purchaseValues(p, stage, company) {
	const v = { company: company || p.company || S.company, project: p.name, sbi_stage: stage, supplier: prefParty("purchase") };
	return v;
}

async function makePurchaseFromBoq() {
	const b = S.boq;
	const items = [];
	R.querySelectorAll(".b-pick:checked").forEach((c) => {
		const i = Number(c.dataset.i);
		const qv = Number((R.querySelector(`.b-qty[data-i="${i}"]`) || {}).value || 0);
		const rv = Number((R.querySelector(`.b-rate[data-i="${i}"]`) || {}).value || 0);
		if (qv > 0) items.push({ item_code: b.rows[i].item_code, qty: qv, rate: rv });
	});
	if (!items.length) { frappe.msgprint(__("Tick at least one item with a quantity.")); return; }
	await frameNew("Purchase Invoice", purchaseValues(b.p, b.stage, b.company), async (frm, w) => {
		if (b.stage && frm.fields_dict.sbi_project_stage) {
			const ok = await w.frappe.db.exists("Project Stage", b.stage);
			if (ok) await frm.set_value("sbi_project_stage", b.stage);
		}
		frm.clear_table("items");
		frm.refresh_field("items");
		for (const it of items) {
			const row = frm.add_child("items");
			await w.frappe.model.set_value(row.doctype, row.name, "item_code", it.item_code);
			try { await waitFor(() => row.item_name && row.uom, 6000); } catch (e) { /* carry on */ }
			const vals = { qty: it.qty, project: b.p.name };
			if (it.rate) vals.rate = it.rate;
			if (b.cc) vals.cost_center = b.cc;
			await w.frappe.model.set_value(row.doctype, row.name, vals);
		}
		frm.refresh_field("items");
		frm.scroll_to_field && frm.scroll_to_field("supplier");
		w.frappe.show_alert({ message: __("Fill in the supplier and bill number, then Save."), indicator: "blue" }, 6);
	}, purchaseBack(b.p, false).concat([[b.stage || "All stages", () => viewBoq(b.p, b.stage)]]));
}

async function directPurchase(p, stage, direct) {
	setMenu("purchase");
	await frameNew("Purchase Invoice", purchaseValues(p, stage), async (frm, w) => {
		if (stage && frm.fields_dict.sbi_project_stage) {
			const ok = await w.frappe.db.exists("Project Stage", stage);
			if (ok) await frm.set_value("sbi_project_stage", stage);
		}
		(frm.doc.items || []).forEach((r) => { if (!r.project) r.project = p.name; });
		frm.refresh_field("items");
	}, purchaseBack(p, direct));
}

// ------------------------------------------------------------------ CASH FLOW
async function viewCash(p, mode) {
	S.here = () => viewCash(p, mode);
	setMenu("cash");
	crumbs([["Cash Flow", () => go("cash-give", "cash")], [pLabel(p), null]]);
	loading();
	const s = await call("project_cash", { project: p.name });
	const today = frappe.datetime.get_today();
	let h = `<h2 class="t">${esc(pLabel(p))} — site cash</h2><div class="sub">&nbsp;</div>
		<div class="tiles">
			<div class="tile"><div class="l">Cash given to site</div><div class="v">${money(s.given)}</div></div>
			<div class="tile"><div class="l">Spent from site cash</div><div class="v">${money(s.spent)}</div></div>
			<div class="tile"><div class="l">Cash with site</div><div class="v ${s.balance < 0 ? "neg" : ""}">${money(s.balance)}</div></div>
			<div class="tile"><div class="l">Expenses paid by office</div><div class="v">${money(s.office)}</div></div>
			<div class="tile"><div class="l">Petty cash vouchers</div><div class="v">${money(s.petty)}</div></div></div>
		<div class="forms">
			<div class="fm ${mode === "give" ? "hl" : ""}"><div class="t">Give cash to site</div><div class="g">
				<input type="date" id="c-date" value="${today}"><input type="number" id="c-amount" placeholder="Amount" min="0" step="0.01">
				<input type="text" id="c-who" placeholder="Received by" class="full"><input type="text" id="c-remarks" placeholder="Remarks" class="full"></div>
				<button class="btn pri" data-act="add-cash" data-p="${esc(p.name)}">Save</button></div>
			<div class="fm ${mode === "expense" ? "hl" : ""}"><div class="t">Site expense</div><div class="g">
				<input type="date" id="e-date" value="${today}"><input type="number" id="e-amount" placeholder="Amount" min="0" step="0.01">
				<select id="e-cat"><option>Transport</option><option>Equipment</option><option>Subcontract</option><option>Other</option></select>
				<select id="e-src"><option value="Site Cash">Paid from site cash</option><option value="Office">Paid by office</option></select>
				<input type="text" id="e-party" placeholder="Paid to" class="full"><input type="text" id="e-desc" placeholder="What for" class="full"></div>
				<button class="btn pri" data-act="add-expense" data-p="${esc(p.name)}">Save</button></div></div>`;
	if ((s.recent || []).length) {
		h += `<div class="box"><h3>Latest entries</h3><table><thead><tr><th>Date</th><th>Entry</th><th>Type</th><th>Person / party</th><th>Note</th><th class="r">Amount</th></tr></thead><tbody>`;
		s.recent.forEach((r) => {
			h += `<tr class="click" data-act="open" data-dt="${esc(r.dt)}" data-name="${esc(r.name)}"><td>${dt(r.d)}</td><td>${esc(r.name)}${r.je ? ` <span class="pill">Tally</span>` : ""}</td>
				<td>${esc(r.kind)}</td><td>${esc(r.who)}</td><td>${esc((r.note || "").split("\n")[0].slice(0, 80))}</td><td class="r">${money(r.amount)}</td></tr>`;
		});
		h += `</tbody></table></div>`;
	}
	showView(h);
	const f = q(mode === "expense" ? "#e-amount" : "#c-amount");
	if (f) f.focus();
}

function periodRange(p) {
	// the chosen financial year (top bar) sets "this year"; months and quarters count back from today, or from its last day for a past year
	let t = new Date();
	const fyr = S.fyr;
	if (fyr && frappe.datetime.obj_to_str(t) > fyr[1]) t = frappe.datetime.str_to_obj(fyr[1]);
	if (fyr && frappe.datetime.obj_to_str(t) < fyr[0]) t = frappe.datetime.str_to_obj(fyr[0]);
	const y = t.getFullYear(), m = t.getMonth();
	const d = (Y, M, D) => frappe.datetime.obj_to_str(new Date(Y, M, D));
	const fy = m >= 3 ? y : y - 1;
	const qs = Math.floor(m / 3) * 3;
	if (fyr) {
		const i = (S.fys || []).findIndex((f) => f.name === S.fy);
		const prev = i >= 0 && S.fys[i + 1] ? [S.fys[i + 1].from, S.fys[i + 1].to] : [(Number(fyr[0].slice(0, 4)) - 1) + fyr[0].slice(4), d(Number(fyr[0].slice(0, 4)), Number(fyr[0].slice(5, 7)) - 1, 0)];
		if (p === "last_fy") return prev;
		if (p === "custom") return [S.from || fyr[0], S.to || fyr[1]];
		if (!p || p === "fy") return fyr.slice();
	}
	if (p === "month") return [d(y, m, 1), d(y, m + 1, 0)];
	if (p === "last_month") return [d(y, m - 1, 1), d(y, m, 0)];
	if (p === "quarter") return [d(y, qs, 1), d(y, qs + 3, 0)];
	if (p === "last_quarter") return [d(y, qs - 3, 1), d(y, qs, 0)];
	if (p === "half") return m >= 3 && m <= 8 ? [d(y, 3, 1), d(y, 9, 0)] : m >= 9 ? [d(y, 9, 1), d(y + 1, 3, 0)] : [d(y - 1, 9, 1), d(y, 3, 0)];
	if (p === "last_fy") return [d(fy - 1, 3, 1), d(fy, 3, 0)];
	if (p === "custom") return [S.from || d(fy, 3, 1), S.to || d(fy + 1, 3, 0)];
	return [d(fy, 3, 1), d(fy + 1, 3, 0)];
}

function periodBar(extra) {
	const opts = [["month", "This month"], ["last_month", "Last month"], ["quarter", "This quarter"], ["last_quarter", "Last quarter"],
		["fy", S.fy ? "FY " + fyLabel() : "This financial year"], ["last_fy", "Previous financial year"], ["custom", "Custom dates"]];
	const r = periodRange(S.period);
	return `<div class="bar"><select id="period">${opts.map((o) => `<option value="${o[0]}" ${S.period === o[0] ? "selected" : ""}>${o[1]}</option>`).join("")}</select>
		<span class="${S.period === "custom" ? "" : "hide"}" id="pcustom"><input type="date" id="pfrom" value="${r[0]}"> to <input type="date" id="pto" value="${r[1]}"></span>
		${extra || ""}</div>`;
}

async function viewTally() {
	S.here = viewTally;
	setMenu("cash");
	crumbs([["Cash Flow", () => go("cash-give", "cash")], ["Import from Tally", null]]);
	S.current = viewTally;
	loading();
	const r = periodRange(S.period);
	const d = await call("tally_cash", { from_date: r[0], to_date: r[1], include_bank: S.includeBank ? 1 : 0 });
	const rows = d.rows || [];
	const plist = projectsForCompany();
	let h = `<h2 class="t">Import from Tally</h2><div class="sub">Tally cash payments that are not yet on a site. Tick them, pick the site, and add.</div>
		${periodBar(`<label class="muted"><input type="checkbox" id="t-bank" ${S.includeBank ? "checked" : ""}> include bank payments</label>`)}
		<div class="bar"><select id="t-project"><option value="">— site / project —</option>${plist.map((p) => `<option value="${esc(p.name)}">${esc(pLabel(p))} (${esc(p.name)})</option>`).join("")}</select>
		<button class="btn pri" data-act="import-tally">Add ticked to this site</button><span class="muted">${rows.length} payment(s)</span></div>`;
	if (rows.length) {
		h += `<div class="box"><table><thead><tr><th><input type="checkbox" id="t-all"></th><th>Date</th><th>Tally voucher</th><th>Paid to</th><th>Narration</th><th class="r">Amount</th><th>Add as</th></tr></thead><tbody>`;
		rows.forEach((x) => {
			h += `<tr><td><input type="checkbox" class="t-pick" data-je="${esc(x.name)}"></td><td>${dt(x.posting_date)}</td>
				<td><a data-act="open" data-dt="Journal Entry" data-name="${esc(x.name)}">${esc(x.tally_voucher || x.name)}</a></td><td>${esc(x.paid_to)}</td>
				<td>${esc((x.remark || "").slice(0, 90))}</td><td class="r">${money(x.amount)}</td>
				<td><select class="t-kind" data-je="${esc(x.name)}"><option value="Cash">Cash given to site</option><option value="Transport">Expense: Transport</option>
				<option value="Equipment">Expense: Equipment</option><option value="Subcontract">Expense: Subcontract</option><option value="Other">Expense: Other</option></select></td></tr>`;
		});
		h += `</tbody></table></div>`;
	} else {
		h += `<div class="hint">No Tally cash payments waiting in this period.</div>`;
	}
	showView(h);
}

// ------------------------------------------------------------------ PROJECTS / SITE SUMMARY
async function summary() {
	const d = await call("projects_summary", {});
	S.summary = d.projects || [];
	return S.summary;
}

async function viewProjects() {
	S.here = viewProjects;
	setMenu("projects");
	crumbs([["Projects", null]], `<a data-act="go" data-go="project-new">+ New project</a>`);
	S.current = viewProjects;
	loading();
	const list = await summary();
	let h = `<h2 class="t">Projects</h2><div class="sub">Click a project for its full picture and quick actions.</div>
		<input class="search" id="psearch2" placeholder="Search project or customer…"><div class="cards" id="pcards2">`;
	list.forEach((p) => {
		h += `<div class="card ${p.status !== "Open" ? "done" : ""}" data-act="project" data-p="${esc(p.name)}"
				data-s="${esc((p.name + " " + (p.project_name || "") + " " + (p.customer || "")).toLowerCase())}">
			<div class="n">${esc(pLabel(p))}</div><div class="c">${esc(p.name)}${p.customer ? " · " + esc(p.customer) : ""}${p.current_stage ? " · " + esc(p.current_stage) : ""}</div>
			<div class="f"><span>Value</span><b>${money(p.value)}</b></div>
			${progress(p.billed, p.value)}<div class="f small"><span>billed ${p.value ? Math.round((p.billed || 0) * 100 / p.value) : 0}%</span><span>received ${money(p.received)}</span></div>
			<div class="f"><span>Billed</span><b>${money(p.billed)}</b></div>
			<div class="f"><span>Spent</span><b>${money(p.spent)}</b></div>
			<div class="f"><span>Cash with site</span><b class="${p.cash_balance < 0 ? "neg" : ""}">${money(p.cash_balance)}</b></div>
		</div>`;
	});
	h += `</div>${list.length ? "" : `<div class="hint">No projects.</div>`}`;
	showView(h);
	const s = q("#psearch2");
	s.addEventListener("input", () => {
		const t = s.value.toLowerCase().trim();
		R.querySelectorAll("#pcards2 .card").forEach((c) => c.classList.toggle("hide", !!t && c.dataset.s.indexOf(t) < 0));
	});
}

// project page: the project's one sales order, or "New sales order" when it has none
async function projectSoCard(p) {
	const c = q("#p-so-card");
	if (!c) return;
	let so = null;
	try { so = ((await call("project_so", { project: p.name })).orders || [])[0] || null; } catch (e) { /* ignore */ }
	if (!q("#p-so-card")) return;
	if (so) {
		c.dataset.act = "open";
		c.dataset.dt = "Sales Order";
		c.dataset.name = so.name;
		c.innerHTML = `<div class="n">Sales order ${esc(so.name)}</div><div class="c">${esc(so.customer_name || so.customer || "")} · ${money(so.grand_total)} · ${so.docstatus === 0 ? "Draft – open and submit" : esc(so.status || "")}</div>`;
		if (!q("#p-ms-card")) c.insertAdjacentHTML("afterend", `<div class="card" id="p-ms-card" data-act="o-msedit" data-o="${esc(so.name)}" data-p="${esc(p.name)}"><div class="n">${so.ms_pending ? "⏳ Milestones pending" : "Edit milestones"}</div><div class="c">${so.ms_pending ? "Not finished – click to add the stages" : "Stages and % – or stages by building"}</div></div>`);
	} else {
		c.innerHTML = `<div class="n">New sales order</div><div class="c">Lines with area, rate and MS Yes / No</div>`;
	}
}
async function viewProject(name) {
	S.here = () => viewProject(name);
	saveNav({ v: "project", name: name });
	setMenu("projects");
	const list = S.summary || (await summary());
	const p = list.find((x) => x.name === name) || findProject(name);
	crumbs([["Projects", () => go("projects", "projects")], [pLabel(p), null]]);
	const margin = (p.billed || 0) - (p.spent || 0);
	showView(`<h2 class="t">${esc(pLabel(p))}</h2><div class="sub">${esc(p.name)}${p.customer ? " · " + esc(p.customer) : ""} · ${esc(p.status || "")}</div>
		<div class="tiles">
			<div class="tile"><div class="l">Contract / order value</div><div class="v">${money(p.value)}</div></div>
			<div class="tile"><div class="l">Billed</div><div class="v">${money(p.billed)}</div></div>
			<div class="tile"><div class="l">Received</div><div class="v">${money(p.received)}</div></div>
			<div class="tile"><div class="l">To receive</div><div class="v">${money(p.outstanding)}</div></div>
			<div class="tile"><div class="l">Purchases</div><div class="v">${money(p.purchased)}</div></div>
			<div class="tile"><div class="l">Site + office expenses</div><div class="v">${money((p.site_spent || 0) + (p.office_spent || 0))}</div></div>
			<div class="tile"><div class="l">Cash with site</div><div class="v ${p.cash_balance < 0 ? "neg" : ""}">${money(p.cash_balance)}</div></div>
			<div class="tile"><div class="l">Billed − spent</div><div class="v ${margin < 0 ? "neg" : ""}">${money(margin)}</div></div></div>
		<div class="cards">
			<div class="card" data-act="p-so" data-p="${esc(p.name)}" id="p-so-card"><div class="n">Sales order</div><div class="c">checking…</div></div>
			<div class="card" data-act="p-bill" data-p="${esc(p.name)}"><div class="n">Bill a milestone</div><div class="c">Sales invoice from the order’s milestones</div></div>
			<div class="card" data-act="p-po" data-p="${esc(p.name)}"><div class="n">New purchase order</div><div class="c">Supplier / subcontractor order with MS lines</div></div>
			<div class="card" data-act="p-buy" data-p="${esc(p.name)}"><div class="n">Purchase from BOQ</div><div class="c">Stage → items not yet bought</div></div>
			<div class="card" data-act="p-cash" data-p="${esc(p.name)}"><div class="n">Site cash</div><div class="c">Give cash, record expenses</div></div>
			<div class="card" data-act="open" data-dt="Project" data-name="${esc(p.name)}"><div class="n">Open project</div><div class="c">Project form, tasks, stages</div></div>
		</div>
		<div class="box"><h3>CRM for this project <a class="muted" data-act="crm-proj" data-p="${esc(p.name)}">CRM board ›</a></h3>
			${mkChips("Project", { name: p.name, project: p.name, customer: p.customer || "", project_name: pLabel(p) })}
			<div id="p-crm" class="muted">Loading…</div></div>`);
	projectSoCard(p);
	if (S.areas && S.scope !== "all" && S.areas.indexOf("crm") < 0) { const b = q("#p-crm"); if (b) b.closest(".box").remove(); return; }
	try {
		const d = await call("crm_board", { project: p.name, show: "all" });
		const rows = [].concat((d.leads || []).map((r) => ["Lead", r.name, r.company_name || r.lead_name, r.status, 0]),
			(d.opps || []).map((r) => ["Opportunity", r.name, r.customer_name || r.party_name, r.status, r.amount]),
			(d.quotes || []).map((r) => ["Quotation", r.name, r.customer_name || r.party_name, r.docstatus === 0 ? "Draft" : r.status, r.grand_total]),
			(d.orders || []).map((r) => ["Sales Order", r.name, r.customer_name || r.customer, r.docstatus === 0 ? "Draft" : r.status, r.grand_total]));
		const box = q("#p-crm");
		if (box) box.outerHTML = rows.length ? `<table><thead><tr><th>Type</th><th>No.</th><th>Customer / enquiry</th><th>Status</th><th class="r">Value</th></tr></thead><tbody>
			${rows.map((r) => `<tr class="click" data-act="open" data-dt="${esc(r[0])}" data-name="${esc(r[1])}"><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2] || "")}</td><td>${crmPill(r[3])}</td>
			<td class="r">${r[4] ? money(r[4]) : ""}</td></tr>`).join("")}</tbody></table>` : `<div class="hint">No leads, opportunities, quotations or orders linked to this project yet.</div>`;
	} catch (e) { const box = q("#p-crm"); if (box) box.textContent = ""; }
}

async function viewSites() {
	S.here = viewSites;
	setMenu("site");
	crumbs([["Site Summary", null]]);
	S.current = viewSites;
	loading();
	const list = await summary();
	const tot = { value: 0, billed: 0, received: 0, outstanding: 0, purchased: 0, other: 0, cash: 0 };
	let h = `<h2 class="t">Site summary</h2><div class="sub">All projects of ${esc(S.company || "all companies")}. Click a row for that site.</div>
		<div class="box"><table><thead><tr><th>Project</th><th>Customer</th><th class="r">Value</th><th class="r">Billed</th><th class="r">Received</th>
		<th class="r">To receive</th><th class="r">Purchases</th><th class="r">Site + office exp.</th><th class="r">Cash with site</th><th class="r">Billed − spent</th></tr></thead><tbody>`;
	list.forEach((p) => {
		const other = (p.site_spent || 0) + (p.office_spent || 0);
		const m = (p.billed || 0) - (p.spent || 0);
		tot.value += p.value || 0; tot.billed += p.billed || 0; tot.received += p.received || 0; tot.outstanding += p.outstanding || 0;
		tot.purchased += p.purchased || 0; tot.other += other; tot.cash += p.cash_balance || 0;
		h += `<tr class="click" data-act="project" data-p="${esc(p.name)}"><td><b>${esc(pLabel(p))}</b><div class="muted">${esc(p.name)}</div></td><td>${esc(p.customer)}</td>
			<td class="r">${money(p.value)}</td><td class="r">${money(p.billed)}${p.value ? progress(p.billed, p.value, "thin") : ""}</td><td class="r">${money(p.received)}</td><td class="r">${money(p.outstanding)}</td>
			<td class="r">${money(p.purchased)}</td><td class="r">${money(other)}</td><td class="r ${p.cash_balance < 0 ? "neg" : ""}">${money(p.cash_balance)}</td>
			<td class="r ${m < 0 ? "neg" : ""}">${money(m)}</td></tr>`;
	});
	const tm = tot.billed - tot.purchased - tot.other;
	h += `<tr class="total"><td>Total</td><td></td><td class="r">${money(tot.value)}</td><td class="r">${money(tot.billed)}</td><td class="r">${money(tot.received)}</td>
		<td class="r">${money(tot.outstanding)}</td><td class="r">${money(tot.purchased)}</td><td class="r">${money(tot.other)}</td><td class="r">${money(tot.cash)}</td>
		<td class="r ${tm < 0 ? "neg" : ""}">${money(tm)}</td></tr></tbody></table></div>`;
	showView(h);
}

async function viewCashPosition() {
	S.here = viewCashPosition;
	setMenu("site");
	crumbs([["Site Summary", () => go("sites", "site")], ["Cash with each site", null]]);
	S.current = viewCashPosition;
	loading();
	const d = await call("cash_position", {});
	let h = `<h2 class="t">Cash with each site</h2><div class="sub">Cash given to the site less expenses paid from site cash.</div>
		<div class="box"><table><thead><tr><th>Project</th><th class="r">Given</th><th class="r">Spent from site cash</th><th class="r">Paid by office</th><th class="r">Cash with site</th></tr></thead><tbody>`;
	let t = 0;
	(d.projects || []).forEach((r) => {
		t += r.balance;
		h += `<tr class="click" data-act="p-cash" data-p="${esc(r.project)}"><td>${esc(pLabel(findProject(r.project)))}</td><td class="r">${money(r.given)}</td>
			<td class="r">${money(r.spent)}</td><td class="r">${money(r.office)}</td><td class="r ${r.balance < 0 ? "neg" : ""}">${money(r.balance)}</td></tr>`;
	});
	h += `<tr class="total"><td>Total</td><td></td><td></td><td></td><td class="r">${money(t)}</td></tr></tbody></table></div>`;
	showView(h);
}

// ------------------------------------------------------------------ GST
async function viewGst() {
	S.here = viewGst;
	setMenu("gst");
	crumbs([["GST", null], ["GST to pay", null]]);
	S.current = viewGst;
	if (!S.company) { showView(`<div class="hint">Pick a company (top right). GST is worked out per GSTIN.</div>`); return; }
	loading();
	const r = periodRange(S.period);
	const g = await call("gst", { from_date: r[0], to_date: r[1] });
	let h = `<h2 class="t">GST — ${esc(S.company)}</h2>${periodBar()}`;
	if (!g.accounts) {
		h += `<div class="warn">No GST accounts found for this company. Add them in GST Settings → GST Accounts.</div>
			<button class="btn" data-act="open" data-dt="GST Settings" data-name="GST Settings">Open GST Settings</button>`;
		showView(h);
		return;
	}
	const t = g.total || {};
	h += `<div class="tiles">
		<div class="tile"><div class="l">Output GST (on sales)</div><div class="v">${money(t.output)}</div></div>
		<div class="tile"><div class="l">Input credit (on purchases)</div><div class="v">${money(t.itc)}</div></div>
		<div class="tile"><div class="l">Net GST for the period</div><div class="v ${t.net < 0 ? "neg" : ""}">${money(t.net)}</div></div>
		<div class="tile"><div class="l">GST paid in cash</div><div class="v">${money(t.cash)}</div></div>
		${t.rcm || g.rcm_balance ? `<div class="tile"><div class="l">Reverse charge (RCM) – pay in cash</div><div class="v ${g.rcm_balance > 0.5 ? "neg" : ""}">${money(t.rcm)}</div>
			<div class="muted small">paid ${money(t.rcm_paid)} · balance ${money(g.rcm_balance)}</div></div>` : ""}
		<div class="tile"><div class="l">${g.to_pay >= 0 ? "Balance GST to pay" : "Input credit carried forward"}</div><div class="v ${g.to_pay > 0 ? "neg" : ""}">${money(Math.abs(g.to_pay || 0))}</div></div></div>
		<div class="muted">Balance as on ${dt(r[1])}: output GST ledgers ${money(g.output_balance)} less input credit ${money(g.itc_balance)}.</div>`;
	if ((g.draft_si || 0) + (g.draft_pi || 0)) {
		h += `<div class="warn">${g.draft_si} sales and ${g.draft_pi} purchase invoice(s) in this period are still draft and not counted until submitted.</div>`;
	}
	if ((g.months || []).length) {
		h += `<div class="box" style="margin-top:12px"><h3>Month by month</h3><table><thead><tr><th>Month</th><th class="r">Output GST</th><th class="r">Input credit</th><th class="r">Net</th>
			<th class="r">Set off from credit</th><th class="r">Paid in cash</th><th class="r">RCM to pay</th><th class="r">RCM paid</th></tr></thead><tbody>`;
		g.months.forEach((m) => {
			h += `<tr><td>${moment(m.month + "-01").format("MMM YYYY")}</td><td class="r">${money(m.output)}</td><td class="r">${money(m.itc)}</td>
				<td class="r ${m.net < 0 ? "neg" : ""}">${money(m.net)}</td><td class="r">${money(m.setoff)}</td><td class="r">${money(m.cash)}</td>
				<td class="r">${money(m.rcm)}</td><td class="r">${money(m.rcm_paid)}</td></tr>`;
		});
		h += `<tr class="total"><td>Total</td><td class="r">${money(t.output)}</td><td class="r">${money(t.itc)}</td><td class="r">${money(t.net)}</td>
			<td class="r">${money(t.setoff)}</td><td class="r">${money(t.cash)}</td><td class="r">${money(t.rcm)}</td><td class="r">${money(t.rcm_paid)}</td></tr></tbody></table>
			<div class="muted small">Reverse charge (RCM) GST is paid in cash with GSTR-3B (table 3.1(d)); it cannot be set off from input credit. Its input credit is in “Input credit”.</div></div>`;
	} else {
		h += `<div class="hint">No GST postings in this period.</div>`;
	}
	if ((g.heads || []).length) {
		h += `<div class="box"><h3>By tax head</h3><table><thead><tr><th>Head</th><th class="r">Output</th><th class="r">Input credit</th><th class="r">Net</th></tr></thead><tbody>`;
		g.heads.forEach((x) => {
			h += `<tr><td>${esc(x.head)}</td><td class="r">${money(x.output)}</td><td class="r">${money(x.itc)}</td><td class="r ${x.net < 0 ? "neg" : ""}">${money(x.net)}</td></tr>`;
		});
		h += `</tbody></table></div>`;
	}
	showView(h);
}

// ------------------------------------------------------------------ HOME
function greet() {
	const h = new Date().getHours();
	return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

// ---- home: what Tally data has reached ERP this financial year (owner / admin)
const TL_KINDS = [["purchase", "Purchase bills"], ["sales", "Sales invoices"], ["payment", "Payments"], ["receipt", "Receipts"], ["journal", "Journal / other"]];
function tallyBox(t) {
	const hb = t.heartbeat ? moment(t.heartbeat) : null;
	const ago = hb ? moment(t.now).diff(hb, "minutes") : null;
	const live = ago !== null && ago <= 120;
	const agoTxt = ago === null ? "never" : ago < 60 ? ago + " min ago" : ago < 2880 ? Math.round(ago / 60) + " hours ago" : Math.round(ago / 1440) + " days ago";
	// months from the start of the year to this month
	const months = [];
	let m = moment(t.fy_from).startOf("month");
	const endM = moment(t.now).startOf("month");
	while (m.isSameOrBefore(endM) && months.length < 12) { months.push(m.format("YYYY-MM")); m = m.add(1, "month"); }
	let h = `<div class="box tlbox"><h3>${ICON("refresh")} Tally data in ERP <span class="muted">this financial year, from ${esc(dt(t.fy_from))}</span></h3>
		<div class="tl-agent ${live ? "ok" : "bad"}">${live ? ICON("check") : ICON("alert")}
			<div><b>Tally connector${t.host ? " (" + esc(t.host) + ")" : ""}:</b> ${live ? "working" : "not running"} · last connected ${hb ? esc(dtm(t.heartbeat)) : "never"} <span class="muted">(${esc(agoTxt)})</span>
			${!live ? `<div>Nothing new comes from Tally until it runs on the Tally PC with the companies open in Tally.</div>` : ""}
			${t.error ? `<div class="muted">Last message: ${esc(t.error)}</div>` : ""}</div></div>`;
	(t.companies || []).forEach((c) => {
		const drafts = (c.pi_draft || 0) + (c.si_draft || 0);
		h += `<div class="tl-co"><div class="tl-head"><b>${esc(c.tally_company)}</b>${c.company && c.company !== c.tally_company ? ` <span class="muted">→ ${esc(c.company)}</span>` : ""}
			${c.enabled ? "" : ` <span class="pill red">sync off</span>`}${c.co_error ? ` <span class="pill red" title="${esc(c.co_error)}">not read: ${esc(c.co_error.slice(0, 60))}</span>` : ""}
			<span class="tl-sum">${c.total || 0} entries${c.first ? ` · ${esc(dt(c.first))} to <b>${esc(dt(c.last))}</b>` : ""}</span></div>
			<div class="tl-kinds">${TL_KINDS.map((x) => `<span class="tl-k"><span class="n">${(c.kinds || {})[x[0]] || 0}</span>${x[1]}</span>`).join("")}
			${drafts ? `<span class="tl-k warnk click" data-act="tl-drafts" data-c="${esc(c.company)}" data-tc="${esc(c.tally_company)}"><span class="n">${drafts}</span>Drafts to check</span>` : ""}</div>
			<div class="tl-months">${months.map((mk) => { const n = (c.months || {})[mk] || 0;
				return `<div class="tl-m ${n ? "" : "zero"}" title="${n} entries"><div class="mn">${esc(moment(mk + "-01").format("MMM"))}</div><div class="mv">${n}</div></div>`; }).join("")}</div>
			<div class="tl-acts"><button class="btn sm" data-act="tl-open" data-c="${esc(c.company)}" data-tc="${esc(c.tally_company)}">Open this year's Tally entries</button>
			<span class="muted">In ERPNext lists: this year's Tally rows are green, older years orange, drafts darker.</span></div></div>`;
	});
	if (!(t.companies || []).length) h += `<div class="hint">No Tally company is set up in Tally Settings.</div>`;
	return h + `</div>`;
}
async function viewHome() {
	S.here = viewHome;
	S.current = viewHome;
	setMenu("home");
	crumbs([["Home", null]], `<span class="muted">${esc(frappe.datetime.str_to_user(frappe.datetime.get_today()))}</span>`);
	if (!S.company) { showView(`<div class="hint">Pick a company (top right).</div>`); return; }
	loading();
	const fy = periodRange("fy");
	// the period for the money cards: this month (default), last month, quarter, half year, year or own dates
	let hp = S.homePer;
	if (!hp) { try { hp = sessionStorage.getItem("sbi_home_per") || "month"; } catch (e) { hp = "month"; } S.homePer = hp; }
	const pr = hp === "custom" ? [S.homeFrom || fy[0], S.homeTo || frappe.datetime.get_today()] : periodRange(hp);
	const PER = { month: "this month", last_month: "last month", quarter: "this quarter", half: "this half-year", fy: "this year" };
	const perTxt = hp === "custom" ? dt(pr[0]) + " – " + dt(pr[1]) : PER[hp] || "this month";
	const d = await call("home", { fy_from: fy[0], p_from: pr[0], p_to: pr[1] });
	const k = d.kpi || {};
	const name = (frappe.session.user_fullname || "").split(" ")[0];
	const tile = (label, value, sub, go, cls, icon, tone) => `<div class="tile ti-${tone || "blue"} ${go ? "go" : ""}" ${go ? `data-go="${go}"` : ""}>
		<div class="tic">${ICON(icon || "info")}</div><div class="tbody"><div class="l">${label}</div><div class="v ${cls || ""}">${value}</div>${sub ? `<div class="s">${sub}</div>` : ""}</div></div>`;
	const bankStale = !k.bank_last || k.bank_last < frappe.datetime.get_today();
	let h = `<div class="hero"><div><div class="hero-hi">${greet()}${name ? ", " + esc(name) : ""}</div>
			<div class="hero-sub">${esc(S.company)} \u00b7 ${esc(moment().format ? frappe.datetime.str_to_user(frappe.datetime.get_today()) : "")}</div></div>
			<div class="hero-acts"><a class="hero-btn" data-go="sales" data-m="sales">${ICON("receipt")} Bill a milestone</a>
			<a class="hero-btn" data-go="purchase" data-m="purchase">${ICON("cart")} Purchase from BOQ</a>
			<a class="hero-btn ${bankStale ? "warnb" : ""}" data-go="bank-upload" data-m="bank">${ICON("upload")} Upload bank statement</a></div></div>
		<div class="perbar"><span class="muted">Figures for</span>
			${[["month", "This month"], ["last_month", "Last month"], ["quarter", "This quarter"], ["half", "Half year"], ["fy", "This year"], ["custom", "Dates…"]]
				.map((x) => `<button class="pchip ${hp === x[0] ? "on" : ""}" data-act="home-per" data-p="${x[0]}">${x[1]}</button>`).join("")}
			${hp === "custom" ? `<input type="date" id="hp-from" value="${pr[0]}"> to <input type="date" id="hp-to" value="${pr[1]}"> <button class="btn sm" data-act="home-per" data-p="custom-go">Show</button>` : ""}
			<span class="muted">${esc(dt(pr[0]))} – ${esc(dt(pr[1]))}</span></div>
		<div class="tiles home">
			${tile("Sales billed · " + perTxt, moneyS(k.billed_period), (k.si_count || 0) + " invoice(s) · this year " + moneyS(k.billed_fy), "list:Sales Invoice", "", "trend", "blue")}
			${tile("Received · " + perTxt, moneyS(k.received_period), "from customers", "receive", "", "inbox", "green")}
			${tile("To receive from customers", moneyS(k.receivable), k.receivable_overdue ? `<span class="neg">overdue ${moneyS(k.receivable_overdue)}</span>` : "nothing overdue", "report:Accounts Receivable", "", "clock", "amber")}
			${tile("Purchases · " + perTxt, moneyS(k.purchased_period), (k.pi_count || 0) + " bill(s) · paid " + moneyS(k.paid_period), "list:Purchase Invoice", "", "cart", "violet")}
			${tile("To pay suppliers", moneyS(k.payable), k.payable_overdue ? `<span class="neg">overdue ${moneyS(k.payable_overdue)}</span>` : "nothing overdue", "report:Accounts Payable", "", "outbox", "red")}
			${tile("Bank and cash balance", moneyS(k.bank_cash), "all bank and cash ledgers", "report:General Ledger", "", "bank", "teal")}
			${tile("Cash with sites", moneyS(k.cash_sites), "given less spent", "cash-position", k.cash_sites < 0 ? "neg" : "", "wallet", "amber")}
			<div class="tile ti-red go" data-go="gst" id="home-gst"><div class="tic">${ICON("percent")}</div><div class="tbody"><div class="l">GST to pay</div><div class="v muted">\u2026</div><div class="s">as on today</div></div></div>
			${tile("Site labour today", String(k.labour_today || 0), "punched in", "hr", "", "users", "teal")}
			${tile("Purchase orders open", String(k.po_open || 0), "not billed yet " + moneyS(k.po_open_value), "list:Purchase Order", "", "cart", "violet")}
			${tile("Requests waiting", String(k.leave_waiting || 0), "leave / attendance to approve", "list:Leave Application", k.leave_waiting ? "neg" : "", "clock", k.leave_waiting ? "amber" : "green")}
			${tile("Bank statement uploaded", k.bank_last ? dt(k.bank_last) : "never", (k.bank_to_check || 0) + " entries to check", "bank",
				bankStale ? "neg" : "", bankStale ? "alert" : "check", bankStale ? "red" : "green")}
		</div>
		<div class="two"><div class="box"><h3>${ICON("trend")} Sales vs purchases <span class="muted">last 6 months, before tax</span></h3>
			${barChart(d.months || [], ["sales", "purchases"], ["#c8102e", "#64748b"], ["Sales", "Purchases"])}</div>
		<div class="box"><h3>${ICON("clock")} Money owed, by how late</h3>
			${ageBar("To receive from customers", (d.ageing || {}).receive || {}, "report:Accounts Receivable")}
			${ageBar("To pay suppliers", (d.ageing || {}).pay || {}, "report:Accounts Payable")}</div></div>`;
	if (d.tally) h += tallyBox(d.tally);
	if ((k.draft_si || 0) + (k.draft_pi || 0)) {
		h += `<div class="warn">${k.draft_si} sales and ${k.draft_pi} purchase invoice(s) are still draft (for example from Tally) and are not in these figures until submitted.</div>`;
	}
	h += `<div class="qa">${[["cash-give", "Give cash to site", "cash"],
		["cash-expense", "Site expense", "cash"], ["receive", "Receive payment", "sales"], ["pay", "Pay supplier", "purchase"],
		["bank", "Daily bank check", "bank"], ["hr", "Today’s attendance", "hr"], ["sites", "Site summary", "site"]]
		.map((x) => `<a class="qa-i" data-go="${x[0]}" data-m="${x[2]}">${esc(x[1])}</a>`).join("")}</div>`;
	h += `<div class="two"><div class="box"><h3>Milestones to bill <span class="muted">not billed yet</span></h3>`;
	if ((d.milestones || []).length) {
		h += `<table><thead><tr><th>Project</th><th>Milestone</th><th class="r">Amount</th></tr></thead><tbody>`;
		d.milestones.forEach((m) => {
			h += `<tr class="click" data-act="p-bill" data-p="${esc(m.project || "")}">
				<td>${esc(pLabel(findProject(m.project || "")))}<div class="muted">${esc(m.customer)}</div></td>
				<td>${esc(m.stage || m.payment_term)}</td><td class="r">${money(m.payment_amount)}</td></tr>`;
		});
		h += `</tbody></table>`;
	} else {
		h += `<div class="hint">No milestones waiting to be billed.</div>`;
	}
	h += `</div><div class="box"><h3>Latest invoices</h3><table><thead><tr><th>Invoice</th><th>Party</th><th class="r">Amount</th><th>Status</th></tr></thead><tbody>`;
	const rows = (d.sales || []).map((x) => Object.assign({ dt: "Sales Invoice" }, x))
		.concat((d.purchases || []).map((x) => Object.assign({ dt: "Purchase Invoice" }, x)));
	rows.forEach((x) => {
		h += `<tr class="click" data-act="open" data-dt="${x.dt}" data-name="${esc(x.name)}"><td>${esc(x.name)}<div class="muted">${x.dt === "Sales Invoice" ? "Sales" : "Purchase"} · ${dt(x.posting_date)}</div></td>
			<td>${esc(x.party)}${x.project ? `<div class="muted">${esc(pLabel(findProject(x.project)))}</div>` : ""}</td>
			<td class="r">${money(x.grand_total)}</td><td>${statusPill(x.status, x.docstatus)}</td></tr>`;
	});
	if (!rows.length) h += `<tr><td colspan="4" class="hint">No invoices yet.</td></tr>`;
	h += `</tbody></table></div></div>`;
	if (d.activity) {
		const ua = d.activity.users || [], feed = d.activity.feed || [];
		h += `<div class="two"><div class="box"><h3>${ICON("users")} User activity <span class="muted">${esc(perTxt)}</span></h3>`;
		if (ua.length) {
			h += `<table><thead><tr><th>User</th><th>Logins</th><th>Made</th><th>Last action</th></tr></thead><tbody>`;
			ua.forEach((u) => {
				const made = Object.keys(u.made || {}).map((x) => `<span class="pill blue">${u.made[x]} ${esc(x.toLowerCase())}</span>`).join(" ");
				h += `<tr><td><b>${esc(u.full_name)}</b><div class="muted">${esc(u.user)}</div></td>
					<td>${u.logins || 0}${u.last_login ? `<div class="muted">last ${esc(dtm(u.last_login))}</div>` : ""}</td>
					<td>${made || `<span class="muted">nothing</span>`}</td>
					<td>${u.last_action ? esc(dtm(u.last_action)) : `<span class="muted">–</span>`}</td></tr>`;
			});
			h += `</tbody></table>`;
		} else h += `<div class="hint">No logins or entries in this period.</div>`;
		h += `</div><div class="box"><h3>${ICON("clock")} Latest entries by people <span class="muted">${esc(perTxt)}</span></h3>`;
		if (feed.length) {
			h += `<table><tbody>${feed.map((f) => `<tr class="click" data-act="open" data-dt="${esc(f.doctype)}" data-name="${esc(f.name)}">
				<td>${esc(f.label)} <b>${esc(f.name)}</b>${f.docstatus === 0 ? ` <span class="pill orange">draft</span>` : ""}</td>
				<td>${esc(f.by)}</td><td class="muted r">${esc(dtm(f.at))}</td></tr>`).join("")}</tbody></table>`;
		} else h += `<div class="hint">Nothing entered in this period.</div>`;
		h += `</div></div>`;
	}
	showView(h);
	// the GST balance is a heavier query - fill it in once the page is showing
	const today = frappe.datetime.get_today();
	call("gst", { from_date: today, to_date: today }).then((g) => {
		const el = q("#home-gst");
		if (!el) return;
		const v = el.querySelector(".v");
		if (!g.accounts) { v.textContent = "not set up"; v.classList.add("muted"); el.querySelector(".s").textContent = "add GST accounts in GST Settings"; return; }
		const tp = g.to_pay || 0;
		el.querySelector(".l").textContent = tp >= 0 ? "GST to pay" : "Input credit carried forward";
		v.className = "v " + (tp > 0 ? "neg" : "");
		v.innerHTML = moneyS(Math.abs(tp));
	}).catch(() => {});
}

// ------------------------------------------------------------------ HR: attendance for today, a salary month or any dates
const hm = (v) => (v ? String(v).slice(11, 16) : "");
const kmTxt = (m) => (!m ? "" : m >= 1000 ? (Number(m) / 1000).toFixed(2) + " km" : Math.round(m) + " m");
function salaryMonth(startDay, ref, back) {
	// the salary month that contains ref (back = 1 for the month before)
	const sd = Math.min(28, Math.max(1, Number(startDay) || 1));
	const r = frappe.datetime.str_to_obj(ref || frappe.datetime.get_today());
	let y = r.getFullYear(), m = r.getMonth();
	if (sd > 1 && r.getDate() < sd) m -= 1;
	m -= back || 0;
	const s = new Date(y, m, sd);
	const e = new Date(y, m + 1, sd - 1);
	const f = (d) => d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
	return [f(s), f(e)];
}
function hrRange() {
	const P = S.hrP || (S.hrP = { mode: "day", day: frappe.datetime.get_today() });
	const sd = (S.hrSet && S.hrSet.start_day) || 1;
	if (P.mode === "month") return salaryMonth(sd, frappe.datetime.get_today(), 0);
	if (P.mode === "prev") return salaryMonth(sd, frappe.datetime.get_today(), 1);
	if (P.mode === "custom" && P.from && P.to) return [P.from, P.to];
	return [P.day || frappe.datetime.get_today(), P.day || frappe.datetime.get_today()];
}
function hrBar() {
	const P = S.hrP;
	const r = hrRange();
	const sd = (S.hrSet && S.hrSet.start_day) || 1;
	const seg = [["day", "Day"], ["month", "This salary month"], ["prev", "Last salary month"], ["custom", "Custom dates"]]
		.map((x) => `<a class="${P.mode === x[0] ? "on" : ""}" data-act="hr-mode" data-mode="${x[0]}">${x[1]}</a>`).join("");
	let extra = "";
	if (P.mode === "day") extra = `<input type="date" id="hr-date" value="${esc(P.day)}"><button class="btn sm" data-act="hr-today">Today</button>`;
	else if (P.mode === "custom") extra = `<input type="date" id="hr-from" value="${esc(P.from || r[0])}"><span class="muted">to</span><input type="date" id="hr-to" value="${esc(P.to || r[1])}">`;
	else extra = `<span class="pill">${dt(r[0])} – ${dt(r[1])}</span>`;
	return `<div class="bar hrbar"><div class="seg">${seg}</div>${extra}
		<a class="muted" data-act="hr-settings" title="Salary month start day, full / half day hours, office location">⚙ Month settings (starts on day ${sd})</a></div>`;
}

async function viewHr(day) {
	if (day) S.hrP = { mode: "day", day: day };
	if (!S.hrP) S.hrP = { mode: "day", day: frappe.datetime.get_today() };
	S.here = () => viewHr();
	S.current = () => viewHr();
	setMenu("hr");
	crumbs([["HR", null], ["Attendance", null]]);
	loading();
	let r = hrRange();
	let d = await call("hr", { from_date: r[0], to_date: r[1] });
	if (!S.hrSet || Number(S.hrSet.start_day) !== Number((d.settings || {}).start_day)) {
		S.hrSet = d.settings || {};
		const r2 = hrRange();
		if (r2[0] !== r[0] || r2[1] !== r[1]) { r = r2; d = await call("hr", { from_date: r[0], to_date: r[1] }); }
	}
	S.hrSet = d.settings || S.hrSet || {};
	const one = r[0] === r[1];
	const e = d.employees || { status: [] };
	const st = {};
	(e.status || []).forEach((s) => (st[s.status] = s.n));
	const sites = d.sites || [];
	const present = sites.reduce((a, s) => a + (s.present || 0), 0);
	const wage = sites.reduce((a, s) => a + Number(s.wage || 0), 0);
	const outside = sites.reduce((a, s) => a + Number(s.outside || 0), 0);
	const office = d.office || [];
	const offDays = office.reduce((a, o) => a + (o.days || 0), 0);
	const offOut = office.reduce((a, o) => a + (o.outside || 0), 0);
	const inNow = office.filter((o) => o.last_type === "IN").length;
	const p = d.pending || {};
	const period = one ? dt(r[0]) : dt(r[0]) + " – " + dt(r[1]);
	const ad = d.att_done || {};
	const pct = ad.expected ? Math.round(ad.marked * 100 / ad.expected) : 100;
	S.hrD = d;
	let h = `<h2 class="t">Attendance <span class="muted">${period}</span></h2>${hrBar()}
		<div class="tiles">
			<div class="tile go att-tile" data-act="hr-pending"><div class="l">Attendance completion</div>
				<div class="v ${ad.pending ? "neg" : ""}">${ad.off_day ? "Off day" : pct + "%"}</div>
				<div class="attbar"><i style="width:${ad.off_day ? 100 : pct}%"></i></div>
				<div class="s">${ad.off_day ? "Sunday / holiday – nothing to mark" : `${ad.marked || 0} of ${ad.expected || 0} staff-days marked${ad.pending ? ` · <b class="neg">${ad.pending} pending</b> – click to see who` : " · all done"}`}</div></div>
			<div class="tile"><div class="l">${one ? "Site labour present" : "Site labour-days"}</div><div class="v">${present}</div><div class="s">${one ? "of " + (d.labour_total || 0) + " active labour" : "worker × days, " + (d.labour_total || 0) + " active labour"}</div></div>
			<div class="tile"><div class="l">Labour wages</div><div class="v">${money(wage)}</div><div class="s">daily wage × days present</div></div>
			<div class="tile"><div class="l">Punched outside the site</div><div class="v ${outside ? "neg" : ""}">${outside}</div><div class="s">outside the geofence</div></div>
			<div class="tile go" data-act="hr-office-all"><div class="l">${one ? "Office staff punched" : "Office staff-days"}</div><div class="v">${offDays}</div>
				<div class="s">of ${e.active || 0} staff${one ? " · in office now " + inNow : ""}${offOut ? ` · <b class="neg">${offOut} outside</b>` : ""}</div></div>
			<div class="tile"><div class="l">Staff attendance marked</div><div class="v">${(st["Present"] || 0) + (st["Work From Home"] || 0)}</div>
				<div class="s">half day ${st["Half Day"] || 0} · leave ${st["On Leave"] || 0} · absent ${st["Absent"] || 0}</div></div>
			<div class="tile go" data-go="list:Leave Application" data-m="hr"><div class="l">Leave to approve</div><div class="v">${p.leave || 0}</div></div>
			<div class="tile go" data-go="list:Expense Claim" data-m="hr"><div class="l">Expense claims open</div><div class="v">${p.expense || 0}</div></div>
			<div class="tile go" data-go="list:Employee Advance" data-m="hr"><div class="l">Advances open</div><div class="v">${p.advance || 0}</div></div>
		</div>`;
	// office staff
	h += `<div class="box"><h3>Office staff <span class="muted">punch IN / OUT with GPS and photo · click a name for every punch</span>
		<a class="muted" data-go="ext:/sbi_office" data-m="hr">Open SBI Office app ↗</a></h3>`;
	if (!d.office_ready) h += `<div class="warn">Run the latest Lite ERP installer once to add the office punch fields.</div>`;
	if (!office.length) h += `<div class="hint">No active employees for this company.</div>`;
	else {
		const noLogin = office.filter((o) => o.no_login).length;
		if (noLogin) h += `<div class="warn nolog">${noLogin} staff have no login, so they cannot put attendance from the SBI Office mobile app.
			<button class="btn sm pri" data-act="hr-logins">Give attendance login to all ${noLogin}</button></div>`;
		const list = S.hrPendOnly ? office.filter((o) => o.att_pending) : office;
		if (S.hrPendOnly) h += `<div class="hint">Showing only staff with attendance not marked (${list.length}). <a data-act="hr-pending">Show everyone</a></div>`;
		h += `<table><thead><tr><th>Employee</th>${one ? "<th>In</th><th>Out</th><th>Status</th>" : `<th class="r">Days</th><th class="r">Full</th><th class="r">Half</th><th class="r">Late</th><th class="r">No OUT</th>`}
			<th class="r">Hours</th><th>Location</th><th>Attendance</th></tr></thead><tbody>`;
		list.forEach((o) => {
			const status = !o.punches ? (o.no_login ? `<span class="pill orange click" data-act="hr-logins" data-e="${esc(o.employee)}" title="Give this person a login for the SBI Office app">no login · give login</span>` : `<span class="pill">not punched</span>`)
				: o.last_type === "IN" ? `<span class="pill green">in office</span>` : `<span class="pill">left</span>`;
			h += `<tr class="click" data-act="hr-emp" data-e="${esc(o.employee)}"><td><b>${esc(o.employee_name || o.employee)}</b><div class="muted">${esc(o.designation || o.employee)}</div></td>
				${one ? `<td>${esc(o.first_in || "–")}${o.late ? ` <span class="pill orange">late</span>` : ""}</td><td>${esc(o.last_out || "–")}</td><td>${status}</td>`
					: `<td class="r"><b>${o.days || 0}</b></td><td class="r">${o.full || 0}</td><td class="r">${o.half || 0}</td><td class="r ${o.late ? "neg" : ""}">${o.late || 0}</td><td class="r ${o.no_out ? "neg" : ""}">${o.no_out || 0}</td>`}
				<td class="r">${o.hours ? Number(o.hours).toFixed(2) : "–"}</td>
				<td>${o.outside ? `<span class="pill red">${o.outside} outside</span>` : o.punches ? `<span class="pill green">inside</span>` : ""} <span class="muted">${kmTxt(o.max_dist)}</span>
					${o.face_bad ? ` <span class="pill red" title="Punch selfie did not match the saved face photos – allowed after 3 tries. Click the name to see the photos.">face not matched ×${o.face_bad}</span>` : ""}</td>
				<td style="white-space:nowrap">${one ? (o.att ? attPill(o.att) : o.att_exp ? `<span class="pill orange">not marked</span>` : `<span class="muted">–</span>`)
					: `<b>${o.att_marked || 0}</b>/${o.att_exp || 0} ${o.att_pending ? `<span class="pill orange">${o.att_pending} pending</span>` : o.att_exp ? `<span class="pill green">done</span>` : ""}`}
					<button class="btn sm" data-act="hr-att" data-e="${esc(o.employee)}" data-d="${esc(one ? r[0] : (o.att_first_pending || r[1]))}">Mark</button></td></tr>`;
		});
		h += `</tbody></table>`;
	}
	const sm = salaryMonth((S.hrSet || {}).start_day, r[1], 0);
	h += `<div class="bar"><button class="btn" data-act="hr-mark" data-f="${r[0]}" data-t="${r[1]}" title="Make Attendance records from the punches">Mark staff attendance from punches (${period})</button>
		<button class="btn pri" data-act="hr-att" data-d="${one ? r[0] : ""}">Mark attendance by hand (leave / LoP / not reported)</button>
		<button class="btn" data-act="hr-payroll" data-f="${sm[0]}" data-t="${sm[1]}">Run payroll for ${dt(sm[0])} – ${dt(sm[1])}</button></div>
		<div class="muted small">Full day = ${S.hrSet.full_hours || 8} h or more between first IN and last OUT, half day = ${S.hrSet.half_hours || 4} h or more. Days that already have attendance are left alone.</div></div>`;
	// site labour
	if (sites.length) {
		h += `<div class="box"><h3>Site labour ${period} <span class="muted">click a site to see who came</span></h3><table><thead><tr><th>Site</th>
			${one ? "" : `<th class="r">Workers</th>`}<th class="r">${one ? "Present" : "Labour-days"}</th><th class="r">Outside geofence</th><th class="r">Wages</th></tr></thead><tbody>`;
		sites.forEach((s) => {
			h += `<tr class="click" data-act="hr-site" data-p="${esc(s.project || "")}"><td>${esc(pLabel(findProject(s.project || "")))}<div class="muted">${esc(s.project || "No site")}</div></td>
				${one ? "" : `<td class="r">${s.labour || 0}</td>`}<td class="r"><b>${s.present}</b></td><td class="r ${s.outside ? "neg" : ""}">${s.outside || 0}</td><td class="r">${money(s.wage)}</td></tr>`;
		});
		h += `</tbody></table></div>`;
	} else {
		h += `<div class="hint">No site labour punched in for ${period}.</div>`;
	}
	h += `<div class="qa">${[["ext:/sbi_office", "SBI Office punch app"], ["list:Employee Checkin", "Office punches"], ["list:Labour", "Labour register"], ["list:Labour Attendance Log", "Labour punches"],
		["list:Employee", "Employees"], ["list:Attendance", "Staff attendance"], ["list:Salary Slip", "Salary slips"]]
		.map((x) => `<a class="qa-i" data-go="${x[0]}" data-m="hr">${esc(x[1])}</a>`).join("")}</div>`;
	showView(h);
}

async function viewHrSite(projectName) {
	const p = findProject(projectName);
	const r = hrRange();
	const one = r[0] === r[1];
	S.here = () => viewHrSite(projectName);
	setMenu("hr");
	crumbs([["HR", () => viewHr()], ["Attendance", () => viewHr()], [pLabel(p), null]]);
	loading();
	const d = await call("hr_site", { project: projectName, from_date: r[0], to_date: r[1] });
	let h = `<h2 class="t">${esc(pLabel(p))} — ${one ? dt(r[0]) : dt(r[0]) + " – " + dt(r[1])}</h2><div class="sub">${(d.rows || []).length} labour punched.</div>
		<div class="box"><table><thead><tr><th>Labour</th><th>Skill</th>${one ? "" : `<th class="r">Days</th>`}<th>First in</th><th>Last punch</th><th class="r">Punches</th>
		<th>Checked by</th><th>Geofence</th><th class="r">${one ? "Daily wage" : "Wages"}</th></tr></thead><tbody>`;
	(d.rows || []).forEach((x) => {
		h += `<tr class="click" data-act="open" data-dt="Labour" data-name="${esc(x.labour)}"><td><b>${esc(x.labour_name || x.labour)}</b><div class="muted">${esc(x.labour)}</div></td>
			<td>${esc(x.skill)}</td>${one ? "" : `<td class="r"><b>${x.days}</b></td>`}<td>${one ? hm(x.first_in) : dt(x.first_in) + " " + hm(x.first_in)}</td><td>${one ? hm(x.last_punch) : dt(x.last_punch) + " " + hm(x.last_punch)} <span class="muted">${esc(x.last_type)}</span></td><td class="r">${x.punches}</td>
			<td>${esc(x.method)}</td><td>${x.in_fence ? `<span class="pill green">inside</span>` : `<span class="pill red">outside</span>`}</td><td class="r">${money((x.wage || 0) * (one ? 1 : x.days || 0))}</td></tr>`;
	});
	h += `</tbody></table></div>`;
	showView(h);
}

async function viewHrEmp(emp) {
	const r = hrRange();
	S.here = () => viewHrEmp(emp);
	setMenu("hr");
	loading();
	const d = await call("hr_office", { employee: emp, from_date: r[0], to_date: r[1] });
	const e = d.employee || { name: emp };
	crumbs([["HR", () => viewHr()], ["Attendance", () => viewHr()], [e.employee_name || emp, null]]);
	const att = {};
	(d.attendance || []).forEach((a) => (att[String(a.attendance_date)] = a));
	const byDay = {};
	(d.punches || []).forEach((x) => { const k = String(x.time).slice(0, 10); (byDay[k] = byDay[k] || []).push(x); });
	const daysList = Object.keys(byDay).sort();
	let h = `<h2 class="t">${esc(e.employee_name || emp)} <span class="muted">${esc(e.designation || "")}</span></h2>
		<div class="sub">${dt(r[0])}${r[0] !== r[1] ? " – " + dt(r[1]) : ""} · ${daysList.length} day(s) with punches · <a data-act="open" data-dt="Employee" data-name="${esc(emp)}">open employee</a></div>`;
	if (!daysList.length) h += `<div class="hint">No punches in this period.</div>`;
	daysList.forEach((k) => {
		const L = byDay[k];
		const fi = L.find((x) => x.log_type === "IN");
		const lo = [...L].reverse().find((x) => x.log_type === "OUT");
		const hrs = fi && lo && lo.time > fi.time ? ((new Date(String(lo.time).replace(" ", "T")) - new Date(String(fi.time).replace(" ", "T"))) / 3600000) : 0;
		const a = att[k];
		h += `<div class="box"><h3>${dt(k)} <span class="muted">${hrs ? hrs.toFixed(2) + " h" : lo ? "" : "no OUT punch"}</span>
			${a ? `<span class="pill ${a.status === "Present" ? "green" : a.status === "Absent" ? "red" : "orange"}">${esc(a.status)}${a.docstatus === 0 ? " (draft)" : ""}</span>` : `<span class="pill">attendance not marked</span>`}</h3>
			<table><thead><tr><th>Punch</th><th>Time</th><th>Distance</th><th>GPS</th><th>Photo</th><th>Note</th></tr></thead><tbody>
			${L.map((x) => `<tr><td><span class="pill ${x.log_type === "IN" ? "green" : "red"}">${esc(x.log_type)}</span></td><td><b>${hm(x.time)}</b></td>
				<td>${x.distance ? kmTxt(x.distance) : "–"} ${x.within === 0 ? `<span class="pill red">outside</span>` : ""}</td>
				<td>${x.address ? `<div>${esc(x.address)}</div>` : ""}${x.latitude ? `<a href="https://maps.google.com/?q=${x.latitude},${x.longitude}" target="_blank">map</a> <span class="muted">±${Math.round(x.accuracy || 0)} m</span>` : (x.address ? "" : "–")}</td>
				<td>${x.photo ? `<a href="${esc(x.photo)}" target="_blank"><img class="thumb" src="${esc(x.photo)}" alt=""></a>` : "–"}</td><td class="muted">${esc(x.remarks || "")}</td></tr>`).join("")}
			</tbody></table></div>`;
	});
	showView(h);
}

async function viewHrSettings() {
	S.here = viewHrSettings;
	setMenu("hr");
	crumbs([["HR", () => viewHr()], ["Month & office settings", null]]);
	loading();
	const d = await call("hr", { from_date: frappe.datetime.get_today(), to_date: frappe.datetime.get_today() });
	const s = d.settings || {};
	S.hrSet = s;
	const sd = Number(s.start_day) || 1;
	const ex = salaryMonth(sd, frappe.datetime.get_today(), 0);
	showView(`<h2 class="t">Salary month &amp; office settings</h2>
		<div class="sub">Used for “This salary month” on the attendance page, for marking staff attendance from punches, and for the office punch area.</div>
		<div class="fm"><div class="t"><span class="num">1</span> Salary month</div><div class="g g4">
			<label>Month starts on day<input type="number" id="hs-start" min="1" max="28" value="${sd}"></label>
			<label>Month ends on<input id="hs-end" disabled value="${sd === 1 ? "last day of the month" : "day " + (sd - 1) + " of next month"}"></label>
			<label>Full day (hours)<input type="number" id="hs-full" min="1" step="0.5" value="${s.full_hours || 8}"></label>
			<label>Half day (hours)<input type="number" id="hs-half" min="0.5" step="0.5" value="${s.half_hours || 4}"></label></div>
			<div class="muted small" id="hs-ex">This salary month: ${dt(ex[0])} – ${dt(ex[1])}. Use 1 for the calendar month (1st to last day), or for example 26 for 26th to 25th.</div></div>
		<div class="fm"><div class="t"><span class="num">2</span> Office location (for office staff punch)</div><div class="g g4">
			<label>Office name<input id="hs-oname" value="${esc(s.office_name || "")}" placeholder="e.g. Head office, Chennai"></label>
			<label>Latitude<input id="hs-lat" type="number" step="any" value="${s.office_lat || ""}"></label>
			<label>Longitude<input id="hs-lng" type="number" step="any" value="${s.office_lng || ""}"></label>
			<label>Allowed area (metres)<input id="hs-rad" type="number" min="20" step="10" value="${s.office_radius || 200}"></label></div>
			<div class="bar"><button class="btn sm" data-act="hs-here">📍 Use my current location</button>
			${s.office_lat ? `<a class="muted" href="https://maps.google.com/?q=${s.office_lat},${s.office_lng}" target="_blank">See on map ↗</a>` : ""}
			<span class="muted" id="hs-gps"></span></div>
			<div class="muted small">Stand inside the office when you press “Use my current location”.</div></div>
		<div class="fm"><div class="t"><span class="num">3</span> Office time, punch rules and reminders</div><div class="g g4">
			<label>Office starts at<input id="hs-in" type="time" value="${esc(s.in_time || "09:30")}"></label>
			<label>Office ends at<input id="hs-out" type="time" value="${esc(s.out_time || "18:30")}"></label>
			<label>Late after (minutes of grace)<input id="hs-grace" type="number" min="0" max="240" value="${s.late_grace === undefined ? 10 : s.late_grace}"></label>
			<label>Reminder before (minutes)<input id="hs-rem" type="number" min="0" max="120" value="${s.reminder === undefined ? 15 : s.reminder}"></label></div>
			<label class="chk"><input type="checkbox" id="hs-block" ${Number(s.block_outside) !== 0 ? "checked" : ""}> Allow punch only inside the office area (GPS limit above)</label>
			<div class="muted small">Staff get a reminder ${"<b>"}before office starts and before it ends${"</b>"} if they have not punched yet. Field staff who work outside: tick “Can punch anywhere (SBI Office)” on their Employee record.</div></div>
		<div class="bar"><button class="btn pri big" data-act="hs-save">Save settings</button><button class="btn" data-act="hr-back">Back</button></div>`);
}
function hsExample() {
	const sd = Math.min(28, Math.max(1, Number((q("#hs-start") || {}).value) || 1));
	const ex = salaryMonth(sd, frappe.datetime.get_today(), 0);
	if (q("#hs-end")) q("#hs-end").value = sd === 1 ? "last day of the month" : "day " + (sd - 1) + " of next month";
	if (q("#hs-ex")) q("#hs-ex").innerHTML = `This salary month: ${dt(ex[0])} – ${dt(ex[1])}. Use 1 for the calendar month (1st to last day), or for example 26 for 26th to 25th.`;
}
async function hsSave(btn) {
	btn.disabled = true;
	try {
		await call("hr_settings_save", { start_day: q("#hs-start").value, full_hours: q("#hs-full").value, half_hours: q("#hs-half").value,
			office_name: q("#hs-oname").value, office_lat: q("#hs-lat").value, office_lng: q("#hs-lng").value, office_radius: q("#hs-rad").value,
			in_time: q("#hs-in").value, out_time: q("#hs-out").value, late_grace: q("#hs-grace").value, reminder: q("#hs-rem").value,
			block_outside: q("#hs-block").checked ? 1 : 0 });
		S.hrSet = null;
		frappe.show_alert({ message: __("Settings saved"), indicator: "green" }, 4);
		viewHr();
	} catch (e) { btn.disabled = false; }
}
function hsHere() {
	const el = q("#hs-gps");
	if (!navigator.geolocation) { el.textContent = "No GPS in this browser."; return; }
	el.textContent = "Getting location…";
	navigator.geolocation.getCurrentPosition((p) => {
		q("#hs-lat").value = p.coords.latitude.toFixed(7);
		q("#hs-lng").value = p.coords.longitude.toFixed(7);
		el.textContent = "Location filled (±" + Math.round(p.coords.accuracy) + " m). Click Save settings.";
	}, (e) => { el.textContent = "Could not get location: " + e.message; }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
}
// attendance label → coloured pill
function attPill(t) {
	const c = t === "Present" ? "green" : t === "Half Day" ? "blue" : t === "Not reported" || t === "Absent" ? "red" : t === "LoP" ? "orange" : "blue";
	const nm = { CL: "CL · casual leave", ML: "ML · medical leave", RH: "RH · restricted holiday", CO: "CO · comp off", LoP: "LoP · loss of pay", SL: "SL · sick leave", PL: "PL · privilege leave" }[t] || t;
	return `<span class="pill ${c}">${esc(nm)}</span>`;
}
// HR marks attendance by hand: present / half day / leave (CL ML RH CO other) / loss of pay / not reported
function hrAttDialog(emp, day) {
	const d = S.hrD || {};
	const staff = (d.office || []).map((o) => o.employee + " – " + (o.employee_name || o.employee));
	const today = frappe.datetime.get_today();
	const dflt = day && day <= today ? day : today;
	const dlg = new frappe.ui.Dialog({
		title: __("Mark attendance by hand"),
		fields: [
			{ fieldname: "emp", fieldtype: "Select", label: "Employee", options: [""].concat(staff).join("\n"), reqd: 1,
				default: emp ? staff.find((x) => x.indexOf(emp + " – ") === 0) || "" : "" },
			{ fieldname: "c1", fieldtype: "Column Break" },
			{ fieldname: "kind", fieldtype: "Select", label: "Mark as", reqd: 1, default: "Leave",
				options: ["Leave", "Loss of pay (LoP)", "Not reported", "Present", "Half day"].join("\n") },
			{ fieldname: "s1", fieldtype: "Section Break" },
			{ fieldname: "from_date", fieldtype: "Date", label: "From date", reqd: 1, default: dflt },
			{ fieldname: "c2", fieldtype: "Column Break" },
			{ fieldname: "to_date", fieldtype: "Date", label: "To date", reqd: 1, default: dflt, description: "Same as From date for one day. Sundays and holidays are skipped for leave / LoP / not reported." },
			{ fieldname: "s2", fieldtype: "Section Break", depends_on: "eval:doc.kind=='Leave'" },
			{ fieldname: "lt", fieldtype: "Select", label: "Leave type", default: "CL",
				options: ["CL", "ML", "RH", "CO", "Other leave"].join("\n"), description: "CL casual · ML medical · RH restricted holiday · CO compensatory off" },
			{ fieldname: "c3", fieldtype: "Column Break" },
			{ fieldname: "lt_other", fieldtype: "Select", label: "Other leave type", options: (d.leave_types || []).join("\n"), depends_on: "eval:doc.lt=='Other leave'" },
			{ fieldname: "s3", fieldtype: "Section Break" },
			{ fieldname: "reason", fieldtype: "Data", label: "Reason / note (optional)" },
			{ fieldname: "replace", fieldtype: "Check", label: "Replace attendance already marked on these days" },
		],
		primary_action_label: __("Save attendance"),
		primary_action: async (v) => {
			const kind = { "Leave": "leave", "Loss of pay (LoP)": "lop", "Not reported": "nr", "Present": "present", "Half day": "half" }[v.kind];
			const lt = v.lt === "Other leave" ? v.lt_other : v.lt;
			if (kind === "leave" && !lt) { frappe.msgprint(__("Choose the leave type.")); return; }
			if (v.to_date < v.from_date) { frappe.msgprint(__("To date is before From date.")); return; }
			if (v.to_date > today) { frappe.msgprint(__("Attendance cannot be marked for a future date. For planned leave use Apply leave.")); return; }
			let r;
			try {
				r = await call("hr_att_manual", { employee: String(v.emp).split(" – ")[0], kind: kind, leave_type: lt || "", from_date: v.from_date, to_date: v.to_date,
					reason: v.reason || "", replace: v.replace ? 1 : 0 });
			} catch (e) { return; }
			dlg.hide();
			const made = r.made || [], sk = r.skipped || [], er = r.errors || [];
			frappe.msgprint({ title: made.length ? __("Attendance saved") : __("Nothing marked"), indicator: er.length ? "orange" : made.length ? "green" : "orange",
				message: `${esc(r.employee_name)}: <b>${esc(r.label)}</b> marked for <b>${made.length}</b> day(s)${made.length ? " – " + made.map(dt).join(", ") : ""}.`
					+ (sk.length ? `<br><br>Skipped: ${sk.map((x) => esc(x.replace(/^(\d{4}-\d{2}-\d{2})/, (m) => dt(m)))).join(", ")}${sk.some((x) => x.indexOf("already") >= 0) ? `<br><span class="text-muted">To change a day that is already marked, tick “Replace attendance already marked”.</span>` : ""}` : "")
					+ (er.length ? `<br><br>Could not mark:<br>${er.map(esc).join("<br>")}` : "") });
			viewHr();
		},
	});
	dlg.show();
}
async function hrMark(el) {
	const f = el.dataset.f, t = el.dataset.t;
	frappe.confirm(__("Make staff Attendance from office punches for {0} to {1}? Days that already have attendance are skipped.", [dt(f), dt(t)]), async () => {
		frappe.dom.freeze(__("Marking attendance…"));
		try {
			const r = await call("hr_mark_att", { from_date: f, to_date: t });
			frappe.dom.unfreeze();
			frappe.msgprint({ title: __("Attendance marked"), indicator: r.errors && r.errors.length ? "orange" : "green",
				message: `<b>${r.made}</b> made (present ${r.present}, half day ${r.half}). Already marked: ${r.skipped}. No OUT punch: ${r.no_out}. Too short: ${r.short}.`
					+ (r.errors && r.errors.length ? `<br><br>Could not mark:<br>${r.errors.map(esc).join("<br>")}` : "") });
			viewHr();
		} catch (e) { frappe.dom.unfreeze(); }
	});
}

// ------------------------------------------------------------------ MY WORK (every employee) + HR employees / approvals
const ATT_REASON_HINT = {
	"Work From Home": "Worked from home all day",
	"On Duty": "Worked outside the office for the company (site, client, bank…)",
	"Forgot to Punch": "Came to office but missed the punch",
	"Client / Site Visit": "At a client or site the whole day",
	"Official Travel": "Travelling for company work",
	"Training / Meeting Outside": "Training, meeting or exam outside the office",
	"Mobile / GPS Problem": "Phone, camera or GPS did not work",
	"Other": "Write the reason below",
};
const reqPill = (r) => {
	if (r.docstatus === 1) return `<span class="pill green">Approved</span>`;
	if ((r.sbi_status || r.status) === "Rejected") return `<span class="pill red">Rejected</span>`;
	if (r.status === "Approved") return `<span class="pill green">Approved</span>`;
	return `<span class="pill orange">Waiting for HR</span>`;
};
function fileToJpeg(file, max) {
	return new Promise((ok, bad) => {
		const rd = new FileReader();
		rd.onerror = () => bad(new Error("Could not read the photo"));
		rd.onload = () => {
			const img = new Image();
			img.onerror = () => bad(new Error("This file is not a photo"));
			img.onload = () => {
				const k = Math.min(1, (max || 900) / Math.max(img.width, img.height));
				const c = document.createElement("canvas");
				c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
				c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
				ok(c.toDataURL("image/jpeg", 0.85));
			};
			img.src = rd.result;
		};
		rd.readAsDataURL(file);
	});
}
const val = (s) => ((q(s) || {}).value || "").trim();
const avatar = (img, name, cls) => img ? `<img class="av ${cls || ""}" src="${esc(img)}" alt="">`
	: `<span class="av ${cls || ""}">${esc(String(name || "?").trim().slice(0, 1).toUpperCase())}</span>`;

// one month of attendance for an employee (used by "My attendance" and by HR)
function monthHtml(d, hr) {
	const e = d.employee || {};
	const sm = d.summary || {};
	const hol = {};
	(d.holidays || []).forEach((x) => (hol[x.d] = x.description || "Holiday"));
	const lb = d.leave_balance || [];
	const back = Number(S.mBack || 0);
	let h = `<div class="emp-head">${avatar(e.image, e.employee_name, "big")}<div><h2 class="t">${esc(e.employee_name || "")}</h2>
		<div class="sub">${esc([e.employee_number ? "ID " + e.employee_number : "", e.designation, e.department].filter(Boolean).join(" · "))}</div></div>
		<div class="emp-mon"><button class="btn sm" data-act="m-back" data-b="${back + 1}">‹</button><b>${dt(d.from_date)} – ${dt(d.to_date)}</b>
		<button class="btn sm" data-act="m-back" data-b="${Math.max(0, back - 1)}" ${back ? "" : "disabled"}>›</button></div></div>
		<div class="tiles">
			<div class="tile"><div class="l">Days present</div><div class="v">${sm.present || 0}</div><div class="s">punched or marked present</div></div>
			<div class="tile"><div class="l">Hours worked</div><div class="v">${Number(sm.hours || 0).toFixed(1)}</div><div class="s">first IN to last OUT</div></div>
			<div class="tile"><div class="l">Late days</div><div class="v ${sm.late ? "neg" : ""}">${sm.late || 0}</div><div class="s">after start time + grace</div></div>
			<div class="tile"><div class="l">Leave left</div><div class="v">${lb.reduce((a, x) => a + Number(x.left || 0), 0)}</div>
				<div class="s">${lb.length ? lb.map((x) => esc(x.leave_type) + " " + Number(x.left)).join(" · ") : "no leave allocated"}</div></div>
		</div>`;
	if (!hr) h += `<div class="bar"><a class="btn pri" href="/sbi_office">${ICON("clock")} Punch IN / OUT</a>
		<button class="btn" data-go="me-att" data-m="me">Attendance request</button><button class="btn" data-go="me-leave" data-m="me">Leave request</button></div>`;
	if (hr && e.sbi_face_front) h += `<div class="box"><h3>Face record <span class="muted">taken in SBI Office at the first punch</span></h3><div class="faces">
		${["sbi_face_front", "sbi_face_left", "sbi_face_right"].map((k) => e[k] ? `<a href="${esc(e[k])}" target="_blank"><img src="${esc(e[k])}" alt=""></a>` : "").join("")}</div></div>`;
	// day by day
	h += `<div class="box"><h3>Day by day <span class="muted">tap a day to see each punch with photo and place</span></h3>`;
	const days = d.days || [];
	if (!days.length) h += `<div class="hint">No punches or attendance in this month yet.</div>`;
	else {
		h += `<table class="mday"><thead><tr><th>Date</th><th>In</th><th>Out</th><th class="r">Hours</th><th>Status</th></tr></thead><tbody>`;
		days.forEach((x, i) => {
			const st = x.att ? `<span class="pill ${/Present|Work/.test(x.att) ? "green" : /Absent/.test(x.att) ? "red" : "orange"}">${esc(x.att)}</span>`
				: x.first_in ? (x.last_out ? `<span class="pill">punched</span>` : `<span class="pill orange">no OUT</span>`) : "";
			h += `<tr class="click" data-act="m-day" data-i="${i}"><td><b>${dt(x.d)}</b> <span class="muted">${esc(frappe.datetime.str_to_obj(x.d).toLocaleDateString("en-IN", { weekday: "short" }))}</span>
				${hol[x.d] ? `<div class="muted">${esc(hol[x.d])}</div>` : ""}</td>
				<td>${esc(x.first_in || "–")}${x.late ? ` <span class="pill orange">late</span>` : ""}</td><td>${esc(x.last_out || "–")}</td>
				<td class="r">${x.hours ? Number(x.hours).toFixed(2) : "–"}</td><td>${st}${x.outside ? ` <span class="pill red">${x.outside} outside</span>` : ""}</td></tr>
				<tr class="mpun hide" data-day="${i}"><td colspan="5">${(x.punches || []).map((p) => `<div class="pun">
					${p.photo ? `<a href="${esc(p.photo)}" target="_blank"><img src="${esc(p.photo)}" alt=""></a>` : `<span class="nophoto">no photo</span>`}
					<div><span class="pill ${p.log_type === "IN" ? "green" : "red"}">${esc(p.log_type)}</span> <b>${esc(p.t)}</b>
					${p.distance ? ` <span class="muted">${kmTxt(p.distance)} from office</span>` : ""}${p.within === 0 ? ` <span class="pill red">outside</span>` : ""}
					<div class="muted">${esc(p.address || "")}</div>
					${p.latitude ? `<a href="https://maps.google.com/?q=${p.latitude},${p.longitude}" target="_blank">See on map ↗</a> <span class="muted">±${Math.round(p.accuracy || 0)} m</span>` : ""}
					${p.remarks ? `<div class="muted">Reason: ${esc(p.remarks)}</div>` : ""}</div></div>`).join("") || `<span class="muted">No punches – ${esc(x.att || "")}</span>`}</td></tr>`;
		});
		h += `</tbody></table>`;
	}
	h += `</div>`;
	h += reqTables(d, !hr);
	if ((d.slips || []).length) {
		h += `<div class="box"><h3>Salary slips</h3><table><thead><tr><th>Month</th><th class="r">Net pay</th><th></th></tr></thead><tbody>
			${d.slips.map((s) => `<tr><td>${dt(s.start_date)} – ${dt(s.end_date)}</td><td class="r"><b>${money(s.net_pay)}</b></td>
				<td class="r"><a href="/printview?doctype=Salary%20Slip&name=${encodeURIComponent(s.name)}&trigger_print=0" target="_blank">View / print ↗</a></td></tr>`).join("")}</tbody></table></div>`;
	}
	return h;
}
function attTable(ar, mine) {
	let h = `<div class="box"><h3>Attendance requests ${mine ? `<a class="muted" data-go="me-att" data-m="me">+ New request</a>` : ""}</h3>`;
	h += ar.length ? `<table><thead><tr><th>Dates</th><th>Reason</th><th>Status</th>${mine ? "<th></th>" : ""}</tr></thead><tbody>${ar.map((r) => `<tr>
		<td>${dt(r.from_date)}${String(r.to_date) !== String(r.from_date) ? " – " + dt(r.to_date) : ""}${r.half_day ? " <span class='muted'>(half day)</span>" : ""}</td>
		<td><b>${esc(r.reason)}</b><div class="muted">${esc(r.explanation)}</div>${r.hr_remarks ? `<div class="muted">HR: ${esc(r.hr_remarks)}</div>` : ""}</td><td>${reqPill(r)}</td>
		${mine ? `<td class="r">${r.docstatus === 0 && r.sbi_status !== "Rejected" ? `<a data-act="me-withdraw" data-k="att" data-n="${esc(r.name)}">Withdraw</a>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table>`
		: `<div class="hint">No attendance requests.</div>`;
	return h + `</div>`;
}
function leaveTable(lv, mine) {
	let h = `<div class="box"><h3>Leave requests ${mine ? `<a class="muted" data-go="me-leave" data-m="me">+ New leave</a>` : ""}</h3>`;
	h += lv.length ? `<table><thead><tr><th>Dates</th><th>Leave</th><th class="r">Days</th><th>Status</th>${mine ? "<th></th>" : ""}</tr></thead><tbody>${lv.map((r) => `<tr>
		<td>${dt(r.from_date)}${String(r.to_date) !== String(r.from_date) ? " – " + dt(r.to_date) : ""}</td><td><b>${esc(r.leave_type)}</b><div class="muted">${esc(r.description)}</div></td>
		<td class="r">${Number(r.total_leave_days || 0)}</td><td>${reqPill(r)}</td>
		${mine ? `<td class="r">${r.docstatus === 0 && r.status === "Open" ? `<a data-act="me-withdraw" data-k="leave" data-n="${esc(r.name)}">Withdraw</a>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table>`
		: `<div class="hint">No leave requests.</div>`;
	return h + `</div>`;
}
function reqTables(d, mine) {
	let h = attTable(d.att_requests || [], mine) + leaveTable(d.leaves || [], mine);
	const ch = d.changes || [];
	if (ch.length) h += `<div class="box"><h3>Changes to details</h3><table><tbody>${ch.map((c) => `<tr><td>${dt(c.creation)}</td><td>${esc(c.summary)}${c.hr_remarks ? `<div class="muted">HR: ${esc(c.hr_remarks)}</div>` : ""}</td>
		<td>${c.status === "Pending" ? `<span class="pill orange">Waiting for HR</span>` : c.status === "Approved" ? `<span class="pill green">Approved</span>` : `<span class="pill red">Rejected</span>`}</td>
		${mine ? `<td class="r">${c.status === "Pending" ? `<a data-act="me-withdraw" data-k="change" data-n="${esc(c.name)}">Withdraw</a>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
	return h;
}

async function viewMe() {
	S.here = viewMe; S.current = viewMe;
	setMenu("me");
	crumbs([["My work", null], ["My attendance", null]]);
	loading();
	S.mData = await call("me_home", { back: S.mBack || 0 });
	showView(monthHtml(S.mData, false));
}
async function meData() {
	if (!S.mData) S.mData = await call("me_home", { back: 0 });
	return S.mData;
}
async function viewMeAtt() {
	S.here = viewMeAtt; S.current = viewMeAtt;
	setMenu("me");
	crumbs([["My work", () => go("me", "me")], ["Attendance request", null]]);
	loading();
	S.mBack = 0; S.mData = null;
	const d = await meData();
	const reasons = d.att_reasons || ["Work From Home", "On Duty"];
	const today = frappe.datetime.get_today();
	showView(`<h2 class="t">Attendance request</h2>
		<div class="sub">Use this when you could not punch in SBI Office – HR will check and approve. Approved days count as present.</div>
		<div class="fm"><div class="t"><span class="num">1</span> Which day(s)</div><div class="g g4">
			<label>From<input type="date" id="ar-from" value="${today}" max="${frappe.datetime.add_days(today, 30)}"></label>
			<label>To<input type="date" id="ar-to" value="${today}"></label>
			<label class="chk"><input type="checkbox" id="ar-half"> Half day only</label></div></div>
		<div class="fm"><div class="t"><span class="num">2</span> Why</div><div class="opts">${reasons.map((r, i) => `<label class="opt"><input type="radio" name="ar-reason" value="${esc(r)}" ${i === 0 ? "checked" : ""}>
			<b>${esc(r)}</b><span>${esc(ATT_REASON_HINT[r] || "")}</span></label>`).join("")}</div>
			<label>Details (where you were, what work)<textarea id="ar-exp" rows="3" placeholder="e.g. At Velachery site for slab casting with the site engineer"></textarea></label></div>
		<div class="bar"><button class="btn pri big" data-act="ar-save">Send to HR</button></div>
		${attTable(d.att_requests || [], true)}`);
}
async function viewMeLeave() {
	S.here = viewMeLeave; S.current = viewMeLeave;
	setMenu("me");
	crumbs([["My work", () => go("me", "me")], ["Leave request", null]]);
	loading();
	S.mBack = 0; S.mData = null;
	const d = await meData();
	const lb = d.leave_balance || [];
	const types = d.leave_types || [];
	const today = frappe.datetime.get_today();
	showView(`<h2 class="t">Leave request</h2>
		<div class="sub">HR approves your leave. You can withdraw it until it is approved.</div>
		${lb.length ? `<div class="tiles">${lb.map((x) => `<div class="tile"><div class="l">${esc(x.leave_type)}</div><div class="v">${Number(x.left)}</div><div class="s">of ${Number(x.allocated)} · used ${Number(x.used)}</div></div>`).join("")}</div>`
			: `<div class="hint">HR has not given you leave for this year yet. You can still ask for Leave Without Pay.</div>`}
		<div class="fm"><div class="g g4">
			<label>Leave type<select id="lv-type">${types.map((t) => `<option ${lb.length && lb[0].leave_type === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
			<label>From<input type="date" id="lv-from" value="${today}"></label>
			<label>To<input type="date" id="lv-to" value="${today}"></label>
			<label class="chk"><input type="checkbox" id="lv-half"> Half day</label></div>
			<label>Reason<textarea id="lv-desc" rows="2" placeholder="e.g. Family function at native place"></textarea></label></div>
		<div class="bar"><button class="btn pri big" data-act="lv-save">Send to HR</button></div>
		${leaveTable(d.leaves || [], true)}`);
}
async function viewMeProfile() {
	S.here = viewMeProfile; S.current = viewMeProfile;
	setMenu("me");
	crumbs([["My work", () => go("me", "me")], ["My details", null]]);
	loading();
	const d = await call("me_profile");
	const e = d.employee || {};
	S.meNewPhoto = "";
	const inp = (f) => {
		const v = e[f.fieldname] === null || e[f.fieldname] === undefined ? "" : String(e[f.fieldname]);
		if (f.fieldtype === "Select") return `<select data-f="${f.fieldname}"><option></option>${String(f.options).split("\n").filter(Boolean).map((o) => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
		if (f.fieldtype === "Date") return `<input type="date" data-f="${f.fieldname}" value="${esc(v)}">`;
		if (/Text/.test(f.fieldtype)) return `<textarea data-f="${f.fieldname}" rows="2">${esc(v)}</textarea>`;
		return `<input data-f="${f.fieldname}" value="${esc(v)}">`;
	};
	showView(`<div class="emp-head">${avatar(e.image, e.employee_name, "big")}<div><h2 class="t">My details</h2>
		<div class="sub">${esc([e.employee_name, e.employee_number ? "ID " + e.employee_number : "", e.designation].filter(Boolean).join(" · "))}</div></div></div>
		${d.pending ? `<div class="warn">You already sent changes that HR has not checked yet. A new change is sent as another request.</div>` : ""}
		<div class="sub">Change what is wrong and press <b>Send to HR</b>. Your details change only after HR approves.</div>
		<div class="fm"><div class="t">Photo</div><div class="bar"><label class="btn">${ICON("upload")} Choose new photo<input type="file" id="me-photo" accept="image/*" class="hide"></label>
			<img id="me-photo-prev" class="av big hide" alt=""></div></div>
		<div class="fm"><div class="g g3">${(d.fields || []).map((f) => `<label>${esc(f.label)}${inp(f)}</label>`).join("")}</div></div>
		<div class="bar"><button class="btn pri big" data-act="me-prof-save">Send to HR</button></div>`);
	S.meOrig = {};
	R.querySelectorAll("[data-f]").forEach((x) => (S.meOrig[x.dataset.f] = x.value));
}
function viewMeSlips() {
	S.mBack = 0;
	viewMe().then(() => { const b = R.querySelectorAll("#view .box h3"); b.forEach((h) => { if (/Salary slips/.test(h.textContent)) h.scrollIntoView({ behavior: "smooth" }); }); });
}
function viewChangePw(first) {
	S.here = () => viewChangePw(first);
	if (!first) { setMenu("me"); crumbs([["My work", () => go("me", "me")], ["Change password", null]]); }
	const html = `<div class="pw-box"><h2 class="t">${first ? "Welcome! Set your own password" : "Change password"}</h2>
		<div class="sub">${first ? "You logged in with the default password. Choose a new one that only you know. After saving you will log in again with your user id and the new password." : "After saving you will log in again with the new password."}</div>
		<div class="fm"><label>New password<input type="password" id="pw1" autocomplete="new-password" placeholder="at least 8 letters and numbers"></label>
		<label>Type it again<input type="password" id="pw2" autocomplete="new-password"></label>
		<label class="chk"><input type="checkbox" id="pw-show"> Show password</label></div>
		<div class="bar"><button class="btn pri big" data-act="pw-save">Save new password</button></div>
		<div class="muted small">Use letters and numbers, for example Ravi@4521. Do not use the default password again.</div></div>`;
	if (first) {
		q("#lx").insertAdjacentHTML("beforeend", `<div class="pw-cover" id="pw-cover">${html}</div>`);
	} else showView(html);
}
async function pwSave(btn) {
	const a = (q("#pw1") || {}).value || "", b = (q("#pw2") || {}).value || "";
	if (a.length < 8) { frappe.msgprint(__("The new password must have at least 8 letters / numbers.")); return; }
	if (a !== b) { frappe.msgprint(__("The two passwords are not the same.")); return; }
	btn.disabled = true;
	try {
		await call("set_password", { new_password: a });
		frappe.msgprint({ title: __("Password changed"), indicator: "green", message: __("Please log in again with your user id and the new password.") });
		setTimeout(() => {
			frappe.call({ method: "logout" }).always(() => { window.location.href = "/login"; });
		}, 1800);
	} catch (e) { btn.disabled = false; }
}

// ---- HR: dashboard, employees, requests, letters
async function viewHrDash() {
	S.here = viewHrDash; S.current = viewHrDash;
	setMenu("hr");
	crumbs([["HR", null], ["HR dashboard", null]]);
	loading();
	const d = await call("emp_list", { q: "" });
	S.emps = d.employees || [];
	const act = S.emps.filter((e) => e.status === "Active");
	const punched = act.filter((e) => e.first_in || e.last_type);
	const inNow = act.filter((e) => e.last_type === "IN");
	const late = act.filter((e) => e.late);
	const onLeave = act.filter((e) => e.leave);
	const notYet = act.filter((e) => !e.first_in && !e.last_type && !e.leave);
	const p = d.pending || {};
	const pend = (p.att || 0) + (p.leave || 0) + (p.change || 0);
	let h = `<h2 class="t">HR dashboard <span class="muted">${dt(frappe.datetime.get_today())}</span></h2>
		<div class="tiles">
			<div class="tile go" data-act="hd-filter" data-f="all"><div class="l">Total employees</div><div class="v">${act.length}</div><div class="s">active · ${S.emps.length - act.length} left</div></div>
			<div class="tile go" data-act="hd-filter" data-f="present"><div class="l">Present today</div><div class="v">${punched.length}</div><div class="s">in office now ${inNow.length}</div></div>
			<div class="tile go" data-act="hd-filter" data-f="late"><div class="l">Late today</div><div class="v ${late.length ? "neg" : ""}">${late.length}</div></div>
			<div class="tile go" data-act="hd-filter" data-f="leave"><div class="l">On leave / request</div><div class="v">${onLeave.length}</div></div>
			<div class="tile go" data-act="hd-filter" data-f="absent"><div class="l">Not punched yet</div><div class="v ${notYet.length ? "neg" : ""}">${notYet.length}</div></div>
			<div class="tile go" data-go="hr-req" data-m="hr"><div class="l">Requests to approve</div><div class="v ${pend ? "neg" : ""}">${pend}</div>
				<div class="s">attendance ${p.att || 0} · leave ${p.leave || 0} · details ${p.change || 0}</div></div>
		</div>
		<div class="bar"><input id="hd-q" placeholder="Search name, ID No. or phone" style="max-width:280px">
			<button class="btn pri" data-act="emp-new">${ICON("plus")} Add employee</button><button class="btn" data-go="hr" data-m="hr">Attendance (day / month)</button>
			<button class="btn" data-go="report:Monthly Attendance Sheet" data-m="hr">Attendance report</button></div>
		<div class="box"><h3>Employees today <span class="muted" id="hd-lbl">all</span> <span class="muted">· tap a name for the month: punches with photo &amp; GPS, leave, requests</span></h3><div id="hd-list"></div></div>`;
	showView(h);
	S.hdFilter = "all";
	hdList();
}
function hdList() {
	const f = S.hdFilter || "all";
	const qq = ((q("#hd-q") || {}).value || "").toLowerCase();
	const L = (S.emps || []).filter((e) => {
		if (qq && (e.employee_name + " " + e.employee_number + " " + e.cell_number + " " + e.name).toLowerCase().indexOf(qq) < 0) return false;
		if (f === "all") return e.status === "Active" || qq;
		if (e.status !== "Active") return false;
		if (f === "present") return e.first_in || e.last_type;
		if (f === "late") return e.late;
		if (f === "leave") return e.leave;
		if (f === "absent") return !e.first_in && !e.last_type && !e.leave;
		return true;
	});
	const lbl = { all: "all", present: "present today", late: "late today", leave: "on leave", absent: "not punched yet" };
	if (q("#hd-lbl")) q("#hd-lbl").textContent = lbl[f] + " (" + L.length + ")";
	q("#hd-list").innerHTML = L.length ? `<table><thead><tr><th>Employee</th><th>ID No.</th><th>In</th><th>Out</th><th>Today</th><th>Login</th><th></th></tr></thead><tbody>
		${L.map((e) => `<tr class="click" data-act="emp-month" data-e="${esc(e.name)}"><td><div class="emp-cell">${avatar(e.image, e.employee_name)}<div><b>${esc(e.employee_name)}</b>
			<div class="muted">${esc(e.designation || "")}${e.status !== "Active" ? " · " + esc(e.status) : ""}</div></div></div></td>
			<td>${esc(e.employee_number || "–")}</td><td>${esc(e.first_in || "–")}${e.late ? ` <span class="pill orange">late</span>` : ""}</td><td>${esc(e.last_out || "–")}</td>
			<td>${e.leave ? `<span class="pill orange">${esc(e.leave)}</span>` : e.last_type === "IN" ? `<span class="pill green">in office</span>` : e.last_type ? `<span class="pill">left</span>` : `<span class="pill red">not punched</span>`}</td>
			<td>${e.username ? `<span class="muted">${esc(e.username)}</span>` : e.user_id ? `<span class="muted">${esc(e.user_id)}</span>` : `<span class="pill orange">no login</span>`}</td>
			<td class="r"><a data-act="emp-edit" data-e="${esc(e.name)}">Edit</a></td></tr>`).join("")}</tbody></table>` : `<div class="hint">Nobody here.</div>`;
}
async function viewEmpMonth(emp) {
	S.here = () => viewEmpMonth(emp); S.current = S.here;
	saveNav({ v: "empmonth", emp: emp });
	setMenu("hr");
	loading();
	const d = await call("emp_month", { employee: emp, back: S.mBack || 0 });
	S.mData = d;
	const e = d.employee || {};
	crumbs([["HR", () => viewHrDash()], ["HR dashboard", () => viewHrDash()], [e.employee_name || emp, null]],
		`<a class="hpill" data-act="emp-edit" data-e="${esc(emp)}">Edit employee</a>`);
	showView(monthHtml(d, true));
}
async function viewEmpForm(name) {
	S.here = () => viewEmpForm(name); S.current = S.here;
	saveNav({ v: "empform", name: name || "" });
	setMenu("hr");
	crumbs([["HR", () => viewHrDash()], ["Employees", () => viewHrDash()], [name ? "Edit employee" : "Add employee", null]]);
	loading();
	const d = await call("emp_get", { employee: name || "" });
	const e = d.employee || {};
	const L = d.login || {};
	S.empPhoto = "";
	const has = (f) => (d.fields || []).indexOf(f) >= 0;
	const v = (f) => esc(e[f] === null || e[f] === undefined ? "" : e[f]);
	const sel = (f, opts, label, req) => has(f) ? `<label>${label}${req ? " *" : ""}<select id="ef-${f}"><option></option>${opts.map((o) => `<option ${String(e[f] || "") === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>` : "";
	const inp = (f, label, type, req, ph) => has(f) ? `<label>${label}${req ? " *" : ""}<input id="ef-${f}" type="${type || "text"}" value="${v(f)}" placeholder="${esc(ph || "")}"></label>` : "";
	const ta = (f, label) => has(f) ? `<label>${label}<textarea id="ef-${f}" rows="2">${v(f)}</textarea></label>` : "";
	const mods = [["attendance", "Attendance only", "Punch, my attendance, leave and requests (everyone gets this)"], ["hr", "HR", "Employees, attendance, leave, payroll"],
		["crm", "CRM only", "Leads, opportunities, quotations (CRM menu)"], ["sales", "Sales + CRM", "Sales orders, invoices and CRM"], ["purchase", "Purchase", "Purchase orders and bills"], ["projects", "Projects", "Projects, BOQ, site cash"],
		["accounts", "Accounts", "Full accounts: cash, bank, GST, Tally"]];
	const on = L.modules || [];
	S.empFields = d.fields || [];
	showView(`<div class="emp-head"><label class="ph-pick">${e.image ? `<img id="ef-prev" class="av big" src="${esc(e.image)}" alt="">` : `<img id="ef-prev" class="av big hide" alt=""><span class="av big" id="ef-noph">${ICON("upload")}</span>`}
		<input type="file" id="ef-photo" accept="image/*" class="hide"><span class="muted small">${e.image ? "Change photo" : "Add photo *"}</span></label>
		<div><h2 class="t">${name ? esc(e.employee_name || name) : "Add employee"}</h2><div class="sub">${name ? esc(name) : "Fill the details, add the photo, and give a login if this person will use the app."}</div></div></div>
		<div class="fm"><div class="t"><span class="num">1</span> Employee</div><div class="g g4">
			${inp("employee_number", "Employee ID No.", "text", 1, "e.g. SBI-045")}${inp("first_name", "First name", "text", 1)}${inp("middle_name", "Middle name")}${inp("last_name", "Last name")}
			${sel("gender", d.genders || ["Male", "Female"], "Gender", 1)}${inp("date_of_birth", "Date of birth", "date", 1)}${inp("date_of_joining", "Date of joining", "date", 1)}
			${sel("company", d.companies || [], "Company", 1)}${sel("designation", d.designations || [], "Designation")}${sel("department", d.departments || [], "Department")}
			${inp("cell_number", "Mobile", "tel")}${inp("personal_email", "Personal e-mail", "email")}${sel("status", ["Active", "Inactive", "Suspended", "Left"], "Status")}
			${inp("relieving_date", "Relieving date", "date")}${inp("reason_for_leaving", "Reason for leaving")}</div></div>
		<div class="fm"><div class="t"><span class="num">2</span> Address, contact &amp; bank</div><div class="g g3">
			${ta("current_address", "Current address")}${ta("permanent_address", "Permanent address")}${sel("blood_group", ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"], "Blood group")}
			${inp("person_to_be_contacted", "Emergency contact name")}${inp("emergency_phone_number", "Emergency phone", "tel")}${inp("relation", "Relation")}
			${inp("bank_name", "Bank name")}${inp("bank_ac_no", "Bank A/c No.")}${inp("ifsc_code", "IFSC")}${S.hideAmt ? "" : inp("ctc", "CTC (yearly)", "number")}</div></div>
		<div class="fm"><div class="t"><span class="num">3</span> Login for Lite ERP and SBI Office</div>
			${L.user ? `<div class="hint">Login: <b>${esc(L.username || L.user)}</b> ${L.enabled ? `<span class="pill green">active</span>` : `<span class="pill red">disabled</span>`}
				${L.must_change ? `<span class="pill orange">must change password at next login</span>` : ""}
				<button class="btn sm" data-act="emp-reset-pw" data-e="${esc(name)}" title="Set the default password again; the person sets a new one at the next login">🔑 Reset password</button></div>` : ""}
			<label class="chk"><input type="checkbox" id="ef-login" ${L.user ? "checked" : ""}> ${L.user ? "Keep / update the login" : "Give this employee a login"}</label>
			<div id="ef-login-box" class="${L.user ? "" : "hide"}"><div class="g g4"><label>User id * <input id="ef-uname" value="${esc(L.username || "")}" placeholder="e.g. ravi or sbi045" autocapitalize="off"></label>
				<label>Password<input disabled value="${L.user ? "unchanged" : esc(d.default_pw || "") + " (first login only)"}"></label>
				${L.user ? `<label class="chk"><input type="checkbox" id="ef-disable"> Disable login</label>` : ""}</div>
				<div class="t" style="margin-top:8px">Allowed areas * <span class="muted small">choose at least one</span></div>
				<div class="opts">${mods.map((m) => `<label class="opt"><input type="checkbox" class="ef-mod" value="${m[0]}" ${m[0] === "attendance" ? "checked disabled" : on.indexOf(m[0]) >= 0 ? "checked" : ""}><b>${m[1]}</b><span>${m[2]}</span></label>`).join("")}</div>
				<div class="muted small">The person logs in with the user id (not e-mail) and the default password ${esc(d.default_pw || "")}, must set a new password, then logs in again. Lite ERP opens by itself.</div></div></div>
		<div class="bar"><button class="btn pri big" data-act="emp-save" data-e="${esc(name || "")}">Save employee</button>
			${name ? `<button class="btn" data-act="letter" data-f="SBI Appointment Order" data-e="${esc(name)}">Appointment order</button>
			<button class="btn" data-act="letter" data-f="SBI Relieving Order" data-e="${esc(name)}">Relieving order</button>
			<button class="btn" data-act="emp-month" data-e="${esc(name)}">Month attendance</button>
			<button class="btn" data-act="open" data-dt="Employee" data-name="${esc(name)}">Full employee form</button>` : ""}</div>`);
}
function empResetPw(btn) {
	const name = btn.dataset.e;
	frappe.confirm(__("Click <b>Yes</b> only if this person cannot log in (forgot the password / new login). Otherwise click <b>No</b>.<br><br><span class='text-muted'>Yes sets the default password; they set their own at the next login and sign in again on the SBI Office app.</span>"), async () => {
		btn.disabled = true;
		try {
			const r = await call("emp_reset_pw", { employee: name });
			frappe.msgprint({ title: __("Password reset"), indicator: "green", message: `User id: <b>${esc(r.username)}</b><br>Password: <b>${esc(r.password)}</b><br>
				Site: ${esc(window.location.origin)}<br><br>They log in with the user id (or e-mail) and this password, then set their own password.` });
			viewEmpForm(name);
		} catch (e) { btn.disabled = false; }
	});
}
async function empSave(btn) {
	const name = btn.dataset.e || "";
	const vals = {};
	(S.empFields || []).forEach((f) => { const x = q("#ef-" + f); if (x) vals[f] = x.value.trim(); });
	const login = q("#ef-login") && q("#ef-login").checked;
	const mods = Array.from(R.querySelectorAll(".ef-mod:checked")).map((x) => x.value);
	if (!name && !vals.employee_number) { frappe.msgprint(__("Employee ID No. is needed.")); return; }
	if (!name && !S.empPhoto) { frappe.msgprint(__("Add the employee photo (tap the round picture).")); return; }
	if (login && !val("#ef-uname")) { frappe.msgprint(__("Type the user id for the login.")); return; }
	if (login && !mods.length) { frappe.msgprint(__("Choose at least one allowed area.")); return; }
	btn.disabled = true;
	try {
		const r = await call("emp_save", { employee: name, values: JSON.stringify(vals), photo: S.empPhoto || "",
			create_login: login ? 1 : 0, username: val("#ef-uname"), modules: JSON.stringify(mods),
			reset_password: q("#ef-reset") && q("#ef-reset").checked ? 1 : 0, disable_login: q("#ef-disable") && q("#ef-disable").checked ? 1 : 0 });
		const L = r.login || {};
		frappe.msgprint({ title: __("Employee saved"), indicator: "green", message: `<b>${esc(r.employee)}</b> saved.` +
			(L.password ? `<br><br>Login user id: <b>${esc(L.username)}</b><br>Password: <b>${esc(L.password)}</b><br>Site: ${esc(window.location.origin)}<br>They must set their own password at the first login.` : "") +
			(L.disabled ? "<br>Login disabled." : "") });
		viewEmpForm(r.employee);
	} catch (e) { btn.disabled = false; }
}
async function viewReqs(tab) {
	S.reqTab = tab || S.reqTab || "att";
	S.here = () => viewReqs(); S.current = S.here;
	setMenu("hr");
	crumbs([["HR", () => viewHrDash()], ["Requests to approve", null]]);
	loading();
	const d = await call("req_list");
	const att = d.att || [], lv = d.leave || [], ch = d.change || [];
	const pa = att.filter((r) => r.docstatus === 0 && r.sbi_status !== "Rejected").length;
	const pl = lv.filter((r) => r.docstatus === 0 && r.status === "Open").length;
	const pc = ch.filter((r) => r.status === "Pending").length;
	const tabs = [["att", "Attendance requests", pa], ["leave", "Leave requests", pl], ["change", "Detail changes", pc]];
	let h = `<h2 class="t">Requests to approve</h2><div class="seg">${tabs.map((t) => `<a class="${S.reqTab === t[0] ? "on" : ""}" data-act="req-tab" data-t="${t[0]}">${t[1]}${t[2] ? ` <span class="pill orange">${t[2]}</span>` : ""}</a>`).join("")}</div>`;
	const btns = (k, n, open) => open ? `<div class="req-act"><input class="req-rem" data-n="${esc(n)}" placeholder="Remark (optional)">
		<button class="btn sm pri" data-act="req-do" data-k="${k}" data-n="${esc(n)}" data-do="approve">${ICON("check")} Approve</button>
		<button class="btn sm" data-act="req-do" data-k="${k}" data-n="${esc(n)}" data-do="reject">Reject</button></div>` : "";
	const who = (r) => `<a data-act="emp-month" data-e="${esc(r.employee)}"><b>${esc(r.employee_name || r.employee)}</b></a>`;
	if (S.reqTab === "att") {
		h += att.length ? `<div class="box"><table><thead><tr><th>Employee</th><th>Dates</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>${att.map((r) => `<tr>
			<td>${who(r)}<div class="muted">${dt(r.creation)}</div></td><td>${dt(r.from_date)}${r.to_date !== r.from_date ? " – " + dt(r.to_date) : ""}${r.half_day ? " (half)" : ""}</td>
			<td><b>${esc(r.reason)}</b><div class="muted">${esc(r.explanation)}</div>${r.hr_remarks ? `<div class="muted">HR: ${esc(r.hr_remarks)}</div>` : ""}</td><td>${reqPill(r)}</td>
			<td>${btns("att", r.name, r.docstatus === 0 && r.sbi_status !== "Rejected")}</td></tr>`).join("")}</tbody></table></div>` : `<div class="hint">No attendance requests.</div>`;
	} else if (S.reqTab === "leave") {
		h += lv.length ? `<div class="box"><table><thead><tr><th>Employee</th><th>Dates</th><th>Leave</th><th class="r">Days</th><th>Status</th><th></th></tr></thead><tbody>${lv.map((r) => `<tr>
			<td>${who(r)}<div class="muted">${dt(r.creation)}</div></td><td>${dt(r.from_date)}${String(r.to_date) !== String(r.from_date) ? " – " + dt(r.to_date) : ""}</td>
			<td><b>${esc(r.leave_type)}</b><div class="muted">${esc(r.description)}</div></td><td class="r">${Number(r.total_leave_days || 0)}</td><td>${reqPill(r)}</td>
			<td>${btns("leave", r.name, r.docstatus === 0 && r.status === "Open")}</td></tr>`).join("")}</tbody></table></div>` : `<div class="hint">No leave requests.</div>`;
	} else {
		h += ch.length ? ch.map((c) => `<div class="box"><h3>${who(c)} <span class="muted">${dt(c.creation)}</span>
			${c.status === "Pending" ? `<span class="pill orange">Waiting</span>` : c.status === "Approved" ? `<span class="pill green">Approved</span>` : `<span class="pill red">Rejected</span>`}</h3>
			<table><thead><tr><th>Detail</th><th>Now</th><th>New</th></tr></thead><tbody>${(c.items || []).map((x) => `<tr><td>${esc(x.label)}</td><td class="muted">${esc(x.old || "–")}</td><td><b>${esc(x.new || "–")}</b></td></tr>`).join("")}
			${c.new_photo ? `<tr><td>Photo</td><td></td><td><a href="${esc(c.new_photo)}" target="_blank"><img class="thumb" src="${esc(c.new_photo)}" alt=""></a></td></tr>` : ""}</tbody></table>
			${c.hr_remarks ? `<div class="muted">HR: ${esc(c.hr_remarks)}</div>` : ""}${btns("change", c.name, c.status === "Pending")}</div>`).join("") : `<div class="hint">No detail changes.</div>`;
	}
	showView(h);
}
async function reqDo(el) {
	const rem = (R.querySelector(`.req-rem[data-n="${CSS.escape(el.dataset.n)}"]`) || {}).value || "";
	if (el.dataset.do === "reject" && !rem.trim()) { frappe.msgprint(__("Write a remark saying why it is rejected.")); return; }
	el.disabled = true;
	try {
		await call("req_action", { kind: el.dataset.k, name: el.dataset.n, do: el.dataset.do, remarks: rem.trim() });
		frappe.show_alert({ message: el.dataset.do === "approve" ? __("Approved") : __("Rejected"), indicator: el.dataset.do === "approve" ? "green" : "orange" });
		viewReqs();
	} catch (e) { el.disabled = false; }
}
async function pickEmployee(title, next) {
	S.here = () => pickEmployee(title, next);
	setMenu("hr");
	crumbs([["HR", () => viewHrDash()], [title, null]]);
	loading();
	const d = await call("emp_list", { q: "" });
	S.emps = d.employees || [];
	S.onEmp = next;
	showView(`<h2 class="t">${esc(title)}</h2><div class="sub">Pick the employee.</div>
		<div class="bar"><input id="pe-q" placeholder="Search name or ID No." style="max-width:280px"></div><div class="box" id="pe-list"></div>`);
	peList();
}
function peList() {
	const qq = ((q("#pe-q") || {}).value || "").toLowerCase();
	const L = (S.emps || []).filter((e) => !qq || (e.employee_name + " " + e.employee_number + " " + e.name).toLowerCase().indexOf(qq) >= 0);
	q("#pe-list").innerHTML = `<table><tbody>${L.map((e) => `<tr class="click" data-act="pe-pick" data-e="${esc(e.name)}"><td><div class="emp-cell">${avatar(e.image, e.employee_name)}
		<div><b>${esc(e.employee_name)}</b><div class="muted">${esc([e.employee_number, e.designation, e.status !== "Active" ? e.status : ""].filter(Boolean).join(" · "))}</div></div></div></td></tr>`).join("")}</tbody></table>`;
}
function openLetter(fmt, emp) {
	window.open("/printview?doctype=Employee&name=" + encodeURIComponent(emp) + "&format=" + encodeURIComponent(fmt) + "&no_letterhead=0&trigger_print=0", "_blank");
}

// ------------------------------------------------------------------ CRM: leads → opportunities → quotations → orders, any one makes the next
const CRM_MAP = {
	"Lead>Opportunity": "erpnext.crm.doctype.lead.lead.make_opportunity",
	"Lead>Quotation": "erpnext.crm.doctype.lead.lead.make_quotation",
	"Lead>Customer": "erpnext.crm.doctype.lead.lead.make_customer",
	"Opportunity>Quotation": "erpnext.crm.doctype.opportunity.opportunity.make_quotation",
	"Opportunity>Customer": "erpnext.crm.doctype.opportunity.opportunity.make_customer",
	"Quotation>Sales Order": "erpnext.selling.doctype.quotation.quotation.make_sales_order",
	"Sales Order>Project": "erpnext.selling.doctype.sales_order.sales_order.make_project",
	"Sales Order>Sales Invoice": "erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice",
};
// what can be made from each kind of record
const CRM_TARGETS = {
	Lead: ["Opportunity", "Quotation", "Customer", "Project"],
	Opportunity: ["Quotation", "Customer", "Project", "Sales Order"],
	Quotation: ["Sales Order", "Project"],
	"Sales Order": ["Sales Invoice", "Project", "Purchase Order", "Opportunity", "Quotation"],
	Project: ["Lead", "Opportunity", "Quotation", "Sales Order", "Purchase Order", "Sales Invoice"],
};
const CRM_WORD = { "Sales Order": "Sales order", "Sales Invoice": "Bill", "Purchase Order": "Purchase order" };
function mkChips(dt, r) {
	const ren = ["Lead", "Opportunity", "Quotation", "Sales Order"].indexOf(dt) >= 0 ? `<a class="mkc ren" data-act="crm-ren" data-dt="${esc(dt)}" data-name="${esc(r.name)}" title="Rename the ID">✎ Rename ID</a>` : "";
	return `<div class="mk">${ren}${CRM_TARGETS[dt].filter((t) => !(t === "Project" && r.project)).map((t) => `<a class="mkc" data-act="mk" data-src="${esc(dt)}" data-n="${esc(r.name)}" data-t="${esc(t)}"
		data-p="${esc(r.project || "")}" data-c="${esc(r.customer || (r.quotation_to === "Customer" || r.opportunity_from === "Customer" ? r.party_name : "") || "")}"
		data-cn="${esc(r.customer_name || r.company_name || r.lead_name || r.project_name || "")}" data-ds="${r.docstatus || 0}">+ ${esc(CRM_WORD[t] || t)}</a>`).join("")}</div>`;
}
// open an ERPNext "make" (mapped) document inside the page, then fill a few more fields
async function frameMapped(method, source, extra, back, label) {
	crumbs((back || []).concat([[label || "New", null]]), openTabLink());
	showFrame();
	const fz = frappe.dom.freeze(__("Opening…"));
	try {
		const w = await frameWin();
		const before = w.cur_frm ? w.cur_frm.docname : "";
		w.frappe.model.open_mapped_doc({ method: method, source_name: source });
		const frm = await waitFor(() => (w.cur_frm && w.cur_frm.is_new() && w.cur_frm.docname !== before ? w.cur_frm : null), 30000);
		await sleep(300);
		for (const k of Object.keys(extra || {})) {
			if (!extra[k] || !frm.fields_dict[k] || frm.doc[k]) continue;
			await frm.set_value(k, extra[k]);
		}
		return frm;
	} catch (e) {
		frappe.msgprint(__("Could not open the new document. Please try again."));
		throw e;
	} finally {
		frappe.dom.unfreeze();
	}
}
async function crmMake(el) {
	const src = el.dataset.src, name = el.dataset.n, t = el.dataset.t;
	const proj = el.dataset.p || (src === "Project" ? name : ""), cust = el.dataset.c || "", cname = el.dataset.cn || "";
	const back = [["CRM", () => go("crm", "crm")]];
	const company = S.company || "";
	const key = src + ">" + t;
	if (t === "Sales Order" && proj) {
		// a project has one sales order: open it instead of making another
		let ex = null;
		try { ex = ((await call("project_so", { project: proj })).orders || [])[0] || null; } catch (e) { /* ignore */ }
		if (ex) {
			frappe.show_alert({ message: __("This project already has sales order {0}. Opening it.", [ex.name]), indicator: "blue" }, 6);
			return frameForm("Sales Order", ex.name, back);
		}
	}
	if (key === "Quotation>Sales Order" && Number(el.dataset.ds) !== 1) {
		frappe.msgprint(__("Submit the quotation first (open it and press Submit), then make the sales order."));
		return frameForm("Quotation", name, back);
	}
	if (key === "Sales Order>Sales Invoice" && proj) return viewMilestones(findProject(proj));
	if (CRM_MAP[key]) {
		const extra = { company: company };
		if (proj) { extra.sbi_project = proj; extra.project = proj; }
		return frameMapped(CRM_MAP[key], name, extra, back, "New " + t + " from " + name);
	}
	if (t === "Sales Order" || t === "Purchase Order") {
		if (proj) return viewOrderForm(findProject(proj), t === "Sales Order" ? "sales" : "purchase");
		if (t === "Sales Order") return frameNew("Sales Order", { company: company, customer: cust }, null, back);
		return frameNew("Purchase Order", { company: company }, null, back);
	}
	if (t === "Sales Invoice") {
		if (proj) return viewMilestones(findProject(proj));
		return frameNew("Sales Invoice", { company: company, customer: cust }, null, back);
	}
	if (t === "Project") return viewProjectNew(src === "Lead" ? { lead: name } : src === "Sales Order" ? { so: name } : {});
	if (t === "Lead") return viewLead(null, { company_name: cname, sbi_project: proj });
	if (t === "Opportunity") return frameNew("Opportunity", cust ? { opportunity_from: "Customer", party_name: cust, sbi_project: proj, company: company }
		: { sbi_project: proj, company: company }, null, back);
	if (t === "Quotation") return frameNew("Quotation", cust ? { quotation_to: "Customer", party_name: cust, sbi_project: proj, company: company }
		: { sbi_project: proj, company: company }, null, back);
	frappe.msgprint(__("Not possible from here."));
}
// ---- CRM lead form: 1 customer · 2 status · 3 construction work · 4 activity log · 5 created by
const LEAD_COLORS = { Blue: "#2563eb", Orange: "#d97706", Green: "#16a34a", Red: "#dc2626", Grey: "#6b7280", Purple: "#7c3aed", Yellow: "#ca8a04", Pink: "#db2777" };
function leadArea(r) {
	const l = Number(r.length || 0), w = Number(r.width || 0);
	return l && w ? Math.round(l * w * (r.unit === "m" ? 10.7639 : 1) * 100) / 100 : 0;
}
async function viewLead(name, preset) {
	S.here = () => viewLead(name, preset); S.current = S.here;
	saveNav({ v: "lead", n: name || "" });
	setMenu("crm");
	crumbs([["CRM", () => go("crm", "crm")], [name ? "Lead " + name : "New lead", null]],
		name ? `<a class="hpill" data-act="open-desk" data-dt="Lead" data-name="${esc(name)}">Open full form</a>` : "");
	loading();
	const d = await call("lead_get", { name: name || "" });
	const L = d.lead || Object.assign({ structures: [], activities: [], lead_owner: d.me.user, created_by: d.me }, preset || {});
	if (!L.structures.length) L.structures.push({ structure: "Building 1", work_type: "", unit: "ft" });
	S.lead = { d: d, L: L, newActs: [] };
	const projOpts = projectsForCompany().map((p) => `<option value="${esc(p.name)}" ${L.sbi_project === p.name ? "selected" : ""}>${esc(pLabel(p))}</option>`).join("");
	const C = L.created_by || {};
	showView(`<h2 class="t ldh">${name ? esc(L.company_name || L.first_name || name) : "New lead"} ${name ? `<span class="muted small">${esc(L.status || "")}</span><span class="cid">${esc(name)}</span>` : ""}</h2>
		<div class="fm lead">
			<h3 class="lsec">1 · Customer</h3>
			<div class="g g3">
				<label>Customer organisation name<input id="ld-org" value="${esc(L.company_name || "")}" placeholder="Company / client name"></label>
				<label>Contact person<input id="ld-person" value="${esc(L.first_name && L.first_name !== L.company_name ? L.first_name : "")}" placeholder="Name"></label>
				<label>Designation<input id="ld-desig" value="${esc(L.job_title || "")}" placeholder="e.g. Purchase Manager"></label>
				<label>Mobile no. 1<input id="ld-mob1" type="tel" value="${esc(L.mobile_no || "")}"></label>
				<label>Mobile no. 2<input id="ld-mob2" type="tel" value="${esc(L.phone || "")}"></label>
				<label>Email id<input id="ld-email" type="email" value="${esc(L.email_id || "")}"></label>
				<label>City / site location<input id="ld-city" value="${esc(L.city || "")}"></label>
				${d.has_extra ? `<label>Project / enquiry name<input id="ld-ptitle" value="${esc(L.sbi_project_title || "")}" placeholder="e.g. Warehouse at Oragadam"></label>
				<label>Enquiry date<input id="ld-edate" type="date" value="${esc(L.sbi_enquiry_date || (name ? "" : frappe.datetime.get_today()))}"></label>
				<label>Second contact person<input id="ld-c2name" value="${esc(L.sbi_contact2_name || "")}"></label>
				<label>Second contact mobile<input id="ld-c2mob" type="tel" value="${esc(L.sbi_contact2_mobile || "")}"></label>` : ""}
				<label>Project (if already made)<select id="ld-proj"><option value="">—</option>${projOpts}</select></label>
			</div>
			<h3 class="lsec">2 · Status of the lead</h3>
			<div class="lstages">${(d.stages || []).map((s) => `<a class="lst ${L.sbi_lead_stage === s.name ? "on" : ""}" data-act="ld-stage" data-s="${esc(s.name)}" data-lost="${s.is_lost ? 1 : 0}"
				style="--c:${LEAD_COLORS[s.indicator_color] || "#6b7280"}">${esc(s.name)}</a>`).join("")}</div>
			<label id="ld-lostbox" class="${(d.stages || []).some((s) => s.is_lost && s.name === L.sbi_lead_stage) ? "" : "hide"}">Why was it lost?<textarea id="ld-lost" rows="2">${esc(L.sbi_lost_reason || "")}</textarea></label>
			${L.sbi_next_followup ? `<div class="muted small">Next follow-up: <b>${dt(L.sbi_next_followup)}</b></div>` : ""}
			<h3 class="lsec">3 · Construction work</h3>
			${d.has_work ? `<div id="ld-work"></div>` : `<div class="warn">Run the Lite ERP update once to add the construction details to leads.</div>`}
			<h3 class="lsec">4 · Activity log</h3>
			<div id="ld-acts"></div>
			${d.has_extra ? `<h3 class="lsec">5 · Reference and other details</h3>
			<div class="g g3">
				<label>Lead came through<select id="ld-rtype"><option value="">—</option>${(d.ref_types || []).map((t) => `<option ${L.sbi_ref_type === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
				<label>Referred by (name)<input id="ld-rname" value="${esc(L.sbi_ref_name || "")}" placeholder="Who gave this lead"></label>
				<label>Referrer mobile<input id="ld-rmob" type="tel" value="${esc(L.sbi_ref_mobile || "")}"></label>
				<label>Architect / consultant<input id="ld-arch" value="${esc(L.sbi_architect_name || "")}"></label>
				<label>Architect mobile<input id="ld-archmob" type="tel" value="${esc(L.sbi_architect_mobile || "")}"></label>
				<label>Architect email<input id="ld-archmail" type="email" value="${esc(L.sbi_architect_email || "")}"></label>
				<label>Old enquiry / project ID<input id="ld-oldid" value="${esc(L.sbi_old_ref_no || "")}" placeholder="e.g. EQ001-23/24 or CRN-A0145"></label>
				<label class="span2">Remarks<textarea id="ld-rem" rows="2" placeholder="Anything else about this enquiry">${esc(L.sbi_lead_remarks || "")}</textarea></label>
			</div>` : ""}
			<h3 class="lsec">${d.has_extra ? 6 : 5} · Created by (SBI)</h3>
			<div class="g g3">
				<div class="lby"><div class="muted small">${name ? "Created by" : "Will be saved as created by"}</div><b>${esc(C.full_name || C.user || "")}</b>
					<div class="small">${esc(C.email || "")}${C.mobile ? " · " + esc(C.mobile) : ""}</div>
					<div class="small muted">${esc([C.designation, C.department].filter(Boolean).join(" · "))}${name ? " · on " + dt(L.creation) : ""}</div></div>
				<label>Lead owner (who follows it up)<select id="ld-owner">${(d.users || []).map((u) => `<option value="${esc(u.name)}" ${u.name === (L.lead_owner || d.me.user) ? "selected" : ""}>${esc(u.full_name || u.name)}</option>`).join("")}</select></label>
			</div>
		</div>
		<div class="bar"><button class="btn pri big" data-act="ld-save">Save lead</button>
			${name ? `<button class="btn" data-act="mk" data-src="Lead" data-n="${esc(name)}" data-t="Opportunity" data-cn="${esc(L.company_name || "")}" data-p="${esc(L.sbi_project || "")}">+ Opportunity</button>
			<button class="btn" data-act="mk" data-src="Lead" data-n="${esc(name)}" data-t="Quotation" data-cn="${esc(L.company_name || "")}" data-p="${esc(L.sbi_project || "")}">+ Quotation</button>` : ""}
			<button class="btn" data-act="ld-back">Back to CRM board</button></div>`);
	leadWorkRender();
	leadActsRender();
}
function leadWorkRead() {
	R.querySelectorAll("#ld-work tr[data-w]").forEach((tr) => {
		const r = S.lead.L.structures[Number(tr.dataset.w)];
		["structure", "work_type", "work_other", "unit", "length", "width", "height", "area_sqft", "remarks"].forEach((k) => { const el = tr.querySelector(".w-" + k); if (el) r[k] = el.value; });
		r.man = tr.querySelector(".w-area_sqft").dataset.man === "1";
	});
}
function leadWorkRender() {
	const box = q("#ld-work");
	if (!box) return;
	const T = S.lead.d.types || [];
	box.innerHTML = `<table class="mst ldw"><thead><tr><th>#</th><th>Building / structure</th><th>Type of work</th><th>Unit</th><th class="r">Length</th><th class="r">Width</th><th class="r">Height</th><th class="r">Area (sq ft)</th><th>Remarks</th><th></th></tr></thead><tbody>
		${S.lead.L.structures.map((r, i) => `<tr data-w="${i}"><td>${i + 1}</td>
			<td><input class="ms-in w-structure" value="${esc(r.structure || "")}" placeholder="Building ${i + 1}"></td>
			<td><select class="ms-in w-work_type"><option value="">—</option>${T.map((t) => `<option ${r.work_type === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
				<input class="ms-in w-work_other ${r.work_type === "Others" ? "" : "hide"}" value="${esc(r.work_other || "")}" placeholder="What work?"></td>
			<td><select class="ms-in w-unit"><option value="ft" ${r.unit !== "m" ? "selected" : ""}>ft</option><option value="m" ${r.unit === "m" ? "selected" : ""}>m</option></select></td>
			<td class="r"><input class="ms-in q w-length" type="number" min="0" step="0.01" value="${r.length || ""}"></td>
			<td class="r"><input class="ms-in q w-width" type="number" min="0" step="0.01" value="${r.width || ""}"></td>
			<td class="r"><input class="ms-in q w-height" type="number" min="0" step="0.01" value="${r.height || ""}"></td>
			<td class="r"><input class="ms-in q w-area_sqft" type="number" min="0" step="0.01" value="${r.area_sqft || ""}" data-man="${r.man ? 1 : 0}" title="Length × width; type to change"></td>
			<td><input class="ms-in w-remarks" value="${esc(r.remarks || "")}" placeholder="optional"></td>
			<td><button class="btn sm ghost" data-act="ldw-del" data-i="${i}">✕</button></td></tr>`).join("")}</tbody></table>
		<div class="bar"><button class="btn sm" data-act="ldw-add">＋ Add building / structure</button><span id="ldw-tot" class="mstot ok"></span></div>`;
	leadWorkTotals();
}
function leadWorkTotals() {
	let t = 0;
	const types = [];
	R.querySelectorAll("#ld-work tr[data-w]").forEach((tr) => {
		const ar = tr.querySelector(".w-area_sqft");
		if (ar.dataset.man !== "1") {
			const a = leadArea({ length: tr.querySelector(".w-length").value, width: tr.querySelector(".w-width").value, unit: tr.querySelector(".w-unit").value });
			ar.value = a || "";
		}
		t += Number(ar.value || 0);
		const wt = tr.querySelector(".w-work_type").value;
		tr.querySelector(".w-work_other").classList.toggle("hide", wt !== "Others");
		const lab = wt === "Others" ? (tr.querySelector(".w-work_other").value || "Others") : wt;
		if (lab && types.indexOf(lab) < 0) types.push(lab);
	});
	const el = q("#ldw-tot");
	if (el) el.textContent = (types.length ? types.join(" / ") + " · " : "") + "Total " + (Math.round(t * 100) / 100).toLocaleString("en-IN") + " sq ft";
}
function leadActsRender() {
	const box = q("#ld-acts");
	if (!box) return;
	const d = S.lead.d, A = (S.lead.L.activities || []).slice().reverse();
	const pend = S.lead.newActs;
	if (!d.has_acts) { box.innerHTML = `<div class="warn">The activity log needs the SBI Projects app on the site.</div>`; return; }
	box.innerHTML = `<div class="g g3 ldnew">
			<label>Activity<select id="la-type"><option value="">—</option>${(d.acts || []).map((a) => `<option>${esc(a)}</option>`).join("")}</select></label>
			<label>Date<input id="la-date" type="date" value="${frappe.datetime.get_today()}"></label>
			<label>Next follow-up date<input id="la-ndate" type="date"></label>
			<label class="span2">What happened<input id="la-rem" placeholder="e.g. Met the client at site, shared PEB drawing"></label>
			<label>Next action<input id="la-next" placeholder="e.g. Send quotation"></label></div>
		<div class="bar"><button class="btn sm" data-act="la-add">＋ Add to log</button><span class="muted small">Activities are saved with the lead. Some activities move the status forward (for example Site Visit, Quotation Sent).</span></div>
		${pend.length || A.length ? `<table class="mst ldlog"><thead><tr><th>Date</th><th>Activity</th><th>What happened</th><th>Next</th><th>By</th></tr></thead><tbody>
			${pend.map((a, i) => `<tr class="pend"><td>${dt(a.activity_date)}</td><td>${esc(a.activity_type || "")}</td><td>${esc(a.remarks || "")}</td>
				<td>${esc(a.next_action || "")}${a.next_action_date ? " · " + dt(a.next_action_date) : ""}</td><td><span class="pill orange">not saved</span> <a data-act="la-del" data-i="${i}">✕</a></td></tr>`).join("")}
			${A.map((a) => `<tr><td>${dt(a.activity_date)}</td><td>${esc(a.activity_type || "")}</td><td>${esc(a.remarks || "")}</td>
				<td>${esc(a.next_action || "")}${a.next_action_date ? " · " + dt(a.next_action_date) : ""}</td><td>${esc(a.done_by_name || a.done_by || "")}</td></tr>`).join("")}</tbody></table>` : `<div class="hint">No activity yet.</div>`}`;
}
function leadActAdd() {
	const a = { activity_type: val("#la-type"), activity_date: val("#la-date") || frappe.datetime.get_today(), remarks: val("#la-rem"), next_action: val("#la-next"), next_action_date: val("#la-ndate") };
	if (!a.activity_type && !a.remarks) return frappe.msgprint(__("Pick the activity or write what happened."));
	leadWorkRead();
	S.lead.newActs.unshift(a);
	leadActsRender();
}
async function leadSave(btn) {
	leadWorkRead();
	const la = { activity_type: val("#la-type"), activity_date: val("#la-date"), remarks: val("#la-rem"), next_action: val("#la-next"), next_action_date: val("#la-ndate") };
	if (la.activity_type || la.remarks) S.lead.newActs.unshift(la);  // typed but "Add to log" not clicked
	const on = q(".lstages .lst.on");
	const data = { name: S.lead.L.name || "", company_name: val("#ld-org"), first_name: val("#ld-person"), job_title: val("#ld-desig"), mobile_no: val("#ld-mob1"),
		phone: val("#ld-mob2"), email_id: val("#ld-email"), city: val("#ld-city"), sbi_project: val("#ld-proj"), lead_owner: val("#ld-owner"),
		sbi_lead_stage: on ? on.dataset.s : "", sbi_lost_reason: val("#ld-lost"),
		sbi_project_title: val("#ld-ptitle"), sbi_enquiry_date: val("#ld-edate"), sbi_contact2_name: val("#ld-c2name"), sbi_contact2_mobile: val("#ld-c2mob"),
		sbi_ref_type: val("#ld-rtype"), sbi_ref_name: val("#ld-rname"), sbi_ref_mobile: val("#ld-rmob"), sbi_architect_name: val("#ld-arch"),
		sbi_architect_mobile: val("#ld-archmob"), sbi_architect_email: val("#ld-archmail"), sbi_old_ref_no: val("#ld-oldid"), sbi_lead_remarks: val("#ld-rem"), structures: S.lead.L.structures, new_activities: S.lead.newActs.slice().reverse() };
	if (!data.company_name && !data.first_name) return frappe.msgprint(__("Give the customer organisation name or the contact person."));
	if (on && on.dataset.lost === "1" && !data.sbi_lost_reason) return frappe.msgprint(__("Write why the lead was lost."));
	btn.disabled = true;
	try {
		const r = await call("lead_save", { data: JSON.stringify(data) });
		frappe.show_alert({ message: __("Lead {0} saved", [r.name]), indicator: "green" }, 5);
		viewLead(r.name);
	} catch (e) { btn.disabled = false; }
}
// CRM board: sort a column by ID (natural order: CRM-A9 before CRM-A10); none → lowest first → highest first → none
function crmSortOf(dt) {
	if (!S.crmSort) { try { S.crmSort = JSON.parse(localStorage.getItem("lx-crm-sort") || "{}"); } catch (e) { S.crmSort = {}; } }
	return S.crmSort[dt] || "";
}
function crmSorted(rows, so) {
	if (!so) return rows;
	const c = rows.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: "base" }));
	return so === "desc" ? c.reverse() : c;
}
function crmSortToggle(dt) {
	const cur = crmSortOf(dt);
	S.crmSort[dt] = cur === "" ? "asc" : cur === "asc" ? "desc" : "";
	try { localStorage.setItem("lx-crm-sort", JSON.stringify(S.crmSort)); } catch (e) { /* ignore */ }
	viewCrm();
}
function crmPill(st) {
	const g = /Converted|Ordered|Completed|To Bill|Interested|Quotation|Opportunity/.test(st), r = /Lost|Cancelled|Expired|Do Not|Closed/.test(st);
	return `<span class="pill ${g ? "green" : r ? "red" : "orange"}">${esc(st || "")}</span>`;
}
async function viewCrm(project) {
	if (project !== undefined) S.crmProject = project;
	S.here = () => viewCrm(); S.current = S.here;
	saveNav({ v: "crm", project: S.crmProject || "" });
	setMenu("crm");
	crumbs([["CRM", null], ["CRM board" + (S.fy ? " · FY " + fyLabel() : ""), null]], `<a class="hpill" data-go="new:Lead" data-m="crm">+ New lead</a>`);
	loading();
	const d = await call("crm_board", { project: S.crmProject || "", q: S.crmQ || "", show: S.crmAll ? "all" : "open" });
	S.crm = d;
	const T = d.totals || {};
	const projOpts = projectsForCompany().map((p) => `<option value="${esc(p.name)}" ${S.crmProject === p.name ? "selected" : ""}>${esc(pLabel(p))}</option>`).join("");
	const col = (title, dt, rows, card, extra) => { const so = crmSortOf(dt); rows = crmSorted(rows, so); return `<div class="crm-col"><div class="crm-h"><b>${title}</b> <span class="muted">${rows.length}${extra || ""}</span>
		<a class="srt ${so ? "on" : ""}" data-act="crm-sort" data-dt="${esc(dt)}" title="${so === "asc" ? "Sorted by ID: lowest first – click for highest first" : so === "desc" ? "Sorted by ID: highest first – click for the normal order" : "Sort by ID"}">${so === "asc" ? "ID ↑" : so === "desc" ? "ID ↓" : "⇅"}</a>
		<a class="muted" data-go="${dt === "Sales Order" ? "so-new" : "new:" + dt}" data-m="${dt === "Sales Order" ? "sales" : "crm"}">+ New</a></div>
		${rows.length ? rows.map(card).join("") : `<div class="hint">None${S.crmAll ? "" : " open"}.</div>`}</div>`; };
	const pTag = (p) => p ? `<a class="ptag" data-act="crm-proj" data-p="${esc(p)}">${esc(pLabel(findProject(p)))}</a>` : "";
	const leadCard = (r) => `<div class="crm-card"><a class="t" data-act="open" data-dt="Lead" data-name="${esc(r.name)}">${esc(r.company_name || r.lead_name)} <span class="cid">${esc(r.name)}</span></a>
		<div class="muted">${esc([r.company_name ? r.lead_name : "", r.phone, r.city].filter(Boolean).join(" · "))}</div>
		${r.project_title || r.ref_type || r.ref_name ? `<div class="small muted">${esc([r.project_title, r.ref_type || r.ref_name ? "via " + [r.ref_type, r.ref_name].filter(Boolean).join(" – ") : ""].filter(Boolean).join(" · "))}</div>` : ""}
		${r.work_type || r.sqft ? `<div class="small">🏗 ${esc(r.work_type || "")}${r.sqft ? " · " + Math.round(r.sqft).toLocaleString("en-IN") + " sq ft" : ""}</div>` : ""}
		<div class="crm-meta">${r.stage ? `<span class="pill blue">${esc(r.stage)}</span>` : crmPill(r.status)} ${r.source ? `<span class="muted">${esc(r.source)}</span>` : ""} ${pTag(r.project)}
			${r.next_followup ? `<span class="muted">follow-up ${dt(r.next_followup)}</span>` : ""} <span class="muted">${dt(r.creation)}${r.owner && r.owner !== "Administrator" ? " · " + esc(String(r.owner).split("@")[0]) : ""}</span></div>${mkChips("Lead", r)}</div>`;
	const oppCard = (r) => `<div class="crm-card"><a class="t" data-act="open" data-dt="Opportunity" data-name="${esc(r.name)}">${esc(r.customer_name || r.party_name)} <span class="cid">${esc(r.name)}</span></a>
		<div class="muted">${esc(r.sales_stage || "")}${r.expected_closing ? " · close by " + dt(r.expected_closing) : ""}</div>
		<div class="crm-meta">${crmPill(r.status)} ${r.amount ? `<b>${money(r.amount)}</b>` : ""} ${pTag(r.project)}</div>${mkChips("Opportunity", r)}</div>`;
	const qCard = (r) => `<div class="crm-card"><a class="t" data-act="open" data-dt="Quotation" data-name="${esc(r.name)}">${esc(r.customer_name || r.party_name)} <span class="cid">${esc(r.name)}</span></a>
		<div class="muted">${dt(r.transaction_date)}${r.valid_till ? " · valid till " + dt(r.valid_till) : ""}</div>
		<div class="crm-meta">${crmPill(r.docstatus === 0 ? "Draft" : r.status)} <b>${money(r.grand_total)}</b> ${pTag(r.project)}</div>${mkChips("Quotation", r)}</div>`;
	const oCard = (r) => `<div class="crm-card"><a class="t" data-act="open" data-dt="Sales Order" data-name="${esc(r.name)}">${esc(r.customer_name || r.customer)} <span class="cid">${esc(r.name)}</span></a>
		<div class="muted">${dt(r.transaction_date)} · billed ${Math.round(r.per_billed || 0)}%</div>
		<div class="crm-meta">${crmPill(r.docstatus === 0 ? "Draft" : r.status)} <b>${money(r.grand_total)}</b> ${pTag(r.project)}</div>${mkChips("Sales Order", r)}</div>`;
	showView(`<h2 class="t">CRM board</h2>
		<div class="sub">Enquiry → opportunity → quotation → sales order. Every card has <b>+</b> buttons to make the next document; from a project or a sales order you can start a new lead, opportunity or quotation.</div>
		<div class="bar"><select id="crm-proj"><option value="">All projects</option>${projOpts}</select>
			<input id="crm-q" placeholder="Search name, phone, customer…" value="${esc(S.crmQ || "")}" style="max-width:260px">
			<label class="chk"><input type="checkbox" id="crm-all" ${S.crmAll ? "checked" : ""}> Show closed / lost too</label>
			${S.crmProject ? `<button class="btn" data-act="crm-projpage" data-p="${esc(S.crmProject)}">Open project</button>` : ""}</div>
		${d.has_project_link ? "" : `<div class="warn">Run the Lite ERP update (deploy) once to link leads, opportunities and quotations to projects.</div>`}
		<div class="tiles">
			<div class="tile"><div class="l">Leads</div><div class="v">${(d.leads || []).length}</div><div class="s">enquiries to follow up</div></div>
			<div class="tile"><div class="l">Opportunities</div><div class="v">${(d.opps || []).length}</div><div class="s">${money(T.opps)} expected</div></div>
			<div class="tile"><div class="l">Quotations</div><div class="v">${(d.quotes || []).length}</div><div class="s">${money(T.quotes)} quoted</div></div>
			<div class="tile"><div class="l">Sales orders</div><div class="v">${(d.orders || []).length}</div><div class="s">${money(T.orders)} ${S.crmAll ? "" : "last 12 months"}</div></div></div>
		<div class="crm-board">${col("Leads", "Lead", d.leads || [], leadCard)}${col("Opportunities", "Opportunity", d.opps || [], oppCard)}
			${col("Quotations", "Quotation", d.quotes || [], qCard)}${col("Sales orders", "Sales Order", d.orders || [], oCard)}</div>`);
}
function crmMakeFrom() {
	S.here = crmMakeFrom; S.current = S.here;
	setMenu("crm");
	crumbs([["CRM", () => go("crm", "crm")], ["Make from…", null]]);
	const kinds = Object.keys(CRM_TARGETS);
	showView(`<h2 class="t">Make from…</h2><div class="sub">Pick what you start from, then what you want to make. The new document opens with the customer, project and items filled in.</div>
		<div class="fm"><div class="g g3"><label>Start from<select id="mf-src">${kinds.map((k) => `<option>${esc(k)}</option>`).join("")}</select></label>
			<label>Which one<input id="mf-name" placeholder="Type name / number" list="mf-list"><datalist id="mf-list"></datalist></label>
			<label>Make<select id="mf-t"></select></label></div></div>
		<div class="bar"><button class="btn pri big" data-act="mf-go">Make</button></div>`);
	mfFill();
}
async function mfFill() {
	const src = val("#mf-src") || "Lead";
	q("#mf-t").innerHTML = CRM_TARGETS[src].map((t) => `<option value="${esc(t)}">${esc(CRM_WORD[t] || t)}</option>`).join("");
	let opts = [];
	if (src === "Project") opts = projectsForCompany().map((p) => [p.name, pLabel(p)]);
	else {
		if (!S.crm || S.crmAll) S.crm = await call("crm_board", { show: "open" });
		const key = { Lead: "leads", Opportunity: "opps", Quotation: "quotes", "Sales Order": "orders" }[src];
		opts = (S.crm[key] || []).map((r) => [r.name, r.customer_name || r.company_name || r.lead_name || r.party_name || r.customer || ""]);
	}
	q("#mf-list").innerHTML = opts.map((o) => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join("");
}
async function mfGo() {
	const src = val("#mf-src"), name = val("#mf-name"), t = val("#mf-t");
	if (!name) { frappe.msgprint(__("Type or pick which one to start from.")); return; }
	let r = null;
	if (src === "Project") { const p = findProject(name); r = { name: p.name, project: p.name, customer: p.customer || "", project_name: pLabel(p) }; }
	else {
		const key = { Lead: "leads", Opportunity: "opps", Quotation: "quotes", "Sales Order": "orders" }[src];
		r = ((S.crm || {})[key] || []).find((x) => x.name === name) || { name: name };
	}
	const fake = document.createElement("a");
	fake.dataset.src = src; fake.dataset.n = r.name; fake.dataset.t = t; fake.dataset.p = r.project || ""; fake.dataset.ds = r.docstatus || 0;
	fake.dataset.c = r.customer || (r.quotation_to === "Customer" || r.opportunity_from === "Customer" ? r.party_name : "") || "";
	fake.dataset.cn = r.customer_name || r.company_name || r.lead_name || r.project_name || "";
	crmMake(fake);
}

// ------------------------------------------------------------------ BANK
const BANK_SHOW = [["check", "To check"], ["matched", "Matched to invoice"], ["noinv", "No invoice (remarked)"], ["all", "All entries"]];

async function bankAccounts() {
	const d = await call("bank_accounts", {});
	S.bankAccounts = d.accounts || [];
	S.bankReasons = d.reasons || [];
	return S.bankAccounts;
}
function accLabel(a) {
	return (a.account_name || a.name) + (a.bank_account_no ? " · " + String(a.bank_account_no).slice(-4).padStart(8, "•") : "");
}

async function viewBankAccounts(mode) {
	mode = mode || "overview";
	S.here = () => viewBankAccounts(mode);
	S.current = () => viewBankAccounts(mode);
	setMenu("bank");
	crumbs([["Bank", null], [mode === "upload" ? "Upload statement — pick the account" : mode === "check" ? "Daily check — pick the account" : "Bank accounts", null]],
		`<a data-act="go" data-go="bank-acc-new">+ Add bank account</a>`);
	loading();
	const list = await bankAccounts();
	const today = frappe.datetime.get_today();
	let h = `<h2 class="t">${mode === "upload" ? "Upload bank statement" : mode === "check" ? "Daily bank check" : "Bank accounts"}</h2>
		<div class="sub">${mode === "upload" ? "<b>Step 1:</b> which account is this statement for? Tap the account." : "Upload each account’s statement every day, then check every entry against a GST sales or purchase invoice."}</div><div class="cards">`;
	if (list.length && mode === "overview") {
		const sum = (k) => list.reduce((s, a) => s + (+a[k] || 0), 0);
		const sb = list.filter((a) => a.stmt_balance !== null && a.stmt_balance !== undefined);
		h = h.replace('<div class="cards">', `<div class="tiles">
			<div class="tile"><div class="l">Entries to check</div><div class="v ${sum("to_check") ? "neg" : ""}">${sum("to_check")}</div>
				<div class="s">${money(sum("in_open"))} in · ${money(sum("out_open"))} out</div></div>
			<div class="tile"><div class="l">Checked</div><div class="v">${sum("checked")} / ${sum("n_lines")}</div>
				<div class="s">${sum("matched")} matched · ${sum("no_invoice")} no invoice</div></div>
			<div class="tile"><div class="l">Statement days missing · FY ${esc(fyLabel())}</div><div class="v ${sum("missing_days") ? "neg" : ""}">${sum("missing_days")}</div>
				<div class="s">${list.filter((a) => a.missing_days).length} of ${list.length} accounts</div></div>
			<div class="tile"><div class="l">Bank balance (statements)</div><div class="v">${sb.length ? money(sb.reduce((s, a) => s + a.stmt_balance, 0)) : "—"}</div>
				<div class="s">${list.filter((a) => a.difference && Math.abs(a.difference) >= 1).length} account(s) not matching the books</div></div>
		</div><div class="cards">`);
	}
	list.forEach((a) => { h += bankCard(a, mode, today); });
	h += `<div class="card" data-act="go" data-go="bank-acc-new"><div class="n">+ Add bank account</div>
		<div class="c">Bank, last 6 digits, type (savings / current / loan) and what it is used for</div></div></div>`;
	if (!list.length) h += `<div class="hint">No company bank accounts yet. Add one first.</div>`;
	showView(h);
}

// one account: statement coverage, reconciliation progress, balance against the books
function bankStatus(a) {
	if (!a.any_stmt) return ["Not started", ""];
	if (a.missing_days) return ["Statement missing", "red"];
	if (a.to_check) return ["To reconcile", "orange"];
	if (a.difference !== null && a.difference !== undefined && Math.abs(a.difference) >= 1) return ["Balance differs", "orange"];
	return ["Reconciled ✓", "green"];
}
function bankCard(a, mode, today) {
	const stale = !a.last_upload || String(a.last_upload) < today;
	const st = bankStatus(a);
	const n = +a.n_lines || 0, done = +a.checked || 0, pct = n ? Math.round(done * 100 / n) : 0;
	const age = a.oldest_open ? frappe.datetime.get_day_diff(today, a.oldest_open) : 0;
	const diff = a.difference;
	return `<div class="card bcard" data-act="${mode === "upload" ? "bank-up" : "bank-chk"}" data-acc="${esc(a.name)}">
		<div class="n">${esc(a.account_name || a.name)} <span class="pill ${st[1]}">${st[0]}</span></div>
		<div class="c">${esc(a.bank || "")}${a.bank_account_no ? " · A/c ••" + esc(String(a.bank_account_no).slice(-6)) : ""}${a.acc_type ? " · " + esc(a.acc_type) : ""}</div>
		${a.purposes ? `<div class="c muted">Used for: ${esc(a.purposes)}</div>` : ""}
		<div class="bsec">Statement · FY ${esc(fyLabel())} <span class="muted">${a.stmt_template ? "· format saved ✓" : "· format set on first upload"}</span></div>
		<div class="f"><span>From – up to</span><b>${a.first_date ? dt(a.first_date) + " – " + dt(a.last_date) : "—"}</b></div>
		<div class="f"><span>Missing days <span class="muted">(${String((S.fyr || [])[1] || "9") < frappe.datetime.get_today() ? "in the FY" : "this FY, till yesterday"})</span></span><b class="${a.missing_days ? "neg" : "pos"}">${a.any_stmt ? (a.missing_days ? a.missing_days : "0 ✓") : "—"}</b></div>
		${gapText(a)}
		<div class="f"><span>Last upload</span><b class="${stale ? "neg" : ""}">${a.last_upload ? dt(a.last_upload) : "never"}</b></div>
		<div class="bsec">Reconciliation · FY ${esc(fyLabel())}</div>
		<div class="bprog" title="${done} of ${n} entries checked"><i style="width:${pct}%"></i></div>
		<div class="f"><span>Checked</span><b>${done} / ${n} <span class="muted">(${pct}%)</span></b></div>
		<div class="f"><span>To check</span><b class="${a.to_check ? "neg" : ""}">${a.to_check || 0}${a.to_check ? ` <span class="muted">· oldest ${age} day(s)</span>` : ""}</b></div>
		${a.to_check ? `<div class="f"><span>Unchecked amount</span><b>${money(a.in_open)} in · ${money(a.out_open)} out</b></div>` : ""}
		<div class="f"><span>Matched / no invoice</span><b>${a.matched || 0} / ${a.no_invoice || 0}</b></div>
		<div class="bsec">Balance</div>
		<div class="f"><span>Bank statement${a.last_date ? " on " + dt(a.last_date) : ""}</span><b>${a.stmt_balance !== null && a.stmt_balance !== undefined ? money(a.stmt_balance) : "—"}</b></div>
		<div class="f"><span>Books (${esc(String(a.account || "no ledger").replace(/ - [A-Z]+$/, ""))})</span><b>${a.book_balance !== null && a.book_balance !== undefined ? money(a.book_balance) : "—"}</b></div>
		${diff !== null && diff !== undefined ? `<div class="f"><span>Difference</span><b class="${Math.abs(diff) >= 1 ? "neg" : "pos"}">${Math.abs(diff) >= 1 ? money(diff) : "0 ✓"}</b></div>` : ""}
		<div class="f"><span>This month</span><b><span class="pos">+${money(a.in_month || 0)}</span> · <span class="neg">−${money(a.out_month || 0)}</span></b></div>
		<div class="acts"><button class="btn sm pri" data-act="bank-up" data-acc="${esc(a.name)}">Upload statement</button>
			<button class="btn sm" data-act="bank-chk" data-acc="${esc(a.name)}">Check entries${a.to_check ? " (" + a.to_check + ")" : ""}</button>
			<button class="btn sm ghost" data-act="baf-edit" data-acc="${esc(a.name)}">✎ Edit</button></div>
	</div>`;
}

// the date ranges with no statement uploaded, shortest form
function gapText(a) {
	const g = a.gaps || [];
	if (!g.length) return "";
	const one = (x) => x[0] === x[1] ? dt(x[0]) : dt(x[0]) + " – " + dt(x[1]);
	return `<div class="gaps">Not uploaded: ${g.slice(-3).map(one).join(", ")}${g.length > 3 ? ` <span class="muted">(+${g.length - 3} more)</span>` : ""}</div>`;
}

function bankGo(mode) {
	return bankAccounts().then((list) => {
		if (list.length === 1 && mode !== "upload") return viewBankCheck(list[0].name);
		return viewBankAccounts(mode);
	});
}

// ---------- add / edit a company bank account: bank, last 6 digits, type, what it is used for
async function viewBankAccForm(name) {
	S.here = () => viewBankAccForm(name);
	setMenu("bank");
	crumbs([["Bank", () => viewBankAccounts("overview")], [name ? "Edit bank account" : "Add bank account", null]]);
	loading();
	const d = await call("bank_acc_get", { name: name || "" });
	const A = d.acc || { bank: "", last6: "", type: "Current", purposes: [], account: "", account_name: "" };
	S.baf = { d: d, purposes: (d.purposes || []).slice(), on: (A.purposes || []).slice(), name: name || "", autoName: !A.account_name };
	A.purposes.forEach((p) => { if (S.baf.purposes.indexOf(p) < 0) S.baf.purposes.push(p); });
	showView(`<h2 class="t">${name ? "Edit bank account" : "Add bank account"}</h2>
		<div class="sub">The company account the bank statements are uploaded for. Only the last 6 digits of the account number are kept.</div>
		<div class="fm bankform">
			<div class="g g3">
				<label>Bank name *<input id="baf-bank" list="baf-banks" value="${esc(A.bank || "")}" placeholder="e.g. City Union Bank"></label>
				<datalist id="baf-banks">${(d.banks || []).map((b) => `<option value="${esc(b)}">`).join("")}</datalist>
				<label>Account no. – last 6 digits *<input id="baf-last6" inputmode="numeric" maxlength="6" value="${esc(A.last6 || "")}" placeholder="e.g. 012345"></label>
				<label>Branch (optional)<input id="baf-branch" value="${esc(A.branch || "")}"></label>
			</div>
			<div class="lbl">Account type *</div>
			<div class="seg baf-type">${(d.types || []).map((t) => `<a class="${A.type === t ? "on" : ""}" data-act="baf-type" data-t="${esc(t)}">${esc(t)}</a>`).join("")}</div>
			<div class="lbl">Used for <span class="muted">(pick one or more, or add your own)</span></div>
			<div class="chips baf-pur" id="baf-pur"></div>
			<div class="bar"><input id="baf-newp" placeholder="Other purpose, e.g. Machinery rent" style="max-width:280px"><button class="btn sm" data-act="baf-addp">＋ Add</button></div>
			<div class="g g3">
				<label>Account name<input id="baf-name" value="${esc(A.account_name || "")}" placeholder="filled in by itself"></label>
				<label>Ledger in accounts<select id="baf-ledger"><option value="">Make a new bank ledger for it</option>
					${(d.ledgers || []).map((l) => `<option value="${esc(l.name)}" ${A.account === l.name ? "selected" : ""}>${esc(l.account_name)}</option>`).join("")}</select></label>
			</div>
		</div>
		<div class="bar"><button class="btn pri big" data-act="baf-save">${name ? "Save changes" : "Add bank account"}</button>
			<button class="btn" data-act="go" data-go="bank-accounts">Cancel</button></div>`);
	bafPur();
	bafName();
}
function bafPur() {
	const box = q("#baf-pur");
	if (!box) return;
	box.innerHTML = S.baf.purposes.map((p) => `<a class="chip ${S.baf.on.indexOf(p) >= 0 ? "on" : ""}" data-act="baf-p" data-p="${esc(p)}">${S.baf.on.indexOf(p) >= 0 ? "✓ " : ""}${esc(p)}</a>`).join("");
}
function bafType() { const on = q(".baf-type a.on"); return on ? on.dataset.t : ""; }
// the account name follows bank + type + last 6 digits until the user types their own
function bafName() {
	const el = q("#baf-name");
	if (!el || !S.baf.autoName) return;
	const b = val("#baf-bank"), l = val("#baf-last6"), t = bafType();
	el.value = [t, l ? "A/c " + l : ""].filter(Boolean).join(" ") || b;
}
async function bafSave(btn) {
	const data = { name: S.baf.name, bank: val("#baf-bank"), last6: val("#baf-last6").replace(/\D/g, ""), type: bafType(), purposes: S.baf.on,
		account_name: val("#baf-name"), account: val("#baf-ledger"), branch: val("#baf-branch"), company: S.company };
	if (!data.bank) return frappe.msgprint(__("Give the bank name."));
	if (data.last6.length !== 6) return frappe.msgprint(__("Give the last 6 digits of the account number."));
	if (!data.type) return frappe.msgprint(__("Pick the account type."));
	btn.disabled = true;
	try {
		const r = await call("bank_acc_save", { data: JSON.stringify(data) });
		frappe.show_alert({ message: __("Bank account {0} saved", [r.name]), indicator: "green" }, 5);
		S.bankAccounts = null;
		viewBankAccounts("overview");
	} catch (e) { btn.disabled = false; }
}
// the statement layout staff can fill in themselves when the bank's own Excel is not handy
async function downloadFormat() {
	const aoa = [["Sl No", "Date", "Details", "Credit", "Debit", "Remarks"],
		[1, frappe.datetime.str_to_user(frappe.datetime.get_today()), "NEFT from ABC Pvt Ltd – invoice SBI/001/2026-27", 250000, "", "Customer payment"],
		[2, frappe.datetime.str_to_user(frappe.datetime.get_today()), "UPI to Sri Balaji Cement", "", 38500, "Site material"]];
	try {
		const X = await loadXlsx();
		const wb = X.utils.book_new();
		const ws = X.utils.aoa_to_sheet(aoa);
		ws["!cols"] = [{ wch: 7 }, { wch: 12 }, { wch: 52 }, { wch: 14 }, { wch: 14 }, { wch: 28 }];
		X.utils.book_append_sheet(wb, ws, "Statement");
		X.writeFile(wb, "Bank_statement_format.xlsx");
	} catch (e) {
		const csv = aoa.map((r) => r.map((c) => /[",]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(",")).join("\n");
		const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
		const link = document.createElement("a");
		link.href = url; link.download = "Bank_statement_format.csv"; document.body.appendChild(link); link.click(); link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 2000);
	}
}

// ---------- reading the statement file
function loadXlsx() {
	if (window.XLSX) return Promise.resolve(window.XLSX);
	const urls = ["https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",
		"https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"];
	return urls.reduce((p, u) => p.catch(() => new Promise((res, rej) => {
		const s = document.createElement("script");
		s.src = u;
		s.onload = () => (window.XLSX ? res(window.XLSX) : rej(new Error("no XLSX")));
		s.onerror = () => rej(new Error("blocked"));
		document.head.appendChild(s);
	})), Promise.reject(new Error("start")));
}

function parseCsv(text) {
	const rows = [];
	let row = [], cell = "", qd = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (qd) {
			if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
			else if (ch === '"') qd = false;
			else cell += ch;
		} else if (ch === '"') qd = true;
		else if (ch === "," || ch === "\t" || ch === ";") { row.push(cell); cell = ""; }
		else if (ch === "\n" || ch === "\r") {
			if (ch === "\r" && text[i + 1] === "\n") i++;
			row.push(cell); rows.push(row); row = []; cell = "";
		} else cell += ch;
	}
	if (cell || row.length) { row.push(cell); rows.push(row); }
	return rows;
}

// ---------- PDF statements: text read in the browser (pdf.js), rebuilt into rows under the heading columns
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
async function loadPdfJs() {
	if (window.pdfjsLib && window.pdfjsLib.__lx) return window.pdfjsLib;
	if (!window.pdfjsLib) {
		await new Promise((res, rej) => {
			const s = document.createElement("script");
			s.src = PDFJS + "pdf.min.js";
			s.onload = res;
			s.onerror = () => rej(new Error("blocked"));
			document.head.appendChild(s);
		});
	}
	const lib = window.pdfjsLib;
	try {
		const code = await (await fetch(PDFJS + "pdf.worker.min.js")).text();
		lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
	} catch (e) {
		lib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js";
	}
	lib.__lx = 1;
	return lib;
}
function askPdfPassword(wrong) {
	return new Promise((res) => {
		const d = new frappe.ui.Dialog({ title: __("PDF password"), fields: [
			{ fieldtype: "HTML", options: `<div class="${wrong ? "text-danger" : "text-muted"} small">${wrong ? "Wrong password — try again." : "The bank has locked this statement with a password (often the customer ID or date of birth). It is only used here in your browser to open the file."}</div>` },
			{ fieldtype: "Password", fieldname: "pw", label: __("Password"), reqd: 1 }],
			primary_action_label: __("Open"), primary_action: (v) => { d.hide(); res(v.pw); } });
		d.onhide = () => res(null);
		d.show();
	});
}
async function readPdf(file) {
	let lib;
	try { lib = await loadPdfJs(); }
	catch (e) { throw new Error(__("Could not load the PDF reader. Download the statement as Excel instead.")); }
	const data = new Uint8Array(await file.arrayBuffer());
	let doc = null, pw, wrong = false;
	for (let tries = 0; tries < 5; tries++) {
		try { doc = await lib.getDocument({ data: data.slice(), password: pw }).promise; break; }
		catch (e) {
			if (e && e.name === "PasswordException") {
				pw = await askPdfPassword(wrong || e.code === 2);
				wrong = true;
				if (pw === null) throw new Error(__("This PDF needs its password to be opened."));
				continue;
			}
			throw new Error(__("Could not read this PDF: {0}", [String((e && e.message) || e)]));
		}
	}
	if (!doc) throw new Error(__("Could not open the PDF."));
	// text lines: items on the same height, left to right; nearby items joined into one cell
	const lines = [];
	for (let pn = 1; pn <= doc.numPages; pn++) {
		const page = await doc.getPage(pn);
		const tc = await page.getTextContent();
		const items = tc.items.filter((it) => it.str && it.str.trim()).map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 8 }));
		items.sort((a, b) => b.y - a.y || a.x - b.x);
		let cur = null;
		items.forEach((it) => {
			if (cur && Math.abs(cur.y - it.y) <= Math.max(2.5, it.h * 0.35)) cur.items.push(it);
			else { cur = { page: pn, y: it.y, h: it.h, items: [it] }; lines.push(cur); }
		});
	}
	lines.forEach((l) => {
		l.items.sort((a, b) => a.x - b.x);
		const cells = [];
		l.items.forEach((it) => {
			const c = cells[cells.length - 1];
			const gap = c ? it.x - c.x1 : 99;
			if (c && gap < Math.max(3, it.h * 0.6)) { c.s += (gap > 0.8 ? " " : "") + it.s; c.x1 = Math.max(c.x1, it.x + it.w); }
			else cells.push({ s: it.s, x0: it.x, x1: it.x + it.w });
		});
		cells.forEach((c) => { c.s = c.s.replace(/\s+/g, " ").trim(); });
		l.cells = cells.filter((c) => c.s);
	});
	if (!lines.length) throw new Error(__("No text in this PDF — it looks like a scanned picture. Download the statement as Excel or CSV from net banking instead."));
	const isHead = (l) => { const j = l.cells.map((c) => c.s.toLowerCase()).join("|"); return /date/.test(j) && /(withdraw|debit|deposit|credit|amount|\bdr\b|\bcr\b)/.test(j) && l.cells.length >= 3; };
	const out = [];
	let anchors = null, labels = null, dateCol = -1, descCol = -1, last = null, lastLine = null;
	for (let i = 0; i < lines.length; i++) {
		const l = lines[i];
		// the heading row, also when it is split over two lines ("Txn" / "Date", "Withdrawal" / "Amount")
		const nx = lines[i + 1];
		let hc = null;
		if (nx && nx.page === l.page && l.y - nx.y < l.h * 1.9 && !nx.cells.some((c) => parseDate(c.s))) {
			const m = l.cells.map((c) => Object.assign({}, c));
			nx.cells.forEach((c) => {
				const h = m.find((x) => c.x1 >= x.x0 - 4 && c.x0 <= x.x1 + 4);
				if (h) { h.s += " " + c.s; h.x0 = Math.min(h.x0, c.x0); h.x1 = Math.max(h.x1, c.x1); }
				else m.push(Object.assign({}, c));
			});
			m.sort((a, b) => a.x0 - b.x0);
			if (isHead({ cells: m })) { hc = m; i++; }
		}
		if (!hc && isHead(l)) hc = l.cells.map((c) => Object.assign({}, c));
		if (hc) {
			const first = !anchors;
			anchors = hc;
			labels = hc.map((c) => c.s);
			const L = labels.map((x) => x.toLowerCase());
			dateCol = L.findIndex((x) => /(txn|tran|transaction|posting).*date/.test(x));
			if (dateCol < 0) dateCol = L.findIndex((x) => /date/.test(x) && !/value/.test(x));
			if (dateCol < 0) dateCol = L.findIndex((x) => /date/.test(x));
			descCol = L.findIndex((x) => /narration|description|particular|details|remark/.test(x));
			if (first) out.push(labels.slice());
			last = null;
			continue;
		}
		if (!anchors) { out.push(l.cells.map((c) => c.s)); continue; }
		const cuts = anchors.slice(0, -1).map((a, k) => (a.x1 + anchors[k + 1].x0) / 2);
		const row = labels.map(() => "");
		l.cells.forEach((c) => {
			const mid = (c.x0 + c.x1) / 2;
			let k = cuts.findIndex((x) => mid < x);
			if (k < 0) k = anchors.length - 1;
			row[k] = row[k] ? row[k] + " " + c.s : c.s;
		});
		const hasDate = dateCol >= 0 && parseDate(row[dateCol]);
		const hasAmt = row.some((v, k) => k !== dateCol && k !== descCol && /\d[\d,]*\.\d{2}/.test(v));
		if (!hasDate && !hasAmt && last && descCol >= 0 && lastLine && lastLine.page === l.page && lastLine.y - l.y < l.h * 2.6
			&& !/page\s*\d+|total|closing|opening|statement|generated/i.test(row.join(" "))) {
			last[descCol] = (last[descCol] + " " + row.filter(Boolean).join(" ")).trim();
			lastLine = l;
			continue;
		}
		out.push(row);
		if (hasDate) { last = row; lastLine = l; } else { last = null; }
	}
	if (!anchors) throw new Error(__("Could not find the heading row (Date, Debit, Credit …) in this PDF. Download the statement as Excel instead."));
	return out;
}

async function readStatement(file) {
	const name = file.name.toLowerCase();
	if (name.endsWith(".pdf")) return readPdf(file);
	if (name.endsWith(".csv") || name.endsWith(".txt")) return parseCsv(await file.text());
	let X;
	try { X = await loadXlsx(); }
	catch (e) { throw new Error(__("Could not load the Excel reader. Save the statement as CSV and upload that instead.")); }
	const wb = X.read(await file.arrayBuffer(), { type: "array", cellDates: false });
	let best = [];
	wb.SheetNames.forEach((n) => {
		const rows = X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: "" });
		if (rows.length > best.length) best = rows;
	});
	return best;
}

const pad2 = (n) => String(n).padStart(2, "0");
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function parseDate(v) {
	if (v === null || v === undefined || v === "") return "";
	if (typeof v === "number") {
		if (v < 20000 || v > 80000) return "";
		const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
		return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
	}
	const s = String(v).trim();
	let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
	if (m) return m[1] + "-" + pad2(m[2]) + "-" + pad2(m[3]);
	let d, mo, y;
	m = s.match(/^(\d{1,2})[\/\-. ](\d{1,2})[\/\-. ](\d{2,4})/);
	if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
	else {
		m = s.match(/^(\d{1,2})[\/\-. ]?([A-Za-z]{3})[A-Za-z]*[\/\-., ]*(\d{2,4})/);
		if (!m) return "";
		d = +m[1]; mo = MONTHS[m[2].toLowerCase()] || 0; y = +m[3];
	}
	if (y < 100) y += 2000;
	if (!mo || mo > 12 || !d || d > 31 || y < 2000 || y > 2100) return "";
	return y + "-" + pad2(mo) + "-" + pad2(d);
}
function parseAmt(v) {
	if (v === null || v === undefined || v === "") return { n: 0, side: "" };
	if (typeof v === "number") return { n: v, side: "" };
	const s = String(v).toLowerCase();
	const side = /\bdr\b|debit/.test(s) ? "dr" : /\bcr\b|credit/.test(s) ? "cr" : "";
	const n = parseFloat(s.replace(/[^0-9.\-]/g, "")) || 0;
	return { n: n, side: side };
}

function findHeader(rows) {
	for (let i = 0; i < Math.min(rows.length, 40); i++) {
		const j = rows[i].map((c) => String(c).toLowerCase()).join("|");
		if (/date/.test(j) && /(withdraw|debit|deposit|credit|amount|\bdr\b|\bcr\b)/.test(j)) return i;
	}
	return 0;
}
function guessMap(head) {
	const H = head.map((x) => String(x).toLowerCase().replace(/\s+/g, " ").trim());
	const find = (re, not) => H.findIndex((x) => re.test(x) && !(not && not.test(x)));
	const first = (...ix) => { for (const i of ix) if (i >= 0) return i; return -1; };
	const m = {
		date: first(find(/(txn|tran|transaction|posting).*date/), find(/^date$/), find(/date/, /value/), find(/date/)),
		description: first(find(/narration|description|particular|details/), find(/remark/)),
		remarks: find(/remark/),
		reference: find(/ref|chq|cheque|utr|instrument/),
		withdrawal: find(/withdraw|debit|^dr\.?$|dr amount|dr\.? amt/, /dr.?\/.?cr|cr.?\/.?dr/),
		deposit: find(/deposit|credit|^cr\.?$|cr amount|cr\.? amt/, /dr.?\/.?cr|cr.?\/.?dr/),
		amount: find(/^amount|txn amount|transaction amount|^amt/),
		drcr: find(/dr.?\/.?cr|cr.?\/.?dr|^type$|^dr\/cr$/),
		balance: find(/balance|^bal\.?$/),
	};
	if (m.reference === m.description) m.reference = -1;
	if (m.remarks === m.description) m.remarks = -1;
	return m;
}

// reference number inside the narration (UPI id, NEFT/RTGS UTR, IMPS id) when the bank leaves the ref column empty
function refFromNarration(s) {
	const t = String(s || "");
	const m = t.match(/UPI\/(?:DR|CR)\/(\d{6,})/i) || t.match(/UTR[:\s\-]*([A-Z0-9]{8,})/i) || t.match(/IMPS[A-Z]*[\/\-\s:]*(?:[A-Z0-9]{1,4}[\/\-\s:]+)?(\d{9,})/i) || t.match(/IMPS[A-Z0-9]{0,4}?(\d{9,})/i)
		|| t.match(/(?:NEFT|RTGS)[\/\s\-:]*([A-Z]{4}[A-Z0-9]{8,})/i);
	return m ? m[1] : "";
}

function buildRows(raw, hi, m) {
	const out = [];
	for (let i = hi + 1; i < raw.length; i++) {
		const r = raw[i] || [];
		const date = m.date >= 0 ? parseDate(r[m.date]) : "";
		if (!date) continue;
		let wd = 0, dp = 0;
		if (m.withdrawal >= 0 || m.deposit >= 0) {
			wd = m.withdrawal >= 0 ? Math.abs(parseAmt(r[m.withdrawal]).n) : 0;
			dp = m.deposit >= 0 ? Math.abs(parseAmt(r[m.deposit]).n) : 0;
		} else if (m.amount >= 0) {
			const a = parseAmt(r[m.amount]);
			const t = m.drcr >= 0 ? String(r[m.drcr]).toLowerCase() : a.side;
			if (/dr|debit|withdraw/.test(t) || a.n < 0) wd = Math.abs(a.n); else dp = Math.abs(a.n);
		}
		if (!wd && !dp) continue;
		const desc = m.description >= 0 ? String(r[m.description]).replace(/\s+/g, " ").trim() : "";
		const rem = m.remarks >= 0 ? String(r[m.remarks]).replace(/\s+/g, " ").trim() : "";
		let ref = m.reference >= 0 ? String(r[m.reference]).trim() : "";
		if (!ref || ref === "-" || ref === "0") ref = refFromNarration(desc);
		const balTxt = m.balance >= 0 ? String(r[m.balance]).trim() : "";
		out.push({ date: date, description: desc, remarks: rem, reference: ref, withdrawal: Math.round(wd * 100) / 100,
			deposit: Math.round(dp * 100) / 100, balance: balTxt, _bal: balTxt ? parseAmt(balTxt).n : null });
	}
	// Trust the running balance over the Debit/Credit columns (as for City Union Bank):
	// only for a statement in date order, and only where one side is filled in.
	const ordered = out.every((x, i) => !i || out[i - 1].date <= x.date);
	if (ordered && out.filter((x) => x._bal !== null).length > 1) {
		for (let i = 1; i < out.length; i++) {
			const a = out[i - 1], b = out[i];
			if (a._bal === null || b._bal === null || (b.withdrawal && b.deposit)) continue;
			const amt = b.withdrawal || b.deposit;
			const move = Math.round((b._bal - a._bal) * 100) / 100;
			if (Math.abs(Math.abs(move) - amt) > 0.01) continue;
			if (move < 0) { b.withdrawal = amt; b.deposit = 0; } else { b.deposit = amt; b.withdrawal = 0; }
		}
	}
	out.forEach((x) => delete x._bal);
	return out;
}

// A sample statement laid out like City Union Bank's net-banking Excel download
function sampleStatement(a) {
	const t = new Date();
	const d = (k) => { const x = new Date(t.getFullYear(), t.getMonth(), t.getDate() - k); return pad2(x.getDate()) + "/" + pad2(x.getMonth() + 1) + "/" + x.getFullYear(); };
	const lines = [
		[d(3), "NEFT CR-SBIN0001234-ASHOK LEYLAND LTD-UTR:SBIN226313456789", "", "", "3469200.00"],
		[d(3), "UPI/DR/431298765412/SRI BALAJI CEMENT/HDFC/Payment", "", "38500.00", ""],
		[d(2), "CHQ PAID-RK TRANSPORTS", "001234", "17640.00", ""],
		[d(2), "IMPS/P2A/431511223344/RAMESH KUMAR/SITE WAGES", "", "25000.00", ""],
		[d(1), "RTGS CR-HDFC0000060-TVS LOGISTICS PVT LTD-UTR:HDFCR52026111100123", "", "", "490000.00"],
		[d(1), "SMS CHARGES QTR", "", "118.00", ""],
		[d(0), "CASH WITHDRAWAL - SITE PETTY CASH", "", "50000.00", ""],
	];
	let bal = 1250000;
	const rows = lines.map((l) => { bal = bal - (+l[3] || 0) + (+l[4] || 0); return l.concat([bal.toFixed(2)]); });
	const dr = lines.reduce((s, l) => s + (+l[3] || 0), 0), cr = lines.reduce((s, l) => s + (+l[4] || 0), 0);
	return [["CITY UNION BANK LTD"], ["STATEMENT OF ACCOUNT"], [], ["Account Number", String((a && a.bank_account_no) || "510909010012345")],
		["Account Name", String(S.company || "SHIV BHARAT INFRASTRUCTURES")], ["Branch", "CHENNAI"], ["Period", d(3) + " to " + d(0)],
		["Opening Balance", "1250000.00"], [], ["DATE", "DESCRIPTION", "CHEQUE NO", "DEBIT", "CREDIT", "BALANCE"]]
		.concat(rows).concat([["TOTAL", "", "", dr.toFixed(2), cr.toFixed(2), ""]]);
}

async function downloadSample(accName) {
	const a = (S.bankAccounts || []).find((x) => x.name === accName) || {};
	const aoa = sampleStatement(a);
	try {
		const X = await loadXlsx();
		const wb = X.utils.book_new();
		const ws = X.utils.aoa_to_sheet(aoa);
		ws["!cols"] = [{ wch: 12 }, { wch: 62 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 16 }];
		X.utils.book_append_sheet(wb, ws, "Statement");
		X.writeFile(wb, "Bank_statement_sample.xlsx");
	} catch (e) {
		const csv = aoa.map((r) => r.map((c) => /[",]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(",")).join("\n");
		const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
		const link = document.createElement("a");
		link.href = url; link.download = "Bank_statement_sample.csv"; document.body.appendChild(link); link.click(); link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 2000);
	}
}

async function viewBankUpload(accName) {
	S.here = () => viewBankUpload(accName);
	setMenu("bank");
	if (!S.bankAccounts) await bankAccounts();
	const a = (S.bankAccounts || []).find((x) => x.name === accName) || { name: accName };
	crumbs([["Bank", () => viewBankAccounts("overview")], [a.account_name || accName, () => viewBankCheck(accName)], ["Upload statement", null]]);
	S.bu = { acc: accName, raw: null, tpl: bankTpl(a) };
	showView(`<h2 class="t">Upload statement — ${esc(a.account_name || accName)}</h2>
		<div class="sub">Download today’s statement from the bank (Excel .xls / .xlsx, CSV or PDF) and choose it here. Entries already uploaded are skipped, so overlapping dates are fine.
		${a.any_stmt ? ` FY ${esc(fyLabel())}: statement uploaded ${a.first_date ? `<b>${dt(a.first_date)} – ${dt(a.last_date)}</b>` : "<b>none yet</b>"}${a.missing_days ? `, <b class="neg">${a.missing_days} day(s) missing</b>` : ", nothing missing"}.` : ""}</div>
		${gapText(a)}
		<div class="upgrid">
			<label class="drop" for="bu-file">${ICON("upload")}<b>Choose the statement file</b><span>Excel (.xls, .xlsx), CSV or PDF — or drop it here</span>
				<input type="file" id="bu-file" accept=".xls,.xlsx,.csv,.txt,.pdf"></label>
			${buHowto(a)}
		</div>
		<div id="bu-out"></div>`);
}

// the layout of this account's bank file, learnt from the first real statement uploaded
function bankTpl(a) {
	try { const t = JSON.parse((a && a.stmt_template) || ""); return t && t.head && t.map ? t : null; } catch (e) { return null; }
}
const tplKey = (row) => (row || []).map((c) => String(c || "").toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean).join("|");
const TPL_FIELDS = [["date", "Date"], ["description", "Details / narration"], ["remarks", "Remarks"], ["reference", "Cheque / ref no"],
	["deposit", "Credit (money in)"], ["withdrawal", "Debit (money out)"], ["amount", "Amount"], ["drcr", "Dr / Cr"], ["balance", "Balance"]];
function buHowto(a) {
	const t = S.bu.tpl;
	if (t) {
		const used = TPL_FIELDS.filter((f) => t.map[f[0]] >= 0).map((f) => `<tr><td>${esc(f[1])}</td><td><b>${esc(String(t.head[t.map[f[0]]] || ""))}</b></td></tr>`).join("");
		return `<div class="box howto"><h3>${ICON("check")} Step 2: this account’s format is saved</h3>
			<div class="muted">Learnt from ${esc(t.file || "the bank’s statement")}${t.saved ? " on " + dt(t.saved) : ""}. Upload the bank’s file in the same layout — the columns are picked by themselves.</div>
			<table class="fmt"><thead><tr><th>Lite ERP</th><th>Column in the bank file</th></tr></thead><tbody>${used}</tbody></table>
			<div class="bar"><button class="btn pri" data-act="bu-tpl-dl">${ICON("download")} Download blank template in this format</button>
			<button class="btn ghost" data-act="bu-tpl-clear" data-acc="${esc(a.name)}">Forget this format</button></div></div>`;
	}
	return `<div class="box howto"><h3>${ICON("info")} Step 2: first upload — use the bank’s own statement</h3>
		<ol><li>Download the statement from net banking as <b>Excel, CSV or PDF</b> and upload it exactly as it is. <span class="muted">Excel is best; a PDF works when it is the bank’s own (not a scanned copy). A locked PDF asks for its password.</span>
			<span class="muted">City Union Bank: Net Banking → Accounts → Account Statement → Format Excel.</span></li>
		<li>Check that the columns below are right (Date, Details, Credit, Debit …) and save.</li>
		<li>That layout is <b>saved as this account’s template</b>. Next time just upload the bank file — no setting needed — or download a blank template in the same layout.</li></ol>
		<div class="muted">No bank file at hand? Use the simple format: Sl No, Date, Details, Credit, Debit, Remarks.</div>
		<div class="bar"><button class="btn" data-act="bu-format">${ICON("download")} Simple Excel format</button>
		<button class="btn ghost" data-act="bu-sample" data-acc="${esc(a.name)}">${ICON("download")} City Union Bank sample</button></div></div>`;
}
// a blank sheet with the bank's own heading row, so entries typed by hand read the same way
async function downloadTplFormat() {
	const t = S.bu && S.bu.tpl;
	if (!t) return downloadFormat();
	const a = (S.bankAccounts || []).find((x) => x.name === S.bu.acc) || {};
	const aoa = [t.head];
	try {
		const X = await loadXlsx();
		const wb = X.utils.book_new();
		const ws = X.utils.aoa_to_sheet(aoa);
		ws["!cols"] = t.head.map((h) => ({ wch: Math.max(10, String(h).length + 2, t.map.description >= 0 && h === t.head[t.map.description] ? 50 : 0) }));
		X.utils.book_append_sheet(wb, ws, "Statement");
		X.writeFile(wb, "Statement_template_" + String(a.account_name || "bank").replace(/[^A-Za-z0-9]+/g, "_") + ".xlsx");
	} catch (e) {
		frappe.msgprint(__("Could not load the Excel writer."));
	}
}

function buRender() {
	const b = S.bu;
	const head = (b.raw[b.hi] || []).map((h, i) => String(h || "Column " + (i + 1)));
	const fields = [["date", "Date *"], ["description", "Details / narration"], ["remarks", "Remarks"], ["reference", "Cheque / ref no"], ["withdrawal", "Withdrawal (debit)"],
		["deposit", "Deposit (credit)"], ["amount", "Single amount column"], ["drcr", "Dr / Cr column"], ["balance", "Balance"]];
	const sel = (f) => `<select class="bu-map" data-f="${f}"><option value="-1">— none —</option>${head.map((h, i) =>
		`<option value="${i}" ${b.map[f] === i ? "selected" : ""}>${esc(h).slice(0, 40)}</option>`).join("")}</select>`;
	b.rows = buildRows(b.raw, b.hi, b.map);
	const dep = b.rows.reduce((s, r) => s + r.deposit, 0), wd = b.rows.reduce((s, r) => s + r.withdrawal, 0);
	const dates = b.rows.map((r) => r.date).sort();
	const tnote = b.tpl ? (b.tplHit ? `<div class="okb">${ICON("check")} Same layout as this account’s saved format — columns set by themselves.</div>`
			: `<div class="warn">This file’s heading row is not the same as the saved format. Check the columns; saving will replace the saved format with this one.</div>`)
		: `<div class="hint">First upload for this account: once saved, this layout becomes its template for next time.</div>`;
	let h = tnote + `<div class="box"><h3>Columns <span class="muted">found automatically — change any that are wrong</span></h3>
		<div class="bar"><label class="muted">Heading row <input type="number" id="bu-hi" min="1" value="${b.hi + 1}" style="width:70px"></label></div>
		<div class="mapgrid">${fields.map((f) => `<label><span>${f[1]}</span>${sel(f[0])}</label>`).join("")}</div></div>`;
	h += `<div class="tiles"><div class="tile"><div class="l">Entries</div><div class="v">${b.rows.length}</div><div class="s">${dates.length ? dt(dates[0]) + " – " + dt(dates[dates.length - 1]) : ""}</div></div>
		<div class="tile"><div class="l">Money in (deposits)</div><div class="v">${money(dep)}</div></div>
		<div class="tile"><div class="l">Money out (withdrawals)</div><div class="v">${money(wd)}</div></div></div>`;
	if (b.rows.length) {
		let pf = b.pfrom || dates[0], pt = b.pto || dates[dates.length - 1];
		if (pf > dates[0]) pf = dates[0];
		if (pt < dates[dates.length - 1]) pt = dates[dates.length - 1];
		b.pfrom = pf; b.pto = pt;
		h += `<div class="bar"><b>Statement period</b> <input type="date" id="bu-pfrom" value="${esc(pf)}"> to <input type="date" id="bu-pto" value="${esc(pt)}">
			<span class="muted">from the file — change it if the bank statement covers more days than the entries (days with no entries)</span></div>`;
		h += `<div class="bar"><button class="btn pri" data-act="bu-save">Save ${b.rows.length} entries to ${esc(b.accLabel)}</button></div>
			<div class="box"><table><thead><tr><th>Date</th><th>Narration</th><th>Ref</th><th class="r">Withdrawal</th><th class="r">Deposit</th><th class="r">Balance</th></tr></thead><tbody>`;
		b.rows.slice(0, 25).forEach((r) => {
			h += `<tr><td>${dt(r.date)}</td><td>${esc(r.description).slice(0, 90)}</td><td>${esc(r.reference)}</td>
				<td class="r">${r.withdrawal ? money(r.withdrawal) : ""}</td><td class="r">${r.deposit ? money(r.deposit) : ""}</td><td class="r muted">${esc(r.balance)}</td></tr>`;
		});
		h += `</tbody></table>${b.rows.length > 25 ? `<div class="hint">… and ${b.rows.length - 25} more</div>` : ""}</div>`;
	} else {
		h += `<div class="warn">No entries read. Check the Date column and the Withdrawal / Deposit (or Amount) columns above, and the heading row number.</div>`;
	}
	q("#bu-out").innerHTML = h;
}

async function buFile(file) {
	q("#bu-out").innerHTML = `<div class="hint">Reading ${esc(file.name)}…</div>`;
	try {
		const raw = (await readStatement(file)).filter((r) => r && r.some((c) => String(c).trim() !== ""));
		const a = (S.bankAccounts || []).find((x) => x.name === S.bu.acc) || {};
		const t = S.bu.tpl;
		let hi = -1, map = null;
		if (t) {
			const k = tplKey(t.head);
			for (let i = 0; i < Math.min(raw.length, 60); i++) if (tplKey(raw[i]) === k) { hi = i; break; }
			if (hi >= 0) map = Object.assign({}, t.map);
		}
		S.bu.tplHit = hi >= 0;
		if (hi < 0) { hi = findHeader(raw); map = guessMap(raw[hi] || []); }
		Object.assign(S.bu, { raw: raw, hi: hi, map: map, file: file.name, accLabel: a.account_name || S.bu.acc, pfrom: "", pto: "" });
		// "Period 01/12/2026 to 15/12/2026" in the bank's title lines
		const td = [];
		raw.slice(0, hi).forEach((r) => r.forEach((c) => {
			if (typeof c !== "string") return;
			(c.match(/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\s\-]?[A-Za-z]{3}[A-Za-z]*[\s\-,]+\d{2,4}/g) || [])
				.forEach((part) => { const d = parseDate(part.trim()); if (d) td.push(d); });
		}));
		if (td.length >= 2) { td.sort(); S.bu.pfrom = td[0]; S.bu.pto = td[td.length - 1]; }
		buRender();
	} catch (e) {
		q("#bu-out").innerHTML = `<div class="warn">${esc(e.message || e)}</div>`;
	}
}

async function buSave(el) {
	const b = S.bu;
	el.disabled = true;
	frappe.dom.freeze(__("Saving {0} bank entries…", [b.rows.length]));
	try {
		const tpl = { head: (b.raw[b.hi] || []).map((c) => String(c || "")), map: b.map, file: b.file || "", saved: frappe.datetime.get_today() };
		const r = await call("bank_upload", { bank_account: b.acc, rows: JSON.stringify(b.rows), template: JSON.stringify(tpl),
			period_from: val("#bu-pfrom") || b.pfrom || "", period_to: val("#bu-pto") || b.pto || "" });
		frappe.dom.unfreeze();
		frappe.show_alert({ message: __("{0} new entries saved, {1} already there", [r.made, r.skipped]) + (r.template_saved && !b.tplHit ? " · " + __("this layout is saved as the account’s template") : ""), indicator: "green" }, 7);
		S.bankAccounts = null;
		viewBankCheck(b.acc);
	} catch (e) {
		frappe.dom.unfreeze();
		el.disabled = false;
	}
}

// ---------- the daily check
async function viewBankCheck(accName, show) {
	show = show || (S.bankShow || "check");
	S.bankShow = show;
	S.bankAcc = accName;
	S.here = () => viewBankCheck(accName, show);
	S.current = () => viewBankCheck(accName, show);
	setMenu("bank");
	if (!S.bankAccounts) await bankAccounts();
	const a = (S.bankAccounts || []).find((x) => x.name === accName) || { name: accName };
	crumbs([["Bank", () => viewBankAccounts("overview")], [a.account_name || accName, null]],
		`<a data-act="bank-up" data-acc="${esc(accName)}">↑ Upload statement</a>`);
	const keepScroll = q("#view").scrollTop;
	if (!S.bankKeep) loading();
	const r = periodRange(S.period);
	const d = await call("bank_list", { bank_account: accName, show: show, from_date: r[0], to_date: r[1] });
	const c = d.counts || {};
	const reasons = d.reasons || S.bankReasons || [];
	if (reasons.length) S.bankReasons = reasons;
	let h = `<h2 class="t">Bank check — ${esc(a.account_name || accName)}</h2>
		<div class="sub">For each entry pick the GST invoice it belongs to. If there is no invoice, choose why and write a remark.</div>
		${periodBar(`<select id="bk-acc">${(S.bankAccounts || []).map((x) => `<option value="${esc(x.name)}" ${x.name === accName ? "selected" : ""}>${esc(accLabel(x))}</option>`).join("")}</select>
		<select id="bk-show">${BANK_SHOW.map((s) => `<option value="${s[0]}" ${s[0] === show ? "selected" : ""}>${s[1]}</option>`).join("")}</select>`)}
		<div class="tiles"><div class="tile go" data-act="bk-show" data-show="check"><div class="l">To check</div><div class="v ${c.to_check ? "neg" : ""}">${c.to_check || 0}</div></div>
			<div class="tile go" data-act="bk-show" data-show="matched"><div class="l">Matched to invoice</div><div class="v">${c.matched || 0}</div></div>
			<div class="tile go" data-act="bk-show" data-show="noinv"><div class="l">No invoice, remarked</div><div class="v">${c.no_invoice || 0}</div></div>
			<div class="tile go" data-act="bk-show" data-show="all"><div class="l">All entries in period</div><div class="v">${c.total || 0}</div></div></div>`;
	const rows = d.rows || [];
	S.bankRows = {};
	rows.forEach((t) => { S.bankRows[t.name] = t; });
	if (!rows.length) {
		h += `<div class="hint">${show === "check" ? "Nothing left to check in this period. ✔" : "No entries here."}
			${!c.total ? ` <a data-act="bank-up" data-acc="${esc(accName)}">Upload a statement</a>` : ""}</div>`;
	}
	rows.forEach((t) => {
		const inn = Number(t.deposit || 0) > 0;
		const amt = inn ? t.deposit : t.withdrawal;
		h += `<div class="bt ${t.st === "Matched" ? "ok" : t.st ? "nb" : ""}">
			<div class="bt-h"><div class="bt-sl" title="Serial no. of this entry in the account for its financial year (date order)">${t.sl || ""}</div><div class="bt-d">${dt(t.date)}</div>
				<div class="bt-n">${esc(t.description || "(no narration)")}${t.ref ? `<span class="muted"> · ref ${esc(t.ref)}</span>` : ""}</div>
				<div class="bt-m ${inn ? "in" : "outm"}">${inn ? "+ " : "− "}${money(amt)}<span>${inn ? "money in → sales invoice" : "money out → purchase invoice"}</span></div></div>
			<div class="bt-a">`;
		if (t.st === "Matched") {
			const mi = (t.minfo || [])[0] || {};
			h += `<span class="pill green">✔ Matched</span> <a data-act="open" data-dt="${esc(t.mdt)}" data-name="${esc(t.mname)}">${esc(t.mname)}</a>
				${mi.ds === 0 ? `<span class="pill orange" title="Open it, check and submit">draft – check &amp; submit</span>` : mi.ds === 2 ? `<span class="pill red">cancelled</span>` : ""}
				<span class="muted">${esc(mi.party || "")}${mi.g ? " · " + money(mi.g) : ""}${mi.project ? " · " + esc(pLabel(findProject(mi.project))) : ""}</span>
				${t.remarks ? `<span class="muted"> · ${esc(t.remarks)}</span>` : ""}
				<button class="btn sm" data-act="bk-undo" data-txn="${esc(t.name)}">Undo</button>${bdLine(t, false)}`;
		} else if (t.st === "No Invoice") {
			h += `<span class="pill orange">No invoice</span> <b>${esc(t.reason || "")}</b> — ${esc(t.remarks || "")}
				<span class="muted">${t.checked_by ? " · " + esc(t.checked_by) : ""}</span>
				<button class="btn sm" data-act="bk-undo" data-txn="${esc(t.name)}">Undo</button>${bdLine(t, false)}`;
		} else {
			h += bdLine(t, true);
			if ((t.cands || []).length) {
				h += `<div class="bt-c"><span class="muted">Possible invoice:</span>${t.cands.map((x) => `
					<button class="cand" data-act="bk-match" data-txn="${esc(t.name)}" data-dt="${esc(x.doctype)}" data-name="${esc(x.name)}"
						title="${esc(x.note)}"><b>${esc(x.name)}</b> ${esc(x.party || "")} · ${money(x.amount)} · ${dt(x.date)}
						<span class="${x.note.indexOf("exact") === 0 ? "ex" : "nx"}">${esc(x.note)}</span></button>`).join("")}</div>`;
			} else {
				h += `<div class="bt-c"><span class="warn">No ${inn ? "sales" : "purchase"} invoice with this amount.</span></div>`;
			}
			if (t.tally) h += tallyLine(t);
			h += `<div class="bt-f">
				<input class="bk-inv" data-txn="${esc(t.name)}" placeholder="Other invoice no.">
				<button class="btn sm" data-act="bk-other" data-txn="${esc(t.name)}">Match</button>
				<span class="sep2">or</span>
				<select class="bk-rsn" data-txn="${esc(t.name)}"><option value="">No invoice — why?</option>${reasons.map((x) => `<option>${esc(x)}</option>`).join("")}</select>
				<input class="bk-rem" data-txn="${esc(t.name)}" placeholder="Remark (what is this entry?)">
				<button class="btn sm pri" data-act="bk-noinv" data-txn="${esc(t.name)}">Save remark</button></div>`;
		}
		h += `</div></div>`;
	});
	showView(h);
	if (S.bankKeep) { q("#view").scrollTop = keepScroll; S.bankKeep = false; }
}

// ---------- entry details: who it was paid to / received from, cost center, purpose, then the invoice
async function bankDetOpts() {
	if (S.bdo && S.bdo.company === S.company) return S.bdo;
	const d = await call("bank_det_opts", {});
	d.company = S.company;
	S.bdo = d;
	return d;
}
const BD_DEFAULT_INV = { "Vendor with GST": "Yes", "Vendor without GST": "Yes", Client: "Yes" };
const BD_REASON = { Employee: "Salary / wages", "Own account transfer": "Transfer between own accounts", "Walk-in / one-time": "Other", Others: "Other" };
const BD_CSS = `<style>.bd-head{background:#f7f8fa;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:13px}.bd-h{margin:14px 0 6px;font-weight:600}.bd-t td{vertical-align:middle}.bd-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}</style>`;
const INV_YES = "Yes – make or match the invoice", INV_NO = "No – no invoice for this entry";
function bdNameList(o, who) {
	if (who === "Vendor with GST") return o.suppliers.filter((x) => x.g).map((x) => ({ label: x.nm + " · " + x.g, value: x.nm }));
	if (who === "Vendor without GST" || who === "Walk-in / one-time") return o.suppliers.map((x) => ({ label: x.nm + (x.g ? " · " + x.g : " · no GST"), value: x.nm }));
	if (who === "Client") return o.customers.map((x) => ({ label: x.nm + (x.g ? " · " + x.g : "") + " · customer", value: x.nm }))
		.concat(o.leads.map((x) => ({ label: x.nm + " · CRM " + x.n, value: x.nm + " [" + x.n + "]" })));
	if (who === "Others") return o.customers.map((x) => ({ label: x.nm + " · customer", value: x.nm })).concat(o.suppliers.map((x) => ({ label: x.nm + " · vendor", value: x.nm })));
	return [];
}
// the typed name → an existing supplier / customer / CRM lead, if there is one
function bdResolve(o, who, typed) {
	const t = String(typed || "").trim(), norm = (x) => String(x || "").toLowerCase().replace(/\s+/g, " ").trim(), lo = norm(t);
	if (!t) return { doctype: "", name: "", label: "" };
	const lead = t.match(/\[([^\]]+)\]$/);
	if (lead) { const l = o.leads.find((x) => x.n === lead[1]); if (l) return { doctype: "Lead", name: l.n, label: l.nm }; }
	const find = (arr) => arr.find((x) => norm(x.n) === lo || norm(x.nm) === lo);
	if (who.indexOf("Vendor") === 0 || who === "Walk-in / one-time") { const s = find(o.suppliers); if (s) return { doctype: "Supplier", name: s.n, label: s.nm, gstin: s.g }; }
	if (who === "Client") {
		const c = find(o.customers); if (c) return { doctype: "Customer", name: c.n, label: c.nm, gstin: c.g };
		const l = find(o.leads); if (l) return { doctype: "Lead", name: l.n, label: l.nm };
	}
	if (who === "Others") {
		const c = find(o.customers); if (c) return { doctype: "Customer", name: c.n, label: c.nm };
		const s = find(o.suppliers); if (s) return { doctype: "Supplier", name: s.n, label: s.nm };
	}
	return { doctype: "", name: "", label: t };
}

async function bankDetails(txn) {
	const t = (S.bankRows || {})[txn];
	if (!t) return;
	const o = await bankDetOpts();
	const inn = Number(t.deposit || 0) > 0, amt = inn ? t.deposit : t.withdrawal;
	const whoList = inn ? o.who_in : o.who_out;
	const others = (S.bankAccounts || []).filter((x) => x.name !== S.bankAcc);
	// nothing given yet: start from the same entry in Tally (who was paid / who paid)
	const tl = (!t.ptype && t.tally && t.tally.party_type === (inn ? "Customer" : "Supplier")) ? t.tally : null;
	const who0 = whoList.indexOf(t.ptype) >= 0 ? t.ptype : tl ? (inn ? "Client" : (tl.gstin ? "Vendor with GST" : "Vendor without GST")) : "";
	const name0 = t.pdt === "Lead" ? (t.pname || "") + " [" + t.party + "]" : (t.pname || (tl ? tl.pname || tl.party : ""));
	if (tl && !t.project && tl.project) t.project = tl.project;
	const H = {};
	let dlg = null;
	dlg = new frappe.ui.Dialog({
		title: __("Entry details · {0} {1}", [inn ? "+" : "−", money(amt)]), size: "large",
		fields: [
			{ fieldtype: "HTML", fieldname: "head" },
			{ fieldtype: "Select", fieldname: "who", label: inn ? __("Received from") : __("Paid to"), reqd: 1, options: [""].concat(whoList), default: who0,
				onchange: () => H.who && H.who() },
			{ fieldtype: "Data", fieldname: "party_name", label: __("Name"), depends_on: "eval:doc.who && !['Employee','Own account transfer'].includes(doc.who)",
				description: __("Type to search, or type a new name") },
			{ fieldtype: "Link", fieldname: "employee", label: __("Employee"), options: "Employee", depends_on: "eval:doc.who=='Employee'",
				default: t.pdt === "Employee" ? t.party : "" },
			{ fieldtype: "Select", fieldname: "own_acc", label: __("Other bank account"), depends_on: "eval:doc.who=='Own account transfer'",
				options: [""].concat(others.map((x) => x.name)), default: t.pdt === "Bank Account" ? t.party : "" },
			{ fieldtype: "HTML", fieldname: "party_hint" },
			{ fieldtype: "Section Break", label: __("Where it belongs") },
			{ fieldtype: "Link", fieldname: "project", label: __("Project / site"), options: "Project", default: t.project || "",
				get_query: () => ({ filters: { company: S.company, status: "Open" } }), onchange: () => H.project && H.project() },
			{ fieldtype: "Link", fieldname: "cost_center", label: __("Cost center"), options: "Cost Center", reqd: 1, default: t.cc || "",
				description: __("Pick the project first to see only its cost centers (Material, Manpower …)"),
				get_query: () => {
					const p = (o.projects || []).find((x) => x.n === (dlg && dlg.get_value("project")));
					const base = p && p.cc ? (p.cc_group ? p.cc : (o.cc_parent || {})[p.cc] || "") : "";
					return base ? { filters: { company: S.company, is_group: 0, parent_cost_center: base } } : { filters: { company: S.company, is_group: 0 } };
				} },
			{ fieldtype: "Column Break" },
			{ fieldtype: "Data", fieldname: "purpose", label: __("Purpose"), default: t.purpose || "", description: __("e.g. Material, Manpower, Equipment rent, Diesel — or your own"),
				onchange: () => H.project && H.project(true) },
			{ fieldtype: "Small Text", fieldname: "remarks", label: __("Remark"), default: t.st === "No Invoice" ? (t.remarks || "") : "" },
			{ fieldtype: "Section Break", label: __("Invoice") },
			{ fieldtype: "Select", fieldname: "inv", label: __("Is a GST invoice needed?"), options: [INV_YES, INV_NO],
				default: t.inv_needed === "No" ? INV_NO : t.inv_needed === "Yes" ? INV_YES : INV_YES },
			{ fieldtype: "Select", fieldname: "reason", label: __("Why no invoice"), options: [""].concat(o.reasons), depends_on: `eval:doc.inv=='${INV_NO}'`,
				default: t.reason || "" },
			{ fieldtype: "Check", fieldname: "make_doc", default: 1, depends_on: `eval:doc.inv=='${INV_YES}' && ['Vendor with GST','Vendor without GST','Client'].includes(doc.who)`,
				label: inn ? __("Make the sales invoice now with these items and match it to this entry") : __("Make the purchase bill now with the supplier's bill no. and match it to this entry") },
			{ fieldtype: "Data", fieldname: "bill_no", label: inn ? __("Customer's PO / reference (optional)") : __("Supplier's bill no."),
				depends_on: `eval:doc.inv=='${INV_YES}' && doc.make_doc && ['Vendor with GST','Vendor without GST','Client'].includes(doc.who)` },
			{ fieldtype: "Date", fieldname: "bill_date", label: inn ? __("Invoice date") : __("Bill date"), default: t.date,
				depends_on: `eval:doc.inv=='${INV_YES}' && doc.make_doc && ['Vendor with GST','Vendor without GST','Client'].includes(doc.who)` },
			{ fieldtype: "Check", fieldname: "make_order", default: 1,
				depends_on: `eval:doc.inv=='${INV_YES}' && doc.make_doc && ['Vendor with GST','Vendor without GST','Client'].includes(doc.who)`,
				label: inn ? __("Also make the sales order (SO) first") : __("Also make the purchase order (PO) first") },
			Object.assign(docLinesField(amt, inn, `eval:doc.inv=='${INV_YES}' && doc.make_doc && ['Vendor with GST','Vendor without GST','Client'].includes(doc.who)`), { reqd: 0 }),
			...docTaxFields(inn, o, `eval:doc.inv=='${INV_YES}' && doc.make_doc && ['Vendor with GST','Vendor without GST','Client'].includes(doc.who)`),
			{ fieldtype: "Section Break" },
			{ fieldtype: "HTML", fieldname: "doc_calc" },
			...docOptFields(inn, `eval:doc.inv=='${INV_YES}' && doc.make_doc && ['Vendor with GST','Vendor without GST','Client'].includes(doc.who)`),
		],
		primary_action_label: __("Save and continue"),
		primary_action: (v) => bankDetSave(dlg, t, o, v),
	});
	dlg.fields_dict.head.$wrapper.html(BD_CSS + `<div class="bd-head"><b>${dt(t.date)}</b> · ${frappe.utils.escape_html(t.description || "")}${t.ref ? ` · ref ${frappe.utils.escape_html(t.ref)}` : ""}
		<div class="${inn ? "text-success" : "text-danger"}" style="font-weight:600;margin-top:4px">${inn ? "Money in" : "Money out"} ${money(amt)}</div>${companyLine(o)}</div>`);
	const inp = dlg.fields_dict.party_name.$input[0];
	inp.value = name0;
	let aw = null;
	try { aw = new Awesomplete(inp, { list: bdNameList(o, who0), minChars: 0, maxItems: 40, autoFirst: true }); } catch (e) { /* plain text box then */ }
	const hint = () => {
		const v = dlg.get_values(true) || {};
		const r = bdResolve(o, v.who || "", inp.value);
		let h = "";
		if (v.who && inp.value) {
			if (r.doctype) h = `<span class="text-success">✓ ${r.doctype === "Lead" ? "CRM lead" : r.doctype} <b>${frappe.utils.escape_html(r.label)}</b>${r.gstin ? " · GSTIN " + r.gstin : ""}</span>`;
			else h = `<span class="text-muted">New name — not in ${v.who === "Client" ? "customers / CRM" : "vendors"} yet${["Vendor with GST", "Vendor without GST", "Client"].indexOf(v.who) >= 0 ? ". You can create it on the next step." : "."}</span>`;
			if (v.who === "Vendor with GST" && r.doctype === "Supplier" && !r.gstin) h += ` <span class="text-warning">· this vendor has no GSTIN</span>`;
		}
		dlg.fields_dict.party_hint.$wrapper.html(h ? `<div style="margin:-6px 0 8px;font-size:12px">${h}</div>` : "");
		const pk = r.doctype === (inn ? "Customer" : "Supplier") ? r.name : "";
		if (pk !== dlg.__taxParty) { dlg.__taxParty = pk; docTaxAuto(dlg, inn, o, pk); }
	};
	inp.addEventListener("input", hint);
	inp.addEventListener("awesomplete-selectcomplete", hint);
	inp.addEventListener("focus", () => { if (aw && !inp.value) aw.evaluate(); });
	let ready = false;
	H.who = () => {
		const w = dlg.get_value("who");
		if (aw) aw.list = bdNameList(o, w);
		if (!ready) return;
		dlg.set_value("inv", (BD_DEFAULT_INV[w] || "No") === "Yes" ? INV_YES : INV_NO);
		if (BD_REASON[w]) dlg.set_value("reason", BD_REASON[w]);
		hint();
	};
	// the project's cost centers: its own group, or the group its cost center sits in (… Material / Manpower / General …)
	const ccBase = (p) => (p && p.cc ? (p.cc_group ? p.cc : (o.cc_parent || {})[p.cc] || "") : "");
	H.project = (byPurpose) => setTimeout(() => {
		const p = (o.projects || []).find((x) => x.n === dlg.get_value("project"));
		if (p && p.cc) {
			const cur = dlg.get_value("cost_center") || "";
			const base = ccBase(p);
			const kids = base ? Object.keys(o.cc_parent || {}).filter((c) => o.cc_parent[c] === base) : [];
			const SYN = { salary: "manpower", wages: "manpower", labour: "manpower", labor: "manpower", cement: "material", steel: "material", subcontract: "subcontracting", rent: "equipment rent", overhead: "overheads" };
			const pur = String(dlg.get_value("purpose") || "").toLowerCase(), w0 = pur.split(/[\s\/,]+/)[0], w = SYN[w0] || w0;
			const byPur = w.length >= 4 ? kids.find((c) => c.toLowerCase().indexOf(" " + w) >= 0) : "";
			let pick = byPur || "";
			if (!pick && !byPurpose && (kids.indexOf(cur) < 0 && cur !== p.cc)) pick = p.cc_group ? (kids.find((c) => / General - /.test(c)) || "") : p.cc;
			if (pick && pick !== cur) dlg.set_value("cost_center", pick);
			setTimeout(() => subcCc(dlg, o), 300);
		}
		const v = dlg.get_values(true) || {};
		if (p && p.customer && v.who === "Client" && !inp.value) { const c = o.customers.find((x) => x.n === p.customer); inp.value = c ? c.nm : p.customer; hint(); }
	}, 150);
	try {
		const pin = dlg.fields_dict.purpose.$input[0];
		const plist = (o.purposes || []).slice();
		["Material", "Manpower", "Equipment cost", "Equipment rent", "Subcontracting", "Overheads", "Diesel", "Transport"].forEach((x) => { if (!plist.some((y) => y.toLowerCase() === x.toLowerCase())) plist.push(x); });
		const pa = new Awesomplete(pin, { list: plist, minChars: 0, maxItems: 30 });
		pin.addEventListener("awesomplete-selectcomplete", () => H.project(true));
		pin.addEventListener("focus", () => pa.evaluate());
	} catch (e) { /* ignore */ }
	if (!t.cc && !t.project) dlg.set_value("cost_center", o.default_cc || "");
	if (dlg.fields_dict.subcontract) dlg.fields_dict.subcontract.df.onchange = () => subcCc(dlg, o);
	dlg.show();
	docLinesWatch(dlg, amt, "doc_calc", o, inn);
	{ const r0 = bdResolve(o, dlg.get_value("who") || "", inp.value); docTaxAuto(dlg, inn, o, r0.doctype === (inn ? "Customer" : "Supplier") ? r0.name : ""); }
	setTimeout(() => { ready = true; }, 400);
	hint();
}

async function bankDetSave(dlg, t, o, v) {
	const who = v.who;
	const inp = dlg.fields_dict.party_name.$input[0];
	let pdt = "", party = "", pname = "";
	if (who === "Employee") {
		if (!v.employee) return frappe.msgprint(__("Choose the employee."));
		pdt = "Employee"; party = v.employee; const e = o.employees.find((x) => x.n === v.employee); pname = e ? e.nm : v.employee;
	} else if (who === "Own account transfer") {
		if (!v.own_acc) return frappe.msgprint(__("Choose the other bank account."));
		pdt = "Bank Account"; party = v.own_acc; pname = v.own_acc;
	} else {
		const r = bdResolve(o, who, inp.value);
		if (!r.label) return frappe.msgprint(__("Type the name."));
		pdt = r.doctype; party = r.name; pname = r.label;
	}
	const need = v.inv === INV_NO ? "No" : "Yes";
	if (need === "No" && !v.reason) return frappe.msgprint(__("Choose why there is no invoice."));
	const inn0 = Number(t.deposit || 0) > 0;
	const wantDoc = need === "Yes" && v.make_doc && pdt === (inn0 ? "Customer" : "Supplier");
	if (wantDoc) {
		if (!inn0 && !(v.bill_no || "").trim()) return frappe.msgprint(__("Type the supplier's bill no."));
		if (!v.project) return frappe.msgprint(__("Pick the project / site."));
		const ln = docLinesOut(v.lines);
		if (!ln.length || ln.some((r) => !r.item_code)) return frappe.msgprint(__("Pick the item / service on every line."));
	}
	const d = await call("bank_det_save", { txn: t.name, data: JSON.stringify({ who: who, party_doctype: pdt, party: party, party_name: pname,
		cost_center: v.cost_center, project: v.project || "", purpose: v.purpose || "", inv_needed: need, reason: v.reason || "", remarks: v.remarks || "" }) });
	dlg.hide();
	Object.assign(t, { ptype: who, pdt: pdt, party: party, pname: pname, cc: v.cost_center, project: v.project || "", purpose: v.purpose || "", inv_needed: need });
	if (need === "No") {
		frappe.show_alert({ message: __("Saved — no invoice ({0})", [v.reason]), indicator: "green" }, 4);
		return bankRefresh();
	}
	if (wantDoc) {
		try {
			const r = await call("bank_make_doc", { txn: t.name, data: JSON.stringify({ party: party, bill_no: v.bill_no || "", bill_date: v.bill_date || t.date,
				project: v.project, cost_center: v.cost_center || "", lines: docLinesOut(v.lines), make_order: v.make_order ? 1 : 0,
				tax_category: v.tax_category || "", taxes_template: v.taxes_template || "", draft: v.draft ? 1 : 0, subcontract: v.subcontract ? 1 : 0,
				tally: (t.tally || {}).voucher || "" }) });
			frappe.show_alert({ message: (r.order ? r.order + " + " : "") + r.name + " (" + money(r.grand_total) + ") " + (r.draft ? __("made as draft and matched – check and submit it") : __("made and matched")), indicator: "green" }, 8);
			return bankRefresh();
		} catch (e) { return bankRefresh(); }
	}
	if (pdt === (Number(t.deposit || 0) > 0 ? "Customer" : "Supplier")) return bankMakeDoc(t.name, { party: party, project: v.project || "", cost_center: v.cost_center });
	bankInvoiceStep(t, d, o);
}

function bankRefresh() {
	S.bankKeep = true;
	S.bankAccounts = null;
	return viewBankCheck(S.bankAcc, S.bankShow);
}

// step 2: match one of the party's invoices, bill an open order, or make the invoice / order
function bankInvoiceStep(t, d, o) {
	const inn = Number(t.deposit || 0) > 0, amt = inn ? t.deposit : t.withdrawal;
	const E = frappe.utils.escape_html;
	const idt = inn ? "Sales Invoice" : "Purchase Invoice", odt = inn ? "Sales Order" : "Purchase Order", pdt = inn ? "Customer" : "Supplier";
	let h = BD_CSS + `<div class="bd-head"><b>${E(t.pname)}</b> · ${inn ? "money in" : "money out"} <b>${money(amt)}</b> · ${dt(t.date)}${t.project ? " · " + E(t.project) : ""}</div>`;
	if (t.pdt === pdt) {
		const inv = d.invoices || [];
		h += `<h6 class="bd-h">Invoices of ${E(t.pname)} not yet matched</h6>`;
		h += inv.length ? `<table class="table table-sm bd-t"><tbody>${inv.map((x) => `<tr><td><b>${E(x.name)}</b></td><td>${dt(x.date)}</td>
			<td class="text-right">${money(x.g)}${Number(x.o) > 0 ? `<div class="text-muted small">due ${money(x.o)}</div>` : ""}</td>
			<td class="small ${Math.abs(Number(x.g) - amt) <= 1 || Math.abs(Number(x.o) - amt) <= 1 ? "text-success" : "text-muted"}">${Math.abs(Number(x.g) - amt) <= 1 || Math.abs(Number(x.o) - amt) <= 1 ? "same amount" : ""}</td>
			<td class="text-right"><button class="btn btn-xs btn-primary" data-bd="match" data-n="${E(x.name)}">Match</button></td></tr>`).join("")}</tbody></table>`
			: `<div class="text-muted small">None.</div>`;
		if ((d.drafts || []).length) h += `<h6 class="bd-h">Draft invoices (not submitted)</h6>${d.drafts.map((x) => `<button class="btn btn-xs btn-default" data-bd="open" data-dt="${idt}" data-n="${E(x.name)}">${E(x.name)} · ${money(x.g)}</button>`).join(" ")}`;
		h += `<h6 class="bd-h">Open ${inn ? "sales" : "purchase"} orders to bill</h6>`;
		h += (d.orders || []).length ? `<table class="table table-sm bd-t"><tbody>${d.orders.map((x) => `<tr><td><b>${E(x.name)}</b></td><td>${dt(x.date)}</td>
			<td class="text-right">${money(x.g)}</td><td class="small text-muted">${Math.round(Number(x.per_billed || 0))}% billed${x.project ? " · " + E(x.project) : ""}</td>
			<td class="text-right"><button class="btn btn-xs btn-default" data-bd="from-order" data-n="${E(x.name)}">Make invoice from this order</button></td></tr>`).join("")}</tbody></table>`
			: `<div class="text-muted small">None.</div>`;
		h += `<div class="bd-acts"><button class="btn btn-sm btn-primary" data-bd="new-inv">＋ New ${inn ? "sales" : "purchase"} invoice</button>
			<button class="btn btn-sm btn-default" data-bd="new-order">＋ New ${inn ? "sales" : "purchase"} order first</button></div>`;
	} else if (t.pdt === "Lead") {
		h += `<div class="alert alert-info small">${E(t.pname)} is a CRM lead, not a customer yet. Make the customer first, then the invoice.</div>
			<div class="bd-acts"><button class="btn btn-sm btn-primary" data-bd="lead-cust">Make customer from lead ${E(t.party)}</button></div>`;
	} else if (t.ptype.indexOf("Vendor") === 0 || t.ptype === "Client" || t.ptype === "Walk-in / one-time") {
		h += `<div class="alert alert-warning small"><b>${E(t.pname)}</b> is not a ${inn ? "customer" : "vendor"} yet. Create it to make the invoice.</div>
			<div class="bd-acts"><button class="btn btn-sm btn-primary" data-bd="new-party">＋ Create ${inn ? "customer" : "vendor"} ${E(t.pname)}</button></div>`;
	} else {
		h += `<div class="text-muted">For ${E(t.ptype)} pick the invoice number in the entry, or mark it “no invoice”.</div>`;
	}
	h += `<div class="text-muted small" style="margin-top:10px">After the invoice is submitted, come back to Bank check — it is shown first under “Possible invoice” for this entry.</div>`;
	const dlg = new frappe.ui.Dialog({ title: __("Invoice for this entry"), size: "large", fields: [{ fieldtype: "HTML", fieldname: "b" }],
		primary_action_label: __("Later"), primary_action: () => { dlg.hide(); bankRefresh(); } });
	dlg.fields_dict.b.$wrapper.html(h);
	const back = [["Bank", () => viewBankAccounts("overview")], [((S.bankAccounts || []).find((x) => x.name === S.bankAcc) || {}).account_name || S.bankAcc, () => viewBankCheck(S.bankAcc)]];
	const vals = { project: t.project, cost_center: t.cc };
	vals[inn ? "customer" : "supplier"] = t.party;
	dlg.$wrapper.on("click", "[data-bd]", async (e) => {
		const b = e.currentTarget.dataset, k = b.bd;
		if (k === "match") { dlg.hide(); await call("bank_set", { txn: t.name, status: "Matched", doctype: idt, name: b.n }); frappe.show_alert({ message: __("Matched to {0}", [b.n]), indicator: "green" }); return bankRefresh(); }
		dlg.hide();
		if (k === "open") return frameForm(b.dt, b.n, back);
		if (k === "from-order") return frameMapped(inn ? "erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice"
			: "erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_invoice", b.n, { cost_center: t.cc }, back, "New " + idt + " from " + b.n);
		if (k === "new-inv") return bankMakeDoc(t.name, { party: t.party, project: t.project, cost_center: t.cc });
		if (k === "new-order") return frameNew(odt, vals, null, back);
		if (k === "lead-cust") return frameMapped("erpnext.crm.doctype.lead.lead.make_customer", t.party, {}, back, "New customer from " + t.party);
		if (k === "new-party") return frameNew(inn ? "Customer" : "Supplier", inn ? { customer_name: t.pname } : { supplier_name: t.pname }, null, back);
	});
	dlg.show();
}


// the same payment / receipt as entered in Tally: who, project, narration, and what to do with it
function tallyLine(t) {
	const x = t.tally;
	const inn = Number(t.deposit || 0) > 0;
	const isParty = x.party_type === "Supplier" || x.party_type === "Customer";
	const right = isParty && x.party_type === (inn ? "Customer" : "Supplier");
	const acc = (x.accounts || []).map((a) => String(a).replace(/ - [A-Z]+$/, "")).join(", ");
	return `<div class="bt-tl"><div class="tl-t">📒 <b>In Tally</b>${x.utr ? ` <span class="pill green" title="The bank reference is in the Tally entry">same ref</span>` : ""}
			<a data-act="open" data-dt="Journal Entry" data-name="${esc(x.je)}">${esc(x.voucher || x.je)}</a> · ${dt(x.date)}</div>
		<div class="tl-b">${isParty ? `${inn ? "Received from" : "Paid to"} <b>${esc(x.pname || x.party)}</b> ${x.gstin ? `<span class="muted">GSTIN ${esc(x.gstin)}</span>` : `<span class="neg">no GSTIN</span>`}`
			: x.party ? `${esc(x.party_type)}: <b>${esc(x.pname || x.party)}</b>` : `Account: <b>${esc(acc || "—")}</b>`}
			${isParty && acc ? ` <span class="muted">· ${esc(acc)}</span>` : ""}
			${x.project ? ` · project <b>${esc(pLabel(findProject(x.project) || { name: x.project }))}</b>` : ""}
			${x.narration ? `<div class="muted tl-n">“${esc(x.narration)}”</div>` : ""}</div>
		<div class="tl-a"><button class="btn sm pri" data-act="bk-mkpi" data-txn="${esc(t.name)}">＋ Make ${inn ? "sales invoice (and SO)" : "purchase bill (and PO)"} here &amp; match</button>
			<button class="btn sm" data-act="bk-tl-no" data-txn="${esc(t.name)}">No invoice needed (as in Tally)</button></div></div>`;
}
async function bankTallyUse(txn, noInvoice) {
	const t = (S.bankRows || {})[txn];
	if (!t || !t.tally) return;
	const x = t.tally;
	const inn = Number(t.deposit || 0) > 0;
	const right = x.party_type === (inn ? "Customer" : "Supplier");
	if (noInvoice) {
		const reasons = S.bankReasons || [];
		const d = await new Promise((res) => {
			const dl = new frappe.ui.Dialog({ title: __("No invoice for this entry"), fields: [
				{ fieldtype: "Select", fieldname: "reason", label: __("Why no invoice"), reqd: 1, options: [""].concat(reasons.length ? reasons : ["Advance (invoice to follow)", "Salary / wages", "Bank charges / interest", "Tax / statutory payment", "Transfer between own accounts", "Other"]) },
				{ fieldtype: "Small Text", fieldname: "remarks", label: __("Remark"), reqd: 1,
					default: "Tally " + (x.voucher || x.je) + ": " + (x.pname || x.party || (x.accounts || []).join(", ")) + (x.narration ? " – " + x.narration : "") }],
				primary_action_label: __("Save"), primary_action: (v) => { dl.hide(); res(v); } });
			dl.onhide = () => res(null);
			dl.show();
		});
		if (!d) return;
		await call("bank_set", { txn: txn, status: "No Invoice", reason: d.reason, remarks: d.remarks });
		frappe.show_alert({ message: __("Saved — no invoice"), indicator: "green" }, 4);
		return bankRefresh();
	}
	if (!right) return;
	const who = inn ? "Client" : (x.gstin ? "Vendor with GST" : "Vendor without GST");
	const d = await call("bank_det_save", { txn: txn, data: JSON.stringify({ who: who, party_doctype: x.party_type, party: x.party, party_name: x.pname || x.party,
		cost_center: x.cost_center, project: x.project || "", purpose: "Tally " + (x.voucher || x.je), inv_needed: "Yes" }) });
	Object.assign(t, { ptype: who, pdt: x.party_type, party: x.party, pname: x.pname || x.party, cc: x.cost_center, project: x.project || "", purpose: "Tally " + (x.voucher || x.je), inv_needed: "Yes" });
	const o = await bankDetOpts();
	bankInvoiceStep(t, d, o);
}

// item lines for an order / invoice made from a bank line: item, description, qty, rate before GST, GST %
const GST_RATES = ["0", "5", "12", "18", "28"];
function docLinesField(amt, inn, depends) {
	const f = { fieldtype: "Table", fieldname: "lines", label: inn ? __("Items sold") : __("Items bought"), reqd: 1, in_place_edit: true,
		data: [{ qty: 1, rate: Math.round(Number(amt || 0) / 1.18 * 100) / 100, gst_rate: "18" }],
		fields: [
			{ fieldtype: "Link", fieldname: "item_code", label: __("Item / service"), options: "Item", in_list_view: 1, reqd: 1, columns: 3,
				get_query: () => ({ filters: { disabled: 0 } }) },
			{ fieldtype: "Data", fieldname: "description", label: __("Description"), in_list_view: 1, columns: 3 },
			{ fieldtype: "Float", fieldname: "qty", label: __("Qty"), in_list_view: 1, default: 1, columns: 1 },
			{ fieldtype: "Currency", fieldname: "rate", label: __("Rate before GST"), in_list_view: 1, reqd: 1, columns: 2 },
			{ fieldtype: "Select", fieldname: "gst_rate", label: __("GST %"), options: GST_RATES, default: "18", in_list_view: 1, columns: 1 },
		] };
	if (depends) f.depends_on = depends;
	return f;
}
function docLinesTotal(rows) {
	let net = 0, tax = 0;
	(rows || []).forEach((r) => { const n = Number(r.qty || 0) * Number(r.rate || 0); net += n; tax += n * Number(r.gst_rate || 0) / 100; });
	return { net: net, tax: tax, total: net + tax };
}
// last part of the popups: invoice as draft (ticked), subcontract (purchase)
function docOptFields(inn, depends) {
	const dep = (f) => (depends ? Object.assign(f, { depends_on: depends }) : f);
	const f = [dep({ fieldtype: "Check", fieldname: "draft", default: 1,
		label: inn ? __("Save the sales invoice as draft (check and submit it later); the order is submitted") : __("Save the bill as draft (check and submit it later); the PO is submitted") })];
	if (!inn) f.push(dep({ fieldtype: "Check", fieldname: "subcontract", default: 0, label: __("Subcontract (work given to a subcontractor) – marks the PO and the bill") }));
	return f;
}
function companyLine(o) {
	const c = o.company_info || {};
	return c.name ? `<div class="small" style="margin-top:4px">🏢 <b>${frappe.utils.escape_html(c.name)}</b>${c.gstin ? " · GSTIN " + frappe.utils.escape_html(c.gstin) : ""}${c.address ? ` <span class="text-muted">· ${frappe.utils.escape_html(c.address)}</span>` : ""}</div>` : "";
}
// subcontract ticked: the project's "Subcontracting" cost center
function subcCc(dlg, o) {
	if (!dlg.get_value("subcontract")) return;
	const p = (o.projects || []).find((y) => y.n === dlg.get_value("project"));
	if (!p || !p.cc) return;
	const base = p.cc_group ? p.cc : (o.cc_parent || {})[p.cc] || "";
	const kid = Object.keys(o.cc_parent || {}).find((c) => o.cc_parent[c] === base && /subcontract/i.test(c));
	if (kid) dlg.set_value("cost_center", kid);
}

// GST part, as on the standard form: tax category (In-State / Out-State / Reverse Charge), the taxes template and its tax table
const TAX_CATS = ["In-State", "Out-State", "Reverse Charge In-State", "Reverse Charge Out-State", "No GST"];
function docTaxFields(inn, o, depends) {
	const tpls = ((o.tax_tpl || {})[inn ? "sales" : "purchase"]) || [];
	const dep = (f) => (depends ? Object.assign(f, { depends_on: depends }) : f);
	return [
		dep({ fieldtype: "Section Break", label: __("Taxes (GST)") }),
		dep({ fieldtype: "Select", fieldname: "tax_category", label: __("Tax category"), options: TAX_CATS, default: "In-State",
			description: __("From the GSTIN: same state = In-State (CGST + SGST), other state = Out-State (IGST)") }),
		dep({ fieldtype: "Column Break" }),
		dep({ fieldtype: "Select", fieldname: "taxes_template", label: __("Sales / purchase taxes and charges template"), options: [""].concat(tpls.map((y) => y.name)) }),
		dep({ fieldtype: "Section Break" }),
		dep({ fieldtype: "HTML", fieldname: "tax_tbl" }),
	];
}
function docTaxTplFor(o, inn, cat) {
	const tpls = ((o.tax_tpl || {})[inn ? "sales" : "purchase"]) || [];
	if (cat === "No GST") return "";
	const t = tpls.find((y) => y.category === cat);
	return t ? t.name : "";
}
// party picked: set the tax category from its GSTIN (and so the template)
async function docTaxAuto(dlg, inn, o, party) {
	if (!dlg.fields_dict.tax_category) return;
	let g = "";
	if (party) { try { g = (await frappe.db.get_value(inn ? "Customer" : "Supplier", party, "gstin")).message.gstin || ""; } catch (e) { g = ""; } }
	const cg = String(o.company_gstin || "33");
	const cat = !g ? (inn ? "In-State" : "No GST") : (g.slice(0, 2) === cg.slice(0, 2) ? "In-State" : "Out-State");
	dlg.__gstin = g;
	if (dlg.get_value("tax_category") !== cat) await dlg.set_value("tax_category", cat);
	else await dlg.set_value("taxes_template", docTaxTplFor(o, inn, cat));
}
function docLinesWatch(dlg, amt, target, o, inn) {
	if (dlg.fields_dict.tax_category) {
		dlg.fields_dict.tax_category.df.onchange = () => dlg.set_value("taxes_template", docTaxTplFor(o, inn, dlg.get_value("tax_category")));
		dlg.fields_dict.taxes_template.df.onchange = () => setTimeout(show, 50);
	}
	function show() {
		const rows = (dlg.fields_dict.lines && dlg.fields_dict.lines.grid) ? dlg.fields_dict.lines.grid.get_data() : [];
		const c = docLinesTotal(rows);
		const cat = dlg.fields_dict.tax_category ? dlg.get_value("tax_category") : "";
		let addT = c.tax, dedT = 0, table = "";
		if (dlg.fields_dict.tax_category) {
			const tpls = ((o.tax_tpl || {})[inn ? "sales" : "purchase"]) || [];
			const tp = tpls.find((y) => y.name === dlg.get_value("taxes_template"));
			addT = 0;
			const trs = [];
			if (cat !== "No GST" && tp) {
				tp.rows.forEach((r) => {
					// templates are written for 18%: each line's own GST % scales the row
					let v = 0;
					rows.forEach((l) => { v += Number(l.qty || 0) * Number(l.rate || 0) * Number(l.gst_rate || 0) / 18 * Number(r.rate || 0) / 100; });
					if (r.deduct) dedT += v; else addT += v;
					trs.push(`<tr><td>${frappe.utils.escape_html(String(r.account).replace(/ - [A-Z]+$/, ""))}</td><td class="text-right">${r.rate}%</td>
						<td class="text-right ${r.deduct ? "text-danger" : ""}">${r.deduct ? "− " : ""}${money(v)}</td></tr>`);
				});
			}
			table = cat === "No GST" ? `<div class="small text-muted" style="margin-bottom:6px">No GST on this ${inn ? "invoice" : "bill"}.</div>`
				: !tp ? `<div class="small text-warning" style="margin-bottom:6px">Pick the taxes template.</div>`
				: `<table class="table table-sm table-bordered small" style="margin-bottom:6px"><thead><tr><th>Tax account</th><th class="text-right">Rate (for 18%)</th><th class="text-right">Amount</th></tr></thead><tbody>${trs.join("")}</tbody></table>`;
			if (!inn && cat && cat !== "No GST" && String(cat).indexOf("Reverse") < 0 && dlg.__gstin === "") table += `<div class="small text-danger">This supplier has no GSTIN: choose No GST or Reverse Charge, or add the GSTIN first.</div>`;
			dlg.fields_dict.tax_tbl.$wrapper.html(table);
		}
		const total = c.net + addT - dedT;
		const diff = total - Number(amt || 0);
		dlg.fields_dict[target].$wrapper.html(`<div class="small" style="margin:-4px 0 8px">Before GST <b>${money(c.net)}</b> + GST <b>${money(addT)}</b>${dedT ? ` − reverse charge <b>${money(dedT)}</b>` : ""} = <b>${money(total)}</b>
			· bank ${money(amt)}${Math.abs(diff) > 1 ? ` <span class="text-warning">· difference ${money(diff)} (part payment / advance? It is still matched.)</span>` : ` <span class="text-success">· same as the bank amount</span>`}</div>`);
	}
	dlg.$wrapper.on("change input blur", ".grid-body input, .grid-body select", () => setTimeout(show, 50));
	const iv = setInterval(() => { if (!dlg.$wrapper.is(":visible")) { clearInterval(iv); return; } show(); }, 1200);
	show();
}
const docLinesOut = (rows) => (rows || []).filter((r) => r.item_code || Number(r.rate || 0)).map((r) => ({ item_code: r.item_code || "",
	description: r.description || "", qty: Number(r.qty || 1), rate: Number(r.rate || 0), gst_rate: r.gst_rate || "0" }));

// make the order (ticked by default) and the invoice for a bank line in a popup, submit them and match the line
// money out: supplier's bill (purchase invoice) + purchase order; money in: sales invoice + sales order
async function bankMakeDoc(txn, pre) {
	const t = (S.bankRows || {})[txn];
	if (!t) return;
	pre = pre || {};
	const x = t.tally || {};
	const inn = Number(t.deposit || 0) > 0;
	const amt = Number(inn ? t.deposit : t.withdrawal);
	const PDT = inn ? "Customer" : "Supplier";
	const who = inn ? "customer" : "supplier";
	const o = await bankDetOpts();
	const party0 = pre.party || (x.party_type === PDT ? x.party : "") || (t.pdt === PDT ? t.party : "");
	const E = frappe.utils.escape_html;
	const expenseInTally = x.je && !x.party && (x.accounts || []).length;
	let d = null;
	const ccBase = (prj) => {
		const p = (o.projects || []).find((y) => y.n === prj);
		return p && p.cc ? (p.cc_group ? p.cc : (o.cc_parent || {})[p.cc] || "") : "";
	};
	const showOpen = async () => {
		const pty = d.get_value("party");
		const w = d.fields_dict.open.$wrapper;
		if (!pty) { w.html(""); return; }
		let r = {};
		try { r = await call("bank_party_docs", { txn: txn, party_doctype: PDT, party: pty }); } catch (e) { return; }
		const inv = r.invoices || [];
		w.html(inv.length ? `<div class="small" style="margin:4px 0 10px"><b>Already has a ${inn ? "sales invoice" : "bill"}?</b> Match it instead of making a new one:
			${inv.slice(0, 6).map((y) => `<div style="margin-top:4px"><button class="btn btn-xs btn-default" data-m="${E(y.name)}">Match</button> <b>${E(y.name)}</b> · ${dt(y.date)} · ${money(y.g)}
				${Number(y.o) > 0 ? `<span class="text-muted">due ${money(y.o)}</span>` : ""} ${Math.abs(Number(y.g) - amt) <= 1 || Math.abs(Number(y.o) - amt) <= 1 ? `<span class="text-success">same amount</span>` : ""}</div>`).join("")}</div>` : "");
		w.find("[data-m]").on("click", async (e) => {
			const n = e.currentTarget.dataset.m;
			d.hide();
			await call("bank_set", { txn: txn, status: "Matched", doctype: inn ? "Sales Invoice" : "Purchase Invoice", name: n });
			frappe.show_alert({ message: __("Matched to {0}", [n]), indicator: "green" });
			bankRefresh();
		});
	};
	d = new frappe.ui.Dialog({
		title: inn ? __("Sales invoice for this receipt · {0}", [money(amt)]) : __("Purchase bill for this payment · {0}", [money(amt)]), size: "large",
		fields: [
			{ fieldtype: "HTML", fieldname: "head" },
			{ fieldtype: "Section Break" },
			{ fieldtype: "Link", fieldname: "party", label: inn ? __("Customer") : __("Supplier"), options: PDT, reqd: 1, default: party0,
				description: __("Pick the one with GSTIN. Not in the list? Use + New {0} below.", [who]),
				onchange: () => { showOpen(); docTaxAuto(d, inn, o, d.get_value("party")); } },
			{ fieldtype: "HTML", fieldname: "newp" },
			{ fieldtype: "Column Break" },
			{ fieldtype: "Data", fieldname: "bill_no", label: inn ? __("Customer's PO / reference (optional)") : __("Supplier's bill no."), reqd: inn ? 0 : 1 },
			{ fieldtype: "Date", fieldname: "bill_date", label: inn ? __("Invoice date") : __("Bill date"), reqd: 1, default: t.date },
			{ fieldtype: "Section Break" },
			{ fieldtype: "HTML", fieldname: "open" },
			{ fieldtype: "Section Break" },
			{ fieldtype: "Link", fieldname: "project", label: __("Project / site"), options: "Project", reqd: 1, default: pre.project || x.project || t.project || "",
				get_query: () => ({ filters: { company: S.company, status: "Open" } }),
				onchange: () => {
					const base = ccBase(d.get_value("project"));
					const p = (o.projects || []).find((y) => y.n === d.get_value("project"));
					if (p && p.cc && !p.cc_group) d.set_value("cost_center", p.cc);
					else if (base && d.get_value("cost_center") && (o.cc_parent || {})[d.get_value("cost_center")] !== base) d.set_value("cost_center", "");
					setTimeout(() => subcCc(d, o), 300);
				} },
			{ fieldtype: "Link", fieldname: "cost_center", label: __("Cost center"), options: "Cost Center", default: pre.cost_center || x.cost_center || t.cc || "",
				description: __("After the project is picked, only its cost centers are listed (Material, Manpower …)"),
				get_query: () => {
					const base = ccBase(d && d.get_value("project"));
					return base ? { filters: { company: S.company, is_group: 0, parent_cost_center: base } } : { filters: { company: S.company, is_group: 0 } };
				} },
			{ fieldtype: "Section Break", description: inn ? "" : __("Use a service / non-stock item for services and site expenses: it goes straight to expenses.") },
			docLinesField(amt, inn),
			...docTaxFields(inn, o),
			{ fieldtype: "Section Break" },
			{ fieldtype: "HTML", fieldname: "calc" },
			{ fieldtype: "Check", fieldname: "make_order", default: 1,
				label: inn ? __("Also make the sales order (SO) first, and bill the invoice from it") : __("Also make the purchase order (PO) first, and bill this from it") },
			...docOptFields(inn),
		],
		primary_action_label: __("Make & match"),
		primary_action: async (v) => {
			d.disable_primary_action();
			setTimeout(() => { try { d.enable_primary_action(); } catch (e) { /* closed */ } }, 4000);
			try {
				const r = await call("bank_make_doc", { txn: txn, data: JSON.stringify({ party: v.party, bill_no: v.bill_no || "", bill_date: v.bill_date,
					project: v.project, cost_center: v.cost_center || "", lines: docLinesOut(v.lines),
					tax_category: v.tax_category || "", taxes_template: v.taxes_template || "", draft: v.draft ? 1 : 0, subcontract: v.subcontract ? 1 : 0,
					make_order: v.make_order ? 1 : 0, tally: x.voucher || "" }) });
				d.hide();
				frappe.show_alert({ message: (r.order ? r.order + " + " : "") + r.name + " (" + money(r.grand_total) + ") " + (r.draft ? __("made as draft and matched – check and submit it") : __("made and matched")), indicator: "green" }, 8);
				bankRefresh();
			} catch (e) { d.enable_primary_action(); }
		},
	});
	d.fields_dict.head.$wrapper.html(`<div class="small" style="margin-bottom:4px">${dt(t.date)} · <b>${money(amt)}</b> ${inn ? "received" : "paid"} · ${E(t.description || "")}
		${x.voucher ? `<br>📒 Tally ${E(x.voucher)}${x.pname ? (inn ? " · from <b>" : " · paid to <b>") + E(x.pname) + "</b>" : ""}${(x.accounts || []).length ? " · " + E(x.accounts.join(", ")) : ""}` : ""}</div>
		${companyLine(o)}
		${expenseInTally ? `<div class="alert alert-warning small">Tally booked this straight to <b>${E(x.accounts.join(", "))}</b>. An invoice made here books the same amount again in ERP – make it only if that is what you want.</div>` : ""}`);
	d.fields_dict.newp.$wrapper.html(`<button class="btn btn-xs btn-default" style="margin:-6px 0 10px">＋ New ${who}</button>`);
	d.fields_dict.newp.$wrapper.find("button").on("click", () => partyDialog(inn ? "sales" : "purchase", null, { party_name: "" }, (made) => { if (made) d.set_value("party", made); }));
	if (d.fields_dict.subcontract) d.fields_dict.subcontract.df.onchange = () => subcCc(d, o);
	d.show();
	docLinesWatch(d, amt, "calc", o, inn);
	docTaxAuto(d, inn, o, d.get_value("party"));
	showOpen();
}
const bankMakePi = (txn) => bankMakeDoc(txn);

// one line with the details given for a bank entry
function bdLine(t, unchecked) {
	if (!t.ptype) return unchecked ? `<div class="bt-det none"><button class="btn sm pri" data-act="bk-det" data-txn="${esc(t.name)}">＋ Add details — ${Number(t.deposit || 0) > 0 ? "received from" : "paid to"}, cost center, invoice</button></div>` : "";
	const parts = [`<b>${esc(t.ptype)}</b>`, esc(t.pname || "")];
	if (t.cc) parts.push("CC " + esc(String(t.cc).replace(/ - [A-Z]+$/, "")));
	if (t.project) parts.push(esc(pLabel(findProject(t.project) || { name: t.project })));
	if (t.purpose) parts.push(esc(t.purpose));
	return `<div class="bt-det">👤 ${parts.join(" · ")}
		${unchecked && t.inv_needed === "Yes" ? `<span class="pill orange">invoice to make / match</span> <a data-act="bk-inv" data-txn="${esc(t.name)}">open invoice options</a>` : ""}
		<a class="muted" data-act="bk-det" data-txn="${esc(t.name)}">✎ edit</a></div>`;
}

// staff with no login: one "Attendance only" login each (user id + the default password, changed at first login)
async function hrLogins(onlyEmp) {
	const d = await call("hr_login_suggest", {});
	let rows = d.rows || [];
	if (onlyEmp) rows = rows.filter((r) => r.name === onlyEmp);
	if (!rows.length) { frappe.msgprint(__("Everyone already has a login.")); return; }
	const E = frappe.utils.escape_html;
	const dlg = new frappe.ui.Dialog({ title: rows.length > 1 ? __("Attendance login for {0} staff", [rows.length]) : __("Attendance login"), size: "large",
		fields: [{ fieldtype: "HTML", fieldname: "b" }],
		primary_action_label: __("Create logins"),
		primary_action: async () => {
			const pick = [];
			dlg.$wrapper.find("tr[data-e]").each((i, tr) => {
				if (tr.querySelector(".hl-on").checked) pick.push({ employee: tr.dataset.e, username: tr.querySelector(".hl-u").value.trim().toLowerCase(), link_user: tr.querySelector(".hl-link").value });
			});
			if (!pick.length) return;
			dlg.get_primary_btn().prop("disabled", true);
			try {
				const r = await call("hr_bulk_login", { rows: JSON.stringify(pick) });
				dlg.hide();
				hrLoginsDone(r);
			} catch (e) { dlg.get_primary_btn().prop("disabled", false); }
		} });
	dlg.fields_dict.b.$wrapper.html(`<div class="text-muted small" style="margin-bottom:8px">Each person gets an <b>Attendance only</b> login for the SBI Office app (punch IN / OUT with GPS and selfie, own attendance, leave).
		First password: <b>${E(d.default_pw)}</b> — the app asks them to change it at the first login. Change any user id below if you like.</div>
		${(d.free_users || []).length ? `<div class="alert alert-warning small">Some people already have a login that is not linked to their employee record — the list picks <b>Use existing login</b> for them, so no second login is made. Check these.</div>` : ""}
		<table class="table table-sm"><thead><tr><th></th><th>Employee</th><th>Mobile</th><th>Login</th><th>New user id</th></tr></thead><tbody>
		${rows.map((r) => `<tr data-e="${E(r.name)}"><td><input type="checkbox" class="hl-on" checked></td><td><b>${E(r.employee_name || r.name)}</b><div class="text-muted small">${E(r.name)}${r.designation ? " · " + E(r.designation) : ""}</div></td>
			<td>${E(r.mobile || "")}</td>
			<td><select class="form-control input-sm hl-link"><option value="">New login</option>${(d.free_users || []).map((u) => `<option value="${E(u.name)}" ${u.name === r.link_user ? "selected" : ""}>Use existing: ${E(u.full_name || u.name)} (${E(u.username || u.name)})</option>`).join("")}</select></td>
			<td><input class="form-control input-sm hl-u" value="${E(r.username)}" ${r.link_user ? "disabled" : ""}></td></tr>`).join("")}</tbody></table>`);
	dlg.$wrapper.on("change", ".hl-link", (e) => { const tr = e.currentTarget.closest("tr"); tr.querySelector(".hl-u").disabled = !!e.currentTarget.value; });
	dlg.show();
}
function hrLoginsDone(r) {
	const E = frappe.utils.escape_html, app = location.origin + "/sbi_office";
	const msg = (m) => `SBI Office attendance app: ${app}\nUser id: ${m.username}\nPassword: ${m.linked ? "your existing password" : r.default_pw + " (change it at the first login)"}`;
	const dlg = new frappe.ui.Dialog({ title: __("Logins created: {0}", [(r.made || []).length]), size: "large", fields: [{ fieldtype: "HTML", fieldname: "b" }],
		primary_action_label: __("Done"), primary_action: () => { dlg.hide(); if (S.here) S.here(); } });
	dlg.fields_dict.b.$wrapper.html(`<div class="text-muted small" style="margin-bottom:8px">Send each person their user id. They open <b>${E(app)}</b> on the phone (or install the Android app from there), sign in and change the password.</div>
		<table class="table table-sm"><thead><tr><th>Employee</th><th>User id</th><th>Password</th><th></th></tr></thead><tbody>
		${(r.made || []).map((m, i) => `<tr><td>${E(m.name)}</td><td><b>${E(m.username)}</b></td><td>${m.linked ? "their own (existing login)" : E(r.default_pw)}</td>
			<td><button class="btn btn-xs btn-default" data-copy="${i}">Copy message</button></td></tr>`).join("")}</tbody></table>`);
	dlg.$wrapper.on("click", "[data-copy]", (e) => {
		const m = r.made[Number(e.currentTarget.dataset.copy)];
		frappe.utils.copy_to_clipboard(msg(m));
	});
	dlg.show();
}

async function bankSet(args) {
	await call("bank_set", args);
	S.bankKeep = true;
	S.bankAccounts = null;
	viewBankCheck(S.bankAcc, S.bankShow);
}

async function viewBankNoInv() {
	S.here = viewBankNoInv;
	S.current = viewBankNoInv;
	setMenu("bank");
	crumbs([["Bank", () => viewBankAccounts("overview")], ["Entries without invoice", null]]);
	loading();
	const r = periodRange(S.period);
	const d = await call("bank_noinv", { from_date: r[0], to_date: r[1] });
	const rows = d.rows || [];
	const tin = rows.reduce((s, x) => s + Number(x.deposit || 0), 0), tout = rows.reduce((s, x) => s + Number(x.withdrawal || 0), 0);
	let h = `<h2 class="t">Bank entries without a GST invoice</h2><div class="sub">Every entry marked “no invoice”, with the reason and remark given.</div>
		${periodBar()}
		<div class="tiles"><div class="tile"><div class="l">Entries</div><div class="v">${rows.length}</div></div>
			<div class="tile"><div class="l">Money in without invoice</div><div class="v">${money(tin)}</div></div>
			<div class="tile"><div class="l">Money out without invoice</div><div class="v">${money(tout)}</div></div></div>
		<div class="box"><table><thead><tr><th>Date</th><th>Bank</th><th>Narration</th><th class="r">In</th><th class="r">Out</th><th>Reason</th><th>Remark</th><th>By</th></tr></thead><tbody>`;
	rows.forEach((x) => {
		h += `<tr class="click" data-act="open" data-dt="Bank Transaction" data-name="${esc(x.name)}"><td>${dt(x.date)}</td><td>${esc(x.bank_account)}</td>
			<td>${esc((x.description || "").slice(0, 70))}</td><td class="r">${x.deposit ? money(x.deposit) : ""}</td><td class="r">${x.withdrawal ? money(x.withdrawal) : ""}</td>
			<td>${esc(x.reason)}</td><td>${esc(x.remarks)}</td><td class="muted">${esc(x.checked_by)}</td></tr>`;
	});
	if (!rows.length) h += `<tr><td colspan="8" class="hint">None in this period.</td></tr>`;
	h += `</tbody></table></div>`;
	showView(h);
}


// ------------------------------------------------------------------ PURCHASE: site requests → RFQ → supplier quotations → PO
async function viewSiteRequests(show) {
	show = show || S.srShow || "open";
	S.srShow = show;
	S.here = () => viewSiteRequests(show);
	setMenu("purchase");
	crumbs([["Purchase", null], ["Site requests", null]], `<a data-act="go" data-go="list:Material Request">All material requests ↗</a>`);
	loading();
	const d = await call("site_requests", { show: show });
	const rows = d.rows || [];
	const today = frappe.datetime.get_today();
	const back = [["Purchase", null], ["Site requests", () => viewSiteRequests()]];
	S.srBack = back;
	let h = `<h2 class="t">Site requests <span class="muted small">material and equipment asked from sites</span></h2>
		<div class="sub">Site in-charges ask in the SBI Office app. Send an <b>RFQ</b> to suppliers, enter their <b>quotations</b>, compare, then make the <b>PO</b> — or make the PO straight away.</div>
		<div class="bar"><div class="seg">${[["open", "To buy"], ["all", "All"]].map((x) => `<a class="${show === x[0] ? "on" : ""}" data-act="sr-show" data-s="${x[0]}">${x[1]}</a>`).join("")}</div></div>`;
	if (!rows.length) h += `<div class="hint">${show === "open" ? "No open requests from sites." : "No requests yet."}</div>`;
	rows.forEach((r) => {
		const late = r.schedule_date < today && /Pending|Partially/.test(r.status);
		const step = r.pos.length ? "PO made" : r.sqs.length ? "Quotations in" : r.rfqs.length ? "RFQ sent" : "New";
		h += `<div class="card srq"><div class="srq-h"><div><b>${esc(r.name)}</b> <span class="pill ${step === "New" ? "orange" : step === "PO made" ? "green" : ""}">${step}</span>
				<span class="pill">${esc(r.status)}${Number(r.per_ordered) > 0 && Number(r.per_ordered) < 100 ? " " + Math.round(r.per_ordered) + "%" : ""}</span></div>
			<div class="muted small">${esc(r.project_name || r.project || "")}${r.project ? " · " + esc(r.project) : ""} · by ${esc(r.by_name || r.owner)} on ${dt(r.transaction_date)} ·
				needed by <b class="${late ? "neg" : ""}">${dt(r.schedule_date)}</b>${late ? " (late)" : ""}</div></div>
			<table class="olt"><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Ordered</th></tr></thead><tbody>
			${r.items.map((i) => `<tr><td>${esc(i.item_name || i.item_code)}${i.description && i.description !== i.item_name ? `<div class="muted small">${esc(String(i.description).replace(/<[^>]+>/g, "").slice(0, 160))}</div>` : ""}</td>
				<td class="r">${Number(i.qty)} ${esc(i.uom || "")}</td><td class="r">${Number(i.ordered_qty || 0)}</td></tr>`).join("")}</tbody></table>
			<div class="srq-docs">${r.rfqs.map((x) => `<a class="hpill" data-act="sr-open" data-dt="Request for Quotation" data-name="${esc(x.name)}">RFQ ${esc(x.name)}${x.docstatus ? "" : " (draft)"}</a>`).join("")}
				${r.sqs.map((x) => `<a class="hpill" data-act="sr-open" data-dt="Supplier Quotation" data-name="${esc(x.name)}">${esc(x.supplier)} · ${money(x.total)}${x.docstatus ? "" : " (draft)"}</a>`).join("")}
				${r.pos.map((x) => `<a class="hpill" data-act="sr-open" data-dt="Purchase Order" data-name="${esc(x.name)}">PO ${esc(x.name)} · ${esc(x.supplier)} · ${money(x.total)}</a>`).join("")}</div>
			${/Pending|Partially/.test(r.status) ? `<div class="bar">
				<button class="btn sm ${r.rfqs.length ? "" : "pri"}" data-act="sr-make" data-k="rfq" data-n="${esc(r.name)}">${r.rfqs.length ? "Another RFQ" : "Make RFQ to suppliers"}</button>
				<button class="btn sm" data-act="sr-make" data-k="sq" data-n="${esc(r.name)}">Enter a supplier quotation</button>
				${r.sqs.length > 1 ? `<button class="btn sm" data-act="go" data-go="report:Supplier Quotation Comparison">Compare quotations</button>` : ""}
				<button class="btn sm ${r.sqs.length ? "pri" : ""}" data-act="sr-make" data-k="po" data-n="${esc(r.name)}">Make PO</button></div>` : ""}</div>`;
	});
	showView(h);
}

// ------------------------------------------------------------------ NEW PROJECT: ID, customer + GST, addresses, site GPS, cost centre and budget
async function viewProjectNew(from) {
	S.here = () => viewProjectNew(from);
	setMenu("projects");
	crumbs([["Projects", () => go("projects", "projects")], ["New project", null]], `<a data-act="go" data-go="new:Project">Full ERPNext form ↗</a>`);
	loading();
	const d = await call("project_new_opts", {});
	S.pn = { d: d, addrs: [], gst: null, gstFor: "", siteNew: null, lead: "", so: "", budget: (d.heads || []).map((h) => ({ head: h[0], sub: h[1], amount: "", remarks: "" })) };
	const E = esc;
	showView(`<h2 class="t">New project</h2>
		<div class="sub">The project’s cost centers (General, Material, Manpower …) are made by themselves from the project ID. Other details stay in the full project form.</div>
		<div class="fm pnew">
			<div class="pn-from"><b>Start from</b>
				<select id="pn-so"><option value="">— a sales order —</option>${(d.orders || []).map((o) => `<option value="${E(o.name)}">${E(o.name)} · ${E(o.customer_name || o.customer)} · ${money(o.grand_total)}</option>`).join("")}</select>
				<input id="pn-lead" list="pn-leads" placeholder="— or a CRM lead (type to search) —">
				<datalist id="pn-leads">${(d.leads || []).map((l) => `<option value="${E(l.n)}">${E(l.nm)}${l.title ? " · " + E(l.title) : ""}${l.city ? " · " + E(l.city) : ""}</option>`).join("")}</datalist>
				<span class="muted small" id="pn-fromtxt"></span></div>
			<h3 class="lsec">1 · Project</h3>
			<div class="g g4">
				<label>Series<select id="pn-series">${(d.series || []).map((s) => `<option>${E(s)}</option>`).join("")}</select></label>
				<label>Project ID *<input id="pn-code" value="${E(d.next_id || "")}" style="text-transform:uppercase" placeholder="e.g. CP049"></label>
				<label class="span2">Project title<input id="pn-title" placeholder="e.g. VODA Enviro – warehouse at Oragadam"></label>
				<label>Start date<input id="pn-start" type="date" value="${frappe.datetime.get_today()}"></label>
				<label>Expected end date<input id="pn-end" type="date"></label>
				<label>Contract value (₹)<input id="pn-contract" type="number" min="0" step="0.01"></label>
				<label>Site in-charge<select id="pn-inch"><option value="">—</option>${(d.employees || []).map((e) => `<option value="${E(e.n)}">${E(e.nm)}</option>`).join("")}</select></label>
			</div>
			<div class="muted small">Project name: <b id="pn-pname"></b></div>
			<h3 class="lsec">2 · Customer and GST</h3>
			<div class="g g4">
				<label class="span2">Customer name *<input id="pn-cust" list="pn-custs" placeholder="Type to search, or a new customer"></label>
				<datalist id="pn-custs">${(d.customers || []).map((c) => `<option value="${E(c.nm)}">${c.g ? E(c.g) : ""}</option>`).join("")}</datalist>
				<label>GSTIN<input id="pn-gstin" maxlength="15" style="text-transform:uppercase" placeholder="fetched by itself"></label>
				<div class="pn-st small" id="pn-gst-st"></div>
			</div>
			<div class="g g2">
				<div><div class="lbl2">Billing address (from GST)</div><select id="pn-bill"></select><div id="pn-bill-new"></div></div>
				<div><div class="lbl2">Consignee address</div><select id="pn-cons"></select><div id="pn-cons-new"></div></div>
			</div>
			<h3 class="lsec">3 · Site</h3>
			<div class="g g2">
				<div><div class="lbl2">Site address</div><div class="bar0"><select id="pn-site"></select>
					<button class="btn sm" data-act="pn-site-new">＋ New site address</button></div><div class="small muted" id="pn-site-txt"></div></div>
				<div><div class="lbl2">Site GPS</div><div class="bar0"><button class="btn sm pri" data-act="pn-gps">📍 Take GPS from this phone</button>
					<input id="pn-gpslink" placeholder="or paste a Google Maps link" style="flex:1"></div><div class="small" id="pn-gps-txt"></div></div>
			</div>
			<h3 class="lsec">4 · Cost center and budget</h3>
			<div class="small">Default cost center: <b id="pn-cc"></b></div>
			<table class="olt pn-bud"><thead><tr><th>Budget head</th><th>Sub cost center</th><th class="r">Budget (₹)</th><th>Remarks</th><th></th></tr></thead><tbody id="pn-bud"></tbody>
				<tfoot><tr><td colspan="2"><button class="btn sm" data-act="pn-bud-add">＋ Add expense head</button></td><td class="r"><b id="pn-bud-tot"></b></td><td colspan="2" class="muted small">Total goes to the project’s estimated cost</td></tr></tfoot></table>
			<datalist id="pn-ccs">${(d.cc_cats || []).map((c) => `<option value="${E(c)}">`).join("")}</datalist>
			<h3 class="lsec">5 · Milestones (from the sales order)</h3>
			<div id="pn-ms"></div>
		</div>
		<div class="bar"><button class="btn pri big" data-act="pn-create">Create project</button><button class="btn" data-act="go" data-go="projects">Cancel</button></div>
		<div id="pn-done"></div>`);
	pnAddrSelects();
	pnBudRender();
	pnName();
	pnMsRender();
	if (from && from.so) { q("#pn-so").value = from.so; pnFrom("Sales Order", from.so); }
	if (from && from.lead) { q("#pn-lead").value = from.lead; pnFrom("Lead", from.lead); }
}
function pnName() {
	const code = val("#pn-code").toUpperCase(), t = val("#pn-title");
	const pn = (code + " " + t).trim();
	q("#pn-pname").textContent = pn || "—";
	q("#pn-cc").textContent = pn ? pn + " General - " + (S.pn.d.abbr || "") : "—";
	pnBudRender(true);
}
function pnCustomer() {
	const v = val("#pn-cust"), lo = v.toLowerCase().replace(/\s+/g, " ");
	return (S.pn.d.customers || []).find((c) => String(c.nm).toLowerCase().replace(/\s+/g, " ") === lo || c.n.toLowerCase() === lo) || null;
}
async function pnCustChange() {
	const c = pnCustomer();
	if (c && S.pn.custLoaded === c.n) return;
	S.pn.custLoaded = c ? c.n : "";
	S.pn.addrs = [];
	if (c) {
		const r = await call("project_party", { customer: c.n });
		S.pn.addrs = r.addresses || [];
		if (r.gstin) { q("#pn-gstin").value = r.gstin; S.pn.gstFor = r.gstin; q("#pn-gst-st").innerHTML = `<span style="color:#16a34a">✓ ${esc(c.nm)} · ${esc(GST_STATE_NAMES[r.gstin.slice(0, 2)] || "")}</span>`; }
		else { q("#pn-gst-st").innerHTML = `<span class="muted">No GSTIN saved for this customer — type it to fetch from the GST portal.</span>`; }
	} else if (val("#pn-cust")) {
		q("#pn-gst-st").innerHTML = `<span class="muted">New customer — type the GSTIN to fill the name and address from the GST portal.</span>`;
	}
	pnAddrSelects();
}
async function pnGstin() {
	const g = val("#pn-gstin").toUpperCase().replace(/\s/g, "");
	const st = q("#pn-gst-st");
	if (g.length !== 15 || g === S.pn.gstFor) return;
	S.pn.gstFor = g;
	if (!/^[0-9]{2}[A-Z0-9]{13}$/.test(g)) { st.innerHTML = `<span class="warn-t">GSTIN must be 15 letters / numbers starting with the state code.</span>`; return; }
	const known = (S.pn.d.customers || []).find((c) => c.g === g);
	if (known) { q("#pn-cust").value = known.nm; st.innerHTML = `<span style="color:#16a34a">✓ ${esc(known.nm)} already has this GSTIN</span>`; return pnCustChange(); }
	st.innerHTML = `<span class="muted">getting details from the GST portal…</span>`;
	let info = null, why = "";
	try {
		const x = await fetch("/api/method/india_compliance.gst_india.utils.gstin_info.get_gstin_info", { method: "POST",
			headers: { "X-Frappe-CSRF-Token": frappe.csrf_token, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ gstin: g }) });
		const t = await x.json();
		if (x.ok) info = t.message;
		else { try { why = JSON.parse(t._server_messages || "[]").map((m) => { try { return JSON.parse(m).message; } catch (e) { return m; } }).join(" "); } catch (e) { /* ignore */ } why = String(why || "").replace(/<[^>]+>/g, ""); }
	} catch (e) { why = "no connection"; }
	if (!info || !(info.business_name || info.permanent_address)) {
		S.pn.gst = null;
		st.innerHTML = `${esc(GST_STATE_NAMES[g.slice(0, 2)] || "")} · <span class="warn-t">could not get the details from the GST portal${why ? ": " + esc(why) : ""}</span> — type the address.`;
		pnAddrSelects();
		return;
	}
	S.pn.gst = Object.assign({ gstin: g }, info);
	if (!val("#pn-cust") || !pnCustomer()) q("#pn-cust").value = info.business_name || info.legal_name || val("#pn-cust");
	const bad = info.status && !/active/i.test(info.status);
	st.innerHTML = `<b>${esc(info.business_name || "")}</b>${info.trade_name && info.trade_name !== info.business_name ? " (" + esc(info.trade_name) + ")" : ""} · ${esc(GST_STATE_NAMES[g.slice(0, 2)] || "")} · ${esc(info.gst_category || "")} ·
		${bad ? `<span class="warn-t">GSTIN ${esc(info.status)}</span>` : `<span style="color:#16a34a">${esc(info.status || "Active")}</span>`}`;
	pnAddrSelects();
}
const pnAddrText = (a) => [a.address_line1, a.address_line2, a.city, a.pincode].filter(Boolean).join(", ");
// the address choices: the customer's saved addresses, the GST portal's addresses, or a new one typed
function pnAddrSelects() {
	const A = S.pn.addrs || [], G = (S.pn.gst && (S.pn.gst.all_addresses || (S.pn.gst.permanent_address ? [S.pn.gst.permanent_address] : []))) || [];
	const saved = A.map((a) => `<option value="a:${esc(a.name)}">${esc(pnAddrText(a))}${a.gstin ? " · " + esc(a.gstin) : ""} (${esc(a.address_type || "")})</option>`).join("");
	const gst = G.map((a, i) => `<option value="g:${i}">GST: ${esc(pnAddrText(a))}${i === 0 ? " (main)" : ""}</option>`).join("");
	const keep = (id) => (q(id) || {}).value || "";
	const fill = (id, html, def) => { const el = q(id); const old = keep(id); el.innerHTML = html; if (old && [...el.options].some((o) => o.value === old)) el.value = old; else if (def && [...el.options].some((o) => o.value === def)) el.value = def; };
	const billDef = A.find((a) => a.is_primary_address || a.address_type === "Billing") ? "a:" + A.find((a) => a.is_primary_address || a.address_type === "Billing").name : (G.length ? "g:0" : (A[0] ? "a:" + A[0].name : ""));
	fill("#pn-bill", `<option value="">—</option>${saved}${gst}<option value="new">＋ Type a new billing address</option>`, S.pn.billDef || billDef);
	const consDef = A.find((a) => a.is_shipping_address && !a.is_primary_address);
	fill("#pn-cons", `<option value="same">Same as billing address</option>${saved}${gst}<option value="new">＋ Type a new consignee address</option>`, S.pn.consDef || (consDef ? "a:" + consDef.name : "same"));
	const siteOpt = S.pn.siteNew ? `<option value="n:site">New: ${esc(pnAddrText(S.pn.siteNew))}</option>` : "";
	fill("#pn-site", `<option value="">— none yet —</option>${siteOpt}${saved}${gst}`, S.pn.siteNew ? "n:site" : "");
	S.pn.billDef = ""; S.pn.consDef = "";
	pnNewBox("bill"); pnNewBox("cons"); pnSiteTxt();
}
function pnNewBox(k) {
	const sel = q("#pn-" + k), box = q("#pn-" + k + "-new");
	if (!sel || !box) return;
	if (sel.value !== "new") { box.innerHTML = ""; return; }
	if (box.innerHTML) return;
	box.innerHTML = `<div class="g g2 pn-addr" data-k="${k}">
		<label class="span2">Address line 1 *<input class="a-l1"></label><label class="span2">Address line 2<input class="a-l2"></label>
		<label>City *<input class="a-city"></label><label>Pincode<input class="a-pin" maxlength="6" inputmode="numeric"></label>
		<label class="span2">State<select class="a-state"><option value="">—</option>${Object.values(GST_STATE_NAMES).map((s) => `<option ${s === "Tamil Nadu" ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
		${k === "cons" ? `<label class="span2">Consignee GSTIN (if any)<input class="a-gstin" maxlength="15" style="text-transform:uppercase"></label>` : ""}</div>`;
}
function pnSiteTxt() {
	const v = (q("#pn-site") || {}).value || "", el = q("#pn-site-txt");
	if (!el) return;
	if (v === "n:site") el.textContent = pnAddrText(S.pn.siteNew);
	else el.textContent = "";
}
function pnSiteNew() {
	const dlg = new frappe.ui.Dialog({ title: __("New site address"), fields: [
		{ fieldtype: "Data", fieldname: "l1", label: __("Address line 1 (survey no., plot, street)"), reqd: 1 },
		{ fieldtype: "Data", fieldname: "l2", label: __("Address line 2 (area / village / landmark)") },
		{ fieldtype: "Data", fieldname: "city", label: __("City / town"), reqd: 1 },
		{ fieldtype: "Column Break" },
		{ fieldtype: "Select", fieldname: "state", label: __("State"), options: Object.values(GST_STATE_NAMES), default: "Tamil Nadu" },
		{ fieldtype: "Data", fieldname: "pin", label: __("Pincode") },
		{ fieldtype: "Small Text", fieldname: "note", label: __("Directions (optional)") }],
		primary_action_label: __("Use this address"),
		primary_action: (v) => {
			S.pn.siteNew = { address_line1: v.l1, address_line2: v.l2 || "", city: v.city, state: v.state, pincode: v.pin || "", note: v.note || "" };
			dlg.hide();
			pnAddrSelects();
		} });
	dlg.show();
}
function pnGps() {
	const out = q("#pn-gps-txt");
	if (!navigator.geolocation) { out.innerHTML = `<span class="warn-t">No GPS in this browser — paste a Google Maps link instead.</span>`; return; }
	out.textContent = "Getting the location… (allow location when asked)";
	navigator.geolocation.getCurrentPosition((p) => {
		const lat = p.coords.latitude.toFixed(6), lng = p.coords.longitude.toFixed(6);
		q("#pn-gpslink").value = `https://maps.google.com/?q=${lat},${lng}`;
		pnGpsShow(Math.round(p.coords.accuracy));
	}, (e) => { out.innerHTML = `<span class="warn-t">Could not get the location: ${esc(e.message || "")}. Turn on location, or paste a Google Maps link.</span>`; },
	{ enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
}
function pnGpsParse(s) {
	const t = String(s || "");
	const m = t.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || t.match(/[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i)
		|| t.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) || t.match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
	return m ? { lat: m[1], lng: m[2] } : null;
}
function pnGpsShow(acc) {
	const link = val("#pn-gpslink"), g = pnGpsParse(link), out = q("#pn-gps-txt");
	if (!link) { out.textContent = ""; return; }
	out.innerHTML = g ? `<span style="color:#16a34a">✓ ${g.lat}, ${g.lng}</span>${acc ? ` · accurate to about ${acc} m` : ""} · <a href="https://maps.google.com/?q=${g.lat},${g.lng}" target="_blank">open map ↗</a>`
		: `<span class="muted">Link saved as it is (short links like maps.app.goo.gl don’t show the position here — open it and copy the full link, or take GPS on site).</span>`;
}
function pnBudRead() {
	R.querySelectorAll("#pn-bud tr[data-i]").forEach((tr) => {
		const b = S.pn.budget[Number(tr.dataset.i)];
		b.head = tr.querySelector(".b-head").value; b.sub = tr.querySelector(".b-sub").value; b.amount = tr.querySelector(".b-amt").value; b.remarks = tr.querySelector(".b-rem").value;
	});
}
function pnBudRender(keep) {
	const body = q("#pn-bud");
	if (!body) return;
	if (keep) pnBudRead();
	const pn = (val("#pn-code").toUpperCase() + " " + val("#pn-title")).trim(), ab = S.pn.d.abbr || "";
	body.innerHTML = S.pn.budget.map((b, i) => `<tr data-i="${i}"><td><input class="b-head" value="${esc(b.head)}" placeholder="e.g. Scaffolding"></td>
		<td><input class="b-sub" list="pn-ccs" value="${esc(b.sub)}" placeholder="cost center"><div class="muted small">${pn ? esc(pn + " " + (b.sub || b.head) + " - " + ab) : ""}</div></td>
		<td class="r"><input class="b-amt r" type="number" min="0" step="0.01" value="${esc(b.amount)}" style="width:130px"></td>
		<td><input class="b-rem" value="${esc(b.remarks)}"></td><td><a class="muted" data-act="pn-bud-del" data-i="${i}" title="Remove">✕</a></td></tr>`).join("");
	pnBudTot();
}
function pnBudTot() {
	let t = 0;
	R.querySelectorAll("#pn-bud .b-amt").forEach((x) => { t += Number(x.value || 0); });
	const el = q("#pn-bud-tot");
	if (el) el.textContent = money(t);
}
// the order's billing milestones, or what to do when there is no sales order yet
function pnMsRender() {
	const box = q("#pn-ms");
	if (!box) return;
	const ms = S.pn.ms || [];
	if (S.pn.so) {
		box.innerHTML = ms.length ? `<div class="small">Sales order <b>${esc(S.pn.so)}</b> — these milestones become the project’s stages.</div>
			<table class="olt"><thead><tr><th>#</th><th>Stage / milestone</th><th class="r">%</th><th class="r">Amount</th></tr></thead><tbody>${ms.map((m) => `<tr><td>${m.idx}</td>
				<td>${esc(m.stage || m.description || m.term || "Milestone " + m.idx)}${m.stage && m.description && m.description !== m.stage ? `<div class="muted small">${esc(m.description)}</div>` : ""}</td>
				<td class="r">${Number(m.pct || 0).toFixed(2)}</td><td class="r">${money(m.amt)}</td></tr>`).join("")}</tbody>
			<tfoot><tr><td></td><td><b>Total</b></td><td class="r"><b>${ms.reduce((t, m) => t + Number(m.pct || 0), 0).toFixed(2)}</b></td><td class="r"><b>${money(ms.reduce((t, m) => t + Number(m.amt || 0), 0))}</b></td></tr></tfoot></table>`
			: `<div class="warn">Sales order ${esc(S.pn.so)} has no milestones yet.</div>
			<label class="chk"><input type="checkbox" id="pn-ms-after" checked> Open its milestones right after the project is saved</label>`;
		return;
	}
	box.innerHTML = `<div class="warn">No sales order picked. Milestones come from the project’s sales order.</div>
		<div class="pn-msopt">
			<label><input type="radio" name="pn-msnext" value="so" checked> Create the sales order with its milestones right after saving the project</label>
			<label><input type="radio" name="pn-msnext" value="pick"> Pick an existing sales order (top of this page)</label>
			<label><input type="radio" name="pn-msnext" value="later"> Later</label></div>`;
}
async function pnFrom(src, name) {
	if (!name) return;
	const r = await call("project_from", { src: src, name: name });
	if (src === "Sales Order") { S.pn.so = name; S.pn.lead = ""; S.pn.ms = r.milestones || []; } else { S.pn.lead = name; S.pn.so = ""; S.pn.ms = []; }
	pnMsRender();
	q("#pn-fromtxt").textContent = src === "Sales Order" ? "From sales order " + name : "From CRM lead " + name;
	if (r.title && !val("#pn-title")) q("#pn-title").value = r.title;
	const cu = (S.pn.d.customers || []).find((c) => c.n === r.customer);
	q("#pn-cust").value = cu ? cu.nm : (r.customer_name || r.customer || "");
	if (r.start) q("#pn-start").value = r.start;
	if (r.end) q("#pn-end").value = r.end;
	if (r.contract) q("#pn-contract").value = r.contract;
	S.pn.billDef = r.billing ? "a:" + r.billing : "";
	S.pn.consDef = r.consignee ? "a:" + r.consignee : "";
	S.pn.custLoaded = "";
	pnName();
	await pnCustChange();
}
function pnAddrRead(k) {
	const v = (q("#pn-" + k) || {}).value || "";
	if (!v) return {};
	if (v === "same") return pnAddrRead("bill");
	if (v.indexOf("a:") === 0) return { name: v.slice(2) };
	if (v.indexOf("g:") === 0) {
		const G = (S.pn.gst && (S.pn.gst.all_addresses || [S.pn.gst.permanent_address])) || [];
		const a = G[Number(v.slice(2))] || {};
		return { address_line1: a.address_line1, address_line2: a.address_line2, city: a.city, state: a.state, pincode: a.pincode, gstin: S.pn.gst.gstin };
	}
	if (v === "n:site") return Object.assign({}, S.pn.siteNew);
	if (v === "new") {
		const b = q(`.pn-addr[data-k="${k}"]`);
		const g = (c) => ((b.querySelector(c) || {}).value || "").trim();
		return { address_line1: g(".a-l1"), address_line2: g(".a-l2"), city: g(".a-city"), pincode: g(".a-pin"), state: g(".a-state"), gstin: g(".a-gstin").toUpperCase() };
	}
	return {};
}
async function pnCreate(btn) {
	pnBudRead();
	const code = val("#pn-code").toUpperCase();
	if (!code) return frappe.msgprint(__("Give the project ID."));
	if (!val("#pn-cust")) return frappe.msgprint(__("Choose or type the customer."));
	const cu = pnCustomer();
	const g = pnGpsParse(val("#pn-gpslink"));
	const site = pnAddrRead("site");
	const data = { company: S.company, series: val("#pn-series"), code: code, title: val("#pn-title"), start: val("#pn-start"), end: val("#pn-end"),
		contract: val("#pn-contract"), incharge: val("#pn-inch"), customer: cu ? cu.n : "", customer_name: val("#pn-cust"),
		gstin: val("#pn-gstin").toUpperCase().replace(/\s/g, ""), gst_category: (S.pn.gst && S.pn.gst.gst_category) || "",
		billing: pnAddrRead("bill"), consignee: pnAddrRead("cons"), site: site,
		site_text: site && site.address_line1 ? [pnAddrText(site), site.note].filter(Boolean).join(" — ") : "",
		gps_link: val("#pn-gpslink"), lat: g ? g.lat : "", lng: g ? g.lng : "", lead: S.pn.lead, sales_order: S.pn.so,
		budget: S.pn.budget.filter((b) => b.head) };
	btn.disabled = true;
	frappe.dom.freeze(__("Creating the project and its cost centers…"));
	try {
		const r = await call("project_create", { data: JSON.stringify(data) });
		frappe.dom.unfreeze();
		frappe.show_alert({ message: __("Project {0} created", [r.project_name]), indicator: "green" }, 6);
		try { const x = await call("init", {}); if (x.projects) S.projects = x.projects; } catch (e) { /* the list refreshes on reload */ }
		q("#pn-done").innerHTML = `<div class="okb">✓ <b>${esc(r.name)}</b> · ${esc(r.project_name)} created. Default cost center: <b>${esc(r.cost_center || "")}</b>.
			${(r.budget || []).length ? ` Budget cost centers: ${r.budget.map((b) => esc(b.cost_center)).join(", ")}.` : ""}</div>
			<div class="bar"><button class="btn pri" data-act="pn-open" data-n="${esc(r.name)}">Open the full project form (other tabs)</button>
			<button class="btn" data-act="go" data-go="projects">All projects</button></div>`;
		q("#pn-done").scrollIntoView({ behavior: "smooth" });
		const p = findProject(r.name);
		const nextSel = R.querySelector('input[name="pn-msnext"]:checked');
		if (p && !S.pn.so && nextSel && nextSel.value === "so") {
			frappe.show_alert({ message: __("Now the sales order and its milestones for {0}", [r.project_name]), indicator: "blue" }, 5);
			setTimeout(() => viewOrderForm(p, "sales"), 900);
		} else if (p && S.pn.so && !(S.pn.ms || []).length && (q("#pn-ms-after") || {}).checked) {
			setTimeout(() => viewMsEdit(p, S.pn.so), 900);
		}
	} catch (e) {
		frappe.dom.unfreeze();
		btn.disabled = false;
	}
}

// ------------------------------------------------------------------ PROJECT BOQ (type or upload, per stage)
const BOQ_TYPES = ["Material", "Manpower", "Equipment", "Transport", "Subcontract", "Other"];
const BOQ_TONE = { Material: "blue", Manpower: "green", Equipment: "amber", Transport: "teal", Subcontract: "violet", Other: "red" };

function boqBack(p) {
	return [["Project BOQ", () => go("boq", "projects")], [pLabel(p), () => viewBoqStages(p)]];
}

async function viewBoqStages(p) {
	S.here = () => viewBoqStages(p);
	setMenu("projects");
	crumbs([["Project BOQ", () => go("boq", "projects")], [pLabel(p), null]]);
	loading();
	const d = await call("boq_stages", { project: p.name });
	const stages = d.stages || [];
	const master = (d.master || []).filter((m) => !stages.some((s) => s.stage === m));
	let h = `<h2 class="t">Project BOQ — ${esc(pLabel(p))}</h2>
		<div class="sub">Pick the milestone / stage, then type the BOQ lines or upload them from Excel.${d.boq ? " BOQ record: " + esc(d.boq) + "." : ""}</div>`;
	if (!stages.length) h += `<div class="warn">This project has no stages yet. Create the first stage below.</div>`;
	h += `<div class="cards">`;
	stages.forEach((s) => {
		h += `<div class="card" data-act="boq-edit" data-p="${esc(p.name)}" data-stage="${esc(s.stage)}">
			<div class="n">${esc(s.stage)}</div><div class="c">${esc(s.source)}</div>
			<div class="f"><span>BOQ lines</span><b>${s.lines}</b></div>
			<div class="f"><span>BOQ value</span><b>${money(s.amount)}</b></div>
			<div class="f"><span></span>${s.lines ? `<span class="pill green">has BOQ</span>` : `<span class="pill orange">no BOQ yet</span>`}</div></div>`;
	});
	h += `<div class="card newstage"><div class="n">${ICON("plus")} New stage</div>
		<div class="c">Pick a standard stage or type a new name</div>
		<select id="ns-pick"><option value="">— standard stages —</option>${master.map((m) => `<option>${esc(m)}</option>`).join("")}</select>
		<input id="ns-name" placeholder="or type a new stage name">
		<button class="btn pri sm" data-act="boq-newstage" data-p="${esc(p.name)}">Create and open</button></div>`;
	h += `</div>`;
	showView(h);
}

async function boqNewStage(el) {
	const p = findProject(el.dataset.p);
	const typed = ((q("#ns-name") || {}).value || "").trim();
	const picked = (q("#ns-pick") || {}).value || "";
	if (!typed && !picked) { frappe.msgprint(__("Pick a standard stage or type a new stage name.")); return; }
	let stage = picked;
	if (typed) {
		const r = await call("boq_add_stage", { stage_name: typed });
		stage = r.stage;
	}
	viewBoqEdit(p, stage);
}

async function viewBoqEdit(p, stage) {
	S.here = () => viewBoqEdit(p, stage);
	setMenu("projects");
	crumbs(boqBack(p).concat([[stage, null]]));
	loading();
	const d = await call("boq_get", { project: p.name, stage: stage });
	S.boqEd = { p: p, stage: stage, boq: d.boq, rows: (d.rows || []).map((r) => Object.assign({}, r)), dirty: false };
	if (!S.boqEd.rows.length) S.boqEd.rows = [boqBlank(1), boqBlank(2), boqBlank(3)];
	boqRender();
}

function boqBlank(n) {
	return { sl: String(n), description: "", type: "Material", unit: "", qty: "", rate: "", remarks: "" };
}

function boqRender() {
	const b = S.boqEd;
	let h = `<h2 class="t">BOQ — ${esc(pLabel(b.p))} · ${esc(b.stage)}</h2>
		<div class="sub">One line per item. Type tells where the cost belongs (material, manpower, equipment, transport, subcontract, other). Rate is optional — with it, the budget by type is worked out.</div>
		<div class="bar">
			<label class="btn">${ICON("upload")} Upload Excel<input type="file" id="boq-file" accept=".xls,.xlsx,.csv,.txt" hidden></label>
			<button class="btn" data-act="boq-sample">${ICON("download")} Download sample Excel</button>
			<button class="btn" data-act="boq-add">${ICON("plus")} Add line</button>
			<button class="btn pri" data-act="boq-save">${ICON("check")} Save BOQ</button>
			<span class="muted" id="boq-state">${b.dirty ? "unsaved changes" : ""}</span>
		</div>
		<div class="tiles boqt" id="boq-tot"></div>
		<div class="box boqbox"><table class="boqg"><thead><tr><th style="width:62px">Sl. No.</th><th>Item description</th><th style="width:130px">Type</th>
			<th style="width:84px">Unit</th><th class="r" style="width:100px">Quantity</th><th class="r" style="width:110px">Rate</th><th class="r" style="width:120px">Amount</th>
			<th style="width:200px">Remarks</th><th style="width:34px"></th></tr></thead><tbody>`;
	b.rows.forEach((r, i) => {
		h += `<tr><td><input class="bg" data-i="${i}" data-f="sl" value="${esc(r.sl)}"></td>
			<td><input class="bg wide" data-i="${i}" data-f="description" value="${esc(r.description)}" placeholder="e.g. RCC M25 footings"></td>
			<td><select class="bg ty-${BOQ_TONE[r.type] || "red"}" data-i="${i}" data-f="type">${BOQ_TYPES.map((t) => `<option ${t === r.type ? "selected" : ""}>${t}</option>`).join("")}</select></td>
			<td><input class="bg" data-i="${i}" data-f="unit" value="${esc(r.unit)}" placeholder="Cu.m"></td>
			<td><input class="bg r" type="number" step="any" data-i="${i}" data-f="qty" value="${r.qty === "" ? "" : esc(r.qty)}"></td>
			<td><input class="bg r" type="number" step="any" data-i="${i}" data-f="rate" value="${r.rate === "" || r.rate === 0 ? "" : esc(r.rate)}" placeholder="optional"></td>
			<td class="r amt" id="boq-amt-${i}">${Number(r.qty || 0) * Number(r.rate || 0) ? money(Number(r.qty || 0) * Number(r.rate || 0)) : "—"}</td>
			<td><input class="bg" data-i="${i}" data-f="remarks" value="${esc(r.remarks)}"></td>
			<td><button class="xbtn" data-act="boq-del" data-i="${i}" title="Remove line">×</button></td></tr>`;
	});
	h += `</tbody></table><div class="bar" style="margin:10px 0 0"><button class="btn sm" data-act="boq-add">${ICON("plus")} Add line</button>
		<span class="muted">${b.rows.filter((r) => (r.description || "").trim()).length} line(s)</span></div></div>`;
	const keep = q("#view").scrollTop;
	showView(h);
	q("#view").scrollTop = keep;
	boqTotals();
}

function boqTotals() {
	const b = S.boqEd;
	const t = {};
	BOQ_TYPES.forEach((x) => (t[x] = 0));
	let all = 0;
	b.rows.forEach((r) => { const a = Number(r.qty || 0) * Number(r.rate || 0); t[r.type] = (t[r.type] || 0) + a; all += a; });
	const el = q("#boq-tot");
	if (el) el.innerHTML = BOQ_TYPES.map((x) => `<div class="tile ti-${BOQ_TONE[x]}"><div class="tbody"><div class="l">${x}</div><div class="v">${money(t[x])}</div></div></div>`).join("") +
		`<div class="tile"><div class="tbody"><div class="l">Total BOQ (this stage)</div><div class="v">${money(all)}</div></div></div>`;
}

function boqInput(el) {
	const b = S.boqEd;
	const i = Number(el.dataset.i), f = el.dataset.f;
	b.rows[i][f] = el.value;
	b.dirty = true;
	const st = q("#boq-state");
	if (st) st.textContent = "unsaved changes";
	if (f === "qty" || f === "rate") {
		const a = Number(b.rows[i].qty || 0) * Number(b.rows[i].rate || 0);
		const c = q("#boq-amt-" + i);
		if (c) c.textContent = a ? money(a) : "—";
	}
	if (f === "type") el.className = "bg ty-" + (BOQ_TONE[el.value] || "red");
	boqTotals();
}

// ---------- BOQ Excel
function boqType(v) {
	const s = String(v || "").toLowerCase();
	if (!s) return "Material";
	if (/man ?power|labou?r|worker|mason|helper/.test(s)) return "Manpower";
	if (/equip|machine|crane|jcb|hire|rent/.test(s)) return "Equipment";
	if (/transport|freight|lorry|truck|shifting|carting/.test(s)) return "Transport";
	if (/sub.?contract|contractor|job ?work/.test(s)) return "Subcontract";
	if (/material|mat\b|supply|steel|cement/.test(s)) return "Material";
	return "Other";
}

function boqFromSheet(raw) {
	let hi = 0;
	for (let i = 0; i < Math.min(raw.length, 30); i++) {
		const j = raw[i].map((c) => String(c).toLowerCase()).join("|");
		if (/desc|item|particular|work/.test(j) && /qty|quantity/.test(j)) { hi = i; break; }
	}
	const H = (raw[hi] || []).map((x) => String(x).toLowerCase().replace(/\s+/g, " ").trim());
	const f = (re, not) => H.findIndex((x) => re.test(x) && !(not && not.test(x)));
	const m = { sl: f(/^s\.? ?l|^sl|^s\.? ?no|^sr|^#$|^no\.?$/), description: f(/desc|item|particular|work/, /^s\.? ?l|^sl|no\.?$/), type: f(/type|category|head|nature/),
		unit: f(/^unit|uom/), qty: f(/qty|quantity/), rate: f(/rate|price/), remarks: f(/remark|note|comment/) };
	if (m.description < 0) throw new Error(__("Could not find the Item description column. Use the sample Excel layout."));
	const rows = [];
	for (let i = hi + 1; i < raw.length; i++) {
		const r = raw[i] || [];
		const desc = String(r[m.description] || "").replace(/\s+/g, " ").trim();
		if (!desc || /^total/i.test(desc)) continue;
		const num = (k) => (m[k] >= 0 ? parseAmt(r[m[k]]).n : 0) || "";
		rows.push({ sl: m.sl >= 0 && String(r[m.sl]).trim() ? String(r[m.sl]).trim() : String(rows.length + 1), description: desc,
			type: m.type >= 0 ? boqType(r[m.type]) : boqType(desc), unit: m.unit >= 0 ? String(r[m.unit] || "").trim() : "",
			qty: num("qty"), rate: num("rate"), remarks: m.remarks >= 0 ? String(r[m.remarks] || "").trim() : "" });
	}
	return rows;
}

async function boqFile(file) {
	try {
		const raw = (await readStatement(file)).filter((r) => r && r.some((c) => String(c).trim() !== ""));
		const rows = boqFromSheet(raw);
		if (!rows.length) { frappe.msgprint(__("No BOQ lines found in this file.")); return; }
		const b = S.boqEd;
		const has = b.rows.some((r) => (r.description || "").trim());
		const apply = (replace) => {
			b.rows = replace ? rows : b.rows.filter((r) => (r.description || "").trim()).concat(rows);
			b.dirty = true;
			boqRender();
			frappe.show_alert({ message: __("{0} line(s) read from {1}. Check them, then Save BOQ.", [rows.length, file.name]), indicator: "blue" }, 6);
		};
		if (!has) apply(true);
		else frappe.confirm(__("Replace the {0} line(s) on screen with the {1} from the file? (No = add them below)", [b.rows.length, rows.length]), () => apply(true), () => apply(false));
	} catch (e) {
		frappe.msgprint(esc(e.message || e));
	}
}

function boqSampleAoa() {
	return [["Sl. No.", "Item description", "Type", "Unit", "Quantity", "Rate (optional)", "Remarks"],
		[1, "Excavation in ordinary soil for footings", "Manpower", "Cu.m", 420, 350, ""],
		[2, "PCC 1:4:8 below footings", "Material", "Cu.m", 38, 5200, ""],
		[3, "RCC M25 for footings and pedestals", "Material", "Cu.m", 96, 7800, "Ready-mix"],
		[4, "TMT reinforcement steel Fe500D", "Material", "MT", 9.6, 68000, ""],
		[5, "Bar bending and fixing labour", "Manpower", "MT", 9.6, 6500, ""],
		[6, "JCB hire for excavation", "Equipment", "Hrs", 60, 1200, "With operator and diesel"],
		[7, "Hydra crane for steel erection", "Equipment", "Days", 12, 9000, ""],
		[8, "Steel structure erection", "Subcontract", "MT", 85, 4500, "Erection contractor"],
		[9, "Material shifting from yard to site", "Transport", "Trips", 25, 3500, ""],
		[10, "Site safety and housekeeping", "Other", "LS", 1, 25000, ""]];
}

async function boqSample() {
	const aoa = boqSampleAoa();
	const types = [["Type", "Use for"], ["Material", "Cement, steel, sheets, bolts, paint, any supply"], ["Manpower", "Labour, masons, helpers, bar benders"],
		["Equipment", "JCB, crane, mixer, scaffolding - hire or own"], ["Transport", "Lorry, trips, material shifting, freight"],
		["Subcontract", "Work given to a contractor (erection, roofing, painting)"], ["Other", "Anything else"]];
	try {
		const X = await loadXlsx();
		const wb = X.utils.book_new();
		const ws = X.utils.aoa_to_sheet(aoa);
		ws["!cols"] = [{ wch: 8 }, { wch: 46 }, { wch: 14 }, { wch: 8 }, { wch: 11 }, { wch: 15 }, { wch: 30 }];
		X.utils.book_append_sheet(wb, ws, "BOQ");
		const wt = X.utils.aoa_to_sheet(types);
		wt["!cols"] = [{ wch: 14 }, { wch: 60 }];
		X.utils.book_append_sheet(wb, wt, "Types");
		X.writeFile(wb, "BOQ_sample.xlsx");
	} catch (e) {
		const csv = aoa.map((r) => r.map((c) => /[",]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(",")).join("\n");
		const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
		const a = document.createElement("a");
		a.href = url; a.download = "BOQ_sample.csv"; document.body.appendChild(a); a.click(); a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 2000);
	}
}

async function boqSave(el) {
	const b = S.boqEd;
	const rows = b.rows.filter((r) => (r.description || "").trim());
	const noQty = rows.filter((r) => !(Number(r.qty) > 0)).length;
	const go2 = async () => {
		el.disabled = true;
		try {
			const r = await call("boq_save", { project: b.p.name, stage: b.stage, rows: JSON.stringify(rows) });
			frappe.show_alert({ message: __("BOQ saved: {0} line(s) for {1}", [r.lines, b.stage]), indicator: "green" }, 5);
			viewBoqEdit(b.p, b.stage);
		} catch (e) { el.disabled = false; }
	};
	if (!rows.length) {
		frappe.confirm(__("No lines with a description. Save an empty BOQ for this stage (removes its lines)?"), go2);
	} else if (noQty) {
		frappe.confirm(__("{0} line(s) have no quantity. Save anyway?", [noQty]), go2);
	} else go2();
}

// ------------------------------------------------------------------ HELP (written for someone new to computers and ERP)
const HELP = {
	dc: { title: "Data Centre (clients, vendors, subcontractors, SBI documents)", where: "Data Centre menu", color: "#0f766e",
		intro: "The Data Centre is SBI's address book and file cupboard in one place. For every client, vendor and subcontractor you see who to call, what SBI quoted, what work they gave, and their papers.",
		steps: [["Pick a list", "Data Centre → Clients & customers, Vendors or Subcontractors. Type a few letters in the search box to find someone."],
			["Open a name", "Click the name. You see the contact persons with phone and e-mail, who referred them, the quotations SBI gave, the customer POs (work given to SBI), bills and files."],
			["Add or change details", "Click “Edit details & contacts”. Add each contact person in a row: name, designation, contact number, e-mail. Tick “Active” only while you work with them."],
			["Keep their papers", "Click “Files” to upload GST certificate, PAN, agreement, quotation, PO … Tick “Lock these files with a password” for anything private."],
			["SBI's own papers", "Data Centre → SBI documents keeps SBI's GST certificate, MSME / Udyam, PAN and others."],
			["Who can see it", "Only Siva and Administrator see this at first. Data Centre → Who can see this: pick staff and give View, Edit or Full."]],
		example: "A client calls and you don't remember who their site engineer is. Open Data Centre → Clients & customers, type the client's name, click it: the engineer's name, phone and e-mail are right there, with the PO they gave SBI.",
		words: [["Lead", "An enquiry – a client who has not given SBI work yet."], ["Customer PO", "The order the client gives SBI for the work."],
			["Subcontractor", "A contractor SBI gives part of the work to (labour / job work)."], ["Locked file", "A file that opens only with its password."]],
		links: [["dc:clients", "Open Clients & customers"], ["dc:vendors", "Open Vendors"], ["dc:sbi", "Open SBI documents"]] },
	home: { title: "Home", where: "Click “Lite ERP” at the top left", color: "#c8102e",
		intro: "Home is like the front page of a newspaper. It tells you, in one look, how the company is doing today.",
		steps: [["Look at the boxes", "Each box shows one number. For example “To receive from customers” is the money customers still have to pay you."],
			["Red means “please look”", "If a number is red, something needs your attention. Example: money that is late, or today’s bank statement not uploaded."],
			["Click a box to see more", "Clicking a box opens the full list behind that number. To come back, click “Lite ERP” at the top left."],
			["See the chart", "Red bars are sales (money you billed). Grey bars are purchases (money you spent). Taller red bars are good news."],
			["Bill what is due", "“Milestones to bill” shows work that is finished and ready for billing. Click one to make its bill."]],
		example: "Today the box “To receive from customers” shows ₹ 69 lakh and “overdue ₹ 23 lakh” in red. That means customers owe you ₹ 69 lakh, and ₹ 23 lakh of it should already have been paid. You can call those customers.",
		words: [["Overdue", "Late. The last date to pay has passed."], ["Balance", "What is left after adding and subtracting."]],
		links: [["home", "Open Home"]] },
	projects: { title: "Projects & BOQ", where: "Projects menu", color: "#2563eb",
		intro: "A project is one building work (one site). A BOQ is the shopping list for that work: what is needed, how much, and roughly what it costs.",
		steps: [["Open Project BOQ", "Click Projects at the top, then “Project BOQ”."],
			["Choose the project", "You will see all projects as cards. Type a few letters in the search box to find one quickly, then click it."],
			["Choose the stage", "Work happens in stages, like Foundation, Steel Structure, Roofing. Click the stage. If there is no stage, type a name in “New stage” and click “Create and open”."],
			["Write the list", "Fill one line for each item: what it is, its type, unit (bags, kg, trips), and how many. Rate (price for one) is optional."],
			["Or upload from Excel", "If the list is already in Excel, click “Upload Excel”. Not sure how the Excel should look? Click “Download sample Excel” and copy that layout."],
			["Save", "Click the red “Save BOQ” button. If you forget and try to leave, the screen will remind you."]],
		example: "For the Foundation stage you write: “Cement – Material – Bags – 500”, “JCB – Equipment – Hours – 60”, “Masons – Manpower – Days – 30”. Later, when you buy cement, the app knows cement belongs to this stage.",
		words: [["Project", "One building job at one site."], ["Stage / milestone", "One part of the job, like Foundation or Roofing."],
			["BOQ", "Bill of Quantities – the list of items and quantities needed for the work."],
			["Type", "What kind of cost: Material (things you buy), Manpower (workers), Equipment (machines), Transport (lorries), Subcontract (work given to another contractor), Other."]],
		links: [["boq", "Open Project BOQ"], ["projects", "See all projects"]] },
	sales: { title: "Sales (orders and bills to the customer)", where: "Sales menu", color: "#16a34a",
		intro: "First you write the customer’s order (sales order). Then you bill it. Lines marked MS = Yes are billed in parts, one bill for each finished milestone. Lines marked MS = No are billed separately whenever they are done.",
		steps: [["Make the sales order", "Click Sales → “New sales order” (or open a project and click “New sales order”). Choose the customer, the item code and GST."],
			["Write the lines", "One line for each item: Sl. No., Description, Area (or quantity), Unit (sq.ft, sq.m, Nos …) and Cost per unit. The total is worked out for you. Click “Bring lines from the project BOQ” to fill them quickly."],
			["Say MS Yes or No", "MS means milestone. Yes = this line is billed part by part with the milestones. No = this line is billed on its own (for example an extra gate)."],
			["Make the milestones", "In step 3, click “Project stages” or a quick start like 30/40/30. The % is of the MS work only. They must add up to 100%."],
			["Create and Submit", "Click “Create sales order”. The order opens below – check it and click Submit once."],
			["Bill a milestone", "Sales → “Bill a milestone” → the project. Blue card = ready to bill, yellow = draft bill, green = billed. Click a blue card: the bill opens with every MS line at that %."],
			["Non-MS bill", "Sales → “Non-MS bill” → the project. You see the MS = No lines and what is left to bill. Click “Make non-MS invoice”. You can lower the quantity if only part is done."],
			["Finish the bill", "Check it, Save, Submit. Then Print, or make the e-way bill if goods move by lorry."]],
		example: "Hosur shed order: 12,000 sq.ft PEB erection at ₹ 150 = ₹ 18 lakh (MS = Yes) and one extra gate ₹ 2 lakh (MS = No). Milestones: Foundation 30%, Structure 70%. When the foundation is done, the Foundation card makes a bill of ₹ 5.4 lakh (30% of ₹ 18 lakh). When the gate is fixed, “Non-MS bill” makes a bill of ₹ 2 lakh.",
		words: [["Sales order", "The customer’s full order with all its lines."], ["MS", "Milestone. MS = Yes lines are billed in parts by milestone."],
			["Non-MS bill", "A bill for lines with MS = No – not part of any milestone."], ["Area / Qty", "How much: square feet, square metres, numbers …"],
			["Cost per unit", "Price for one sq.ft / one sq.m / one piece."], ["Milestone", "One part of the work that you bill separately. All parts together make 100% of the MS work."],
			["Payment term", "One milestone line inside the order: “pay this % on this stage”."], ["Draft", "Saved but not final – you can still change it."],
			["Submit", "Make it final. After this it cannot be changed, only cancelled."], ["e-way bill", "A government slip needed when goods travel by lorry."]],
		links: [["so-new", "New sales order"], ["sales", "Bill a milestone"], ["sales-nonms", "Non-MS bill"], ["receive", "Record money received"]] },
	purchase: { title: "Purchase (orders and supplier bills)", where: "Purchase menu", color: "#7c3aed",
		intro: "Purchase works just like Sales, but for what you buy or give to a subcontractor. Write a purchase order, mark each line MS Yes or No, then enter the supplier’s bills by milestone or as non-MS bills. You can still buy straight from the BOQ.",
		steps: [["Make the purchase order", "Click Purchase → “New purchase order”. Choose the supplier, item code and GST. Write the lines: Sl. No., Description, Area, Unit, Cost per unit, and MS Yes / No."],
			["Milestones", "Give the milestones of the MS work (for example Fabrication 40%, Erection 60%). Create, check and Submit the order."],
			["Bill a milestone", "Purchase → “Bill a milestone” → the project. Click the stage the supplier has billed. The bill opens with the MS lines at that %. Type the supplier’s bill number, Save, Submit."],
			["Non-MS bill", "Purchase → “Non-MS bill” for the MS = No lines."],
			["Buy from the BOQ", "No order? Use “Purchase from BOQ”: project → stage → tick the items still to buy → Create purchase bill."],
			["Not in the BOQ?", "Use “Direct purchase bill”. It opens an empty bill already marked with the project and stage."]],
		example: "Subcontract order to Apvk Infra: 12,000 sq.ft erection at ₹ 40 (MS = Yes) and crane hire ₹ 60,000 (MS = No). After fabrication, click the “Fabrication 40%” card – a bill of ₹ 1.92 lakh opens. Type Apvk’s bill number, Save, Submit.",
		words: [["Supplier", "The shop, company or subcontractor you buy from."], ["Purchase order", "Your written order to the supplier."],
			["Purchase bill", "The supplier’s bill to you."], ["MS", "Milestone. MS = Yes lines are billed in parts."], ["Rate", "Price for one unit."]],
		links: [["po-new", "New purchase order"], ["po-bill", "Purchase orders → invoice → pay → Tally"], ["purchase", "Purchase from BOQ"], ["pay", "Record a payment to a supplier"]] },
	cash: { title: "Cash Flow (site cash)", where: "Cash Flow menu", color: "#d97706",
		intro: "Sites need cash for small daily costs. Here you write down cash given to a site and what the site spent, so you always know how much cash is still at the site.",
		steps: [["Give cash", "Click Cash Flow → “Give cash to site”. Choose the site, type the amount and the name of the person who received it, and click Save."],
			["Write an expense", "Click “Site expense”. Choose the site, what it was for (Transport, Equipment, Subcontract, Other), the amount, and who paid – site cash or office."],
			["Check the balance", "The site page shows Cash given – Spent = Cash still with the site."],
			["From Tally", "If the accounts team already entered cash payments in Tally, “Import from Tally” shows them. Tick them, choose the site and click Add."]],
		example: "You give ₹ 50,000 to Murugan at Hosur. He spends ₹ 6,500 on JCB and ₹ 3,000 on a lorry. The site page shows ₹ 40,500 still with the site.",
		words: [["Site cash", "Cash kept at the site for small expenses."], ["Expense", "Money spent."]],
		links: [["cash-give", "Give cash to site"], ["cash-expense", "Write a site expense"]] },
	bank: { title: "Bank (do this every day)", where: "Bank menu", color: "#0d9488",
		intro: "Every rupee that comes into or goes out of the bank should match a bill. This screen helps you check each bank entry one by one.",
		steps: [["Get the statement", "Open the bank’s net banking. Go to Account Statement, choose the dates and download it as Excel (not PDF). City Union Bank: Accounts → Account Statement → Format Excel."],
			["Upload it", "In Lite ERP click Bank → “Upload bank statement”, choose the account, and choose the file you downloaded. Do not change the file. Entries already uploaded are skipped."],
			["Check each entry", "Click Bank → “Daily bank check”. Money that came in (green) should match a sales bill. Money that went out (red) should match a purchase bill."],
			["Click the right bill", "The app shows likely bills in green boxes. Click the correct one. Done for that entry."],
			["No bill? Explain it", "Some entries have no bill, like a loan, salary or bank charges. Choose the reason from the list, type a short note, and click “Save remark”."]],
		example: "The bank shows “+ ₹ 34,69,200 from Ashok Leyland”. The app suggests bill SINV-0041 for ₹ 35,40,000 and says “less 2% (TDS)”. The customer kept 2% as tax (TDS), so this is the right bill. Click it.",
		words: [["Bank statement", "The bank’s list of all money in and out of your account."], ["TDS", "Tax the customer keeps back and pays to the government for you. So you receive a little less than the bill."],
			["Remark", "A short note explaining something."]],
		links: [["bank-upload", "Upload bank statement"], ["bank", "Daily bank check"]] },
	site: { title: "Site Summary", where: "Site Summary menu", color: "#2563eb",
		intro: "One table that shows, for every site, how much you billed, how much came in, and how much you spent.",
		steps: [["Open All sites", "Click Site Summary → “All sites”."],
			["Read one row", "Each row is one site. Billed = money asked from the customer. Received = money that came in. Spent = purchases plus site expenses."],
			["Watch the last column", "“Billed − spent” is like profit so far. Red means you have spent more than you billed."],
			["Click a site", "Click any row to see that site’s details and quick buttons."]],
		example: "Hosur: Billed ₹ 35 lakh, Spent ₹ 32 lakh, Billed − spent ₹ 3 lakh. The site is so far making a small profit.",
		words: [["Received", "Money that has actually come into the bank."], ["Spent", "Money paid out for this site."]],
		links: [["sites", "All sites"], ["cash-position", "Cash with each site"]] },
	crm: { title: "CRM (enquiries to orders)", where: "CRM menu", color: "#7c3aed",
		intro: "Follow every enquiry until it becomes a sales order, and link it to a project. From any lead, opportunity, quotation, project or sales order you can make the next document with one click.",
		steps: [["New enquiry", "CRM → New lead. Fill the name, company, phone and what they need. If it is extra work for an existing project, choose the Project."],
			["Move it forward", "On the CRM board each card has + buttons: + Opportunity, + Quotation, + Customer, + Project. The new document opens with the details already filled."],
			["Quotation to order", "Submit the quotation, then press + Sales order on its card. The order keeps the items and the project."],
			["From a project or order", "Open a project (Projects menu) – the “CRM for this project” box makes a new lead, opportunity, quotation, sales order, purchase order or bill for it, and lists everything already linked. Sales order cards have + Opportunity / + Quotation for extra work."],
			["Make from…", "CRM → Make from… lets you pick any record and any next document when you know its number."]],
		example: "Metecno asks for an extra mezzanine at CP043. Open the CP043 project, press + Quotation, add the mezzanine items and send it. When they accept, submit it and press + Sales order – the order is already on CP043.",
		words: [["Lead", "A first enquiry, before you know it is a real chance."], ["Opportunity", "A real chance of business with an expected value."], ["Quotation", "The price you send. Submitted = final."]],
		links: [["crm", "CRM board"], ["new:Lead", "New lead"], ["crm-make", "Make from…"]] },
	me: { title: "My work (every employee)", where: "My work menu", color: "#c8102e",
		intro: "Your own attendance, leave and details in one place. Lite ERP opens by itself when you log in, and around office start and end time it takes you straight to the punch page.",
		steps: [["Punch every day", "Tap “Punch IN / OUT”. The first time, it asks you to take your face photo from the front, left and right. After that each punch takes a selfie with the time and GPS place."],
			["See your month", "“My attendance” shows each day: IN, OUT, hours and late. Tap a day to see each punch with photo and place."],
			["Could not punch?", "Use “Attendance request”: forgot to punch, on duty, client / site visit, travel, work from home, phone problem or other. Write where you were. HR approves it."],
			["Leave", "Use “Leave request”. You see how much leave is left. You can withdraw a request until HR approves it."],
			["Your details", "“My details” – change phone, address, bank or photo. The change happens only after HR approves."],
			["Password", "The first login uses the default password HR gives you. You must set your own password, then log in again with your user id and the new password."]],
		example: "On Monday you went straight to the Velachery site. Open “Attendance request”, choose “Client / Site Visit”, write “Velachery site – slab casting”, and send. When HR approves, Monday counts as present.",
		words: [["Attendance request", "Asking HR to mark you present for a day you could not punch."], ["Withdraw", "Take back a request before HR answers it."]],
		links: [["me", "My attendance"], ["punch", "Punch IN / OUT"], ["me-att", "Attendance request"], ["me-leave", "Leave request"]] },
	hr: { title: "HR (workers and staff)", where: "HR menu", color: "#16a34a",
		intro: "See who came to work – site workers (they punch with the site app) and office staff (they punch with the SBI Office app on their phone). Look at one day, the whole salary month, or any dates you choose.",
		steps: [["Open attendance", "Click HR → “Attendance”. It opens on today."],
			["Pick the period", "Click Day, This salary month, Last salary month, or Custom dates (choose From and To)."],
			["Set the salary month once", "Click “⚙ Month settings”. If salary is from the 1st to the last day, keep 1. If it is from the 26th to the 25th, type 26. Also set how many hours make a full day and a half day."],
			["Set the office place once", "In the same settings, stand inside the office and click “Use my current location”, then Save. Or open the SBI Office app and click “Set office here”. Also set office start / end time, grace minutes and the reminder."],
			["Office staff punch", "Each staff member opens the “SBI Office” app on their phone (add it to the home screen once) and taps Punch. The camera opens, they take a selfie, and the time and GPS location are saved. 15 minutes before office time they get a reminder."],
			["Check the office list", "The Office staff table shows IN time, OUT time and hours. Red “outside” means they punched away from the office. Click a name to see every punch with photo and map."],
			["Mark attendance and pay salary", "At month end, choose This salary month and click “Mark staff attendance from punches”. Then click “Run payroll” – the month dates fill in by themselves."],
			["HR dashboard", "HR → “HR dashboard” shows total employees, present, late, on leave and not punched today. Tap a box to filter, tap a name to see the month with every punch photo and GPS place, leave and requests."],
			["Add an employee and a login", "HR → “Add / edit employee”: Employee ID No., name, photo and dates. Tick “Give this employee a login”, type a user id (not e-mail) and tick the allowed areas. The default password is for the first login only; “🔑 Reset password” sets it again if someone forgets theirs."],
			["Approve requests", "HR → “Requests to approve” has three tabs: attendance requests, leave and detail changes. Approve, or write a remark and Reject."],
			["Letters", "HR → “Appointment order” or “Relieving order”, pick the employee, and print. For a relieving order first set Status = Left and the relieving date."]],
		example: "Salary month starts on the 26th. On 25 November choose “This salary month” (26 Oct – 25 Nov). Priya has 24 days, 2 of them half days. Click “Mark staff attendance from punches”, then “Run payroll for 26-10-2026 – 25-11-2026”.",
		words: [["Punch", "Marking IN or OUT with the phone (photo and location)."], ["Geofence / office area", "The allowed area around a site or the office. Punching outside it shows in red."],
			["Salary month", "The days one salary covers, for example 26th to 25th."], ["Full day / half day", "Enough hours between first IN and last OUT to count as a full or a half day."],
			["No OUT", "The person forgot to punch OUT – that day is not marked automatically."]],
		links: [["hr-dash", "HR dashboard"], ["hr", "Attendance"], ["hr-req", "Requests to approve"], ["ext:/sbi_office", "SBI Office punch app"], ["hr-settings", "Month & office settings"]] },
	gst: { title: "GST", where: "GST menu", color: "#c8102e",
		intro: "GST is a tax. You collect GST from customers on your bills and pay GST to suppliers on their bills. The difference is paid to the government.",
		steps: [["Open GST", "Click GST → “GST to pay”."],
			["Choose the period", "Pick This month, This quarter, This year or your own dates."],
			["Read the boxes", "Output GST = GST you collected on sales. Input credit = GST you paid on purchases. Net = Output minus Input."],
			["Balance to pay", "The last box shows how much GST you still owe the government. If it is green and says “carried forward”, you have extra credit."]],
		example: "This month you collected ₹ 5,00,000 GST on sales and paid ₹ 2,72,000 GST on purchases. So you owe ₹ 2,28,000 GST to the government.",
		words: [["Output GST", "GST you collected from customers."], ["Input credit (ITC)", "GST you paid to suppliers. It reduces the GST you have to pay."]],
		links: [["gst", "GST to pay"]] },
};
const HELP_ORDER = ["me", "home", "crm", "projects", "sales", "purchase", "cash", "bank", "site", "dc", "hr", "gst"];
const GLOSSARY = [
	["ERP", "Software that keeps all company records – bills, money, stock, workers – in one place."],
	["Company", "Shiv Bharat has two companies (two GST numbers). The box at the top right chooses which one you are looking at."],
	["Customer", "The person or company who pays you for the work."], ["Supplier", "The shop or company you buy from."],
	["Invoice / bill", "A paper asking someone to pay. Sales invoice = your bill to a customer. Purchase invoice = a supplier’s bill to you."],
	["Project", "One building job at one site."], ["Stage / milestone", "One part of a job, like Foundation or Roofing. Bills are often made per stage."],
	["BOQ", "Bill of Quantities – the list of items and quantities needed for the work."],
	["Draft", "Saved but not final. You can still change it."], ["Submit", "Make it final. After this it is counted in the accounts and cannot be changed."],
	["Outstanding", "Money still not paid."], ["Overdue", "Late – the last date to pay has passed."],
	["GST", "A tax added to bills. Output GST is collected from customers; input credit is GST paid to suppliers."],
	["TDS", "Tax a customer keeps back from your payment and pays to the government for you."],
	["Bank statement", "The bank’s list of all money in and out of the account."], ["Site cash", "Cash kept at a site for small daily expenses."],
];

function helpSteps(x) {
	return `<ol class="hsteps">${x.steps.map((s, i) => `<li><span class="hn" style="background:${x.color}">${i + 1}</span>
		<div><b>${esc(s[0])}</b><p>${esc(s[1])}</p></div></li>`).join("")}</ol>`;
}
function helpExtra(x) {
	let h = "";
	if (x.example) h += `<div class="hex"><div class="hex-t">${ICON("check")} Example</div><p>${esc(x.example)}</p></div>`;
	if (x.words && x.words.length) h += `<div class="hwords"><div class="hex-t">${ICON("info")} Words you will see</div>${x.words.map((w) =>
		`<div><b>${esc(w[0])}</b><span>${esc(w[1])}</span></div>`).join("")}</div>`;
	return h;
}

function viewHelp(focus) {
	S.here = () => viewHelp(focus);
	S.current = () => viewHelp(focus);
	setMenu("help");
	crumbs([["Help", null]]);
	let h = `<div class="hhero"><div><div class="hh-t">${ICON("info")} Learn Lite ERP</div>
			<div class="hh-s">Simple steps for every screen, with examples. No computer or accounts knowledge needed.</div></div>
			<input class="hsearch" id="hsearch" placeholder="Search – e.g. bank, BOQ, GST, cash" autocomplete="off"></div>
		<div class="hstart"><div class="hs-t">${ICON("home")} Start here – what is Lite ERP?</div>
			<p>Think of Lite ERP as the <b>company’s notebook on the computer</b>. Every bill, every payment, every bag of cement bought and every worker’s attendance is written in it. Because everything is written in one place, it can add things up for you and show you the answers.</p>
			<div class="hs-rules">
				<div><span>1</span><p><b>The red bar at the top is the menu.</b> Move the mouse on a word (like “Bank”) to see its choices. Click a choice.</p></div>
				<div><span>2</span><p><b>The screen changes below the red bar.</b> You never leave this page. The line under the red bar shows where you are – click a word there to go back.</p></div>
				<div><span>3</span><p><b>Save, then Submit.</b> Save keeps your work as a draft (can still change). Submit makes it final.</p></div>
				<div><span>4</span><p><b>Red = please look.</b> Red numbers mean something is late or missing.</p></div>
				<div><span>5</span><p><b>Stuck?</b> Click “How this works” at the top right of any screen to see its steps.</p></div>
			</div></div>
		<div class="hday"><div class="hday-t">${ICON("calendar")} Your work every day (about 15 minutes)</div><div class="hday-g">
			<a data-go="bank-upload" data-m="bank"><span>1</span>Upload the bank statement and check each entry</a>
			<a data-go="purchase" data-m="purchase"><span>2</span>Enter supplier bills for the right project and stage</a>
			<a data-go="cash-give" data-m="cash"><span>3</span>Write cash given to sites and site expenses</a>
			<a data-go="home" data-m="home"><span>4</span>Look at Home – anything in red?</a></div></div>
		<div class="hgrid" id="hgrid">`;
	HELP_ORDER.forEach((k) => {
		const x = HELP[k];
		const words = (x.title + " " + x.intro + " " + x.steps.map((s) => s.join(" ")).join(" ") + " " + (x.example || "") + " " +
			(x.words || []).map((w) => w.join(" ")).join(" ")).toLowerCase();
		h += `<div class="hcard ${focus === k ? "focus" : ""}" id="help-${k}" data-s="${esc(words)}" style="--hc:${x.color}">
			<div class="hc-top"><span class="hc-ic" style="background:${x.color}">${ICON(MENU_ICON[k] || "home")}</span>
				<div><div class="hc-t">${esc(x.title)}</div><div class="hc-w">${esc(x.where)}</div></div></div>
			<div class="hc-i">${esc(x.intro)}</div>${helpSteps(x)}${helpExtra(x)}
			<div class="bar">${x.links.map((g) => `<a class="qa-i" data-go="${g[0]}" data-m="${k}">${esc(g[1])} →</a>`).join("")}</div></div>`;
	});
	h += `</div><div class="hint" id="hnone" style="display:none">Nothing found. Try another word.</div>
		<div class="box hgloss" id="hgloss"><h3>${ICON("info")} Words you will see – in simple language</h3><div class="hg-g">${GLOSSARY.map((g) =>
			`<div class="hg-i" data-s="${esc((g[0] + " " + g[1]).toLowerCase())}"><b>${esc(g[0])}</b><span>${esc(g[1])}</span></div>`).join("")}</div></div>`;
	showView(h);
	const s = q("#hsearch");
	s.addEventListener("input", () => {
		const t = s.value.toLowerCase().trim();
		let n = 0;
		R.querySelectorAll(".hcard, .hg-i").forEach((c) => { const ok = !t || c.dataset.s.indexOf(t) >= 0; c.classList.toggle("hide", !ok); if (ok) n++; });
		q("#hnone").style.display = n ? "none" : "block";
	});
	if (focus && q("#help-" + focus)) setTimeout(() => q("#help-" + focus).scrollIntoView({ behavior: "smooth", block: "start" }), 80);
}

// slide-in help for the screen you are on
function helpDrawer(key) {
	key = HELP[key] ? key : (HELP[S.menu] ? S.menu : "home");
	const x = HELP[key];
	let d = q("#hdrawer");
	if (!d) {
		q("#lx").insertAdjacentHTML("beforeend", `<div class="hshade" id="hshade" data-act="help-close"></div><aside class="hdrawer" id="hdrawer"></aside>`);
		d = q("#hdrawer");
	}
	d.innerHTML = `<div class="hd-head" style="background:${x.color}"><span class="hc-ic">${ICON(MENU_ICON[key] || "home")}</span>
			<div><div class="hd-t">${esc(x.title)}</div><div class="hd-w">${esc(x.where)}</div></div>
			<button class="hd-x" data-act="help-close" title="Close">×</button></div>
		<div class="hd-body"><div class="hc-i">${esc(x.intro)}</div>${helpSteps(x)}${helpExtra(x)}
			<div class="bar">${x.links.map((g) => `<a class="qa-i" data-go="${g[0]}" data-m="${key}">${esc(g[1])} →</a>`).join("")}</div>
			<a class="hd-all" data-go="help" data-m="help">All help topics and word meanings</a></div>`;
	requestAnimationFrame(() => q("#lx").classList.add("hd-open"));
}
function helpClose() { const lx = q("#lx"); if (lx) lx.classList.remove("hd-open"); }

// ------------------------------------------------------------------ phone menu (one list instead of the top row)
function drawPhoneMenu() {
	const p = q("#mnav");
	if (!p) return;
	p.innerHTML = `<a class="mn-home" data-go="home" data-m="home">${ICON("home")} Home</a>` + MENUS.map((m) => `
		<div class="mn-sec"><div class="mn-h">${ICON(MENU_ICON[m.id] || "info")} ${esc(m.label)}<a class="mn-q" data-act="help-drawer" data-h="${m.id}">?</a></div>
		${m.items.map((i) => `<a data-go="${esc(i[0])}" data-m="${m.id}">${esc(i[1])}</a>`).join("")}</div>`).join("") +
		`<a class="mn-home" data-go="help" data-m="help">${ICON("info")} Help</a>`;
}

// ------------------------------------------------------------------ unsaved BOQ guard
function boqDirty() {
	return !!(S.boqEd && S.boqEd.dirty && q(".boqg"));
}
function leaveGuard(fn) {
	if (!boqDirty()) { fn(); return; }
	frappe.confirm(__("You have unsaved BOQ changes. Leave without saving?"), () => { S.boqEd.dirty = false; fn(); });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") helpClose(); });
window.addEventListener("beforeunload", (e) => { if (boqDirty()) { e.preventDefault(); e.returnValue = ""; } });

// ------------------------------------------------------------------ events
R.addEventListener("click", async (e) => {
	if (e.target.closest && e.target.closest(".mspk")) {
		// picking a stage does not open it; stages of one order only
		const cb = e.target.closest(".mspk").querySelector(".ms-pick");
		if (e.target !== cb) return;
		if (cb.checked) R.querySelectorAll(".ms-pick:checked").forEach((x) => { if (x.dataset.o !== cb.dataset.o) x.checked = false; });
		cb.closest(".card").classList.toggle("picked", cb.checked);
		R.querySelectorAll(".ms-pick").forEach((x) => x.closest(".card").classList.toggle("picked", x.checked));
		msPickBar();
		return;
	}
	if (S.ms && q("#o-lines")) { clearTimeout(S.dT); S.dT = setTimeout(olDraftSave, 400); }
	const m = e.target.closest(".m-btn");
	if (m && window.matchMedia("(hover: none)").matches && m.parentElement.querySelector(".m-sub")) {
		// touch screens: first tap opens the submenu
		const box = m.parentElement;
		if (!box.classList.contains("open")) { R.querySelectorAll(".m.open").forEach((x) => x.classList.remove("open")); box.classList.add("open"); return; }
	}
	const g = e.target.closest("[data-go]");
	if (g) {
		e.preventDefault();
		R.querySelectorAll(".m.open").forEach((x) => x.classList.remove("open"));
		q("#lx").classList.remove("mn-open");
		leaveGuard(() => go(g.dataset.go, g.dataset.m || S.menu));
		return;
	}
	if (e.target.closest("#burger")) { q("#lx").classList.toggle("mn-open"); return; }
	if (q("#lx").classList.contains("mn-open") && !e.target.closest("#mnav")) q("#lx").classList.remove("mn-open");
	const c = e.target.closest("[data-crumb]");
	if (c) { const fn = S.crumbs[Number(c.dataset.crumb)][1]; if (fn) leaveGuard(fn); return; }
	if (e.target.closest(".newstage") && !e.target.closest("[data-act]")) return;
	const pick = e.target.closest("[data-pick]");
	if (pick) { if (S.onPick) S.onPick(findProject(pick.dataset.pick)); return; }
	const el = e.target.closest("[data-act]");
	if (!el) return;
	const a = el.dataset.act;
	if (a !== "open" && el.tagName === "A") e.preventDefault();
	if (a === "open" && el.dataset.dt === "Lead" && el.dataset.name) { e.preventDefault(); e.stopPropagation(); return viewLead(el.dataset.name); }
	if (a === "open-desk") { const nm = el.dataset.name; return frameForm(el.dataset.dt, nm, [["CRM", () => go("crm", "crm")], ["Lead " + nm, () => viewLead(nm)]]); }
	if (a === "open") {
		e.preventDefault(); e.stopPropagation();
		const last = S.crumbs[S.crumbs.length - 1] || ["Back", null];
		frameForm(el.dataset.dt, el.dataset.name, S.crumbs.slice(0, -1).concat([[last[0], S.here || null]]));
	}
	else if (a === "doc-print") docPrint();
	else if (a === "doc-rename") docRename();
	else if (a === "doc-files") { const fd2 = frameDoc(); if (fd2) filesDialog(fd2[0], fd2[1]); else frappe.msgprint(__("Open a saved document first.")); }
	else if (a === "o-docs") filesDialog(el.dataset.dt, el.dataset.name, () => { const c = el.querySelector(".dn"); if (c) c.textContent = ""; });
	else if (a === "newtab") {
		let url = BASE;
		try { url = q("#frame").contentWindow.location.href; } catch (x) { /* ignore */ }
		window.open(url, "_blank");
	}
	else if (a === "go") go(el.dataset.go, S.menu);
	else if (a === "o-bill") orderBill(el, "ms_bill");
	else if (a === "ms-bill-picked") msBillPicked();
	else if (a === "ms-pick-clear") { R.querySelectorAll(".ms-pick:checked").forEach((x) => { x.checked = false; x.closest(".card").classList.remove("picked"); }); msPickBar(); }
	else if (a === "ms-redo") msRedo(el);
	else if (a === "o-nonms") orderBill(el, "nonms_bill");
	else if (a === "o-new") viewOrderForm(findProject(el.dataset.p), el.dataset.kind);
	else if (a === "o-mode") viewOrders(findProject(el.dataset.p), el.dataset.kind, el.dataset.mode);
	else if (a === "o-save") orderSave(el);
	else if (a === "ms-mode") { if (S.ms && S.ms.edit) msEditSwitch(el.dataset.m); else if (S.ms) { bldSetMode(el.dataset.m); clearTimeout(S.dT); S.dT = setTimeout(olDraftSave, 400); } }
	else if (a === "mse-save") msEditSave(el);
	else if (a === "ld-save") leadSave(el);
	else if (a === "ld-back") go("crm", "crm");
	else if (a === "ld-stage") { R.querySelectorAll(".lstages .lst").forEach((x) => x.classList.toggle("on", x === el && !el.classList.contains("on"))); q("#ld-lostbox").classList.toggle("hide", !(el.classList.contains("on") && el.dataset.lost === "1")); }
	else if (a === "ldw-add") { leadWorkRead(); S.lead.L.structures.push({ structure: "Building " + (S.lead.L.structures.length + 1), unit: "ft" }); leadWorkRender(); }
	else if (a === "ldw-del") { leadWorkRead(); S.lead.L.structures.splice(Number(el.dataset.i), 1); leadWorkRender(); }
	else if (a === "la-add") leadActAdd();
	else if (a === "la-del") { S.lead.newActs.splice(Number(el.dataset.i), 1); leadActsRender(); }
	else if (a === "mse-pend") msEditSave(el, true);
	else if (a === "mse-discard") { askP(__("Discard the pending milestones? The order keeps its current milestones.")).then((y) => y && msEditPending(el, "clear")); }
	else if (a === "e-add") { emsRead(); const left = Math.round((100 - S.ms.erows.reduce((x, r) => x + Number(r.pct || 0), 0)) * 100) / 100; S.ms.erows.push({ row: "", name: "Stage " + (S.ms.erows.length + 1), pct: left > 0 ? left : "", desc: "" }); emsRender(); }
	else if (a === "e-del") { emsRead(); S.ms.erows.splice(Number(el.dataset.i), 1); stageRenum(S.ms.erows); emsRender(); }
	else if (a === "o-msedit") viewMsEdit(findProject(el.dataset.p), el.dataset.o);
	else if (["b-add", "b-del", "b-make", "s-add", "s-del", "s-eq"].indexOf(a) >= 0) bldAct(a, el);
	else if (a === "ms-link") {
		const sel = el.parentElement.querySelector(".ml-row");
		call("ms_link", { kind: el.dataset.kind, order: el.dataset.o, invoice: el.dataset.i, row: sel ? sel.value : "" })
			.then(() => { frappe.show_alert({ message: __("{0} linked to the milestone", [el.dataset.i]), indicator: "green" }); viewOrders(findProject(el.dataset.p), el.dataset.kind, "ms"); });
	}
	else if (a === "poi-open") poInvForm(el.dataset.o);
	else if (a === "poi-save") poInvSave(el);
	else if (a === "pi-pay") piPay(el.dataset.i);
	else if (a === "pi-jv") piJv(el.dataset.i);
	else if (a === "po-direct") viewStages(findProject(el.dataset.p), true);
	else if (a === "tl-send") tallySend(JSON.parse(el.dataset.docs || "[]"), () => (S.here ? S.here() : null));
	else if (a === "tl-err") frappe.msgprint({ title: __("Tally could not take this entry"), message: esc(el.dataset.e || "") + "<br><br>" + __("Fix it, then click Send to Tally again."), indicator: "red" });
	else if (a === "tl-show") { S.tlShow = el.dataset.s; viewTallySend(); }
	else if (a === "tl-sendpick") {
		const docs = [...R.querySelectorAll(".tl-pick:checked")].map((x) => [x.dataset.dt, x.dataset.n]);
		if (!docs.length) frappe.msgprint(__("Tick the entries to send."));
		else tallySend(docs, viewTallySend);
	}
	else if (a === "o-fresh") { olDraftClear(); viewOrderForm(S.ms.p, S.ms.kind); }
	else if (a === "ol-add") { olRead(); const l = olBlank(); l.sl = String(S.ms.lines.length + 1); S.ms.lines.push(l); olRender(); }
	else if (a === "ol-del") { olRead(); S.ms.lines.splice(Number(el.dataset.i), 1); olRender(); }
	else if (a === "ol-boq") olFromBoq();
	else if (a === "p-so") viewOrderForm(findProject(el.dataset.p), "sales");
	else if (a === "mk") { e.stopPropagation(); crmMake(el); }
	else if (a === "pn-open") { e.preventDefault(); pnForm("new"); }
	else if (a === "pg-open") { e.preventDefault(); pnForm("gstin"); }
	else if (a === "pn-close") q("#pn-box").classList.add("hide");
	else if (a === "pn-save") pnSave(el);
	else if (a === "pc-edit") partyCard(S.pcard, true);
	else if (a === "pc-cancel") partyCard(S.pcard, false);
	else if (a === "pc-save") partyCardSave(el);
	else if (a === "crm-proj") { e.stopPropagation(); viewCrm(el.dataset.p); }
	else if (a === "crm-sort") crmSortToggle(el.dataset.dt);
	else if (a === "crm-ren") { e.stopPropagation(); docRename(el.dataset.dt, el.dataset.name, () => viewCrm()); }
	else if (a === "crm-projpage") viewProject(el.dataset.p);
	else if (a === "mf-go") mfGo();
	else if (a === "p-po") viewOrderForm(findProject(el.dataset.p), "purchase");
	else if (a === "direct-si") directSales(findProject(el.dataset.p));
	else if (a === "ms-preset") msPreset(el.dataset.k);
	else if (a === "ms-import") msImport(Number(el.dataset.i));
	else if (a === "ms-blank") { S.ms.rows = [{ name: "Stage 1", percent: 100 }]; R.querySelectorAll(".imp").forEach((b) => b.classList.remove("on")); msRender(); const f = q("#ms-rows .ms-n"); if (f) f.focus(); }
	else if (a === "ms-setsave") msSetSave();
	else if (a === "ms-setdel") {
		e.stopPropagation();
		const n = el.dataset.n;
		frappe.confirm(__("Remove the saved milestone set “{0}”? Orders already made keep their milestones.", [n]), async () => {
			await call("ms_set_delete", { kind: S.ms.kind, set_name: n });
			S.ms.d.imports = (S.ms.d.imports || []).filter((m) => !(m.saved && m.label === n));
			impRedraw();
		});
	}
	else if (a === "ms-add") { msRead(); S.ms.rows.push({ name: "Stage " + (S.ms.rows.length + 1), percent: Math.max(0, Math.round((100 - msTotals()) * 100) / 100) }); msRender(); }
	else if (a === "ms-del") { msRead(); S.ms.rows.splice(Number(el.dataset.i), 1); stageRenum(S.ms.rows); msRender(); }
	else if (a === "boq") { e.stopPropagation(); viewBoq(findProject(el.dataset.p), el.dataset.stage); }
	else if (a === "direct-pi") { e.stopPropagation(); directPurchase(findProject(el.dataset.p), el.dataset.stage, true); }
	else if (a === "make-pi") makePurchaseFromBoq();
	else if (a === "project") viewProject(el.dataset.p);
	else if (a === "p-bill") viewMilestones(findProject(el.dataset.p));
	else if (a === "p-buy") viewStages(findProject(el.dataset.p), false);
	else if (a === "p-cash") viewCash(findProject(el.dataset.p), "give");
	else if (a === "hr-site") viewHrSite(el.dataset.p);
	else if (a === "hr-today") viewHr(frappe.datetime.get_today());
	else if (a === "hr-mode") { const P = S.hrP || {}; S.hrP = { mode: el.dataset.mode, day: P.day || frappe.datetime.get_today(), from: P.from, to: P.to };
		if (el.dataset.mode === "custom" && !(P.from && P.to)) { const m = salaryMonth((S.hrSet || {}).start_day, frappe.datetime.get_today(), 0); S.hrP.from = m[0]; S.hrP.to = frappe.datetime.get_today(); }
		viewHr(); }
	else if (a === "hr-emp") viewHrEmp(el.dataset.e);
	else if (a === "hr-att") { e.stopPropagation(); hrAttDialog(el.dataset.e || "", el.dataset.d || ""); }
	else if (a === "hr-pending") { S.hrPendOnly = !S.hrPendOnly; viewHr(); }
	else if (a === "tl-open" || a === "tl-drafts") {
		const tf = { tally_guid: ["is", "set"], docstatus: a === "tl-drafts" ? 0 : ["!=", 2] };
		if (el.dataset.tc) tf.tally_company = el.dataset.tc;
		if (el.dataset.c && S.company !== el.dataset.c) tf.company = el.dataset.c;
		frameList(a === "tl-drafts" ? "Purchase Invoice" : "Journal Entry", tf, a === "tl-drafts" ? "Tally drafts to check" : "Tally entries");
	}
	else if (a === "home-per") {
		const p = el.dataset.p;
		if (p === "custom-go") {
			S.homeFrom = (q("#hp-from") || {}).value || S.homeFrom; S.homeTo = (q("#hp-to") || {}).value || S.homeTo;
		} else {
			S.homePer = p;
			try { sessionStorage.setItem("sbi_home_per", p); } catch (er) { /* ok */ }
		}
		viewHome();
	}
	else if (a === "m-day") { const r = R.querySelector(`.mpun[data-day="${el.dataset.i}"]`); if (r) r.classList.toggle("hide"); }
	else if (a === "m-back") { S.mBack = Number(el.dataset.b) || 0; if (S.current) S.current(); }
	else if (a === "ar-save") {
		const rs = R.querySelector('input[name="ar-reason"]:checked');
		if (!val("#ar-exp")) { frappe.msgprint(__("Write the details: where you were and what work.")); return; }
		el.disabled = true;
		try {
			await call("me_att_req", { from_date: val("#ar-from"), to_date: val("#ar-to") || val("#ar-from"), half_day: q("#ar-half").checked ? 1 : 0,
				reason: rs ? rs.value : "On Duty", explanation: val("#ar-exp") });
			frappe.show_alert({ message: __("Sent to HR"), indicator: "green" });
			viewMeAtt();
		} catch (x) { el.disabled = false; }
	}
	else if (a === "lv-save") {
		el.disabled = true;
		try {
			await call("me_leave_req", { leave_type: val("#lv-type"), from_date: val("#lv-from"), to_date: val("#lv-to") || val("#lv-from"),
				half_day: q("#lv-half").checked ? 1 : 0, description: val("#lv-desc") });
			frappe.show_alert({ message: __("Leave sent to HR"), indicator: "green" });
			viewMeLeave();
		} catch (x) { el.disabled = false; }
	}
	else if (a === "me-withdraw") {
		frappe.confirm(__("Withdraw this request?"), async () => {
			await call("me_cancel_req", { kind: el.dataset.k, name: el.dataset.n });
			S.mData = null;
			if (S.current) S.current();
		});
	}
	else if (a === "me-prof-save") {
		const vals = {};
		R.querySelectorAll("#view [data-f]").forEach((x) => { if (x.value !== (S.meOrig || {})[x.dataset.f]) vals[x.dataset.f] = x.value; });
		if (!Object.keys(vals).length && !S.meNewPhoto) { frappe.msgprint(__("Nothing was changed.")); return; }
		el.disabled = true;
		try {
			await call("me_profile_save", { values: JSON.stringify(vals), photo: S.meNewPhoto || "" });
			frappe.msgprint({ title: __("Sent to HR"), indicator: "green", message: __("Your details change after HR approves.") });
			S.mData = null;
			viewMe();
		} catch (x) { el.disabled = false; }
	}
	else if (a === "pw-save") pwSave(el);
	else if (a === "hd-filter") { S.hdFilter = el.dataset.f; hdList(); }
	else if (a === "emp-month") { e.stopPropagation(); S.mBack = 0; viewEmpMonth(el.dataset.e); }
	else if (a === "emp-edit") { e.stopPropagation(); viewEmpForm(el.dataset.e); }
	else if (a === "emp-new") viewEmpForm("");
	else if (a === "emp-save") empSave(el);
	else if (a === "pf-find") pfFind();
	else if (a === "pf-bill-check") pfBillCheck();
	else if (a === "pf-bill-skip") { q("#pf-bres").innerHTML = ""; pfShowParty(""); }
	else if (a === "pf-bill-go") pfShowParty(val("#pf-bill"));
	else if (a === "pf-open") frameForm(el.dataset.dt, el.dataset.n, S.pf ? S.pf.back : []);
	else if (a === "pf-resolve") { const P0 = S.pf; resolveDlg(P0.kind, el.dataset.n, (x) => frameForm(x.doctype, x.name, P0.back)); }
	else if (a === "pf-pick") pfFind(el.dataset.n);
	else if (a === "pf-new") pfNew();
	else if (a === "pt-new") partyDialog(el.dataset.k, null, {}, () => viewParties(el.dataset.k));
	else if (a === "pt-edit") partyDialog(el.dataset.k, el.dataset.p, {}, () => viewParties(el.dataset.k));
	else if (a === "pt-del") partyRemove(el.dataset.k, el.dataset.p, el.dataset.n);
	else if (a === "pt-on") call("party_delete", { kind: el.dataset.k, party: el.dataset.p, mode: "enable" }).then(() => viewParties(el.dataset.k));
	else if (a === "pt-search") { S.ptQ = S.ptQ || {}; S.ptQ[el.dataset.k] = (val("#pt-q") || "").trim(); viewParties(el.dataset.k); }
	else if (a === "pt-off") { S.ptOff = S.ptOff || {}; S.ptOff[el.dataset.k] = el.checked; viewParties(el.dataset.k); }
	else if (a === "pf-go") pfGo();
	else if (a === "pf-change") { if (S.pf) { S.pf.party = null; q("#pf-res").innerHTML = ""; q("#pf-proj").classList.add("hide"); q("#pf-q").focus(); } }
	else if (a === "emp-reset-pw") empResetPw(el);
	else if (a === "req-tab") viewReqs(el.dataset.t);
	else if (a === "req-do") reqDo(el);
	else if (a === "pe-pick") { if (S.onEmp) S.onEmp(el.dataset.e); }
	else if (a === "letter") openLetter(el.dataset.f, el.dataset.e);
	else if (a === "hr-office-all") { const b = R.querySelector('[data-act="hr-emp"]'); if (b) b.scrollIntoView({ behavior: "smooth", block: "center" }); }
	else if (a === "hr-settings") viewHrSettings();
	else if (a === "hr-back") viewHr();
	else if (a === "hs-save") hsSave(el);
	else if (a === "hs-here") hsHere();
	else if (a === "hr-mark") hrMark(el);
	else if (a === "hr-payroll") frameNew("Payroll Entry", { company: S.company, start_date: el.dataset.f, end_date: el.dataset.t, posting_date: el.dataset.t > frappe.datetime.get_today() ? frappe.datetime.get_today() : el.dataset.t, payroll_frequency: "Monthly" }, null, [["HR", () => viewHr()]]);
	else if (a === "desk") window.location.href = BASE;
	else if (a === "bank-up") { e.stopPropagation(); viewBankUpload(el.dataset.acc); }
	else if (a === "bank-chk") { e.stopPropagation(); viewBankCheck(el.dataset.acc, "check"); }
	else if (a === "bk-show") viewBankCheck(S.bankAcc, el.dataset.show);
	else if (a === "bu-save") buSave(el);
	else if (a === "bu-sample") downloadSample(el.dataset.acc);
	else if (a === "bu-format") downloadFormat();
	else if (a === "sr-show") viewSiteRequests(el.dataset.s);
	else if (a === "sr-open") frameForm(el.dataset.dt, el.dataset.name, S.srBack || []);
	else if (a === "sr-make") {
		const m = { rfq: ["erpnext.stock.doctype.material_request.material_request.make_request_for_quotation", "RFQ"],
			sq: ["erpnext.stock.doctype.material_request.material_request.make_supplier_quotation", "Supplier Quotation"],
			po: ["erpnext.stock.doctype.material_request.material_request.make_purchase_order", "Purchase Order"] }[el.dataset.k];
		frameMapped(m[0], el.dataset.n, {}, S.srBack || [], "New " + m[1] + " from " + el.dataset.n);
	}
	else if (a === "hr-logins") { e.stopPropagation(); hrLogins(el.dataset.e || ""); return; }
	else if (a === "pn-site-new") pnSiteNew();
	else if (a === "pn-gps") pnGps();
	else if (a === "pn-bud-add") { pnBudRead(); S.pn.budget.push({ head: "", sub: "", amount: "", remarks: "" }); pnBudRender(); }
	else if (a === "pn-bud-del") { pnBudRead(); S.pn.budget.splice(Number(el.dataset.i), 1); pnBudRender(); }
	else if (a === "pn-create") pnCreate(el);
	else if (a === "pn-open") frameForm("Project", el.dataset.n, [["Projects", () => go("projects", "projects")]]);
	else if (a === "bk-det") bankDetails(el.dataset.txn);
	else if (a === "dc-open") dcDetail(el.dataset.dt, el.dataset.n, S.dcKind);
	else if (a === "dc-search") { S.dcQ = S.dcQ || {}; S.dcQ[el.dataset.k] = (val("#dc-q") || "").trim(); viewDc(el.dataset.k); }
	else if (a === "dc-off") { S.dcOff = S.dcOff || {}; S.dcOff[el.dataset.k] = el.checked; viewDc(el.dataset.k); }
	else if (a === "dc-type") { S.dcView[el.dataset.k].type = el.dataset.t; dcRender(el.dataset.k); }
	else if (a === "dc-src") { S.dcView[el.dataset.k].src = el.dataset.t; dcRender(el.dataset.k); }
	else if (a === "dc-new") {
		const k = el.dataset.k;
		partyDialog(k === "clients" ? "sales" : "purchase", null, {}, async (made) => {
			if (made && k === "subs") await call("dc_save", { doctype: "Supplier", name: made, data: JSON.stringify({ subcontractor: 1 }) });
			if (made) dcDetail(k === "clients" ? "Customer" : "Supplier", made, k);
		});
	}
	else if (a === "dc-new-lead") viewLead(null);
	else if (a === "dc-edit") dcEdit();
	else if (a === "dc-files") {
		const x = (S.dcRec || {}).rec;
		if (x) filesDialog(x.doctype, x.name, (fd0) => {
			x.files = fd0.files || [];
			const w = R.querySelector(".dc-files");
			if (!w) return;
			w.innerHTML = fileListHtml(x.files, false, (S.dcRec || {}).file_cats);
			w.querySelectorAll("[data-dx=open]").forEach((a2) => a2.addEventListener("click", () => { const f = x.files.find((y) => y.name === a2.dataset.f); if (f) fileOpen(f); }));
		});
	}
	else if (a === "dc-docfiles") filesDialog(el.dataset.dt, el.dataset.n);
	else if (a === "dc-gst") { const x = (S.dcRec || {}).rec; if (x) partyDialog(x.doctype === "Customer" ? "sales" : "purchase", x.name, null, () => dcDetail(x.doctype, x.name)); }
	else if (a === "dc-form") { const x = (S.dcRec || {}).rec; if (x) frameForm(x.doctype, x.name, [["Data Centre", () => dcDetail(x.doctype, x.name)]]); }
	else if (a === "dc-co-files") {
		const cn = el.dataset.c;
		filesDialog("Company", cn, (fd0) => {
			const w = R.querySelector(`.dc-cofiles[data-c="${CSS.escape(cn)}"]`);
			if (!w) return;
			w.innerHTML = fileListHtml(fd0.files || [], false, (S.dcCo || {}).file_cats);
			w.querySelectorAll("[data-dx=open]").forEach((a2) => a2.addEventListener("click", () => { const f = (fd0.files || []).find((y) => y.name === a2.dataset.f); if (f) fileOpen(f); }));
		});
	}
	else if (a === "dc-acc-save") dcAccessSave();
	else if (a === "bk-tl") bankTallyUse(el.dataset.txn, false);
	else if (a === "bk-mkpi") bankMakePi(el.dataset.txn);
	else if (a === "bk-tl-no") bankTallyUse(el.dataset.txn, true);
	else if (a === "bk-inv") {
		const t = (S.bankRows || {})[el.dataset.txn];
		if (t) bankDetOpts().then((o) => call("bank_party_docs", { txn: t.name, party_doctype: t.pdt || "", party: t.party || "" }).then((d) => bankInvoiceStep(t, d, o)));
	}
	else if (a === "bu-tpl-dl") downloadTplFormat();
	else if (a === "bu-tpl-clear") {
		frappe.confirm(__("Forget the saved statement format of this account? The next upload will be set up again."), async () => {
			await call("bank_tpl_clear", { bank_account: el.dataset.acc });
			S.bankAccounts = null;
			await bankAccounts();
			viewBankUpload(el.dataset.acc);
		});
	}
	else if (a === "baf-edit") { e.stopPropagation(); viewBankAccForm(el.dataset.acc); }
	else if (a === "baf-save") bafSave(el);
	else if (a === "baf-type") { R.querySelectorAll(".baf-type a").forEach((x) => x.classList.toggle("on", x === el)); bafName(); }
	else if (a === "baf-p") { const p = el.dataset.p, i = S.baf.on.indexOf(p); if (i >= 0) S.baf.on.splice(i, 1); else S.baf.on.push(p); bafPur(); }
	else if (a === "baf-addp") {
		const p = val("#baf-newp").replace(/,/g, " ").trim();
		if (!p) return;
		if (S.baf.purposes.indexOf(p) < 0) S.baf.purposes.push(p);
		if (S.baf.on.indexOf(p) < 0) S.baf.on.push(p);
		q("#baf-newp").value = "";
		bafPur();
	}
	else if (a === "help-drawer") { R.querySelectorAll(".m.open").forEach((x) => x.classList.remove("open")); el.blur && el.blur(); helpDrawer(el.dataset.h || S.menu); }
	else if (a === "help-close") helpClose();
	else if (a === "boq-edit") viewBoqEdit(findProject(el.dataset.p), el.dataset.stage);
	else if (a === "boq-newstage") { e.stopPropagation(); boqNewStage(el); }
	else if (a === "boq-add") { const b = S.boqEd; b.rows.push(boqBlank(b.rows.length + 1)); b.dirty = true; boqRender();
		const ins = R.querySelectorAll('input[data-f="description"]'); if (ins.length) ins[ins.length - 1].focus(); }
	else if (a === "boq-del") { const b = S.boqEd; b.rows.splice(Number(el.dataset.i), 1); b.dirty = true; boqRender(); }
	else if (a === "boq-save") boqSave(el);
	else if (a === "boq-sample") boqSample();
	else if (a === "bk-match") { el.disabled = true; bankSet({ txn: el.dataset.txn, status: "Matched", doctype: el.dataset.dt, name: el.dataset.name }).catch(() => (el.disabled = false)); }
	else if (a === "bk-other") {
		const inv = (R.querySelector(`.bk-inv[data-txn="${CSS.escape(el.dataset.txn)}"]`) || {}).value || "";
		if (!inv.trim()) { frappe.msgprint(__("Type the sales or purchase invoice number.")); return; }
		bankSet({ txn: el.dataset.txn, status: "Matched", name: inv.trim() });
	}
	else if (a === "bk-noinv") {
		const t = CSS.escape(el.dataset.txn);
		const rsn = (R.querySelector(`.bk-rsn[data-txn="${t}"]`) || {}).value || "";
		const rem = (R.querySelector(`.bk-rem[data-txn="${t}"]`) || {}).value || "";
		if (!rsn) { frappe.msgprint(__("Choose why there is no invoice.")); return; }
		if (!rem.trim()) { frappe.msgprint(__("Write a remark saying what this entry is.")); return; }
		bankSet({ txn: el.dataset.txn, status: "No Invoice", reason: rsn, remarks: rem.trim() });
	}
	else if (a === "bk-undo") bankSet({ txn: el.dataset.txn, status: "" });
	else if (a === "add-cash" || a === "add-expense") {
		const p = findProject(el.dataset.p);
		const v = (s) => (q(s) || {}).value || "";
		const args = a === "add-cash"
			? { project: p.name, date: v("#c-date"), amount: v("#c-amount"), received_by: v("#c-who"), remarks: v("#c-remarks") }
			: { project: p.name, date: v("#e-date"), amount: v("#e-amount"), category: v("#e-cat"), payment_source: v("#e-src"), party: v("#e-party"), description: v("#e-desc") };
		el.disabled = true;
		try {
			const r = await call(a === "add-cash" ? "add_cash" : "add_expense", args);
			frappe.show_alert({ message: __("Saved {0}", [r.name]), indicator: "green" });
			viewCash(p, a === "add-cash" ? "give" : "expense");
		} catch (x) { el.disabled = false; }
	}
	else if (a === "import-tally") {
		const prj = (q("#t-project") || {}).value;
		const picks = Array.from(R.querySelectorAll(".t-pick:checked")).map((x) => x.dataset.je);
		if (!picks.length) { frappe.msgprint(__("Tick the Tally payments to add.")); return; }
		if (!prj) { frappe.msgprint(__("Pick the site these payments belong to.")); return; }
		const kinds = picks.map((je) => { const s = R.querySelector(`.t-kind[data-je="${CSS.escape(je)}"]`); return s ? s.value : "Cash"; });
		el.disabled = true;
		try {
			const r = await call("import_tally", { jes: picks.join(","), kinds: kinds.join(","), projects: picks.map(() => prj).join(",") });
			frappe.show_alert({ message: __("{0} added, {1} skipped", [(r.made || []).length, r.skipped || 0]), indicator: "green" });
			viewTally();
		} catch (x) { el.disabled = false; }
	}
});

R.addEventListener("change", (e) => {
	if (S.ms && e.target.classList && (e.target.classList.contains("ms-p") || e.target.classList.contains("e-pct") || e.target.classList.contains("s-pct"))) stagePctBalance(e.target);
	if (S.ms && e.target.classList && e.target.classList.contains("b-budget")) bldBudgetBalance(e.target);
	if (S.ms && q("#o-lines")) { clearTimeout(S.dT); S.dT = setTimeout(olDraftSave, 400); }
	if (e.target.name === "o-mode2") { olRead(); olSetLump(e.target.value === "lump"); return; }
	if (/^ol-l(u|ms)$/.test(e.target.id)) { olTotals(); return; }
	if (e.target.classList.contains("fp-lock")) { const pb = e.target.closest(".fpick"); if (pb) pb.querySelector(".fp-pw").classList.toggle("hide", !e.target.checked); return; }
	if (e.target.id === "o-rcm") { rcmToggle(); return; }
	if (e.target.id === "tl-all") { R.querySelectorAll(".tl-pick").forEach((x) => (x.checked = e.target.checked)); return; }
	const id = e.target.id;
	if (id === "company") {
		S.company = e.target.value;
		try { localStorage.setItem("lite_erp_company", S.company); } catch (x) { /* ignore */ }
		S.summary = null;
		if (S.current) S.current();
	}
	else if (id === "fy") {
		fySet(e.target.value);
		S.period = "fy";
		S.from = ""; S.to = "";
		S.summary = null;
		const n = readNav();
		if (n) restoreNav(n); else if (S.current) S.current();
	}
	else if (id === "period") {
		S.period = e.target.value;
		if (S.period === "custom") { q("#pcustom").classList.remove("hide"); return; }
		if (S.current) S.current();
	}
	else if (id === "pfrom" || id === "pto") {
		S.from = (q("#pfrom") || {}).value; S.to = (q("#pto") || {}).value;
		if (S.from && S.to && S.current) S.current();
	}
	else if (id === "t-bank") { S.includeBank = e.target.checked; viewTally(); }
	else if (id === "hr-date") { if (e.target.value) viewHr(e.target.value); }
	else if (id === "hr-from" || id === "hr-to") { const f = q("#hr-from").value, t = q("#hr-to").value; if (f && t) { S.hrP = { mode: "custom", from: f, to: t, day: (S.hrP || {}).day }; viewHr(); } }
	else if (id === "hs-start") hsExample();
	else if (id === "crm-proj") viewCrm(e.target.value);
	else if (id === "o-party") { const before = (q("#o-tax") || {}).value; partyInfo(true).then(() => { const now = (q("#o-tax") || {}).value; if (now !== before) frappe.show_alert({ message: __("GST changed to {0} for this customer’s state", [now || "No GST"]), indicator: "blue" }); olMemSave(); }); }
	else if (id === "o-item" || id === "o-tax") olMemSave();
	else if (id === "pn-addr") { const a = (S.gstAddrs || [])[Number(e.target.value)]; if (a) { ["#pn-a1", "#pn-a2", "#pn-city", "#pn-pin"].forEach((s, i) => { const x = q(s); if (x) x.value = [a.address_line1, a.address_line2, a.city, a.pincode][i] || ""; }); } }
	else if (id === "crm-all") { S.crmAll = e.target.checked; viewCrm(); }
	else if (id === "mf-src") mfFill();
	else if (id === "ef-login") { const b = q("#ef-login-box"); if (b) b.classList.toggle("hide", !e.target.checked); }
	else if (id === "pw-show") ["#pw1", "#pw2"].forEach((s) => { const x = q(s); if (x) x.type = e.target.checked ? "text" : "password"; });
	else if ((id === "ef-photo" || id === "me-photo") && e.target.files && e.target.files[0]) {
		fileToJpeg(e.target.files[0], 900).then((u) => {
			if (id === "ef-photo") { S.empPhoto = u; const p = q("#ef-prev"); p.src = u; p.classList.remove("hide"); const n = q("#ef-noph"); if (n) n.classList.add("hide"); }
			else { S.meNewPhoto = u; const p = q("#me-photo-prev"); p.src = u; p.classList.remove("hide"); }
		}).catch((x) => frappe.msgprint(x.message));
	}
	else if (id === "bu-file") { if (e.target.files && e.target.files[0]) buFile(e.target.files[0]); }
	else if (id === "boq-file") { if (e.target.files && e.target.files[0]) boqFile(e.target.files[0]); e.target.value = ""; }
	else if (id === "bu-hi") { const v = Math.max(1, Number(e.target.value || 1)) - 1; S.bu.hi = v; S.bu.map = guessMap(S.bu.raw[v] || []); buRender(); }
	else if (id === "bu-pfrom") S.bu.pfrom = e.target.value;
	else if (id === "pn-cust") pnCustChange();
	else if (id === "pn-so") { if (e.target.value) { q("#pn-lead").value = ""; pnFrom("Sales Order", e.target.value); } else { S.pn.so = ""; S.pn.ms = []; pnMsRender(); } }
	else if (id === "pn-lead") { const v = e.target.value.trim(); if ((S.pn.d.leads || []).some((l) => l.n === v)) { q("#pn-so").value = ""; pnFrom("Lead", v); } }
	else if (id === "pn-bill" || id === "pn-cons") pnNewBox(id.slice(3));
	else if (id === "pn-site") pnSiteTxt();
	else if (id === "bu-pto") S.bu.pto = e.target.value;
	else if (e.target.classList.contains("bu-map")) { S.bu.map[e.target.dataset.f] = Number(e.target.value); buRender(); }
	else if (id === "bk-acc") viewBankCheck(e.target.value, S.bankShow);
	else if (id === "bk-show") viewBankCheck(S.bankAcc, e.target.value);
	else if (id === "t-all") R.querySelectorAll(".t-pick").forEach((x) => (x.checked = e.target.checked));
	else if (id === "b-all") { R.querySelectorAll(".b-pick").forEach((x) => { if (!x.closest("details")) x.checked = e.target.checked; }); boqTotal(); }
	else if (e.target.classList.contains("b-pick")) boqTotal();
});
R.addEventListener("dragover", (e) => { const d = e.target.closest && e.target.closest(".drop"); if (d) { e.preventDefault(); d.classList.add("over"); } });
R.addEventListener("dragleave", (e) => { const d = e.target.closest && e.target.closest(".drop"); if (d) d.classList.remove("over"); });
R.addEventListener("drop", (e) => {
	const d = e.target.closest && e.target.closest(".drop");
	if (!d) return;
	e.preventDefault();
	d.classList.remove("over");
	if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) buFile(e.dataTransfer.files[0]);
});
R.addEventListener("input", (e) => {
	if (S.ms && q("#o-lines")) { clearTimeout(S.dT); S.dT = setTimeout(olDraftSave, 400); }
	if (e.target.id === "ol-lq" || e.target.id === "ol-lc") { olTotals(); return; }
	if (e.target.closest && e.target.closest("#ms-bld")) { bldTotals(); }
	if (S.baf && e.target.id === "baf-name") S.baf.autoName = !e.target.value;
	if (S.pn && q("#pn-code")) {
		const id2 = e.target.id;
		if (id2 === "pn-code" || id2 === "pn-title") pnName();
		else if (id2 === "pn-gstin") pnGstin();
		else if (id2 === "pn-gpslink") pnGpsShow();
		else if (e.target.classList.contains("b-amt")) pnBudTot();
		else if (e.target.classList.contains("b-sub") || e.target.classList.contains("b-head")) {
			const tr = e.target.closest("tr"), pn = (val("#pn-code").toUpperCase() + " " + val("#pn-title")).trim();
			const sub = tr.querySelector(".b-sub").value || tr.querySelector(".b-head").value;
			tr.querySelector(".b-sub").nextElementSibling.textContent = pn ? pn + " " + sub + " - " + (S.pn.d.abbr || "") : "";
		}
	}
	if (S.baf && (e.target.id === "baf-bank" || e.target.id === "baf-last6")) { if (e.target.id === "baf-last6") e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); bafName(); }
	if (e.target.closest && e.target.closest("#ms-list") && S.ms && S.ms.edit) { emsTotals(); }
	if (e.target.closest && e.target.closest("#ld-work")) { if (e.target.classList.contains("w-area_sqft")) e.target.dataset.man = e.target.value ? "1" : "0"; leadWorkTotals(); }
	if (e.target.classList.contains("pi-q")) { const b = e.target.closest(".poi"); if (b) poInvTotals(b); return; }
	if (e.target.id === "hd-q") { hdList(); return; }
	if (e.target.id === "pn-name") { delete e.target.dataset.auto; return; }
	if (e.target.id === "pn-gstin") {
		const g = e.target.value.toUpperCase().replace(/\s/g, "");
		const st = q("#pn-st");
		if (st) st.textContent = g.length >= 2 ? (GST_STATE_NAMES[g.slice(0, 2)] || "unknown state code") : "";
		clearTimeout(S.gstT);
		if (/^[0-9]{2}[A-Z0-9]{13}$/.test(g) && g !== S.gstDone) S.gstT = setTimeout(() => gstinFetch(g), 300);
		return;
	}
	if (e.target.id === "crm-q") { clearTimeout(S.crmT); S.crmQ = e.target.value; S.crmT = setTimeout(() => viewCrm().then(() => { const x = q("#crm-q"); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }), 500); return; }
	if (e.target.id === "pe-q") { peList(); return; }
	if (e.target.classList && e.target.classList.contains("bg")) { boqInput(e.target); return; }
	if (e.target.classList.contains("b-qty") || e.target.classList.contains("b-rate")) boqTotal();
	if (e.target.classList.contains("ms-p")) msTotals();
	if (e.target.classList.contains("ol-in")) olTotals();
});

// ------------------------------------------------------------------ full-screen layout
// Lite ERP fills the screen beside the desk's own icon rail / top bar.
function deskEdges() {
	const host = R.host;
	const at = (x, y) => (document.elementsFromPoint(x, y) || []).filter((el) =>
		el !== host && !host.contains(el) && el !== document.body && el !== document.documentElement);
	let L = 0, T = 0;
	at(2, Math.round(window.innerHeight / 2)).forEach((el) => {
		const r = el.getBoundingClientRect();
		if (r.left <= 2 && r.width < 260 && r.height > window.innerHeight * 0.5) L = Math.max(L, r.right);
	});
	at(Math.round(window.innerWidth / 2), 2).forEach((el) => {
		const r = el.getBoundingClientRect();
		const pos = getComputedStyle(el).position;
		const bar = pos === "fixed" || pos === "sticky" || el.tagName === "HEADER" || el.classList.contains("navbar");
		if (bar && r.top <= 2 && r.height > 20 && r.height < 90 && r.width > window.innerWidth * 0.5) T = Math.max(T, r.bottom);
	});
	return { L: Math.round(L), T: Math.round(T) };
}

function fit() {
	const lx = q("#lx");
	if (!lx) return;
	const on = /^\/(desk|app)\/lite-erp/.test(window.location.pathname);
	if (on) {
		const e = deskEdges();
		lx.classList.add("full");
		Object.assign(lx.style, { top: e.T + "px", left: e.L + "px", right: "0px", bottom: "0px", height: "auto" });
		document.body.style.overflow = "hidden";
		// a transformed parent would break fixed positioning: fall back to a tall box
		const r = lx.getBoundingClientRect();
		if (Math.abs(r.left - e.L) > 4 || Math.abs(r.top - e.T) > 4) {
			lx.classList.remove("full");
			Object.assign(lx.style, { top: "", left: "", right: "", bottom: "" });
			lx.style.height = Math.max(480, window.innerHeight - Math.max(lx.getBoundingClientRect().top, 0) - 8) + "px";
		}
	} else {
		document.body.style.overflow = "";
	}
}
function outerChrome() {
	if (!document.getElementById("lx-outer-css")) {
		const st = document.createElement("style");
		st.id = "lx-outer-css";
		st.textContent = `body.lx-on .page-head, body.lx-on .layout-side-section { display: none !important; }
			body.lx-on .page-body, body.lx-on .container.page-body { max-width: 100% !important; width: 100% !important; padding-left: 8px !important; padding-right: 8px !important; }
			body.lx-on .layout-main-section-wrapper, body.lx-on .layout-main-section { padding: 0 !important; margin: 0 !important; }
			body.lx-on .custom-block-widget-box, body.lx-on .widget.custom-block-widget-box { padding: 0 !important; border: 0 !important; background: none !important; }
			body.lx-on .codex-editor__redactor { padding-bottom: 0 !important; }`;
		document.head.appendChild(st);
	}
	const check = () => {
		const on = /^\/(desk|app)\/lite-erp/.test(window.location.pathname);
		document.body.classList.toggle("lx-on", on);
		if (on) { setTimeout(fit, 50); setTimeout(fit, 500); } else document.body.style.overflow = "";
	};
	check();
	if (frappe.router && frappe.router.on && !window.__lx_router) { window.__lx_router = 1; frappe.router.on("change", check); }
	window.addEventListener("popstate", check);
}

// ------------------------------------------------------------------ start
outerChrome();
// follow the desk's light / dark theme
function syncTheme() { const lx = q("#lx"); if (lx) lx.classList.toggle("dark", document.documentElement.getAttribute("data-theme") === "dark"); }
syncTheme();
try { new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); } catch (e) { /* ignore */ }
window.addEventListener("resize", fit);
q("#frame").addEventListener("load", () => { try { frameHist(q("#frame").contentWindow); } catch (e) { /* ignore */ } frameStyle(); setTimeout(frameStyle, 800); setTimeout(frameCrumbs, 1200); setTimeout(frameCrumbs, 4000); setTimeout(frameAmounts, 1200); setTimeout(frameAmounts, 4000); setTimeout(frameForms, 1200); setTimeout(frameForms, 4000); });
drawMenu();
drawPhoneMenu();
call("init").then((d) => {
	S.scope = d.scope || "all";
	S.areas = d.areas || [];
	S.hideAmt = !!d.hide_amounts;
	S.amtDoctypes = d.amount_doctypes || [];
	S.me = d.me || null;
	S.dcLevel = Number(d.dc_level || 0);
	{ const dm = MENUS.find((m) => m.id === "dc");
		if (dm) dm.items = dm.items.filter((it) => !((it[0] === "dc:access" && S.scope !== "all") || (it[0] === "dc:sbi" && S.dcLevel < 3))); }
	if (!S.me) { const mi = MENUS.findIndex((m) => m.id === "me"); if (mi >= 0) MENUS.splice(mi, 1); const hi = HELP_ORDER.indexOf("me"); if (hi >= 0) HELP_ORDER.splice(hi, 1); }
	if (S.scope !== "all") {
		// limited login (HR, staff, sales…): keep only the menus this login may use
		for (let i = MENUS.length - 1; i >= 0; i--) if (S.areas.indexOf(MENUS[i].id) < 0) MENUS.splice(i, 1);
		for (let i = HELP_ORDER.length - 1; i >= 0; i--) if (S.areas.indexOf(HELP_ORDER[i]) < 0) HELP_ORDER.splice(i, 1);
		S.homeMenu = S.areas.indexOf("hr") >= 0 ? "hr" : S.me ? "me" : (MENUS[0] || { id: "me" }).id;
		S.homeKey = S.homeMenu === "hr" ? "hr-dash" : S.homeMenu === "me" ? "me" : ((MENUS[0] || { items: [["me"]] }).items[0][0]);
	}
	drawMenu();
	drawPhoneMenu();
	// on a phone, Lite ERP is only for Administrator and the owner; everyone else uses the SBI Office app
	// (punch, leave, attendance request, password and the site tools are all inside SBI Office)
	const PHONE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") || !!window.SBIApp;
	const LITE_ALL = frappe.session.user === "Administrator" || (frappe.user_roles || []).indexOf("Business Owner") >= 0;
	if (PHONE && !LITE_ALL) {
		try { sessionStorage.removeItem("sbi_lite_go"); } catch (x) { /* ignore */ }
		setTimeout(() => { window.location.replace("/sbi_office"); }, 1200);
		q("#lx").innerHTML = `<div class="lx-phonewall"><div class="pw-in"><div class="pw-ic">💻</div><h2>Lite ERP opens on a computer</h2>
			<p>On the phone, use the <b>SBI Office</b> app – punch, your month, leave, attendance requests, password and the site tools are all there.</p>
			<a class="btn pri big" href="/sbi_office">Open SBI Office</a>
			<p class="muted small">Need Lite ERP? Open erp.shiv-bharat.com on a laptop or desktop.</p></div></div>`;
		return;
	}
	if (d.must_change) { viewChangePw(true); return; }
	// around office start / end time, staff land on the punch page
	if (d.punch_window && S.me) {
		const k = "sbi_punch_auto_" + frappe.datetime.get_today() + "_" + d.punch_window;
		let seen = "";
		try { seen = sessionStorage.getItem(k) || sessionStorage.getItem("sbi_lite_go") || ""; } catch (x) { /* ignore */ }
		if (!seen) {
			try { sessionStorage.setItem(k, "1"); } catch (x) { /* ignore */ }
			window.location.href = "/sbi_office";
			return;
		}
	}
	S.companies = d.companies || [];
	S.projects = d.projects || [];
	const logo = (frappe.boot && frappe.boot.app_logo_url) || d.logo || "";
	const img = q("#lx-logo");
	if (logo && img) { img.onerror = () => img.classList.add("hide"); img.src = logo; img.classList.remove("hide"); }
	let saved = "";
	try { saved = localStorage.getItem("lite_erp_company") || ""; } catch (x) { /* ignore */ }
	const def = (saved && S.companies.indexOf(saved) >= 0 && saved) || frappe.defaults.get_user_default("Company") || d.default_company || S.companies[0] || "";
	q("#company").innerHTML = S.companies.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
	// financial year: the current one by default; a year chosen in this browser tab stays until the tab is closed
	S.fys = d.fys || [];
	let fyPick = "";
	try { fyPick = sessionStorage.getItem("sbi_lite_fy") || ""; } catch (x) { /* ignore */ }
	if (!S.fys.some((f) => f.name === fyPick)) fyPick = d.current_fy || (S.fys[0] || {}).name || "";
	S.curFy = d.current_fy || "";
	fySet(fyPick);
	S.company = def;
	if (def) q("#company").value = def;
	// opened from SBI Office ("Apply leave", "Attendance request"): go straight to that screen
	let goKey = "";
	try { goKey = sessionStorage.getItem("sbi_lite_go") || ""; sessionStorage.removeItem("sbi_lite_go"); } catch (x) { /* ignore */ }
	const goMenu = goKey ? MENUS.find((m) => m.items.some((it) => it[0] === goKey)) : null;
	const lastNav = readNav();
	try { if (!(history.state && history.state.lx)) history.replaceState(Object.assign({}, history.state || {}, { lx: lastNav || { v: "go", key: "home", menu: "home" } }), "", window.location.href); } catch (x) { /* ignore */ }
	if (goMenu) go(goKey, goMenu.id);
	else if (lastNav) restoreNav(lastNav);
	else go("home", "home");
	setTimeout(fit, 60);
	setTimeout(fit, 600);
	setTimeout(fit, 1500);
	// warm up the form area so the first invoice opens quickly
	setTimeout(() => { if (!q("#frame").getAttribute("src")) q("#frame").setAttribute("src", BASE + (S.scope === "all" ? "/sales-invoice" : "/employee")); }, 2500);
});
