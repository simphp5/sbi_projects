# Copyright (c) 2026, Velmaska and contributors
"""Purchase / Sales Order for an invoice that came from Tally.

Shiv Bharat follows its sites through orders (Lite ERP's purchase board, project cash, BOQ), so every
purchase / sales voucher from Tally gets its order too:

  Purchase Invoice (draft) -> an open Purchase Order of the same supplier with the same total
                              (and project) is used when there is one; otherwise a Purchase Order
                              is made with the invoice's lines and submitted, and the invoice lines
                              are linked to it.
  Sales Invoice (draft)    -> a Sales Order is made with the invoice's lines and submitted, and the
                              invoice lines are linked to it.

The invoice stays a draft ("check and submit"), as before.
"""

import frappe
from frappe.utils import cint, flt

from sbi_projects.tally.common import short

SPEC = {
	"Purchase Invoice": {"order": "Purchase Order", "party": "supplier", "link": "purchase_order",
		"detail": "po_detail", "date_field": "schedule_date"},
	"Sales Invoice": {"order": "Sales Order", "party": "customer", "link": "sales_order",
		"detail": "so_detail", "date_field": "delivery_date"},
}
ITEM_COPY = ("item_code", "item_name", "description", "qty", "uom", "stock_uom", "conversion_factor", "rate",
	"project", "cost_center", "gst_hsn_code")
TAX_COPY = ("charge_type", "account_head", "description", "tax_amount", "cost_center", "category", "add_deduct_tax",
	"included_in_print_rate", "rate")


def enabled(s):
	return cint(s.get("create_orders"))


def _series(doctype, company):
	"""Numbering for an order made here. Sales orders never take the 'SBI/' series that the tax invoices
	use; purchase orders take the company's own series (the 'Pvt' one for the private limited company)."""
	field = frappe.get_meta(doctype).get_field("naming_series")
	options = [o.strip() for o in ((field.options if field else "") or "").split("\n") if o.strip()]
	if not options:
		return None
	if doctype == "Sales Order":
		own = [o for o in options if o.upper().startswith("SAL-ORD")]
		return own[0] if own else None
	pvt = any(w in (company or "").upper() for w in ("PVT", "PRIVATE"))
	pick = [o for o in options if ("PVT" in o.upper()) == pvt]
	return pick[0] if pick else None


def has_order(doc):
	spec = SPEC[doc.doctype]
	if any(it.get(spec["link"]) for it in doc.items):
		return True
	return bool(doc.doctype == "Purchase Invoice" and doc.get("sbi_source_purchase_order"))


def _open_po(doc):
	"""An open Purchase Order of the same supplier and total (and project) – an order Lite ERP already has."""
	filters = {"supplier": doc.supplier, "company": doc.company, "docstatus": 1,
		"status": ["not in", ["Closed", "Completed", "On Hold"]], "per_billed": ["<", 100]}
	if doc.get("project"):
		filters["project"] = doc.project
	for po in frappe.get_all("Purchase Order", filters=filters, fields=["name", "grand_total", "project"],
			order_by="transaction_date desc", limit_page_length=50):
		if abs(flt(po.grand_total) - flt(doc.grand_total)) <= 1:
			taken = frappe.db.exists("Purchase Invoice", {"sbi_source_purchase_order": po.name, "docstatus": ["<", 2],
				"name": ["!=", doc.name]}) if frappe.get_meta("Purchase Invoice").has_field("sbi_source_purchase_order") else None
			if not taken:
				return po
	return None


def attach_order(doctype, name):
	"""Give a draft invoice from Tally its order. Returns a short note (or '' when nothing was done)."""
	if doctype not in SPEC or not frappe.db.exists(doctype, name):
		return ""
	doc = frappe.get_doc(doctype, name)
	if doc.docstatus != 0 or has_order(doc):
		return ""
	spec = SPEC[doctype]

	if doctype == "Purchase Invoice":
		po = _open_po(doc)
		if po and doc.meta.has_field("sbi_source_purchase_order"):
			doc.sbi_source_purchase_order = po.name
			if not doc.get("project") and po.project:
				doc.project = po.project
				for it in doc.items:
					it.project = it.project or po.project
			doc.flags.ignore_permissions = True
			doc.save()
			frappe.get_doc("Purchase Order", po.name).add_comment("Info",
				"Tally bill " + (doc.bill_no or doc.name) + " (" + doc.name + ") is this order's invoice (matched by the Tally sync)")
			return "invoice of existing order " + po.name

	order = frappe.new_doc(spec["order"])
	order.company = doc.company
	series = _series(spec["order"], doc.company)
	if series:
		order.naming_series = series
	order.set(spec["party"], doc.get(spec["party"]))
	order.transaction_date = doc.posting_date
	order.set(spec["date_field"], doc.posting_date)
	if doc.get("project"):
		order.project = doc.project
	for f in ("currency", "conversion_rate", "buying_price_list", "selling_price_list", "disable_rounded_total"):
		if doc.get(f) is not None and order.meta.has_field(f):
			order.set(f, doc.get(f))
	for it in doc.items:
		row = {f: it.get(f) for f in ITEM_COPY if it.get(f) is not None}
		row[spec["date_field"]] = doc.posting_date
		if doctype == "Purchase Invoice" and it.get("expense_account"):
			row["expense_account"] = it.expense_account
		order.append("items", row)
	for t in doc.get("taxes") or []:
		order.append("taxes", {f: t.get(f) for f in TAX_COPY if t.get(f) is not None})
	order.flags.ignore_permissions = True
	order.insert()
	order.submit()

	# link the invoice lines to the order lines (same order, same item)
	for it, oit in zip(doc.items, order.items):
		if it.item_code == oit.item_code:
			it.set(spec["link"], order.name)
			it.set(spec["detail"], oit.name)
	doc.flags.ignore_permissions = True
	doc.save()
	order.add_comment("Info", "Made by the Tally sync for " + doctype + " " + doc.name +
		(" (Tally " + short(doc.get("tally_voucher") or "", 100) + ")" if doc.get("tally_voucher") else ""))
	return spec["order"] + " " + order.name
