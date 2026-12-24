# =====================================================================
#  LITE ERP  -  one-page app for the Shiv Bharat owner
#
#  Top menu (fixed):  Projects | Sales | Purchase | Cash Flow | Bank |
#                     Site Summary | HR | GST
#  Sales     : sales order (Sl, description, area, unit, cost, MS yes/no)
#              -> bill a milestone (MS lines) / non-MS bill / direct invoice
#  Purchase  : purchase order (same lines) -> milestone bill / non-MS bill,
#              or project -> stage -> BOQ items not yet bought -> bill
#  Cash Flow       : give cash / site expense / import from Tally
#  Site Summary    : billed, received, spent, cash with each site
#  Bank            : upload statement daily, match each entry to a GST invoice or remark it
#  GST             : output, input credit, paid, balance to pay
#
#  Paste ALL of this into System Console -> Execute.  Safe to run again.
#  Then reload the browser and open the "Lite ERP" icon  (/app/lite-erp)
# =====================================================================

LABEL = "Lite ERP"
ROUTE = "/desk/lite-erp"
API_METHOD = "sbi_lite_erp"
ROLES_WANTED = ["System Manager", "Accounts Manager", "Accounts User", "Business Owner", "HR Manager", "HR User"]

# The earlier "Accounts Desk" page is replaced by Lite ERP. Set to False to keep it.
REMOVE_OLD_ACCOUNTS_DESK = True

SERVER_SCRIPT = r'''__SERVER__'''

BLOCK_HTML = r'''__HTML__'''

BLOCK_CSS = r'''__CSS__'''

BLOCK_JS = r'''__JS__'''

# SBI Office: office staff punch app (web page /sbi_office) - GPS + selfie, reminders before office time
OFFICE_LABEL = "SBI Office"
OFFICE_ROUTE = "/sbi_office"
OFFICE_API = "sbi_office_punch"
OFFICE_ROLES_WANTED = ["Employee", "Employee Self Service", "HR Manager", "HR User", "System Manager", "Business Owner", "Accounts Manager", "Accounts User"]
OFFICE_SERVER = r'''__OFFICE_SERVER__'''
OFFICE_HTML = r'''__OFFICE_HTML__'''
OFFICE_CSS = r'''__OFFICE_CSS__'''
OFFICE_JS = r'''__OFFICE_JS__'''
OFFICE_REMINDER = r'''__OFFICE_REMINDER__'''
OFFICE_APK = '__OFFICE_APK__'
ICON_180 = '__ICON_180__'
ICON_192 = '__ICON_192__'
ICON_512 = '__ICON_512__'
OFFICE_SW2 = """// SBI Office service worker: web push (iPhone Home Screen app and browsers) and opening the right page
self.addEventListener("install", function (e) { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { b: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.t || "SBI Office", {
    body: d.b || "", icon: "/files/sbi_office_icon_192.png", badge: "/files/sbi_office_icon_192.png",
    tag: "sbo-" + Date.now(), renotify: true, requireInteraction: true, vibrate: [400, 150, 400, 150, 400],
    data: { url: d.u || "/sbi_office" } }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "/sbi_office";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) {
      if (cs[i].url.indexOf("/sbi_office") >= 0 && "focus" in cs[i]) { cs[i].postMessage({ sboGo: url }); return cs[i].focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
"""
OFFICE_SW = """self.addEventListener("install", function (e) { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "/sbi_office";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) { if (cs[i].url.indexOf("/sbi_office") >= 0 && "focus" in cs[i]) return cs[i].focus(); }
    return self.clients.openWindow(url);
  }));
});
"""

roles = []
for r in ROLES_WANTED:
    if frappe.db.exists("Role", r):
        roles.append(r)

# ---------------------------------------------------------------- 1. custom fields
FIELDS = [
    # doctype, fieldname, label, type, options, insert_after, list view, read only
    ["Purchase Invoice", "sbi_stage", "Stage / Milestone", "Data", "", "project", 1, 0],
    ["Site Cash Issue", "sbi_tally_je", "Tally Journal Entry", "Link", "Journal Entry", "remarks", 0, 1],
    ["Site Expense Entry", "sbi_tally_je", "Tally Journal Entry", "Link", "Journal Entry", "entered_by", 0, 1],
    ["Attendance", "sbi_att_reason", "Reason / note", "Data", "", "leave_type", 1, 0],
    # subcontract work (PO / bill) - can be ticked on any purchase order or bill
    ["Purchase Order", "sbi_subcontract", "Subcontract", "Check", "", "project", 1, 0],
    ["Purchase Invoice", "sbi_subcontract", "Subcontract", "Check", "", "project", 1, 0],
    # orders and invoices made from Daily bank check remember the bank line
    ["Purchase Order", "sbi_bank_txn", "Made from bank line", "Link", "Bank Transaction", "project", 0, 1],
    ["Purchase Invoice", "sbi_bank_txn", "Made from bank line", "Link", "Bank Transaction", "project", 0, 1],
    ["Sales Order", "sbi_bank_txn", "Made from bank line", "Link", "Bank Transaction", "project", 0, 1],
    ["Sales Invoice", "sbi_bank_txn", "Made from bank line", "Link", "Bank Transaction", "project", 0, 1],
    # Data Centre: who referred the party, remarks, subcontractor
    ["Customer", "sbi_referred_by", "Referred by", "Data", "", "customer_group", 0, 0],
    ["Customer", "sbi_dc_remarks", "Remarks (Data Centre)", "Small Text", "", "sbi_referred_by", 0, 0],
    ["Supplier", "sbi_referred_by", "Referred by", "Data", "", "supplier_group", 0, 0],
    ["Supplier", "sbi_subcontractor", "Subcontractor", "Check", "", "sbi_referred_by", 1, 0],
    ["Supplier", "sbi_dc_remarks", "Remarks (Data Centre)", "Small Text", "", "sbi_subcontractor", 0, 0],
    ["Lead", "sbi_dc_remarks", "Remarks (Data Centre)", "Small Text", "", "company_name", 0, 0],
]
for f in FIELDS:
    cf_name = f[0] + "-" + f[1]
    if frappe.db.exists("Custom Field", cf_name):
        log("field exists: " + cf_name)
        continue
    frappe.get_doc({
        "doctype": "Custom Field", "dt": f[0], "fieldname": f[1], "label": f[2], "fieldtype": f[3],
        "options": f[4], "insert_after": f[5], "in_list_view": f[6], "in_standard_filter": 1,
        "read_only": f[7], "no_copy": f[7],
    }).insert(ignore_permissions=True)
    log("field added: " + cf_name)
# who can open the Data Centre and at what level (set by the owner in Lite ERP); kept as JSON, not shown on the form
if not frappe.db.exists("Custom Field", "System Settings-sbi_dc_access"):
    frappe.get_doc({"doctype": "Custom Field", "dt": "System Settings", "fieldname": "sbi_dc_access", "label": "Lite ERP Data Centre access",
        "fieldtype": "Long Text", "hidden": 1, "insert_after": "app_name"}).insert(ignore_permissions=True)
    log("field added: System Settings-sbi_dc_access")
for cf_dt in ["Purchase Order", "Purchase Invoice"]:
    if frappe.db.exists("Custom Field", cf_dt + "-sbi_subcontract"):
        frappe.db.set_value("Custom Field", cf_dt + "-sbi_subcontract", {"allow_on_submit": 1,
            "description": "Work given to a subcontractor (labour / job work), not a material purchase."})

# leave types HR marks by hand (CL / ML / RH / CO / LoP)
if frappe.db.exists("DocType", "Leave Type"):
    for ltn in ["Casual Leave", "Medical Leave", "Restricted Holiday", "Compensatory Off"]:
        if not frappe.db.exists("Leave Type", ltn):
            ltd = frappe.get_doc({"doctype": "Leave Type", "leave_type_name": ltn, "is_compensatory": 1 if ltn == "Compensatory Off" else 0})
            ltd.flags.ignore_mandatory = True
            ltd.insert(ignore_permissions=True)
            log("leave type added: " + ltn)

# Bank Transaction: the owner's invoice check, editable after the line is submitted
BT_FIELDS = [
    {"fieldname": "sbi_check_sb", "label": "Invoice check (Lite ERP)", "fieldtype": "Section Break", "insert_after": "description", "collapsible": 0},
    {"fieldname": "sbi_check_status", "label": "Check Status", "fieldtype": "Select", "options": "\nMatched\nNo Invoice",
        "insert_after": "sbi_check_sb", "in_list_view": 1, "in_standard_filter": 1},
    {"fieldname": "sbi_match_doctype", "label": "Invoice Type", "fieldtype": "Link", "options": "DocType", "insert_after": "sbi_check_status"},
    {"fieldname": "sbi_match_name", "label": "Invoice", "fieldtype": "Dynamic Link", "options": "sbi_match_doctype", "insert_after": "sbi_match_doctype"},
    {"fieldname": "sbi_check_cb", "fieldtype": "Column Break", "insert_after": "sbi_match_name"},
    {"fieldname": "sbi_reason", "label": "No Invoice Reason", "fieldtype": "Data", "insert_after": "sbi_check_cb"},
    {"fieldname": "sbi_remarks", "label": "Remarks", "fieldtype": "Small Text", "insert_after": "sbi_reason"},
    {"fieldname": "sbi_checked_by", "label": "Checked By", "fieldtype": "Link", "options": "User", "insert_after": "sbi_remarks", "read_only": 1},
    {"fieldname": "sbi_checked_on", "label": "Checked On", "fieldtype": "Datetime", "insert_after": "sbi_checked_by", "read_only": 1},
    {"fieldname": "sbi_det_sb", "label": "Entry details (Lite ERP)", "fieldtype": "Section Break", "insert_after": "sbi_checked_on", "collapsible": 0},
    {"fieldname": "sbi_party_type", "label": "Paid to / received from", "fieldtype": "Data", "insert_after": "sbi_det_sb", "in_standard_filter": 1},
    {"fieldname": "sbi_party_doctype", "label": "Party Type", "fieldtype": "Data", "insert_after": "sbi_party_type"},
    {"fieldname": "sbi_party", "label": "Party", "fieldtype": "Data", "insert_after": "sbi_party_doctype"},
    {"fieldname": "sbi_party_name", "label": "Party Name", "fieldtype": "Data", "insert_after": "sbi_party", "in_list_view": 1},
    {"fieldname": "sbi_det_cb", "fieldtype": "Column Break", "insert_after": "sbi_party_name"},
    {"fieldname": "sbi_cost_center", "label": "Cost Center", "fieldtype": "Link", "options": "Cost Center", "insert_after": "sbi_det_cb", "in_standard_filter": 1},
    {"fieldname": "sbi_project", "label": "Project", "fieldtype": "Link", "options": "Project", "insert_after": "sbi_cost_center", "in_standard_filter": 1},
    {"fieldname": "sbi_purpose", "label": "Purpose", "fieldtype": "Data", "insert_after": "sbi_project"},
    {"fieldname": "sbi_inv_needed", "label": "Invoice Needed", "fieldtype": "Select", "options": "\nYes\nNo", "insert_after": "sbi_purpose"},
]
if frappe.db.exists("DocType", "Bank Transaction"):
    for f in BT_FIELDS:
        cf_name = "Bank Transaction-" + f["fieldname"]
        if frappe.db.exists("Custom Field", cf_name):
            continue
        row = {"doctype": "Custom Field", "dt": "Bank Transaction", "allow_on_submit": 1, "no_copy": 1}
        row.update(f)
        frappe.get_doc(row).insert(ignore_permissions=True)
        log("field added: " + cf_name)

# Project BOQ Item: Sl. No., description, type and remarks for BOQs typed or uploaded in Lite ERP
PBI_FIELDS = [
    {"fieldname": "sbi_sl_no", "label": "Sl. No.", "fieldtype": "Data", "insert_after": "stage", "columns": 1},
    {"fieldname": "sbi_description", "label": "Item Description", "fieldtype": "Small Text", "insert_after": "sbi_sl_no", "in_list_view": 1, "columns": 3},
    {"fieldname": "sbi_type", "label": "Type", "fieldtype": "Select", "insert_after": "sbi_description", "in_list_view": 1, "columns": 1,
        "options": "\nMaterial\nManpower\nEquipment\nTransport\nSubcontract\nOther"},
    {"fieldname": "sbi_remarks", "label": "Remarks", "fieldtype": "Small Text", "insert_after": "amount"},
]
if frappe.db.exists("DocType", "Project BOQ Item"):
    for f in PBI_FIELDS:
        cf_name = "Project BOQ Item-" + f["fieldname"]
        if frappe.db.exists("Custom Field", cf_name):
            continue
        row = {"doctype": "Custom Field", "dt": "Project BOQ Item"}
        row.update(f)
        frappe.get_doc(row).insert(ignore_permissions=True)
        log("field added: " + cf_name)

# one Site Activity per BOQ type: the whole line amount goes to that type in the budget
if frappe.db.exists("DocType", "Site Activity"):
    for pair in [["Material", "material_rate"], ["Manpower", "labour_rate"], ["Equipment", "equipment_rate"],
                 ["Transport", "other_rate"], ["Subcontract", "subcontract_rate"], ["Other", "other_rate"]]:
        an = "BOQ " + pair[0]
        if not frappe.db.exists("Site Activity", an):
            a = {"doctype": "Site Activity", "activity_name": an, "unit_rate": 1, "labour_rate": 0, "material_rate": 0,
                "equipment_rate": 0, "subcontract_rate": 0, "other_rate": 0}
            a[pair[1]] = 1
            frappe.get_doc(a).insert(ignore_permissions=True)
            log("activity added: " + an)

# ---------------------------------------------------------------- permission repair
# Once a doctype has ANY Custom DocPerm rows, ERPNext ignores its standard permissions. If those
# custom rows exist only at level 1 (used to hide fields such as wages), nobody can open the
# doctype at all - not even from the desk. Give such doctypes their level-0 rows back.
PERM_FIELDS = ["read", "write", "create", "delete", "submit", "cancel", "amend", "report", "export", "import",
    "print", "email", "share", "select"]
for dtn in frappe.db.sql("""select distinct parent from `tabCustom DocPerm`
        where parent not in (select parent from `tabCustom DocPerm` where ifnull(permlevel, 0)=0)"""):
    dtn = dtn[0]
    if not frappe.db.exists("DocType", dtn):
        continue
    added = []
    std = frappe.db.sql("select * from `tabDocPerm` where parent=%s and ifnull(permlevel, 0)=0", dtn, as_dict=1)
    have = []
    for p in std:
        row = {"doctype": "Custom DocPerm", "parent": dtn, "parenttype": "DocType", "parentfield": "permissions",
            "role": p.role, "permlevel": 0, "if_owner": p.if_owner or 0}
        for fld in PERM_FIELDS:
            if fld in p:
                row[fld] = p.get(fld) or 0
        frappe.get_doc(row).insert(ignore_permissions=True)
        have.append(p.role)
        added.append(p.role)
    # roles already trusted with level 1 also need to open the record
    for p in frappe.db.sql("select role, `write` from `tabCustom DocPerm` where parent=%s and permlevel=1 and `read`=1", dtn, as_dict=1):
        if p.role in have:
            continue
        frappe.get_doc({"doctype": "Custom DocPerm", "parent": dtn, "parenttype": "DocType", "parentfield": "permissions",
            "role": p.role, "permlevel": 0, "read": 1, "write": p.write or 0, "create": p.write or 0, "report": 1,
            "export": 1, "print": 1, "select": 1}).insert(ignore_permissions=True)
        have.append(p.role)
        added.append(p.role + " (read)")
    log("permissions repaired for " + dtn + ": level 0 for " + ", ".join(added))

# HR team must be able to open the site labour records too (Labour register, Labour punches)
for dtn in ["Labour", "Labour Attendance Log", "Site Shift"]:
    if not frappe.db.exists("DocType", dtn) or not frappe.db.exists("Role", "HR Manager"):
        continue
    if not frappe.db.exists("Custom DocPerm", {"parent": dtn}):
        # first custom row replaces the standard ones, so copy those over first
        for p in frappe.db.sql("select * from `tabDocPerm` where parent=%s", dtn, as_dict=1):
            row = {"doctype": "Custom DocPerm", "parent": dtn, "parenttype": "DocType", "parentfield": "permissions",
                "role": p.role, "permlevel": p.permlevel or 0, "if_owner": p.if_owner or 0}
            for fld in PERM_FIELDS:
                if fld in p:
                    row[fld] = p.get(fld) or 0
            frappe.get_doc(row).insert(ignore_permissions=True)
    levels = [0]
    for lv in frappe.db.sql("select distinct ifnull(permlevel, 0) from `tabCustom DocPerm` where parent=%s", dtn):
        if lv[0] not in levels:
            levels.append(lv[0])
    for hrr in ["HR Manager", "HR User"]:
        if not frappe.db.exists("Role", hrr):
            continue
        for lv in levels:
            if frappe.db.exists("Custom DocPerm", {"parent": dtn, "role": hrr, "permlevel": lv}):
                continue
            full = 1 if (hrr == "HR Manager" or lv == 0) else 0
            row = {"doctype": "Custom DocPerm", "parent": dtn, "parenttype": "DocType", "parentfield": "permissions",
                "role": hrr, "permlevel": lv, "read": 1, "write": full, "report": 1 if lv == 0 else 0}
            if lv == 0:
                row.update({"create": 1, "delete": 1 if hrr == "HR Manager" else 0, "export": 1, "print": 1, "email": 1, "share": 1, "select": 1})
            frappe.get_doc(row).insert(ignore_permissions=True)
            log("HR access added: " + dtn + " level " + str(lv) + " for " + hrr)

# ---------------------------------------------------------------- 1b. order lines: Sl. No. + MS (milestone) yes / no
ORDER_FIELDS = []
for dt in ["Sales Order Item", "Purchase Order Item", "Sales Invoice Item", "Purchase Invoice Item"]:
    order = dt in ("Sales Order Item", "Purchase Order Item")
    ORDER_FIELDS.append({"dt": dt, "fieldname": "sbi_sl_no", "label": "Sl. No.", "fieldtype": "Data", "insert_after": "item_code",
        "in_list_view": 1, "columns": 1, "length": 20})
    ORDER_FIELDS.append({"dt": dt, "fieldname": "sbi_ms", "label": "MS (milestone)", "fieldtype": "Check", "default": "1",
        "insert_after": "amount", "in_list_view": 1 if order else 0, "columns": 1, "read_only": 0 if order else 1,
        "description": "Ticked = billed by milestones. Not ticked = billed separately (non-MS bill)."})
ORDER_FIELDS.append({"dt": "Payment Schedule", "fieldname": "sbi_ms_percent", "label": "% of milestone work", "fieldtype": "Float",
    "insert_after": "invoice_portion", "read_only": 1, "precision": "4",
    "description": "The milestone % of the MS lines only (Lite ERP)."})
ORDER_FIELDS.append({"dt": "Purchase Invoice", "fieldname": "sbi_source_purchase_order", "label": "Source Purchase Order", "fieldtype": "Link",
    "options": "Purchase Order", "insert_after": "sbi_stage", "read_only": 1, "no_copy": 1})
ORDER_FIELDS.append({"dt": "Purchase Invoice", "fieldname": "sbi_source_payment_terms", "label": "Source Payment Term Rows", "fieldtype": "Small Text",
    "insert_after": "sbi_source_purchase_order", "read_only": 1, "hidden": 1, "no_copy": 1})
if not frappe.get_meta("Sales Invoice").has_field("sbi_source_sales_order"):
    ORDER_FIELDS.append({"dt": "Sales Invoice", "fieldname": "sbi_source_sales_order", "label": "Source Sales Order", "fieldtype": "Link",
        "options": "Sales Order", "insert_after": "project", "read_only": 1, "no_copy": 1})
    ORDER_FIELDS.append({"dt": "Sales Invoice", "fieldname": "sbi_source_payment_terms", "label": "Source Payment Term Rows", "fieldtype": "Small Text",
        "insert_after": "sbi_source_sales_order", "read_only": 1, "hidden": 1, "no_copy": 1})
if not frappe.get_meta("Sales Invoice").has_field("sbi_stage"):
    ORDER_FIELDS.append({"dt": "Sales Invoice", "fieldname": "sbi_stage", "label": "Stage / Milestone", "fieldtype": "Data", "insert_after": "project"})
# Tally: "Send" = send this one voucher to Tally on the connector's next run (Send to Tally in Lite ERP), whatever the sync direction
for tdt in ["Sales Invoice", "Purchase Invoice", "Payment Entry", "Journal Entry"]:
    cfn = frappe.db.get_value("Custom Field", {"dt": tdt, "fieldname": "tally_sync_status"}, "name")
    if cfn:
        topts = frappe.db.get_value("Custom Field", cfn, "options") or ""
        if "Send" not in topts.split("\n"):
            tcf = frappe.get_doc("Custom Field", cfn)
            tcf.options = topts.rstrip("\n") + "\nSend"
            tcf.description = "Blank = waiting to be sent (when Tally Settings sends ERPNext to Tally). Send = send this one now (Lite ERP). After fixing a Failed record set Retry. Skip = never send."
            tcf.save(ignore_permissions=True)
            log("Tally status: Send added on " + tdt)
# files attached in Lite ERP carry a kind: customer PO, quotation, drawing or other
if not frappe.db.exists("Custom Field", "File-sbi_doc_category"):
    frappe.get_doc({"doctype": "Custom Field", "dt": "File", "fieldname": "sbi_doc_category", "label": "Document kind (Lite ERP)",
        "fieldtype": "Select", "options": "\nCustomer PO\nQuotation\nDrawing\nOther", "insert_after": "file_name", "in_list_view": 1,
        "in_standard_filter": 1}).insert(ignore_permissions=True)
    log("File: document kind field added")
# password-locked attachments: the file is encrypted in the browser; these keep the flag and how to unlock it (salt, iv – never the password)
for lf in [{"fieldname": "sbi_protected", "label": "Locked with a password (Lite ERP)", "fieldtype": "Check", "insert_after": "sbi_doc_category", "read_only": 1},
           {"fieldname": "sbi_crypto", "label": "Lock details", "fieldtype": "Small Text", "insert_after": "sbi_protected", "read_only": 1, "hidden": 1}]:
    if not frappe.db.exists("Custom Field", "File-" + lf["fieldname"]):
        lfd = {"doctype": "Custom Field", "dt": "File"}
        lfd.update(lf)
        frappe.get_doc(lfd).insert(ignore_permissions=True)
        log("File: " + lf["fieldname"] + " field added")
# sales order milestones grouped by building: the building, its budget and the stage's % of that building
for bf in [{"fieldname": "sbi_building", "label": "Building", "fieldtype": "Data", "insert_after": "sbi_stage", "in_list_view": 1, "columns": 2},
           {"fieldname": "sbi_building_percent", "label": "% of building", "fieldtype": "Percent", "insert_after": "sbi_building"},
           {"fieldname": "sbi_building_budget", "label": "Building budget", "fieldtype": "Currency", "insert_after": "sbi_building_percent"}]:
    if frappe.db.exists("DocType", "Payment Schedule") and not frappe.db.exists("Custom Field", "Payment Schedule-" + bf["fieldname"]):
        bfd = {"doctype": "Custom Field", "dt": "Payment Schedule", "allow_on_submit": 1}
        bfd.update(bf)
        if bf["insert_after"] == "sbi_stage" and not frappe.get_meta("Payment Schedule").has_field("sbi_stage"):
            bfd["insert_after"] = "description"
        frappe.get_doc(bfd).insert(ignore_permissions=True)
        log("Payment Schedule: " + bf["fieldname"] + " field added")
# milestone sets typed in Lite ERP and saved for future orders
ORDER_FIELDS.append({"dt": "Payment Terms Template", "fieldname": "sbi_ms_set", "label": "Lite ERP milestone set", "fieldtype": "Check", "default": "0",
    "insert_after": "template_name", "in_list_view": 1, "in_standard_filter": 1,
    "description": "Saved from Lite ERP (Save these milestones for future use). Shown first under Bring in from."})
# CRM: leads, opportunities and quotations can belong to a project (extra work, change orders, repeat orders)
for pair in [["Lead", "company_name"], ["Opportunity", "party_name"], ["Quotation", "party_name"]]:
    ORDER_FIELDS.append({"dt": pair[0], "fieldname": "sbi_project", "label": "Project", "fieldtype": "Link", "options": "Project",
        "insert_after": pair[1], "in_standard_filter": 1, "search_index": 1,
        "description": "Fill when this enquiry is for an existing project (extra work, change order)."})
# CRM lead: the construction work asked for (one row per building / structure: type of work, L x W x H, area)
LS_DT = "SBI Lead Structure"
if not frappe.db.exists("DocType", LS_DT):
    frappe.get_doc({"doctype": "DocType", "name": LS_DT, "module": "SBI Projects" if frappe.db.exists("Module Def", "SBI Projects") else "CRM",
        "custom": 1, "istable": 1, "editable_grid": 1,
        "fields": [
            {"fieldname": "structure", "label": "Building / structure", "fieldtype": "Data", "in_list_view": 1, "columns": 2},
            {"fieldname": "work_type", "label": "Type of work", "fieldtype": "Select", "options": "Civil\nPEB\nCivil + PEB\nOthers", "in_list_view": 1, "columns": 1},
            {"fieldname": "work_other", "label": "Other work (what)", "fieldtype": "Data"},
            {"fieldname": "unit", "label": "Unit", "fieldtype": "Select", "options": "ft\nm", "default": "ft"},
            {"fieldname": "length", "label": "Length", "fieldtype": "Float", "in_list_view": 1, "columns": 1},
            {"fieldname": "width", "label": "Width", "fieldtype": "Float", "in_list_view": 1, "columns": 1},
            {"fieldname": "height", "label": "Height", "fieldtype": "Float", "in_list_view": 1, "columns": 1},
            {"fieldname": "area_sqft", "label": "Area (sq ft)", "fieldtype": "Float", "in_list_view": 1, "columns": 1},
            {"fieldname": "remarks", "label": "Remarks", "fieldtype": "Data", "in_list_view": 1, "columns": 2},
        ]}).insert(ignore_permissions=True)
    log("doctype added: " + LS_DT)
for lf in [
    {"fieldname": "sbi_work_sb", "label": "Construction work", "fieldtype": "Section Break", "insert_after": "sbi_project", "collapsible": 0},
    {"fieldname": "sbi_work_type", "label": "Type of work", "fieldtype": "Data", "insert_after": "sbi_work_sb", "read_only": 1, "in_list_view": 1, "in_standard_filter": 1},
    {"fieldname": "sbi_total_sqft", "label": "Total area (sq ft)", "fieldtype": "Float", "insert_after": "sbi_work_type", "read_only": 1},
    {"fieldname": "sbi_structures", "label": "Buildings / structures", "fieldtype": "Table", "options": LS_DT, "insert_after": "sbi_total_sqft"},
    # from the old marketing register: enquiry details, second contact, reference, architect
    {"fieldname": "sbi_enq_sb", "label": "Enquiry details", "fieldtype": "Section Break", "insert_after": "sbi_structures"},
    {"fieldname": "sbi_project_title", "label": "Project / enquiry name", "fieldtype": "Data", "insert_after": "sbi_enq_sb", "in_list_view": 0},
    {"fieldname": "sbi_enquiry_date", "label": "Enquiry date", "fieldtype": "Date", "insert_after": "sbi_project_title"},
    {"fieldname": "sbi_old_ref_no", "label": "Old enquiry / project ID", "fieldtype": "Data", "insert_after": "sbi_enquiry_date", "description": "EQ001-23/24 or CRN-A0001 from the old Excel register"},
    {"fieldname": "sbi_enq_cb", "fieldtype": "Column Break", "insert_after": "sbi_old_ref_no"},
    {"fieldname": "sbi_contact2_name", "label": "Second contact person", "fieldtype": "Data", "insert_after": "sbi_enq_cb"},
    {"fieldname": "sbi_contact2_mobile", "label": "Second contact mobile", "fieldtype": "Data", "insert_after": "sbi_contact2_name"},
    {"fieldname": "sbi_ref_sb", "label": "Reference (how the lead came)", "fieldtype": "Section Break", "insert_after": "sbi_contact2_mobile"},
    {"fieldname": "sbi_ref_type", "label": "Lead came through", "fieldtype": "Select", "insert_after": "sbi_ref_sb", "in_standard_filter": 1,
        "options": "\nReference / friend\nBNI\nSEO / Website\nGoogle / Social media\nExisting customer\nArchitect / Consultant\nDirect / Walk-in\nPhone call\nOther"},
    {"fieldname": "sbi_ref_name", "label": "Referred by (name)", "fieldtype": "Data", "insert_after": "sbi_ref_type"},
    {"fieldname": "sbi_ref_mobile", "label": "Referrer mobile", "fieldtype": "Data", "insert_after": "sbi_ref_name"},
    {"fieldname": "sbi_ref_cb", "fieldtype": "Column Break", "insert_after": "sbi_ref_mobile"},
    {"fieldname": "sbi_architect_name", "label": "Architect / consultant", "fieldtype": "Data", "insert_after": "sbi_ref_cb"},
    {"fieldname": "sbi_architect_mobile", "label": "Architect mobile", "fieldtype": "Data", "insert_after": "sbi_architect_name"},
    {"fieldname": "sbi_architect_email", "label": "Architect email", "fieldtype": "Data", "options": "Email", "insert_after": "sbi_architect_mobile"},
    {"fieldname": "sbi_lead_remarks", "label": "Remarks", "fieldtype": "Small Text", "insert_after": "sbi_architect_email"},
]:
    ORDER_FIELDS.append(dict(lf, dt="Lead"))
# the admin's test employee (for checking SBI Office / Lite ERP): hidden from everyone except Administrator, never counted
ORDER_FIELDS.append({"dt": "Employee", "fieldname": "sbi_test_employee", "label": "Test employee (Administrator only – not counted)", "fieldtype": "Check",
    "insert_after": "status", "read_only": 1, "no_copy": 1, "print_hide": 1})
TEST_HIDE = [["Employee", "ifnull(`tabEmployee`.`sbi_test_employee`, 0) = 0"]]
for dt_ in ["Employee Checkin", "Attendance", "Leave Application", "Attendance Request", "Employee Advance", "Expense Claim", "Salary Slip",
        "Shift Assignment", "Leave Allocation", "Compensatory Leave Request", "Salary Structure Assignment", "Appointment Letter"]:
    TEST_HIDE.append([dt_, "ifnull(`tab" + dt_ + "`.`employee`, '') not in (select name from `tabEmployee` where sbi_test_employee = 1)"])
# SBI Office: a phone stays signed in until "Log out" (only a hash of the phone's key is kept)
DL_DT = "SBI Device Login"
if not frappe.db.exists("DocType", DL_DT):
    frappe.get_doc({"doctype": "DocType", "name": DL_DT, "module": "SBI Projects" if frappe.db.exists("Module Def", "SBI Projects") else "Core",
        "custom": 1, "autoname": "hash", "track_changes": 0,
        "fields": [
            {"fieldname": "user", "label": "User", "fieldtype": "Link", "options": "User", "in_list_view": 1, "reqd": 1, "in_standard_filter": 1},
            {"fieldname": "device", "label": "Phone / browser", "fieldtype": "Data", "in_list_view": 1},
            {"fieldname": "last_used", "label": "Last used", "fieldtype": "Datetime", "in_list_view": 1},
            {"fieldname": "token_hash", "label": "Key (hash)", "fieldtype": "Data", "unique": 1, "hidden": 1},
            {"fieldname": "password_changed", "label": "Password stamp", "fieldtype": "Data", "hidden": 1},
        ],
        "permissions": [{"role": "System Manager", "read": 1, "delete": 1, "report": 1, "export": 1}]}).insert(ignore_permissions=True)
    log("doctype added: " + DL_DT + " (delete a row to sign that phone out)")
# Project made in Lite ERP: project ID, customer GSTIN, addresses, site GPS link, budget per head (with its own cost center)
PB_DT = "SBI Project Budget Line"
if not frappe.db.exists("DocType", PB_DT):
    frappe.get_doc({"doctype": "DocType", "name": PB_DT, "module": "SBI Projects" if frappe.db.exists("Module Def", "SBI Projects") else "Projects",
        "custom": 1, "istable": 1, "editable_grid": 1,
        "fields": [
            {"fieldname": "head", "label": "Budget head", "fieldtype": "Data", "in_list_view": 1, "columns": 2, "reqd": 1},
            {"fieldname": "cost_center", "label": "Cost center", "fieldtype": "Link", "options": "Cost Center", "in_list_view": 1, "columns": 3},
            {"fieldname": "amount", "label": "Budget amount", "fieldtype": "Currency", "in_list_view": 1, "columns": 2},
            {"fieldname": "remarks", "label": "Remarks", "fieldtype": "Data", "in_list_view": 1, "columns": 3},
        ]}).insert(ignore_permissions=True)
    log("doctype added: " + PB_DT)
for pf_ in [
    {"fieldname": "sbi_project_code", "label": "Project ID", "fieldtype": "Data", "insert_after": "project_name", "in_list_view": 1, "in_standard_filter": 1,
        "description": "e.g. CP049 – also the start of the project's cost centers"},
    {"fieldname": "sbi_lite_sb", "label": "Customer and addresses", "fieldtype": "Section Break", "insert_after": "sbi_site_address", "collapsible": 1},
    {"fieldname": "sbi_customer_gstin", "label": "Customer GSTIN", "fieldtype": "Data", "insert_after": "sbi_lite_sb"},
    {"fieldname": "sbi_billing_address", "label": "Billing address (GST)", "fieldtype": "Link", "options": "Address", "insert_after": "sbi_customer_gstin"},
    {"fieldname": "sbi_consignee_address", "label": "Consignee address", "fieldtype": "Link", "options": "Address", "insert_after": "sbi_billing_address"},
    {"fieldname": "sbi_lite_cb", "fieldtype": "Column Break", "insert_after": "sbi_consignee_address"},
    {"fieldname": "sbi_site_address_name", "label": "Site address", "fieldtype": "Link", "options": "Address", "insert_after": "sbi_lite_cb"},
    {"fieldname": "sbi_site_gps_link", "label": "Site GPS link", "fieldtype": "Data", "options": "URL", "insert_after": "sbi_site_address_name"},
    {"fieldname": "sbi_lead", "label": "CRM lead", "fieldtype": "Link", "options": "Lead", "insert_after": "sbi_site_gps_link"},
    {"fieldname": "sbi_budget_sb", "label": "Budget by head", "fieldtype": "Section Break", "insert_after": "sbi_lead", "collapsible": 1},
    {"fieldname": "sbi_budget", "label": "Budget", "fieldtype": "Table", "options": PB_DT, "insert_after": "sbi_budget_sb"},
]:
    ORDER_FIELDS.append(dict(pf_, dt="Project"))
# SBI Office app 1.2: a notification is rung on the phone once
ORDER_FIELDS.append({"dt": "Notification Log", "fieldname": "sbi_pushed", "label": "Sent to the SBI Office app", "fieldtype": "Check", "read_only": 1, "hidden": 1, "no_copy": 1})
# bank account: what the account is used for (purchase, sales, site expense, salary ...; own words allowed)
ORDER_FIELDS.append({"dt": "Bank Account", "fieldname": "sbi_stmt_template", "label": "Statement layout (learnt from the bank's file)", "fieldtype": "Long Text",
    "insert_after": "account_type", "hidden": 1, "no_copy": 1, "print_hide": 1})
ORDER_FIELDS.append({"dt": "Bank Account", "fieldname": "sbi_stmt_periods", "label": "Statement periods uploaded", "fieldtype": "Long Text",
    "insert_after": "account_type", "hidden": 1, "no_copy": 1, "print_hide": 1})
ORDER_FIELDS.append({"dt": "Bank Account", "fieldname": "sbi_purposes", "label": "Used for (purpose)", "fieldtype": "Small Text", "insert_after": "account_type"})
# milestones typed in Lite ERP but not finished yet (saved as pending, applied when they add up)
ORDER_FIELDS.append({"dt": "Sales Order", "fieldname": "sbi_ms_pending", "label": "Milestones pending (Lite ERP)", "fieldtype": "Long Text",
    "insert_after": "payment_schedule", "hidden": 1, "allow_on_submit": 1, "no_copy": 1, "print_hide": 1})
for f in ORDER_FIELDS:
    cf_name = f["dt"] + "-" + f["fieldname"]
    if frappe.db.exists("Custom Field", cf_name):
        log("field exists: " + cf_name)
        continue
    row = {"doctype": "Custom Field"}
    row.update(f)
    frappe.get_doc(row).insert(ignore_permissions=True)
    log("field added: " + cf_name)

# list views: HR and others do not see the test employee or anything of it (Administrator sees everything)
for th in TEST_HIDE:
    if not frappe.db.exists("DocType", th[0]):
        continue
    if th[0] != "Employee" and not frappe.get_meta(th[0]).has_field("employee"):
        continue
    sname = "SBI Hide Test Employee - " + th[0]
    body = "conditions = \"\" if user == \"Administrator\" else \"" + th[1].replace("\"", "\\\"") + "\""
    if frappe.db.exists("Server Script", sname):
        if frappe.db.get_value("Server Script", sname, "script") != body:
            frappe.db.set_value("Server Script", sname, "script", body)
    elif not frappe.db.get_value("Server Script", {"script_type": "Permission Query", "reference_doctype": th[0], "disabled": 0}, "name"):
        pq = frappe.new_doc("Server Script")
        pq.name = sname
        pq.script_type = "Permission Query"
        pq.reference_doctype = th[0]
        pq.script = body
        pq.disabled = 0
        pq.insert(ignore_permissions=True)
        log("hidden from lists (except Administrator): test employee in " + th[0])
    else:
        log("NOTE: " + th[0] + " already has another list rule – test employee not hidden there")
if frappe.get_meta("Employee").has_field("sbi_test_employee") and not frappe.db.get_value("Employee", {"sbi_test_employee": 1}, "name"):
    if frappe.db.get_value("Employee", {"user_id": "Administrator"}, "name"):
        log("test employee: Administrator is already linked to an employee – not made")
    else:
        tco = frappe.db.get_single_value("Global Defaults", "default_company") or frappe.db.get_value("Company", {}, "name")
        te = frappe.new_doc("Employee")
        te.first_name = "Test"
        te.last_name = "Employee (Admin)"
        te.gender = "Male" if frappe.db.exists("Gender", "Male") else frappe.db.get_value("Gender", {}, "name")
        te.date_of_birth = "1990-01-01"
        te.date_of_joining = "2026-01-01"
        te.company = tco
        te.status = "Active"
        te.user_id = "Administrator"
        te.sbi_test_employee = 1
        if te.meta.has_field("sbi_punch_anywhere"):
            te.sbi_punch_anywhere = 1
        te.name = "HR-EMP-TEST"
        te.flags.name_set = True
        te.flags.ignore_permissions = True
        te.insert(ignore_permissions=True)
        log("test employee made: " + te.name + " (login Administrator; only Administrator sees it)")

# HR: salary month + office location (HR Settings) and office punch details (Employee Checkin)
HR_FIELDS = [
    {"dt": "HR Settings", "fieldname": "sbi_lite_hr_sb", "label": "Lite ERP: salary month and office punch", "fieldtype": "Section Break", "insert_after": None, "collapsible": 0},
    {"dt": "HR Settings", "fieldname": "sbi_salary_start_day", "label": "Salary month starts on day", "fieldtype": "Int", "default": "1", "insert_after": "sbi_lite_hr_sb",
        "description": "1 = calendar month (1st to last day). 26 = 26th to 25th of next month."},
    {"dt": "HR Settings", "fieldname": "sbi_full_day_hours", "label": "Full day (hours)", "fieldtype": "Float", "default": "8", "insert_after": "sbi_salary_start_day"},
    {"dt": "HR Settings", "fieldname": "sbi_half_day_hours", "label": "Half day (hours)", "fieldtype": "Float", "default": "4", "insert_after": "sbi_full_day_hours"},
    {"dt": "HR Settings", "fieldname": "sbi_lite_hr_cb", "fieldtype": "Column Break", "insert_after": "sbi_half_day_hours"},
    {"dt": "HR Settings", "fieldname": "sbi_office_name", "label": "Office name", "fieldtype": "Data", "insert_after": "sbi_lite_hr_cb"},
    {"dt": "HR Settings", "fieldname": "sbi_office_latitude", "label": "Office latitude", "fieldtype": "Float", "precision": "7", "insert_after": "sbi_office_name"},
    {"dt": "HR Settings", "fieldname": "sbi_office_longitude", "label": "Office longitude", "fieldtype": "Float", "precision": "7", "insert_after": "sbi_office_latitude"},
    {"dt": "HR Settings", "fieldname": "sbi_office_radius", "label": "Office area (metres)", "fieldtype": "Int", "default": "200", "insert_after": "sbi_office_longitude"},
    {"dt": "HR Settings", "fieldname": "sbi_block_outside", "label": "Allow punch only inside the office area", "fieldtype": "Check", "default": "1", "insert_after": "sbi_office_radius",
        "description": "Staff marked “Can punch anywhere” on their Employee record are not blocked."},
    {"dt": "HR Settings", "fieldname": "sbi_office_in_time", "label": "Office starts at", "fieldtype": "Time", "default": "09:30:00", "insert_after": "sbi_block_outside"},
    {"dt": "HR Settings", "fieldname": "sbi_office_out_time", "label": "Office ends at", "fieldtype": "Time", "default": "18:30:00", "insert_after": "sbi_office_in_time"},
    {"dt": "HR Settings", "fieldname": "sbi_late_grace", "label": "Late after (minutes of grace)", "fieldtype": "Int", "default": "10", "insert_after": "sbi_office_out_time"},
    {"dt": "HR Settings", "fieldname": "sbi_reminder_minutes", "label": "Punch reminder (minutes before)", "fieldtype": "Int", "default": "10", "insert_after": "sbi_late_grace",
        "description": "SBI Office reminds staff this many minutes before the office start and end time. 0 = no reminders."},
    {"dt": "Employee", "fieldname": "sbi_punch_anywhere", "label": "Can punch anywhere (SBI Office)", "fieldtype": "Check", "default": "0", "insert_after": "user_id",
        "description": "Tick for field staff who punch outside the office area."},
    {"dt": "Employee", "fieldname": "sbi_face_front", "label": "Face photo – front (SBI Office)", "fieldtype": "Attach Image", "insert_after": "sbi_punch_anywhere",
        "description": "Taken once in the SBI Office app. Clear all three to let the employee take them again."},
    {"dt": "Employee", "fieldname": "sbi_face_left", "label": "Face photo – left", "fieldtype": "Attach Image", "insert_after": "sbi_face_front"},
    {"dt": "Employee", "fieldname": "sbi_face_right", "label": "Face photo – right", "fieldtype": "Attach Image", "insert_after": "sbi_face_left"},
    {"dt": "Employee", "fieldname": "sbi_face_on", "label": "Face photos taken on", "fieldtype": "Datetime", "insert_after": "sbi_face_right", "read_only": 1},
    {"dt": "Employee Checkin", "fieldname": "sbi_address", "label": "Place (street, area, city)", "fieldtype": "Small Text", "insert_after": "sbi_remarks", "read_only": 1},
    {"dt": "Employee Checkin", "fieldname": "sbi_punch_sb", "label": "Office punch", "fieldtype": "Section Break", "insert_after": "longitude", "collapsible": 0},
    {"dt": "Employee Checkin", "fieldname": "sbi_photo", "label": "Punch photo", "fieldtype": "Attach Image", "insert_after": "sbi_punch_sb", "read_only": 1},
    {"dt": "Employee Checkin", "fieldname": "sbi_source", "label": "Source", "fieldtype": "Data", "insert_after": "sbi_photo", "read_only": 1},
    {"dt": "Employee Checkin", "fieldname": "sbi_punch_cb", "fieldtype": "Column Break", "insert_after": "sbi_source"},
    {"dt": "Employee Checkin", "fieldname": "sbi_distance", "label": "Distance from office (m)", "fieldtype": "Float", "insert_after": "sbi_punch_cb", "read_only": 1, "in_list_view": 1},
    {"dt": "Employee Checkin", "fieldname": "sbi_within", "label": "Inside office area", "fieldtype": "Check", "default": "1", "insert_after": "sbi_distance", "read_only": 1, "in_list_view": 1},
    {"dt": "Employee Checkin", "fieldname": "sbi_accuracy", "label": "GPS accuracy (m)", "fieldtype": "Float", "insert_after": "sbi_within", "read_only": 1},
    {"dt": "Employee Checkin", "fieldname": "sbi_remarks", "label": "Reason (if outside)", "fieldtype": "Small Text", "insert_after": "sbi_accuracy", "read_only": 1},
    # face check: the face "fingerprint" (128 numbers per photo) kept with the employee, and how well each punch selfie matched it
    {"dt": "Employee", "fieldname": "sbi_face_desc", "label": "Face check data (SBI Office)", "fieldtype": "Long Text", "insert_after": "sbi_face_on",
        "read_only": 1, "hidden": 1, "no_copy": 1, "print_hide": 1},
    {"dt": "Employee Checkin", "fieldname": "sbi_face_match", "label": "Face check", "fieldtype": "Data", "insert_after": "sbi_remarks", "read_only": 1, "in_list_view": 1,
        "in_standard_filter": 1},
    {"dt": "Employee Checkin", "fieldname": "sbi_face_distance", "label": "Face difference (0 = same, above 0.55 = not the same)", "fieldtype": "Float",
        "insert_after": "sbi_face_match", "read_only": 1, "precision": "3"},
]
for f in HR_FIELDS:
    if not frappe.db.exists("DocType", f["dt"]):
        log("skipped (no " + f["dt"] + "): " + f["fieldname"])
        continue
    cf_name = f["dt"] + "-" + f["fieldname"]
    if frappe.db.exists("Custom Field", cf_name):
        log("field exists: " + cf_name)
        continue
    row = {"doctype": "Custom Field"}
    row.update(f)
    if not row.get("insert_after"):
        flds = frappe.get_meta(f["dt"]).fields
        row["insert_after"] = flds[-1].fieldname if flds else None
    if f["dt"] == "Employee Checkin" and f["fieldname"] == "sbi_punch_sb" and not frappe.get_meta("Employee Checkin").has_field("longitude"):
        row["insert_after"] = "time"
    frappe.get_doc(row).insert(ignore_permissions=True)
    log("field added: " + cf_name)

module = "SBI Projects" if frappe.db.exists("Module Def", "SBI Projects") else "Accounts"
# ---------------------------------------------------------------- staff: logins by user id, self-service requests, letters
STAFF_ROLE = "SBI Staff"
# "SBI CRM": Lite ERP shows only the CRM menu (with Sales User for the document rights), not the Sales menu
# a staff login with this role sees the amounts of purchase documents (orders, bills, Tally expenses) – everything else stays hidden
if not frappe.db.exists("Role", "SBI Purchase Amounts"):
    frappe.get_doc({"doctype": "Role", "role_name": "SBI Purchase Amounts", "desk_access": 1}).insert(ignore_permissions=True)
    log("role added: SBI Purchase Amounts")
if not frappe.db.exists("Role", "SBI CRM"):
    frappe.get_doc({"doctype": "Role", "role_name": "SBI CRM", "desk_access": 1}).insert(ignore_permissions=True)
    log("role added: SBI CRM")
if not frappe.db.exists("Role", STAFF_ROLE):
    frappe.get_doc({"doctype": "Role", "role_name": STAFF_ROLE, "desk_access": 1}).insert(ignore_permissions=True)
    log("role added: " + STAFF_ROLE)
for r in [STAFF_ROLE, "SBI CRM", "Employee", "Employee Self Service", "Sales User", "Sales Manager", "Purchase User", "Purchase Manager", "Projects User", "Projects Manager"]:
    if frappe.db.exists("Role", r) and r not in roles:
        roles.append(r)

STAFF_FIELDS = [
    {"dt": "User", "fieldname": "sbi_must_change_password", "label": "Must change password at next login (Lite ERP)", "fieldtype": "Check", "default": "0", "insert_after": "enabled",
        "description": "Set when HR gives a login with the default password. Cleared when the person sets their own password."},
    {"dt": "Attendance Request", "fieldname": "sbi_status", "label": "HR decision", "fieldtype": "Select", "options": "\nPending\nApproved\nRejected", "insert_after": "explanation",
        "in_list_view": 1, "in_standard_filter": 1},
    {"dt": "Attendance Request", "fieldname": "sbi_hr_remarks", "label": "HR remarks", "fieldtype": "Small Text", "insert_after": "sbi_status"},
]
for f in STAFF_FIELDS:
    if not frappe.db.exists("DocType", f["dt"]):
        continue
    cf_name = f["dt"] + "-" + f["fieldname"]
    if frappe.db.exists("Custom Field", cf_name):
        log("field exists: " + cf_name)
        continue
    row = {"doctype": "Custom Field"}
    row.update(f)
    if not frappe.get_meta(f["dt"]).has_field(row["insert_after"]):
        flds = frappe.get_meta(f["dt"]).fields
        row["insert_after"] = flds[-1].fieldname if flds else None
    frappe.get_doc(row).insert(ignore_permissions=True)
    log("field added: " + cf_name)

# more reasons for attendance requests (only "Work From Home" is marked WFH, all others are marked Present); no shifts for office staff
PROPS = [
    ["Attendance Request", "reason", "options", "Work From Home\nOn Duty\nForgot to Punch\nClient / Site Visit\nOfficial Travel\nTraining / Meeting Outside\nMobile / GPS Problem\nOther", "Text"],
    ["Employee", "default_shift", "hidden", "1", "Check"],
    ["Attendance Request", "shift", "hidden", "1", "Check"],
    ["Employee", "employee_number", "label", "Employee ID No.", "Data"],
    # Payment Due Date is not used by Shiv Bharat: hidden on sales invoices (ERPNext still fills it with the posting date by itself)
    ["Sales Invoice", "due_date", "hidden", "1", "Check"],
    # lead report view: the columns the sales team reads
    ["Lead", "company_name", "in_list_view", "1", "Check"],
    ["Lead", "mobile_no", "in_list_view", "1", "Check"],
    ["Lead", "city", "in_list_view", "1", "Check"],
    ["Lead", "sbi_lead_stage", "in_list_view", "1", "Check"],
    ["Lead", "sbi_lead_stage", "in_standard_filter", "1", "Check"],
    ["Lead", "sbi_total_sqft", "in_list_view", "1", "Check"],
    ["Lead", "sbi_next_followup", "in_list_view", "1", "Check"],
    ["Lead", "lead_owner", "in_list_view", "1", "Check"],
    ["Sales Invoice", "due_date", "in_list_view", "0", "Check"],
    ["Sales Invoice", "due_date", "in_standard_filter", "0", "Check"],
    ["Sales Invoice", "due_date", "print_hide", "1", "Check"],
]
for pp in PROPS:
    if not frappe.db.exists("DocType", pp[0]) or not frappe.get_meta(pp[0]).has_field(pp[1]):
        continue
    psn = pp[0] + "-" + pp[1] + "-" + pp[2]
    if frappe.db.exists("Property Setter", psn):
        ps = frappe.get_doc("Property Setter", psn)
        ps.value = pp[3]
        ps.save(ignore_permissions=True)
    else:
        frappe.get_doc({"doctype": "Property Setter", "doctype_or_field": "DocField", "doc_type": pp[0], "field_name": pp[1],
            "property": pp[2], "property_type": pp[4], "value": pp[3]}).insert(ignore_permissions=True)
    log("property set: " + psn)

# purchase order form in 8 numbered parts (Lite ERP shows only these; "Show all fields" shows the rest below them)
PO_LAYOUT = [
    ["sbi_po_s1", "Section Break", "1. Vendor / supplier"], "supplier", "supplier_name", "supplier_gstin", "gst_category",
    ["sbi_po_c1", "Column Break", ""], "supplier_address", "address_display", "contact_person", "contact_display", "contact_mobile", "contact_email",
    ["sbi_po_s2", "Section Break", "2. Site – where to send (SBI address)"], "shipping_address", "shipping_address_display", "set_warehouse", "schedule_date",
    ["sbi_po_c2", "Column Break", ""], "billing_address", "billing_address_display", "company_gstin", "place_of_supply",
    ["sbi_po_s3", "Section Break", "3. Items to purchase"], "items", "total_qty", "total",
    ["sbi_po_s4", "Section Break", "4. Discount"], "apply_discount_on", "additional_discount_percentage", "discount_amount",
    ["sbi_po_s5", "Section Break", "5. Tax (filled by itself from the GST template)"], "taxes_and_charges", "tax_category", "taxes",
    ["sbi_po_s6", "Section Break", "6. Amount summary"], "net_total", "total_taxes_and_charges", ["sbi_po_c6", "Column Break", ""],
    "rounding_adjustment", "grand_total", "rounded_total", "in_words",
    ["sbi_po_s7", "Section Break", "7. Terms – payment schedule and terms & conditions"], "sbi_po_terms_btns", "payment_terms_template", "payment_schedule",
    "tc_name", "terms",
    ["sbi_po_s8", "Section Break", "8. Other details – project, cost center, date"], "project", "cost_center", "transaction_date", ["sbi_po_c8", "Column Break", ""],
    "company", "naming_series", "order_confirmation_no", "order_confirmation_date", "sbi_fab_category", "is_reverse_charge",
]
if frappe.db.exists("DocType", "Purchase Order"):
    prev = "supplier_section"
    for it in PO_LAYOUT:
        if isinstance(it, list):
            cfn = "Purchase Order-" + it[0]
            if not frappe.db.exists("Custom Field", cfn):
                frappe.get_doc({"doctype": "Custom Field", "dt": "Purchase Order", "fieldname": it[0], "label": it[2], "fieldtype": it[1],
                    "insert_after": prev}).insert(ignore_permissions=True)
            else:
                frappe.db.set_value("Custom Field", cfn, "label", it[2])
            prev = it[0]
    if not frappe.db.exists("Custom Field", "Purchase Order-sbi_po_terms_btns"):
        frappe.get_doc({"doctype": "Custom Field", "dt": "Purchase Order", "fieldname": "sbi_po_terms_btns", "label": "Add terms", "fieldtype": "HTML",
            "insert_after": "sbi_po_s7"}).insert(ignore_permissions=True)
    pom = frappe.get_meta("Purchase Order")
    have = [f.fieldname for f in pom.fields]
    want = []
    for it in PO_LAYOUT:
        fn = it[0] if isinstance(it, list) else it
        if fn in have and fn not in want:
            want.append(fn)
    rest = []
    for fn in have:
        if fn not in want:
            rest.append(fn)
    order = json.dumps(want + rest)
    psn = frappe.db.get_value("Property Setter", {"doc_type": "Purchase Order", "property": "field_order", "doctype_or_field": "DocType"}, "name")
    if psn:
        frappe.db.set_value("Property Setter", psn, "value", order)
    else:
        frappe.get_doc({"doctype": "Property Setter", "doctype_or_field": "DocType", "doc_type": "Purchase Order", "property": "field_order",
            "property_type": "Data", "value": order}).insert(ignore_permissions=True)
    log("purchase order form: 8 numbered parts (" + str(len(want)) + " boxes in order)")

# web push (iPhone Home Screen app / browsers): the site's key pair and each browser's subscription
if not frappe.db.exists("DocType", "SBI Push Settings"):
    frappe.get_doc({"doctype": "DocType", "name": "SBI Push Settings", "module": module, "custom": 1, "issingle": 1,
        "fields": [
            {"fieldname": "vapid_public", "label": "Public key (VAPID)", "fieldtype": "Data", "read_only": 1},
            {"fieldname": "vapid_private", "label": "Private key (VAPID)", "fieldtype": "Password", "read_only": 1},
        ],
        "permissions": [{"role": "System Manager", "read": 1, "write": 1}]}).insert(ignore_permissions=True)
    log("doctype added: SBI Push Settings")
if not frappe.db.exists("DocType", "SBI Push Subscription"):
    frappe.get_doc({"doctype": "DocType", "name": "SBI Push Subscription", "module": module, "custom": 1, "autoname": "hash",
        "fields": [
            {"fieldname": "user", "label": "User", "fieldtype": "Link", "options": "User", "reqd": 1, "in_list_view": 1, "in_standard_filter": 1},
            {"fieldname": "user_agent", "label": "Phone / browser", "fieldtype": "Data", "in_list_view": 1},
            {"fieldname": "last_sent", "label": "Last sent", "fieldtype": "Datetime", "read_only": 1, "in_list_view": 1},
            {"fieldname": "last_error", "label": "Last error", "fieldtype": "Data", "read_only": 1},
            {"fieldname": "endpoint", "label": "Endpoint", "fieldtype": "Small Text", "reqd": 1},
            {"fieldname": "p256dh", "label": "Key", "fieldtype": "Data"},
            {"fieldname": "auth", "label": "Auth", "fieldtype": "Data"},
        ],
        "permissions": [{"role": "System Manager", "read": 1, "write": 1, "create": 1, "delete": 1, "report": 1}]}).insert(ignore_permissions=True)
    log("doctype added: SBI Push Subscription")

# employee detail changes waiting for HR
CR_DT = "SBI Employee Change Request"
if not frappe.db.exists("DocType", CR_DT):
    frappe.get_doc({"doctype": "DocType", "name": CR_DT, "module": module, "custom": 1, "autoname": "ECR-.#####", "naming_rule": "Expression (old style)",
        "title_field": "employee_name", "track_changes": 1, "sort_field": "creation", "sort_order": "DESC",
        "fields": [
            {"fieldname": "employee", "label": "Employee", "fieldtype": "Link", "options": "Employee", "reqd": 1, "in_list_view": 1, "in_standard_filter": 1},
            {"fieldname": "employee_name", "label": "Employee name", "fieldtype": "Data", "in_list_view": 1},
            {"fieldname": "status", "label": "Status", "fieldtype": "Select", "options": "Pending\nApproved\nRejected", "default": "Pending", "in_list_view": 1, "in_standard_filter": 1},
            {"fieldname": "summary", "label": "What changes", "fieldtype": "Data", "in_list_view": 1},
            {"fieldname": "cb1", "fieldtype": "Column Break"},
            {"fieldname": "reviewed_by", "label": "Checked by", "fieldtype": "Link", "options": "User", "read_only": 1},
            {"fieldname": "reviewed_on", "label": "Checked on", "fieldtype": "Datetime", "read_only": 1},
            {"fieldname": "hr_remarks", "label": "HR remarks", "fieldtype": "Small Text"},
            {"fieldname": "sb1", "fieldtype": "Section Break", "label": "Changes"},
            {"fieldname": "changes", "label": "New values", "fieldtype": "Code", "options": "JSON", "read_only": 1},
            {"fieldname": "new_photo", "label": "New photo", "fieldtype": "Attach Image"},
        ],
        "permissions": [{"role": "HR Manager", "read": 1, "write": 1, "create": 1, "delete": 1, "report": 1, "export": 1},
            {"role": "HR User", "read": 1, "write": 1, "create": 1, "report": 1},
            {"role": "System Manager", "read": 1, "write": 1, "create": 1, "delete": 1, "report": 1, "export": 1}]}).insert(ignore_permissions=True)
    log("doctype added: " + CR_DT)

# log in with the user id (not only e-mail)
if not frappe.db.get_single_value("System Settings", "allow_login_using_user_name"):
    sset = frappe.get_doc("System Settings")
    sset.allow_login_using_user_name = 1
    sset.flags.ignore_mandatory = True
    sset.save(ignore_permissions=True)
    log("System Settings: login with user id allowed")

# every employee with a login opens Lite ERP after login and has the Employee role
EMP_USERS = frappe.db.sql("""select e.user_id from `tabEmployee` e join `tabUser` u on u.name = e.user_id
    where e.status = 'Active' and ifnull(e.user_id, '') != '' and u.user_type = 'System User' and u.enabled = 1""")
n_ws = 0
for eu in EMP_USERS:
    uid = eu[0]
    if uid in ("Administrator", "Guest"):
        continue
    if frappe.db.get_value("User", uid, "default_workspace") != LABEL:
        frappe.db.set_value("User", uid, "default_workspace", LABEL, update_modified=False)
        n_ws = n_ws + 1
    if frappe.db.exists("Role", "Employee") and not frappe.db.exists("Has Role", {"parenttype": "User", "parent": uid, "role": "Employee"}):
        ud = frappe.get_doc("User", uid)
        ud.append("roles", {"role": "Employee"})
        ud.flags.ignore_password_policy = True
        ud.save(ignore_permissions=True)
log("employee logins opening Lite ERP: " + str(len(EMP_USERS)) + " (" + str(n_ws) + " changed)")

# appointment and relieving orders (print formats on Employee - HR can edit the wording in Print Format)
LETTER_TOP = """<style>.sbi-letter { font-size: 13px; line-height: 1.6; } .sbi-letter h3 { text-align: center; text-decoration: underline; letter-spacing: 1px; margin: 18px 0; }
.sbi-letter .r { text-align: right; } .sbi-letter ol li { margin-bottom: 6px; } .sbi-letter .sign { margin-top: 48px; }</style>
{% set mr = "Mr." if doc.gender == "Male" else ("Ms." if doc.gender == "Female" else "") %}
{% set he = "He" if doc.gender == "Male" else ("She" if doc.gender == "Female" else "They") %}
{% set his = "his" if doc.gender == "Male" else ("her" if doc.gender == "Female" else "their") %}
{% set idno = doc.employee_number or doc.name %}
<div class="sbi-letter">
"""
APPOINT_HTML = LETTER_TOP + """<p class="r">Date: {{ frappe.utils.formatdate(frappe.utils.nowdate()) }}</p>
<p>Ref: APT/{{ idno }}</p>
<p>To,<br><b>{{ mr }} {{ doc.employee_name }}</b><br>{{ (doc.current_address or doc.permanent_address or "") | replace("\\n", "<br>") }}</p>
<h3>APPOINTMENT ORDER</h3>
<p>Dear {{ doc.first_name }},</p>
<p>We are pleased to appoint you as <b>{{ doc.designation or "__________" }}</b>{% if doc.department %} in the <b>{{ doc.department.split(" - ")[0] }}</b> department{% endif %}
of <b>{{ doc.company }}</b> with effect from <b>{{ frappe.utils.formatdate(doc.date_of_joining) }}</b>, on the following terms and conditions:</p>
<ol>
<li>Your Employee ID No. is <b>{{ idno }}</b>. Please quote it in all correspondence.</li>
{% if doc.ctc %}<li>Your total cost to the company will be <b>{{ frappe.utils.fmt_money(doc.ctc, currency="INR") }}</b> per year, as detailed in the salary annexure.</li>{% endif %}
<li>You will be on probation for six months from the date of joining. On satisfactory completion you will be confirmed in writing.</li>
<li>Office hours are {{ ((frappe.db.get_single_value("HR Settings", "sbi_office_in_time") or "09:30")|string)[:5] }} to {{ ((frappe.db.get_single_value("HR Settings", "sbi_office_out_time") or "18:30")|string)[:5] }}.
Attendance must be marked every day with the SBI Office app (photo and GPS). Leave must be applied for and approved in advance.</li>
<li>You may be posted to any office, site or project of the company as required by the work.</li>
<li>During probation either party may end the employment with 15 days' notice; after confirmation, with one month's notice or salary in lieu of notice.</li>
<li>You will keep all company information confidential and follow the rules of the company in force from time to time.</li>
</ol>
<p>Please sign the duplicate copy of this order as a token of your acceptance.</p>
<p class="sign">For <b>{{ doc.company }}</b><br><br><br>Authorised Signatory</p>
<hr>
<p><b>Acceptance</b><br>I have read and accept the above terms and conditions.</p>
<p>Signature: ______________________ &nbsp;&nbsp; Name: {{ doc.employee_name }} &nbsp;&nbsp; Date: ______________</p>
</div>"""
RELIEVE_HTML = LETTER_TOP + """<p class="r">Date: {{ frappe.utils.formatdate(doc.relieving_date or frappe.utils.nowdate()) }}</p>
<p>Ref: REL/{{ idno }}</p>
<p>To,<br><b>{{ mr }} {{ doc.employee_name }}</b><br>Employee ID No. {{ idno }}<br>{{ (doc.current_address or doc.permanent_address or "") | replace("\\n", "<br>") }}</p>
<h3>RELIEVING ORDER</h3>
<p>This is to certify that <b>{{ mr }} {{ doc.employee_name }}</b> (Employee ID No. {{ idno }}) was employed with <b>{{ doc.company }}</b>
as <b>{{ doc.designation or "__________" }}</b> from <b>{{ frappe.utils.formatdate(doc.date_of_joining) }}</b>
to <b>{{ frappe.utils.formatdate(doc.relieving_date) if doc.relieving_date else "__________" }}</b>.</p>
<p>{% if doc.resignation_letter_date %}With reference to {{ his }} resignation dated {{ frappe.utils.formatdate(doc.resignation_letter_date) }}, {% endif %}{{ he|lower if doc.resignation_letter_date else he }}
is relieved from {{ his }} duties with effect from the close of working hours on <b>{{ frappe.utils.formatdate(doc.relieving_date) if doc.relieving_date else "__________" }}</b>.</p>
<p>{{ he }} has handed over all company property and documents in {{ his }} charge. {{ his|capitalize }} full and final settlement will be made as per company rules.</p>
<p>During {{ his }} service we found {{ his }} conduct and work satisfactory. We wish {{ "him" if doc.gender == "Male" else ("her" if doc.gender == "Female" else "them") }} success in the future.</p>
<p class="sign">For <b>{{ doc.company }}</b><br><br><br>Authorised Signatory</p>
</div>"""
for pfn in [["SBI Appointment Order", APPOINT_HTML], ["SBI Relieving Order", RELIEVE_HTML]]:
    if frappe.db.exists("Print Format", pfn[0]):
        log("print format exists (kept, HR may have edited it): " + pfn[0])
        continue
    pdoc = frappe.get_doc({"doctype": "Print Format", "name": pfn[0], "__newname": pfn[0], "doc_type": "Employee", "module": module, "standard": "No",
        "custom_format": 1, "print_format_type": "Jinja", "html": pfn[1], "disabled": 0, "font_size": 13})
    pdoc.insert(ignore_permissions=True)
    log("print format added: " + pfn[0])

# keep logins (Activity Log) and pages opened (Route History) 400 days for the SBI Office attendance report
if frappe.db.exists("DocType", "Log Settings"):
    lset = frappe.get_doc("Log Settings")
    lchanged = False
    for lt in ["Activity Log", "Route History"]:
        lrow = None
        for r in lset.get("logs_to_clear") or []:
            if r.ref_doctype == lt:
                lrow = r
        if lrow is None:
            lset.append("logs_to_clear", {"ref_doctype": lt, "days": 400})
            lchanged = True
        elif frappe.utils.cint(lrow.days) < 400:
            lrow.days = 400
            lchanged = True
    if lchanged:
        lset.flags.ignore_permissions = True
        lset.save(ignore_permissions=True)
    log("log settings: logins and pages kept 400 days")

# units used on order lines (sq.ft and sq.m already come with ERPNext)
for u in ["Square Foot", "Square Meter", "Running Meter", "Lump Sum"]:
    if not frappe.db.exists("UOM", u):
        frappe.get_doc({"doctype": "UOM", "uom_name": u, "must_be_whole_number": 0, "enabled": 1}).insert(ignore_permissions=True)
        log("unit added: " + u)
    elif not frappe.db.get_value("UOM", u, "enabled"):
        frappe.db.set_value("UOM", u, "enabled", 1)

# ---------------------------------------------------------------- 2. server script (API)
if frappe.db.exists("Server Script", "SBI Lite ERP"):
    ss = frappe.get_doc("Server Script", "SBI Lite ERP")
else:
    ss = frappe.new_doc("Server Script")
    ss.name = "SBI Lite ERP"
    ss.flags.is_new_doc = True
ss.script_type = "API"
ss.api_method = API_METHOD
ss.allow_guest = 0
ss.disabled = 0
ss.script = SERVER_SCRIPT
if ss.flags.is_new_doc:
    ss.insert(ignore_permissions=True)
else:
    ss.save(ignore_permissions=True)
log("server script saved: " + ss.name)

# ---------------------------------------------------------------- 3. the page (Custom HTML Block)
if frappe.db.exists("Custom HTML Block", LABEL):
    blk = frappe.get_doc("Custom HTML Block", LABEL)
else:
    blk = frappe.new_doc("Custom HTML Block")
    blk.name = LABEL
    blk.flags.is_new_doc = True
blk.html = BLOCK_HTML
blk.style = BLOCK_CSS
blk.script = BLOCK_JS
blk.private = 0
blk.set("roles", [])
for r in roles:
    blk.append("roles", {"role": r})
if blk.flags.is_new_doc:
    blk.insert(ignore_permissions=True)
else:
    blk.save(ignore_permissions=True)
log("page saved: " + blk.name)

# ---------------------------------------------------------------- 4. workspace  /app/lite-erp
module = "SBI Projects" if frappe.db.exists("Module Def", "SBI Projects") else "Accounts"
if frappe.db.exists("Workspace", LABEL):
    ws = frappe.get_doc("Workspace", LABEL)
else:
    ws = frappe.new_doc("Workspace")
    ws.label = LABEL
    ws.standard = 0
    ws.flags.is_new_doc = True
ws.title = LABEL
ws.module = module
ws.public = 1
ws.is_hidden = 0
ws.type = "Workspace"
ws.icon = "layout"
ws.sequence_id = 0.5
ws.content = '[{"id":"sbiLiteErp01","type":"custom_block","data":{"custom_block_name":"Lite ERP","col":12}}]'
ws.set("custom_blocks", [{"custom_block_name": LABEL, "label": LABEL}])
ws.set("shortcuts", [])
ws.set("roles", [])
for r in roles:
    ws.append("roles", {"role": r})
ws.flags.ignore_links = True
if ws.flags.is_new_doc:
    ws.insert(ignore_permissions=True)
else:
    ws.save(ignore_permissions=True)
log("workspace saved: " + ROUTE)

# ---------------------------------------------------------------- 5. desktop icon (v16)
# v16 only lets a plain "Link" icon through when it belongs to a module sidebar, so the icon
# is an "App" icon that opens /desk/lite-erp. Users who have arranged their desktop see only
# their saved arrangement, so the icon is also added to every saved arrangement.
ICON_FIELDS = ["label", "bg_color", "link", "link_type", "app", "icon_type", "parent_icon", "icon", "link_to",
    "idx", "standard", "logo_url", "hidden", "name", "restrict_removal", "icon_image"]
if frappe.db.exists("DocType", "Desktop Icon"):
    if frappe.db.exists("Desktop Icon", LABEL):
        ic = frappe.get_doc("Desktop Icon", LABEL)
    else:
        ic = frappe.new_doc("Desktop Icon")
        ic.label = LABEL
        ic.flags.is_new_doc = True
        top = frappe.get_all("Desktop Icon", filters={"parent_icon": ["in", ["", None]]}, pluck="idx")
        mx = 0
        for i in top:
            if (i or 0) > mx:
                mx = i or 0
        ic.idx = mx + 1
    ic.icon_type = "App"
    ic.link_type = "External"
    ic.link = ROUTE
    ic.link_to = None
    ic.icon = "layout"
    ic.bg_color = "blue"
    ic.app = "sbi_projects"
    ic.standard = 1          # v16 hides a non-standard App icon from everyone but its creator
    ic.hidden = 0
    ic.parent_icon = None
    ic.set("roles", [])
    for r in roles:
        ic.append("roles", {"role": r})
    ic.flags.ignore_links = True
    ic.flags.ignore_mandatory = True
    if ic.flags.is_new_doc:
        ic.insert(ignore_permissions=True)
    else:
        ic.save(ignore_permissions=True)
    frappe.db.set_value("Desktop Icon", ic.name, "owner", "Administrator", update_modified=False)
    log("desktop icon saved: " + ic.name)

    if frappe.db.exists("DocType", "Desktop Layout"):
        entry = {"child_icons": []}
        for fld in ICON_FIELDS:
            entry[fld] = ic.get(fld)
        users = ["Administrator"]
        if roles:
            for u in frappe.db.sql("""select distinct parent from `tabHas Role`
                    where parenttype='User' and role in %(r)s""", {"r": tuple(roles)}):
                users.append(u[0])
        added = 0
        for lay in frappe.get_all("Desktop Layout", fields=["name", "layout"]):
            if lay.name not in users or not lay.layout:
                continue
            try:
                items = json.loads(lay.layout)
            except Exception:
                continue
            if not isinstance(items, list):
                continue
            kept = []
            for it in items:
                if not (isinstance(it, dict) and it.get("label") == LABEL):
                    kept.append(it)
            kept.append(entry)
            frappe.db.set_value("Desktop Layout", lay.name, "layout", json.dumps(kept), update_modified=False)
            added += 1
        log("added to " + str(added) + " saved desktop arrangement(s)")

# ---------------------------------------------------------------- 6. remove the earlier Accounts Desk
if REMOVE_OLD_ACCOUNTS_DESK:
    for pair in [["Desktop Icon", "Accounts Desk"], ["Workspace", "Accounts Desk"],
                 ["Custom HTML Block", "Accounts Desk"], ["Server Script", "SBI Accounts Desk"]]:
        if frappe.db.exists("DocType", pair[0]) and frappe.db.exists(pair[0], pair[1]):
            frappe.delete_doc(pair[0], pair[1], ignore_permissions=True)
            log("removed old " + pair[0] + ": " + pair[1])

# ---------------------------------------------------------------- 7. Office Punch app (desktop icon for every employee)
oroles = []
for r in OFFICE_ROLES_WANTED:
    if frappe.db.exists("Role", r):
        oroles.append(r)
if frappe.db.exists("Server Script", "SBI Office Punch"):
    oss = frappe.get_doc("Server Script", "SBI Office Punch")
else:
    oss = frappe.new_doc("Server Script")
    oss.name = "SBI Office Punch"
    oss.flags.is_new_doc = True
oss.script_type = "API"
oss.api_method = OFFICE_API
oss.allow_guest = 0
oss.disabled = 0
oss.script = OFFICE_SERVER
if oss.flags.is_new_doc:
    oss.insert(ignore_permissions=True)
else:
    oss.save(ignore_permissions=True)
log("server script saved: " + oss.name)

# reminders: every 5 minutes, N minutes before office start / end (HR Settings)
if frappe.db.exists("Server Script", "SBI Office Reminder"):
    rss = frappe.get_doc("Server Script", "SBI Office Reminder")
else:
    rss = frappe.new_doc("Server Script")
    rss.name = "SBI Office Reminder"
    rss.flags.is_new_doc = True
rss.script_type = "Scheduler Event"
rss.event_frequency = "Cron"
rss.cron_format = "*/5 * * * *"
rss.disabled = 0
rss.script = OFFICE_REMINDER
if rss.flags.is_new_doc:
    rss.insert(ignore_permissions=True)
else:
    rss.save(ignore_permissions=True)
log("reminder schedule saved: every 5 minutes")

# no purchase order / purchase invoice is submitted without its project (site); bills that come from Tally are left alone
PRJ_NEED = """if not (doc.get("tally_guid") or doc.get("tally_voucher") or (frappe.session.user or "").startswith("tally.")):
    pj = doc.get("project") or ""
    if not pj:
        for prow in doc.get("items") or []:
            if prow.get("project"):
                pj = prow.project
                break
    if not pj:
        frappe.throw("Choose the Project (site) before submitting this " + doc.doctype + ". It is in part 8 – Other details – Project.")
    if not doc.get("project"):
        doc.project = pj
    for prow in doc.get("items") or []:
        if not prow.get("project"):
            prow.project = pj
"""
# tell the employee when HR approves / rejects a leave or an attendance request (bell + SBI Office app)
# a row booked to a project takes that project's own site store (only when the row is empty or holds ANOTHER project's site store;
# central / other stores are left alone). Runs before the app's "Wrong Site Store" check, so that error does not come any more.
STORE_FOLLOW = """sf_map = {}
for sfp in frappe.get_all("Project", filters={"sbi_warehouse": ["is", "set"]}, fields=["name", "sbi_warehouse"], limit_page_length=0):
    sf_map[sfp.sbi_warehouse] = sfp.name
sf_own = {}
sf_hp = doc.get("project") or ""
sf_co = doc.get("company") or ""
for sfr in doc.get("items") or []:
    sf_p = sfr.get("project") or sf_hp
    if not sf_p:
        continue
    if sf_p not in sf_own:
        sf_w = frappe.db.get_value("Project", sf_p, "sbi_warehouse") or ""
        if sf_w and sf_co and frappe.db.get_value("Warehouse", sf_w, "company") != sf_co:
            sf_w = ""
        sf_own[sf_p] = sf_w
    if not sf_own[sf_p]:
        continue
    sf_cur = sfr.get("warehouse") or ""
    if not sf_cur or (sf_map.get(sf_cur) and sf_map.get(sf_cur) != sf_p):
        sfr.warehouse = sf_own[sf_p]
if sf_hp and sf_own.get(sf_hp) and doc.meta.has_field("set_warehouse"):
    sf_hw = doc.get("set_warehouse") or ""
    if not sf_hw or (sf_map.get(sf_hw) and sf_map.get(sf_hw) != sf_hp):
        doc.set_warehouse = sf_own[sf_hp]
"""
DECISION_SCRIPTS = [
    ["SBI Store From Project - Purchase Order", "Purchase Order", "Before Validate", STORE_FOLLOW],
    ["SBI Store From Project - Purchase Receipt", "Purchase Receipt", "Before Validate", STORE_FOLLOW],
    ["SBI Store From Project - Material Request", "Material Request", "Before Validate", STORE_FOLLOW],
    ["SBI Project Needed - Purchase Order", "Purchase Order", "Before Submit", PRJ_NEED],
    ["SBI Project Needed - Purchase Invoice", "Purchase Invoice", "Before Submit", PRJ_NEED],
    # the same supplier invoice cannot be entered twice (e.g. once by hand and once from Tally); Tally's own import is not stopped
    ["SBI Supplier Invoice Once", "Purchase Invoice", "Before Save", """if doc.get("bill_no") and doc.get("supplier") and not (frappe.session.user or "").startswith("tally."):
    bnx = "".join((doc.bill_no or "").upper().split())
    dupx = frappe.db.sql("select name, ifnull(tally_voucher, '') tv from `tabPurchase Invoice` where supplier=%s and replace(upper(ifnull(bill_no, '')), ' ', '')=%s and docstatus < 2 and name != %s limit 1",
        (doc.supplier, bnx, doc.name or "x"), as_dict=1)
    if dupx:
        frappe.throw("Supplier invoice " + doc.bill_no + " of " + doc.supplier + " is already entered as " + dupx[0].name +
            (" (imported from Tally)" if dupx[0].tv else "") + ". Open that one and complete it (project, stage) instead of making it again.")
"""],
    ["SBI Leave Decision Alert", "Leave Application", "After Submit", """eu = frappe.db.get_value("Employee", doc.employee, "user_id")
if eu and doc.status in ("Approved", "Rejected"):
    dates = frappe.utils.formatdate(doc.from_date) + ((" to " + frappe.utils.formatdate(doc.to_date)) if str(doc.to_date) != str(doc.from_date) else "")
    subj = "Your leave (" + (doc.leave_type or "") + ") for " + dates + " is " + doc.status.upper() + "."
    frappe.get_doc({"doctype": "Notification Log", "for_user": eu, "from_user": frappe.session.user, "type": "Alert", "subject": subj,
        "document_type": "Leave Application", "document_name": doc.name}).insert(ignore_permissions=True)
"""],
    ["SBI Attendance Request Decision Alert", "Attendance Request", "After Submit", """eu = frappe.db.get_value("Employee", doc.employee, "user_id")
if eu:
    dates = frappe.utils.formatdate(doc.from_date) + ((" to " + frappe.utils.formatdate(doc.to_date)) if str(doc.to_date) != str(doc.from_date) else "")
    subj = "Your attendance request for " + dates + " (" + (doc.reason or "") + ") is APPROVED."
    frappe.get_doc({"doctype": "Notification Log", "for_user": eu, "from_user": frappe.session.user, "type": "Alert", "subject": subj,
        "document_type": "Attendance Request", "document_name": doc.name}).insert(ignore_permissions=True)
"""],
    # Shiv Bharat has no due-date concept: a sales invoice is due on its own date (keeps ERPNext's due-date checks quiet)
    # default HSN/SAC for Shiv Bharat's sales lines without one: 995413 (construction services of industrial buildings)
    ["SBI Default HSN Sales Invoice", "Sales Invoice", "Before Validate", """DEFAULT_HSN = "995413"
for hrow in doc.get("items") or []:
    if not (hrow.get("gst_hsn_code") or "").strip():
        hrow.gst_hsn_code = DEFAULT_HSN
"""],
    ["SBI Default HSN Sales Order", "Sales Order", "Before Validate", """DEFAULT_HSN = "995413"
for hrow in doc.get("items") or []:
    if not (hrow.get("gst_hsn_code") or "").strip():
        hrow.gst_hsn_code = DEFAULT_HSN
"""],
    ["SBI Default HSN Quotation", "Quotation", "Before Validate", """DEFAULT_HSN = "995413"
for hrow in doc.get("items") or []:
    if not (hrow.get("gst_hsn_code") or "").strip():
        hrow.gst_hsn_code = DEFAULT_HSN
"""],
    ["SBI Invoice Due Date = Posting Date", "Sales Invoice", "Before Validate", """# without "Edit Posting Date and Time" ERPNext dates the invoice today when it is saved or submitted
pd = frappe.utils.getdate(doc.posting_date or frappe.utils.nowdate())
if not frappe.utils.cint(doc.get("set_posting_time")) and doc.docstatus == 0:
    pd = frappe.utils.getdate(frappe.utils.nowdate())
doc.due_date = pd
for prow in doc.get("payment_schedule") or []:
    prow.due_date = pd
"""],
]
for dsc in DECISION_SCRIPTS:
    if not frappe.db.exists("DocType", dsc[1]):
        continue
    if frappe.db.exists("Server Script", dsc[0]):
        dss = frappe.get_doc("Server Script", dsc[0])
    else:
        dss = frappe.new_doc("Server Script")
        dss.name = dsc[0]
        dss.flags.is_new_doc = True
    dss.script_type = "DocType Event"
    dss.reference_doctype = dsc[1]
    dss.doctype_event = dsc[2]
    dss.disabled = 0
    dss.script = dsc[3]
    if dss.flags.is_new_doc:
        dss.insert(ignore_permissions=True)
    else:
        dss.save(ignore_permissions=True)
    log("decision alert saved: " + dsc[0])

# the app page itself (any logged-in user; the API only lets people punch for their own Employee)
wp_name = frappe.db.get_value("Web Page", {"route": OFFICE_ROUTE.strip("/")}, "name")
if wp_name:
    wp = frappe.get_doc("Web Page", wp_name)
else:
    wp = frappe.new_doc("Web Page")
    wp.flags.is_new_doc = True
wp.title = "SBI Office"
wp.route = OFFICE_ROUTE.strip("/")
wp.published = 1
wp.content_type = "HTML"
wp.main_section_html = OFFICE_HTML
wp.css = OFFICE_CSS
wp.insert_style = 1
wp.javascript = OFFICE_JS
wp.full_width = 1
wp.show_title = 0
wp.dynamic_template = 0
wp.meta_title = "SBI Office"
wp.meta_description = "Shiv Bharat office staff attendance - punch IN / OUT with selfie and GPS"
if wp.meta.has_field("show_sidebar"):
    wp.show_sidebar = 0
if wp.flags.is_new_doc:
    wp.insert(ignore_permissions=True)
else:
    wp.save(ignore_permissions=True)
log("app page saved: " + OFFICE_ROUTE)

# install-as-app files: manifest (Add to Home screen / APK) and the notification worker
app_logo = frappe.db.get_single_value("Navbar Settings", "app_logo") or "/assets/frappe/images/frappe-framework-logo.svg"
# app icons (Android home screen, iPhone home screen)
for pair in [["sbi_office_icon_180.png", ICON_180], ["sbi_office_icon_192.png", ICON_192], ["sbi_office_icon_512.png", ICON_512]]:
    if frappe.get_all("File", filters={"file_url": "/files/" + pair[0]}, pluck="name"):
        continue
    idoc = frappe.get_doc({"doctype": "File", "file_name": pair[0], "is_private": 0, "content": pair[1], "decode": True})
    idoc.flags.ignore_permissions = True
    idoc.insert(ignore_permissions=True)
    log("icon saved: " + idoc.file_url)
MANIFEST = '{"name": "SBI Office - Staff Attendance", "short_name": "SBI Office", "id": "/sbi_office", "start_url": "/sbi_office", "scope": "/sbi_office", ' + \
    '"display": "standalone", "orientation": "portrait", "background_color": "#f3f4f6", "theme_color": "#c8102e", ' + \
    '"description": "Punch IN / OUT with selfie and GPS", "icons": [{"src": "/files/sbi_office_icon_192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"}, ' + \
    '{"src": "/files/sbi_office_icon_512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]}'
for pair in [["sbi_office_manifest_v2.json", MANIFEST], ["sbi_office_sw.js", OFFICE_SW], ["sbi_office_sw2.js", OFFICE_SW2]]:
    furl = "/files/" + pair[0]
    old = frappe.get_all("File", filters={"file_url": furl}, pluck="name")
    if old and pair[0] == "sbi_office_sw2.js" and frappe.get_doc("File", old[0]).get_content() != pair[1]:
        # the service worker changed: replace the file
        for n in old:
            frappe.delete_doc("File", n, ignore_permissions=True)
        old = []
    if old:
        log("file kept: " + furl)
        continue
    fdoc = frappe.get_doc({"doctype": "File", "file_name": pair[0], "is_private": 0, "content": pair[1]})
    fdoc.flags.ignore_permissions = True
    fdoc.insert(ignore_permissions=True)
    log("file saved: " + fdoc.file_url)

# Android app (APK) for staff to download: /files/SBI-Office-v1.2.apk (1.1: alarm sound, exact time; 1.2: notifications from the server, owner / HR attendance summary; 1.3: checks app update, notifications and GPS on opening; 1.4: loud bell sound)
APK_NAME = "SBI-Office-v1.6.apk"
if frappe.get_all("File", filters={"file_url": "/files/" + APK_NAME}, pluck="name"):
    log("android app kept: /files/" + APK_NAME)
else:
    adoc = frappe.get_doc({"doctype": "File", "file_name": APK_NAME, "is_private": 0, "content": OFFICE_APK, "decode": True})
    adoc.flags.ignore_permissions = True
    adoc.insert(ignore_permissions=True)
    log("android app saved: " + adoc.file_url)

# old desk version of the punch page (if an earlier test made it)
for pair in [["Workspace", "Office Punch"], ["Custom HTML Block", "Office Punch"], ["Desktop Icon", "Office Punch"]]:
    if frappe.db.exists(pair[0], pair[1]):
        frappe.delete_doc(pair[0], pair[1], ignore_permissions=True)
        log("removed old " + pair[0] + ": " + pair[1])

if frappe.db.exists("DocType", "Desktop Icon"):
    if frappe.db.exists("Desktop Icon", OFFICE_LABEL):
        oic = frappe.get_doc("Desktop Icon", OFFICE_LABEL)
    else:
        oic = frappe.new_doc("Desktop Icon")
        oic.label = OFFICE_LABEL
        oic.flags.is_new_doc = True
        top = frappe.get_all("Desktop Icon", filters={"parent_icon": ["in", ["", None]]}, pluck="idx")
        mx = 0
        for i in top:
            if (i or 0) > mx:
                mx = i or 0
        oic.idx = mx + 1
    oic.icon_type = "App"
    oic.link_type = "External"
    oic.link = OFFICE_ROUTE
    oic.link_to = None
    oic.icon = "map-pin"
    oic.bg_color = "blue"
    oic.app = "sbi_projects"
    oic.standard = 1
    oic.hidden = 0
    oic.parent_icon = None
    oic.set("roles", [])
    for r in oroles:
        oic.append("roles", {"role": r})
    oic.flags.ignore_links = True
    oic.flags.ignore_mandatory = True
    if oic.flags.is_new_doc:
        oic.insert(ignore_permissions=True)
    else:
        oic.save(ignore_permissions=True)
    frappe.db.set_value("Desktop Icon", oic.name, "owner", "Administrator", update_modified=False)
    log("desktop icon saved: " + oic.name)
    if frappe.db.exists("DocType", "Desktop Layout"):
        oentry = {"child_icons": []}
        for fld in ICON_FIELDS:
            oentry[fld] = oic.get(fld)
        ousers = ["Administrator"]
        if oroles:
            for u in frappe.db.sql("""select distinct parent from `tabHas Role` where parenttype='User' and role in %(r)s""", {"r": tuple(oroles)}):
                ousers.append(u[0])
        oadded = 0
        for lay in frappe.get_all("Desktop Layout", fields=["name", "layout"]):
            if lay.name not in ousers or not lay.layout:
                continue
            try:
                items = json.loads(lay.layout)
            except Exception:
                continue
            if not isinstance(items, list):
                continue
            kept = []
            for it in items:
                if not (isinstance(it, dict) and it.get("label") == OFFICE_LABEL):
                    kept.append(it)
            kept.append(oentry)
            frappe.db.set_value("Desktop Layout", lay.name, "layout", json.dumps(kept), update_modified=False)
            oadded = oadded + 1
        log("SBI Office added to " + str(oadded) + " saved desktop arrangement(s)")

# Tally belongs to the accounts team: hide the Tally workspace and Tally desktop icons from everyone else (e.g. HR)
TALLY_ROLES = []
for r in ["System Manager", "Accounts Manager", "Accounts User", "Business Owner"]:
    if frappe.db.exists("Role", r):
        TALLY_ROLES.append(r)
for pair in [["Workspace", "Tally Integration"], ["Desktop Icon", "Tally"], ["Desktop Icon", "Tally Reports"]]:
    if not frappe.db.exists("DocType", pair[0]) or not frappe.db.exists(pair[0], pair[1]):
        continue
    tdoc = frappe.get_doc(pair[0], pair[1])
    tdoc.set("roles", [])
    for r in TALLY_ROLES:
        tdoc.append("roles", {"role": r})
    tdoc.flags.ignore_links = True
    tdoc.flags.ignore_mandatory = True
    tdoc.save(ignore_permissions=True)
    log("accounts team only: " + pair[0] + " " + pair[1])

# who can punch: active employees need their login in Employee -> User ID
nolink = frappe.db.sql("select count(*) from `tabEmployee` where status='Active' and ifnull(user_id, '')=''")[0][0]
log("active employees without a login (cannot punch until User ID is set): " + str(nolink))

frappe.db.commit()
# Sales Invoice: confirm the HSN / SAC (with its description) before submitting
HSN_CS = "SBI Sales Invoice HSN Confirm"
if frappe.db.exists("DocType", "GST HSN Code"):
    if frappe.db.exists("Client Script", HSN_CS):
        hcs = frappe.get_doc("Client Script", HSN_CS)
    else:
        hcs = frappe.new_doc("Client Script")
        hcs.name = HSN_CS
        hcs.flags.is_new_doc = True
    hcs.dt = "Sales Invoice"
    hcs.view = "Form"
    hcs.enabled = 1
    hcs.script = """// Before submitting a sales invoice: show the HSN/SAC of every line with its official description, change it if needed, then submit.
frappe.ui.form.on("Sales Invoice", {
	before_submit(frm) {
		if (frm.doc.is_return) return;
		const DEF = "995413";
		const rows = frm.doc.items || [];
		const codes = [...new Set(rows.map((r) => (r.gst_hsn_code || "").trim() || DEF))];
		return new Promise((resolve, reject) => {
			frappe.db.get_list("GST HSN Code", { filters: { name: ["in", codes] }, fields: ["name", "description"], limit: 50 }).then((found) => {
				const desc = {};
				(found || []).forEach((h) => (desc[h.name] = h.description || ""));
				const esc = frappe.utils.escape_html;
				const lines = rows.map((r) => `<tr><td>${r.idx}</td><td>${esc((r.item_name || r.item_code || "").slice(0, 60))}</td><td><b>${esc((r.gst_hsn_code || "").trim() || DEF)}</b></td></tr>`).join("");
				const d = new frappe.ui.Dialog({
					title: __("Check HSN / SAC before submitting"),
					fields: [
						{ fieldtype: "HTML", options: `<table class="table table-bordered table-sm"><thead><tr><th>#</th><th>${__("Item")}</th><th>HSN / SAC</th></tr></thead><tbody>${lines}</tbody></table>
							${codes.map((c) => `<div><b>${esc(c)}</b> – ${esc(desc[c] || __("not found in the HSN list"))}</div>`).join("")}` },
						{ fieldtype: "Section Break", label: __("Change it for all lines (optional)") },
						{ fieldname: "hsn", fieldtype: "Link", options: "GST HSN Code", label: __("HSN / SAC for all lines"), default: codes.length === 1 ? codes[0] : "",
							onchange() {
								const v = d.get_value("hsn");
								if (!v) { d.fields_dict.hd.$wrapper.html(""); return; }
								frappe.db.get_value("GST HSN Code", v, "description").then((r) => d.fields_dict.hd.$wrapper.html(`<div class="text-muted">${esc((r.message || {}).description || "")}</div>`));
							} },
						{ fieldname: "hd", fieldtype: "HTML" },
					],
					primary_action_label: __("Correct – Submit"),
					primary_action(v) {
						if (v.hsn) rows.forEach((r) => frappe.model.set_value(r.doctype, r.name, "gst_hsn_code", v.hsn));
						else rows.forEach((r) => { if (!(r.gst_hsn_code || "").trim()) frappe.model.set_value(r.doctype, r.name, "gst_hsn_code", DEF); });
						d.__ok = true;
						d.hide();
						resolve();
					},
					secondary_action_label: __("Cancel"),
					secondary_action() { d.hide(); },
				});
				d.onhide = () => { if (!d.__ok) { frappe.validated = false; reject(); } };
				d.show();
			});
		});
	},
});
"""
    if hcs.flags.is_new_doc:
        hcs.insert(ignore_permissions=True)
    else:
        hcs.save(ignore_permissions=True)
    log("client script saved: " + HSN_CS)

# Lists: rows that came from Tally get an orange bar and a "Tally" / "Tally · draft" tag;
# Tally drafts also show the status "Tally draft" (click it to list only those)
TALLY_LIST_JS = """// SBI: rows that came from Tally. This financial year = green, older years = orange, drafts darker.
// Button "Tally: this year" lists only this year's Tally entries, newest first.
(function () {
	const DT = "__DT__";
	const s = (frappe.listview_settings[DT] = frappe.listview_settings[DT] || {});
	if (s.__sbi_tally) return;
	s.__sbi_tally = 1;
	function fyStart() {
		const d = frappe.datetime.now_date();
		const y = parseInt(d.slice(0, 4), 10), m = parseInt(d.slice(5, 7), 10);
		return (m >= 4 ? y : y - 1) + "-04-01";
	}
	const FY = fyStart();
	const FYL = FY.slice(2, 4) + "-" + String(parseInt(FY.slice(2, 4), 10) + 1).padStart(2, "0");
	s.add_fields = (s.add_fields || []).concat(["tally_guid", "docstatus", "posting_date"]);
	const oldInd = s.get_indicator;
	s.get_indicator = function (doc) {
		if (doc.tally_guid && cint(doc.docstatus) === 0) return [__("Tally draft"), "orange", "tally_guid,is,set|docstatus,=,0"];
		return oldInd ? oldInd.apply(this, arguments) : undefined;
	};
	if (!document.getElementById("sbi-tally-css2")) {
		const st = document.createElement("style");
		st.id = "sbi-tally-css2";
		st.textContent = ".sbi-tally-row{box-shadow:inset 4px 0 0 #f59e0b;background:#fffaf0}"
			+ ".sbi-tally-row.sbi-tally-cur{box-shadow:inset 4px 0 0 #16a34a;background:#effaf3}"
			+ "[data-theme=dark] .sbi-tally-row{background:rgba(245,158,11,.10)}"
			+ "[data-theme=dark] .sbi-tally-row.sbi-tally-cur{background:rgba(22,163,74,.12)}"
			+ ".sbi-tally-tag{flex:none;font-size:11px;font-weight:600;line-height:18px;padding:0 8px;border-radius:9px;background:#fde68a;color:#92400e;margin-right:8px;white-space:nowrap}"
			+ ".sbi-tally-tag.cur{background:#bbf7d0;color:#14532d}"
			+ ".dt-row.sbi-tally-row .dt-cell{background:#fff7e6 !important}"
			+ ".dt-row.sbi-tally-row.sbi-tally-draft .dt-cell{background:#fdefc3 !important}"
			+ ".dt-row.sbi-tally-row.sbi-tally-cur .dt-cell{background:#effaf3 !important}"
			+ ".dt-row.sbi-tally-row.sbi-tally-cur.sbi-tally-draft .dt-cell{background:#d9f5e3 !important}"
			+ "[data-theme=dark] .dt-row.sbi-tally-row .dt-cell{background:rgba(245,158,11,.12) !important}"
			+ "[data-theme=dark] .dt-row.sbi-tally-row.sbi-tally-cur .dt-cell{background:rgba(22,163,74,.14) !important}"
			+ ".dt-row.sbi-tally-row .dt-cell--col-0{box-shadow:inset 4px 0 0 #f59e0b}"
			+ ".dt-row.sbi-tally-row.sbi-tally-cur .dt-cell--col-0{box-shadow:inset 4px 0 0 #16a34a}"
			+ ".dt-row.sbi-tally-row .dt-cell--col-1 .dt-cell__content{color:#b45309;font-weight:700}"
			+ ".dt-row.sbi-tally-row.sbi-tally-cur .dt-cell--col-1 .dt-cell__content{color:#15803d}";
		document.head.appendChild(st);
	}
	function tagText(cur, draft) {
		return (cur ? "Tally " + FYL : "Tally old year") + (draft ? " \\u00b7 draft" : "");
	}
	function mark(lv) {
		if (!lv || !lv.$result || lv.datatable) return;
		const by = {};
		(lv.data || []).forEach((d) => (by[d.name] = d));
		lv.$result.find(".list-row-container").each(function () {
			const cb = this.querySelector(".list-row-checkbox");
			const d = cb && by[cb.getAttribute("data-name")];
			const t = !!(d && d.tally_guid);
			const cur = t && (d.posting_date || "") >= FY;
			this.classList.toggle("sbi-tally-row", t);
			this.classList.toggle("sbi-tally-cur", cur);
			let tag = this.querySelector(".sbi-tally-tag");
			if (!t) { if (tag) tag.remove(); return; }
			const subj = this.querySelector(".list-subject");
			if (!tag && subj) {
				tag = document.createElement("span");
				tag.className = "sbi-tally-tag";
				subj.insertBefore(tag, subj.children[1] || null);
			}
			if (!tag) return;
			const draft = cint(d.docstatus) === 0;
			tag.textContent = tagText(cur, draft);
			tag.title = "This entry came from Tally";
			tag.classList.toggle("cur", cur);
		});
	}
	function thisYear(lv) {
		const add = [[DT, "tally_guid", "is", "set"], [DT, "posting_date", ">=", FY], [DT, "docstatus", "!=", 2]];
		Promise.resolve(lv.filter_area.remove ? lv.filter_area.remove("posting_date") : null)
			.then(() => lv.filter_area.add(add))
			.then(() => { try { lv.sort_selector.set_value("posting_date", "desc"); } catch (e) { /* ignore */ } lv.refresh(); });
	}
	function addButton(lv) {
		if (!lv || !lv.page || lv.__sbi_tally_btn === lv.page) return;
		lv.__sbi_tally_btn = lv.page;
		try {
			lv.page.add_inner_button(__("Tally: this year (" + FYL + ")"), () => thisYear(lv));
			lv.page.add_inner_button(__("Tally: all years"), () => {
				Promise.resolve(lv.filter_area.remove ? lv.filter_area.remove("posting_date") : null)
					.then(() => lv.filter_area.add([[DT, "tally_guid", "is", "set"]]))
					.then(() => lv.refresh());
			});
		} catch (e) { /* ignore */ }
	}
	const oldOnload = s.onload;
	s.onload = function (lv) {
		if (oldOnload) oldOnload.apply(this, arguments);
		addButton(lv);
	};
	const oldRefresh = s.refresh;
	s.refresh = function (lv) {
		if (oldRefresh) oldRefresh.apply(this, arguments);
		addButton(lv);
		mark(lv);
		setTimeout(() => mark(lv), 300);
	};
	// Report View (table)
	const KEY = "__sbi_tally_rep2_" + DT;
	if (window[KEY]) return;
	window[KEY] = 1;
	const known = {};
	let busy = false;
	async function load(names) {
		const want = names.filter((n) => !(n in known));
		for (let i = 0; i < want.length; i += 150) {
			const part = want.slice(i, i + 150);
			const r = await frappe.db.get_list(DT, { filters: { name: ["in", part], tally_guid: ["is", "set"] }, fields: ["name", "docstatus", "posting_date"], limit: part.length });
			part.forEach((n) => (known[n] = null));
			(r || []).forEach((x) => (known[x.name] = { ds: cint(x.docstatus), cur: (x.posting_date || "") >= FY }));
		}
	}
	async function markReport() {
		const lv = window.cur_list;
		if (!lv || lv.doctype !== DT || !lv.datatable || !lv.$result || busy) return;
		addButton(lv);
		const data = lv.data || [];
		busy = true;
		try {
			if (lv.__sbi_tally_data !== data) {
				lv.__sbi_tally_data = data;
				data.forEach((d) => { if (d && d.name) delete known[d.name]; });
			}
			await load(data.map((d) => d && d.name).filter(Boolean));
		} catch (e) {
			busy = false;
			return;
		}
		busy = false;
		lv.$result[0].querySelectorAll(".dt-row[data-row-index]").forEach((row) => {
			if (row.closest(".dt-header") || row.classList.contains("dt-row-filter")) return;
			const d = data[parseInt(row.getAttribute("data-row-index"), 10)];
			const k = d ? known[d.name] : null;
			const t = !!k;
			row.classList.toggle("sbi-tally-row", t);
			row.classList.toggle("sbi-tally-cur", t && k.cur);
			row.classList.toggle("sbi-tally-draft", t && k.ds === 0);
			if (t) row.title = "From " + tagText(k.cur, k.ds === 0);
		});
	}
	let tm = null;
	new MutationObserver(() => {
		const lv = window.cur_list;
		if (!lv || lv.doctype !== DT || !lv.datatable) return;
		clearTimeout(tm);
		tm = setTimeout(markReport, 200);
	}).observe(document.body, { childList: true, subtree: true });
})();
"""
for tl_dt in ["Purchase Invoice", "Sales Invoice", "Journal Entry"]:
    if not frappe.get_meta(tl_dt).has_field("tally_guid"):
        continue
    tl_name = "SBI Tally Rows - " + tl_dt
    if frappe.db.exists("Client Script", tl_name):
        tcs = frappe.get_doc("Client Script", tl_name)
    else:
        tcs = frappe.new_doc("Client Script")
        tcs.name = tl_name
        tcs.flags.is_new_doc = True
    tcs.dt = tl_dt
    tcs.view = "List"
    tcs.enabled = 1
    tcs.script = TALLY_LIST_JS.replace("__DT__", tl_dt)
    if tcs.flags.is_new_doc:
        tcs.insert(ignore_permissions=True)
    else:
        tcs.save(ignore_permissions=True)
    log("Tally row marks on list: " + tl_dt)

# "Created by" (with the person's name) on order / invoice lists + a Created By filter
# (owner and admin pick several people; others pick one)
CB_DTS = [["Purchase Order", "supplier_name"], ["Purchase Invoice", "supplier_name"], ["Sales Order", "customer_name"],
    ["Sales Invoice", "customer_name"], ["Quotation", "customer_name"], ["Material Request", "material_request_type"]]
CREATED_BY_JS = """// SBI: Created By column (shows the person's name) and Created By filter
(function () {
	const DT = "__DT__";
	const s = (frappe.listview_settings[DT] = frappe.listview_settings[DT] || {});
	if (s.__sbi_cb) return;
	s.__sbi_cb = 1;
	const me = frappe.session.user;
	const MULTI = me === "Administrator" || me === "siva7206@gmail.com" || frappe.user.has_role("Business Owner") || frappe.user.has_role("System Manager");
	// people's names (one call, shared by all lists)
	if (!window.__sbi_names_p) {
		window.__sbi_names = {};
		window.__sbi_names_p = frappe.call({ method: "sbi_user_names" })
			.then((r) => { window.__sbi_names = (r && r.message) || {}; return window.__sbi_names; })
			.catch(() => ({}));
	}
	function nm(u) {
		if (!u) return "";
		return (window.__sbi_names || {})[u] || (u.indexOf("tally.agent") === 0 ? "Tally (auto)" : u);
	}
	s.formatters = s.formatters || {};
	s.formatters.sbi_created_by = (v) => (v ? '<span title="' + frappe.utils.escape_html(v) + '">' + frappe.utils.escape_html(nm(v)) + "</span>" : "");
	let people = null;
	async function loadPeople() {
		if (people) return people;
		await window.__sbi_names_p;
		let rows = [];
		try {
			rows = (await frappe.call({ method: "frappe.client.get_list", args: { doctype: DT, fields: ["owner"], group_by: "owner", limit_page_length: 500 } })).message || [];
		} catch (e) {
			rows = (await frappe.db.get_list(DT, { fields: ["owner"], limit: 3000 })) || [];
		}
		const seen = {};
		people = [];
		rows.forEach((r) => { if (r.owner && !seen[r.owner]) { seen[r.owner] = 1; people.push({ value: r.owner, label: nm(r.owner), description: r.owner }); } });
		people.sort((a, b) => a.label.localeCompare(b.label));
		return people;
	}
	function ownerVals(lv) {
		const f = (lv.filter_area.get() || []).find((x) => x[1] === "owner");
		if (!f) return [];
		return Array.isArray(f[3]) ? f[3] : [f[3]];
	}
	if (!document.getElementById("sbi-cb-css")) {
		const st = document.createElement("style");
		st.id = "sbi-cb-css";
		st.textContent = ".sbi-cb-filter .clearfix,.sbi-cb-filter .help-box,.sbi-cb-filter .tooltip-content{display:none!important}"
			+ ".sbi-cb-filter .form-group{margin:0!important}.sbi-cb-filter .status-text.sbi-ph{color:var(--text-light)}";
		document.head.appendChild(st);
	}
	function showText(lv) {
		const f = lv.__sbi_cb_field;
		if (!f || !MULTI) return;
		setTimeout(() => {
			const el = f.$wrapper && f.$wrapper.find(".status-text")[0];
			if (!el) return;
			const v = f.get_value() || [];
			el.textContent = v.length ? v.map(nm).join(", ") : __("Created By");
			el.classList.toggle("sbi-ph", !v.length);
			el.title = el.textContent;
		}, 60);
	}
	function apply(lv, vals) {
		showText(lv);
		if (lv.__sbi_cb_sync) return;
		vals = (vals || []).filter(Boolean);
		const cur = ownerVals(lv);
		if (cur.length === vals.length && cur.every((v) => vals.includes(v))) return;
		Promise.resolve(lv.filter_area.remove("owner")).then(() => {
			if (!vals.length) return lv.refresh();
			return lv.filter_area.add([[DT, "owner", vals.length > 1 ? "in" : "=", vals.length > 1 ? vals : vals[0]]]);
		});
	}
	function addFilter(lv) {
		if (!lv || !lv.page || !lv.page.page_form || lv.__sbi_cb_page === lv.page) return;
		lv.__sbi_cb_page = lv.page;
		try { if ((lv.filter_area.get() || []).some((x) => x[1] === "sbi_cb_filter")) lv.filter_area.remove("sbi_cb_filter"); } catch (e) { /* ignore */ }
		const box = $('<div class="form-group frappe-control input-max-width col-md-2 sbi-cb-filter" title="' + __("Created By") + '"></div>');
		const wrap = $(lv.page.page_form).find(".standard-filter-section");
		(wrap.length ? wrap : $(lv.page.page_form)).append(box);
		let f;
		if (MULTI) {
			f = frappe.ui.form.make_control({
				parent: box, render_input: true,
				df: {
					fieldtype: "MultiSelectList", fieldname: "sbi_cb_filter", placeholder: __("Created By"), label: "",
					get_data: (txt) => loadPeople().then((list) => list.filter((p) => !txt || (p.label + " " + p.value).toLowerCase().includes(String(txt).toLowerCase()))),
					onchange() { apply(lv, f.get_value()); },
				},
			});
		} else {
			f = frappe.ui.form.make_control({
				parent: box, render_input: true,
				df: { fieldtype: "Autocomplete", fieldname: "sbi_cb_filter", placeholder: __("Created By"), label: "", options: [],
					onchange() { apply(lv, [f.get_value()]); } },
			});
			loadPeople().then((list) => { try { f.set_data(list.map((p) => ({ value: p.value, label: p.label }))); } catch (e) { /* ignore */ } });
		}
		try { box.find("input").attr("placeholder", __("Created By")); } catch (e) { /* ignore */ }
		lv.__sbi_cb_field = f;
		sync(lv);
		showText(lv);
		window.__sbi_names_p.then(() => { if (lv.data && lv.data.length && !lv.__sbi_cb_rer) { lv.__sbi_cb_rer = 1; try { lv.render(); } catch (e) { /* ignore */ } } });
	}
	function sync(lv) {
		const f = lv && lv.__sbi_cb_field;
		if (!f) return;
		const want = ownerVals(lv);
		const v = f.get_value();
		const cur = Array.isArray(v) ? v : (v ? [v] : []);
		if (cur.length === want.length && cur.every((x) => want.includes(x))) return;
		lv.__sbi_cb_sync = 1;
		Promise.resolve(f.set_value(MULTI ? want : (want[0] || ""))).finally(() => { showText(lv); setTimeout(() => (lv.__sbi_cb_sync = 0), 100); });
	}
	const oldOnload = s.onload;
	s.onload = function (lv) {
		if (oldOnload) oldOnload.apply(this, arguments);
		addFilter(lv);
	};
	const oldRefresh = s.refresh;
	s.refresh = function (lv) {
		if (oldRefresh) oldRefresh.apply(this, arguments);
		addFilter(lv);
		sync(lv);
	};
})();
"""
cb_api_body = """# names of the people who use the ERP, for "Created By" on lists
out = {}
for u in frappe.get_all("User", filters={"enabled": 1, "user_type": "System User"}, fields=["name", "full_name"], limit_page_length=0):
    out[u.name] = u.full_name or u.name
out["Administrator"] = "Administrator"
frappe.response["message"] = out
"""
if frappe.db.exists("Server Script", "SBI User Names"):
    if frappe.db.get_value("Server Script", "SBI User Names", "script") != cb_api_body:
        frappe.db.set_value("Server Script", "SBI User Names", "script", cb_api_body)
else:
    cba = frappe.new_doc("Server Script")
    cba.name = "SBI User Names"
    cba.script_type = "API"
    cba.api_method = "sbi_user_names"
    cba.allow_guest = 0
    cba.script = cb_api_body
    cba.insert(ignore_permissions=True)
    log("server script added: SBI User Names")
for cbx in CB_DTS:
    cb_dt = cbx[0]
    if not frappe.db.exists("DocType", cb_dt):
        continue
    cb_meta = frappe.get_meta(cb_dt)
    if not frappe.db.exists("Custom Field", cb_dt + "-sbi_created_by"):
        frappe.get_doc({"doctype": "Custom Field", "dt": cb_dt, "fieldname": "sbi_created_by", "label": "Created By",
            "fieldtype": "Link", "options": "User", "insert_after": cbx[1] if cb_meta.has_field(cbx[1]) else "",
            "in_list_view": 1, "read_only": 1, "no_copy": 1, "print_hide": 1}).insert(ignore_permissions=True)
        log("field added: " + cb_dt + "-sbi_created_by")
    # fill old entries with the person who made them (one update per person)
    cb_owners = frappe.get_all(cb_dt, filters={"sbi_created_by": ["is", "not set"]}, pluck="owner", limit_page_length=0)
    cb_seen = {}
    for cbo in cb_owners:
        if cbo and cbo not in cb_seen:
            cb_seen[cbo] = 1
            frappe.db.set_value(cb_dt, {"owner": cbo, "sbi_created_by": ["is", "not set"]}, "sbi_created_by", cbo, update_modified=False)
    if cb_seen:
        log("created-by filled on " + cb_dt + " for " + str(len(cb_seen)) + " people")
    # new entries: remember who made it
    cb_sname = "SBI Created By - " + cb_dt
    cb_body = 'if not doc.get("sbi_created_by"):\n    doc.sbi_created_by = doc.owner or frappe.session.user\n'
    if frappe.db.exists("Server Script", cb_sname):
        if frappe.db.get_value("Server Script", cb_sname, "script") != cb_body:
            frappe.db.set_value("Server Script", cb_sname, "script", cb_body)
    else:
        cbs = frappe.new_doc("Server Script")
        cbs.name = cb_sname
        cbs.script_type = "DocType Event"
        cbs.reference_doctype = cb_dt
        cbs.doctype_event = "Before Save"
        cbs.script = cb_body
        cbs.insert(ignore_permissions=True)
        log("server script added: " + cb_sname)
    # list column, also when the list has saved column settings
    if frappe.db.exists("List View Settings", cb_dt):
        lvs = frappe.get_doc("List View Settings", cb_dt)
        try:
            lvs_f = json.loads(lvs.fields or "[]") or []
        except Exception:
            lvs_f = []
        has_cb = False
        for lvf in lvs_f:
            if lvf.get("fieldname") == "sbi_created_by":
                has_cb = True
        if has_cb and lvs_f and lvs_f[-1].get("fieldname") == "sbi_created_by" and len(lvs_f) > 4:
            lvs_f = lvs_f[:-1]
            has_cb = False
        if lvs.fields and not has_cb:
            cb_at = 1
            cb_i = 0
            for lvf in lvs_f:
                cb_i += 1
                if lvf.get("fieldname") == "status_field":
                    cb_at = cb_i
                if lvf.get("fieldname") == "project":
                    cb_at = cb_i
                    break
            lvs_f.insert(cb_at, {"fieldname": "sbi_created_by", "label": "Created By"})
            lvs.fields = json.dumps(lvs_f)
            lvs.save(ignore_permissions=True)
            log("list column added: " + cb_dt)
    cb_cs = "SBI Created By - " + cb_dt
    if frappe.db.exists("Client Script", cb_cs):
        ccs = frappe.get_doc("Client Script", cb_cs)
    else:
        ccs = frappe.new_doc("Client Script")
        ccs.name = cb_cs
        ccs.flags.is_new_doc = True
    ccs.dt = cb_dt
    ccs.view = "List"
    ccs.enabled = 1
    ccs.script = CREATED_BY_JS.replace("__DT__", cb_dt)
    if ccs.flags.is_new_doc:
        ccs.insert(ignore_permissions=True)
    else:
        ccs.save(ignore_permissions=True)
    log("created-by filter on list: " + cb_dt)

log("DONE. Reload the browser (Ctrl+Shift+R). Lite ERP: " + ROUTE + "   Staff punch app: " + frappe.utils.get_url(OFFICE_ROUTE))

