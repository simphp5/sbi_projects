# Copyright (c) 2026, Velmaska and contributors
"""Tally -> ERPNext.

Stage "status":         which companies Tally has open and whether anything changed.
Stage "masters":        groups + ledgers (+ stock items) -> link or create Account /
                        Customer / Supplier / Item.
Stage "import_vouchers": Day Book month by month -> one Journal Entry per Tally
                        voucher. Edits re-post (cancel + amend), deletions cancel.
Stage "opening":        ledger opening balances -> one DRAFT opening Journal Entry.
"""

import re

import frappe
from frappe.utils import add_days, add_months, cint, flt, get_first_day, get_last_day, getdate, nowdate

from sbi_projects.tally import tallyxml as tx
from sbi_projects.tally.invoices import invoice_plan, make_invoice, remove_doc as _remove_doc
from sbi_projects.tally.common import imports_on, master_key, settings, set_settings, short, write_log
from sbi_projects.tally import costcentres as ccmod
from sbi_projects.tally import orders as ordmod

VOUCHER_DOCTYPES = ("Journal Entry", "Sales Invoice", "Purchase Invoice")
PARTY_GROUPS = {"sundry debtors": "Customer", "sundry creditors": "Supplier"}
ACCOUNT_TYPE_BY_GROUP = {
	"bank accounts": "Bank", "bank od a/c": "Bank", "bank occ a/c": "Bank",
	"cash-in-hand": "Cash", "duties & taxes": "Tax",
}
SKIP_GROUPS = {"stock-in-hand"}

# Tally primary group -> candidate ERPNext group account names (first match wins)
DEFAULT_GROUP_MAP = [
	("Bank Accounts", ["Bank Accounts"]),
	("Bank OD A/c", ["Bank Overdraft Account", "Loans (Liabilities)"]),
	("Cash-in-Hand", ["Cash In Hand"]),
	("Duties & Taxes", ["Duties and Taxes"]),
	("Sundry Debtors", ["Accounts Receivable"]),
	("Sundry Creditors", ["Accounts Payable"]),
	("Sales Accounts", ["Direct Income", "Income"]),
	("Purchase Accounts", ["Stock Expenses", "Direct Expenses"]),
	("Direct Incomes", ["Direct Income"]),
	("Indirect Incomes", ["Indirect Income"]),
	("Direct Expenses", ["Direct Expenses"]),
	("Indirect Expenses", ["Indirect Expenses"]),
	("Fixed Assets", ["Fixed Assets"]),
	("Current Assets", ["Current Assets"]),
	("Loans & Advances (Asset)", ["Loans and Advances (Assets)", "Current Assets"]),
	("Deposits (Asset)", ["Securities and Deposits", "Current Assets"]),
	("Investments", ["Investments"]),
	("Misc. Expenses (ASSET)", ["Current Assets"]),
	("Current Liabilities", ["Current Liabilities"]),
	("Provisions", ["Current Liabilities"]),
	("Loans (Liability)", ["Loans (Liabilities)"]),
	("Secured Loans", ["Secured Loans", "Loans (Liabilities)"]),
	("Unsecured Loans", ["Unsecured Loans", "Loans (Liabilities)"]),
	("Capital Account", ["Capital Account", "Capital Stock", "Equity"]),
	("Reserves & Surplus", ["Reserves and Surplus", "Retained Earnings", "Equity"]),
	("Branch / Divisions", ["Current Liabilities"]),
	("Suspense A/c", ["Temporary Accounts", "Current Liabilities"]),
]


# ================================================================ status
def status_jobs(s):
	return [{"id": "status", "xml": tx.status_request()}], False


def process_status(results):
	"""One answer lists every company open in Tally; mark each configured Tally company ready or not."""
	from sbi_projects.tally.common import contexts
	ctxs = contexts()
	res = results[0] if results else {"error": "No answer from agent"}

	def mark(c, **values):
		frappe.flags.tally_ctx = c
		try:
			set_settings(**values)
		finally:
			frappe.flags.tally_ctx = None

	if res.get("error"):
		for c in ctxs:
			mark(c, tally_reachable=0)
		set_settings(tally_reachable=0, last_agent_error=short("Cannot reach TallyPrime: " + res["error"], 500))
		return
	try:
		companies = tx.parse_companies(res.get("response") or "")
	except ValueError as e:
		set_settings(tally_reachable=0, last_agent_error=short(str(e), 500))
		return
	names = [c["name"] for c in companies]
	set_settings(tally_companies="\n".join(names) or "(none)")
	problems, ready = [], 0
	for c in ctxs:
		match = next((x for x in companies if x["name"].strip().lower() == (c.tally_company or "").strip().lower()), None)
		if not match:
			msg = "Company '" + (c.tally_company or "") + "' is not open in TallyPrime"
			problems.append(msg)
			mark(c, tally_reachable=0, last_agent_error=msg)
			continue
		ready += 1
		mark(c, tally_reachable=1, last_agent_error="",
			current_alt_mst_id=match["alt_mst_id"], current_alt_vch_id=match["alt_vch_id"])
	if problems:
		problems.append("Open companies: " + (", ".join(names) or "none"))
	set_settings(tally_reachable=1 if ready else 0, last_agent_error=short(". ".join(problems), 500))


# ================================================================ lookups
def _squash(name):
	return re.sub(r"[^a-z0-9]", "", (name or "").lower())


class LedgerIndex:
	"""Tally ledger name -> ERPNext master, built once per run."""

	def __init__(self, company):
		self.company = company
		self.exact, self.loose, self.squashed = {}, {}, {}
		for dt, field in (("Customer", "customer_name"), ("Supplier", "supplier_name")):
			alias = frappe.get_meta(dt).has_field("tally_aliases")
			for r in frappe.get_all(dt, fields=["name", field, "tally_ledger_name"] + (["tally_aliases"] if alias else []),
					limit_page_length=0):
				self._add(r.tally_ledger_name, r.get(field), r.name, (dt, r.name))
				# other names this party has in Tally (copies merged into it): they always win over a guess
				for other in (r.get("tally_aliases") or "").splitlines():
					if other.strip():
						self.exact[other.strip().lower()] = (dt, r.name)
		for r in frappe.get_all("Account", filters={"company": company, "is_group": 0},
				fields=["name", "account_name", "tally_ledger_name"], limit_page_length=0):
			self._add(r.tally_ledger_name, r.account_name, None, ("Account", r.name))

	def _add(self, tally_name, display, docname, target):
		if tally_name:
			self.exact.setdefault(tally_name.strip().lower(), target)
		for n in (display, docname):
			if n:
				self.loose.setdefault(n.strip().lower(), target)
		# last resort: letters and digits only, so "CITY UNION BANK -CA" finds "City Union Bank - CA"
		for n in (tally_name, display, docname):
			key = _squash(n)
			if key:
				self.squashed.setdefault(key, set()).add(target)

	def find(self, ledger):
		key = (ledger or "").strip().lower()
		hit = self.exact.get(key) or self.loose.get(key)
		if hit:
			return hit
		near = self.squashed.get(_squash(ledger)) or set()
		return next(iter(near)) if len(near) == 1 else None  # two candidates: don't guess

	def add(self, ledger, target):
		self.exact[(ledger or "").strip().lower()] = target


def _group_account_map(s):
	return {(r.tally_group or "").strip().lower(): r.erpnext_account for r in s.group_map if r.erpnext_account}


def default_group_rows(company):
	rows = []
	for tally_group, candidates in DEFAULT_GROUP_MAP:
		for cand in candidates:
			acc = frappe.db.get_value("Account", {"company": company, "account_name": cand, "is_group": 1}, "name")
			if acc:
				rows.append({"tally_group": tally_group, "erpnext_account": acc})
				break
	return rows


# ================================================================ masters
def masters_jobs(s):
	unchanged = cint(s.current_alt_mst_id) and cint(s.current_alt_mst_id) == cint(s.last_alt_mst_id)
	cc_needed = ccmod.enabled(s) and imports_on(s) and not ccmod.cost_centres_read(s)
	if unchanged and not cc_needed:
		return [], False
	jobs = []
	if not unchanged:
		jobs += [
			{"id": "groups", "xml": tx.groups_request(s.tally_company)},
			{"id": "ledgers", "xml": tx.ledgers_request(s.tally_company)},
		]
		if cint(s.import_stock_items) and imports_on(s):
			jobs.append({"id": "items", "xml": tx.stock_items_request(s.tally_company)})
	if ccmod.enabled(s) and imports_on(s):
		jobs.append({"id": "costcentres", "xml": tx.cost_centres_request(s.tally_company)})
	return jobs, False


def _sync_cost_centres(s, by_id):
	cc = by_id.get("costcentres")
	if not cc:
		return
	if cc.get("error"):
		set_settings(last_agent_error=short("Reading Tally cost centres failed: " + cc["error"], 500))
		return
	ccmod.sync_cost_centres(s, tx.parse_cost_centres(cc["response"]))


def process_masters(results):
	s = settings()
	by_id = {r["id"]: r for r in results}
	if "ledgers" not in by_id:  # only the cost centre list was asked for this round
		_sync_cost_centres(s, by_id)
		return
	for rid in ("groups", "ledgers"):
		if by_id.get(rid, {}).get("error"):
			set_settings(last_agent_error=short("Reading Tally " + rid + " failed: " + by_id[rid]["error"], 500))
			return
	groups = tx.parse_groups(by_id["groups"]["response"])
	ledgers = tx.parse_ledgers(by_id["ledgers"]["response"])
	index = LedgerIndex(s.company)
	group_map = _group_account_map(s)
	# done = this company already has the account, or the (shared) customer / supplier exists
	# guid -> (doctype, name, tally_ledger_name) of records already linked to a Tally ledger
	known = {}
	for r in frappe.get_all("Account", filters={"company": s.company, "tally_guid": ["is", "set"]},
			fields=["name", "tally_guid", "tally_ledger_name"], limit_page_length=0):
		known[r.tally_guid] = ("Account", r.name, r.tally_ledger_name)
	for dt in ("Customer", "Supplier"):
		for r in frappe.get_all(dt, filters={"tally_guid": ["is", "set"]},
				fields=["name", "tally_guid", "tally_ledger_name"], limit_page_length=0):
			known.setdefault(r.tally_guid, (dt, r.name, r.tally_ledger_name))
	done_guids = set(known)

	hsn_by_guid = {}
	if frappe.get_meta("Account").has_field("tally_hsn"):
		hsn_by_guid = {r.tally_guid: r for r in frappe.get_all("Account", filters={"company": s.company,
			"tally_guid": ["is", "set"]}, fields=["name", "tally_guid", "tally_hsn"], limit_page_length=0)}

	for i, led in enumerate(ledgers):
		if led["guid"] and led["guid"] in done_guids:
			# renamed in Tally: vouchers now carry the new name, so remember it (the ERPNext
			# account name is kept, so older years that still use the old name match too)
			dt, docname, tally_name = known[led["guid"]]
			if led["name"] and (tally_name or "").strip() != led["name"].strip():
				frappe.db.set_value(dt, docname, "tally_ledger_name", led["name"].strip(), update_modified=False)
			acc = hsn_by_guid.get(led["guid"])
			if acc and led.get("hsn") and acc.tally_hsn != led["hsn"]:
				frappe.db.set_value("Account", acc.name, "tally_hsn", led["hsn"], update_modified=False)
			continue
		# full path, e.g. [site creditors, sundry creditors, current liabilities]: Sundry Debtors /
		# Creditors, Bank Accounts, Duties & Taxes etc. are sub-groups in Tally, not primary groups
		chain = [g.strip().lower() for g in tx.group_chain(groups, led["parent"])] if led["parent"] else []
		if not chain or any(g in SKIP_GROUPS for g in chain):
			continue
		frappe.db.savepoint("tally_ledger")
		try:
			_sync_ledger(s, led, chain, groups, group_map, index)
		except Exception as e:
			frappe.db.rollback(save_point="tally_ledger")
			write_log("T|L|" + (led["guid"] or led["name"]), "Import", "Ledger", "Failed",
				tally_name=led["name"], tally_guid=led["guid"], message=short(_err(e), 1000))
		if i % 50 == 49:
			frappe.db.commit()

	items = by_id.get("items")
	if items and not items.get("error") and cint(s.import_stock_items) and imports_on(s):
		_sync_items(s, tx.parse_stock_items(items["response"]))

	_sync_cost_centres(s, by_id)
	set_settings(last_alt_mst_id=cint(s.current_alt_mst_id))


def _sync_ledger(s, led, chain, groups, group_map, index):
	name = led["name"]
	party_type = next((PARTY_GROUPS[g] for g in chain if g in PARTY_GROUPS), None)
	account_type = next((ACCOUNT_TYPE_BY_GROUP[g] for g in chain if g in ACCOUNT_TYPE_BY_GROUP), "")
	target = index.find(name)
	if target and (party_type is None) == (target[0] == "Account"):
		doctype, docname = target
		if _is_alias(doctype, docname, name):
			# a second Tally ledger for a party whose copies were merged: keep the party's own Tally name
			return
		_set_tally_fields(doctype, docname, name, led["guid"])
		if doctype == "Account" and led.get("hsn"):
			frappe.db.set_value("Account", docname, "tally_hsn", led["hsn"], update_modified=False)
		key = master_key(doctype, docname)
		if frappe.db.get_value("Tally Sync Log", {"log_key": key}, "status") in ("Success", "Linked"):
			# created in Tally by an earlier export - keep that history, just remember the GUID
			frappe.db.set_value("Tally Sync Log", {"log_key": key}, "tally_guid", led["guid"], update_modified=False)
			return
		write_log(master_key(doctype, docname), "Import", "Party" if party_type else "Ledger", "Linked",
			doctype, docname, name, led["guid"], message="Matched an existing ERPNext record by name")
		return
	if not cint(s.import_masters) or not imports_on(s):
		return

	if party_type:
		doc = _new_party(s, party_type, name, led)
	else:
		parent = None
		for g in tx.group_chain(groups, led["parent"]):
			parent = group_map.get(g.strip().lower())
			if parent:
				break
		if not parent:
			raise frappe.ValidationError(
				"Tally group '" + led["parent"] + "' (path: " + " > ".join(chain) + ") has no row in Tally Settings > Group Map")
		doc = frappe.get_doc({
			"doctype": "Account", "account_name": name, "parent_account": parent, "company": s.company,
			"tally_hsn": led.get("hsn") or None,
			"is_group": 0, "account_type": account_type,
			"tally_ledger_name": name, "tally_guid": led["guid"],
		})
		doc.flags.ignore_permissions = True
		doc.insert()
	index.add(name, (doc.doctype, doc.name))
	write_log(master_key(doc.doctype, doc.name), "Import", "Party" if party_type else "Ledger", "Success",
		doc.doctype, doc.name, name, led["guid"], amount=None, message="Created from Tally")


def _leaf(doctype, value, parent_field):
	"""A record can't sit in a group node (e.g. 'All Customer Groups'): use its first non-group child."""
	if value and frappe.db.exists(doctype, value) and not frappe.db.get_value(doctype, value, "is_group"):
		return value
	bounds = frappe.db.get_value(doctype, value, ["lft", "rgt"], as_dict=True) if value else None
	filters = {"is_group": 0}
	if bounds:
		filters.update({"lft": [">", bounds.lft], "rgt": ["<", bounds.rgt]})
	return frappe.db.get_value(doctype, filters, "name", order_by="lft asc") or value


def _new_party(s, party_type, name, led):
	if party_type == "Customer":
		doc = frappe.get_doc({
			"doctype": "Customer", "customer_name": name, "customer_type": "Company",
			"customer_group": _leaf("Customer Group", s.default_customer_group
				or frappe.db.get_single_value("Selling Settings", "customer_group") or "All Customer Groups",
				"parent_customer_group"),
			"territory": s.default_territory or frappe.db.get_single_value("Selling Settings", "territory")
				or "All Territories",
		})
	else:
		doc = frappe.get_doc({
			"doctype": "Supplier", "supplier_name": name, "supplier_type": "Company",
			"supplier_group": _leaf("Supplier Group", s.default_supplier_group
				or frappe.db.get_single_value("Buying Settings", "supplier_group") or "All Supplier Groups",
				"parent_supplier_group"),
		})
	doc.tally_ledger_name = name
	doc.tally_guid = led["guid"]
	if led.get("gstin") and doc.meta.has_field("gstin"):
		doc.gstin = led["gstin"]
	doc.flags.ignore_permissions = True
	try:
		doc.insert()
	except Exception:
		if not doc.get("gstin"):
			raise
		frappe.db.rollback(save_point="tally_ledger")
		frappe.db.savepoint("tally_ledger")
		doc = frappe.get_doc(doc.as_dict())  # retry without a GSTIN Tally may hold in another format
		doc.name = None
		doc.gstin = None
		doc.flags.ignore_permissions = True
		doc.insert()
	return doc


def _is_alias(doctype, docname, ledger):
	if doctype not in ("Customer", "Supplier") or not frappe.get_meta(doctype).has_field("tally_aliases"):
		return False
	names = (frappe.db.get_value(doctype, docname, "tally_aliases") or "").lower().splitlines()
	return (ledger or "").strip().lower() in [n.strip() for n in names if n.strip()]


def _set_tally_fields(doctype, docname, ledger, guid):
	values = {"tally_ledger_name": ledger}
	if guid:
		values["tally_guid"] = guid
	frappe.db.set_value(doctype, docname, values, update_modified=False)


def _sync_items(s, items):
	done = set(frappe.get_all("Tally Sync Log",
		filters={"record_type": "Stock Item", "status": ["in", ["Success", "Linked"]], "tally_guid": ["is", "set"]},
		pluck="tally_guid"))
	has_hsn = frappe.get_meta("Item").has_field("gst_hsn_code")
	for i, it in enumerate(items):
		if it["guid"] and it["guid"] in done:
			continue
		frappe.db.savepoint("tally_item")
		try:
			existing = (it["guid"] and frappe.db.get_value("Item", {"tally_guid": it["guid"]}, "name")) or \
				frappe.db.get_value("Item", {"item_code": it["name"][:140]}, "name")
			if existing:
				_set_tally_fields("Item", existing, it["name"], it["guid"])
				write_log(master_key("Item", existing), "Import", "Stock Item", "Linked", "Item", existing,
					it["name"], it["guid"], message="Matched an existing Item by code")
				continue
			if not cint(s.import_masters) or not imports_on(s):
				continue
			doc = frappe.get_doc({
				"doctype": "Item", "item_code": it["name"][:140], "item_name": it["name"][:140],
				"item_group": _item_group(s, it["parent"]), "stock_uom": _uom(it["uom"]),
				"is_stock_item": 1, "include_item_in_manufacturing": 0,
				"tally_ledger_name": it["name"], "tally_guid": it["guid"],
			})
			if has_hsn and it["hsn"] and frappe.db.exists("GST HSN Code", it["hsn"]):
				doc.gst_hsn_code = it["hsn"]
			doc.flags.ignore_permissions = True
			doc.insert()
			write_log(master_key("Item", doc.name), "Import", "Stock Item", "Success", "Item", doc.name,
				it["name"], it["guid"], message="Created from Tally")
		except Exception as e:
			frappe.db.rollback(save_point="tally_item")
			write_log("T|I|" + (it["guid"] or it["name"]), "Import", "Stock Item", "Failed",
				tally_name=it["name"], tally_guid=it["guid"], message=short(_err(e), 1000))
		if i % 50 == 49:
			frappe.db.commit()


def _item_group(s, tally_group):
	if tally_group:
		if frappe.db.exists("Item Group", tally_group):
			return tally_group
		doc = frappe.get_doc({"doctype": "Item Group", "item_group_name": tally_group,
			"parent_item_group": s.default_item_group or "All Item Groups", "is_group": 0})
		doc.flags.ignore_permissions = True
		doc.insert()
		return doc.name
	return s.default_item_group or "All Item Groups"


def _uom(uom):
	uom = (uom or "").strip() or "Nos"
	if not frappe.db.exists("UOM", uom):
		doc = frappe.get_doc({"doctype": "UOM", "uom_name": uom})
		doc.flags.ignore_permissions = True
		doc.insert()
	return uom


# ================================================================ vouchers
def voucher_months(s):
	start = getdate(s.start_date)
	end = getdate(add_days(nowdate(), 31))
	months, cur = [], get_first_day(start)
	while cur <= end:
		months.append((max(cur, start), min(get_last_day(cur), end)))
		cur = add_months(cur, 1)
	return months


# One month per request round: a whole year (or several, when old years are imported) in one
# answer is too big to post to ERPNext (HTTP 413). The months already done in this pass are kept
# in the cache, so each round asks Tally for the next month only.
VCH_MONTHS_PER_ROUND = 1


def _vch_done_key(s):
	return "tally_vch_pass|" + str(s.get("rowkey") or "_") + "|" + str(s.start_date)


def _vch_pass(s):
	"""{"alt": AltVchId when the pass started, "done": [month starts already read]}"""
	return frappe.cache().get_value(_vch_done_key(s)) or {}


def _vch_done(s):
	return set(_vch_pass(s).get("done") or [])


def import_vouchers_jobs(s):
	if not cint(s.import_vouchers) or not imports_on(s):
		return [], False
	if cint(s.current_alt_vch_id) and cint(s.current_alt_vch_id) == cint(s.last_alt_vch_id):
		return [], False
	months = voucher_months(s)
	done = _vch_done(s)
	pending = [m for m in months if str(m[0]) not in done]
	if not pending:  # a pass that ended with an error: start it again
		frappe.cache().delete_value(_vch_done_key(s))
		pending = months
	jobs = []
	for frm, to in pending[:VCH_MONTHS_PER_ROUND]:
		jobs.append({"id": "dbk|" + str(frm) + "|" + str(to), "xml": tx.daybook_request(s.tally_company, frm, to)})
	return jobs, len(pending) > VCH_MONTHS_PER_ROUND


def process_import_vouchers(results):
	s = settings()
	complete = all(not r.get("error") for r in results)
	vouchers, range_end, checked_months, ignored, ok_months = [], None, [], 0, []
	for r in results:
		_, frm, to = r["id"].split("|")
		range_end = max(range_end or to, to)
		if r.get("error"):
			continue
		try:
			month = tx.parse_vouchers(r["response"])
		except ValueError as e:
			complete = False
			set_settings(last_agent_error=short("Day Book " + frm + " to " + to + ": " + str(e), 500))
			continue
		ok_months.append(frm)
		# Tally's reply also holds an empty entry with no date: that is not a voucher at all
		dated = [v for v in month if v["date"]]
		in_range = [v for v in dated if frm <= v["date"] <= to]
		ignored += len(dated) - len(in_range)
		vouchers += in_range
		if in_range:
			# an empty month is never trusted as "everything was deleted"
			checked_months.append((frm, to))

	if ignored and not vouchers:
		complete = False
		set_settings(last_agent_error=short("Tally returned vouchers outside the requested dates (" + str(ignored) +
			" ignored). Its Day Book period may be fixed - check TallyPrime, then Re-check Tally Vouchers.", 500))

	# the same voucher must be handled once per run, latest version wins
	latest = {}
	for v in vouchers:
		if v["guid"] and (v["guid"] not in latest or v["alter_id"] >= latest[v["guid"]]["alter_id"]):
			latest[v["guid"]] = v
	vouchers = sorted(latest.values(), key=lambda v: (v["date"] or "", v["number"]))

	exported = {(n or "").strip().lower() for n in frappe.get_all("Tally Sync Log",
		filters={"direction": "Export", "record_type": "Voucher"}, pluck="tally_name")}
	# Entries already made from THIS Tally company. Tally voucher GUIDs are the company's GUID + a running
	# number, so a company split off from another (new financial year) repeats the old company's GUIDs:
	# matching across Tally companies would take an old year's entry for this year's voucher.
	live = {}
	for dt in VOUCHER_DOCTYPES:
		meta = frappe.get_meta(dt)
		if not meta.has_field("tally_guid"):
			continue
		fields = ["name", "tally_guid", "tally_alter_id", "docstatus", "posting_date"]
		if meta.has_field("tally_company"):
			fields.append("tally_company")
		for r in frappe.get_all(dt, filters={"tally_guid": ["is", "set"], "docstatus": ["<", 2], "company": s.company},
				fields=fields, limit_page_length=0):
			if not _same_tally_company(s, r.get("tally_company")):
				continue
			r.doctype = dt
			live[r.tally_guid] = r
	kept_as_je = set(frappe.get_all("Tally Sync Log", filters={"direction": "Import", "record_type": "Voucher",
		"message": ["like", "Kept as Journal Entry%"], "tally_company": s.tally_company}, pluck="tally_guid"))
	index = LedgerIndex(s.company)
	s.pindex = ccmod.ProjectIndex(s.company) if ccmod.enabled(s) else None
	match_until = getdate(s.match_until) if s.get("match_until") else None
	start = getdate(s.start_date)
	seen = set()
	dup_check = cint(s.duplicate_check)
	force = {g.strip() for g in (s.force_import_guids or "").split() if g.strip()}
	skipped_logs = {r.tally_guid: r for r in frappe.get_all("Tally Sync Log",
		filters={"direction": "Import", "record_type": "Voucher", "status": "Skipped", "tally_company": s.tally_company},
		fields=["tally_guid", "reference_doctype", "reference_name"], limit_page_length=0) if r.tally_guid}
	claimed = {(r.reference_doctype, r.reference_name) for r in skipped_logs.values() if r.reference_name}
	forced_done = set()

	for i, v in enumerate(vouchers):
		if not v["guid"] or not v["date"] or getdate(v["date"]) < start:
			continue
		seen.add(v["guid"])
		if v["optional"] or _is_ours(v, exported):
			continue
		je = live.get(v["guid"])
		key = "V|I|" + (s.get("key_prefix") or "") + v["guid"]
		label = (v["vtype"] + " " + v["number"]).strip()
		frappe.db.savepoint("tally_vch")
		try:
			if match_until and getdate(v["date"]) <= match_until and not je and v["guid"] not in force:
				# already in ERPNext from the Tally company this one was split from: take it over, never make a new one
				je = _take_over(s, v, label, key)
				if not je:
					continue
				live[v["guid"]] = je
			if v["cancelled"] or v["deleted"]:
				if je:
					_remove_doc(je.doctype, je.name)
					write_log(key, "Import", "Voucher", "Deleted", je.doctype, je.name, label, v["guid"],
						v["date"], _amount(v), "Cancelled in Tally - " + je.doctype + " cancelled")
				continue
			plan = invoice_plan(s, v, index)
			unchanged = je and cint(je.tally_alter_id) == v["alter_id"]
			if unchanged and (not plan or je.doctype != "Journal Entry" or v["guid"] in kept_as_je):
				note = _refresh_existing(s, v, index, je)
				if note:
					write_log(key, "Import", "Voucher", "Success", je.doctype, je.name, label, v["guid"], v["date"],
						_amount(v), note)
				continue
			if not je and dup_check and v["guid"] not in force:
				prev = skipped_logs.get(v["guid"])
				if prev and prev.reference_name and frappe.db.get_value(prev.reference_doctype, prev.reference_name, "docstatus") == 1:
					continue  # already judged a duplicate and the ERPNext document is still there
				match = find_duplicate(s, v, index, claimed)
				if match:
					claimed.add(match)
					write_log(key, "Import", "Voucher", "Skipped", match[0], match[1], label, v["guid"], v["date"],
						_amount(v), "Already in ERPNext as " + match[0] + " " + match[1] +
						" - not imported. Use 'Import Anyway' on this log if that is wrong.")
					continue

			new_dt, new, note = None, None, ""
			if plan:
				frappe.db.savepoint("tally_inv")
				try:
					if je:
						_remove_doc(je.doctype, je.name)
					new_dt, new = plan[0], make_invoice(s, v, plan)
					note = "Draft " + plan[0] + " - check and submit" + (" (replaces " + je.name + ")" if je else "")
					note += _order_note(s, new_dt, new)
				except Exception as e:
					frappe.db.rollback(save_point="tally_inv")
					reason = short(_err(e), 600)
					if unchanged:
						# the Journal Entry already in ERPNext stays; don't retry until Tally changes it
						write_log(key, "Import", "Voucher", "Success", je.doctype, je.name, label, v["guid"], v["date"],
							_amount(v), "Kept as Journal Entry - " + plan[0] + " not possible: " + reason)
						continue
					note = "Imported as Journal Entry - " + plan[0] + " not possible: " + reason
					new_dt = None
			if not new_dt:
				amend_je = je.name if je and je.doctype == "Journal Entry" else None
				if je and je.doctype != "Journal Entry":
					_remove_doc(je.doctype, je.name)
				new_dt, new = "Journal Entry", _make_je(s, v, index, amend=amend_je)
				if not note and je:
					note = "Updated in Tally - re-posted as " + new
			live[v["guid"]] = frappe._dict(name=new, doctype=new_dt, tally_guid=v["guid"], tally_alter_id=v["alter_id"],
				docstatus=0 if new_dt != "Journal Entry" else 1, posting_date=v["date"])
			if v["guid"] in force:
				forced_done.add(v["guid"])
			write_log(key, "Import", "Voucher", "Success", new_dt, new, label, v["guid"], v["date"], _amount(v), note)
		except Exception as e:
			frappe.db.rollback(save_point="tally_vch")
			write_log(key, "Import", "Voucher", "Failed", je.doctype if je else "Journal Entry", je.name if je else None, label,
				v["guid"], v["date"], _amount(v), short(_err(e), 1500))
		if i % 25 == 24:
			frappe.db.commit()

	if complete and range_end:
		gone = [(guid, je) for guid, je in live.items() if guid not in seen and
			any(frm <= str(je.posting_date) <= to for frm, to in checked_months)]
		in_range = [je for je in live.values() if start <= getdate(je.posting_date) <= getdate(range_end)]
		if len(gone) > 5 and len(gone) > 0.2 * len(in_range):
			# guard against a partial Day Book (Tally filter, educational mode, etc.)
			set_settings(last_agent_error=short(str(len(gone)) + " imported Tally vouchers look deleted in Tally. "
				"Not cancelling them automatically - check Tally, then use Re-check Tally Vouchers.", 500))
			gone = []
		for guid, je in gone:
			frappe.db.savepoint("tally_vch")
			try:
				_remove_doc(je.doctype, je.name)
				write_log("V|I|" + (s.get("key_prefix") or "") + guid, "Import", "Voucher", "Deleted", je.doctype, je.name,
					message="Deleted in Tally - " + je.doctype + " cancelled")
			except Exception as e:
				frappe.db.rollback(save_point="tally_vch")
				write_log("V|I|" + (s.get("key_prefix") or "") + guid, "Import", "Voucher", "Failed", je.doctype, je.name,
					message="Deleted in Tally, but cancelling in ERPNext failed: " + short(_err(e), 900))

	if forced_done:
		set_settings(force_import_guids="\n".join(sorted(force - forced_done)))
	state = _vch_pass(s)
	started_at = cint(state.get("alt")) or cint(s.current_alt_vch_id)
	done = set(state.get("done") or []) | set(ok_months)
	if complete and not [m for m in voucher_months(s) if str(m[0]) not in done]:
		frappe.cache().delete_value(_vch_done_key(s))
		# vouchers changed in Tally during the pass (AltVchId moved on) trigger another pass
		set_settings(last_alt_vch_id=started_at)
	else:
		frappe.cache().set_value(_vch_done_key(s), {"alt": started_at, "done": sorted(done)}, expires_in_sec=2 * 86400)


# ---------------------------------------------------------------- duplicate check
# (doctype, party_type, party field, amount field, reference fields)
DUP_SPECS = {
	"Customer": [("Sales Invoice", None, "customer", "base_grand_total", ["po_no"]),
		("Payment Entry", "Customer", "party", "base_paid_amount", ["reference_no"])],
	"Supplier": [("Purchase Invoice", None, "supplier", "base_grand_total", ["bill_no"]),
		("Payment Entry", "Supplier", "party", "base_paid_amount", ["reference_no"])],
}


def find_duplicate(s, v, index, claimed):
	"""An ERPNext document (entered directly in ERPNext) that is the same transaction as this
	Tally voucher -> (doctype, name), else None."""
	days = cint(s.duplicate_days)
	d = getdate(v["date"])
	window = [add_days(d, -days), add_days(d, days)]
	refs = {x.strip().lower() for x in (v["number"], v["reference"]) if x and x.strip()}
	resolved = [(l, index.find(l["ledger"])) for l in v["lines"]]
	parties = [(t, abs(l["net"])) for l, t in resolved if t and t[0] in DUP_SPECS]

	if parties:
		(party_type, party), amount = parties[0]
		best = None
		for dt, pt, field, amt_field, ref_fields in DUP_SPECS[party_type]:
			filters = {field: party, "docstatus": 1, "company": s.company, "posting_date": ["between", window]}
			if pt:
				filters["party_type"] = pt
			if frappe.get_meta(dt).has_field("tally_guid"):
				filters["tally_guid"] = ["is", "not set"]
			rows = frappe.get_all(dt, filters=filters, fields=["name", amt_field + " as amt"] + ref_fields,
				limit_page_length=200)
			for r in rows:
				if (dt, r.name) in claimed or abs(abs(flt(r.amt)) - amount) > 1:
					continue
				keys = {str(r.get(f) or "").strip().lower() for f in ["name"] + ref_fields} - {""}
				if refs & keys:
					return (dt, r.name)  # same amount and same bill / reference number
				best = best or (dt, r.name)
		return best

	# no party: same date, same total, exactly the same accounts
	if any(t is None for _, t in resolved):
		return None
	accounts = {t[1] for _, t in resolved}
	amount = _amount(v)
	for je in frappe.get_all("Journal Entry", filters={"company": s.company, "docstatus": 1,
			"posting_date": ["between", window], "tally_guid": ["is", "not set"],
			"total_debit": ["between", [amount - 1, amount + 1]]}, pluck="name", limit_page_length=200):
		if ("Journal Entry", je) in claimed:
			continue
		je_accounts = set(frappe.get_all("Journal Entry Account", filters={"parent": je}, pluck="account"))
		if je_accounts == accounts:
			return ("Journal Entry", je)
	return None


def _is_ours(v, exported):
	if v["remote_id"].startswith(tx.REMOTE_PREFIX) or v["guid"].startswith(tx.REMOTE_PREFIX):
		return True
	return (v["vtype"] + " " + v["number"]).strip().lower() in exported


def _amount(v):
	return round(sum(l["net"] for l in v["lines"] if l["net"] > 0), 2)


def _remove_je(name):
	doc = frappe.get_doc("Journal Entry", name)
	doc.flags.ignore_permissions = True
	if doc.docstatus == 1:
		doc.cancel()
	elif doc.docstatus == 0:
		frappe.delete_doc("Journal Entry", name, ignore_permissions=True, force=True)


def _resolve(index, company, ledger):
	target = index.find(ledger)
	if not target:
		raise frappe.ValidationError("Tally ledger '" + ledger + "' has no matching Account, Customer or Supplier in ERPNext")
	doctype, name = target
	if doctype == "Account":
		return {"account": name}
	from erpnext.accounts.party import get_party_account
	return {"account": get_party_account(doctype, name, company), "party_type": doctype, "party": name}


def _bill_reference(row, bill_name):
	dt = {"Customer": "Sales Invoice", "Supplier": "Purchase Invoice"}.get(row.get("party_type"))
	if not dt:
		return None
	field = "customer" if dt == "Sales Invoice" else "supplier"
	if frappe.db.exists(dt, {"name": bill_name, "docstatus": 1, field: row["party"]}):
		return dt, bill_name
	if frappe.get_meta(dt).has_field("tally_bill_no"):
		# an invoice imported from Tally carries the Tally bill number, not the ERPNext name
		name = frappe.db.get_value(dt, {"tally_bill_no": bill_name, "docstatus": 1, field: row["party"]}, "name")
		if name:
			return dt, name
	return None


def _je_rows(s, v, index, with_refs):
	cost_center = s.default_cost_center or frappe.get_cached_value("Company", s.company, "cost_center")
	rows = []

	def add(base, net, **extra):
		if not round(net, 2):
			return
		row = dict(base, **extra)
		row.setdefault("cost_center", cost_center)
		if not row.get("cost_center"):
			row["cost_center"] = cost_center
		row["debit_in_account_currency"] = round(net, 2) if net > 0 else 0
		row["credit_in_account_currency"] = round(-net, 2) if net < 0 else 0
		rows.append(row)

	pindex = s.get("pindex")
	for line in v["lines"]:
		base = _resolve(index, s.company, line["ledger"])
		if line.get("cc") and pindex is not None and not (base.get("party") and line["bills"]):
			for part_net, project, part_cc in ccmod.split_line(line, line["net"], pindex):
				if project:
					add(base, part_net, project=project, cost_center=part_cc or cost_center)
				else:
					add(base, part_net)
			continue
		if base.get("party") and line["bills"]:
			used = 0.0
			for bill_name, bill_type, amt in line["bills"]:
				extra = {}
				ref = _bill_reference(base, bill_name) if with_refs and bill_type.lower() == "agst ref" else None
				if ref:
					extra = {"reference_type": ref[0], "reference_name": ref[1]}
				elif bill_type.lower() == "advance":
					extra = {"is_advance": "Yes"}
				add(base, amt, **extra)
				used += amt
			add(base, line["net"] - used)
		else:
			add(base, line["net"])
	return rows


def _je_type(s, v, rows):
	vt = v["vtype"].lower()
	if "credit note" in vt:
		return "Credit Note"
	if "debit note" in vt:
		return "Debit Note"
	types = [frappe.get_cached_value("Account", r["account"], "account_type") for r in rows if not r.get("party")]
	bank = "Bank" in types
	cash = "Cash" in types
	if rows and not any(r.get("party") for r in rows) and all(t in ("Bank", "Cash") for t in types):
		return "Contra Entry"
	if bank:
		return "Bank Entry"
	if cash:
		return "Cash Entry"
	return "Journal Entry"


# ---------------------------------------------------------------- Tally companies, cost centres, orders
def _same_tally_company(s, tally_company):
	"""Is an ERPNext entry (by its recorded Tally company) one of this Tally company's?"""
	if not (tally_company or "").strip():
		return bool(s.get("primary"))  # entries from before the Tally company was recorded on them
	return tally_company.strip().lower() == (s.tally_company or "").strip().lower()


def _take_over(s, v, label, key):
	"""A voucher dated on/before 'Match Existing Entries Until': the same entry is already in ERPNext from the
	Tally company this one was split from. Re-key that entry to this Tally company (by voucher number + date)
	instead of making a new one. Returns the entry (as in `live`) or None."""
	found = []
	for dt in VOUCHER_DOCTYPES:
		meta = frappe.get_meta(dt)
		if not meta.has_field("tally_voucher"):
			continue
		fields = ["name", "tally_guid", "tally_alter_id", "docstatus", "posting_date"]
		fields.append("total_debit as amount" if dt == "Journal Entry" else "grand_total as amount")
		if meta.has_field("tally_company"):
			fields.append("tally_company")
		for r in frappe.get_all(dt, filters={"company": s.company, "tally_voucher": short(label, 140),
				"posting_date": v["date"], "docstatus": ["<", 2]}, fields=fields, limit_page_length=0):
			if r.get("tally_company") and _same_tally_company(s, r.tally_company):
				continue
			r.doctype = dt
			found.append(r)
	if len(found) != 1:
		write_log(key, "Import", "Voucher", "Skipped", None, None, label, v["guid"], v["date"], _amount(v),
			("Several entries" if found else "No entry") + " in ERPNext with this voucher number and date, and it is dated on or "
			"before 'Match Existing Entries Until' - not imported. Use 'Import Anyway' if it should come in.")
		return None
	r = found[0]
	same_amount = abs(flt(r.amount) - _amount(v)) <= 1
	values = {"tally_guid": v["guid"], "tally_alter_id": v["alter_id"] if same_amount or r.doctype != "Journal Entry" else 0}
	if frappe.get_meta(r.doctype).has_field("tally_company"):
		values["tally_company"] = short(s.tally_company, 140)
	frappe.db.set_value(r.doctype, r.name, values, update_modified=False)
	write_log(key, "Import", "Voucher", "Linked", r.doctype, r.name, label, v["guid"], v["date"], _amount(v),
		"Same entry as before (taken over from " + (r.get("tally_company") or "the earlier Tally company") + ")" +
		("" if same_amount else " - amount differs in Tally, updated"))
	return frappe._dict(name=r.name, doctype=r.doctype, tally_guid=v["guid"], tally_alter_id=values["tally_alter_id"],
		docstatus=r.docstatus, posting_date=r.posting_date)


def _order_note(s, doctype, name):
	if not ordmod.enabled(s) or doctype not in ordmod.SPEC:
		return ""
	frappe.db.savepoint("tally_order")
	try:
		made = ordmod.attach_order(doctype, name)
		return (" - " + made) if made else ""
	except Exception as e:
		frappe.db.rollback(save_point="tally_order")
		return " - order not made: " + short(_err(e), 300)


def _bank_matched(name):
	return bool(frappe.db.sql("select 1 from `tabBank Transaction Payments` where payment_document='Journal Entry' "
		"and payment_entry=%s limit 1", name))


def _je_projects(s, v, index, je):
	"""Put the projects from Tally cost centres on an existing Journal Entry. Lines and amounts are the same,
	so the rows and their ledger postings are updated in place (bank matching stays). Only when one ledger
	line is split over several projects is the entry re-posted."""
	want = _je_rows(s, v, index, False)
	have = frappe.get_all("Journal Entry Account", filters={"parent": je.name, "parenttype": "Journal Entry"},
		fields=["name", "account", "party", "debit_in_account_currency as dr", "credit_in_account_currency as cr",
			"project", "cost_center"], order_by="idx", limit_page_length=0)
	pool = {}
	for h in have:
		pool.setdefault((h.account, h.party or "", round(flt(h.dr), 2), round(flt(h.cr), 2)), []).append(h)
	pairs = []
	for w in want:
		k = (w["account"], w.get("party") or "", round(flt(w["debit_in_account_currency"]), 2),
			round(flt(w["credit_in_account_currency"]), 2))
		if not pool.get(k):
			pairs = None
			break
		pairs.append((w, pool[k].pop(0)))
	if pairs is None or any(pool.values()):
		# the lines differ (a ledger split over several projects): re-post, unless a bank line is matched to it
		if je.docstatus != 1 or _bank_matched(je.name):
			return "", None
		new = _make_je(s, v, index, amend=je.name)
		return "Re-posted as " + new + " with the projects of its Tally cost centres", new
	changes = [(w, h) for w, h in pairs if (w.get("project") or "") != (h.project or "")]
	if not changes:
		return "", None
	for w, h in changes:
		frappe.db.set_value("Journal Entry Account", h.name, {"project": w.get("project"), "cost_center": w.get("cost_center")},
			update_modified=False)
	if je.docstatus == 1:
		# ledger postings: one GL row per account + party (+ old cost centre / project) - move them together
		groups = {}
		for w, h in pairs:
			groups.setdefault((h.account, h.party or ""), set()).add((w.get("project") or "", w.get("cost_center") or ""))
		for (account, party), targets in groups.items():
			if len(targets) != 1:
				continue  # rows of one account going to different projects: left as they are
			project, cost_center = next(iter(targets))
			frappe.db.sql("update `tabGL Entry` set project=%s, cost_center=%s where voucher_type='Journal Entry' "
				"and voucher_no=%s and account=%s and ifnull(party, '')=%s and is_cancelled=0",
				(project or None, cost_center, je.name, account, party))
	return "Projects from Tally cost centres set on " + str(len(changes)) + " line(s)", None


def _inv_projects(s, v, je):
	"""Draft invoice from Tally: put the projects of the Tally cost centres on its lines (a ledger split over
	several projects becomes one line per project). Submitted invoices are left alone."""
	if je.docstatus != 0:
		return ""
	pindex = s.get("pindex")
	doc = frappe.get_doc(je.doctype, je.name)
	by_ledger = {}
	for line in v["lines"]:
		if line.get("cc"):
			by_ledger[(line["ledger"] or "").strip().lower()] = line
	rows, changed = [], 0
	for it in doc.items:
		line = by_ledger.get((it.item_name or it.description or "").strip().lower())
		if not line or it.get("purchase_order") or it.get("sales_order"):
			rows.append(it)
			continue
		parts = ccmod.split_line(line, line["net"], pindex)
		total = sum(p[0] for p in parts) or 1
		if len(parts) == 1:
			project, cc = parts[0][1], parts[0][2]
			if project and it.project != project:
				it.project = project
				it.cost_center = cc or it.cost_center
				changed += 1
			rows.append(it)
			continue
		for part_net, project, cc in parts:
			new = frappe.copy_doc(it)
			new.rate = round(flt(it.rate) * part_net / total, 2)
			new.project = project
			if cc:
				new.cost_center = cc
			rows.append(new)
		changed += 1
	if not changed:
		return ""
	doc.set("items", [])
	for r in rows:
		doc.append("items", r.as_dict() if hasattr(r, "as_dict") else r)
	projects = {r.get("project") for r in doc.items}
	if len(projects) == 1 and next(iter(projects)):
		doc.project = next(iter(projects))
	doc.flags.ignore_permissions = True
	doc.save()
	return "Projects from Tally cost centres set on " + str(changed) + " line(s)"


def _refresh_existing(s, v, index, je):
	"""An unchanged voucher already in ERPNext: add what newer syncs know (projects from cost centres, the order
	of a draft invoice). Returns a note for the log, or ''."""
	notes = []
	frappe.db.savepoint("tally_refresh")
	try:
		if s.get("pindex") is not None and any(l.get("cc") for l in v["lines"]):
			if je.doctype == "Journal Entry":
				note, new = _je_projects(s, v, index, je)
				if new:
					je.name = new
			else:
				note = _inv_projects(s, v, je)
			if note:
				notes.append(note)
		if je.doctype in ordmod.SPEC and frappe.db.get_value(je.doctype, je.name, "docstatus") == 0:
			made = _order_note(s, je.doctype, je.name)
			if made:
				notes.append(made.strip(" -"))
	except Exception as e:
		frappe.db.rollback(save_point="tally_refresh")
		return "Projects / order not updated: " + short(_err(e), 300)
	return "; ".join(notes)


def _make_je(s, v, index, amend=None):
	if not v["lines"]:
		raise frappe.ValidationError("Voucher has no ledger lines")
	if v["imbalance"]:
		raise frappe.ValidationError("Voucher does not balance (difference " + str(v["imbalance"]) +
			") - ledgers: " + ", ".join(l["ledger"] for l in v["lines"]))

	def build(with_refs):
		rows = _je_rows(s, v, index, with_refs)
		je = frappe.new_doc("Journal Entry")
		je.company = s.company
		je.posting_date = v["date"]
		je.voucher_type = _je_type(s, v, rows)
		je.cheque_no = short(v["reference"] or v["number"] or v["guid"], 140)
		je.cheque_date = v["date"]
		remark = "Tally " + v["vtype"] + " " + v["number"]
		je.user_remark = (v["narration"] + "\n" if v["narration"] else "") + remark
		je.tally_guid = v["guid"]
		je.tally_voucher = short(v["vtype"] + " " + v["number"], 140)
		je.tally_alter_id = v["alter_id"]
		je.tally_sync_status = "Synced"
		if je.meta.has_field("tally_company"):
			je.tally_company = short(s.tally_company, 140)
		for row in rows:
			je.append("accounts", row)
		return je

	if amend:
		_remove_je(amend)
	je = build(True)
	if amend and frappe.db.get_value("Journal Entry", amend, "docstatus") == 2:
		je.amended_from = amend
	je.flags.ignore_permissions = True
	try:
		je.insert()
		if cint(s.submit_imported):
			je.submit()
	except Exception:
		has_refs = any(r.get("reference_name") for r in je.accounts)
		if not has_refs:
			raise
		# a bill reference ERPNext won't accept (amount / side mismatch) must not block the voucher
		frappe.db.rollback(save_point="tally_vch")
		frappe.db.savepoint("tally_vch")
		if amend and frappe.db.exists("Journal Entry", amend):
			if frappe.db.get_value("Journal Entry", amend, "docstatus") != 2:
				_remove_je(amend)
		je = build(False)
		if amend and frappe.db.get_value("Journal Entry", amend, "docstatus") == 2:
			je.amended_from = amend
		je.flags.ignore_permissions = True
		je.insert()
		if cint(s.submit_imported):
			je.submit()
	return je.name


# ================================================================ opening balances
def opening_jobs(s):
	if not cint(s.opening_requested) or not imports_on(s):
		return [], False
	return [{"id": "opening", "xml": tx.ledgers_request(s.tally_company)}], False


def process_opening(results):
	s = settings()
	res = results[0] if results else {"error": "No answer"}
	if res.get("error"):
		set_settings(opening_requested=0, opening_status=short("Failed: " + res["error"], 500))
		return
	index = LedgerIndex(s.company)
	rows, missing, skipped = [], [], []
	cost_center = s.default_cost_center or frappe.get_cached_value("Company", s.company, "cost_center")
	for led in tx.parse_ledgers(res["response"]):
		net = round(led["opening_net"], 2)
		if not net:
			continue
		target = index.find(led["name"])
		if not target:
			missing.append(led["name"])
			continue
		base = _resolve(index, s.company, led["name"])
		acc = frappe.get_cached_value("Account", base["account"], ["report_type", "account_type"], as_dict=True)
		if acc.report_type == "Profit and Loss" or acc.account_type == "Stock":
			skipped.append(led["name"])
			continue
		base.update(cost_center=cost_center,
			debit_in_account_currency=net if net > 0 else 0, credit_in_account_currency=-net if net < 0 else 0)
		rows.append(base)

	if not rows:
		set_settings(opening_requested=0, opening_status="No opening balances found to import.")
		return
	diff = round(sum(r["debit_in_account_currency"] - r["credit_in_account_currency"] for r in rows), 2)
	if diff:
		temp = frappe.db.get_value("Account", {"company": s.company, "account_type": "Temporary", "is_group": 0}, "name")
		if not temp:
			set_settings(opening_requested=0, opening_status="Failed: no Temporary Opening account in " + s.company)
			return
		rows.append({"account": temp, "cost_center": cost_center,
			"debit_in_account_currency": -diff if diff < 0 else 0, "credit_in_account_currency": diff if diff > 0 else 0})

	je = frappe.new_doc("Journal Entry")
	je.company = s.company
	je.voucher_type = "Opening Entry"
	je.is_opening = "Yes"
	je.posting_date = s.opening_date or s.start_date
	je.user_remark = "Opening balances imported from Tally company " + s.tally_company
	je.tally_sync_status = "Skip"
	for r in rows:
		je.append("accounts", r)
	je.flags.ignore_permissions = True
	je.insert()
	write_log("O|" + je.name, "Import", "Opening Balance", "Success", "Journal Entry", je.name,
		"Opening balances", posting_date=je.posting_date, amount=je.total_debit,
		message=str(len(rows)) + " lines (draft)")
	status = "Draft " + je.name + " created with " + str(len(rows)) + " lines. Check it and submit."
	if skipped:
		status += "\nSkipped (income/expense or stock): " + ", ".join(skipped[:30])
	if missing:
		status += "\nNot found in ERPNext (run a masters sync first): " + ", ".join(missing[:30])
	set_settings(opening_requested=0, opening_status=short(s.tally_company + ": " + status, 2000))


def _err(e):
	msg = str(e) or e.__class__.__name__
	return frappe.utils.strip_html(msg)
