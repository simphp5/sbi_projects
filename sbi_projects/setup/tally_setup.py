# Copyright (c) 2026, Velmaska and contributors
"""Tally integration: custom fields, agent role, number cards, charts and workspace.

Runs on every migrate (via install.after_install). Idempotent.
"""

import json

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

MODULE = "SBI Projects"
WORKSPACE = "Tally Integration"
VOUCHER_DOCTYPES = ("Sales Invoice", "Purchase Invoice", "Payment Entry", "Journal Entry")


def setup_tally():
	_role()
	_custom_fields()
	try:
		backfill_tally_company()
	except Exception:
		frappe.log_error(title="Tally company backfill")
	_cards_and_charts()
	_workspace()
	try:
		_desktop_icon()
	except Exception:
		frappe.log_error(title="Tally desktop icon")
	frappe.db.commit()


def _role():
	if not frappe.db.exists("Role", "Tally Agent"):
		frappe.get_doc({"doctype": "Role", "role_name": "Tally Agent", "desk_access": 0}).insert(
			ignore_permissions=True)


def _sync_fields(extra=None):
	fields = [
		{"fieldname": "tally_section", "label": "Tally", "fieldtype": "Section Break", "collapsible": 1},
		{"fieldname": "tally_sync_status", "label": "Tally Sync Status", "fieldtype": "Select",
			"options": "\nSynced\nFailed\nRetry\nSkip\nSend", "allow_on_submit": 1, "no_copy": 1,
			"in_standard_filter": 1, "insert_after": "tally_section",
			"description": "Blank = waiting to be sent (when Tally Settings sends ERPNext to Tally). Send = send this one now "
				"(Lite ERP), whatever the sync direction. After fixing a Failed record set Retry. Skip = never send."},
		{"fieldname": "tally_synced_on", "label": "Tally Synced On", "fieldtype": "Datetime", "read_only": 1,
			"allow_on_submit": 1, "no_copy": 1, "insert_after": "tally_sync_status"},
		{"fieldname": "tally_col", "fieldtype": "Column Break", "insert_after": "tally_synced_on"},
		{"fieldname": "tally_sync_error", "label": "Tally Sync Error", "fieldtype": "Small Text", "read_only": 1,
			"allow_on_submit": 1, "no_copy": 1, "insert_after": "tally_col"},
	]
	return fields + (extra or [])


def _master_fields(after=None):
	return [
		{"fieldname": "tally_ledger_name", "label": "Tally Name", "fieldtype": "Data", "no_copy": 1,
			"insert_after": after, "description": "Name of this record in Tally, if different. Filled automatically when synced."},
		{"fieldname": "tally_guid", "label": "Tally GUID", "fieldtype": "Data", "read_only": 1, "no_copy": 1,
			"hidden": 1, "insert_after": "tally_ledger_name"},
	]


def _party_alias_field():
	# a customer / supplier that is spelt differently in Tally (or in more than one Tally company)
	return [{"fieldname": "tally_aliases", "label": "Other Tally Names", "fieldtype": "Small Text", "no_copy": 1,
		"insert_after": "tally_guid", "description": "One name per line. Tally ledgers with these names use this record "
		"(filled when duplicate copies are merged), so the sync does not make a copy again."}]


def _custom_fields():
	je_extra = [
		{"fieldname": "tally_voucher", "label": "Tally Voucher", "fieldtype": "Data", "read_only": 1,
			"allow_on_submit": 1, "no_copy": 1, "in_standard_filter": 1, "insert_after": "tally_sync_error",
			"description": "Set when this entry was created from a Tally voucher."},
		{"fieldname": "tally_guid", "label": "Tally GUID", "fieldtype": "Data", "read_only": 1,
			"allow_on_submit": 1, "no_copy": 1, "search_index": 1, "insert_after": "tally_voucher"},
		{"fieldname": "tally_alter_id", "label": "Tally Alter ID", "fieldtype": "Int", "read_only": 1,
			"allow_on_submit": 1, "no_copy": 1, "hidden": 1, "insert_after": "tally_guid"},
	]
	inv_extra = [dict(f) for f in je_extra] + [
		{"fieldname": "tally_bill_no", "label": "Tally Bill No", "fieldtype": "Data", "read_only": 1,
			"allow_on_submit": 1, "no_copy": 1, "search_index": 1, "insert_after": "tally_alter_id"},
		{"fieldname": "tally_company", "label": "Tally Company", "fieldtype": "Data", "read_only": 1,
			"allow_on_submit": 1, "no_copy": 1, "insert_after": "tally_bill_no"},
	]
	inv_extra[0]["in_list_view"] = 1
	inv_extra[0]["description"] = "Set when this invoice was created from a Tally voucher (imported as draft)."
	fields = {dt: _sync_fields() for dt in VOUCHER_DOCTYPES if dt != "Journal Entry"}
	fields["Sales Invoice"] = _sync_fields([dict(f) for f in inv_extra])
	fields["Purchase Invoice"] = _sync_fields([dict(f) for f in inv_extra])
	fields["Journal Entry"] = _sync_fields(je_extra + [
		{"fieldname": "tally_company", "label": "Tally Company", "fieldtype": "Data", "read_only": 1,
			"allow_on_submit": 1, "no_copy": 1, "insert_after": "tally_alter_id",
			"description": "The Tally company this entry came from (a new year's company can repeat an old one's voucher IDs)."}])
	fields["Project"] = [
		{"fieldname": "tally_cost_centre", "label": "Tally Cost Centre", "fieldtype": "Data", "no_copy": 1,
			"search_index": 1, "insert_after": "cost_center", "in_standard_filter": 1,
			"description": "Vouchers booked to this cost centre in Tally come into ERPNext on this project."}]
	fields["Account"] = _master_fields("account_type") + [
		{"fieldname": "tally_hsn", "label": "Tally HSN/SAC", "fieldtype": "Data", "read_only": 1, "no_copy": 1,
			"insert_after": "tally_ledger_name", "description": "HSN/SAC on the Tally ledger, used for invoice lines."}]
	fields["Customer"] = _master_fields("customer_group") + _party_alias_field()
	fields["Supplier"] = _master_fields("supplier_group") + _party_alias_field()
	fields["Item"] = _master_fields("item_group")
	for dt, rows in fields.items():
		for row in rows:
			if not row.get("insert_after") or not _field_exists(dt, row["insert_after"], rows):
				row.pop("insert_after", None)
	create_custom_fields(fields, ignore_validate=True)


def _field_exists(dt, fieldname, own_rows):
	if any(r["fieldname"] == fieldname for r in own_rows):
		return True
	return frappe.get_meta(dt).has_field(fieldname)


# ---------------------------------------------------------------- dashboard
def _filters(*conds):
	return json.dumps([["Tally Sync Log", f, "=", v, False] for f, v in conds])


NUMBER_CARDS = [
	{"label": "Tally Waiting to Send", "type": "Custom", "method": "sbi_projects.tally.admin.pending_export_count",
		"color": "#2490EF"},
	{"label": "Tally Exported", "type": "Document Type", "document_type": "Tally Sync Log", "function": "Count",
		"filters_json": _filters(("direction", "Export"), ("status", "Success")), "color": "#29CD42"},
	{"label": "Tally Imported", "type": "Document Type", "document_type": "Tally Sync Log", "function": "Count",
		"filters_json": _filters(("direction", "Import"), ("status", "Success")), "color": "#29CD42"},
	{"label": "Tally Failed", "type": "Document Type", "document_type": "Tally Sync Log", "function": "Count",
		"filters_json": _filters(("status", "Failed")), "color": "#E24C4C"},
]

CHARTS = [
	{"chart_name": "Tally Sent per Day", "chart_type": "Count", "document_type": "Tally Sync Log",
		"based_on": "synced_on", "timeseries": 1, "timespan": "Last Month", "time_interval": "Daily",
		"type": "Bar", "filters_json": _filters(("direction", "Export"), ("status", "Success")), "color": "#2490EF"},
	{"chart_name": "Tally Received per Day", "chart_type": "Count", "document_type": "Tally Sync Log",
		"based_on": "synced_on", "timeseries": 1, "timespan": "Last Month", "time_interval": "Daily",
		"type": "Bar", "filters_json": _filters(("direction", "Import"), ("status", "Success")), "color": "#7575FF"},
	{"chart_name": "Tally Records by Type", "chart_type": "Group By", "document_type": "Tally Sync Log",
		"group_by_type": "Count", "group_by_based_on": "record_type", "timeseries": 0,
		"type": "Donut", "filters_json": "[]"},
	{"chart_name": "Tally Records by Status", "chart_type": "Group By", "document_type": "Tally Sync Log",
		"group_by_type": "Count", "group_by_based_on": "status", "timeseries": 0,
		"type": "Pie", "filters_json": "[]"},
]


def _upsert(doctype, name, values):
	if frappe.db.exists(doctype, name):
		doc = frappe.get_doc(doctype, name)
		doc.update(values)
		doc.flags.ignore_permissions = True
		doc.save()
	else:
		doc = frappe.get_doc(dict(values, doctype=doctype))
		doc.flags.ignore_permissions = True
		doc.insert()


def _cards_and_charts():
	for card in NUMBER_CARDS:
		values = dict(card, is_public=1, module=MODULE, show_percentage_stats=0)
		_upsert("Number Card", card["label"], values)
	for chart in CHARTS:
		values = dict(chart, is_public=1, module=MODULE)
		_upsert("Dashboard Chart", chart["chart_name"], values)


# ---------------------------------------------------------------- workspace
LINK_CARDS = [
	("Setup", [("Tally Settings", "Connection, agent key, group map, opening balances"),
		("Account", "Tally ledgers"), ("Customer", "Sundry Debtors"), ("Supplier", "Sundry Creditors"),
		("Item", "Tally stock items")]),
	("Records", [("Tally Sync Log", "Every record sent or received"),
		("Journal Entry", "Tally vouchers arrive here"), ("Sales Invoice", "Sent as Sales vouchers"),
		("Purchase Invoice", "Sent as Purchase vouchers"), ("Payment Entry", "Sent as Receipt / Payment")]),
]


def _workspace():
	if not frappe.db.exists("DocType", "Workspace"):
		return
	doc = frappe.get_doc("Workspace", WORKSPACE) if frappe.db.exists("Workspace", WORKSPACE) \
		else frappe.new_doc("Workspace")
	doc.name = doc.name or WORKSPACE
	doc.label = WORKSPACE
	doc.title = WORKSPACE
	doc.module = MODULE
	doc.icon = "refresh"
	doc.public = 1
	doc.is_hidden = 0
	doc.links, doc.shortcuts, doc.number_cards, doc.charts = [], [], [], []

	if frappe.db.exists("Page", "tally-dashboard"):
		doc.append("shortcuts", {"type": "Page", "link_to": "tally-dashboard", "label": "Tally Dashboard",
			"color": "Green"})
	for label in ("Tally Settings", "Tally Sync Log"):
		doc.append("shortcuts", {"type": "DocType", "link_to": label, "label": label,
			"color": "Blue" if label == "Tally Settings" else "Grey", "doc_view": "List" if label == "Tally Sync Log" else ""})
	for card in NUMBER_CARDS:
		doc.append("number_cards", {"number_card_name": card["label"], "label": card["label"]})
	for chart in CHARTS:
		doc.append("charts", {"chart_name": chart["chart_name"], "label": chart["chart_name"]})
	for card_label, links in LINK_CARDS:
		doc.append("links", {"type": "Card Break", "label": card_label, "link_count": len(links)})
		for dt, note in links:
			doc.append("links", {"type": "Link", "label": dt, "link_type": "DocType", "link_to": dt,
				"description": note, "onboard": 0, "is_query_report": 0})

	blocks = [_block("header", {"text": '<span class="h4"><b>Tally Integration</b></span>', "col": 12})]
	blocks += [_block("number_card", {"number_card_name": c["label"], "col": 3}) for c in NUMBER_CARDS]
	blocks += [_block("chart", {"chart_name": c["chart_name"], "col": 6}) for c in CHARTS]
	blocks += [_block("spacer", {"col": 12})]
	blocks += [_block("shortcut", {"shortcut_name": s, "col": 3})
		for s in ("Tally Dashboard", "Tally Settings", "Tally Sync Log")
		if s != "Tally Dashboard" or frappe.db.exists("Page", "tally-dashboard")]
	blocks += [_block("spacer", {"col": 12})]
	blocks += [_block("card", {"card_name": c, "col": 6}) for c, _ in LINK_CARDS]
	doc.content = json.dumps(blocks)

	doc.flags.ignore_permissions = True
	doc.flags.ignore_links = True
	doc.save(ignore_permissions=True)


# ---------------------------------------------------------------- desktop icon
DESKTOP_ICON = "Tally"


SIDEBAR_ITEMS = [
	("Link", "Tally Dashboard", "Page", "tally-dashboard", "chart-column"),
	("Link", "Tally Integration", "Workspace", WORKSPACE, "layout-grid"),
	("Section Break", "Tally", None, None, "refresh-cw"),
	("Link", "Tally Settings", "DocType", "Tally Settings", None),
	("Link", "Tally Sync Log", "DocType", "Tally Sync Log", None),
	("Section Break", "From Tally", None, None, "receipt-text"),
	("Link", "Sales Invoice", "DocType", "Sales Invoice", None),
	("Link", "Purchase Invoice", "DocType", "Purchase Invoice", None),
	("Link", "Journal Entry", "DocType", "Journal Entry", None),
]


def _desktop_icon():
	"""'Tally' icon inside the Accounting folder of the v16 desktop, next to Invoicing / Payments.

	Frappe 16.x (Workspace Sidebar era) shows a Link icon only when a Workspace Sidebar with the
	same name exists and the user can open at least one item in it; clicking the icon opens the
	sidebar's first link (the Tally Dashboard). The blue picture is
	public/icons/desktop_icons/<style>/tally.svg."""
	if not frappe.db.exists("DocType", "Desktop Icon"):
		return
	use_sidebar = frappe.db.exists("DocType", "Workspace Sidebar") and \
		frappe.get_meta("Workspace Sidebar").has_field("items")
	if use_sidebar:
		_tally_sidebar()

	meta = frappe.get_meta("Desktop Icon")
	folder = None
	for name in ("Accounting", "Accounts"):
		if frappe.db.get_value("Desktop Icon", name, "icon_type") == "Folder":
			folder = name
			break
	if frappe.db.exists("Desktop Icon", DESKTOP_ICON):
		doc = frappe.get_doc("Desktop Icon", DESKTOP_ICON)
	else:
		doc = frappe.new_doc("Desktop Icon")
		siblings = frappe.get_all("Desktop Icon", filters={"parent_icon": folder or ""}, pluck="idx")
		doc.idx = max([i or 0 for i in siblings] or [0]) + 1
	values = {
		"label": DESKTOP_ICON, "icon_type": "Link", "parent_icon": folder, "icon": "refresh-cw",
		"app": "sbi_projects", "standard": 0, "hidden": 0, "bg_color": "blue",
	}
	if use_sidebar:
		values.update(link_type="Workspace Sidebar", link_to=DESKTOP_ICON, link=None)
	else:
		values.update(link_type="External", link="/app/tally-dashboard", link_to=WORKSPACE)
	for field, value in values.items():
		if meta.has_field(field):
			doc.set(field, value)
	doc.flags.ignore_links = True
	doc.flags.ignore_permissions = True
	doc.flags.ignore_mandatory = True
	doc.save(ignore_permissions=True)
	_add_to_saved_layouts(doc)


ICON_FIELDS = ("label", "bg_color", "link", "link_type", "app", "icon_type", "parent_icon", "icon", "link_to",
	"idx", "standard", "logo_url", "hidden", "name", "restrict_removal", "icon_image")


def _add_to_saved_layouts(icon):
	"""A user who once arranged the desktop sees their saved copy (Desktop Layout), not the live
	icon list, so a new icon never reaches them. Put the Tally icon into each saved copy."""
	if not frappe.db.exists("DocType", "Desktop Layout"):
		return
	row = {f: icon.get(f) for f in ICON_FIELDS if icon.meta.has_field(f) or f == "name"}
	allowed = set(frappe.get_all("Has Role", filters={"parenttype": "User",
		"role": ("in", ("System Manager", "Accounts Manager", "Accounts User"))}, pluck="parent"))
	allowed.add("Administrator")
	for name in frappe.get_all("Desktop Layout", pluck="name"):
		if name not in allowed:
			continue
		raw = frappe.db.get_value("Desktop Layout", name, "layout")
		try:
			layout = json.loads(raw) if raw else None
		except Exception:
			continue
		if not isinstance(layout, list):
			continue
		labels = {i.get("label") for i in layout if isinstance(i, dict)}
		if row["parent_icon"] and row["parent_icon"] not in labels:
			continue  # folder removed by this user: leave their desktop alone
		kept = [i for i in layout if not (isinstance(i, dict) and i.get("label") == row["label"])]
		kept.append(dict(row, child_icons=[]))
		frappe.db.set_value("Desktop Layout", name, "layout", json.dumps(kept), update_modified=False)
	frappe.cache.delete_key("desktop_icons")
	frappe.cache.delete_key("bootinfo")


def _tally_sidebar():
	"""Workspace Sidebar 'Tally': what the desktop icon opens and the left menu on Tally pages."""
	if frappe.db.exists("Workspace Sidebar", DESKTOP_ICON):
		side = frappe.get_doc("Workspace Sidebar", DESKTOP_ICON)
	else:
		side = frappe.new_doc("Workspace Sidebar")
		side.title = DESKTOP_ICON
	meta = side.meta
	for field, value in (("header_icon", "refresh-cw"), ("module", MODULE), ("app", "sbi_projects"),
			("standard", 0)):
		if meta.has_field(field):
			side.set(field, value)
	side.set("items", [])
	for row_type, label, link_type, link_to, icon in SIDEBAR_ITEMS:
		if link_type == "Page" and not frappe.db.exists("Page", link_to):
			continue
		if link_type == "Workspace" and not frappe.db.exists("Workspace", link_to):
			continue
		row = {"type": row_type, "label": label, "icon": icon, "collapsible": 1,
			"child": 1 if row_type == "Link" and link_type == "DocType" else 0,
			"indent": 1 if row_type == "Section Break" else 0}
		if link_type:
			row.update(link_type=link_type, link_to=link_to)
		side.append("items", row)
	side.flags.ignore_links = True
	side.flags.ignore_permissions = True
	side.save(ignore_permissions=True)


def _block(block_type, data):
	return {"id": frappe.generate_hash(length=10), "type": block_type, "data": data}


def backfill_tally_company():
	"""Entries from Tally made before 'Tally Company' was kept on them: take it from their Sync Log row,
	otherwise from the Tally company most of that ERPNext company's imports came from. Runs on every
	migrate and only touches entries that still have no Tally company."""
	for dt in ("Journal Entry", "Sales Invoice", "Purchase Invoice"):
		meta = frappe.get_meta(dt)
		if not (meta.has_field("tally_company") and meta.has_field("tally_guid")):
			continue
		tab = "`tab" + dt + "`"
		frappe.db.sql(
			"update " + tab + " d join `tabTally Sync Log` l on l.reference_doctype=%s and l.reference_name=d.name "
			"set d.tally_company=l.tally_company where ifnull(d.tally_guid, '')!='' and ifnull(d.tally_company, '')='' "
			"and ifnull(l.tally_company, '')!='' and l.direction='Import'", dt)
		for company, in frappe.db.sql("select distinct company from " + tab +
				" where ifnull(tally_guid, '')!='' and ifnull(tally_company, '')=''"):
			top = frappe.db.sql("select tally_company from `tabTally Sync Log` where company=%s and direction='Import' "
				"and record_type='Voucher' and ifnull(tally_company, '')!='' group by tally_company order by count(*) desc "
				"limit 1", company)
			if top:
				frappe.db.sql("update " + tab + " set tally_company=%s where company=%s and ifnull(tally_guid, '')!='' "
					"and ifnull(tally_company, '')=''", (top[0][0], company))
