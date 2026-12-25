# SBI Lite ERP - API server script (api_method: sbi_lite_erp)
# Restricted Python: no imports, no .format(), no augmented subscript assignment.

fd = frappe.form_dict
user = frappe.session.user
act = fd.get("action") or "init"
sql = frappe.db.sql

# only Administrator and the owner (Business Owner role) see every menu and every amount
allowed = ("Business Owner",)
hr_roles = ("HR Manager", "HR User")
ROLE_AREAS = {"HR Manager": ["hr", "requests"], "HR User": ["hr", "requests"], "Sales User": ["sales", "crm"], "Sales Manager": ["sales", "crm"],
    "SBI CRM": ["crm"], "Purchase User": ["purchase"], "Purchase Manager": ["purchase"], "Projects User": ["projects", "site"], "Projects Manager": ["projects", "site"]}
ok = user == "Administrator"
hr_ok = False
MY_ROLES = []
AREAS = []
for r in sql("select role from `tabHas Role` where parenttype='User' and parent=%s", user):
    MY_ROLES.append(r[0])
    if r[0] in allowed:
        ok = True
    if r[0] in hr_roles:
        hr_ok = True
    for ar in ROLE_AREAS.get(r[0], []):
        if ar not in AREAS:
            AREAS.append(ar)
if ok:
    AREAS = ["projects", "crm", "sales", "purchase", "cash", "bank", "site", "hr", "gst", "requests", "dc"]
# Data Centre (clients, vendors, subcontractors, SBI documents): owner + Administrator always (full);
# others get the level the owner gives them in Data Centre -> Who can see this (view / edit / full)
DC_LEVELS = {"view": 1, "edit": 2, "full": 3}
DC_ACCESS = {}
try:
    if frappe.get_meta("System Settings").has_field("sbi_dc_access"):
        DC_ACCESS = json.loads(frappe.db.get_single_value("System Settings", "sbi_dc_access") or "{}") or {}
except Exception:
    DC_ACCESS = {}
DC_LEVEL = 3 if ok else DC_LEVELS.get(DC_ACCESS.get(user) or "", 0)
if DC_LEVEL and "dc" not in AREAS:
    AREAS.append("dc")
# the admin's test employee: seen only by Administrator, never counted for anyone else
HAS_TESTEMP = frappe.get_meta("Employee").has_field("sbi_test_employee")
NO_TEST = " and ifnull(sbi_test_employee, 0)=0" if (HAS_TESTEMP and user != "Administrator") else ""
NO_TEST_E = " and ifnull(e.sbi_test_employee, 0)=0" if NO_TEST else ""
NO_TEST_EMP = " and employee not in (select name from `tabEmployee` where sbi_test_employee=1)" if NO_TEST else ""
ME = frappe.db.get_value("Employee", {"user_id": user, "status": "Active"},
    ["name", "employee_name", "company", "image", "designation", "department"], as_dict=1) if user != "Guest" else None
STAFF_AREAS = ["projects", "crm", "sales", "purchase", "site"]
STAFF_ROLES = ["Employee", "SBI Staff", "Sales User", "Purchase User", "Projects User", "Stock User", "Accounts User"]
if not ok and (ME or "SBI Staff" in MY_ROLES or "Employee" in MY_ROLES):
    for ar in STAFF_AREAS:
        if ar not in AREAS:
            AREAS.append(ar)
if ME or "SBI Staff" in MY_ROLES or "Employee" in MY_ROLES:
    AREAS.append("me")
# amounts: hidden for everyone except Administrator and the owner (a figure in a document the user made stays visible to that user)
HIDE_AMT = not ok
# "SBI Purchase Amounts" role: this login sees purchase amounts (orders, bills, Tally expenses); the rest stays hidden
PUR_AMT = "SBI Purchase Amounts" in MY_ROLES
AMT_DOCTYPES = ["Purchase Order", "Purchase Invoice", "Purchase Receipt", "Supplier Quotation", "Request for Quotation", "Material Request", "Journal Entry"]
# Administrator can look at the screens the way staff see them (amounts hidden): Lite ERP opened with ?staff_view=1
if user == "Administrator" and fd.get("preview_staff") in ("1", 1):
    HIDE_AMT = True
if HIDE_AMT and act in ("ms_save", "ms_set_save", "ms_set_delete", "boq_save"):
    frappe.throw("Only the owner or Administrator can change milestone / BOQ amounts.")
if not AREAS:
    frappe.throw("You do not have access to Lite ERP.")
AREA_ACTS = {
    "me": ["me_home", "me_att_req", "me_leave_req", "me_profile", "me_profile_save", "me_cancel_req", "set_password"],
    "hr": ["hr_login_suggest", "hr_bulk_login", "emp_reset_pw", "hr", "hr_office", "hr_site", "hr_settings_save", "hr_mark_att", "hr_att_manual", "emp_list", "emp_get", "emp_save", "emp_month", "req_list", "req_action"],
    "requests": ["req_list", "req_action"],
    "crm": ["crm_board", "lead_get", "lead_save"],
    "sales": ["party_list", "party_delete", "item_new_opts", "item_new", "item_fix", "party_find", "project_so", "ms_link", "ms_get", "ms_save", "orders", "order_setup", "order_create", "ms_bill", "nonms_bill", "project_sales", "party_gst", "party_new", "party_gstin", "party_update", "ms_set_save", "ms_set_delete", "inv_check", "dup_resolve_get", "dup_resolve", "dup_drop"],
    "purchase": ["party_list", "party_delete", "item_new_opts", "item_new", "item_fix", "party_find", "tc_new", "pi_dup_check", "tally_bills", "tally_link", "site_requests", "ms_link", "orders", "order_setup", "order_create", "ms_bill", "nonms_bill", "po_board", "po_invoice", "purchase_stages", "boq_pending", "party_gst", "party_new", "party_gstin", "party_update", "ms_set_save", "ms_set_delete", "inv_check", "dup_resolve_get", "dup_resolve", "dup_drop"],
    "projects": ["project_new_opts", "project_party", "project_from", "project_create", "project_so", "projects_summary", "boq_stages", "boq_add_stage", "boq_get", "boq_save", "project_cash", "project_sales"],
    "site": ["cash_position", "project_cash", "hr_site"],
    "dc": ["dc_list", "dc_get", "dc_save", "dc_company_files", "party_new", "party_gst", "party_update"],
}
# HR staff and other limited logins only reach their own parts of Lite ERP
HR_ONLY = not ok
if not ok and act != "init":
    can = act in ("doc_print_opts", "doc_rename", "doc_files", "doc_file_cat", "doc_file_del")  # checked against the document's own permissions
    for ar in AREAS:
        if act in AREA_ACTS.get(ar, []):
            can = True
    if not can:
        frappe.throw("Your login cannot use this part of Lite ERP.")
    if act in ("orders", "order_setup", "order_create", "ms_bill", "nonms_bill", "party_gst", "party_new", "party_gstin", "party_update", "party_find", "party_list", "party_delete", "inv_check", "dup_resolve_get", "dup_resolve", "dup_drop"):
        need = "purchase" if fd.get("kind") == "purchase" else "sales"
        if act in ("party_new", "party_gst", "party_update") and DC_LEVEL >= 2:
            need = ""
        if need and need not in AREAS:
            frappe.throw("Your login cannot use " + need + " orders.")

company = fd.get("company") or ""
project = fd.get("project") or ""
stage = fd.get("stage") or ""
f_date = fd.get("from_date") or frappe.utils.nowdate()
t_date = fd.get("to_date") or frappe.utils.nowdate()
pf = {"c": company, "p": project, "s": stage, "f": f_date, "t": t_date}
out = {}
done = False

PI_STAGE = "ifnull(pi.sbi_stage, '')"
if frappe.get_meta("Purchase Invoice").has_field("sbi_project_stage"):
    PI_STAGE = "coalesce(nullif(pi.sbi_stage, ''), pi.sbi_project_stage, '')"

JE_INFO = """select je.name, je.posting_date, je.tally_voucher, ifnull(je.user_remark, '') remark,
    sum(case when acc.account_type in %(types)s then jea.credit else 0 end) amount,
    group_concat(distinct case when jea.debit > 0 then ifnull(nullif(jea.party, ''), jea.account) end separator ', ') paid_to
    from `tabJournal Entry` je
    join `tabJournal Entry Account` jea on jea.parent = je.name
    join `tabAccount` acc on acc.name = jea.account
    where """

# ================================================================== start-up
if act == "init":
    out["companies"] = frappe.get_all("Company", pluck="name", order_by="name asc")
    out["default_company"] = frappe.db.get_default("company") or ""
    # financial years for the top-bar picker (shown as 2026-27); the one holding today is the default
    out["fys"] = []
    out["current_fy"] = ""
    for fyr in frappe.get_all("Fiscal Year", filters={"disabled": 0}, fields=["name", "year_start_date", "year_end_date"], order_by="year_start_date desc"):
        fs = str(fyr.year_start_date)
        fe = str(fyr.year_end_date)
        lbl = fs[:4] + "-" + fe[2:4] if fs[:4] != fe[:4] else fs[:4]
        out["fys"].append({"name": fyr.name, "label": lbl, "from": fs, "to": fe})
        if fs <= frappe.utils.nowdate() <= fe and not out["current_fy"]:
            out["current_fy"] = fyr.name
    out["logo"] = frappe.db.get_single_value("Navbar Settings", "app_logo") or ""
    out["scope"] = "all" if ok else ("hr" if AREAS == ["hr", "requests"] or AREAS == ["hr", "requests", "me"] else "limited")
    out["areas"] = AREAS
    out["dc_level"] = DC_LEVEL
    out["hide_amounts"] = 1 if HIDE_AMT else 0
    out["amount_doctypes"] = AMT_DOCTYPES if (HIDE_AMT and PUR_AMT) else []
    out["me"] = ME
    out["must_change"] = 1 if (frappe.get_meta("User").has_field("sbi_must_change_password") and frappe.db.get_value("User", user, "sbi_must_change_password")) else 0
    # open the punch page by itself around office start / end time (30 minutes before or after)
    out["punch_window"] = ""
    hsm = frappe.get_meta("HR Settings")
    if ME and hsm.has_field("sbi_office_in_time") and not (HAS_TESTEMP and frappe.db.get_value("Employee", ME.name, "sbi_test_employee")):
        nowdt = frappe.utils.now_datetime()
        today = frappe.utils.nowdate()
        lastp = sql("select log_type from `tabEmployee Checkin` where employee=%s and date(time)=%s order by time desc limit 1", (ME.name, today))
        last_type = lastp[0][0] if lastp else ""
        for pair in [["IN", "sbi_office_in_time"], ["OUT", "sbi_office_out_time"]]:
            tv = str(frappe.db.get_single_value("HR Settings", pair[1]) or "")
            tp = tv.split(":")
            if not tp[0]:
                continue
            at = frappe.utils.get_datetime(today + " " + ("0" + tp[0])[-2:] + ":" + (tp[1] if len(tp) > 1 else "00")[:2] + ":00")
            gap = abs(frappe.utils.time_diff_in_seconds(nowdt, at))
            if gap <= 1800 and ((pair[0] == "IN" and not last_type) or (pair[0] == "OUT" and last_type == "IN")):
                out["punch_window"] = pair[0]
    out["projects"] = sql("""select name, project_name, company, status, customer from `tabProject`
        where status != 'Cancelled' order by modified desc limit 2000""", as_dict=1) if (ok or "projects" in AREAS or "sales" in AREAS or "purchase" in AREAS or "site" in AREAS or "hr" in AREAS) else []
    done = True

# ================================================================== all projects with money
if act == "projects_summary":
    cc = " and company=%(c)s" if company else ""
    rows = sql("""select name, project_name, customer, status, company, ifnull(sbi_contract_value, 0) contract,
        sbi_current_stage current_stage from `tabProject` where status != 'Cancelled'""" + cc +
        " order by modified desc limit 1000", pf, as_dict=1)
    by = {}
    for r in rows:
        r["billed"] = 0.0
        r["outstanding"] = 0.0
        r["purchased"] = 0.0
        r["given"] = 0.0
        r["site_spent"] = 0.0
        r["office_spent"] = 0.0
        r["order_value"] = 0.0
        by[r.name] = r
    for x in sql("""select project, sum(base_grand_total), sum(outstanding_amount) from `tabSales Invoice`
            where docstatus=1 and ifnull(project, '') != '' group by project"""):
        if x[0] in by:
            by[x[0]]["billed"] = float(x[1] or 0)
            by[x[0]]["outstanding"] = float(x[2] or 0)
    for x in sql("""select project, sum(base_grand_total) from `tabSales Order`
            where docstatus=1 and ifnull(project, '') != '' group by project"""):
        if x[0] in by:
            by[x[0]]["order_value"] = float(x[1] or 0)
    for x in sql("""select project, sum(base_grand_total) from `tabPurchase Invoice`
            where docstatus=1 and ifnull(project, '') != '' group by project"""):
        if x[0] in by:
            by[x[0]]["purchased"] = float(x[1] or 0)
    for x in sql("select project, sum(amount) from `tabSite Cash Issue` group by project"):
        if x[0] in by:
            by[x[0]]["given"] = float(x[1] or 0)
    for x in sql("""select project, sum(case when payment_source='Site Cash' then amount else 0 end),
            sum(case when payment_source='Site Cash' then 0 else amount end) from `tabSite Expense Entry` group by project"""):
        if x[0] in by:
            by[x[0]]["site_spent"] = float(x[1] or 0)
            by[x[0]]["office_spent"] = float(x[2] or 0)
    lst = []
    for r in rows:
        r["received"] = r["billed"] - r["outstanding"]
        r["cash_balance"] = r["given"] - r["site_spent"]
        r["spent"] = r["purchased"] + r["site_spent"] + r["office_spent"]
        r["value"] = float(r.contract or 0) or r["order_value"]
        lst.append(r)
    out["projects"] = lst
    done = True

# ================================================================== sales milestones of a project
if act == "project_sales":
    if not project:
        frappe.throw("Pick a project.")
    sos = sql("""select name, customer, transaction_date, base_grand_total grand_total, per_billed, status, company
        from `tabSales Order` where docstatus=1
        and (project=%(p)s or name in (select sales_order from `tabProject` where name=%(p)s))
        order by transaction_date""", pf, as_dict=1)
    for so in sos:
        so["terms"] = sql("""select name row_name, idx, payment_term, sbi_stage stage, due_date,
            invoice_portion, payment_amount, sbi_billed billed, sbi_status bill_status,
            sbi_sales_invoice sales_invoice, sbi_received_amount received
            from `tabPayment Schedule` where parenttype='Sales Order' and parent=%s order by idx""", so.name, as_dict=1)
        # a draft invoice already made for a milestone: open it instead of making another
        drafts = sql("""select name, ifnull(sbi_source_payment_terms, '') terms from `tabSales Invoice`
            where docstatus=0 and sbi_source_sales_order=%s""", so.name, as_dict=1)
        for t in so["terms"]:
            t["draft_invoice"] = ""
            for dr in drafts:
                if t.row_name and t.row_name in dr.terms:
                    t["draft_invoice"] = dr.name
    out["orders"] = sos
    out["draft_orders"] = sql("""select name, customer, base_grand_total grand_total, transaction_date,
        (select count(*) from `tabPayment Schedule` ps where ps.parenttype='Sales Order' and ps.parent=so.name) n_terms
        from `tabSales Order` so where docstatus=0
        and (project=%(p)s or name in (select sales_order from `tabProject` where name=%(p)s))
        order by creation desc""", pf, as_dict=1)
    out["invoices"] = sql("""select name, posting_date, customer, sbi_stage stage, base_grand_total grand_total,
        outstanding_amount, status, docstatus from `tabSales Invoice`
        where project=%(p)s and docstatus < 2 order by posting_date desc, creation desc limit 20""", pf, as_dict=1)
    done = True

# ================================================================== purchase: stages of a project
if act == "purchase_stages":
    if not project:
        frappe.throw("Pick a project.")
    boq = frappe.db.get_value("Project BOQ", {"project": project}, "name", order_by="creation desc")
    out["boq"] = boq or ""
    seen = {}
    lst = []
    if boq:
        for r in sql("""select stage, count(*) n_lines, sum(amount) amount, sum(material_amount) material
                from `tabProject BOQ Item` where parent=%s group by stage order by min(idx)""", boq, as_dict=1):
            if not r.stage:
                continue
            seen[r.stage] = {"stage": r.stage, "lines": int(r.n_lines or 0), "amount": float(r.amount or 0),
                "material": float(r.material or 0), "bills": 0, "purchased": 0.0, "from_boq": 1}
            lst.append(seen[r.stage])
    for r in sql("""select t.sbi_stage from `tabTask` t left join `tabProject Stage` ps on ps.name = t.sbi_stage
            where t.project=%(p)s and ifnull(t.sbi_stage, '') != ''
            group by t.sbi_stage order by min(ifnull(ps.sequence, 999))""", pf):
        if r[0] not in seen:
            seen[r[0]] = {"stage": r[0], "lines": 0, "amount": 0.0, "material": 0.0, "bills": 0, "purchased": 0.0, "from_boq": 0}
            lst.append(seen[r[0]])
    no_stage = {"bills": 0, "purchased": 0.0}
    for r in sql("select " + PI_STAGE + """ st, count(*) n, sum(pi.base_grand_total) amt from `tabPurchase Invoice` pi
            where pi.project=%(p)s and pi.docstatus < 2 group by st""", pf, as_dict=1):
        if not r.st:
            no_stage = {"bills": int(r.n or 0), "purchased": float(r.amt or 0)}
            continue
        if r.st not in seen:
            seen[r.st] = {"stage": r.st, "lines": 0, "amount": 0.0, "material": 0.0, "bills": 0, "purchased": 0.0, "from_boq": 0}
            lst.append(seen[r.st])
        seen[r.st]["bills"] = int(r.n or 0)
        seen[r.st]["purchased"] = float(r.amt or 0)
    out["stages"] = lst
    out["no_stage"] = no_stage
    done = True

# ================================================================== purchase: BOQ items still to buy
if act == "boq_pending":
    if not project:
        frappe.throw("Pick a project.")
    boq = frappe.db.get_value("Project BOQ", {"project": project}, "name", order_by="creation desc")
    pf["boq"] = boq or ""
    sc = " and pbi.stage=%(s)s" if stage else ""
    req = {}
    order = []
    if boq:
        for r in sql("""select sr.item, max(sr.unit) unit, sum(pbi.qty * sar.coefficient) required, max(sr.rate) rate,
                group_concat(distinct pbi.activity separator ', ') activities
                from `tabProject BOQ Item` pbi
                join `tabSite Activity Resource` sar on sar.parent = pbi.activity and sar.parenttype = 'Site Activity'
                join `tabSite Resource` sr on sr.name = sar.resource
                where pbi.parent=%(boq)s and sr.category='Material' and ifnull(sr.item, '') != ''""" + sc +
                " group by sr.item order by min(pbi.idx)", pf, as_dict=1):
            req[r.item] = {"item_code": r.item, "uom": r.unit, "required": float(r.required or 0),
                "rate": float(r.rate or 0), "source": "Project BOQ", "activities": r.activities or ""}
            order.append(r.item)
    sc2 = " and bi.stage=%(s)s" if stage else ""
    for r in sql("""select bi.item_code, max(bi.uom) uom, sum(bi.qty) qty, max(bi.rate) rate
            from `tabBOQ Item` bi join `tabBOQ` b on b.name = bi.parent
            where b.project=%(p)s and b.docstatus=1 and ifnull(bi.item_code, '') != ''""" + sc2 +
            " group by bi.item_code", pf, as_dict=1):
        if r.item_code in req:
            e = req[r.item_code]
            e["required"] = max(e["required"], float(r.qty or 0))
            if not e["rate"]:
                e["rate"] = float(r.rate or 0)
        else:
            req[r.item_code] = {"item_code": r.item_code, "uom": r.uom, "required": float(r.qty or 0),
                "rate": float(r.rate or 0), "source": "BOQ", "activities": ""}
            order.append(r.item_code)
    bought = {}
    stc = (" and " + PI_STAGE + "=%(s)s") if stage else ""
    for r in sql("""select pii.item_code, sum(case when pi.docstatus=1 then pii.stock_qty else 0 end) done_qty,
            sum(case when pi.docstatus=0 then pii.stock_qty else 0 end) draft_qty
            from `tabPurchase Invoice Item` pii join `tabPurchase Invoice` pi on pi.name = pii.parent
            where pi.project=%(p)s and pi.docstatus < 2""" + stc + " group by pii.item_code", pf, as_dict=1):
        bought[r.item_code] = [float(r.done_qty or 0), float(r.draft_qty or 0)]
    items = {}
    if order:
        for r in sql("select name, item_name, stock_uom, last_purchase_rate from `tabItem` where name in %(i)s",
                {"i": tuple(order)}, as_dict=1):
            items[r.name] = r
    rows = []
    for code in order:
        e = req[code]
        it = items.get(code) or {}
        b = bought.get(code) or [0.0, 0.0]
        e["item_name"] = it.get("item_name") or code
        e["uom"] = it.get("stock_uom") or e["uom"] or ""
        if not e["rate"]:
            e["rate"] = float(it.get("last_purchase_rate") or 0)
        e["purchased"] = b[0]
        e["in_draft"] = b[1]
        e["pending"] = max(0.0, e["required"] - b[0] - b[1])
        rows.append(e)
    out["rows"] = rows
    out["boq"] = boq or ""
    # BOQ lines with no material item (subcontract / labour work) - for reference
    other = []
    if boq:
        other = sql("""select pbi.activity, pbi.sbi_description description, pbi.sbi_type type, pbi.unit, pbi.qty, pbi.amount,
                pbi.subcontract_amount, pbi.labour_amount, pbi.equipment_amount from `tabProject BOQ Item` pbi where pbi.parent=%(boq)s""" + sc + """
                and not exists (select 1 from `tabSite Activity Resource` sar join `tabSite Resource` sr on sr.name = sar.resource
                    where sar.parent = pbi.activity and sr.category='Material' and ifnull(sr.item, '') != '')
                order by pbi.idx limit 200""", pf, as_dict=1)
    out["other"] = other
    # the project's Material cost centre, so the bill lands on the right site head
    cc = frappe.db.get_value("Project", project, "cost_center") or ""
    mat_cc = ""
    if cc:
        grp = cc if frappe.db.get_value("Cost Center", cc, "is_group") else frappe.db.get_value("Cost Center", cc, "parent_cost_center")
        if grp:
            hit = sql("""select name from `tabCost Center` where parent_cost_center=%s and is_group=0
                and cost_center_name like 'Material%%' limit 1""", grp)
            if hit:
                mat_cc = hit[0][0]
    out["cost_center"] = mat_cc
    out["company"] = frappe.db.get_value("Project", project, "company") or ""
    done = True

# ================================================================== one project: site cash
if act == "project_cash":
    if not project:
        frappe.throw("Pick a project.")
    given = float(sql("select ifnull(sum(amount), 0) from `tabSite Cash Issue` where project=%(p)s", pf)[0][0] or 0)
    spent = float(sql("select ifnull(sum(amount), 0) from `tabSite Expense Entry` where project=%(p)s and payment_source='Site Cash'", pf)[0][0] or 0)
    office = float(sql("select ifnull(sum(amount), 0) from `tabSite Expense Entry` where project=%(p)s and ifnull(payment_source, '') != 'Site Cash'", pf)[0][0] or 0)
    petty = 0.0
    if frappe.db.exists("DocType", "Site Petty Cash Voucher"):
        petty = float(sql("select ifnull(sum(amount), 0) from `tabSite Petty Cash Voucher` where project=%(p)s and docstatus=1", pf)[0][0] or 0)
    rows = []
    for r in sql("""select 'Site Cash Issue' dt, name, issue_date d, amount, received_by who, remarks note, sbi_tally_je je
            from `tabSite Cash Issue` where project=%(p)s order by issue_date desc, creation desc limit 30""", pf, as_dict=1):
        r["kind"] = "Cash given"
        rows.append(r)
    for r in sql("""select 'Site Expense Entry' dt, name, entry_date d, amount, party who, description note,
            category, payment_source, sbi_tally_je je
            from `tabSite Expense Entry` where project=%(p)s order by entry_date desc, creation desc limit 30""", pf, as_dict=1):
        r["kind"] = "Expense - " + (r.category or "") + " (" + (r.payment_source or "") + ")"
        rows.append(r)
    out = {"given": given, "spent": spent, "balance": given - spent, "office": office, "petty": petty,
        "recent": sorted(rows, key=lambda x: str(x.d), reverse=True)[:30]}
    done = True

# ================================================================== every site: cash position
if act == "cash_position":
    pc = " where project in (select name from `tabProject` where company=%(c)s)" if company else ""
    bal = {}
    for r in sql("select project, sum(amount) from `tabSite Cash Issue`" + pc + " group by project", pf):
        bal[r[0]] = {"project": r[0], "given": float(r[1] or 0), "spent": 0.0, "office": 0.0}
    for r in sql("""select project, sum(case when payment_source='Site Cash' then amount else 0 end),
            sum(case when payment_source='Site Cash' then 0 else amount end) from `tabSite Expense Entry`""" + pc + " group by project", pf):
        if r[0] not in bal:
            bal[r[0]] = {"project": r[0], "given": 0.0, "spent": 0.0, "office": 0.0}
        bal[r[0]]["spent"] = float(r[1] or 0)
        bal[r[0]]["office"] = float(r[2] or 0)
    lst = []
    for key in bal:
        row = bal[key]
        row["balance"] = row["given"] - row["spent"]
        lst.append(row)
    out["projects"] = sorted(lst, key=lambda x: -x["balance"])
    done = True

# ================================================================== give cash / site expense
if act == "add_cash":
    if not project:
        frappe.throw("Pick a project first.")
    amt = frappe.utils.flt(fd.get("amount"))
    if amt <= 0:
        frappe.throw("Enter the amount.")
    d = frappe.get_doc({"doctype": "Site Cash Issue", "naming_series": "SCSH-.####", "project": project,
        "issue_date": fd.get("date") or frappe.utils.nowdate(), "amount": amt,
        "received_by": (fd.get("received_by") or "").strip() or "Site",
        "remarks": fd.get("remarks") or "", "issued_by": user})
    d.insert(ignore_permissions=True)
    out["name"] = d.name
    done = True

if act == "add_expense":
    if not project:
        frappe.throw("Pick a project first.")
    amt = frappe.utils.flt(fd.get("amount"))
    if amt <= 0:
        frappe.throw("Enter the amount.")
    cat = fd.get("category") or "Other"
    if cat not in ("Equipment", "Subcontract", "Transport", "Other"):
        cat = "Other"
    src = "Office" if fd.get("payment_source") == "Office" else "Site Cash"
    d = frappe.get_doc({"doctype": "Site Expense Entry", "naming_series": "SEXP-.#####", "project": project,
        "entry_date": fd.get("date") or frappe.utils.nowdate(), "category": cat, "payment_source": src,
        "stage": stage or None, "party": (fd.get("party") or "")[:140],
        "description": (fd.get("description") or "").strip() or cat, "amount": amt, "entered_by": user})
    d.insert(ignore_permissions=True)
    out["name"] = d.name
    done = True

# ================================================================== Tally cash payments
if act == "tally_cash":
    if not company:
        frappe.throw("Pick a company.")
    pf["types"] = ("Cash", "Bank") if fd.get("include_bank") in ("1", 1, "true", True) else ("Cash",)
    out["rows"] = sql(JE_INFO + """je.company=%(c)s and je.docstatus < 2 and ifnull(je.tally_voucher, '') != ''
        and je.posting_date between %(f)s and %(t)s
        and not exists (select 1 from `tabSite Cash Issue` s where s.sbi_tally_je = je.name)
        and not exists (select 1 from `tabSite Expense Entry` e where e.sbi_tally_je = je.name)
        group by je.name, je.posting_date, je.tally_voucher, je.user_remark
        having amount > 0 order by je.posting_date desc limit 300""", pf, as_dict=1)
    done = True

if act == "import_tally":
    jes = (fd.get("jes") or "").split(",")
    kinds = (fd.get("kinds") or "").split(",")
    projs = (fd.get("projects") or "").split(",")
    made = []
    skipped = 0
    i = 0
    for je in jes:
        kind = kinds[i].strip() if i < len(kinds) else "Cash"
        prj = projs[i].strip() if i < len(projs) else ""
        i += 1
        je = je.strip()
        if not je or not prj:
            skipped += 1
            continue
        if frappe.db.exists("Site Cash Issue", {"sbi_tally_je": je}) or frappe.db.exists("Site Expense Entry", {"sbi_tally_je": je}):
            skipped += 1
            continue
        info = sql(JE_INFO + "je.name=%(je)s and je.docstatus < 2 group by je.name", {"je": je, "types": ("Cash", "Bank")}, as_dict=1)
        if not info or frappe.utils.flt(info[0].amount) <= 0:
            skipped += 1
            continue
        v = info[0]
        who = (v.paid_to or "Tally")[:140]
        note = "Tally " + (v.tally_voucher or "") + " / " + v.name
        if v.remark:
            note = note + "\n" + v.remark
        if kind in ("Equipment", "Subcontract", "Transport", "Other"):
            d = frappe.get_doc({"doctype": "Site Expense Entry", "naming_series": "SEXP-.#####", "project": prj,
                "entry_date": v.posting_date, "category": kind, "payment_source": "Office", "party": who,
                "description": note, "amount": frappe.utils.flt(v.amount), "entered_by": user, "sbi_tally_je": v.name})
        else:
            d = frappe.get_doc({"doctype": "Site Cash Issue", "naming_series": "SCSH-.####", "project": prj,
                "issue_date": v.posting_date, "amount": frappe.utils.flt(v.amount), "received_by": who,
                "remarks": note, "issued_by": user, "sbi_tally_je": v.name})
        d.insert(ignore_permissions=True)
        made.append(d.name)
    out["made"] = made
    out["skipped"] = skipped
    done = True

# ================================================================== GST
if act == "gst":
    if not company:
        frappe.throw("Pick a company.")
    amap = {}
    rows = []
    if frappe.db.exists("DocType", "GST Account"):
        rows = sql("select * from `tabGST Account` where parenttype='GST Settings' and company=%s", company, as_dict=1)
    heads_f = [["CGST", "cgst_account"], ["SGST", "sgst_account"], ["IGST", "igst_account"],
        ["Cess", "cess_account"], ["Cess", "cess_non_advol_account"]]
    for g in rows:
        gat = (g.get("account_type") or "").strip()
        side = "in" if gat == "Input" else ("rcm" if "Reverse Charge" in gat else "out")
        for hf in heads_f:
            a = g.get(hf[1])
            if a:
                amap[a] = [side, hf[0]]
    if not amap:
        for a in frappe.get_all("Account", filters={"company": company, "account_type": "Tax", "is_group": 0}, pluck="name"):
            low = a.lower()
            side = ""
            if "output" in low:
                side = "out"
            elif "input" in low:
                side = "in"
            if not side:
                continue
            head = "SGST"
            if "cess" in low:
                head = "Cess"
            elif "igst" in low:
                head = "IGST"
            elif "cgst" in low:
                head = "CGST"
            amap[a] = [side, head]
    accts = list(amap.keys())
    gst = {"accounts": len(accts)}
    gst["draft_si"] = int(sql("select count(*) from `tabSales Invoice` where docstatus=0 and company=%(c)s and posting_date between %(f)s and %(t)s", pf)[0][0] or 0)
    gst["draft_pi"] = int(sql("select count(*) from `tabPurchase Invoice` where docstatus=0 and company=%(c)s and posting_date between %(f)s and %(t)s", pf)[0][0] or 0)
    if accts:
        pf["a"] = tuple(accts)
        paytypes = ("Journal Entry", "Payment Entry")
        months = {}
        heads = {}
        for r in sql("""select date_format(posting_date, '%%Y-%%m') mon, account, voucher_type vt,
                sum(debit) dr, sum(credit) cr from `tabGL Entry`
                where is_cancelled=0 and company=%(c)s and account in %(a)s
                and posting_date between %(f)s and %(t)s and ifnull(is_opening, 'No') != 'Yes'
                group by date_format(posting_date, '%%Y-%%m'), account, voucher_type""", pf, as_dict=1):
            sh = amap.get(r.account)
            dr = float(r.dr or 0)
            cr = float(r.cr or 0)
            if r.mon not in months:
                months[r.mon] = {"month": r.mon, "output": 0.0, "itc": 0.0, "paid": 0.0, "setoff": 0.0, "rcm": 0.0, "rcm_paid": 0.0}
            ispay0 = r.vt in paytypes
            if sh[0] == "rcm":
                # reverse charge: the tax we owe for the supplier, paid in cash in GSTR-3B (its input credit is in the Input accounts)
                if ispay0:
                    months[r.mon]["rcm_paid"] = months[r.mon]["rcm_paid"] + dr
                else:
                    months[r.mon]["rcm"] = months[r.mon]["rcm"] + cr - dr
                continue
            if sh[1] not in heads:
                heads[sh[1]] = {"head": sh[1], "output": 0.0, "itc": 0.0}
            m = months[r.mon]
            h = heads[sh[1]]
            ispay = r.vt in paytypes
            if sh[0] == "out":
                v = cr if ispay else cr - dr
                m["output"] = m["output"] + v
                h["output"] = h["output"] + v
                if ispay:
                    m["paid"] = m["paid"] + dr
            else:
                v = dr if ispay else dr - cr
                m["itc"] = m["itc"] + v
                h["itc"] = h["itc"] + v
                if ispay:
                    m["setoff"] = m["setoff"] + cr
        mlist = []
        tot = {"output": 0.0, "itc": 0.0, "paid": 0.0, "setoff": 0.0, "rcm": 0.0, "rcm_paid": 0.0}
        for key in sorted(months.keys()):
            m = months[key]
            m["net"] = m["output"] - m["itc"]
            m["cash"] = max(0.0, m["paid"] - m["setoff"])
            for k in ("output", "itc", "paid", "setoff", "rcm", "rcm_paid"):
                tot[k] = tot[k] + m[k]
            mlist.append(m)
        tot["net"] = tot["output"] - tot["itc"]
        tot["cash"] = max(0.0, tot["paid"] - tot["setoff"])
        hlist = []
        for key in ("CGST", "SGST", "IGST", "Cess"):
            if key in heads:
                h = heads[key]
                h["net"] = h["output"] - h["itc"]
                hlist.append(h)
        ob = 0.0
        ib = 0.0
        rb = 0.0
        for r in sql("""select account, sum(debit) dr, sum(credit) cr from `tabGL Entry`
                where is_cancelled=0 and company=%(c)s and account in %(a)s and posting_date <= %(t)s
                group by account""", pf, as_dict=1):
            if amap[r.account][0] == "out":
                ob = ob + float(r.cr or 0) - float(r.dr or 0)
            elif amap[r.account][0] == "rcm":
                rb = rb + float(r.cr or 0) - float(r.dr or 0)
            else:
                ib = ib + float(r.dr or 0) - float(r.cr or 0)
        gst.update({"months": mlist, "heads": hlist, "total": tot,
            "output_balance": ob, "itc_balance": ib, "to_pay": ob - ib, "rcm_balance": rb})
    out = gst
    done = True

# ================================================================== HOME: today's picture
if act == "home":
    if not company:
        frappe.throw("Pick a company.")
    today = frappe.utils.nowdate()
    pf["d"] = today
    pf["m"] = frappe.utils.get_first_day(today)
    pf["fy"] = fd.get("fy_from") or pf["m"]
    pf["due"] = frappe.utils.add_days(today, 30)
    # the period the person picked on the home page (this month by default)
    pf["pf"] = fd.get("p_from") or pf["m"]
    pf["pt"] = fd.get("p_to") or today
    one = lambda q: float(sql(q, pf)[0][0] or 0)
    k = {}
    k["billed_period"] = one("select sum(base_grand_total) from `tabSales Invoice` where docstatus=1 and company=%(c)s and posting_date between %(pf)s and %(pt)s")
    k["received_period"] = one("select sum(base_received_amount) from `tabPayment Entry` where docstatus=1 and company=%(c)s and payment_type='Receive' and posting_date between %(pf)s and %(pt)s")
    k["purchased_period"] = one("select sum(base_grand_total) from `tabPurchase Invoice` where docstatus=1 and company=%(c)s and posting_date between %(pf)s and %(pt)s")
    k["paid_period"] = one("select sum(base_paid_amount) from `tabPayment Entry` where docstatus=1 and company=%(c)s and payment_type='Pay' and posting_date between %(pf)s and %(pt)s")
    k["si_count"] = int(one("select count(*) from `tabSales Invoice` where docstatus=1 and company=%(c)s and posting_date between %(pf)s and %(pt)s"))
    k["pi_count"] = int(one("select count(*) from `tabPurchase Invoice` where docstatus=1 and company=%(c)s and posting_date between %(pf)s and %(pt)s"))
    k["po_open"] = int(one("select count(*) from `tabPurchase Order` where docstatus=1 and company=%(c)s and per_billed < 100 and status not in ('Closed', 'Completed', 'On Hold')"))
    k["po_open_value"] = one("select sum(base_grand_total * (100 - per_billed) / 100) from `tabPurchase Order` where docstatus=1 and company=%(c)s and per_billed < 100 and status not in ('Closed', 'Completed', 'On Hold')")
    k["leave_waiting"] = 0
    if frappe.db.exists("DocType", "Leave Application"):
        k["leave_waiting"] = int(one("select count(*) from `tabLeave Application` where docstatus=0 and status='Open' and company=%(c)s"))
    if frappe.db.exists("DocType", "Attendance Request"):
        k["leave_waiting"] = k["leave_waiting"] + int(one("select count(*) from `tabAttendance Request` where docstatus=0 and company=%(c)s"))
    k["billed_month"] = one("select sum(base_grand_total) from `tabSales Invoice` where docstatus=1 and company=%(c)s and posting_date between %(m)s and %(d)s")
    k["billed_fy"] = one("select sum(base_grand_total) from `tabSales Invoice` where docstatus=1 and company=%(c)s and posting_date between %(fy)s and %(d)s")
    k["received_month"] = one("select sum(base_received_amount) from `tabPayment Entry` where docstatus=1 and company=%(c)s and payment_type='Receive' and posting_date between %(m)s and %(d)s")
    k["receivable"] = one("select sum(outstanding_amount) from `tabSales Invoice` where docstatus=1 and company=%(c)s and outstanding_amount > 0")
    k["receivable_overdue"] = one("select sum(outstanding_amount) from `tabSales Invoice` where docstatus=1 and company=%(c)s and outstanding_amount > 0 and due_date < %(d)s")
    k["purchased_month"] = one("select sum(base_grand_total) from `tabPurchase Invoice` where docstatus=1 and company=%(c)s and posting_date between %(m)s and %(d)s")
    k["paid_month"] = one("select sum(base_paid_amount) from `tabPayment Entry` where docstatus=1 and company=%(c)s and payment_type='Pay' and posting_date between %(m)s and %(d)s")
    k["payable"] = one("select sum(outstanding_amount) from `tabPurchase Invoice` where docstatus=1 and company=%(c)s and outstanding_amount > 0")
    k["payable_overdue"] = one("select sum(outstanding_amount) from `tabPurchase Invoice` where docstatus=1 and company=%(c)s and outstanding_amount > 0 and due_date < %(d)s")
    k["bank_cash"] = one("""select sum(gle.debit - gle.credit) from `tabGL Entry` gle join `tabAccount` acc on acc.name = gle.account
        where gle.is_cancelled=0 and gle.company=%(c)s and acc.account_type in ('Bank', 'Cash')""")
    k["cash_sites"] = one("""select ifnull((select sum(amount) from `tabSite Cash Issue` where project in (select name from `tabProject` where company=%(c)s)), 0)
        - ifnull((select sum(amount) from `tabSite Expense Entry` where payment_source='Site Cash' and project in (select name from `tabProject` where company=%(c)s)), 0)""")
    k["draft_si"] = int(one("select count(*) from `tabSales Invoice` where docstatus=0 and company=%(c)s"))
    k["draft_pi"] = int(one("select count(*) from `tabPurchase Invoice` where docstatus=0 and company=%(c)s"))
    k["labour_today"] = 0
    if frappe.db.exists("DocType", "Labour Attendance Log"):
        k["labour_today"] = int(one("""select count(distinct labour) from `tabLabour Attendance Log`
            where log_date=%(d)s and log_type='IN' and project in (select name from `tabProject` where company=%(c)s)"""))
    k["bank_last"] = ""
    k["bank_to_check"] = 0
    if frappe.db.exists("DocType", "Bank Transaction") and frappe.get_meta("Bank Transaction").has_field("sbi_check_status"):
        bs = sql("""select max(date(creation)) up, sum(case when ifnull(sbi_check_status, '')='' then 1 else 0 end) n
            from `tabBank Transaction` where docstatus=1 and company=%(c)s""", pf, as_dict=1)[0]
        k["bank_last"] = str(bs.up or "")
        k["bank_to_check"] = int(bs.n or 0)
    out["kpi"] = k
    # last six months: sales vs purchases (before tax)
    pf["m6"] = frappe.utils.add_months(pf["m"], -5)
    months = {}
    for r in sql("""select date_format(posting_date, '%%Y-%%m') mon, sum(base_net_total) v from `tabSales Invoice`
            where docstatus=1 and company=%(c)s and posting_date >= %(m6)s group by date_format(posting_date, '%%Y-%%m')""", pf, as_dict=1):
        months[r.mon] = {"month": r.mon, "sales": float(r.v or 0), "purchases": 0.0}
    for r in sql("""select date_format(posting_date, '%%Y-%%m') mon, sum(base_net_total) v from `tabPurchase Invoice`
            where docstatus=1 and company=%(c)s and posting_date >= %(m6)s group by date_format(posting_date, '%%Y-%%m')""", pf, as_dict=1):
        if r.mon not in months:
            months[r.mon] = {"month": r.mon, "sales": 0.0, "purchases": 0.0}
        months[r.mon]["purchases"] = float(r.v or 0)
    series = []
    for i in range(6):
        key = str(frappe.utils.add_months(pf["m6"], i))[:7]
        series.append(months.get(key) or {"month": key, "sales": 0.0, "purchases": 0.0})
    out["months"] = series
    # what is owed, by how late it is
    age_q = """select sum(case when datediff(%(d)s, due_date) <= 0 then outstanding_amount else 0 end) not_due,
        sum(case when datediff(%(d)s, due_date) between 1 and 30 then outstanding_amount else 0 end) d30,
        sum(case when datediff(%(d)s, due_date) between 31 and 60 then outstanding_amount else 0 end) d60,
        sum(case when datediff(%(d)s, due_date) between 61 and 90 then outstanding_amount else 0 end) d90,
        sum(case when datediff(%(d)s, due_date) > 90 then outstanding_amount else 0 end) d90p
        from `tab"""
    ageing = {}
    for pair in [["receive", "Sales Invoice"], ["pay", "Purchase Invoice"]]:
        a = sql(age_q + pair[1] + "` where docstatus=1 and company=%(c)s and outstanding_amount > 0", pf, as_dict=1)[0]
        ageing[pair[0]] = {"not_due": float(a.not_due or 0), "d30": float(a.d30 or 0), "d60": float(a.d60 or 0),
            "d90": float(a.d90 or 0), "d90p": float(a.d90p or 0)}
    out["ageing"] = ageing
    out["milestones"] = sql("""select so.name sales_order, so.project, so.customer, ps.payment_term, ps.sbi_stage stage,
        ps.due_date, ps.payment_amount from `tabPayment Schedule` ps
        join `tabSales Order` so on so.name = ps.parent and ps.parenttype = 'Sales Order'
        where so.docstatus=1 and so.company=%(c)s and ifnull(ps.sbi_billed, 0)=0
        and ifnull(ps.payment_term, '') != 'Non-milestone items' and ifnull(ps.sbi_stage, '') != 'Milestones pending'
        and so.status not in ('Closed', 'Completed')
        and not exists (select 1 from `tabSales Invoice` si where si.docstatus < 2 and si.sbi_source_sales_order = so.name and si.sbi_source_payment_terms like concat('%%', ps.name, '%%'))
        order by so.transaction_date, ps.idx limit 12""", pf, as_dict=1)
    out["sales"] = sql("""select name, posting_date, customer party, project, base_grand_total grand_total, status, docstatus
        from `tabSales Invoice` where company=%(c)s and docstatus < 2 order by creation desc limit 6""", pf, as_dict=1)
    out["purchases"] = sql("""select name, posting_date, supplier party, project, base_grand_total grand_total, status, docstatus
        from `tabPurchase Invoice` where company=%(c)s and docstatus < 2 order by creation desc limit 6""", pf, as_dict=1)
    # who did what in the period (Administrator and the owner only)
    if ok:
        ua = {}
        UA_TYPES = [["Sales Invoice", "Sales invoice", 1], ["Purchase Invoice", "Purchase bill", 1], ["Purchase Order", "Purchase order", 1],
            ["Sales Order", "Sales order", 1], ["Quotation", "Quotation", 1], ["Payment Entry", "Payment", 1],
            ["Material Request", "Material request", 1], ["Lead", "Lead", 1], ["Opportunity", "Opportunity", 1],
            ["Site Expense Entry", "Site expense", 0], ["Site Cash Issue", "Cash to site", 0], ["Project", "Project", 1]]
        feed = []
        for ut in UA_TYPES:
            if not frappe.db.exists("DocType", ut[0]):
                continue
            cw = " and company=%(c)s" if ut[2] and frappe.get_meta(ut[0]).has_field("company") else ""
            for r in sql("select owner, count(*) n, max(creation) last from `tab" + ut[0] + "` where date(creation) between %(pf)s and %(pt)s"
                    + cw + " and owner not like 'tally.%%' group by owner", pf, as_dict=1):
                u = ua.setdefault(r.owner, {"user": r.owner, "made": {}, "total": 0, "last_action": None, "last_login": None, "logins": 0})
                u["made"][ut[1]] = int(r.n)
                u["total"] = u["total"] + int(r.n)
                if not u["last_action"] or str(r.last) > str(u["last_action"]):
                    u["last_action"] = str(r.last)
            for r in sql("select name, owner, creation, docstatus from `tab" + ut[0] + "` where date(creation) between %(pf)s and %(pt)s"
                    + cw + " and owner not like 'tally.%%' order by creation desc limit 8", pf, as_dict=1):
                feed.append({"doctype": ut[0], "label": ut[1], "name": r.name, "owner": r.owner, "at": str(r.creation), "docstatus": r.docstatus})
        if frappe.db.exists("DocType", "Activity Log"):
            for r in sql("""select user, count(*) n, max(creation) last from `tabActivity Log` where operation='Login' and status='Success'
                    and date(creation) between %(pf)s and %(pt)s and user not like 'tally.%%' and user != 'Guest' group by user""", pf, as_dict=1):
                u = ua.setdefault(r.user, {"user": r.user, "made": {}, "total": 0, "last_action": None, "last_login": None, "logins": 0})
                u["logins"] = int(r.n)
                u["last_login"] = str(r.last)
        names = {}
        if ua:
            for r in frappe.get_all("User", filters={"name": ["in", list(ua.keys())]}, fields=["name", "full_name"]):
                names[r.name] = r.full_name or r.name
        rows_ua = []
        for key in ua:
            u = ua[key]
            u["full_name"] = names.get(key) or key
            rows_ua.append(u)
        rows_ua.sort(key=lambda x: (x["total"], x["logins"]), reverse=True)
        feed.sort(key=lambda x: x["at"], reverse=True)
        for f in feed:
            f["by"] = names.get(f["owner"]) or f["owner"]
        out["activity"] = {"users": rows_ua[:30], "feed": feed[:12]}
    # Tally data that reached ERP this financial year (owner / admin): per Tally company, by kind and month
    if ok and frappe.db.exists("DocType", "Tally Settings"):
        tset = frappe.get_doc("Tally Settings")
        tfy = fd.get("fy_from") or pf["m"]
        tl = {"fy_from": str(tfy), "enabled": int(tset.get("enabled") or 0), "heartbeat": str(tset.get("last_heartbeat") or ""),
            "error": tset.get("last_agent_error") or "", "host": tset.get("agent_host") or "", "now": str(frappe.utils.now_datetime()), "companies": []}
        tl_rows = {}
        for cm in (tset.get("companies") or []):
            tl_rows[cm.tally_company] = {"tally_company": cm.tally_company, "company": cm.get("erpnext_company") or "", "enabled": int(cm.enabled or 0),
                "reachable": int(cm.get("reachable") or 0), "co_error": cm.get("last_error") or "", "co_sync": str(cm.get("last_sync_on") or ""),
                "total": 0, "first": "", "last": "", "kinds": {"purchase": 0, "sales": 0, "payment": 0, "receipt": 0, "journal": 0},
                "months": {}, "pi_draft": 0, "si_draft": 0, "pi_sub": 0, "si_sub": 0}
        for r in sql("""select ifnull(tally_company, '') tc, company, ifnull(tally_voucher, '') tv, posting_date from `tabJournal Entry`
                where docstatus=1 and ifnull(tally_guid, '') != '' and posting_date >= %(f)s""", {"f": tfy}, as_dict=1):
            key = r.tc or r.company
            if key not in tl_rows:
                tl_rows[key] = {"tally_company": key, "company": r.company, "enabled": 0, "total": 0, "first": "", "last": "",
                    "kinds": {"purchase": 0, "sales": 0, "payment": 0, "receipt": 0, "journal": 0}, "months": {},
                    "pi_draft": 0, "si_draft": 0, "pi_sub": 0, "si_sub": 0}
            row = tl_rows[key]
            tv = (r.tv or "").lower()
            kind = "journal"
            if "purchase" in tv:
                kind = "purchase"
            elif "sales" in tv or "gst invoice" in tv or "credit note" in tv:
                kind = "sales"
            elif "payment" in tv:
                kind = "payment"
            elif "receipt" in tv:
                kind = "receipt"
            row["kinds"][kind] = row["kinds"][kind] + 1
            row["total"] = row["total"] + 1
            pd_ = str(r.posting_date)
            if not row["first"] or pd_ < row["first"]:
                row["first"] = pd_
            if pd_ > row["last"]:
                row["last"] = pd_
            mk = pd_[:7]
            row["months"][mk] = row["months"].get(mk, 0) + 1
        for tl_dt in [["Purchase Invoice", "pi"], ["Sales Invoice", "si"]]:
            for r in sql("select ifnull(tally_company, '') tc, company, docstatus, count(*) n, max(posting_date) last from `tab" + tl_dt[0]
                    + "` where docstatus < 2 and ifnull(tally_guid, '') != '' and posting_date >= %(f)s group by tc, company, docstatus", {"f": tfy}, as_dict=1):
                row = tl_rows.get(r.tc or r.company)
                if not row:
                    continue
                row[tl_dt[1] + ("_draft" if r.docstatus == 0 else "_sub")] = int(r.n)
                if str(r.last) > row["last"]:
                    row["last"] = str(r.last)
        tl["companies"] = [tl_rows[x] for x in tl_rows]
        out["tally"] = tl
    done = True

# ================================================================== HR: attendance for a day, a salary month or any dates
HRS_MAP = [["start_day", "sbi_salary_start_day", 1], ["full_hours", "sbi_full_day_hours", 8.0], ["half_hours", "sbi_half_day_hours", 4.0],
    ["office_name", "sbi_office_name", ""], ["office_lat", "sbi_office_latitude", 0.0], ["office_lng", "sbi_office_longitude", 0.0],
    ["office_radius", "sbi_office_radius", 200], ["block_outside", "sbi_block_outside", 1], ["in_time", "sbi_office_in_time", "09:30"],
    ["out_time", "sbi_office_out_time", "18:30"], ["late_grace", "sbi_late_grace", 10], ["reminder", "sbi_reminder_minutes", 15]]
HRS = {}
for pair in HRS_MAP:
    HRS[pair[0]] = pair[2]
if act in ("hr", "hr_office", "hr_settings_save", "hr_mark_att") and frappe.db.exists("DocType", "HR Settings"):
    hm = frappe.get_meta("HR Settings")
    for pair in HRS_MAP:
        if hm.has_field(pair[1]):
            v = frappe.db.get_single_value("HR Settings", pair[1])
            if v not in (None, "") and not (pair[0] in ("start_day", "full_hours", "half_hours", "office_radius") and not v):
                HRS[pair[0]] = v
    for k in ("in_time", "out_time"):
        tp = str(HRS[k] or "").split(":")
        HRS[k] = ("0" + tp[0])[-2:] + ":" + (tp[1] if len(tp) > 1 else "00")[:2] if tp[0] else ""
CK_PLUS = frappe.db.exists("DocType", "Employee Checkin") and frappe.get_meta("Employee Checkin").has_field("sbi_within")
HR_F = fd.get("from_date") or fd.get("date") or frappe.utils.nowdate()
HR_T = fd.get("to_date") or HR_F
if HR_T < HR_F:
    hr_tmp = HR_F
    HR_F = HR_T
    HR_T = hr_tmp
pf["f"] = HR_F
pf["t"] = HR_T
OFFICE_SQL = """select c.employee, max(e.employee_name) employee_name, max(e.company) company, date(c.time) d,
    min(case when c.log_type='IN' then c.time end) first_in, max(case when c.log_type='OUT' then c.time end) last_out,
    substring_index(group_concat(c.log_type order by c.time desc separator '|'), '|', 1) last_type, count(*) punches,
    """ + ("sum(case when ifnull(c.sbi_within, 1)=0 then 1 else 0 end) outside, max(ifnull(c.sbi_distance, 0)) max_dist," if CK_PLUS else "0 outside, 0 max_dist,") + """
    max(e.designation) designation
    from `tabEmployee Checkin` c join `tabEmployee` e on e.name = c.employee
    where date(c.time) between %(f)s and %(t)s""" + (" and e.company=%(c)s" if company else "") + NO_TEST_E + """
    group by c.employee, date(c.time) order by c.employee, d"""

# manual attendance (HR): labels and holiday lists
ATT_REASON = frappe.db.exists("DocType", "Attendance") and frappe.get_meta("Attendance").has_field("sbi_att_reason")
LT_SHORT = {"Casual Leave": "CL", "Medical Leave": "ML", "Sick Leave": "SL", "Restricted Holiday": "RH", "Compensatory Off": "CO",
    "Leave Without Pay": "LoP", "Privilege Leave": "PL"}
def att_label(a, short=LT_SHORT):
    if a.status == "On Leave":
        return short.get(a.leave_type) or a.leave_type or "Leave"
    if a.status == "Absent":
        return "Not reported" if "not reported" in (a.reason or "").lower() else ("LoP" if "loss of pay" in (a.reason or "").lower() else "Absent")
    return a.status
HOL_LISTS = []
if act in ("hr", "hr_att_manual") and frappe.db.exists("DocType", "Holiday List"):
    for x in sql("select distinct holiday_list from `tabHoliday List Assignment` where docstatus=1" + (" and assigned_to=%(c)s" if company else ""), pf) if frappe.db.exists("DocType", "Holiday List Assignment") else []:
        if x[0] and x[0] not in HOL_LISTS:
            HOL_LISTS.append(x[0])
    for x in sql("select default_holiday_list from `tabCompany`" + (" where name=%(c)s" if company else ""), pf):
        if x[0] and x[0] not in HOL_LISTS:
            HOL_LISTS.append(x[0])
HOL_LISTS_SQL = "''"
if HOL_LISTS:
    hl_keys = []
    for hl_i in range(len(HOL_LISTS)):
        pf["hl" + str(hl_i)] = HOL_LISTS[hl_i]
        hl_keys.append("%(hl" + str(hl_i) + ")s")
    HOL_LISTS_SQL = ", ".join(hl_keys)
LEAVE_OTHERS = []
if act in ("hr", "hr_att_manual") and frappe.db.exists("DocType", "Leave Type"):
    for x in sql("select name from `tabLeave Type` order by name"):
        if x[0] not in ("Casual Leave", "Medical Leave", "Restricted Holiday", "Compensatory Off", "Leave Without Pay"):
            LEAVE_OTHERS.append(x[0])

if act == "hr":
    pc = " and project in (select name from `tabProject` where company=%(c)s)" if company else ""
    sites = []
    labour_total = 0
    if frappe.db.exists("DocType", "Labour Attendance Log"):
        sites = sql("""select t.project, count(distinct t.labour) labour, count(*) present, sum(t.out_fence) outside, sum(ifnull(lb.daily_wage, 0)) wage
            from (select project, labour, log_date, max(case when ifnull(within_geofence, 1)=0 then 1 else 0 end) out_fence
                from `tabLabour Attendance Log` where log_date between %(f)s and %(t)s and log_type='IN' and ifnull(labour, '')!=''""" + pc + """
                group by project, labour, log_date) t
            left join `tabLabour` lb on lb.name = t.labour
            group by t.project order by present desc""", pf, as_dict=1)
        labour_total = int(sql("select count(*) from `tabLabour` where status='Active'")[0][0] or 0)
    ec = " and company=%(c)s" if company else ""
    emp = {"active": 0, "status": []}
    staff = []
    if frappe.db.exists("DocType", "Employee"):
        staff = sql("select name, employee_name, designation, ifnull(user_id, '') user_id, date_of_joining from `tabEmployee` where status='Active'" + ec + NO_TEST + " order by employee_name", pf, as_dict=1)
        emp["active"] = len(staff)
    if frappe.db.exists("DocType", "Attendance"):
        emp["status"] = sql("select status, count(*) n from `tabAttendance` where attendance_date between %(f)s and %(t)s and docstatus=1" + ec + NO_TEST_EMP +
            " group by status", pf, as_dict=1)
    office = {}
    days = []
    if frappe.db.exists("DocType", "Employee Checkin"):
        days = sql(OFFICE_SQL, pf, as_dict=1)
    for r in days:
        hrs = 0.0
        if r.first_in and r.last_out and r.last_out > r.first_in:
            hrs = frappe.utils.time_diff_in_hours(r.last_out, r.first_in)
        o = office.get(r.employee)
        if not o:
            o = {"employee": r.employee, "employee_name": r.employee_name, "designation": r.designation, "days": 0, "full": 0, "half": 0,
                "short": 0, "no_out": 0, "hours": 0.0, "outside": 0, "punches": 0, "late": 0}
            office[r.employee] = o
        o["days"] = o["days"] + 1
        if HRS["in_time"] and r.first_in and r.first_in > frappe.utils.add_to_date(frappe.utils.get_datetime(str(r.d) + " " + HRS["in_time"] + ":00"), minutes=frappe.utils.cint(HRS["late_grace"])):
            o["late"] = o["late"] + 1
        o["hours"] = o["hours"] + hrs
        o["outside"] = o["outside"] + int(r.outside or 0)
        o["punches"] = o["punches"] + int(r.punches or 0)
        if not r.last_out or (r.first_in and r.last_out < r.first_in):
            o["no_out"] = o["no_out"] + 1
        elif hrs >= frappe.utils.flt(HRS["full_hours"]):
            o["full"] = o["full"] + 1
        elif hrs >= frappe.utils.flt(HRS["half_hours"]):
            o["half"] = o["half"] + 1
        else:
            o["short"] = o["short"] + 1
        if HR_F == HR_T:
            o["first_in"] = str(r.first_in or "")[11:16]
            o["last_out"] = str(r.last_out or "")[11:16] if (r.last_out and (not r.first_in or r.last_out > r.first_in)) else ""
            o["last_type"] = r.last_type
            o["max_dist"] = r.max_dist
    # punches where the face did not match the saved photos (allowed after 3 tries): HR checks these
    if frappe.db.exists("DocType", "Employee Checkin") and frappe.get_meta("Employee Checkin").has_field("sbi_face_match"):
        for x in sql("""select employee, count(*) n from `tabEmployee Checkin` where date(time) between %(f)s and %(t)s
                and sbi_face_match like '%%allowed%%' group by employee""", pf, as_dict=1):
            if office.get(x.employee):
                office[x.employee]["face_bad"] = int(x.n)
    rows = []
    for s in staff:
        o = office.get(s.name)
        if o:
            o["hours"] = round(o["hours"], 2)
            rows.append(o)
        else:
            rows.append({"employee": s.name, "employee_name": s.employee_name, "designation": s.designation, "days": 0, "hours": 0,
                "outside": 0, "punches": 0, "full": 0, "half": 0, "short": 0, "no_out": 0, "no_login": 0 if s.user_id else 1})
    for k in office:
        found = False
        for s in staff:
            if s.name == k:
                found = True
        if not found:
            rows.append(office[k])
    pend = {}
    for pair in [["leave", "Leave Application", "status='Open' and docstatus=0"],
                 ["expense", "Expense Claim", "docstatus=0"],
                 ["advance", "Employee Advance", "docstatus=0"]]:
        pend[pair[0]] = 0
        if frappe.db.exists("DocType", pair[1]):
            pend[pair[0]] = int(sql("select count(*) from `tab" + pair[1] + "` where " + pair[2] + ec, pf)[0][0] or 0)
    # attendance completion: every working day (not Sunday, not a holiday, up to today, from joining) needs an attendance record
    hol_d = {}
    for h in sql("select holiday_date from `tabHoliday` where parent in (" + HOL_LISTS_SQL + ") and holiday_date between %(f)s and %(t)s", pf):
        hol_d[str(h[0])] = 1
    wdays = []
    wd_cur = frappe.utils.getdate(HR_F)
    wd_end = frappe.utils.getdate(HR_T)
    if wd_end > frappe.utils.getdate(frappe.utils.nowdate()):
        wd_end = frappe.utils.getdate(frappe.utils.nowdate())
    while wd_cur <= wd_end:
        if wd_cur.weekday() != 6 and not hol_d.get(str(wd_cur)):
            wdays.append(str(wd_cur))
        wd_cur = frappe.utils.add_days(wd_cur, 1)
    att_map = {}
    if frappe.db.exists("DocType", "Attendance"):
        att_cols = "employee, attendance_date d, status, ifnull(leave_type, '') leave_type, " + ("ifnull(sbi_att_reason, '')" if ATT_REASON else "''") + " reason"
        for a in sql("select " + att_cols + " from `tabAttendance` where attendance_date between %(f)s and %(t)s and docstatus=1", pf, as_dict=1):
            att_map[a.employee + "|" + str(a.d)] = att_label(a)
    joins = {}
    for s in staff:
        joins[s.name] = str(s.date_of_joining or "")
    a_exp = 0
    a_mark = 0
    for r in rows:
        jd = joins.get(r["employee"], "")
        ne = 0
        nm = 0
        first_p = ""
        for x in wdays:
            if jd and x < jd:
                continue
            ne = ne + 1
            if att_map.get(r["employee"] + "|" + x):
                nm = nm + 1
            elif not first_p:
                first_p = x
        r["att_exp"] = ne
        r["att_marked"] = nm
        r["att_pending"] = ne - nm
        r["att_first_pending"] = first_p
        if HR_F == HR_T:
            r["att"] = att_map.get(r["employee"] + "|" + HR_F, "")
        a_exp = a_exp + ne
        a_mark = a_mark + nm
    att_done = {"expected": a_exp, "marked": a_mark, "pending": a_exp - a_mark, "work_days": len(wdays),
        "off_day": 1 if (HR_F == HR_T and not wdays and frappe.utils.getdate(HR_F) <= frappe.utils.getdate(frappe.utils.nowdate())) else 0}
    out = {"from_date": HR_F, "to_date": HR_T, "sites": sites, "labour_total": labour_total, "employees": emp, "office": rows,
        "pending": pend, "settings": HRS, "office_ready": 1 if CK_PLUS else 0, "att_done": att_done, "leave_types": LEAVE_OTHERS}
    done = True

if act == "hr_site":
    if not project:
        frappe.throw("Pick a project.")
    out["rows"] = sql("""select l.labour, max(l.labour_name) labour_name, count(distinct l.log_date) days,
        min(case when l.log_type='IN' then l.log_datetime end) first_in, max(l.log_datetime) last_punch,
        substring_index(group_concat(l.log_type order by l.log_datetime desc separator '|'), '|', 1) last_type,
        min(ifnull(l.within_geofence, 1)) in_fence, max(l.verification_method) method, count(*) punches,
        max(lb.skill) skill, max(lb.daily_wage) wage
        from `tabLabour Attendance Log` l left join `tabLabour` lb on lb.name = l.labour
        where l.project=%(p)s and l.log_date between %(f)s and %(t)s and ifnull(l.labour, '')!='' group by l.labour order by first_in""", pf, as_dict=1)
    done = True

if act == "hr_office":
    emp_id = fd.get("employee") or ""
    if not emp_id:
        frappe.throw("Pick an employee.")
    pf["e"] = emp_id
    cols = "name, log_type, time, latitude, longitude, ifnull(device_id, '') device_id"
    if CK_PLUS:
        cols = cols + ", ifnull(sbi_distance, 0) distance, ifnull(sbi_within, 1) within, ifnull(sbi_photo, '') photo, ifnull(sbi_accuracy, 0) accuracy, ifnull(sbi_remarks, '') remarks"
    if frappe.get_meta("Employee Checkin").has_field("sbi_address"):
        cols = cols + ", ifnull(sbi_address, '') address"
    out["employee"] = frappe.db.get_value("Employee", emp_id, ["name", "employee_name", "designation", "company"], as_dict=1)
    out["punches"] = sql("select " + cols + " from `tabEmployee Checkin` where employee=%(e)s and date(time) between %(f)s and %(t)s order by time", pf, as_dict=1)
    out["attendance"] = sql("select name, attendance_date, status, docstatus from `tabAttendance` where employee=%(e)s and attendance_date between %(f)s and %(t)s and docstatus < 2", pf, as_dict=1)
    out["settings"] = HRS
    done = True

if act == "hr_settings_save":
    vals = {}
    sd = frappe.utils.cint(fd.get("start_day") or 1)
    if sd < 1 or sd > 28:
        frappe.throw("The salary month must start on a day from 1 to 28.")
    vals["sbi_salary_start_day"] = sd
    full = frappe.utils.flt(fd.get("full_hours") or 8)
    half = frappe.utils.flt(fd.get("half_hours") or 4)
    if full <= 0 or half <= 0 or half > full:
        frappe.throw("Half-day hours must be more than 0 and not more than full-day hours.")
    vals["sbi_full_day_hours"] = full
    vals["sbi_half_day_hours"] = half
    if fd.get("office_lat") not in (None, "") or fd.get("office_lng") not in (None, ""):
        la = frappe.utils.flt(fd.get("office_lat"))
        lo = frappe.utils.flt(fd.get("office_lng"))
        if la < -90 or la > 90 or lo < -180 or lo > 180:
            frappe.throw("The office location is not valid.")
        vals["sbi_office_latitude"] = la
        vals["sbi_office_longitude"] = lo
    vals["sbi_office_name"] = (fd.get("office_name") or "")[:140]
    vals["sbi_office_radius"] = max(20, frappe.utils.cint(fd.get("office_radius") or 200))
    vals["sbi_block_outside"] = 1 if str(fd.get("block_outside") or "0") in ("1", "true") else 0
    for pair in [["in_time", "sbi_office_in_time"], ["out_time", "sbi_office_out_time"]]:
        tv = (fd.get(pair[0]) or "").strip()
        if tv:
            tp = tv.split(":")
            if len(tp) < 2 or not tp[0].isdigit() or not tp[1][:2].isdigit() or int(tp[0]) > 23 or int(tp[1][:2]) > 59:
                frappe.throw("Office time " + tv + " is not valid. Use HH:MM, for example 09:30.")
            vals[pair[1]] = ("0" + tp[0])[-2:] + ":" + tp[1][:2] + ":00"
    if vals.get("sbi_office_in_time") and vals.get("sbi_office_out_time") and vals["sbi_office_out_time"] <= vals["sbi_office_in_time"]:
        frappe.throw("Office end time must be after the start time.")
    vals["sbi_late_grace"] = max(0, min(240, frappe.utils.cint(fd.get("late_grace") or 0)))
    vals["sbi_reminder_minutes"] = max(0, min(120, frappe.utils.cint(fd.get("reminder") if fd.get("reminder") not in (None, "") else 15)))
    hm = frappe.get_meta("HR Settings")
    for k in vals:
        if not hm.has_field(k):
            frappe.throw("Run the Lite ERP installer again: HR Settings has no field " + k + ".")
    for k in vals:
        frappe.db.set_value("HR Settings", "HR Settings", k, vals[k])
    out = {"ok": 1}
    done = True

# HR marks a day (or days) by hand: present / half day / leave (CL ML RH CO other) / loss of pay / not reported
if act == "hr_att_manual":
    am_emp = fd.get("employee") or ""
    if not am_emp or not frappe.db.exists("Employee", am_emp):
        frappe.throw("Choose the employee.")
    am_e = frappe.db.get_value("Employee", am_emp, ["employee_name", "company", "date_of_joining"], as_dict=1)
    am_kind = fd.get("kind") or ""
    am_lt = fd.get("leave_type") or ""
    am_note = (fd.get("reason") or "").strip()[:140]
    am_rep = str(fd.get("replace") or "0") in ("1", "true")
    am_map = {"present": "Present", "half": "Half Day", "leave": "On Leave", "lop": "On Leave", "nr": "Absent"}
    if am_kind not in am_map:
        frappe.throw("Choose what to mark.")
    am_st = am_map[am_kind]
    if am_kind == "leave":
        am_lt = {"CL": "Casual Leave", "ML": "Medical Leave", "RH": "Restricted Holiday", "CO": "Compensatory Off"}.get(am_lt, am_lt)
        if not am_lt or not frappe.db.exists("Leave Type", am_lt):
            frappe.throw("Choose the leave type (" + (am_lt or "none") + " is not set up).")
    elif am_kind == "lop":
        am_lt = "Leave Without Pay" if frappe.db.exists("Leave Type", "Leave Without Pay") else ""
        if not am_lt:
            am_st = "Absent"
        if not am_note:
            am_note = "Loss of pay"
    else:
        am_lt = ""
    if am_kind == "nr":
        am_note = "Not reported" + ((" – " + am_note) if am_note and "not reported" not in am_note.lower() else "")
    am_f = frappe.utils.getdate(fd.get("from_date") or frappe.utils.nowdate())
    am_t = frappe.utils.getdate(fd.get("to_date") or str(am_f))
    if am_t < am_f:
        am_x = am_f
        am_f = am_t
        am_t = am_x
    if am_t > frappe.utils.getdate(frappe.utils.nowdate()):
        frappe.throw("Attendance cannot be marked for a future date. For planned leave, use Apply leave (Leave Application).")
    if (am_t - am_f).days > 62:
        frappe.throw("Mark at most two months at a time.")
    am_hol = {}
    pf["am_f"] = str(am_f)
    pf["am_t"] = str(am_t)
    for h in sql("select holiday_date from `tabHoliday` where parent in (" + HOL_LISTS_SQL + ") and holiday_date between %(am_f)s and %(am_t)s", pf):
        am_hol[str(h[0])] = 1
    am_join = str(am_e.date_of_joining or "")
    made = []
    skipped = []
    errors = []
    am_cur = am_f
    while am_cur <= am_t:
        ds = str(am_cur)
        am_cur = frappe.utils.add_days(am_cur, 1)
        if am_join and ds < am_join:
            skipped.append(ds + " (before joining)")
            continue
        off = frappe.utils.getdate(ds).weekday() == 6 or am_hol.get(ds)
        if off and am_kind not in ("present", "half"):
            skipped.append(ds + (" (Sunday)" if frappe.utils.getdate(ds).weekday() == 6 else " (holiday)"))
            continue
        have = frappe.get_all("Attendance", filters={"employee": am_emp, "attendance_date": ds, "docstatus": ["<", 2]}, fields=["name", "docstatus", "status"])
        if have and not am_rep:
            skipped.append(ds + " (already " + have[0].status + ")")
            continue
        try:
            for hv in have:
                if hv.docstatus == 1:
                    od = frappe.get_doc("Attendance", hv.name)
                    od.flags.ignore_permissions = True
                    od.cancel()
                else:
                    frappe.delete_doc("Attendance", hv.name, ignore_permissions=True)
            att = frappe.get_doc({"doctype": "Attendance", "employee": am_emp, "attendance_date": ds, "status": am_st, "company": am_e.company})
            if am_lt:
                att.leave_type = am_lt
            if ATT_REASON:
                att.sbi_att_reason = am_note
            att.flags.ignore_permissions = True
            att.insert(ignore_permissions=True)
            att.submit()
            made.append(ds)
        except Exception as e:
            errors.append(ds + ": " + frappe.utils.strip_html(str(e))[:160])
    out = {"made": made, "skipped": skipped, "errors": errors, "employee_name": am_e.employee_name,
        "label": (LT_SHORT.get(am_lt) or am_lt) if am_st == "On Leave" else ("Not reported" if am_kind == "nr" else am_st)}
    done = True

if act == "hr_mark_att":
    if HR_T > frappe.utils.nowdate():
        HR_T = frappe.utils.nowdate()
        pf["t"] = HR_T
    full = frappe.utils.flt(HRS["full_hours"])
    half = frappe.utils.flt(HRS["half_hours"])
    have = {}
    for a in sql("select employee, attendance_date from `tabAttendance` where attendance_date between %(f)s and %(t)s and docstatus < 2", pf, as_dict=1):
        have[a.employee + "|" + str(a.attendance_date)] = 1
    made = 0
    present = 0
    halfd = 0
    skipped = 0
    no_out = 0
    short = 0
    errors = []
    for r in sql(OFFICE_SQL, pf, as_dict=1):
        if have.get(r.employee + "|" + str(r.d)):
            skipped = skipped + 1
            continue
        if not r.last_out or not r.first_in or r.last_out <= r.first_in:
            no_out = no_out + 1
            continue
        hrs = frappe.utils.time_diff_in_hours(r.last_out, r.first_in)
        st = "Present" if hrs >= full else ("Half Day" if hrs >= half else "")
        if not st:
            short = short + 1
            continue
        try:
            att = frappe.get_doc({"doctype": "Attendance", "employee": r.employee, "attendance_date": r.d, "status": st, "company": r.company,
                "in_time": r.first_in, "out_time": r.last_out, "working_hours": round(hrs, 2)})
            if HRS["in_time"]:
                lim = frappe.utils.add_to_date(frappe.utils.get_datetime(str(r.d) + " " + HRS["in_time"] + ":00"), minutes=frappe.utils.cint(HRS["late_grace"]))
                if r.first_in > lim:
                    att.late_entry = 1
            if HRS["out_time"] and r.last_out < frappe.utils.get_datetime(str(r.d) + " " + HRS["out_time"] + ":00"):
                att.early_exit = 1
            att.insert(ignore_permissions=True)
            att.submit()
            made = made + 1
            if st == "Present":
                present = present + 1
            else:
                halfd = halfd + 1
        except Exception as e:
            errors.append((r.employee_name or r.employee) + " " + str(r.d) + ": " + frappe.utils.strip_html(str(e))[:160])
    out = {"made": made, "present": present, "half": halfd, "skipped": skipped, "no_out": no_out, "short": short, "errors": errors[:20]}
    done = True

# ================================================================== BANK: accounts and how up to date they are
BANK_REASONS = ("Loan / capital", "Transfer between own accounts", "Advance (invoice to follow)", "Salary / wages",
    "Bank charges / interest", "Tax / statutory payment", "Refund / return", "Cash deposit / withdrawal", "Other")

if act == "bank_accounts":
    cc = " and ba.company=%(c)s" if company else ""
    rows = sql("""select ba.name, ba.account_name, ba.bank, ba.bank_account_no, ba.account, ba.company, ifnull(ba.account_type, '') acc_type,
        """ + ("ifnull(ba.sbi_purposes, '')" if frappe.get_meta("Bank Account").has_field("sbi_purposes") else "''") + """ purposes,
        """ + ("ifnull(ba.sbi_stmt_template, '')" if frappe.get_meta("Bank Account").has_field("sbi_stmt_template") else "''") + """ stmt_template,
        """ + ("ifnull(ba.sbi_stmt_periods, '')" if frappe.get_meta("Bank Account").has_field("sbi_stmt_periods") else "''") + """ stmt_periods
        from `tabBank Account` ba where ifnull(ba.is_company_account, 0)=1 and ifnull(ba.disabled, 0)=0""" + cc +
        " order by ba.account_name", pf, as_dict=1)
    # everything on the cards is for the financial year picked at the top
    fyf = (fd.get("fy_from") or "")[:10]
    fyt = (fd.get("fy_to") or "")[:10]
    if not fyf or not fyt:
        fyr = sql("select year_start_date, year_end_date from `tabFiscal Year` where %s between year_start_date and year_end_date limit 1", frappe.utils.today())
        if fyr:
            fyf, fyt = str(fyr[0][0]), str(fyr[0][1])
        else:
            td = frappe.utils.today()
            y = int(td[:4]) if td[5:7] >= "04" else int(td[:4]) - 1
            fyf, fyt = str(y) + "-04-01", str(y + 1) + "-03-31"
    out["fy_from"] = fyf
    out["fy_to"] = fyt
    for r in rows:
        st = sql("""select min(date) first_tx, max(date) last_tx, max(date(creation)) last_upload, count(*) n_all,
            sum(case when date between %(f)s and %(t)s then 1 else 0 end) n_lines,
            sum(case when date between %(f)s and %(t)s and ifnull(sbi_check_status, '')='' then 1 else 0 end) to_check,
            sum(case when date between %(f)s and %(t)s and sbi_check_status='Matched' then 1 else 0 end) matched,
            sum(case when date between %(f)s and %(t)s and sbi_check_status='No Invoice' then 1 else 0 end) no_invoice
            from `tabBank Transaction` where docstatus=1 and bank_account=%(b)s""", {"f": fyf, "t": fyt, "b": r.name}, as_dict=1)[0]
        r.update(st)
        # statement periods uploaded (from the files), merged; days not covered up to yesterday are "missing"
        per = []
        try:
            per = json.loads(r.stmt_periods or "[]")
        except Exception:
            per = []
        if not per and st.first_tx:
            per = [[str(st.first_tx), str(st.last_tx)]]
        per = sorted([[str(x[0])[:10], str(x[1])[:10]] for x in per if x and x[0] and x[1]])
        merged = []
        for x in per:
            if merged and x[0] <= str(frappe.utils.add_days(merged[-1][1], 1)):
                if x[1] > merged[-1][1]:
                    merged[-1][1] = x[1]
            else:
                merged.append([x[0], x[1]])
        # only this financial year: from its start (or the account's first statement, if later) up to yesterday or the year end
        yday = str(frappe.utils.add_days(frappe.utils.today(), -1))
        upto = yday if yday < fyt else fyt
        ws = fyf
        if merged and merged[0][0] > ws:
            ws = merged[0][0]
        inyr = []
        for x in merged:
            a0 = x[0] if x[0] > fyf else fyf
            a1 = x[1] if x[1] < fyt else fyt
            if a0 <= a1:
                inyr.append([a0, a1])
        gaps = []
        if merged and ws <= upto:
            cur = ws
            for x in inyr:
                if x[0] > cur:
                    g1 = str(frappe.utils.add_days(x[0], -1))
                    gaps.append([cur, g1 if g1 < upto else upto])
                nxt = str(frappe.utils.add_days(x[1], 1))
                if nxt > cur:
                    cur = nxt
                if cur > upto:
                    break
            if cur <= upto:
                gaps.append([cur, upto])
        gaps = [g for g in gaps if g[0] <= g[1]]
        r.any_stmt = 1 if merged else 0
        r.first_date = inyr[0][0] if inyr else None
        r.last_date = inyr[-1][1] if inyr else None
        r.gaps = gaps
        r.missing_days = sum([frappe.utils.date_diff(g[1], g[0]) + 1 for g in gaps])
        r.stmt_periods = None
        # reconciliation: what is left to check, statement balance against the books
        rc = sql("""select ifnull(sum(case when ifnull(sbi_check_status, '')='' then deposit else 0 end), 0) in_open,
            ifnull(sum(case when ifnull(sbi_check_status, '')='' then withdrawal else 0 end), 0) out_open,
            min(case when ifnull(sbi_check_status, '')='' then date end) oldest_open,
            sum(case when status='Reconciled' then 1 else 0 end) erp_reconciled,
            ifnull(sum(case when date >= %(m)s then deposit else 0 end), 0) in_month,
            ifnull(sum(case when date >= %(m)s then withdrawal else 0 end), 0) out_month
            from `tabBank Transaction` where docstatus=1 and bank_account=%(b)s and date between %(f)s and %(t)s""",
            {"m": frappe.utils.get_first_day(frappe.utils.today()), "b": r.name, "f": fyf, "t": fyt}, as_dict=1)[0]
        r.update(rc)
        r.checked = (r.matched or 0) + (r.no_invoice or 0)
        r.stmt_balance = None
        last = sql("""select transaction_id from `tabBank Transaction` where docstatus=1 and bank_account=%s and date <= %s
            order by date desc, creation desc, name desc limit 1""", (r.name, fyt))
        if last and last[0][0]:
            parts = (last[0][0] or "").split("|")
            if len(parts) > 4 and parts[4].strip():
                btxt = parts[4].strip().lower()
                num = "".join([ch for ch in btxt if ch.isdigit() or ch in ".-"])
                if num and num not in ("-", "."):
                    bal = frappe.utils.flt(num)
                    if "dr" in btxt and bal > 0:
                        bal = -bal
                    r.stmt_balance = bal
        r.book_balance = None
        if r.account:
            bb = sql("""select ifnull(sum(debit - credit), 0) from `tabGL Entry` where account=%s and is_cancelled=0
                and posting_date <= %s""", (r.account, r.last_date or frappe.utils.today()))
            r.book_balance = frappe.utils.flt(bb[0][0]) if bb else 0
            r.book_today = frappe.utils.flt(sql("""select ifnull(sum(debit - credit), 0) from `tabGL Entry` where account=%s and is_cancelled=0""", r.account)[0][0])
        r.difference = round(r.stmt_balance - r.book_balance, 2) if (r.stmt_balance is not None and r.book_balance is not None) else None
    out["accounts"] = rows
    out["reasons"] = BANK_REASONS
    done = True

# ================================================================== BANK: add / edit a company bank account (simple form)
BANK_ACC_TYPES = ["Savings", "Current", "Loan", "Other"]
BANK_PURPOSES = ["Purchase", "Sales", "Site expense", "Salary", "Equipment", "Travel", "GST / Tax", "Loan / EMI", "Petty cash"]

if act == "bank_acc_get":
    bco = fd.get("company") or company
    used = []
    if frappe.get_meta("Bank Account").has_field("sbi_purposes"):
        for x in sql("select ifnull(sbi_purposes, '') p from `tabBank Account` where ifnull(sbi_purposes, '') != ''"):
            for p in x[0].split(","):
                p = p.strip()
                if p and p not in BANK_PURPOSES and p not in used:
                    used.append(p)
    out = {"banks": frappe.get_all("Bank", pluck="name", order_by="name", limit_page_length=500),
        "types": BANK_ACC_TYPES, "purposes": BANK_PURPOSES + used,
        "ledgers": sql("""select name, account_name from `tabAccount` where company=%s and account_type='Bank' and is_group=0 and ifnull(disabled, 0)=0
            order by account_name""", bco, as_dict=1), "acc": None}
    ba = fd.get("name") or ""
    if ba and frappe.db.exists("Bank Account", ba):
        d = frappe.get_doc("Bank Account", ba)
        out["acc"] = {"name": d.name, "account_name": d.account_name, "bank": d.bank, "last6": (d.bank_account_no or "")[-6:],
            "type": d.get("account_type") or "", "account": d.account, "purposes": [p.strip() for p in (d.get("sbi_purposes") or "").split(",") if p.strip()],
            "branch": d.get("branch_code") or "", "is_default": d.get("is_default") or 0}
    done = True

if act == "bank_acc_save":
    data = json.loads(fd.get("data") or "{}")
    bco = data.get("company") or company
    last6 = "".join([ch for ch in (data.get("last6") or "") if ch.isdigit()])
    if len(last6) != 6:
        frappe.throw("Give the last 6 digits of the account number.")
    bank = (data.get("bank") or "").strip()
    if not bank:
        frappe.throw("Give the bank name.")
    if not frappe.db.exists("Bank", bank):
        frappe.get_doc({"doctype": "Bank", "bank_name": bank}).insert(ignore_permissions=True)
    atype = data.get("type") if data.get("type") in BANK_ACC_TYPES else "Other"
    if not frappe.db.exists("Bank Account Type", atype):
        frappe.get_doc({"doctype": "Bank Account Type", "account_type": atype}).insert(ignore_permissions=True)
    purposes = []
    for p in (data.get("purposes") or []):
        p = (p or "").replace(",", " ").strip()[:40]
        if p and p not in purposes:
            purposes.append(p)
    aname = (data.get("account_name") or "").strip() or (atype + " A/c " + last6)
    # the ledger the bank posts to: the one picked, or a new one under the company's bank group
    ledger = data.get("account") or ""
    if ledger and not frappe.db.exists("Account", {"name": ledger, "company": bco}):
        ledger = ""
    if not ledger:
        parent = ""
        if atype == "Loan":
            parent = frappe.db.get_value("Account", {"company": bco, "is_group": 1, "account_name": ["like", "%Overdraft%"]}, "name") or \
                frappe.db.get_value("Account", {"company": bco, "is_group": 1, "account_name": ["like", "Loans (Liabilities)%"]}, "name") or ""
        if not parent:
            parent = frappe.db.get_value("Account", {"company": bco, "is_group": 1, "account_type": "Bank"}, "name") or \
                frappe.db.get_value("Account", {"company": bco, "is_group": 1, "account_name": ["like", "Bank Accounts%"]}, "name")
        if not parent:
            frappe.throw("No bank group in the chart of accounts of " + bco + ". Pick the ledger instead.")
        lname = (bank + " " + atype + " " + last6)[:120]
        ledger = frappe.db.get_value("Account", {"company": bco, "account_name": lname}, "name")
        if not ledger:
            acc = frappe.get_doc({"doctype": "Account", "account_name": lname, "parent_account": parent, "company": bco,
                "account_type": "Bank", "is_group": 0})
            acc.insert(ignore_permissions=True)
            ledger = acc.name
    name = data.get("name") or ""
    if name and frappe.db.exists("Bank Account", name):
        d = frappe.get_doc("Bank Account", name)
    else:
        d = frappe.new_doc("Bank Account")
        d.account_name = aname
    d.bank = bank
    d.account_type = atype
    d.bank_account_no = last6
    d.is_company_account = 1
    d.company = bco
    d.account = ledger
    if frappe.get_meta("Bank Account").has_field("sbi_purposes"):
        d.sbi_purposes = ", ".join(purposes)
    if data.get("branch") is not None and frappe.get_meta("Bank Account").has_field("branch_code"):
        d.branch_code = (data.get("branch") or "").strip()[:60]
    d.flags.ignore_permissions = True
    if name:
        d.save(ignore_permissions=True)
    else:
        d.insert(ignore_permissions=True)
    out = {"name": d.name, "ledger": ledger}
    done = True

if act == "bank_tpl_clear":
    ba = fd.get("bank_account") or ""
    if ba and frappe.db.exists("Bank Account", ba) and frappe.get_meta("Bank Account").has_field("sbi_stmt_template"):
        frappe.db.set_value("Bank Account", ba, "sbi_stmt_template", "", update_modified=False)
    out = {"ok": 1}
    done = True

# ================================================================== BANK: save an uploaded statement
if act == "bank_upload":
    ba = fd.get("bank_account") or ""
    if not ba or not frappe.db.exists("Bank Account", ba):
        frappe.throw("Pick the bank account.")
    bco = frappe.db.get_value("Bank Account", ba, "company") or company
    cur = frappe.db.get_value("Company", bco, "default_currency") or "INR"
    rows = json.loads(fd.get("rows") or "[]")
    made = 0
    skipped = 0
    # the period this statement covers: given on the upload page, else its first and last entry
    pfrom = (fd.get("period_from") or "")[:10]
    pto = (fd.get("period_to") or "")[:10]
    ds = sorted([(x.get("date") or "")[:10] for x in rows if (x.get("date") or "")[:10]])
    if ds:
        pfrom = pfrom or ds[0]
        pto = pto or ds[-1]
    if pfrom and pto and pfrom <= pto and frappe.get_meta("Bank Account").has_field("sbi_stmt_periods"):
        old = []
        try:
            old = json.loads(frappe.db.get_value("Bank Account", ba, "sbi_stmt_periods") or "[]")
        except Exception:
            old = []
        if not old:
            o1 = sql("select min(date), max(date) from `tabBank Transaction` where docstatus=1 and bank_account=%s", ba)[0]
            if o1[0]:
                old = [[str(o1[0]), str(o1[1])]]
        old.append([pfrom, pto])
        frappe.db.set_value("Bank Account", ba, "sbi_stmt_periods", json.dumps(old[-400:]), update_modified=False)
    first = ""
    last = ""
    for r in rows:
        d = (r.get("date") or "")[:10]
        wd = round(frappe.utils.flt(r.get("withdrawal")), 2)
        dp = round(frappe.utils.flt(r.get("deposit")), 2)
        if not d or (wd <= 0 and dp <= 0):
            skipped += 1
            continue
        desc = (r.get("description") or "").strip()
        rem = (r.get("remarks") or "").strip()
        if rem and rem not in desc:
            desc = (desc + " | " + rem) if desc else rem
        ref = (r.get("reference") or "").strip()[:140]
        key = (ba + "|" + d + "|" + str(wd) + "|" + str(dp) + "|" + str(r.get("balance") or "") + "|" + (ref or desc[:40]))[:140]
        if frappe.db.exists("Bank Transaction", {"transaction_id": key, "docstatus": ["<", 2]}):
            skipped += 1
            continue
        doc = frappe.get_doc({"doctype": "Bank Transaction", "date": d, "bank_account": ba, "company": bco,
            "deposit": dp, "withdrawal": wd, "currency": cur, "description": desc, "reference_number": ref,
            "transaction_id": key})
        doc.insert(ignore_permissions=True)
        doc.submit()
        made += 1
        if not first or d < first:
            first = d
        if not last or d > last:
            last = d
    # the bank's own layout, learnt from this file, is kept for the next upload of this account
    tpl = fd.get("template") or ""
    tpl_saved = 0
    if tpl and frappe.get_meta("Bank Account").has_field("sbi_stmt_template"):
        t = json.loads(tpl)
        if t.get("head") and t.get("map"):
            frappe.db.set_value("Bank Account", ba, "sbi_stmt_template", json.dumps(t), update_modified=False)
            tpl_saved = 1
    out = {"made": made, "skipped": skipped, "from_date": first, "to_date": last, "template_saved": tpl_saved}
    done = True

# ================================================================== BANK: lines with GST invoice suggestions
if act == "bank_list":
    ba = fd.get("bank_account") or ""
    if not ba:
        frappe.throw("Pick the bank account.")
    pf["b"] = ba
    bco = frappe.db.get_value("Bank Account", ba, "company") or company
    pf["bc"] = bco
    show = fd.get("show") or "check"
    sc = ""
    if show == "check":
        sc = " and ifnull(bt.sbi_check_status, '')=''"
    elif show == "matched":
        sc = " and bt.sbi_check_status='Matched'"
    elif show == "noinv":
        sc = " and bt.sbi_check_status='No Invoice'"
    txns = sql("""select bt.name, bt.date, bt.description, bt.reference_number ref, bt.deposit, bt.withdrawal,
        ifnull(bt.sbi_check_status, '') st, bt.sbi_match_doctype mdt, bt.sbi_match_name mname, bt.sbi_reason reason,
        bt.sbi_remarks remarks, bt.sbi_checked_by checked_by""" + (""", bt.sbi_party_type ptype, bt.sbi_party_doctype pdt, bt.sbi_party party,
        bt.sbi_party_name pname, bt.sbi_cost_center cc, bt.sbi_project project, bt.sbi_purpose purpose, bt.sbi_inv_needed inv_needed"""
        if frappe.get_meta("Bank Transaction").has_field("sbi_party_type") else "") + """
        from `tabBank Transaction` bt where bt.docstatus=1 and bt.bank_account=%(b)s and bt.date between %(f)s and %(t)s""" + sc +
        " order by bt.date, bt.creation limit 400", pf, as_dict=1)
    counts = sql("""select sum(case when ifnull(sbi_check_status, '')='' then 1 else 0 end) to_check,
        sum(case when sbi_check_status='Matched' then 1 else 0 end) matched,
        sum(case when sbi_check_status='No Invoice' then 1 else 0 end) no_invoice, count(*) total
        from `tabBank Transaction` where docstatus=1 and bank_account=%(b)s and date between %(f)s and %(t)s""", pf, as_dict=1)[0]
    # serial no. of each entry in the account, in date order, starting again at 1 in every financial year
    fys = sql("select year_start_date, year_end_date from `tabFiscal Year` order by year_start_date")
    slmap = {}
    k = 0
    cur_fy = None
    for x in sql("select name, date from `tabBank Transaction` where docstatus=1 and bank_account=%(b)s order by date, creation, name", pf):
        d = str(x[1])
        fy = None
        for f in fys:
            if str(f[0]) <= d <= str(f[1]):
                fy = str(f[0])
        if not fy:
            fy = (d[:4] if d[5:7] >= "04" else str(int(d[:4]) - 1)) + "-04-01"
        if fy != cur_fy:
            cur_fy = fy
            k = 0
        k += 1
        slmap[x[0]] = k
    for t in txns:
        t["sl"] = slmap.get(t.name)
        t["cands"] = []
        if t.st:
            if t.mname and t.mdt:
                t["minfo"] = sql("select " + ("customer_name" if t.mdt == "Sales Invoice" else "supplier_name") +
                    " party, base_grand_total g, project, docstatus ds from `tab" + t.mdt + "` where name=%s", t.mname, as_dict=1)
            continue
        amt = frappe.utils.flt(t.deposit) or frappe.utils.flt(t.withdrawal)
        dt_ = "Sales Invoice" if frappe.utils.flt(t.deposit) > 0 else "Purchase Invoice"
        pcol = "customer_name" if dt_ == "Sales Invoice" else "supplier_name"
        q = {"a": amt, "d": t.date, "bc": bco}
        found = sql("select name, " + pcol + """ party, posting_date, base_grand_total g, outstanding_amount o, project
            from `tab""" + dt_ + """` inv where docstatus=1 and company=%(bc)s and ifnull(is_return, 0)=0
            and posting_date between date_sub(%(d)s, interval 400 day) and date_add(%(d)s, interval 7 day)
            and ((base_grand_total between %(a)s - 1 and %(a)s / 0.85) or (outstanding_amount between %(a)s - 1 and %(a)s + 1))
            and not exists (select 1 from `tabBank Transaction` x where x.sbi_check_status='Matched' and x.sbi_match_name=inv.name)
            order by abs(base_grand_total - %(a)s) limit 6""", q, as_dict=1)
        low = (t.description or "").lower()
        scored = []
        for inv in found:
            g = frappe.utils.flt(inv.g)
            o = frappe.utils.flt(inv.o)
            if abs(g - amt) <= 1 or (o > 0 and abs(o - amt) <= 1):
                note = "exact"
                score = 0.0
            else:
                pct = (g - amt) * 100.0 / g if g else 100.0
                note = "less " + str(round(pct, 1)) + "% (TDS / retention?)"
                score = pct
            named = 0
            for tok in (inv.party or "").lower().replace(".", " ").split():
                if len(tok) >= 4 and tok not in ("private", "limited", "india", "pvt", "ltd", "engineering", "industries") and tok in low:
                    named = 1
            if named:
                score = score - 50
                note = note + ", name in narration"
            scored.append({"doctype": dt_, "name": inv.name, "party": inv.party, "date": inv.posting_date, "amount": g,
                "outstanding": o, "project": inv.project, "note": note, "score": score})
        # invoices of the party picked in the entry details, whatever the amount
        if t.get("party") and t.get("pdt") == ("Customer" if dt_ == "Sales Invoice" else "Supplier"):
            pfield = "customer" if dt_ == "Sales Invoice" else "supplier"
            have = [x["name"] for x in scored]
            for inv in sql("select name, " + pcol + """ party, posting_date, base_grand_total g, outstanding_amount o, project
                    from `tab""" + dt_ + "` inv where docstatus=1 and " + pfield + """=%(p)s and ifnull(is_return, 0)=0 and company=%(bc)s
                    and not exists (select 1 from `tabBank Transaction` x where x.sbi_check_status='Matched' and x.sbi_match_name=inv.name)
                    order by (outstanding_amount > 0) desc, abs(base_grand_total - %(a)s) limit 4""", {"p": t.party, "bc": bco, "a": amt}, as_dict=1):
                if inv.name in have:
                    for x in scored:
                        if x["name"] == inv.name:
                            x["score"] = x["score"] - 100
                            x["note"] = x["note"] + ", same party"
                    continue
                g = frappe.utils.flt(inv.g)
                scored.append({"doctype": dt_, "name": inv.name, "party": inv.party, "date": inv.posting_date, "amount": g,
                    "outstanding": frappe.utils.flt(inv.o), "project": inv.project, "note": "same party" + (", exact" if abs(g - amt) <= 1 else ""),
                    "score": -60 if abs(g - amt) <= 1 else 10})
        t["cands"] = sorted(scored, key=lambda x: x["score"])[:4]
        t["kind"] = dt_
    # the same payment / receipt as entered in Tally (a journal entry from the Tally sync on this bank's ledger):
    # who it was paid to, project, narration - so the invoice can be found or made from it
    bacc = frappe.db.get_value("Bank Account", ba, "account") or ""
    # Tally may post this bank to a ledger of its own ("City Union Bank - CA" vs "City Union Bank CA Current 299512"):
    # take every bank ledger of the company with the same name once numbers, "current", "account" and the company are left out
    baccs = []
    if bacc:
        cabbr = (frappe.db.get_value("Company", bco, "abbr") or "").lower()
        bkey = ""
        for wd in bacc.lower().replace(" - " + cabbr, " ").replace("-", " ").replace("/", " ").split():
            if wd.isalpha() and wd not in ("current", "account", "ac", "a", "c", "acc", "bank", cabbr):
                bkey = bkey + wd
        for an in frappe.get_all("Account", filters={"company": bco, "is_group": 0, "account_type": "Bank"}, pluck="name"):
            akey = ""
            for wd in an.lower().replace(" - " + cabbr, " ").replace("-", " ").replace("/", " ").split():
                if wd.isalpha() and wd not in ("current", "account", "ac", "a", "c", "acc", "bank", cabbr):
                    akey = akey + wd
            if an == bacc or (bkey and akey == bkey):
                baccs.append(an)
    open_t = []
    for t in txns:
        if not t.st:
            open_t.append(t)
    if baccs and open_t and frappe.get_meta("Journal Entry").has_field("tally_guid"):
        tl_rows = sql("""select je.name, je.posting_date, ifnull(je.tally_voucher, '') voucher, ifnull(je.user_remark, '') rem,
            ifnull(je.cheque_no, '') chq, a.debit, a.credit from `tabJournal Entry Account` a join `tabJournal Entry` je on je.name = a.parent
            where je.docstatus=1 and ifnull(je.tally_guid, '') != '' and a.account in %(acc)s
            and je.posting_date between date_sub(%(f)s, interval 7 day) and date_add(%(t)s, interval 7 day)""",
            {"acc": baccs, "f": pf["f"], "t": pf["t"]}, as_dict=1)
        tl_used = {}
        for t in open_t:
            amt = frappe.utils.flt(t.deposit) or frappe.utils.flt(t.withdrawal)
            money_in = frappe.utils.flt(t.deposit) > 0
            ref = (t.ref or "").strip().lower()
            best = []
            for r in tl_rows:
                if r.name in tl_used:
                    continue
                v = frappe.utils.flt(r.debit) if money_in else frappe.utils.flt(r.credit)
                if abs(v - amt) > 1:
                    continue
                days = abs(frappe.utils.date_diff(r.posting_date, t.date))
                if days > 7:
                    continue
                hay = (r.rem + " " + r.chq + " " + r.voucher).lower()
                utr = 1 if ref and len(ref) >= 6 and ref in hay else 0
                best.append([0 if utr else 1, days, r])
            best.sort(key=lambda x: (x[0], x[1]))
            if not best:
                continue
            r = best[0][2]
            tl_used[r.name] = 1
            info = {"je": r.name, "voucher": r.voucher, "date": r.posting_date, "narration": (r.rem or "")[:240], "utr": 1 - best[0][0],
                "party_type": "", "party": "", "pname": "", "gstin": "", "accounts": [], "project": "", "cost_center": ""}
            for x in sql("""select ifnull(party_type, '') party_type, ifnull(party, '') party, account, ifnull(project, '') project,
                    ifnull(cost_center, '') cost_center from `tabJournal Entry Account` where parent=%s and account not in %s order by idx""",
                    (r.name, baccs), as_dict=1):
                if x.party and not info["party"]:
                    info["party_type"] = x.party_type
                    info["party"] = x.party
                elif not x.party and x.account not in info["accounts"]:
                    info["accounts"].append(x.account)
                if x.project and not info["project"]:
                    info["project"] = x.project
                if x.cost_center and not info["cost_center"]:
                    info["cost_center"] = x.cost_center
            if info["party_type"] in ("Supplier", "Customer"):
                pnf = "supplier_name" if info["party_type"] == "Supplier" else "customer_name"
                pr = frappe.db.get_value(info["party_type"], info["party"], [pnf] + (["gstin"] if frappe.get_meta(info["party_type"]).has_field("gstin") else []), as_dict=1)
                if pr:
                    info["pname"] = pr.get(pnf) or info["party"]
                    info["gstin"] = pr.get("gstin") or ""
                # that party's invoices, whatever the amount, when nothing matched by amount
                idt = "Purchase Invoice" if info["party_type"] == "Supplier" else "Sales Invoice"
                if idt == t.get("kind") and not t["cands"]:
                    pfield = "supplier" if idt == "Purchase Invoice" else "customer"
                    pcol = "supplier_name" if idt == "Purchase Invoice" else "customer_name"
                    for inv in sql("select name, " + pcol + """ party, posting_date, base_grand_total g, outstanding_amount o, project
                            from `tab""" + idt + "` inv where docstatus=1 and " + pfield + """=%(p)s and ifnull(is_return, 0)=0 and company=%(bc)s
                            and not exists (select 1 from `tabBank Transaction` x where x.sbi_check_status='Matched' and x.sbi_match_name=inv.name)
                            order by (outstanding_amount > 0) desc, abs(base_grand_total - %(a)s) limit 3""", {"p": info["party"], "bc": bco, "a": amt}, as_dict=1):
                        t["cands"].append({"doctype": idt, "name": inv.name, "party": inv.party, "date": inv.posting_date, "amount": frappe.utils.flt(inv.g),
                            "outstanding": frappe.utils.flt(inv.o), "project": inv.project, "note": "party paid in Tally", "score": 5})
            elif info["party_type"]:
                info["pname"] = info["party"]
            if not info["cost_center"] and info["project"]:
                info["cost_center"] = frappe.db.get_value("Project", info["project"], "cost_center") or ""
            if not info["cost_center"]:
                info["cost_center"] = frappe.db.get_value("Company", bco, "cost_center") or ""
            t["tally"] = info
    out = {"rows": txns, "counts": counts, "reasons": BANK_REASONS}
    done = True

# ================================================================== BANK: make the order (optional) and the invoice for a bank line, then match it
# money out: purchase order -> purchase invoice (supplier's bill); money in: sales order -> sales invoice
if act in ("bank_make_pi", "bank_make_doc"):
    txn = fd.get("txn") or ""
    if not frappe.db.exists("Bank Transaction", txn):
        frappe.throw("Bank line not found.")
    bt = frappe.db.get_value("Bank Transaction", txn, ["withdrawal", "deposit", "company", "date", "sbi_check_status"], as_dict=1)
    if bt.sbi_check_status:
        frappe.throw("This bank line is already checked.")
    m_in = frappe.utils.flt(bt.deposit) > 0
    PDT = "Customer" if m_in else "Supplier"
    IDT = "Sales Invoice" if m_in else "Purchase Invoice"
    ODT = "Sales Order" if m_in else "Purchase Order"
    PFLD = "customer" if m_in else "supplier"
    data = json.loads(fd.get("data") or "{}")
    party = (data.get("party") or data.get("supplier") or "").strip()
    if not party or not frappe.db.exists(PDT, party):
        frappe.throw("Pick the " + PDT.lower() + ".")
    bill_no = (data.get("bill_no") or "").strip()
    if not m_in and not bill_no:
        frappe.throw("Type the supplier's bill no.")
    if bill_no and frappe.db.exists(IDT, {PFLD: party, "bill_no": bill_no, "docstatus": ["<", 2]}):
        frappe.throw("Bill " + bill_no + " of " + party + " is already in ERP: " + frappe.db.get_value(IDT, {PFLD: party, "bill_no": bill_no, "docstatus": ["<", 2]}, "name"))
    ddate = data.get("bill_date") or str(bt.date)
    # item lines: item, description, qty, rate before GST, GST % (old callers send one item with the total)
    lines = []
    for ln in (data.get("lines") or []):
        if not (ln.get("item_code") or "").strip() and not frappe.utils.flt(ln.get("rate")):
            continue
        lines.append({"item_code": (ln.get("item_code") or "").strip(), "description": (ln.get("description") or "").strip(),
            "qty": frappe.utils.flt(ln.get("qty")) or 1, "rate": frappe.utils.flt(ln.get("rate")), "gst": frappe.utils.cint(ln.get("gst_rate"))})
    if not lines and data.get("item_code"):
        g1 = frappe.utils.cint(data.get("gst_rate"))
        t1 = frappe.utils.flt(data.get("total")) or frappe.utils.flt(bt.deposit) or frappe.utils.flt(bt.withdrawal)
        lines.append({"item_code": data.get("item_code"), "description": (data.get("description") or "").strip(), "qty": 1,
            "rate": round(t1 / (1 + g1 / 100.0), 2) if g1 else t1, "gst": g1})
    if not lines:
        frappe.throw("Add at least one item line.")
    gst = 0
    for ln in lines:
        if not ln["item_code"] or not frappe.db.exists("Item", ln["item_code"]):
            frappe.throw("Pick the item / service on every line.")
        if ln["gst"] not in (0, 5, 12, 18, 28):
            frappe.throw("GST rate must be 0, 5, 12, 18 or 28.")
        if ln["rate"] <= 0 or ln["qty"] <= 0:
            frappe.throw("Line " + ln["item_code"] + ": quantity and rate must be more than 0.")
        if ln["gst"] > gst:
            gst = ln["gst"]
    bco = bt.company
    abbr = frappe.db.get_value("Company", bco, "abbr")
    p_gstin = frappe.db.get_value(PDT, party, "gstin") if frappe.get_meta(PDT).has_field("gstin") else ""
    tcat = (data.get("tax_category") or "").strip()
    ttpl = (data.get("taxes_template") or "").strip()
    TPLDT = ("Sales" if m_in else "Purchase") + " Taxes and Charges Template"
    if ttpl and (not frappe.db.exists(TPLDT, ttpl) or frappe.db.get_value(TPLDT, ttpl, "company") != bt.company):
        frappe.throw("GST template " + ttpl + " is not for this company.")
    if tcat == "No GST":
        gst = 0
        ttpl = ""
    if gst and not p_gstin and not m_in and tcat not in ("Reverse Charge In-State", "Reverse Charge Out-State"):
        frappe.throw("This supplier has no GSTIN, so GST cannot be added. Add the GSTIN (Purchase → Suppliers → Edit), choose 'No GST', or Reverse Charge.")
    prj = data.get("project") or ""
    if not prj or not frappe.db.exists("Project", prj):
        frappe.throw("Pick the project / site.")
    cc = data.get("cost_center") or ""
    if cc and (not frappe.db.exists("Cost Center", cc) or frappe.db.get_value("Cost Center", cc, "is_group")):
        cc = ""
    if not cc:
        pcc = frappe.db.get_value("Project", prj, "cost_center") or ""
        if pcc and not frappe.db.get_value("Cost Center", pcc, "is_group"):
            cc = pcc
    if not cc:
        cc = frappe.db.get_value("Company", bco, "cost_center")
    in_tpl = ("Output GST In-state - " if m_in else "Input GST In-state - ") + abbr
    out_tpl = ("Output GST Out-state - " if m_in else "Input GST Out-state - ") + abbr
    series_o = ""
    series_i = ""
    if m_in:
        # sales orders must not use the invoice series ("SBI/" is shared): GST invoice numbers stay without gaps
        series_o = "SAL-ORD-.YYYY.-"
        series_i = "SBIPPL/" if abbr == "SBIPPL" else "SBI/"
    elif abbr == "SBIPPL" and "SBI-Pvt/26-27/.####" in (frappe.get_meta("Purchase Order").get_field("naming_series").options or ""):
        series_o = "SBI-Pvt/26-27/.####"
    as_draft = frappe.utils.cint(data.get("draft"))
    subc = frappe.utils.cint(data.get("subcontract")) and not m_in
    amt_bank = frappe.utils.flt(bt.deposit) or frappe.utils.flt(bt.withdrawal)
    made = {}
    docs = []
    if frappe.utils.cint(data.get("make_order")):
        docs.append(ODT)
    docs.append(IDT)
    order = None
    for dtx in docs:
        d = frappe.new_doc(dtx)
        d.company = bco
        d.set(PFLD, party)
        if dtx == ODT:
            d.transaction_date = ddate
            if series_o:
                d.naming_series = series_o
            if m_in:
                d.delivery_date = ddate
            else:
                d.schedule_date = ddate
        else:
            d.set_posting_time = 1
            d.posting_date = ddate
            d.due_date = ddate
            if series_i:
                d.naming_series = series_i
            if not m_in:
                d.bill_no = bill_no
                d.bill_date = ddate
                d.update_stock = 0
            elif bill_no and d.meta.has_field("po_no"):
                d.po_no = bill_no
        d.project = prj
        if d.meta.has_field("cost_center"):
            d.cost_center = cc
        li = 0
        for ln in lines:
            row = {"item_code": ln["item_code"], "qty": ln["qty"], "rate": ln["rate"], "cost_center": cc, "project": prj}
            if ln["description"]:
                row["description"] = ln["description"]
            itt = ("GST " + str(ln["gst"]) + "% - " + abbr) if (ln["gst"] and gst) else ("Nil-Rated - " + abbr if gst else "")
            if itt and frappe.db.exists("Item Tax Template", itt):
                row["item_tax_template"] = itt
            if dtx == ODT:
                row["delivery_date" if m_in else "schedule_date"] = ddate
            elif order:
                row["sales_order" if m_in else "purchase_order"] = order.name
                row["so_detail" if m_in else "po_detail"] = order.items[li].name
            d.append("items", row)
            li = li + 1
        d.set_missing_values()
        d.set("taxes", [])
        d.taxes_and_charges = ""
        if gst:
            tpl = ttpl
            if not tpl:
                c_gstin = d.get("company_gstin") or "33"
                same_state = (p_gstin or c_gstin)[:2] == c_gstin[:2]
                tpl = in_tpl if same_state else out_tpl
            if frappe.db.exists(TPLDT, tpl):
                d.taxes_and_charges = tpl
                tc_ = tcat or frappe.db.get_value(TPLDT, tpl, "tax_category")
                if tc_ and tc_ != "No GST" and d.meta.has_field("tax_category") and frappe.db.exists("Tax Category", tc_):
                    d.tax_category = tc_
                d.append_taxes_from_master()
        if d.meta.has_field("sbi_bank_txn"):
            d.sbi_bank_txn = txn
        if subc and d.meta.has_field("sbi_subcontract"):
            d.sbi_subcontract = 1
        d.flags.ignore_permissions = True
        d.insert()
        if dtx == ODT or not as_draft:
            d.submit()
        d.add_comment("Comment", "Made from Daily bank check: bank line " + txn + " of " + str(bt.date) + ", " + ("received " if m_in else "paid ")
            + frappe.utils.fmt_money(amt_bank, currency="INR") + ((" · Tally " + (data.get("tally") or "")) if data.get("tally") else ""))
        made[dtx] = d.name
        if dtx == ODT:
            order = d
        inv = d
    tl = (data.get("tally") or "").strip()
    frappe.db.set_value("Bank Transaction", txn, {"sbi_check_status": "Matched", "sbi_match_doctype": IDT, "sbi_match_name": inv.name,
        "sbi_remarks": ("Made from bank check" + (" · invoice is a draft" if as_draft else "") + ((" · " + ODT + " " + order.name) if order else "") + ((" · Tally " + tl) if tl else ""))[:140],
        "sbi_checked_by": user, "sbi_checked_on": frappe.utils.now()})
    if frappe.get_meta("Bank Transaction").has_field("sbi_party_type"):
        frappe.db.set_value("Bank Transaction", txn, {"sbi_party_type": "Client" if m_in else ("Vendor with GST" if p_gstin else "Vendor without GST"),
            "sbi_party_doctype": PDT, "sbi_party": party, "sbi_party_name": (frappe.db.get_value(PDT, party, PFLD + "_name") or party)[:140],
            "sbi_cost_center": cc, "sbi_project": prj, "sbi_inv_needed": "Yes"})
    out = {"name": inv.name, "doctype": IDT, "order": order.name if order else "", "grand_total": inv.grand_total, "taxes": inv.total_taxes_and_charges, "draft": as_draft,
        "bank_amount": frappe.utils.flt(bt.deposit) or frappe.utils.flt(bt.withdrawal)}
    done = True

# ================================================================== BANK: record the check
if act == "bank_set":
    txn = fd.get("txn") or ""
    if not frappe.db.exists("Bank Transaction", txn):
        frappe.throw("Bank line not found.")
    stv = fd.get("status") or ""
    vals = {"sbi_check_status": "", "sbi_match_doctype": None, "sbi_match_name": None, "sbi_reason": None,
        "sbi_remarks": None, "sbi_checked_by": user, "sbi_checked_on": frappe.utils.now()}
    if stv == "Matched":
        inv = (fd.get("name") or "").strip()
        idt = fd.get("doctype") or ""
        if not idt:
            if frappe.db.exists("Sales Invoice", inv):
                idt = "Sales Invoice"
            elif frappe.db.exists("Purchase Invoice", inv):
                idt = "Purchase Invoice"
        if idt not in ("Sales Invoice", "Purchase Invoice") or not frappe.db.exists(idt, inv):
            frappe.throw("No sales or purchase invoice " + inv)
        if frappe.db.get_value(idt, inv, "docstatus") != 1:
            frappe.throw(inv + " is not submitted.")
        other = frappe.db.get_value("Bank Transaction", {"sbi_check_status": "Matched", "sbi_match_name": inv, "name": ["!=", txn]}, "name")
        if other:
            frappe.throw(inv + " is already matched to bank line " + other)
        vals.update({"sbi_check_status": "Matched", "sbi_match_doctype": idt, "sbi_match_name": inv,
            "sbi_remarks": (fd.get("remarks") or "").strip() or None})
    elif stv == "No Invoice":
        rem = (fd.get("remarks") or "").strip()
        rsn = fd.get("reason") or ""
        if not rem:
            frappe.throw("Write a remark saying what this entry is.")
        vals.update({"sbi_check_status": "No Invoice", "sbi_reason": rsn or "Other", "sbi_remarks": rem})
    else:
        vals["sbi_checked_by"] = None
        vals["sbi_checked_on"] = None
    frappe.db.set_value("Bank Transaction", txn, vals)
    out["ok"] = 1
    done = True

# ================================================================== BANK: who the money went to / came from, cost center, invoice
BANK_WHO_OUT = ["Vendor with GST", "Vendor without GST", "Walk-in / one-time", "Employee", "Own account transfer", "Others"]
BANK_WHO_IN = ["Client", "Own account transfer", "Others"]

if act == "bank_det_opts":
    bco = fd.get("company") or company
    out["suppliers"] = sql("""select name n, supplier_name nm, """ + ("ifnull(gstin, '')" if frappe.get_meta("Supplier").has_field("gstin") else "''") +
        """ g from `tabSupplier` where ifnull(disabled, 0)=0 order by supplier_name limit 5000""", as_dict=1)
    out["customers"] = sql("""select name n, customer_name nm, """ + ("ifnull(gstin, '')" if frappe.get_meta("Customer").has_field("gstin") else "''") +
        """ g from `tabCustomer` where ifnull(disabled, 0)=0 order by customer_name limit 5000""", as_dict=1)
    out["leads"] = sql("""select name n, coalesce(nullif(company_name, ''), lead_name, name) nm from `tabLead`
        where ifnull(status, '') not in ('Converted', 'Do Not Contact') order by modified desc limit 3000""", as_dict=1)
    out["employees"] = sql("""select name n, employee_name nm from `tabEmployee` where status='Active'""" + NO_TEST + """ order by employee_name""", as_dict=1) \
        if frappe.db.exists("DocType", "Employee") else []
    out["cost_centers"] = frappe.get_all("Cost Center", filters={"company": bco, "is_group": 0, "disabled": 0}, pluck="name", order_by="name") \
        if frappe.get_meta("Cost Center").has_field("disabled") else frappe.get_all("Cost Center", filters={"company": bco, "is_group": 0}, pluck="name", order_by="name")
    out["default_cc"] = frappe.db.get_value("Company", bco, "cost_center") or ""
    # company GSTIN (state) and the GST templates, for the tax table of bills / invoices made from bank check
    cg = sql("""select a.gstin from `tabAddress` a join `tabDynamic Link` dl on dl.parent = a.name and dl.parenttype = 'Address'
        where dl.link_doctype = 'Company' and dl.link_name = %s and ifnull(a.gstin, '') != '' order by a.is_your_company_address desc limit 1""", bco) \
        if frappe.get_meta("Address").has_field("gstin") else []
    out["company_gstin"] = cg[0][0] if cg else ""
    ca = sql("""select a.address_line1, a.city, a.state, a.pincode from `tabAddress` a join `tabDynamic Link` dl on dl.parent = a.name and dl.parenttype = 'Address'
        where dl.link_doctype = 'Company' and dl.link_name = %s order by a.is_your_company_address desc, a.is_primary_address desc limit 1""", bco, as_dict=1)
    out["company_info"] = {"name": bco, "gstin": out["company_gstin"],
        "address": ", ".join([x for x in [ca[0].address_line1, ca[0].city, ca[0].state, ca[0].pincode] if x]) if ca else ""}
    out["tax_tpl"] = {}
    for tdt in ["Purchase Taxes and Charges Template", "Sales Taxes and Charges Template"]:
        tl = []
        for tp in frappe.get_all(tdt, filters={"company": bco, "disabled": 0}, fields=["name", "tax_category"]):
            rows = []
            for rr in frappe.get_all("Purchase Taxes and Charges" if tdt.startswith("Purchase") else "Sales Taxes and Charges",
                    filters={"parent": tp.name, "parenttype": tdt}, fields=["account_head", "rate", "charge_type", "description", "idx"]
                    + (["add_deduct_tax"] if tdt.startswith("Purchase") else []), order_by="idx"):
                rows.append({"account": rr.account_head, "rate": frappe.utils.flt(rr.rate), "type": rr.charge_type,
                    "deduct": 1 if rr.get("add_deduct_tax") == "Deduct" else 0})
            tl.append({"name": tp.name, "category": tp.tax_category or "", "rows": rows})
        out["tax_tpl"]["purchase" if tdt.startswith("Purchase") else "sales"] = tl
    out["projects"] = sql("""select p.name n, p.project_name nm, ifnull(p.cost_center, '') cc, ifnull(c.is_group, 0) cc_group, ifnull(p.customer, '') customer
        from `tabProject` p left join `tabCost Center` c on c.name = p.cost_center
        where p.company=%s and p.status='Open' order by p.project_name""", bco, as_dict=1)
    out["cc_parent"] = {}
    for x in sql("select name, ifnull(parent_cost_center, '') from `tabCost Center` where company=%s and is_group=0", bco):
        out["cc_parent"][x[0]] = x[1]
    pur = []
    for x in sql("select ifnull(sbi_purposes, '') from `tabBank Account` where ifnull(sbi_purposes, '') != ''") if frappe.get_meta("Bank Account").has_field("sbi_purposes") else []:
        for p in x[0].split(","):
            if p.strip() and p.strip() not in pur:
                pur.append(p.strip())
    for p in BANK_PURPOSES:
        if p not in pur:
            pur.append(p)
    for x in sql("select distinct sbi_purpose from `tabBank Transaction` where ifnull(sbi_purpose, '') != '' limit 200") if frappe.get_meta("Bank Transaction").has_field("sbi_purpose") else []:
        if x[0] not in pur:
            pur.append(x[0])
    out["purposes"] = pur
    out["who_out"] = BANK_WHO_OUT
    out["who_in"] = BANK_WHO_IN
    out["reasons"] = BANK_REASONS
    done = True

# what the party has open: invoices to match, orders to bill, drafts
if act in ("bank_det_save", "bank_party_docs"):
    txn = fd.get("txn") or ""
    if not frappe.db.exists("Bank Transaction", txn):
        frappe.throw("Bank line not found.")
    bt = frappe.db.get_value("Bank Transaction", txn, ["deposit", "withdrawal", "company", "date"], as_dict=1)
    money_in = frappe.utils.flt(bt.deposit) > 0
    if act == "bank_det_save":
        data = json.loads(fd.get("data") or "{}")
        who = data.get("who") or ""
        if who not in (BANK_WHO_IN if money_in else BANK_WHO_OUT):
            frappe.throw("Choose who the money " + ("came from." if money_in else "went to."))
        pdt = data.get("party_doctype") or ""
        party = (data.get("party") or "").strip()
        if pdt and pdt not in ("Customer", "Supplier", "Lead", "Employee", "Bank Account"):
            pdt = ""
        if pdt and party and not frappe.db.exists(pdt, party):
            pdt = ""
        pname = (data.get("party_name") or "").strip() or party
        if not pname:
            frappe.throw("Give the name.")
        cc = data.get("cost_center") or ""
        if not cc or not frappe.db.exists("Cost Center", cc):
            frappe.throw("Choose the cost center.")
        prj = data.get("project") or ""
        if prj and not frappe.db.exists("Project", prj):
            prj = ""
        need = data.get("inv_needed") if data.get("inv_needed") in ("Yes", "No") else ""
        vals = {"sbi_party_type": who, "sbi_party_doctype": pdt or None, "sbi_party": party or None, "sbi_party_name": pname[:140],
            "sbi_cost_center": cc, "sbi_project": prj or None, "sbi_purpose": (data.get("purpose") or "").strip()[:140] or None, "sbi_inv_needed": need or None}
        if need == "No":
            rem = (data.get("remarks") or "").strip() or (pname + ((" – " + data.get("purpose")) if data.get("purpose") else ""))
            vals.update({"sbi_check_status": "No Invoice", "sbi_reason": data.get("reason") or "Other", "sbi_remarks": rem,
                "sbi_checked_by": user, "sbi_checked_on": frappe.utils.now(), "sbi_match_doctype": None, "sbi_match_name": None})
        frappe.db.set_value("Bank Transaction", txn, vals)
        pdt_use = pdt
        party_use = party
    else:
        pdt_use = fd.get("party_doctype") or ""
        party_use = fd.get("party") or ""
    docs = {"invoices": [], "orders": [], "drafts": [], "kind": "in" if money_in else "out"}
    if pdt_use in ("Customer", "Supplier") and party_use:
        idt = "Sales Invoice" if pdt_use == "Customer" else "Purchase Invoice"
        odt = "Sales Order" if pdt_use == "Customer" else "Purchase Order"
        pf2 = {"p": party_use, "bc": bt.company, "a": frappe.utils.flt(bt.deposit) or frappe.utils.flt(bt.withdrawal)}
        pfield = "customer" if pdt_use == "Customer" else "supplier"
        docs["invoices"] = sql("select name, posting_date date, base_grand_total g, outstanding_amount o, project from `tab" + idt +
            "` inv where docstatus=1 and " + pfield + """=%(p)s and company=%(bc)s and ifnull(is_return, 0)=0
            and not exists (select 1 from `tabBank Transaction` x where x.sbi_check_status='Matched' and x.sbi_match_name=inv.name)
            order by (outstanding_amount > 0) desc, abs(base_grand_total - %(a)s), posting_date desc limit 8""", pf2, as_dict=1)
        docs["drafts"] = sql("select name, posting_date date, base_grand_total g, project from `tab" + idt + "` where docstatus=0 and " + pfield +
            "=%(p)s and company=%(bc)s order by modified desc limit 5", pf2, as_dict=1)
        docs["orders"] = sql("select name, transaction_date date, base_grand_total g, per_billed, project, status from `tab" + odt +
            "` where docstatus=1 and " + pfield + """=%(p)s and company=%(bc)s and ifnull(per_billed, 0) < 99.99
            and status not in ('Closed', 'Completed', 'Cancelled') order by transaction_date desc limit 8""", pf2, as_dict=1)
        docs["invoice_doctype"] = idt
        docs["order_doctype"] = odt
    out = docs
    done = True

# ================================================================== BANK: entries with no invoice (for the owner)
if act == "bank_noinv":
    cc = " and bt.company=%(c)s" if company else ""
    out["rows"] = sql("""select bt.name, bt.date, bt.bank_account, bt.description, bt.reference_number ref, bt.deposit, bt.withdrawal,
        bt.sbi_reason reason, bt.sbi_remarks remarks, bt.sbi_checked_by checked_by, bt.sbi_checked_on checked_on
        from `tabBank Transaction` bt where bt.docstatus=1 and bt.sbi_check_status='No Invoice'
        and bt.date between %(f)s and %(t)s""" + cc + " order by bt.date desc limit 1000", pf, as_dict=1)
    done = True

# ================================================================== PROJECT BOQ: typed or uploaded, per stage
BOQ_TYPES = [["Material", "material_amount", "material_rate"], ["Manpower", "labour_amount", "labour_rate"],
    ["Equipment", "equipment_amount", "equipment_rate"], ["Transport", "other_amount", "other_rate"],
    ["Subcontract", "subcontract_amount", "subcontract_rate"], ["Other", "other_amount", "other_rate"]]

if act == "boq_stages":
    if not project:
        frappe.throw("Pick a project.")
    boq = frappe.db.get_value("Project BOQ", {"project": project}, "name", order_by="creation desc")
    seen = {}
    lst = []
    if boq:
        for r in sql("""select stage, count(*) n_lines, sum(amount) amt from `tabProject BOQ Item` where parent=%s
                group by stage order by min(idx)""", boq, as_dict=1):
            if r.stage:
                seen[r.stage] = {"stage": r.stage, "lines": int(r.n_lines or 0), "amount": float(r.amt or 0), "source": "BOQ"}
                lst.append(seen[r.stage])
    for r in sql("""select t.sbi_stage from `tabTask` t left join `tabProject Stage` ps on ps.name = t.sbi_stage
            where t.project=%(p)s and ifnull(t.sbi_stage, '') != '' group by t.sbi_stage order by min(ifnull(ps.sequence, 999))""", pf):
        if r[0] not in seen:
            seen[r[0]] = {"stage": r[0], "lines": 0, "amount": 0.0, "source": "Project tasks"}
            lst.append(seen[r[0]])
    for r in sql("""select ps.sbi_stage from `tabPayment Schedule` ps join `tabSales Order` so on so.name = ps.parent
            where ps.parenttype='Sales Order' and so.docstatus=1 and ifnull(ps.sbi_stage, '') != ''
            and (so.project=%(p)s or so.name in (select sales_order from `tabProject` where name=%(p)s))
            group by ps.sbi_stage order by min(ps.idx)""", pf):
        if r[0] not in seen:
            seen[r[0]] = {"stage": r[0], "lines": 0, "amount": 0.0, "source": "Sales order milestones"}
            lst.append(seen[r[0]])
    out["stages"] = lst
    out["boq"] = boq or ""
    out["master"] = frappe.get_all("Project Stage", filters={"is_active": 1}, pluck="name", order_by="sequence asc") or \
        frappe.get_all("Project Stage", pluck="name", order_by="sequence asc")
    done = True

if act == "boq_add_stage":
    nm = (fd.get("stage_name") or "").strip()
    if not nm:
        frappe.throw("Type the stage name.")
    if len(nm) > 140:
        frappe.throw("Stage name is too long.")
    if not frappe.db.exists("Project Stage", nm):
        top = frappe.db.sql("select max(ifnull(sequence, 0)) from `tabProject Stage`")[0][0] or 0
        frappe.get_doc({"doctype": "Project Stage", "stage_name": nm, "is_active": 1, "sequence": int(top) + 1}).insert(ignore_permissions=True)
    out["stage"] = nm
    done = True

if act == "boq_get":
    if not project or not stage:
        frappe.throw("Pick the project and the stage.")
    boq = frappe.db.get_value("Project BOQ", {"project": project}, "name", order_by="creation desc")
    rows = []
    if boq:
        for r in sql("""select idx, sbi_sl_no sl, sbi_description description, activity, sbi_type type, unit, qty, rate, amount,
                labour_amount, material_amount, equipment_amount, subcontract_amount, other_amount, sbi_remarks remarks
                from `tabProject BOQ Item` where parent=%s and stage=%s order by idx""", (boq, stage), as_dict=1):
            typ = r.type or ""
            if not typ:
                best = 0.0
                for t in [["Material", r.material_amount], ["Manpower", r.labour_amount], ["Equipment", r.equipment_amount],
                          ["Subcontract", r.subcontract_amount], ["Other", r.other_amount]]:
                    if frappe.utils.flt(t[1]) > best:
                        best = frappe.utils.flt(t[1])
                        typ = t[0]
            rows.append({"sl": r.sl or str(len(rows) + 1), "description": r.description or r.activity or "", "type": typ or "Material",
                "unit": r.unit or "", "qty": frappe.utils.flt(r.qty), "rate": frappe.utils.flt(r.rate), "remarks": r.remarks or ""})
    out = {"boq": boq or "", "rows": rows}
    done = True

if act == "boq_save":
    if not project or not stage:
        frappe.throw("Pick the project and the stage.")
    rows = json.loads(fd.get("rows") or "[]")
    # one generic activity per type, so the line's whole amount lands on that type
    acts = {}
    for t in BOQ_TYPES:
        an = "BOQ " + t[0]
        if not frappe.db.exists("Site Activity", an):
            a = {"doctype": "Site Activity", "activity_name": an, "unit_rate": 1, "labour_rate": 0, "material_rate": 0,
                "equipment_rate": 0, "subcontract_rate": 0, "other_rate": 0}
            a[t[2]] = 1
            frappe.get_doc(a).insert(ignore_permissions=True)
        acts[t[0]] = [an, t[1]]
    boq = frappe.db.get_value("Project BOQ", {"project": project}, "name", order_by="creation desc")
    if boq:
        doc = frappe.get_doc("Project BOQ", boq)
    else:
        doc = frappe.get_doc({"doctype": "Project BOQ", "naming_series": "PBOQ-.####", "project": project,
            "boq_date": frappe.utils.nowdate(), "items": []})
    keep = []
    for it in doc.get("items") or []:
        if (it.stage or "") != stage:
            keep.append(it)
    doc.set("items", keep)
    n = 0
    for r in rows:
        desc = (r.get("description") or "").strip()
        if not desc:
            continue
        typ = r.get("type") or "Material"
        if typ not in acts:
            typ = "Other"
        qty = frappe.utils.flt(r.get("qty"))
        rate = frappe.utils.flt(r.get("rate"))
        amt = qty * rate
        line = {"stage": stage, "activity": acts[typ][0], "sbi_sl_no": str(r.get("sl") or "")[:20], "sbi_description": desc,
            "sbi_type": typ, "unit": (r.get("unit") or "")[:40], "qty": qty, "rate": rate, "amount": amt,
            "labour_amount": 0, "material_amount": 0, "equipment_amount": 0, "subcontract_amount": 0, "other_amount": 0,
            "sbi_remarks": (r.get("remarks") or "").strip()}
        line[acts[typ][1]] = amt
        doc.append("items", line)
        n += 1
    tot = {"amount": 0.0, "labour_amount": 0.0, "material_amount": 0.0, "equipment_amount": 0.0, "subcontract_amount": 0.0, "other_amount": 0.0}
    for it in doc.get("items") or []:
        for key in tot:
            tot[key] = tot[key] + frappe.utils.flt(it.get(key))
    doc.total_amount = tot["amount"]
    doc.total_labour = tot["labour_amount"]
    doc.total_material = tot["material_amount"]
    doc.total_equipment = tot["equipment_amount"]
    doc.total_subcontract = tot["subcontract_amount"]
    doc.total_other = tot["other_amount"]
    # the form's own validate re-derives the split from activity rates; the totals above already match it
    doc.flags.ignore_validate = True
    if boq:
        doc.save(ignore_permissions=True)
    else:
        doc.insert(ignore_permissions=True)
    out = {"boq": doc.name, "lines": n}
    done = True

# ================================================================== ORDERS (sales + purchase): lines with MS yes/no, milestones as payment terms
KIND = "purchase" if fd.get("kind") == "purchase" else "sales"
if KIND == "purchase":
    O_DT = "Purchase Order"
    O_IT = "Purchase Order Item"
    INV_DT = "Purchase Invoice"
    PARTY = "supplier"
    DETAIL = "po_detail"
    SRC = "sbi_source_purchase_order"
    TAX_DT = "Purchase Taxes and Charges Template"
    TAX_CH = "Purchase Taxes and Charges"
    MAKE_INV = "erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_invoice"
    DATE_F = "schedule_date"
    ITEM_FLAG = "is_purchase_item"
else:
    O_DT = "Sales Order"
    O_IT = "Sales Order Item"
    INV_DT = "Sales Invoice"
    PARTY = "customer"
    DETAIL = "so_detail"
    SRC = "sbi_source_sales_order"
    TAX_DT = "Sales Taxes and Charges Template"
    TAX_CH = "Sales Taxes and Charges"
    MAKE_INV = "erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice"
    DATE_F = "delivery_date"
    ITEM_FLAG = "is_sales_item"
NON_MS_TERM = "Non-milestone items"

# insert an order / invoice. For the SBI/000/FY series: when the series' next number is already used (the counter was
# set back below numbers that exist), Lite ERP picks the first free number after it instead of failing with "already exists".
def insert_free_name(doc, date_field=""):
    series = doc.get("naming_series") or ""
    if series in ("SBI/", "SBIPPL/"):
        d = frappe.utils.getdate(doc.get(date_field or ("posting_date" if doc.get("posting_date") else "transaction_date")) or frappe.utils.nowdate())
        fy = frappe.db.get_value("Fiscal Year", {"year_start_date": ["<=", d], "year_end_date": [">=", d]}, "name") or ""
        parts = str(fy).replace(" ", "").split("-")
        if len(parts) == 2 and len(parts[0]) == 4:
            fy = parts[0] + "-" + parts[1][-2:]
        elif not fy:
            st = d.year if d.month >= 4 else d.year - 1
            fy = str(st) + "-" + str(st + 1)[-2:]
        cur = frappe.db.sql("select current from `tabSeries` where name=%s", series + fy)
        n = int(cur[0][0] or 0) if cur else 0
        # the normal next number is free: let the series give it (the counter moves on as usual)
        if not frappe.db.exists(doc.doctype, series + str(n + 1).zfill(3) + "/" + fy):
            n = -1
        for i in range(2000 if n >= 0 else 0):
            n = n + 1
            nm = series + str(n).zfill(3) + "/" + fy
            if not frappe.db.exists(doc.doctype, nm):
                doc.name = nm
                doc.flags.name_set = True
                break
    doc.insert(ignore_permissions=True)
    return doc


# the project a sales invoice goes to: the project page it was made from, the order's project, or a project that points to the order –
# the first one whose customer is the order's customer (ERPNext refuses a project of another customer)
def order_project(o, page_project=""):
    cands = []
    for x in [page_project, o.get("project") or ""] + frappe.get_all("Project", filters={"sales_order": o.name}, pluck="name", order_by="creation desc"):
        if x and x not in cands and frappe.db.exists("Project", x):
            cands.append(x)
    for x in cands:
        pc = frappe.db.get_value("Project", x, "customer") or ""
        if not pc or pc == o.customer:
            return x
    return ""

MS_PENDING = "Milestones pending"

# ---------------------------------------------------------------- save typed milestones as a named set for future orders
if act in ("ms_set_save", "ms_set_delete"):
    if not frappe.get_meta("Payment Terms Template").has_field("sbi_ms_set"):
        frappe.throw("Run the Lite ERP update once more (milestone sets are not set up).")
    sname = (fd.get("set_name") or "").strip()
    if not sname:
        frappe.throw("Give a name for the milestone set.")
    if act == "ms_set_delete":
        if not frappe.db.get_value("Payment Terms Template", sname, "sbi_ms_set"):
            frappe.throw("Only milestone sets saved from Lite ERP can be removed here.")
        frappe.delete_doc("Payment Terms Template", sname, ignore_permissions=True)
        out = {"deleted": sname}
    else:
        rows = json.loads(fd.get("rows") or "[]")
        clean = []
        tot = 0.0
        for r in rows:
            nm = (r.get("name") or "").strip()
            pc = frappe.utils.flt(r.get("percent"))
            if not nm and not pc:
                continue
            if not nm:
                frappe.throw("Every milestone needs a name.")
            if pc <= 0:
                frappe.throw("Milestone " + nm + ": percent must be more than 0.")
            clean.append({"name": nm[:120], "percent": pc, "days": frappe.utils.cint(r.get("days"))})
            tot = tot + pc
        if not clean:
            frappe.throw("Type at least one milestone.")
        if abs(tot - 100) > 0.01:
            frappe.throw("The milestones add up to " + str(round(tot, 2)) + "% - they must make 100%.")
        if frappe.db.exists("Payment Terms Template", sname):
            if not frappe.db.get_value("Payment Terms Template", sname, "sbi_ms_set"):
                frappe.throw("The name " + sname + " is already used by another payment terms template. Choose another name.")
            if fd.get("overwrite") not in ("1", 1, "true"):
                frappe.throw("A milestone set named " + sname + " already exists.")
            tdoc = frappe.get_doc("Payment Terms Template", sname)
            tdoc.set("terms", [])
        else:
            tdoc = frappe.new_doc("Payment Terms Template")
            tdoc.template_name = sname
        tdoc.sbi_ms_set = 1
        used = 0.0
        for i in range(len(clean)):
            m = clean[i]
            pc = m["percent"]
            pct = str(int(pc)) if pc == int(pc) else str(round(pc, 2))
            term = m["name"] + " " + pct + "%"
            if not frappe.db.exists("Project Stage", m["name"]):
                top = sql("select max(ifnull(sequence, 0)) from `tabProject Stage`")[0][0] or 0
                frappe.get_doc({"doctype": "Project Stage", "stage_name": m["name"], "is_active": 1, "sequence": int(top) + 1}).insert(ignore_permissions=True)
            if not frappe.db.exists("Payment Term", term):
                frappe.get_doc({"doctype": "Payment Term", "payment_term_name": term, "invoice_portion": pc,
                    "due_date_based_on": "Day(s) after invoice date", "credit_days": 0,
                    "description": pct + "% of milestone work - " + m["name"], "sbi_stage": m["name"]}).insert(ignore_permissions=True)
            portion = round(100 - used, 2) if i == len(clean) - 1 else pc
            used = used + portion
            tdoc.append("terms", {"payment_term": term, "invoice_portion": portion, "due_date_based_on": "Day(s) after invoice date",
                "credit_days": m["days"] if m["days"] > 0 else 0, "description": pct + "% of milestone work - " + m["name"]})
        tdoc.flags.ignore_permissions = True
        if tdoc.is_new():
            tdoc.insert(ignore_permissions=True)
        else:
            tdoc.save(ignore_permissions=True)
        items = []
        for m in clean:
            items.append({"name": m["name"], "weight": m["percent"], "due_date": "", "days": m["days"]})
        out = {"name": tdoc.name, "import": {"key": "tpl:" + tdoc.name, "label": tdoc.name, "saved": 1, "items": items}}
    done = True

# ---------------------------------------------------------------- customer / supplier GST: check, add new with GSTIN, add GSTIN to an existing one
GST_STATES = {"01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
    "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland",
    "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha",
    "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra",
    "29": "Karnataka", "30": "Goa", "31": "Lakshadweep Islands", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
    "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory"}
# purchase bill: is this supplier invoice already in the system (imported from Tally, or typed before)?
if act == "pi_dup_check":
    bn = "".join((fd.get("bill_no") or "").upper().split())
    sup = fd.get("supplier") or ""
    rows = []
    if bn:
        cond = "replace(upper(ifnull(bill_no, '')), ' ', '')=%s and docstatus < 2 and name != %s"
        args = [bn, fd.get("name") or "x"]
        if sup:
            cond = cond + " and supplier=%s"
            args.append(sup)
        rows = sql("select name, supplier, bill_no, bill_date, posting_date, docstatus, grand_total, ifnull(project, '') project, owner, ifnull(tally_voucher, '') tally_voucher from `tabPurchase Invoice` where " +
            cond + " order by creation desc limit 5", tuple(args), as_dict=1)
        for r in rows:
            r["from_tally"] = 1 if (r.tally_voucher or (r.owner or "").startswith("tally.")) else 0
            r["owner"] = ""
    out = {"rows": rows}
    done = True

# ================================================================== invoice no. first: is this bill in Tally / already in ERP? Resolve duplicates
# purchase: supplier's bill no. (bill_no) · sales: our invoice no. (name / Tally voucher no. / customer's PO no.)
DR_KIND = "sales" if fd.get("kind") == "sales" else "purchase"
DR_IDT = "Sales Invoice" if DR_KIND == "sales" else "Purchase Invoice"
DR_ODT = "Sales Order" if DR_KIND == "sales" else "Purchase Order"
DR_PF = "customer" if DR_KIND == "sales" else "supplier"
DR_LINK = "sales_order" if DR_KIND == "sales" else "purchase_order"
DR_DET = "so_detail" if DR_KIND == "sales" else "po_detail"


def dr_norm(x):
    t = "".join([c for c in str(x or "").upper() if c.isalnum()])
    return t.lstrip("0") or t


def dr_is_tally(r):
    return 1 if ((r.get("tally_guid") or "") or (r.get("tally_voucher") or "") or str(r.get("owner") or "").startswith("tally.")) else 0


def dr_find(kind, bill, party, dr_norm, dr_is_tally):
    """invoices of this kind whose bill / invoice no. is the same (spaces, '-', '/', leading zeros ignored)"""
    idt = "Sales Invoice" if kind == "sales" else "Purchase Invoice"
    pf_ = "customer" if kind == "sales" else "supplier"
    lk_ = "sales_order" if kind == "sales" else "purchase_order"
    want = dr_norm(bill)
    if len(want) < 1:
        return []
    core = want[-6:] if len(want) > 6 else want
    im = frappe.get_meta(idt)
    tg = "ifnull(tally_guid, '')" if im.has_field("tally_guid") else "''"
    tv = "ifnull(tally_voucher, '')" if im.has_field("tally_voucher") else "''"
    tb = "ifnull(tally_bill_no, '')" if im.has_field("tally_bill_no") else "''"
    if kind == "purchase":
        refs = ["ifnull(bill_no, '')", tb]
    else:
        refs = ["name", tv, "ifnull(po_no, '')"]
    conds = []
    args = []
    for rf in refs:
        if rf == "''":
            continue
        conds.append("replace(replace(replace(upper(" + rf + "), ' ', ''), '-', ''), '/', '') like %s")
        args.append("%" + core + "%")
    q_ = ("select name, " + pf_ + " party, " + ("ifnull(bill_no, '')" if kind == "purchase" else "ifnull(po_no, '')") + " bill_no, " + tv + " tally_voucher, " + tg + " tally_guid, " + tb + " tally_bill_no, "
        + ("bill_date" if kind == "purchase" else "posting_date") + " bill_date, posting_date, grand_total, docstatus, ifnull(project, '') project, owner, company from `tab" + idt
        + "` where docstatus < 2 and (" + " or ".join(conds) + ")")
    if party:
        q_ = q_ + " and " + pf_ + "=%s"
        args.append(party)
    res = []
    keys = ["bill_no", "tally_bill_no"] if kind == "purchase" else ["name", "tally_voucher", "bill_no"]
    for r in frappe.db.sql(q_ + " order by creation desc limit 60", tuple(args), as_dict=1):
        hit = False
        for k in keys:
            v_ = r.get(k) or ""
            if k == "tally_voucher" and "\\" in v_:
                v_ = v_.split("\\")[-1]
            if v_ and dr_norm(v_) == want:
                hit = True
        if hit:
            res.append(r)
    for r in res:
        r["from_tally"] = dr_is_tally(r)
        r["pname"] = frappe.db.get_value("Customer" if kind == "sales" else "Supplier", r.party, "customer_name" if kind == "sales" else "supplier_name") or r.party
        r["by"] = frappe.db.get_value("User", r.owner, "full_name") or r.owner
        r["orders"] = []
        for o in frappe.db.sql("select distinct " + lk_ + " from `tab" + idt + " Item` where parent=%s and ifnull(" + lk_ + ", '')!=''", r.name):
            r["orders"].append(o[0])
        if kind == "purchase" and im.has_field("sbi_source_purchase_order"):
            so_ = frappe.db.get_value(idt, r.name, "sbi_source_purchase_order")
            if so_ and so_ not in r["orders"]:
                r["orders"].append(so_)
    return res


if act == "inv_check":
    ic_bill = (fd.get("bill") or "").strip()
    if not ic_bill:
        frappe.throw("Type the " + ("invoice no." if DR_KIND == "sales" else "supplier's invoice no.") + ".")
    ic_rows = dr_find(DR_KIND, ic_bill, fd.get("party") or "", dr_norm, dr_is_tally)
    ic_tally = []
    ic_erp = []
    for r in ic_rows:
        if r.from_tally:
            ic_tally.append(r)
        else:
            ic_erp.append(r)
    # vouchers kept in Tally form (Journal Entry, no item lines) with this bill no.
    ic_je = []
    jm = frappe.get_meta("Journal Entry")
    if jm.has_field("tally_guid"):
        jw = dr_norm(ic_bill)
        jcore = jw[-6:] if len(jw) > 6 else jw
        jf = ["ifnull(cheque_no, '')", "ifnull(user_remark, '')"]
        if jm.has_field("tally_bill_no"):
            jf.append("ifnull(tally_bill_no, '')")
        jc = []
        ja = []
        for x in jf:
            jc.append("replace(replace(replace(upper(" + x + "), ' ', ''), '-', ''), '/', '') like %s")
            ja.append("%" + jcore + "%")
        jtb = ", ifnull(tally_bill_no, '') tbn" if jm.has_field("tally_bill_no") else ", '' tbn"
        for r in frappe.db.sql("select name, posting_date, total_debit, ifnull(cheque_no, '') cheque_no, ifnull(user_remark, '') remark" + jtb + " from `tabJournal Entry` where docstatus=1 and ifnull(tally_guid, '')!='' and ("
                + " or ".join(jc) + ") order by posting_date desc limit 200", tuple(ja), as_dict=1):
            # same number exactly (bill ref / cheque no.), or a long number written in the narration
            jhit = dr_norm(r.cheque_no) == jw or dr_norm(r.tbn) == jw
            if not jhit and len(jw) >= 6:
                for wd in (r.remark or "").replace(",", " ").replace(":", " ").replace(";", " ").split():
                    if dr_norm(wd) == jw:
                        jhit = True
            if jhit and len(ic_je) < 10:
                r["remark"] = (r.remark or "")[:160]
                ic_je.append(r)
    out = {"tally": ic_tally, "erp": ic_erp, "je": ic_je, "bill": ic_bill}
    done = True

# the Tally invoice in full, and the entries made by hand for the same bill (to be deleted)
if act == "dup_resolve_get":
    keep = fd.get("keep") or ""
    if not frappe.db.exists(DR_IDT, keep):
        frappe.throw(DR_IDT + " " + keep + " not found.")
    kd = frappe.get_doc(DR_IDT, keep)
    kb = (kd.get("bill_no") if DR_KIND == "purchase" else "") or ""
    if not kb and DR_KIND == "purchase" and kd.get("tally_bill_no"):
        kb = kd.get("tally_bill_no")
    if not kb and DR_KIND == "sales":
        kb = (kd.get("tally_voucher") or kd.name).split("\\")[-1]
    drops = []
    if kb:
        for r in dr_find(DR_KIND, kb, kd.get(DR_PF), dr_norm, dr_is_tally):
            if r.name != keep:
                drops.append(r)
    drop_names = []
    for r in drops:
        drop_names.append(r.name)
    k_orders = []
    for it in kd.items:
        if it.get(DR_LINK) and it.get(DR_LINK) not in k_orders:
            k_orders.append(it.get(DR_LINK))
    if DR_KIND == "purchase" and kd.get("sbi_source_purchase_order") and kd.sbi_source_purchase_order not in k_orders:
        k_orders.append(kd.sbi_source_purchase_order)
    # orders made with the entries to delete: delete them too unless another bill uses them
    d_orders = []
    d_seen = []
    for r in drops:
        for on in r.orders:
            if on in k_orders or on in d_seen:
                continue
            d_seen.append(on)
            other_bills = []
            for o in frappe.db.sql("select distinct parent from `tab" + DR_IDT + " Item` where " + DR_LINK + "=%s and docstatus<2", on):
                if o[0] != keep and o[0] not in drop_names:
                    other_bills.append(o[0])
            od_ = frappe.db.get_value(DR_ODT, on, ["docstatus", "grand_total", "transaction_date", "owner"], as_dict=1) or {}
            d_orders.append({"name": on, "docstatus": od_.get("docstatus"), "grand_total": od_.get("grand_total"), "date": od_.get("transaction_date"),
                "by": frappe.db.get_value("User", od_.get("owner"), "full_name") or od_.get("owner"), "other_bills": other_bills, "delete": 0 if other_bills else 1})
    pj = kd.get("project") or ""
    for r in drops:
        if not pj and r.project:
            pj = r.project
    items = []
    for it in kd.items:
        items.append({"item_code": it.item_code, "item_name": it.item_name, "description": frappe.utils.strip_html(it.description or "")[:140], "qty": it.qty, "uom": it.uom,
            "rate": it.rate, "amount": it.amount, "tax": it.get("item_tax_template") or "", "project": it.get("project") or "", "cost_center": it.get("cost_center") or ""})
    taxes = []
    for t in kd.get("taxes") or []:
        taxes.append({"description": t.description, "rate": t.rate, "amount": t.tax_amount})
    ko = []
    for on in k_orders:
        ko.append({"name": on, "docstatus": frappe.db.get_value(DR_ODT, on, "docstatus"), "project": frappe.db.get_value(DR_ODT, on, "project") or ""})
    out = {"doc": {"name": kd.name, "doctype": DR_IDT, "party": kd.get(DR_PF), "pname": kd.get(DR_PF + "_name") or kd.get(DR_PF), "company": kd.company,
            "bill_no": kb, "bill_date": kd.get("bill_date") or kd.posting_date, "posting_date": kd.posting_date, "net_total": kd.net_total,
            "taxes_total": kd.total_taxes_and_charges, "grand_total": kd.grand_total, "docstatus": kd.docstatus, "project": kd.get("project") or "",
            "tally_voucher": kd.get("tally_voucher") or "", "from_tally": dr_is_tally(kd.as_dict()), "items": items, "taxes": taxes,
            "subcontract": kd.get("sbi_subcontract") or 0, "orders": ko, "taxes_and_charges": kd.get("taxes_and_charges") or "",
            "by": frappe.db.get_value("User", kd.owner, "full_name") or kd.owner},
        "drops": drops, "drop_orders": d_orders, "project": pj, "can_remove_submitted": 1 if ok else 0}
    done = True


def dr_delete(dt_, nm_, why, ok, user):
    """cancel (if submitted) and delete one document; a submitted one only by Siva / Administrator or the person who made it"""
    if not frappe.db.exists(dt_, nm_):
        return ""
    d_ = frappe.get_doc(dt_, nm_)
    if d_.docstatus == 1 and not ok and d_.owner != user:
        frappe.throw(dt_ + " " + nm_ + " is submitted by " + (frappe.db.get_value("User", d_.owner, "full_name") or d_.owner) + ". Only Siva / Administrator can remove it – ask them to press Resolve.")
    if d_.docstatus == 1:
        d_.flags.ignore_permissions = True
        d_.cancel()
    frappe.delete_doc(dt_, nm_, ignore_permissions=True, force=True)
    return dt_ + " " + nm_ + (" (" + why + ")" if why else "")


if act == "dup_resolve":
    keep = fd.get("keep") or ""
    if not frappe.db.exists(DR_IDT, keep):
        frappe.throw(DR_IDT + " " + keep + " not found.")
    rs_drop = json.loads(fd.get("drop") or "[]")
    rs_dorders = json.loads(fd.get("drop_orders") or "[]")
    rs_prj = fd.get("project") or ""
    if rs_prj and not frappe.db.exists("Project", rs_prj):
        frappe.throw("Project " + rs_prj + " not found.")
    rs_cc = fd.get("cost_center") or ""
    if rs_cc and (not frappe.db.exists("Cost Center", rs_cc) or frappe.db.get_value("Cost Center", rs_cc, "is_group")):
        rs_cc = ""
    rs_make = frappe.utils.cint(fd.get("make_order"))
    rs_submit = frappe.utils.cint(fd.get("submit"))
    rs_subc = frappe.utils.cint(fd.get("subcontract")) and DR_KIND == "purchase"
    if rs_submit and not rs_prj and DR_KIND == "purchase":
        frappe.throw("Pick the project – a purchase bill needs it before Submit.")
    gone = []
    kparty = frappe.db.get_value(DR_IDT, keep, DR_PF)
    # 1. the entries typed by hand for the same bill, and their orders
    for dn in rs_drop:
        if dn == keep or not frappe.db.exists(DR_IDT, dn):
            continue
        if frappe.db.get_value(DR_IDT, dn, DR_PF) != kparty:
            frappe.throw(dn + " is of another " + DR_PF + " – not deleted. Correct the " + DR_PF + " first.")
        gone.append(dr_delete(DR_IDT, dn, "same bill as " + keep, ok, user))
    for on in rs_dorders:
        if not frappe.db.exists(DR_ODT, on):
            continue
        if frappe.db.sql("select 1 from `tab" + DR_IDT + " Item` where " + DR_LINK + "=%s and docstatus<2 limit 1", on):
            frappe.throw(DR_ODT + " " + on + " is used by another bill – not deleted.")
        rcv = frappe.db.sql("select 1 from `tab" + ("Delivery Note" if DR_KIND == "sales" else "Purchase Receipt") + " Item` where " + ("against_sales_order" if DR_KIND == "sales" else "purchase_order") + "=%s and docstatus=1 limit 1", on)
        if rcv:
            frappe.throw(DR_ODT + " " + on + " has goods received / delivered against it – not deleted.")
        if DR_KIND == "purchase" and frappe.get_meta("Purchase Invoice").has_field("sbi_source_purchase_order"):
            for x in frappe.get_all("Purchase Invoice", filters={"sbi_source_purchase_order": on}, pluck="name"):
                frappe.db.set_value("Purchase Invoice", x, "sbi_source_purchase_order", None, update_modified=False)
        gone.append(dr_delete(DR_ODT, on, "order of the deleted bill", ok, user))
    # 2. the kept (Tally) invoice: project, cost centre, subcontract; its order; submit
    kd = frappe.get_doc(DR_IDT, keep)
    made_order = ""
    if kd.docstatus == 0:
        if rs_prj:
            kd.project = rs_prj
        if not rs_cc and rs_prj:
            pcc_ = frappe.db.get_value("Project", rs_prj, "cost_center") or ""
            if pcc_ and not frappe.db.get_value("Cost Center", pcc_, "is_group"):
                rs_cc = pcc_
        for it in kd.items:
            if rs_prj:
                it.project = rs_prj
            if rs_cc:
                it.cost_center = rs_cc
        if rs_subc and kd.meta.has_field("sbi_subcontract"):
            kd.sbi_subcontract = 1
        has_o = ""
        for it in kd.items:
            if it.get(DR_LINK):
                has_o = it.get(DR_LINK)
        if DR_KIND == "purchase" and not has_o and kd.get("sbi_source_purchase_order") and frappe.db.exists(DR_ODT, kd.sbi_source_purchase_order):
            has_o = kd.sbi_source_purchase_order
        if has_o:
            # an order made earlier (e.g. by the Tally sync without a project): give it the project too
            if rs_prj and frappe.db.get_value(DR_ODT, has_o, "docstatus") == 1:
                frappe.db.set_value(DR_ODT, has_o, "project", rs_prj, update_modified=False)
                for oi in frappe.get_all(DR_ODT + " Item", filters={"parent": has_o}, pluck="name"):
                    frappe.db.set_value(DR_ODT + " Item", oi, {"project": rs_prj, "cost_center": rs_cc} if rs_cc else {"project": rs_prj}, update_modified=False)
            if rs_subc and frappe.get_meta(DR_ODT).has_field("sbi_subcontract"):
                frappe.db.set_value(DR_ODT, has_o, "sbi_subcontract", 1, update_modified=False)
            made_order = has_o
        elif rs_make:
            od = frappe.new_doc(DR_ODT)
            od.company = kd.company
            od.set(DR_PF, kd.get(DR_PF))
            odate = (kd.get("bill_date") if DR_KIND == "purchase" else None) or kd.posting_date
            od.transaction_date = odate
            if DR_KIND == "sales":
                od.delivery_date = odate
                od.naming_series = "SAL-ORD-.YYYY.-"
            else:
                od.schedule_date = odate
                if frappe.db.get_value("Company", kd.company, "abbr") == "SBIPPL" and "SBI-Pvt/26-27/.####" in (frappe.get_meta("Purchase Order").get_field("naming_series").options or ""):
                    od.naming_series = "SBI-Pvt/26-27/.####"
            if rs_prj:
                od.project = rs_prj
            for it in kd.items:
                orow = {"item_code": it.item_code, "item_name": it.item_name, "description": it.description, "qty": it.qty, "uom": it.uom,
                    "stock_uom": it.stock_uom, "conversion_factor": it.conversion_factor, "rate": it.rate, "project": it.get("project"),
                    "cost_center": it.get("cost_center"), "gst_hsn_code": it.get("gst_hsn_code"), "item_tax_template": it.get("item_tax_template")}
                orow["delivery_date" if DR_KIND == "sales" else "schedule_date"] = odate
                od.append("items", orow)
            od.set_missing_values()
            od.set("taxes", [])
            od.taxes_and_charges = kd.get("taxes_and_charges") or ""
            if kd.get("tax_category") and od.meta.has_field("tax_category"):
                od.tax_category = kd.tax_category
            for t in kd.get("taxes") or []:
                od.append("taxes", {"charge_type": t.charge_type, "account_head": t.account_head, "description": t.description, "rate": t.rate,
                    "tax_amount": t.tax_amount, "cost_center": t.cost_center, "category": t.get("category"), "add_deduct_tax": t.get("add_deduct_tax"),
                    "included_in_print_rate": t.get("included_in_print_rate")})
            if rs_subc and od.meta.has_field("sbi_subcontract"):
                od.sbi_subcontract = 1
            od.flags.ignore_permissions = True
            od.insert()
            od.submit()
            oi_ = 0
            for it in kd.items:
                it.set(DR_LINK, od.name)
                it.set(DR_DET, od.items[oi_].name)
                oi_ = oi_ + 1
            if DR_KIND == "purchase" and kd.meta.has_field("sbi_source_purchase_order"):
                kd.sbi_source_purchase_order = od.name
            od.add_comment("Comment", "Made from the bill " + kd.name + " by " + user + " (Lite ERP → Resolve)")
            made_order = od.name
        kd.flags.ignore_permissions = True
        kd.save()
        if rs_submit:
            kd.submit()
    note = "Resolved by " + user + " (Lite ERP): this " + ("Tally " if dr_is_tally(kd.as_dict()) else "") + "bill is kept"
    gone_ok = []
    for g in gone:
        if g:
            gone_ok.append(g)
    if gone_ok:
        note = note + "; deleted " + ", ".join(gone_ok)
    if made_order:
        note = note + "; order " + made_order
    kd.add_comment("Comment", note)
    out = {"name": kd.name, "doctype": DR_IDT, "order": made_order, "deleted": gone_ok, "submitted": 1 if kd.docstatus == 1 else 0}
    done = True

# two entries typed by hand for one bill: delete the other one (this one is kept)
if act == "dup_drop":
    dd_n = fd.get("name") or ""
    if not frappe.db.exists(DR_IDT, dd_n):
        frappe.throw(DR_IDT + " " + dd_n + " not found.")
    out = {"deleted": dr_delete(DR_IDT, dd_n, "duplicate", ok, user)}
    done = True

# purchase order: bills of this supplier that came from Tally and are not yet tied to any purchase order
# (use one of them as this order's invoice instead of making a new one)
TB_SRC = "sbi_source_purchase_order" if frappe.get_meta("Purchase Invoice").has_field("sbi_source_purchase_order") else ""
if act == "tally_bills":
    sup = fd.get("supplier") or ""
    pon = fd.get("po") or ""
    if not sup:
        frappe.throw("Choose the supplier first.")
    tot = frappe.utils.flt(frappe.db.get_value("Purchase Order", pon, "grand_total")) if pon and frappe.db.exists("Purchase Order", pon) else 0
    srccol = ("ifnull(pi." + TB_SRC + ", '')") if TB_SRC else "''"
    rows = sql("""select pi.name, pi.bill_no, pi.bill_date, pi.posting_date, pi.grand_total, pi.docstatus, ifnull(pi.project, '') project, """ + srccol + """ linked_po,
        ifnull(pi.tally_voucher, '') tally_voucher,
        (select group_concat(distinct pii.purchase_order) from `tabPurchase Invoice Item` pii where pii.parent = pi.name and ifnull(pii.purchase_order, '')!='') item_po
        from `tabPurchase Invoice` pi where pi.supplier=%s and pi.docstatus < 2 and (ifnull(pi.tally_voucher, '')!='' or pi.owner like 'tally.%%')
        order by pi.posting_date desc limit 500""", sup, as_dict=1)
    free = []
    mine = []
    for r in rows:
        lp = r.linked_po or r.item_po or ""
        r["linked"] = lp
        if pon and lp and pon in lp:
            mine.append(r)
        elif not lp:
            r["near"] = 1 if (tot and abs(frappe.utils.flt(r.grand_total) - tot) <= max(1.0, tot * 0.02)) else 0
            free.append(r)
    free = sorted(free, key=lambda x: -x["near"])
    out = {"free": free[:400], "mine": mine, "count": len(free)}
    done = True

# a new item code (item master) from Lite ERP – staff logins cannot create items in the desk
if act == "item_new_opts":
    grp = []
    for x in sql("select g.name from `tabItem Group` g left join `tabItem` i on i.item_group=g.name where ifnull(g.is_group,0)=0 group by g.name order by count(i.name) desc, g.name"):
        grp.append(x[0])
    if "All Item Groups" not in grp:
        grp.append("All Item Groups")
    um = []
    for x in sql("select u.name from `tabUOM` u left join `tabItem` i on i.stock_uom=u.name where ifnull(u.enabled,1)=1 group by u.name order by count(i.name) desc, u.name limit 300"):
        um.append(x[0])
    out = {"groups": grp, "uoms": um}
    done = True

if act == "item_new":
    in_code = " ".join((fd.get("item_code") or "").split())
    in_name = " ".join((fd.get("item_name") or "").split()) or in_code
    in_grp = fd.get("item_group") or "All Item Groups"
    in_uom = fd.get("stock_uom") or "Nos"
    in_hsn = (fd.get("gst_hsn_code") or "").replace(" ", "")
    if not in_code:
        frappe.throw("Type the item code.")
    if len(in_code) > 140:
        frappe.throw("The item code is too long.")
    dup = sql("select name from `tabItem` where lower(name)=lower(%s) or lower(item_name)=lower(%s) limit 1", (in_code, in_name))
    if dup:
        frappe.throw("Item " + dup[0][0] + " already exists – choose it from the list.")
    if not frappe.db.exists("Item Group", in_grp):
        frappe.throw("Item group " + in_grp + " does not exist.")
    if not frappe.db.exists("UOM", in_uom):
        frappe.throw("Unit " + in_uom + " does not exist.")
    if in_hsn and (not in_hsn.isdigit() or len(in_hsn) not in (4, 6, 8)):
        frappe.throw("HSN / SAC code must be 4, 6 or 8 digits.")
    itm = frappe.get_doc({"doctype": "Item", "item_code": in_code, "item_name": in_name, "item_group": in_grp, "stock_uom": in_uom,
        "is_stock_item": 1 if str(fd.get("is_stock_item") or "0") in ("1", "true") else 0, "is_purchase_item": 1, "is_sales_item": 1,
        "include_item_in_manufacturing": 0, "description": (fd.get("description") or "").strip() or in_name})
    if in_hsn:
        # the item's HSN box links to the GST HSN Code list: add the code there when it is new
        if frappe.db.exists("DocType", "GST HSN Code") and not frappe.db.exists("GST HSN Code", in_hsn):
            hd = frappe.get_doc({"doctype": "GST HSN Code", "hsn_code": in_hsn, "description": in_name})
            hd.flags.ignore_permissions = True
            hd.insert(ignore_permissions=True)
        itm.gst_hsn_code = in_hsn
    itm.flags.ignore_permissions = True
    itm.insert(ignore_permissions=True)
    itm.add_comment("Info", "Item created from Lite ERP by " + user)
    out = {"name": itm.name, "item_name": itm.item_name, "gst_hsn_code": itm.get("gst_hsn_code") or "", "stock_uom": itm.stock_uom}
    done = True

# change item code / HSN on a submitted order or invoice (amounts, qty, rate and taxes stay as they are);
# the same row in the documents made from it (invoice from the order, order from the quotation) follows
IF_DTS = {"Purchase Order": ["Purchase Order Item", "purchase", [["Purchase Invoice Item", "po_detail"], ["Purchase Receipt Item", "purchase_order_item"]]],
    "Purchase Invoice": ["Purchase Invoice Item", "purchase", []],
    "Sales Order": ["Sales Order Item", "sales", [["Sales Invoice Item", "so_detail"], ["Delivery Note Item", "so_detail"]]],
    "Sales Invoice": ["Sales Invoice Item", "sales", []]}
if act == "item_fix":
    if_dt = fd.get("doctype") or ""
    if_name = fd.get("name") or ""
    if if_dt not in IF_DTS:
        frappe.throw("Item code / HSN can be changed here only on purchase and sales orders and invoices.")
    if_cfg = IF_DTS[if_dt]
    if not ok and if_cfg[1] not in AREAS:
        frappe.throw("Your login cannot change " + if_cfg[1] + " documents.")
    if_doc = frappe.get_doc(if_dt, if_name)
    if if_doc.docstatus == 2:
        frappe.throw("This document is cancelled.")
    if if_dt == "Sales Invoice" and (if_doc.get("irn") or "") and not ok:
        frappe.throw("This invoice has an e-invoice (IRN). Its items cannot be changed here – ask the administrator.")
    if_rows = json.loads(fd.get("rows") or "[]")
    if_by = {}
    for it in if_doc.get("items") or []:
        if_by[it.name] = it
    if_done = []
    for rw in if_rows:
        it = if_by.get(rw.get("row") or "")
        if not it:
            continue
        new_ic = (rw.get("item_code") or "").strip()
        new_hsn = (rw.get("gst_hsn_code") or "").strip().replace(" ", "")
        if not new_ic:
            frappe.throw("Row " + str(it.idx) + ": choose the item code.")
        if not frappe.db.exists("Item", new_ic):
            frappe.throw("Row " + str(it.idx) + ": item " + new_ic + " does not exist.")
        if new_hsn and (not new_hsn.isdigit() or len(new_hsn) not in (4, 6, 8)):
            frappe.throw("Row " + str(it.idx) + ": HSN / SAC code must be 4, 6 or 8 digits.")
        upd = {}
        if new_ic != it.item_code:
            if new_hsn == (it.get("gst_hsn_code") or ""):
                new_hsn = frappe.db.get_value("Item", new_ic, "gst_hsn_code") or new_hsn
            upd["item_code"] = new_ic
            upd["item_name"] = frappe.db.get_value("Item", new_ic, "item_name") or new_ic
            if (it.description or "") in ("", it.item_name or "", it.item_code or ""):
                upd["description"] = frappe.db.get_value("Item", new_ic, "description") or upd["item_name"]
        if new_hsn and new_hsn != (it.get("gst_hsn_code") or ""):
            upd["gst_hsn_code"] = new_hsn
        if not upd:
            continue
        frappe.db.set_value(if_cfg[0], it.name, upd, update_modified=False)
        # the same row in documents made from this one (not cancelled)
        for lk in if_cfg[2]:
            for lr in sql("select c.name from `tab" + lk[0] + "` c join `tab" + lk[0][:-5] + "` p on p.name=c.parent where c." + lk[1] + "=%s and p.docstatus<2", it.name):
                frappe.db.set_value(lk[0], lr[0], upd, update_modified=False)
        msg = "Row " + str(it.idx) + ": "
        if upd.get("item_code"):
            msg = msg + "item " + it.item_code + " → " + new_ic
        if upd.get("gst_hsn_code"):
            msg = msg + (", " if upd.get("item_code") else "") + "HSN " + (it.get("gst_hsn_code") or "–") + " → " + upd["gst_hsn_code"]
        if_done.append(msg)
    if if_done:
        if_doc.add_comment("Info", "Item / HSN changed by " + user + " (Lite ERP): " + "; ".join(if_done))
    out = {"changed": if_done}
    done = True

# search every bill imported from Tally (all suppliers) by supplier bill no. / amount / date
if act == "tally_search":
    tq_bill = (fd.get("bill") or "").strip()
    tq_amt = frappe.utils.flt((fd.get("amt") or "").replace(",", "").replace("₹", "").strip())
    tq_date = (fd.get("date") or "").strip().replace("/", "-").replace(".", "-")
    if not (tq_bill or tq_amt or tq_date):
        frappe.throw("Type a supplier bill no., an amount or a date.")
    tq_cond = ["pi.docstatus < 2", "(ifnull(pi.tally_voucher, '')!='' or pi.owner like 'tally.%%')"]
    tq_args = []
    if tq_bill:
        tq_cond.append("(pi.bill_no like %s or pi.name like %s)")
        tq_args.append("%" + tq_bill + "%")
        tq_args.append("%" + tq_bill + "%")
    if tq_amt:
        tq_cond.append("abs(pi.grand_total - %s) <= 1")
        tq_args.append(tq_amt)
    if tq_date:
        tq_p = [x for x in tq_date.split("-") if x]
        tq_d = ""
        tq_m = ""
        if len(tq_p) == 3 and len(tq_p[0]) == 4:
            tq_d = tq_p[0] + "-" + tq_p[1].zfill(2) + "-" + tq_p[2].zfill(2)
        elif len(tq_p) == 3:
            tq_d = tq_p[2] + "-" + tq_p[1].zfill(2) + "-" + tq_p[0].zfill(2)
        elif len(tq_p) == 2 and len(tq_p[1]) == 4:
            tq_m = tq_p[1] + "-" + tq_p[0].zfill(2) + "-%"
        else:
            frappe.throw("Type the date like 10-11-2026, or the month like 11-2026.")
        if tq_d:
            tq_cond.append("(pi.bill_date = %s or pi.posting_date = %s)")
            tq_args.append(tq_d)
            tq_args.append(tq_d)
        else:
            tq_cond.append("(cast(pi.bill_date as char) like %s or cast(pi.posting_date as char) like %s)")
            tq_args.append(tq_m)
            tq_args.append(tq_m)
    tq_src = ("ifnull(pi." + TB_SRC + ", '')") if TB_SRC else "''"
    rows = sql("""select pi.name, pi.supplier, pi.company, pi.bill_no, pi.bill_date, pi.posting_date, pi.grand_total, pi.docstatus, ifnull(pi.project, '') project, """ + tq_src + """ linked_po,
        (select group_concat(distinct pii.purchase_order) from `tabPurchase Invoice Item` pii where pii.parent = pi.name and ifnull(pii.purchase_order, '')!='') item_po
        from `tabPurchase Invoice` pi where """ + " and ".join(tq_cond) + """ order by pi.posting_date desc limit 101""", tuple(tq_args), as_dict=1)
    for r in rows:
        r["linked"] = r.linked_po or r.item_po or ""
    out = {"rows": rows[:100], "more": 1 if len(rows) > 100 else 0}
    done = True

if act == "tally_link":
    pin = fd.get("pi") or ""
    pon = fd.get("po") or ""
    if not frappe.db.exists("Purchase Invoice", pin) or not frappe.db.exists("Purchase Order", pon):
        frappe.throw("Bill or purchase order not found.")
    po_ = frappe.db.get_value("Purchase Order", pon, ["supplier", "project", "docstatus"], as_dict=1)
    pi_ = frappe.db.get_value("Purchase Invoice", pin, ["supplier", "project", "docstatus"], as_dict=1)
    if po_.supplier != pi_.supplier:
        frappe.throw("The bill is of another supplier.")
    if not TB_SRC:
        frappe.throw("Run the Lite ERP update once more (link field is not set up).")
    frappe.db.set_value("Purchase Invoice", pin, TB_SRC, pon)
    if not pi_.project and po_.project and pi_.docstatus == 0:
        frappe.db.set_value("Purchase Invoice", pin, "project", po_.project)
        for it in frappe.get_all("Purchase Invoice Item", filters={"parent": pin}, fields=["name", "project"]):
            if not it.project:
                frappe.db.set_value("Purchase Invoice Item", it.name, "project", po_.project)
    frappe.get_doc("Purchase Order", pon).add_comment("Info", "Tally bill " + pin + " is used as this order's invoice (linked by " + user + ")")
    out = {"ok": 1, "pi": pin}
    done = True

# purchase order part 7: a new terms & conditions text from Lite ERP
if act == "tc_new":
    tt = (fd.get("title") or "").strip()
    if not tt:
        frappe.throw("Give the terms a short name, e.g. Steel supply terms.")
    if frappe.db.exists("Terms and Conditions", tt):
        frappe.throw("Terms named " + tt + " already exist – choose them in the Terms box, or use another name.")
    tm = frappe.get_meta("Terms and Conditions")
    tdoc = {"doctype": "Terms and Conditions", "title": tt, "terms": fd.get("terms") or ""}
    if tm.has_field("buying"):
        tdoc["buying"] = 1
    if tm.has_field("selling"):
        tdoc["selling"] = 1 if fd.get("selling") in ("1", 1) else 0
    tdn = frappe.get_doc(tdoc)
    tdn.insert(ignore_permissions=True)
    out = {"name": tdn.name}
    done = True

if act == "party_find":
    PDT = "Supplier" if KIND == "purchase" else "Customer"
    nmf = "customer_name" if PDT == "Customer" else "supplier_name"
    qq = (fd.get("q") or "").strip()
    pick = fd.get("party") or ""
    has_g = frappe.get_meta(PDT).has_field("gstin")
    gcol = "ifnull(gstin, '')" if has_g else "''"
    rows = []
    if pick:
        rows = sql("select name, " + nmf + " pname, " + gcol + " gstin from `tab" + PDT + "` where name=%s", pick, as_dict=1)
    elif qq:
        qg = qq.upper().replace(" ", "")
        if has_g and len(qg) == 15:
            rows = sql("select name, " + nmf + " pname, gstin from `tab" + PDT + "` where disabled=0 and upper(gstin)=%s", qg, as_dict=1)
            if not rows:
                rows = sql("""select a.link_name name, p.""" + nmf + """ pname, ad.gstin from `tabAddress` ad
                    join `tabDynamic Link` a on a.parent = ad.name and a.parenttype = 'Address' and a.link_doctype = %s
                    join `tab""" + PDT + """` p on p.name = a.link_name where upper(ifnull(ad.gstin, ''))=%s limit 5""", (PDT, qg), as_dict=1)
        if not rows:
            lk = "%" + qq + "%"
            rows = sql("select name, " + nmf + " pname, " + gcol + " gstin from `tab" + PDT + "` where disabled=0 and (name like %s or " + nmf + " like %s" +
                (" or gstin like %s" if has_g else "") + ") order by modified desc limit 12", (lk, lk, lk) if has_g else (lk, lk), as_dict=1)
    out = {"kind": KIND, "doctype": PDT, "rows": rows, "projects": []}
    # a party without GSTIN (often a copy made from a Tally ledger name): offer the same-name party that has the GSTIN
    if has_g and (len(rows) == 1 or pick) and rows and not rows[0].gstin:
        fw = ""
        for wd in (rows[0].pname or rows[0].name or "").replace(".", " ").split():
            if len(wd) >= 3:
                fw = wd
                break
        if fw:
            out["similar"] = sql("select name, " + nmf + " pname, gstin from `tab" + PDT + "` where disabled=0 and ifnull(gstin, '') != '' and name != %s and ("
                + nmf + " like %s or name like %s) order by modified desc limit 5", (rows[0].name, fw + "%", fw + "%"), as_dict=1)
    if len(rows) == 1 or pick:
        pn = rows[0].name if rows else pick
        if PDT == "Customer":
            prj = sql("""select name, project_name, status, company, modified from `tabProject` where customer=%s
                union select p.name, p.project_name, p.status, p.company, p.modified from `tabProject` p join `tabSales Order` so on so.project = p.name
                where so.customer=%s and so.docstatus < 2""", (pn, pn), as_dict=1)
        else:
            prj = sql("""select p.name, p.project_name, p.status, p.company, max(x.creation) modified from `tabProject` p join (
                select poi.project, po.creation from `tabPurchase Order Item` poi join `tabPurchase Order` po on po.name = poi.parent where po.supplier=%s and po.docstatus < 2
                union all select pi.project, pi.creation from `tabPurchase Invoice` pi where pi.supplier=%s and pi.docstatus < 2) x on x.project = p.name
                group by p.name, p.project_name, p.status, p.company""", (pn, pn), as_dict=1)
        seen = []
        keep = []
        prj = sorted(sorted(prj, key=lambda x: str(x.modified or ""), reverse=True), key=lambda x: 0 if x.status == "Open" else 1)
        for r in prj:
            if r.name in seen:
                continue
            seen.append(r.name)
            keep.append({"name": r.name, "project_name": r.project_name, "status": r.status, "company": r.company})
        out["projects"] = keep
    done = True

# suppliers / customers: the list page in Lite ERP (search, add, edit, delete)
PARTY_USE = {
    "Supplier": [["Purchase Order", "supplier"], ["Purchase Invoice", "supplier"], ["Purchase Receipt", "supplier"],
        ["Supplier Quotation", "supplier"], ["Payment Entry", "party"], ["Journal Entry Account", "party"]],
    "Customer": [["Sales Order", "customer"], ["Sales Invoice", "customer"], ["Delivery Note", "customer"],
        ["Quotation", "party_name"], ["Payment Entry", "party"], ["Journal Entry Account", "party"], ["Project", "customer"]]}
if act == "party_list":
    PDT = "Supplier" if KIND == "purchase" else "Customer"
    nmf = "customer_name" if PDT == "Customer" else "supplier_name"
    paf = "customer_primary_address" if PDT == "Customer" else "supplier_primary_address"
    pm = frappe.get_meta(PDT)
    qq = (fd.get("q") or "").strip()
    cond = ["1=1"] if str(fd.get("show_disabled") or "0") in ("1", "true") else ["ifnull(p.disabled, 0)=0"]
    args = []
    if qq:
        cond.append("(p.name like %s or p." + nmf + " like %s" + (" or p.gstin like %s" if pm.has_field("gstin") else "") +
            (" or p.mobile_no like %s" if pm.has_field("mobile_no") else "") + ")")
        args = ["%" + qq + "%"] * (2 + (1 if pm.has_field("gstin") else 0) + (1 if pm.has_field("mobile_no") else 0))
    cols = "p.name, p." + nmf + " pname, ifnull(p.disabled, 0) disabled, p.creation, p.owner" + \
        (", ifnull(p.gstin, '') gstin" if pm.has_field("gstin") else ", '' gstin") + \
        (", ifnull(p.mobile_no, '') mobile" if pm.has_field("mobile_no") else ", '' mobile") + \
        (", ifnull(p.email_id, '') email" if pm.has_field("email_id") else ", '' email") + \
        (", ifnull(a.city, '') city" if pm.has_field(paf) else ", '' city")
    joins = (" left join `tabAddress` a on a.name = p." + paf) if pm.has_field(paf) else ""
    rows = sql("select " + cols + " from `tab" + PDT + "` p" + joins + " where " + " and ".join(cond) +
        " order by p.modified desc limit 300", tuple(args), as_dict=1)
    use = PARTY_USE[PDT]
    names = [r.name for r in rows]
    counts = {}
    if names:
        for u in use[:2]:
            for c in sql("select " + u[1] + ", count(*) from `tab" + u[0] + "` where docstatus < 2 and " + u[1] + " in %s group by " + u[1], [tuple(names)]):
                counts[c[0]] = counts.get(c[0], 0) + int(c[1])
    for r in rows:
        r["docs"] = counts.get(r.name, 0)
    out = {"doctype": PDT, "rows": rows, "can_delete": 1 if ok else 0}
    done = True

if act == "party_delete":
    PDT = "Supplier" if KIND == "purchase" else "Customer"
    party = fd.get("party") or ""
    if not party or not frappe.db.exists(PDT, party):
        frappe.throw(PDT + " not found.")
    mode = fd.get("mode") or "delete"
    used = []
    for u in PARTY_USE[PDT]:
        n = frappe.db.count(u[0], {u[1]: party})
        if n:
            used.append(str(n) + " " + u[0] + ("" if n == 1 else "s"))
    if mode == "enable":
        frappe.db.set_value(PDT, party, "disabled", 0)
        out = {"enabled": party}
    elif mode == "disable" or used:
        if mode != "disable":
            out = {"used": used, "party": party}
        else:
            frappe.db.set_value(PDT, party, "disabled", 1)
            out = {"disabled": party}
    else:
        if not ok and frappe.db.get_value(PDT, party, "owner") != user:
            frappe.throw("Only the person who added it, the owner or the administrator can delete " + party + ".")
        frappe.delete_doc(PDT, party, ignore_permissions=True)
        out = {"deleted": party}
    done = True

if act in ("party_gst", "party_new", "party_gstin", "party_update"):
    PDT = "Supplier" if KIND == "purchase" else "Customer"
    pco = fd.get("company") or company
    # company's own GST state
    cst = sql("""select ifnull(a.gst_state, a.state) from `tabAddress` a join `tabDynamic Link` dl on dl.parent = a.name and dl.parenttype = 'Address'
        where dl.link_doctype = 'Company' and dl.link_name = %s and ifnull(a.disabled, 0) = 0 order by (ifnull(a.gstin, '') = ''), a.is_primary_address desc limit 1""", pco)
    comp_state = cst[0][0] if cst and cst[0][0] else ""
    if not comp_state:
        cg = frappe.db.get_value("Company", pco, "gstin") if frappe.get_meta("Company").has_field("gstin") else ""
        comp_state = GST_STATES.get(str(cg or "")[:2], "")
    gin = (fd.get("gstin") or "").strip().upper().replace(" ", "")
    if gin:
        if len(gin) != 15 or not gin[:2].isdigit() or gin[:2] not in GST_STATES:
            frappe.throw("GSTIN must have 15 letters / numbers and start with a state code, e.g. 33AABCS1234Q1Z5.")
    gst_fields = frappe.get_meta(PDT).has_field("gstin")
    # GST type from the GST portal lookup (Composition, SEZ ...), else Registered Regular
    gcat = fd.get("gst_category") or ""
    if gcat not in ("Registered Regular", "Registered Composition", "SEZ", "Tax Deductor", "Tax Collector", "Input Service Distributor", "UIN Holders"):
        gcat = "Registered Regular"

    PN_REUSED = 0
    if act == "party_new":
        pname = (fd.get("party_name") or "").strip()
        if not pname:
            frappe.throw("Type the " + PDT.lower() + " name.")
        if gin and gst_fields:
            dup = frappe.db.get_value(PDT, {"gstin": gin}, "name")
            if dup:
                frappe.throw(PDT + " " + dup + " already has GSTIN " + gin + ". Choose it from the list.")
        # already in the list under this name (e.g. brought in from Tally without its GSTIN): use it, add the GSTIN
        nmc = "customer_name" if PDT == "Customer" else "supplier_name"
        same_p = frappe.db.exists(PDT, pname) or (sql("select name from `tab" + PDT + "` where lower(" + nmc + ")=lower(%s) or lower(name)=lower(%s) limit 1", (pname, pname)) or [[None]])[0][0]
        if same_p:
            old_g = (frappe.db.get_value(PDT, same_p, "gstin") or "") if gst_fields else ""
            if gin and old_g and old_g.upper() != gin:
                frappe.throw(PDT + " " + same_p + " is already in the list with GSTIN " + old_g + ". Choose it from the list" +
                    " (search by its name); a different GSTIN for it is another branch – open the " + PDT.lower() + " and add that address there.")
            PN_REUSED = 1
        if PN_REUSED:
            party = same_p
            if gst_fields and gin and not old_g:
                upd = {"gstin": gin, "gst_category": gcat}
                if frappe.get_meta(PDT).has_field("pan") and not frappe.db.get_value(PDT, same_p, "pan"):
                    upd["pan"] = gin[2:12]
                frappe.db.set_value(PDT, same_p, upd)
    if act == "party_new" and not PN_REUSED:
        pname = (fd.get("party_name") or "").strip()
        pd = frappe.new_doc(PDT)
        if PDT == "Customer":
            pd.customer_name = pname
            pd.customer_type = "Company"
            pd.customer_group = frappe.db.get_single_value("Selling Settings", "customer_group") or frappe.db.get_value("Customer Group", {"is_group": 0}, "name")
            pd.territory = frappe.db.get_single_value("Selling Settings", "territory") or ("India" if frappe.db.exists("Territory", "India") else frappe.db.get_value("Territory", {"is_group": 0}, "name"))
        else:
            pd.supplier_name = pname
            pd.supplier_type = "Company"
            pd.supplier_group = frappe.db.get_single_value("Buying Settings", "supplier_group") or frappe.db.get_value("Supplier Group", {"is_group": 0}, "name")
        if gst_fields:
            pd.gstin = gin
            pd.gst_category = gcat if gin else "Unregistered"
        if gin and pd.meta.has_field("pan"):
            pd.pan = gin[2:12]
        if fd.get("mobile") and pd.meta.has_field("mobile_no"):
            pd.mobile_no = fd.get("mobile")
        if fd.get("email") and pd.meta.has_field("email_id"):
            pd.email_id = fd.get("email")
        pd.flags.ignore_permissions = True
        pd.insert(ignore_permissions=True)
        party = pd.name
    elif act != "party_new":
        party = fd.get("party") or ""
        if not party or not frappe.db.exists(PDT, party):
            frappe.throw("Choose the " + PDT.lower() + " first.")

    # add the GSTIN (and its billing address) when given
    if act in ("party_new", "party_gstin") and (gin or (fd.get("address_line1") or "").strip()):
        line1 = (fd.get("address_line1") or "").strip()
        city = (fd.get("city") or "").strip()
        pin = (fd.get("pincode") or "").strip()
        if not line1 or not city:
            frappe.throw("Give the billing address (street and city) for the GSTIN.")
        st = GST_STATES.get(gin[:2], "") if gin else (fd.get("state") or comp_state)
        ad = frappe.get_doc({"doctype": "Address", "address_title": party, "address_type": "Billing", "address_line1": line1,
            "address_line2": (fd.get("address_line2") or "").strip(), "city": city, "state": st, "pincode": pin, "country": "India",
            "is_primary_address": 1, "is_shipping_address": 1, "links": [{"link_doctype": PDT, "link_name": party}]})
        if ad.meta.has_field("gstin"):
            ad.gstin = gin
            ad.gst_category = gcat if gin else "Unregistered"
        if ad.meta.has_field("gst_state"):
            ad.gst_state = st
        ad.flags.ignore_permissions = True
        ad.insert(ignore_permissions=True)
        if gst_fields and gin:
            frappe.db.set_value(PDT, party, {"gstin": gin, "gst_category": gcat})
        if PDT == "Customer":
            frappe.db.set_value("Customer", party, "customer_primary_address", ad.name)
        elif frappe.get_meta("Supplier").has_field("supplier_primary_address"):
            frappe.db.set_value("Supplier", party, "supplier_primary_address", ad.name)

    # what we know about this party's GST
    pg = frappe.db.get_value(PDT, party, ["gstin", "gst_category"], as_dict=1) if gst_fields else {}
    pg = pg or {}
    pst = ""
    # change address / e-mail / mobile (only when the user pressed Edit and Save)
    PCF = "customer_primary_contact" if PDT == "Customer" else "supplier_primary_contact"
    PAF = "customer_primary_address" if PDT == "Customer" else "supplier_primary_address"
    if act == "party_update":
        pmeta = frappe.get_meta(PDT)
        # name shown on bills and GSTIN (the record's ID stays the same)
        nm_new = (fd.get("party_name") or "").strip()
        nmc2 = "customer_name" if PDT == "Customer" else "supplier_name"
        if nm_new and nm_new != (frappe.db.get_value(PDT, party, nmc2) or ""):
            frappe.db.set_value(PDT, party, nmc2, nm_new)
        if fd.get("gstin") is not None and gst_fields:
            old_gin = (frappe.db.get_value(PDT, party, "gstin") or "").upper()
            if gin != old_gin:
                if gin:
                    dup2 = frappe.db.get_value(PDT, {"gstin": gin, "name": ["!=", party]}, "name")
                    if dup2:
                        frappe.throw(PDT + " " + dup2 + " already has GSTIN " + gin + ".")
                upd2 = {"gstin": gin, "gst_category": gcat if gin else "Unregistered"}
                if gin and pmeta.has_field("pan"):
                    upd2["pan"] = gin[2:12]
                frappe.db.set_value(PDT, party, upd2)
        aname = fd.get("address_name") or ""
        line1 = (fd.get("address_line1") or "").strip()
        city = (fd.get("city") or "").strip()
        if line1 or city or aname:
            if not line1 or not city:
                frappe.throw("Address line 1 and city are needed.")
            if aname and frappe.db.exists("Address", aname):
                ad = frappe.get_doc("Address", aname)
            else:
                ad = frappe.new_doc("Address")
                ad.address_title = party
                ad.address_type = "Billing"
                ad.country = "India"
                ad.is_primary_address = 1
                ad.append("links", {"link_doctype": PDT, "link_name": party})
            ad.address_line1 = line1
            ad.address_line2 = (fd.get("address_line2") or "").strip()
            ad.city = city
            if fd.get("gstin") is not None and ad.meta.has_field("gstin"):
                ad.gstin = gin
                ad.gst_category = gcat if gin else "Unregistered"

            ad.pincode = (fd.get("pincode") or "").strip()
            st = (fd.get("state") or "").strip()
            if st:
                ad.state = st
                if ad.meta.has_field("gst_state"):
                    ad.gst_state = st
            if not ad.state:
                ad.state = comp_state
            if fd.get("gstin") is not None and gin and GST_STATES.get(gin[:2]):
                ad.state = GST_STATES.get(gin[:2])
                if ad.meta.has_field("gst_state"):
                    ad.gst_state = ad.state
            ad.flags.ignore_permissions = True
            if ad.is_new():
                ad.insert(ignore_permissions=True)
            else:
                ad.save(ignore_permissions=True)
            if pmeta.has_field(PAF) and not frappe.db.get_value(PDT, party, PAF):
                frappe.db.set_value(PDT, party, PAF, ad.name)
        em = (fd.get("email") or "").strip()
        mob = (fd.get("mobile") or "").strip()
        cname = frappe.db.get_value(PDT, party, PCF) if pmeta.has_field(PCF) else None
        if not cname:
            cl = sql("""select c.name from `tabContact` c join `tabDynamic Link` dl on dl.parent = c.name and dl.parenttype = 'Contact'
                where dl.link_doctype = %s and dl.link_name = %s order by c.is_primary_contact desc, c.creation limit 1""", (PDT, party))
            cname = cl[0][0] if cl else None
        if em or mob or cname:
            if cname:
                ct = frappe.get_doc("Contact", cname)
            else:
                ct = frappe.new_doc("Contact")
                ct.first_name = party[:140]
                ct.is_primary_contact = 1
                ct.append("links", {"link_doctype": PDT, "link_name": party})
            found = False
            for r in ct.get("email_ids") or []:
                if r.is_primary:
                    r.email_id = em
                    found = True
            if em and not found:
                for r in ct.get("email_ids") or []:
                    r.is_primary = 0
                ct.append("email_ids", {"email_id": em, "is_primary": 1})
            found = False
            for r in ct.get("phone_nos") or []:
                if r.is_primary_mobile_no:
                    r.phone = mob
                    found = True
            if mob and not found:
                ct.append("phone_nos", {"phone": mob, "is_primary_mobile_no": 1})
            keep_e = []
            for r in ct.get("email_ids") or []:
                if (r.email_id or "").strip():
                    keep_e.append(r)
            ct.set("email_ids", keep_e)
            keep_p = []
            for r in ct.get("phone_nos") or []:
                if (r.phone or "").strip():
                    keep_p.append(r)
            ct.set("phone_nos", keep_p)
            ct.flags.ignore_permissions = True
            if ct.is_new():
                ct.insert(ignore_permissions=True)
            else:
                ct.save(ignore_permissions=True)
            if pmeta.has_field(PCF):
                frappe.db.set_value(PDT, party, PCF, ct.name)
            if pmeta.has_field("email_id"):
                frappe.db.set_value(PDT, party, "email_id", em)
            if pmeta.has_field("mobile_no"):
                frappe.db.set_value(PDT, party, "mobile_no", mob)

    adr = sql("""select a.name, ifnull(a.gstin, '') gstin, ifnull(a.gst_state, a.state) st, a.city, a.address_line1, ifnull(a.address_line2, '') address_line2,
        ifnull(a.pincode, '') pincode, ifnull(a.state, '') state from `tabAddress` a
        join `tabDynamic Link` dl on dl.parent = a.name and dl.parenttype = 'Address' where dl.link_doctype = %s and dl.link_name = %s
        and ifnull(a.disabled, 0) = 0 order by (a.name = ifnull((select """ + PAF + """ from `tab""" + PDT + """` where name = %s), '')) desc,
        (ifnull(a.gstin, '') = ''), a.is_primary_address desc limit 1""", (PDT, party, party), as_dict=1)
    if adr:
        pst = adr[0].st or ""
    if not pst and pg.get("gstin"):
        pst = GST_STATES.get(str(pg.get("gstin"))[:2], "")
    same = 1 if (not pst or not comp_state or pst.lower() == comp_state.lower()) else 0
    # pick the matching tax template: in-state (CGST + SGST) or out-of-state (IGST)
    want = "in" if same else "out"
    sugg = ""
    rcm_t = ""
    for t in frappe.get_all(TAX_DT, filters={"company": pco, "disabled": 0}, fields=["name", "tax_category"], order_by="name asc"):
        tag = " " + ((t.tax_category or "") + " " + t.name).lower().replace("-", " ") + " "
        if (" rcm " in tag or "reverse" in tag) and not rcm_t:
            if (want == "in" and ("in state" in tag or "intra" in tag)) or (want == "out" and ("out state" in tag or "inter state" in tag)):
                rcm_t = t.name
    p_rcm = 0
    if PDT == "Supplier" and frappe.get_meta("Supplier").has_field("is_reverse_charge_applicable"):
        p_rcm = frappe.utils.cint(frappe.db.get_value("Supplier", party, "is_reverse_charge_applicable"))
    for t in frappe.get_all(TAX_DT, filters={"company": pco, "disabled": 0}, fields=["name", "tax_category"], order_by="name asc"):
        tag = " " + ((t.tax_category or "") + " " + t.name).lower().replace("-", " ") + " "
        # never pick reverse charge, SEZ, export or nil templates by itself
        if " rcm " in tag or "reverse" in tag or " sez " in tag or "export" in tag or " nil " in tag or "exempt" in tag:
            continue
        if sugg:
            continue
        if want == "in" and ("in state" in tag or "intra" in tag):
            sugg = t.name
        if want == "out" and ("out state" in tag or "inter state" in tag or "out of state" in tag):
            sugg = t.name
    # e-mail and mobile: the party's own fields, else its primary contact
    pmail = ""
    pmob = ""
    pm2 = frappe.get_meta(PDT)
    if pm2.has_field("email_id"):
        pmail = frappe.db.get_value(PDT, party, "email_id") or ""
    if pm2.has_field("mobile_no"):
        pmob = frappe.db.get_value(PDT, party, "mobile_no") or ""
    if not pmail or not pmob:
        cn = frappe.db.get_value(PDT, party, PCF) if pm2.has_field(PCF) else None
        if not cn:
            cl = sql("""select c.name from `tabContact` c join `tabDynamic Link` dl on dl.parent = c.name and dl.parenttype = 'Contact'
                where dl.link_doctype = %s and dl.link_name = %s order by c.is_primary_contact desc, c.creation limit 1""", (PDT, party))
            cn = cl[0][0] if cl else None
        if cn:
            cv = frappe.db.get_value("Contact", cn, ["email_id", "mobile_no", "phone"], as_dict=1) or {}
            pmail = pmail or cv.get("email_id") or ""
            pmob = pmob or cv.get("mobile_no") or cv.get("phone") or ""
    a0 = adr[0] if adr else {}
    out = {"party": party, "party_name": frappe.db.get_value(PDT, party, "customer_name" if PDT == "Customer" else "supplier_name") or party,
        "gstin": pg.get("gstin") or "", "gst_category": pg.get("gst_category") or "", "state": pst,
        "company_state": comp_state, "same_state": same, "template": sugg, "address": (adr[0].address_line1 + ", " + (adr[0].city or "")) if adr else "",
        "addr": {"name": a0.get("name") or "", "address_line1": a0.get("address_line1") or "", "address_line2": a0.get("address_line2") or "",
            "city": a0.get("city") or "", "state": a0.get("state") or "", "pincode": a0.get("pincode") or "", "gstin": a0.get("gstin") or ""},
        "email": pmail, "mobile": pmob, "rcm": p_rcm, "rcm_template": rcm_t}
    if act == "party_new":
        out["created"] = 0 if PN_REUSED else 1
        out["reused"] = PN_REUSED
    done = True


UOM_FIRST = ["Square Foot", "Square Meter", "Nos", "Meter", "Running Meter", "Cubic Meter", "Kg", "Tonne", "Metric Ton", "Lump Sum", "Sq Feet", "Sqm"]
UOM_ALIAS = {"sqft": "Square Foot", "sq.ft": "Square Foot", "sq ft": "Square Foot", "sft": "Square Foot", "sq.ft.": "Square Foot",
    "sqm": "Square Meter", "sq.m": "Square Meter", "sq m": "Square Meter", "sq.mt": "Square Meter", "m2": "Square Meter",
    "cum": "Cubic Meter", "cu.m": "Cubic Meter", "m3": "Cubic Meter", "rmt": "Running Meter", "rm": "Running Meter", "r.m": "Running Meter",
    "mtr": "Meter", "m": "Meter", "no": "Nos", "nos.": "Nos", "no.": "Nos", "each": "Nos", "kgs": "Kg", "mt": "Metric Ton", "ton": "Tonne",
    "tons": "Tonne", "ls": "Lump Sum", "l.s": "Lump Sum", "lumpsum": "Lump Sum", "job": "Lump Sum"}

# one sales order per project: the project's sales order (draft or submitted), if any
SO_ONE_SQL = """select name, customer, ifnull(customer_name, customer) customer_name, status, docstatus, base_grand_total grand_total, transaction_date,
    """ + ("if(ifnull(sbi_ms_pending, '') = '', 0, 1)" if frappe.get_meta("Sales Order").has_field("sbi_ms_pending") else "0") + """ ms_pending
    from `tabSales Order` where docstatus < 2 and (project=%s or name in (select sales_order from `tabProject` where name=%s)) order by creation"""
if act == "project_so":
    if not project:
        frappe.throw("Pick a project.")
    out = {"orders": sql(SO_ONE_SQL, (project, project), as_dict=1)}
    done = True

if act == "order_setup":
    if not project:
        frappe.throw("Pick a project.")
    if KIND == "sales":
        out["existing"] = sql(SO_ONE_SQL, (project, project), as_dict=1)
    pr = frappe.db.get_value("Project", project, ["customer", "company", "sbi_contract_value"], as_dict=1) or {}
    pco = pr.get("company") or company
    out["company"] = pco
    if KIND == "purchase":
        out["parties"] = frappe.get_all("Supplier", filters={"disabled": 0}, pluck="name", order_by="name asc", limit_page_length=3000)
        out["default_party"] = ""
    else:
        out["parties"] = frappe.get_all("Customer", filters={"disabled": 0}, pluck="name", order_by="name asc", limit_page_length=3000)
        out["default_party"] = pr.get("customer") or ""
    out["items"] = sql("select name, item_name, ifnull(gst_hsn_code, '') hsn from `tabItem` where disabled=0 and is_stock_item=0 and " + ITEM_FLAG +
        "=1 order by (ifnull(gst_hsn_code, '')=''), item_name limit 400", as_dict=1)
    last = sql("select oi.item_code from `tab" + O_IT + "` oi join `tab" + O_DT + "` o on o.name = oi.parent where o.company=%s and o.docstatus=1 order by o.creation desc limit 1", pco)
    out["default_item"] = last[0][0] if last else ""
    out["templates"] = frappe.get_all(TAX_DT, filters={"company": pco, "disabled": 0}, pluck="name", order_by="name asc")
    lt = sql("select taxes_and_charges from `tab" + O_DT + "` where company=%s and docstatus=1 and ifnull(taxes_and_charges, '')!='' order by creation desc limit 1", pco)
    out["default_template"] = lt[0][0] if lt else ""
    allu = frappe.get_all("UOM", filters={"enabled": 1}, pluck="name", order_by="name asc", limit_page_length=1000)
    have = {}
    for u in allu:
        have[u.lower()] = u
    first = []
    for u in UOM_FIRST:
        if u.lower() in have:
            first.append(have[u.lower()])
    out["uoms"] = first
    more = []
    for u in allu:
        if u not in first:
            more.append(u)
    out["uoms_more"] = more
    out["stages"] = frappe.get_all("Project Stage", filters={"is_active": 1}, pluck="name", order_by="sequence asc")
    imports = []
    tcols = "subject, ifnull(task_weight, 0) w, exp_end_date d"
    if frappe.get_meta("Task").has_field("sbi_stage"):
        tcols = "coalesce(nullif(sbi_stage, ''), subject) subject, ifnull(task_weight, 0) w, exp_end_date d"
    tasks = sql("select " + tcols + """ from `tabTask` where project=%s and is_group=1
        and ifnull(parent_task, '')='' and status != 'Cancelled' order by exp_start_date, creation""", project, as_dict=1)
    if tasks:
        imports.append({"key": "tasks", "label": "Project stages", "items": [{"name": t.subject, "weight": frappe.utils.flt(t.w), "due_date": str(t.d or "")} for t in tasks]})
    boq = frappe.db.get_value("Project BOQ", {"project": project}, "name", order_by="creation desc")
    out["boq_lines"] = []
    if boq:
        bs = sql("""select stage, sum(ifnull(amount, 0)) amt from `tabProject BOQ Item` where parent=%s and ifnull(stage, '')!=''
            group by stage order by min(idx)""", boq, as_dict=1)
        if bs:
            btot = 0.0
            for b in bs:
                btot = btot + frappe.utils.flt(b.amt)
            # staff see the BOQ stages as % of the BOQ, not as amounts
            bitems = []
            for b in bs:
                bw = frappe.utils.flt(b.amt)
                if HIDE_AMT and btot:
                    bw = round(bw * 100.0 / btot, 2)
                bitems.append({"name": b.stage, "weight": bw, "due_date": ""})
            imports.append({"key": "boq", "label": "BOQ stages", "items": bitems})
        dcol = "coalesce(nullif(sbi_description, ''), activity)" if frappe.get_meta("Project BOQ Item").has_field("sbi_description") else "activity"
        slcol = "ifnull(sbi_sl_no, '')" if frappe.get_meta("Project BOQ Item").has_field("sbi_sl_no") else "''"
        for b in sql("select " + slcol + " sl, " + dcol + " description, ifnull(unit, '') unit, ifnull(qty, 0) qty, ifnull(rate, 0) rate, ifnull(stage, '') stage from `tabProject BOQ Item` where parent=%s order by idx", boq, as_dict=1):
            un = (b.unit or "").strip().lower()
            uom = have.get(un) or UOM_ALIAS.get(un) or "Nos"
            if uom.lower() not in have:
                uom = "Nos"
            out["boq_lines"].append({"sl": b.sl, "description": b.description or "", "qty": frappe.utils.flt(b.qty), "uom": uom, "rate": frappe.utils.flt(b.rate), "stage": b.stage})
    # saved milestone sets first (all of them), then the latest other payment terms templates
    HAS_SET = frappe.get_meta("Payment Terms Template").has_field("sbi_ms_set")
    tpls = []
    if HAS_SET:
        for tp in frappe.get_all("Payment Terms Template", filters={"sbi_ms_set": 1}, pluck="name", order_by="template_name asc", limit_page_length=100):
            tpls.append([tp, 1])
    for tp in frappe.get_all("Payment Terms Template", filters={"sbi_ms_set": 0} if HAS_SET else {}, pluck="name", order_by="modified desc", limit_page_length=6):
        tpls.append([tp, 0])
    for tpp in tpls:
        tp = tpp[0]
        terms = sql("""select ifnull(pt.sbi_stage, '') stage, ptd.payment_term, ptd.invoice_portion w, ifnull(ptd.credit_days, 0) days
            from `tabPayment Terms Template Detail` ptd left join `tabPayment Term` pt on pt.name = ptd.payment_term
            where ptd.parent=%s and ifnull(ptd.payment_term, '')!=%s order by ptd.idx""", (tp, NON_MS_TERM), as_dict=1)
        if terms:
            titems = []
            for t in terms:
                titems.append({"name": t.stage or t.payment_term, "weight": frappe.utils.flt(t.w), "due_date": "", "days": frappe.utils.cint(t.days) if tpp[1] else 0})
            imports.append({"key": "tpl:" + tp, "label": tp, "saved": tpp[1], "items": titems})
    out["imports"] = imports
    done = True

if act == "order_create":
    if not project:
        frappe.throw("Pick a project.")
    if KIND == "sales":
        so_have = sql(SO_ONE_SQL, (project, project), as_dict=1)
        if so_have:
            frappe.throw("This project already has sales order " + so_have[0].name + ". A project has one sales order – open it instead.")
    pr = frappe.db.get_value("Project", project, ["customer", "company", "sales_order", "project_name"], as_dict=1) or {}
    pco = pr.get("company") or company
    party = fd.get("party") or ""
    item = fd.get("item") or ""
    tmpl = fd.get("template") or ""
    today = frappe.utils.nowdate()
    if not party or not frappe.db.exists("Supplier" if KIND == "purchase" else "Customer", party):
        frappe.throw("Choose the " + ("supplier." if KIND == "purchase" else "customer."))
    if not item or not frappe.db.exists("Item", item):
        frappe.throw("Choose the item (for HSN / GST).")
    lines = []
    ms_net = 0.0
    non_net = 0.0
    for r in json.loads(fd.get("lines") or "[]"):
        desc = (r.get("description") or "").strip()
        qty = frappe.utils.flt(r.get("qty"))
        rate = frappe.utils.flt(r.get("rate"))
        if not desc and not qty and not rate:
            continue
        if not desc:
            frappe.throw("Every line needs a description.")
        if qty <= 0:
            frappe.throw("Line " + desc[:40] + ": area / quantity must be more than 0.")
        if rate < 0:
            frappe.throw("Line " + desc[:40] + ": cost per unit cannot be negative.")
        uom = r.get("uom") or "Nos"
        if not frappe.db.exists("UOM", uom):
            frappe.throw("Unit " + uom + " does not exist.")
        ms = 0 if (r.get("ms") is not None and str(r.get("ms")) in ("0", "No", "no", "false", "False")) else 1
        if KIND == "purchase":
            ms = 0  # purchase orders have no milestones: billed by invoice from the order
        if ms:
            ms_net = ms_net + qty * rate
        else:
            non_net = non_net + qty * rate
        lines.append({"sl": str(r.get("sl") or "")[:20], "description": desc, "qty": qty, "uom": uom, "rate": rate, "ms": ms,
            "title": (r.get("title") or frappe.utils.strip_html(desc) or desc)[:140]})
    if not lines:
        frappe.throw("Add at least one line.")
    if ms_net + non_net <= 0:
        frappe.throw("The order total is 0. Fill the cost per unit.")
    ms = []
    bmode = fd.get("ms_mode") == "bld" and KIND == "sales"
    if ms_net > 0 and bmode:
        # milestones by building: each building has its own budget (they add up to the MS work) and its own stages (% of that building)
        blds = {}
        border = []
        for r in json.loads(fd.get("rows") or "[]"):
            bn = (r.get("building") or "").strip()[:60]
            nm = (r.get("name") or "").strip()
            pc = frappe.utils.flt(r.get("percent"))
            if not bn:
                frappe.throw("Every building needs a name.")
            if bn not in blds:
                blds[bn] = {"budget": frappe.utils.flt(r.get("budget")), "stages": []}
                border.append(bn)
            if not nm and not pc:
                continue
            if not nm:
                frappe.throw(bn + ": every stage needs a name.")
            if pc <= 0:
                frappe.throw(bn + " - " + nm + ": the % must be more than 0.")
            for x in blds[bn]["stages"]:
                if x["name"].lower() == nm[:100].lower():
                    frappe.throw(bn + ": stage " + nm + " is used twice. Give each stage of a building its own name.")
            dd = str(r.get("due_date") or frappe.utils.add_days(today, len(blds[bn]["stages"])))
            if dd < today:
                dd = today
            blds[bn]["stages"].append({"name": nm[:100], "pct": pc, "due_date": dd, "desc": (r.get("description") or "").strip()[:240]})
        if not border:
            frappe.throw("Add at least one building with its stages.")
        btot = 0.0
        for bn in border:
            b = blds[bn]
            if b["budget"] <= 0:
                frappe.throw(bn + ": give the building's budget.")
            if not b["stages"]:
                frappe.throw(bn + ": add at least one stage.")
            sp = 0.0
            for st in b["stages"]:
                sp = sp + st["pct"]
            if abs(sp - 100) > 0.01:
                frappe.throw(bn + ": the stages add up to " + str(round(sp, 2)) + "%. They must add up to 100% of the building's budget.")
            btot = btot + b["budget"]
        if abs(btot - ms_net) > 1:
            frappe.throw("The building budgets add up to " + frappe.utils.fmt_money(btot) + " but the MS work is " + frappe.utils.fmt_money(ms_net) +
                ". They must be equal.")
        for bn in border:
            b = blds[bn]
            for st in b["stages"]:
                ms.append({"name": st["name"], "percent": b["budget"] * st["pct"] / ms_net, "due_date": st["due_date"], "building": bn,
                    "bpct": st["pct"], "desc": st["desc"], "budget": b["budget"]})
    if ms_net > 0 and not bmode:
        tot = 0.0
        for r in json.loads(fd.get("rows") or "[]"):
            nm = (r.get("name") or "").strip()
            pc = frappe.utils.flt(r.get("percent"))
            if not nm and not pc:
                continue
            if not nm:
                frappe.throw("Every milestone needs a name.")
            if pc <= 0:
                frappe.throw("Milestone " + nm + " needs a % more than 0.")
            dd = str(r.get("due_date") or frappe.utils.add_days(today, len(ms)))
            if dd < today:
                dd = today
            for x in ms:
                if x["name"].lower() == nm[:120].lower():
                    frappe.throw("Milestone name " + nm + " is used twice. Give each milestone its own name.")
            ms.append({"name": nm[:120], "percent": pc, "due_date": dd})
            tot = tot + pc
        if not ms:
            frappe.throw("The MS lines need milestones. Add at least one milestone.")
        if abs(tot - 100) > 0.01:
            frappe.throw("The milestones add up to " + str(round(tot, 2)) + "%. They must add up to 100% of the MS work.")
    # ERPNext does not allow two milestones with the same bill-on date: move a repeated date one day later
    used_dd = {}
    for m in ms:
        while m["due_date"] in used_dd:
            m["due_date"] = str(frappe.utils.add_days(m["due_date"], 1))
        used_dd[m["due_date"]] = 1
    last_due = today
    for m in ms:
        if m["due_date"] > last_due:
            last_due = m["due_date"]
    if last_due == today:
        last_due = frappe.utils.add_days(today, 30)
    o = frappe.get_doc({"doctype": O_DT, "company": pco, PARTY: party, "project": project, "transaction_date": today, DATE_F: last_due})
    if KIND == "sales":
        o.order_type = "Sales"
    if KIND == "purchase" and frappe.utils.cint(fd.get("rcm")):
        # reverse charge: we pay the GST to the government; the supplier is paid without GST
        if not tmpl or ("rcm" not in tmpl.lower() and "reverse" not in tmpl.lower()):
            frappe.throw("Reverse charge is ticked: choose an RCM GST template (Input GST RCM In-state / Out-state).")
        if frappe.get_meta(O_DT).has_field("is_reverse_charge"):
            o.is_reverse_charge = 1
        if frappe.utils.cint(fd.get("rcm_always")) and frappe.get_meta("Supplier").has_field("is_reverse_charge_applicable"):
            frappe.db.set_value("Supplier", party, "is_reverse_charge_applicable", 1)
    for ln in lines:
        o.append("items", {"item_code": item, "item_name": ln["title"], "description": ln["description"], "qty": ln["qty"],
            "uom": ln["uom"], "conversion_factor": 1, "rate": ln["rate"], "sbi_sl_no": ln["sl"], "sbi_ms": ln["ms"], DATE_F: last_due, "project": project})
    if tmpl and frappe.db.exists(TAX_DT, tmpl):
        o.taxes_and_charges = tmpl
        for t in sql("select * from `tab" + TAX_CH + "` where parent=%s and parenttype=%s order by idx", (tmpl, TAX_DT), as_dict=1):
            row = {}
            for k in ("category", "add_deduct_tax", "charge_type", "account_head", "description", "rate", "cost_center", "included_in_print_rate", "row_id"):
                if k in t:
                    row[k] = t[k]
            o.append("taxes", row)
    if ms:
        share = ms_net / (ms_net + non_net)
        tdet = []
        used = 0.0
        n = len(ms)
        for i in range(n):
            m = ms[i]
            pc = m["percent"]
            if i == n - 1 and non_net <= 0:
                portion = round(100 - used, 2)
            else:
                portion = round(pc * share, 2)
            used = used + portion
            pct = str(int(pc)) if pc == int(pc) else str(round(pc, 2))
            term = m["name"] + " " + pct + "%"
            mdesc = pct + "% of milestone work - " + m["name"]
            if m.get("building"):
                bp = m["bpct"]
                bps = str(int(bp)) if bp == int(bp) else str(round(bp, 2))
                term = (m["building"] + " - " + m["name"])[:125] + " " + bps + "%"
                mdesc = m["building"] + " - " + m["name"] + " (" + bps + "% of the building)" + ((" - " + m["desc"]) if m.get("desc") else "")
            if not frappe.db.exists("Project Stage", m["name"]):
                top = frappe.db.sql("select max(ifnull(sequence, 0)) from `tabProject Stage`")[0][0] or 0
                frappe.get_doc({"doctype": "Project Stage", "stage_name": m["name"], "is_active": 1, "sequence": int(top) + 1}).insert(ignore_permissions=True)
            if not frappe.db.exists("Payment Term", term):
                frappe.get_doc({"doctype": "Payment Term", "payment_term_name": term, "invoice_portion": min(pc, 100),
                    "due_date_based_on": "Day(s) after invoice date", "credit_days": 0,
                    "description": mdesc[:140], "sbi_stage": m["name"]}).insert(ignore_permissions=True)
            elif not frappe.db.get_value("Payment Term", term, "sbi_stage"):
                frappe.db.set_value("Payment Term", term, "sbi_stage", m["name"])
            days = frappe.utils.date_diff(m["due_date"], today)
            tdet.append({"payment_term": term, "invoice_portion": portion, "due_date_based_on": "Day(s) after invoice date",
                "credit_days": days if days > 0 else 0, "description": mdesc})
            psrow = {"payment_term": term, "due_date": m["due_date"], "invoice_portion": portion,
                "description": mdesc, "sbi_stage": m["name"], "sbi_ms_percent": pc}
            if m.get("building") and frappe.get_meta("Payment Schedule").has_field("sbi_building"):
                psrow["sbi_building"] = m["building"]
                psrow["sbi_building_percent"] = m["bpct"]
                psrow["sbi_building_budget"] = m["budget"]
            o.append("payment_schedule", psrow)
        if non_net > 0:
            rest = round(100 - used, 2)
            if not frappe.db.exists("Payment Term", NON_MS_TERM):
                frappe.get_doc({"doctype": "Payment Term", "payment_term_name": NON_MS_TERM, "invoice_portion": 0,
                    "due_date_based_on": "Day(s) after invoice date", "credit_days": 0,
                    "description": "Lines not in any milestone (MS = No), billed separately"}).insert(ignore_permissions=True)
            tdet.append({"payment_term": NON_MS_TERM, "invoice_portion": rest, "due_date_based_on": "Day(s) after invoice date",
                "credit_days": frappe.utils.date_diff(last_due, today), "description": "Non-milestone lines, billed separately"})
            o.append("payment_schedule", {"payment_term": NON_MS_TERM, "due_date": last_due, "invoice_portion": rest,
                "description": "Non-milestone lines, billed separately"})
        pname = pr.get("project_name") or project
        base = pname[:100] + (" - PO milestones" if KIND == "purchase" else " - milestones")
        tname = base
        k = 2
        while frappe.db.exists("Payment Terms Template", tname) and k < 80:
            tname = base + " " + str(k)
            k = k + 1
        frappe.get_doc({"doctype": "Payment Terms Template", "template_name": tname, "terms": tdet}).insert(ignore_permissions=True)
        o.payment_terms_template = tname
    if KIND == "sales":
        # customer's purchase order number and date (its files are attached after the order is made)
        if (fd.get("po_no") or "").strip():
            o.po_no = (fd.get("po_no") or "").strip()[:140]
        if fd.get("po_date"):
            o.po_date = fd.get("po_date")
    if KIND == "sales" and fd.get("ms_pending") and frappe.get_meta(O_DT).has_field("sbi_ms_pending"):
        o.sbi_ms_pending = fd.get("ms_pending")
    insert_free_name(o)
    out = {"name": o.name, "doctype": O_DT, "grand_total": o.grand_total, "lines": len(lines), "milestones": len(ms)}
    if KIND == "sales" and not pr.get("sales_order"):
        frappe.db.set_value("Project", project, "sales_order", o.name)
    done = True

def ms_link_rows(inv_dt, inv_name, row, stage, mark_billed):
    """Tie an invoice to one milestone row of its order (and mark the row billed when the invoice is submitted)."""
    vals = {"sbi_source_payment_terms": json.dumps([row])}
    if stage and not frappe.db.get_value(inv_dt, inv_name, "sbi_stage"):
        vals["sbi_stage"] = str(stage)[:140]
    frappe.db.set_value(inv_dt, inv_name, vals, update_modified=False)
    if mark_billed:
        net = frappe.utils.flt(frappe.db.get_value(inv_dt, inv_name, "base_net_total"))
        sched = frappe.utils.flt(frappe.db.get_value("Payment Schedule", row, "payment_amount"))
        frappe.db.set_value("Payment Schedule", row, {"sbi_billed": 1, "sbi_sales_invoice": inv_name, "sbi_billed_amount": net,
            "sbi_billed_date": frappe.db.get_value(inv_dt, inv_name, "posting_date"),
            "sbi_status": "Partially Billed" if (sched and net + 1 < sched) else "Fully Billed"}, update_modified=False)

if act == "ms_link":
    oname = fd.get("order") or ""
    row = fd.get("row") or ""
    iname = fd.get("invoice") or ""
    if not frappe.db.exists(O_DT, oname) or not frappe.db.exists(INV_DT, iname):
        frappe.throw("Order or invoice not found.")
    if frappe.db.get_value("Payment Schedule", row, "parent") != oname:
        frappe.throw("That milestone is not on " + oname + ".")
    ITEM_ORDER_F = "sales_order" if KIND == "sales" else "purchase_order"
    if not sql("select name from `tab" + INV_DT + " Item` where parent=%s and " + ITEM_ORDER_F + "=%s limit 1", (iname, oname)):
        frappe.throw(iname + " is not made from " + oname + ".")
    taken = sql("select name from `tab" + INV_DT + "` where docstatus < 2 and name != %s and sbi_source_payment_terms like %s", (iname, "%" + row + "%"))
    if taken:
        frappe.throw("That milestone is already billed by " + taken[0][0] + ".")
    ids = frappe.db.get_value(INV_DT, iname, "docstatus")
    ms_link_rows(INV_DT, iname, row, frappe.db.get_value("Payment Schedule", row, "sbi_stage") or frappe.db.get_value("Payment Schedule", row, "payment_term"),
        KIND == "sales" and ids == 1)
    out = {"ok": 1}
    done = True

# ================================================================== edit the milestones of an existing order (one list, or stages by building)
if act in ("ms_get", "ms_save"):
    oname = fd.get("order") or ""
    if not oname or not frappe.db.exists(O_DT, oname):
        frappe.throw("Order not found.")
    so = frappe.get_doc(O_DT, oname)
    if so.docstatus == 2:
        frappe.throw(oname + " is cancelled.")
    if not so.has_permission("write") and not so.has_permission("submit") and not ok:
        frappe.throw("You cannot change " + oname + ".")
    has_b = frappe.get_meta("Payment Schedule").has_field("sbi_building")
    has_pend = frappe.get_meta(O_DT).has_field("sbi_ms_pending")
    e_msn = 0.0
    e_non = 0.0
    for it in so.items:
        if it.get("sbi_ms") is None or frappe.utils.cint(it.get("sbi_ms")) == 1:
            e_msn = e_msn + frappe.utils.flt(it.amount)
        else:
            e_non = e_non + frappe.utils.flt(it.amount)
    e_share = e_msn / (e_msn + e_non) if (e_msn + e_non) else 1
    # rows that already have a bill (submitted or draft) are kept as they are
    e_billed = {}
    if frappe.get_meta(INV_DT).has_field("sbi_source_payment_terms"):
        for x in sql("select name, docstatus, ifnull(sbi_source_payment_terms, '') terms from `tab" + INV_DT + "` where " + SRC + "=%s and docstatus < 2", oname, as_dict=1):
            for ps in so.payment_schedule:
                if ps.name in x.terms:
                    e_billed[ps.name] = x.name + ("" if x.docstatus == 1 else " (draft)")
    for ps in so.payment_schedule:
        if frappe.utils.cint(ps.get("sbi_billed")) and ps.name not in e_billed:
            e_billed[ps.name] = ps.get("sbi_sales_invoice") or "billed"

if act == "ms_get":
    rows = []
    for ps in so.payment_schedule:
        if ps.payment_term == NON_MS_TERM:
            continue
        pct = frappe.utils.flt(ps.get("sbi_ms_percent")) or (frappe.utils.flt(ps.invoice_portion) / e_share if e_share else frappe.utils.flt(ps.invoice_portion))
        desc = ps.description or ""
        rows.append({"row": ps.name, "idx": ps.idx, "name": ps.get("sbi_stage") or ps.payment_term or desc, "pct": round(pct, 4),
            "building": ps.get("sbi_building") if has_b else "", "bpct": frappe.utils.flt(ps.get("sbi_building_percent")) if has_b else 0,
            "budget": frappe.utils.flt(ps.get("sbi_building_budget")) if has_b else 0, "due_date": str(ps.due_date or ""),
            "description": desc, "billed": e_billed.get(ps.name, "")})
    out = {"order": oname, "docstatus": so.docstatus, "party": so.get(PARTY), "ms_net": e_msn, "non_net": e_non, "rows": rows,
        "pending": json.loads(so.get("sbi_ms_pending") or "null") if has_pend else None,
        "has_building": 1 if has_b else 0, "stages": frappe.get_all("Project Stage", pluck="name", order_by="sequence asc", limit_page_length=300)}
    done = True

if act == "ms_save" and fd.get("pending"):
    # not finished yet: keep what was typed, change nothing on the order
    if not has_pend:
        frappe.throw("Run the Lite ERP update once more (pending milestones field is not set up).")
    pend = fd.get("pending")
    if pend == "clear":
        frappe.db.set_value(O_DT, oname, "sbi_ms_pending", "", update_modified=False)
    else:
        json.loads(pend)
        frappe.db.set_value(O_DT, oname, "sbi_ms_pending", pend, update_modified=False)
    out = {"ok": 1, "pending": 0 if pend == "clear" else 1}
    done = True

if act == "ms_save" and not fd.get("pending"):
    mode = fd.get("mode") or "list"
    if mode == "bld" and not has_b:
        frappe.throw("Run the Lite ERP update once more (building fields are not set up).")
    if e_msn <= 0:
        frappe.throw(oname + " has no MS lines, so it has no milestones.")
    want = json.loads(fd.get("rows") or "[]")
    new = []
    bseen = {}
    border = []
    for r in want:
        nm = (r.get("name") or "").strip()[:100]
        pc = frappe.utils.flt(r.get("percent"))
        if not nm:
            frappe.throw("Every stage needs a name.")
        if pc <= 0:
            frappe.throw(nm + ": the % must be more than 0.")
        bn = ""
        if mode == "bld":
            bn = (r.get("building") or "").strip()[:60]
            if not bn:
                frappe.throw("Every building needs a name.")
            if bn not in bseen:
                bseen[bn] = {"budget": frappe.utils.flt(r.get("budget")), "sum": 0.0, "names": {}}
                border.append(bn)
            if bseen[bn]["budget"] <= 0:
                frappe.throw(bn + ": give the building's budget.")
            if nm.lower() in bseen[bn]["names"]:
                frappe.throw(bn + ": stage " + nm + " is used twice.")
            bseen[bn]["names"][nm.lower()] = 1
            bseen[bn]["sum"] = bseen[bn]["sum"] + pc
            mp = bseen[bn]["budget"] * pc / e_msn
        else:
            mp = pc
        dd = ""
        new.append({"row": r.get("row") or "", "name": nm, "building": bn, "bpct": pc if bn else 0, "budget": bseen[bn]["budget"] if bn else 0,
            "mp": mp, "due_date": dd, "desc": (r.get("description") or "").strip()[:240]})
    if not new:
        frappe.throw("Add at least one stage.")
    if mode == "bld":
        btot = 0.0
        for bn in border:
            if abs(bseen[bn]["sum"] - 100) > 0.01:
                frappe.throw(bn + ": the stages add up to " + str(round(bseen[bn]["sum"], 2)) + "%. They must make 100% of the building.")
            btot = btot + bseen[bn]["budget"]
        if abs(btot - e_msn) > 1:
            frappe.throw("The building budgets add up to " + frappe.utils.fmt_money(btot) + " but the MS work is " + frappe.utils.fmt_money(e_msn) + ". They must be equal.")
    else:
        stot = 0.0
        for m in new:
            stot = stot + m["mp"]
        if abs(stot - 100) > 0.01:
            frappe.throw("The milestones add up to " + str(round(stot, 2)) + "%. They must make 100% of the MS work.")
    # billed rows must stay, with the same share of the work
    keep_rows = {}
    for m in new:
        if m["row"]:
            keep_rows[m["row"]] = m
    for ps in so.payment_schedule:
        if ps.name in e_billed:
            m = keep_rows.get(ps.name)
            if not m:
                frappe.throw("Stage " + (ps.get("sbi_stage") or ps.payment_term) + " is already billed (" + e_billed[ps.name] + ") and cannot be removed.")
            old = frappe.utils.flt(ps.get("sbi_ms_percent")) or (frappe.utils.flt(ps.invoice_portion) / e_share if e_share else 0)
            if abs(old - m["mp"]) > 0.02:
                frappe.throw("Stage " + m["name"] + " is already billed (" + e_billed[ps.name] + "): its share of the work cannot change.")
    # one bill-on date per stage (ERPNext needs them different)
    used = {}
    for m in new:
        if m["row"] in e_billed:
            m["due_date"] = str(frappe.db.get_value("Payment Schedule", m["row"], "due_date") or "")
            used[m["due_date"]] = 1
    nxt = str(so.transaction_date)
    for m in new:
        if m["due_date"]:
            continue
        m["due_date"] = nxt
        while m["due_date"] in used:
            m["due_date"] = str(frappe.utils.add_days(m["due_date"], 1))
        used[m["due_date"]] = 1
        nxt = str(frappe.utils.add_days(m["due_date"], 1))
    nonrow = None
    for ps in so.payment_schedule:
        if ps.payment_term == NON_MS_TERM:
            nonrow = ps
    non_portion = frappe.utils.flt(nonrow.invoice_portion) if nonrow else 0.0
    net = frappe.utils.flt(so.net_total)
    oldmap = {}
    for ps in so.payment_schedule:
        oldmap[ps.name] = ps
    rows_out = []
    run = 0.0
    arun = round(net * non_portion / 100.0, 2) if nonrow else 0.0
    for i in range(len(new)):
        m = new[i]
        portion = round(m["mp"] * e_share, 4) if i < len(new) - 1 else round(100 - non_portion - run, 4)
        run = run + portion
        pcs = m["bpct"] if m["building"] else m["mp"]
        pct = str(int(pcs)) if pcs == int(pcs) else str(round(pcs, 2))
        if m["building"]:
            term = (m["building"] + " - " + m["name"])[:125] + " " + pct + "%"
            mdesc = m["building"] + " - " + m["name"] + " (" + pct + "% of the building)" + ((" - " + m["desc"]) if m["desc"] else "")
        else:
            term = m["name"][:125] + " " + pct + "%"
            mdesc = pct + "% of milestone work - " + m["name"] + ((" - " + m["desc"]) if m["desc"] else "")
        if not frappe.db.exists("Project Stage", m["name"]):
            top = frappe.db.sql("select max(ifnull(sequence, 0)) from `tabProject Stage`")[0][0] or 0
            frappe.get_doc({"doctype": "Project Stage", "stage_name": m["name"], "is_active": 1, "sequence": int(top) + 1}).insert(ignore_permissions=True)
        old = oldmap.get(m["row"])
        if old and old.name in e_billed:
            term = old.payment_term
        if not frappe.db.exists("Payment Term", term):
            frappe.get_doc({"doctype": "Payment Term", "payment_term_name": term, "invoice_portion": min(frappe.utils.flt(pcs), 100),
                "due_date_based_on": "Day(s) after invoice date", "credit_days": 0, "description": mdesc[:140], "sbi_stage": m["name"]}).insert(ignore_permissions=True)
        amt = round(net * m["mp"] * e_share / 100.0, 2) if i < len(new) - 1 else round(net - arun, 2)
        arun = arun + amt
        vals = {"payment_term": term, "due_date": m["due_date"], "invoice_portion": portion, "description": mdesc, "sbi_stage": m["name"],
            "sbi_ms_percent": m["mp"], "payment_amount": amt, "base_payment_amount": amt}
        if has_b:
            vals["sbi_building"] = m["building"]
            vals["sbi_building_percent"] = m["bpct"]
            vals["sbi_building_budget"] = m["budget"]
        if old:
            paid = frappe.utils.flt(old.get("paid_amount"))
            vals["outstanding"] = amt - paid
            for k in vals:
                old.set(k, vals[k])
            rows_out.append(old)
        else:
            vals["outstanding"] = amt
            vals["doctype"] = "Payment Schedule"
            rows_out.append(vals)
    if nonrow:
        rows_out.append(nonrow)
    so.set("payment_schedule", [])
    for rr in rows_out:
        so.append("payment_schedule", rr)
    for i in range(len(so.payment_schedule)):
        so.payment_schedule[i].idx = i + 1
    last = so.transaction_date
    for rr in so.payment_schedule:
        if str(rr.due_date) > str(last):
            last = rr.due_date
    if so.docstatus == 1:
        so.flags.ignore_validate_update_after_submit = True
    if has_pend:
        so.sbi_ms_pending = ""
    so.flags.ignore_permissions = True
    so.save(ignore_permissions=True)
    out = {"ok": 1, "rows": len(new)}
    done = True

if act == "orders":
    if not project:
        frappe.throw("Pick a project.")
    extra = " or name in (select sales_order from `tabProject` where name=%(p)s)" if KIND == "sales" else ""
    olist = sql("select name, " + PARTY + " party, transaction_date, base_grand_total grand_total, base_net_total net, per_billed, status, docstatus from `tab" + O_DT +
        "` where docstatus < 2 and (project=%(p)s" + extra + ") order by creation", pf, as_dict=1)
    has_ms = frappe.get_meta(O_IT).has_field("sbi_ms")
    has_pct = frappe.get_meta("Payment Schedule").has_field("sbi_ms_percent")
    for o in olist:
        o["lines"] = sql("select name, idx, " + ("ifnull(sbi_sl_no, '')" if has_ms else "''") + " sl, description, qty, uom, rate, amount, ifnull(billed_amt, 0) billed, " +
            ("ifnull(sbi_ms, 1)" if has_ms else "1") + " ms from `tab" + O_IT + "` where parent=%s order by idx", o.name, as_dict=1)
        msn = 0.0
        non = 0.0
        for ln in o["lines"]:
            ln["description"] = frappe.utils.strip_html(ln.description or "")[:300]
            if ln.ms is None or frappe.utils.cint(ln.ms) == 1:
                msn = msn + frappe.utils.flt(ln.amount)
            else:
                non = non + frappe.utils.flt(ln.amount)
        o["ms_net"] = msn
        o["non_net"] = non
        o["ms_pending"] = 1 if (KIND == "sales" and frappe.get_meta(O_DT).has_field("sbi_ms_pending") and frappe.db.get_value(O_DT, o.name, "sbi_ms_pending")) else 0
        share = msn / (msn + non) if (msn + non) else 1
        invs = sql("select name, docstatus, ifnull(sbi_source_payment_terms, '') terms, ifnull(sbi_stage, '') stage, base_grand_total grand_total from `tab" + INV_DT +
            "` where " + SRC + "=%s and docstatus < 2 order by creation", o.name, as_dict=1) if frappe.get_meta(INV_DT).has_field(SRC) else []
        nmi = []
        for x in invs:
            if x.stage == NON_MS_TERM:
                nmi.append(x)
        o["nonms_invoices"] = nmi
        o["terms"] = sql("select name row_name, idx, ifnull(payment_term, '') payment_term, ifnull(sbi_stage, '') stage, due_date, invoice_portion, " +
            ("ifnull(sbi_ms_percent, 0)" if has_pct else "0") + " ms_pct, payment_amount, ifnull(sbi_sales_invoice, '') sales_invoice, ifnull(sbi_received_amount, 0) received, ifnull(description, '') description" +
            (", ifnull(sbi_building, '') building, ifnull(sbi_building_percent, 0) building_pct, ifnull(sbi_building_budget, 0) building_budget" if frappe.get_meta("Payment Schedule").has_field("sbi_building") else ", '' building, 0 building_pct, 0 building_budget") +
            " from `tabPayment Schedule` where parenttype=%s and parent=%s order by idx",
            (O_DT, o.name), as_dict=1)
        for t in o["terms"]:
            t["non_ms"] = 1 if t.payment_term == NON_MS_TERM else 0
            pct = frappe.utils.flt(t.ms_pct)
            if not pct:
                pct = frappe.utils.flt(t.invoice_portion) / share if share else frappe.utils.flt(t.invoice_portion)
            t["pct"] = round(pct, 2)
            t["amount"] = msn * pct / 100.0 if msn else frappe.utils.flt(o.net) * pct / 100.0
            t["invoice"] = ""
            t["draft_invoice"] = ""
            for x in invs:
                if t.row_name and t.row_name in x.terms:
                    if x.docstatus == 1:
                        t["invoice"] = x.name
                    else:
                        t["draft_invoice"] = x.name
            if not t["invoice"] and t.sales_invoice and KIND == "sales":
                t["invoice"] = t.sales_invoice
        # invoices of this order made without a milestone (e.g. from the order's Create → Invoice):
        # one whose amount equals an open milestone is that milestone's bill – link it; others are listed to link by hand
        ITEM_ORDER_F = "sales_order" if KIND == "sales" else "purchase_order"
        loose = sql("select name, docstatus, base_net_total net, posting_date, ifnull(sbi_source_payment_terms, '') terms, ifnull(sbi_stage, '') stage from `tab" + INV_DT +
            "` where docstatus < 2 and name in (select parent from `tab" + INV_DT + " Item` where " + ITEM_ORDER_F + "=%s) order by creation", o.name, as_dict=1)
        o["unlinked"] = []
        for x in loose:
            if (x.terms and x.terms != "[]") or x.stage == NON_MS_TERM:
                continue
            hit = None
            for t in o["terms"]:
                if t["non_ms"] or t["invoice"] or t["draft_invoice"] or hit:
                    continue
                if abs(frappe.utils.flt(t["amount"]) - frappe.utils.flt(x.net)) <= max(1.0, frappe.utils.flt(t["amount"]) * 0.001):
                    hit = t
            if hit:
                ms_link_rows(INV_DT, x.name, hit.row_name, hit.stage or hit.payment_term or hit.description, KIND == "sales" and x.docstatus == 1)
                if x.docstatus == 1:
                    hit["invoice"] = x.name
                else:
                    hit["draft_invoice"] = x.name
            else:
                o["unlinked"].append({"name": x.name, "docstatus": x.docstatus, "net": x.net, "posting_date": x.posting_date})
        nb = 0
        nt = 0
        for t in o["terms"]:
            if not t["non_ms"]:
                nt = nt + 1
                if t["invoice"]:
                    nb = nb + 1
        o["ms_count"] = nt
        o["ms_billed"] = nb
    for o in olist:
        o["doc_count"] = frappe.db.count("File", {"attached_to_doctype": O_DT, "attached_to_name": o.name, "is_folder": 0})
    out["orders"] = olist
    pcol = "customer" if KIND == "sales" else "supplier"
    out["invoices"] = sql("select name, posting_date, " + pcol + " party, ifnull(sbi_stage, '') stage, base_grand_total grand_total, outstanding_amount, status, docstatus from `tab" + INV_DT +
        "` where project=%(p)s and docstatus < 2 order by posting_date desc, creation desc limit 25", pf, as_dict=1)
    done = True

if act == "ms_bill":
    # one invoice for one milestone, or for several milestones of the same order picked together.
    # A stage of a building is billed on that building's line of the order only, with the building, stage and description shown.
    oname = fd.get("order") or ""
    want_rows = json.loads(fd.get("rows") or "[]") or ([fd.get("row")] if fd.get("row") else [])
    redo = fd.get("redo") or ""
    if redo:
        # make a draft bill again with the current layout: same milestones as it has now
        want_rows = json.loads(frappe.db.get_value(INV_DT, redo, "sbi_source_payment_terms") or "[]") or want_rows
    o = frappe.get_doc(O_DT, oname)
    if o.docstatus != 1:
        frappe.throw(O_DT + " " + oname + " is not submitted yet. Open it and click Submit first.")
    if not want_rows:
        frappe.throw("Pick at least one milestone.")
    prj = order_project(o, project) if KIND == "sales" else (o.get("project") or "")
    cc = frappe.db.get_value("Project", prj, "cost_center") if prj else ""
    terms = []
    for t in o.payment_schedule:
        if t.name in want_rows:
            terms.append(t)
    if len(terms) != len(want_rows):
        frappe.throw("A milestone is no longer on " + oname + ". Reload the page.")
    for term in terms:
        if term.payment_term == NON_MS_TERM:
            frappe.throw("This line is for non-milestone items. Use Non-MS bill.")
        if (term.get("sbi_stage") or "") == MS_PENDING:
            frappe.throw("The milestones of " + oname + " are not finished yet. Click Edit milestones, add the stages and save.")
    have = None
    for t in terms:
        h = sql("select name, docstatus from `tab" + INV_DT + "` where " + SRC + "=%s and docstatus < 2 and sbi_source_payment_terms like %s", (oname, "%" + t.name + "%"), as_dict=1)
        if h and h[0].name != redo:
            if len(terms) == 1 and not redo:
                have = h[0].name
            else:
                frappe.throw("Stage " + ((t.get("sbi_building") + " - ") if t.get("sbi_building") else "") + (t.get("sbi_stage") or t.payment_term) +
                    " is already in invoice " + h[0].name + ".")
    if have:
        out = {"name": have, "doctype": INV_DT, "existing": 1}
    else:
        msn = 0.0
        tot = 0.0
        msmap = {}
        msorder = []
        for it in o.items:
            tot = tot + frappe.utils.flt(it.amount)
            if it.get("sbi_ms") is None or frappe.utils.cint(it.get("sbi_ms")) == 1:
                msn = msn + frappe.utils.flt(it.amount)
                msmap[it.name] = it
                msorder.append(it)
        if not msmap:
            frappe.throw("This order has no MS lines to bill.")
        # which line of the order is which building: the MS line whose amount is nearest to the building budget (in order)
        bmap = {}
        used_it = {}
        border = []
        bbud = {}
        for t in o.payment_schedule:
            bn = t.get("sbi_building") or ""
            if bn and bn not in bbud:
                border.append(bn)
                bbud[bn] = frappe.utils.flt(t.get("sbi_building_budget"))
        for bn in border:
            best = None
            bestd = 0
            for it in msorder:
                if it.name in used_it:
                    continue
                dd = abs(frappe.utils.flt(it.amount) - bbud[bn])
                if best is None or dd < bestd:
                    best = it
                    bestd = dd
            if best and bbud[bn] > 0 and bestd <= max(1000.0, bbud[bn] * 0.02):
                bmap[bn] = best.name
                used_it[best.name] = 1
        tmpl_inv = frappe.call(MAKE_INV, source_name=oname)
        tmpl = {}
        for it in tmpl_inv.items:
            if it.get(DETAIL) in msmap:
                tmpl[it.get(DETAIL)] = it.as_dict()
        lines = []
        stages = []
        portion_sum = 0.0
        due = frappe.utils.nowdate()
        for term in terms:
            stage = term.get("sbi_stage") or term.payment_term or ("Milestone " + str(term.idx))
            bn = term.get("sbi_building") or ""
            label = (bn + " - " + stage) if bn else stage
            stages.append(label)
            portion_sum = portion_sum + frappe.utils.flt(term.invoice_portion)
            if str(term.due_date or "") > due:
                due = str(term.due_date)
            head = frappe.utils.strip_html(term.description or "") or label
            if bn and bn in bmap:
                srcs = [msmap[bmap[bn]]]
                pct = frappe.utils.flt(term.get("sbi_building_percent"))
            else:
                srcs = msorder
                pct = frappe.utils.flt(term.get("sbi_ms_percent"))
                if not pct:
                    pct = frappe.utils.flt(term.invoice_portion) * tot / msn if msn else frappe.utils.flt(term.invoice_portion)
            for src in srcs:
                base = tmpl.get(src.name)
                if not base:
                    continue
                d = {}
                for k in base:
                    if k[:1] == "_":
                        continue
                    if k not in ("name", "idx", "parent", "parentfield", "parenttype", "creation", "modified", "owner", "modified_by", "docstatus"):
                        d[k] = base[k]
                d["qty"] = src.qty
                d["rate"] = round(frappe.utils.flt(src.rate) * pct / 100.0, 2)
                d["price_list_rate"] = 0
                d["discount_percentage"] = 0
                d["discount_amount"] = 0
                d["margin_rate_or_amount"] = 0
                d["amount"] = d["qty"] * d["rate"]
                d["stock_qty"] = d["qty"] * frappe.utils.flt(d.get("conversion_factor") or 1)
                orig = frappe.utils.strip_html(src.description or "") or (src.item_name or "")
                d["description"] = "<b>" + head.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;") + "</b>" + (("<br>" + orig.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")) if orig else "")
                if prj:
                    d["project"] = prj
                if KIND == "sales":
                    d["sbi_project"] = prj
                    d["sbi_stage"] = label[:140]
                    d["sbi_payment_term"] = term.payment_term
                    d["sbi_invoice_portion"] = pct
                if cc:
                    d["cost_center"] = cc
                if d["rate"] > 0:
                    lines.append(d)
        if not lines:
            loose = sql("select name from `tab" + INV_DT + "` where docstatus < 2 and ifnull(sbi_source_payment_terms, '') in ('', '[]') and name in (select parent from `tab" +
                INV_DT + " Item` where " + ("sales_order" if KIND == "sales" else "purchase_order") + "=%s)", oname)
            if loose:
                frappe.throw("Nothing left to bill on this order: it is already invoiced by " + ", ".join([x[0] for x in loose]) +
                    ", made without a milestone. Link that invoice to its milestone on the orders page (Reload the page).")
            frappe.throw("Nothing left to bill on this order.")
        if redo:
            inv = frappe.get_doc(INV_DT, redo)
            if inv.docstatus != 0:
                frappe.throw(redo + " is already submitted. Cancel it first to make it again.")
            if inv.get(SRC) != oname:
                frappe.throw(redo + " is not a bill of " + oname + ".")
        else:
            inv = tmpl_inv
        inv.set("items", [])
        for d in lines:
            inv.append("items", d)
        inv.sbi_stage = ", ".join(stages)[:140]
        inv.set(SRC, oname)
        inv.sbi_source_payment_terms = json.dumps([t.name for t in terms])
        if KIND == "sales":
            inv.sbi_milestone_portion = portion_sum
        if prj:
            inv.project = prj
        if cc:
            for tx in inv.get("taxes") or []:
                tx.cost_center = cc
        inv.payment_terms_template = None
        inv.set("payment_schedule", [])
        if due < frappe.utils.nowdate():
            due = frappe.utils.nowdate()
        inv.due_date = due
        if redo:
            inv.save(ignore_permissions=True)
        else:
            insert_free_name(inv)
        out = {"name": inv.name, "doctype": INV_DT, "stages": len(terms)}
    done = True

# ================================================================== PURCHASE: site requests (from SBI Office) -> RFQ -> supplier quotations -> PO
if act == "site_requests":
    show = fd.get("show") or "open"
    cond = " and mr.status in ('Pending', 'Partially Ordered')" if show == "open" else ""
    rows = sql("""select mr.name, mr.transaction_date, mr.schedule_date, mr.status, mr.per_ordered, mr.company, mr.owner,
        ifnull((select i.project from `tabMaterial Request Item` i where i.parent=mr.name and ifnull(i.project, '')!='' limit 1), '') project,
        (select full_name from `tabUser` u where u.name = mr.owner) by_name
        from `tabMaterial Request` mr where mr.docstatus=1 and mr.material_request_type='Purchase'""" + cond +
        (" and mr.company=%(c)s" if company else "") + " order by mr.schedule_date, mr.creation desc limit 200", pf, as_dict=1)
    names = [r.name for r in rows]
    items = {}
    rfqs = {}
    sqs = {}
    pos = {}
    if names:
        for it in sql("""select parent, item_code, item_name, qty, uom, ordered_qty, ifnull(description, '') description from `tabMaterial Request Item`
                where parent in %(n)s order by parent, idx""", {"n": tuple(names)}, as_dict=1):
            items.setdefault(it.parent, []).append(it)
        for x in sql("""select distinct i.material_request mr, r.name, r.docstatus, r.status from `tabRequest for Quotation Item` i
                join `tabRequest for Quotation` r on r.name=i.parent where i.material_request in %(n)s and r.docstatus < 2""", {"n": tuple(names)}, as_dict=1):
            rfqs.setdefault(x.mr, []).append({"name": x.name, "docstatus": x.docstatus, "status": x.status})
        for x in sql("""select distinct i.material_request mr, q.name, q.supplier, q.grand_total, q.docstatus from `tabSupplier Quotation Item` i
                join `tabSupplier Quotation` q on q.name=i.parent where i.material_request in %(n)s and q.docstatus < 2""", {"n": tuple(names)}, as_dict=1):
            sqs.setdefault(x.mr, []).append({"name": x.name, "supplier": x.supplier, "total": x.grand_total, "docstatus": x.docstatus})
        for x in sql("""select distinct i.material_request mr, p.name, p.supplier, p.grand_total, p.docstatus from `tabPurchase Order Item` i
                join `tabPurchase Order` p on p.name=i.parent where i.material_request in %(n)s and p.docstatus < 2""", {"n": tuple(names)}, as_dict=1):
            pos.setdefault(x.mr, []).append({"name": x.name, "supplier": x.supplier, "total": x.grand_total, "docstatus": x.docstatus})
    for r in rows:
        r["items"] = items.get(r.name, [])
        r["rfqs"] = rfqs.get(r.name, [])
        r["sqs"] = sqs.get(r.name, [])
        r["pos"] = pos.get(r.name, [])
        r["project_name"] = frappe.db.get_value("Project", r.project, "project_name") if r.project else ""
    out = {"rows": rows}
    done = True

# ================================================================== NEW PROJECT (Lite ERP form): ID, customer + GST, addresses, site GPS, budget
PROJ_BUDGET_HEADS = [["Manpower", "Manpower"], ["BOQ", "Material"], ["Equipment", "Equipment Cost"], ["Travel", "Travel"],
    ["Petty cash", "Petty Cash"], ["Other expense", "Overheads"]]
PROJ_CC_CATS = ["General", "Material", "Manpower", "Equipment Cost", "Equipment Rent", "Subcontracting", "Overheads", "Travel", "Petty Cash"]

def proj_addr_rows(dt_, name_, fr=frappe):
    return fr.db.sql("""select a.name, a.address_title, a.address_type, a.address_line1, a.address_line2, a.city, a.state, a.pincode,
        """ + ("ifnull(a.gstin, '')" if fr.get_meta("Address").has_field("gstin") else "''") + """ gstin,
        a.is_primary_address, a.is_shipping_address
        from `tabAddress` a join `tabDynamic Link` dl on dl.parent = a.name and dl.parenttype = 'Address'
        where dl.link_doctype=%s and dl.link_name=%s and ifnull(a.disabled, 0)=0
        order by a.is_primary_address desc, a.modified desc""", (dt_, name_), as_dict=1)

if act == "project_new_opts":
    nso = frappe.get_meta("Project").get_field("naming_series")
    out["series"] = [x for x in ((nso.options if nso else "") or "").split("\n") if x.strip()]
    mx = 0
    codes = [x[0] for x in sql("select project_name from `tabProject`")]
    if frappe.get_meta("Project").has_field("sbi_project_code"):
        codes = codes + [x[0] for x in sql("select ifnull(sbi_project_code, '') from `tabProject`")]
    for c in codes:
        c = (c or "").strip().upper()
        if c[:2] == "CP":
            num = ""
            for ch in c[2:]:
                if ch.isdigit():
                    num += ch
                else:
                    break
            if num and int(num) > mx:
                mx = int(num)
    out["next_id"] = "CP" + str(mx + 1).zfill(3)
    out["customers"] = sql("""select name n, customer_name nm, """ + ("ifnull(gstin, '')" if frappe.get_meta("Customer").has_field("gstin") else "''") +
        """ g from `tabCustomer` where ifnull(disabled, 0)=0 order by customer_name""", as_dict=1)
    out["leads"] = sql("""select name n, coalesce(nullif(company_name, ''), lead_name, name) nm, ifnull(city, '') city,
        """ + ("ifnull(sbi_project_title, '')" if frappe.get_meta("Lead").has_field("sbi_project_title") else "''") + """ title
        from `tabLead` where ifnull(status, '') not in ('Do Not Contact') order by modified desc limit 1000""", as_dict=1)
    out["orders"] = sql("""select so.name, so.customer, so.customer_name, so.transaction_date, so.grand_total from `tabSales Order` so
        where so.docstatus=1 and so.company=%s and (ifnull(so.project, '')='' or not exists (select 1 from `tabProject` p where p.name=so.project))
        and not exists (select 1 from `tabProject` p2 where p2.sales_order=so.name)
        order by so.transaction_date desc limit 200""", company, as_dict=1)
    out["employees"] = sql("select name n, employee_name nm from `tabEmployee` where status='Active'" + NO_TEST + " order by employee_name", as_dict=1)
    out["abbr"] = frappe.db.get_value("Company", company, "abbr") or ""
    out["heads"] = PROJ_BUDGET_HEADS
    out["cc_cats"] = PROJ_CC_CATS
    out["has_fields"] = 1 if frappe.get_meta("Project").has_field("sbi_project_code") else 0
    done = True

if act == "project_party":
    cu = fd.get("customer") or ""
    if not cu or not frappe.db.exists("Customer", cu):
        frappe.throw("Customer not found.")
    out["gstin"] = (frappe.db.get_value("Customer", cu, "gstin") if frappe.get_meta("Customer").has_field("gstin") else "") or ""
    out["addresses"] = proj_addr_rows("Customer", cu)
    done = True

if act == "project_from":
    src = fd.get("src") or ""
    nm = fd.get("name") or ""
    if src == "Sales Order" and frappe.db.exists("Sales Order", nm):
        so = frappe.db.get_value("Sales Order", nm, ["customer", "customer_name", "transaction_date", "delivery_date", "grand_total", "rounded_total",
            "customer_address", "shipping_address_name"], as_dict=1)
        out = {"customer": so.customer, "customer_name": so.customer_name, "start": str(so.transaction_date or ""), "end": str(so.delivery_date or ""),
            "contract": frappe.utils.flt(so.rounded_total or so.grand_total), "billing": so.customer_address or "", "consignee": so.shipping_address_name or "",
            "title": so.customer_name or "", "so": nm}
        stc = "ifnull(sbi_stage, '')" if frappe.get_meta("Payment Schedule").has_field("sbi_stage") else "''"
        out["milestones"] = sql("select idx, " + stc + """ stage, ifnull(description, '') description, ifnull(payment_term, '') term,
            invoice_portion pct, payment_amount amt, due_date from `tabPayment Schedule` where parenttype='Sales Order' and parent=%s order by idx""", nm, as_dict=1)
    elif src == "Lead" and frappe.db.exists("Lead", nm):
        ld = frappe.get_doc("Lead", nm)
        cu = frappe.db.get_value("Customer", {"lead_name": nm}, "name") or ""
        out = {"customer": cu, "customer_name": ld.company_name or ld.lead_name or "", "title": ld.get("sbi_project_title") or ld.company_name or "",
            "city": ld.city or "", "lead": nm, "contact": ld.lead_name or "", "mobile": ld.mobile_no or ""}
    else:
        frappe.throw("Not found.")
    done = True

if act == "project_create":
    data = json.loads(fd.get("data") or "{}")
    pco = data.get("company") or company
    abbr = frappe.db.get_value("Company", pco, "abbr") or ""
    code = (data.get("code") or "").strip().upper()
    title = (data.get("title") or "").strip()
    if not code:
        frappe.throw("Give the project ID (e.g. CP049).")
    if frappe.get_meta("Project").has_field("sbi_project_code") and frappe.db.exists("Project", {"sbi_project_code": code}):
        frappe.throw("Project ID " + code + " is already used.")
    pname = (code + " " + title).strip()[:120]
    if frappe.db.exists("Project", {"project_name": pname}):
        frappe.throw("A project named " + pname + " already exists.")
    for x in sql("select project_name from `tabProject` where project_name like %s", (code + "%",)):
        nxt = (x[0] or "")[len(code):len(code) + 1]
        if nxt in ("", " ", "-", "_"):
            frappe.throw("Project ID " + code + " is already used by " + x[0] + ".")
    # customer: picked, or new (with its GSTIN / registered address)
    cu = data.get("customer") or ""
    gin = (data.get("gstin") or "").strip().upper().replace(" ", "")
    if gin and (len(gin) != 15 or gin[:2] not in GST_STATES):
        frappe.throw("GSTIN must have 15 letters / numbers and start with a state code.")
    if cu and not frappe.db.exists("Customer", cu):
        cu = ""
    if not cu:
        cname = (data.get("customer_name") or "").strip()
        if not cname:
            frappe.throw("Choose or type the customer.")
        ex = frappe.db.get_value("Customer", {"gstin": gin}, "name") if gin and frappe.get_meta("Customer").has_field("gstin") else ""
        ex = ex or frappe.db.get_value("Customer", {"customer_name": cname}, "name")
        if ex:
            cu = ex
        else:
            c = frappe.new_doc("Customer")
            c.customer_name = cname
            c.customer_type = "Company"
            c.customer_group = frappe.db.get_single_value("Selling Settings", "customer_group") or frappe.db.get_value("Customer Group", {"is_group": 0}, "name")
            c.territory = frappe.db.get_single_value("Selling Settings", "territory") or ("India" if frappe.db.exists("Territory", "India") else frappe.db.get_value("Territory", {"is_group": 0}, "name"))
            if data.get("lead") and c.meta.has_field("lead_name"):
                c.lead_name = data.get("lead")
            if c.meta.has_field("gstin"):
                c.gstin = gin
                c.gst_category = (data.get("gst_category") or "Registered Regular") if gin else "Unregistered"
            if gin and c.meta.has_field("pan"):
                c.pan = gin[2:12]
            c.insert(ignore_permissions=True)
            cu = c.name
    elif gin and frappe.get_meta("Customer").has_field("gstin") and not frappe.db.get_value("Customer", cu, "gstin"):
        frappe.db.set_value("Customer", cu, {"gstin": gin, "gst_category": data.get("gst_category") or "Registered Regular"})
    # addresses: an existing one, or a new one typed / taken from the GST portal
    made = {}
    for key, atype, ttl in [["billing", "Billing", "Billing"], ["consignee", "Shipping", "Consignee"], ["site", "Other", "Site"]]:
        a = data.get(key) or {}
        if a.get("name") and frappe.db.exists("Address", a.get("name")):
            made[key] = a.get("name")
            continue
        if not (a.get("address_line1") or "").strip():
            made[key] = ""
            continue
        if not (a.get("city") or "").strip():
            frappe.throw(ttl + " address: give the city.")
        st = (a.get("state") or "").strip()
        a_gin = gin if key == "billing" else (a.get("gstin") or "").strip().upper()
        if a_gin and a_gin[:2] in GST_STATES:
            st = GST_STATES[a_gin[:2]]
        ad = frappe.get_doc({"doctype": "Address", "address_title": (cu + " " + ("" if key == "billing" else (ttl + " " + code))).strip()[:140],
            "address_type": atype, "address_line1": a.get("address_line1").strip()[:140], "address_line2": (a.get("address_line2") or "").strip()[:140],
            "city": a.get("city").strip(), "state": st, "pincode": (a.get("pincode") or "").strip(), "country": "India",
            "is_primary_address": 1 if key == "billing" else 0, "is_shipping_address": 1 if key != "billing" else 0,
            "links": [{"link_doctype": "Customer", "link_name": cu}]})
        if ad.meta.has_field("gstin"):
            ad.gstin = a_gin
            ad.gst_category = (data.get("gst_category") or "Registered Regular") if a_gin else "Unregistered"
        if ad.meta.has_field("gst_state") and st:
            ad.gst_state = st
        ad.flags.ignore_permissions = True
        ad.insert(ignore_permissions=True)
        made[key] = ad.name
    site_txt = (data.get("site_text") or "").strip()
    if not site_txt and made.get("site"):
        s = frappe.db.get_value("Address", made["site"], ["address_line1", "address_line2", "city", "pincode"], as_dict=1)
        site_txt = ", ".join([x for x in [s.address_line1, s.address_line2, s.city, s.pincode] if x])
    # the project
    p = frappe.new_doc("Project")
    if data.get("series"):
        p.naming_series = data.get("series")
    p.project_name = pname
    p.company = pco
    p.customer = cu
    p.status = "Open"
    if data.get("start"):
        p.expected_start_date = data.get("start")
    if data.get("end"):
        p.expected_end_date = data.get("end")
    so = data.get("sales_order") or ""
    if so and frappe.db.exists("Sales Order", so):
        p.sales_order = so
    sets = {"sbi_project_code": code, "sbi_customer_gstin": gin, "sbi_billing_address": made.get("billing") or None,
        "sbi_consignee_address": made.get("consignee") or None, "sbi_site_address_name": made.get("site") or None,
        "sbi_site_address": site_txt or None, "sbi_site_gps_link": (data.get("gps_link") or "").strip() or None,
        "sbi_site_latitude": data.get("lat") or None, "sbi_site_longitude": data.get("lng") or None,
        "sbi_contract_value": frappe.utils.flt(data.get("contract")) or (frappe.utils.flt(frappe.db.get_value("Sales Order", data.get("sales_order"), "rounded_total") or frappe.db.get_value("Sales Order", data.get("sales_order"), "grand_total")) if data.get("sales_order") and frappe.db.exists("Sales Order", data.get("sales_order")) else 0) or None, "sbi_site_incharge": data.get("incharge") or None,
        "sbi_lead": data.get("lead") or None, "sbi_project_template": data.get("template") or None}
    for k in sets:
        if sets[k] is not None and p.meta.has_field(k):
            p.set(k, sets[k])
    budget = []
    total = 0.0
    for b in data.get("budget") or []:
        amt = frappe.utils.flt(b.get("amount"))
        head = (b.get("head") or "").strip()
        if not head:
            continue
        budget.append({"head": head[:140], "sub": (b.get("sub") or head).strip()[:60], "amount": amt, "remarks": (b.get("remarks") or "").strip()[:140]})
        total += amt
    if total:
        p.estimated_costing = total
    p.flags.ignore_permissions = True
    p.insert(ignore_permissions=True)
    # site cost centers: the app makes "<project> - ABBR" with General, Material, Manpower …; add one for every budget head
    label = (p.project_name or p.name).strip()[:120]
    group = label + " - " + abbr
    if not frappe.db.exists("Cost Center", group):
        sites = frappe.db.get_value("Cost Center", {"company": pco, "cost_center_name": "Sites", "is_group": 1}, "name") or \
            frappe.db.get_value("Cost Center", {"company": pco, "is_group": 1}, "name", order_by="lft asc")
        frappe.get_doc({"doctype": "Cost Center", "cost_center_name": label, "company": pco, "parent_cost_center": sites, "is_group": 1}).insert(ignore_permissions=True)
    if not frappe.db.get_value("Cost Center", group, "is_group"):
        group = frappe.db.get_value("Cost Center", group, "parent_cost_center") or group
    rows = []
    for b in budget:
        disp = (label + " " + b["sub"])[:125]
        leaf = disp + " - " + abbr
        if not frappe.db.exists("Cost Center", leaf):
            frappe.get_doc({"doctype": "Cost Center", "cost_center_name": disp, "company": pco, "parent_cost_center": group, "is_group": 0}).insert(ignore_permissions=True)
        rows.append({"head": b["head"], "cost_center": leaf, "amount": b["amount"], "remarks": b["remarks"]})
    general = label + " General - " + abbr
    if not frappe.db.exists("Cost Center", general):
        general = frappe.db.get_value("Project", p.name, "cost_center") or ""
    if frappe.get_meta("Project").has_field("sbi_budget") and rows:
        pd = frappe.get_doc("Project", p.name)
        for r in rows:
            pd.append("sbi_budget", r)
        if general and not pd.cost_center:
            pd.cost_center = general
        pd.flags.ignore_permissions = True
        pd.save(ignore_permissions=True)
    elif general and not frappe.db.get_value("Project", p.name, "cost_center"):
        frappe.db.set_value("Project", p.name, "cost_center", general)
    if so and frappe.db.exists("Sales Order", so) and not frappe.db.get_value("Sales Order", so, "project"):
        frappe.db.set_value("Sales Order", so, "project", p.name, update_modified=False)
    out = {"name": p.name, "project_name": p.project_name, "cost_center": frappe.db.get_value("Project", p.name, "cost_center") or "", "budget": rows, "customer": cu}
    done = True

if act == "nonms_bill":
    oname = fd.get("order") or ""
    o = frappe.get_doc(O_DT, oname)
    if o.docstatus != 1:
        frappe.throw(O_DT + " " + oname + " is not submitted yet. Open it and click Submit first.")
    prj = order_project(o, project) if KIND == "sales" else (o.get("project") or "")
    cc = frappe.db.get_value("Project", prj, "cost_center") if prj else ""
    nonset = {}
    for it in o.items:
        if not (it.get("sbi_ms") is None or frappe.utils.cint(it.get("sbi_ms")) == 1):
            nonset[it.name] = 1
    if not nonset:
        frappe.throw("This order has no non-MS lines.")
    have = sql("select name from `tab" + INV_DT + "` where " + SRC + "=%s and docstatus=0 and sbi_stage=%s", (oname, NON_MS_TERM))
    if have:
        out = {"name": have[0][0], "doctype": INV_DT, "existing": 1}
    else:
        inv = frappe.call(MAKE_INV, source_name=oname)
        keep = []
        for it in inv.items:
            if nonset.get(it.get(DETAIL)):
                if KIND == "sales":
                    it.sbi_project = prj
                    it.sbi_stage = NON_MS_TERM
                keep.append(it)
        if not keep:
            frappe.throw("All non-MS lines of this order are already billed.")
        inv.set("items", keep)
        inv.sbi_stage = NON_MS_TERM
        inv.set(SRC, oname)
        if prj:
            inv.project = prj
        if cc:
            for it in inv.items:
                it.cost_center = cc
            for tx in inv.get("taxes") or []:
                tx.cost_center = cc
        inv.payment_terms_template = None
        inv.set("payment_schedule", [])
        inv.due_date = frappe.utils.nowdate()
        insert_free_name(inv)
        out = {"name": inv.name, "doctype": INV_DT}
    done = True

# ================================================================== DATA CENTRE: clients, vendors, subcontractors, SBI documents
PARTY_FILE_CATS = ["GST certificate", "PAN", "Agreement / work order", "Quotation", "Customer PO", "Company profile", "Bank details", "Other"]
COMPANY_FILE_CATS = ["GST certificate", "MSME / Udyam", "PAN / TAN", "Incorporation / partnership", "Bank", "ISO / licences", "Insurance", "Tender / profile", "Other"]
# clients = customers + leads not yet converted; vendors = suppliers; subcontractors = suppliers ticked "Subcontractor"
# or given a PO marked Subcontract. Contacts are the standard Contact records linked to the party.
if act in ("dc_list", "dc_get", "dc_save", "dc_company_files", "dc_access_get", "dc_access_save"):
    if not DC_LEVEL:
        frappe.throw("You do not have access to the Data Centre. Ask the owner.")
    if act in ("dc_access_get", "dc_access_save") and not ok:
        frappe.throw("Only the owner or Administrator can change who sees the Data Centre.")
    if act == "dc_save" and DC_LEVEL < 2:
        frappe.throw("Your Data Centre access is view only.")
    if act == "dc_company_files" and DC_LEVEL < 3:
        frappe.throw("Only the owner, or staff given full Data Centre access, can open SBI documents.")
    HAS_SUBF = frappe.get_meta("Supplier").has_field("sbi_subcontractor")
    HAS_POSUB = frappe.get_meta("Purchase Order").has_field("sbi_subcontract")
    HAS_REFC = frappe.get_meta("Customer").has_field("sbi_referred_by")
    out["level"] = DC_LEVEL
    out["can_edit"] = 1 if DC_LEVEL >= 2 else 0
    out["can_company"] = 1 if DC_LEVEL >= 3 else 0
    out["can_settings"] = 1 if ok else 0
    out["hide_amounts"] = 1 if HIDE_AMT else 0

if act == "dc_list":
    kind = fd.get("kind") or "clients"
    q = "%" + (fd.get("q") or "").strip() + "%"
    inact = frappe.utils.cint(fd.get("show_inactive"))
    rows = []
    if kind == "clients":
        for r in sql("""select 'Customer' dt, c.name, c.customer_name pname, ifnull(c.gstin, '') gstin, c.disabled, c.owner,
                """ + ("ifnull(c.tally_ledger_name, '')" if frappe.get_meta("Customer").has_field("tally_ledger_name") else "''") + """ tally_ledger,
                """ + ("ifnull(c.sbi_referred_by, '')" if HAS_REFC else "''") + """ referred, ifnull(c.mobile_no, '') mobile, ifnull(c.email_id, '') email
                from `tabCustomer` c where (c.customer_name like %(q)s or c.name like %(q)s or ifnull(c.gstin, '') like %(q)s or ifnull(c.mobile_no, '') like %(q)s)
                """ + ("" if inact else " and ifnull(c.disabled, 0)=0") + " order by c.customer_name limit 1500", {"q": q}, as_dict=1):
            rows.append(r)
        for r in sql("""select 'Lead' dt, l.name, coalesce(nullif(l.company_name, ''), l.lead_name, l.name) pname, '' gstin, l.owner, '' tally_ledger,
                ifnull(l.disabled, 0) disabled, ifnull(l.sbi_ref_name, '') referred, ifnull(l.mobile_no, '') mobile, ifnull(l.email_id, '') email,
                l.status lead_status, l.lead_name contact_name
                from `tabLead` l where ifnull(l.status, '') != 'Converted'
                and not exists (select 1 from `tabCustomer` c where c.lead_name = l.name)
                and (l.lead_name like %(q)s or ifnull(l.company_name, '') like %(q)s or l.name like %(q)s or ifnull(l.mobile_no, '') like %(q)s or ifnull(l.email_id, '') like %(q)s)
                """ + ("" if inact else " and ifnull(l.disabled, 0)=0 and ifnull(l.status, '') != 'Do Not Contact'") + " order by l.modified desc limit 500", {"q": q}, as_dict=1):
            rows.append(r)
    else:
        subq = ""
        if HAS_SUBF:
            subq = "ifnull(s.sbi_subcontractor, 0)=1"
        if HAS_POSUB:
            subq = (subq + " or " if subq else "") + "exists (select 1 from `tabPurchase Order` po where po.supplier = s.name and po.docstatus < 2 and ifnull(po.sbi_subcontract, 0)=1)"
        if not subq:
            subq = "1=0"
        cond = (" and (" + subq + ")") if kind == "subs" else (" and not (" + subq + ")")
        for r in sql("""select 'Supplier' dt, s.name, s.supplier_name pname, ifnull(s.gstin, '') gstin, s.disabled, s.owner,
                """ + ("ifnull(s.tally_ledger_name, '')" if frappe.get_meta("Supplier").has_field("tally_ledger_name") else "''") + """ tally_ledger,
                """ + ("ifnull(s.sbi_referred_by, '')" if frappe.get_meta("Supplier").has_field("sbi_referred_by") else "''") + """ referred,
                ifnull(s.mobile_no, '') mobile, ifnull(s.email_id, '') email
                from `tabSupplier` s where (s.supplier_name like %(q)s or s.name like %(q)s or ifnull(s.gstin, '') like %(q)s or ifnull(s.mobile_no, '') like %(q)s)
                """ + ("" if inact else " and ifnull(s.disabled, 0)=0") + cond + """
                order by (ifnull(s.gstin, '') != '' or exists (select 1 from `tabPurchase Order` px where px.supplier = s.name)) desc, s.supplier_name limit 1500""", {"q": q}, as_dict=1):
            rows.append(r)
    # first contact person, counts of documents and files
    names = {}
    for r in rows:
        names.setdefault(r.dt, []).append(r.name)
    cmap = {}
    for dtn in names:
        for c in sql("""select dl.link_name, c.name, trim(concat(ifnull(c.first_name, ''), ' ', ifnull(c.last_name, ''))) cname, ifnull(c.designation, '') designation,
                coalesce(nullif(c.mobile_no, ''), nullif(c.phone, ''), '') mobile, ifnull(c.email_id, '') email, ifnull(c.is_primary_contact, 0) prim
                from `tabContact` c join `tabDynamic Link` dl on dl.parent = c.name and dl.parenttype = 'Contact'
                where dl.link_doctype = %s and dl.link_name in %s order by c.is_primary_contact desc, c.creation""", (dtn, names[dtn]), as_dict=1):
            cmap.setdefault(dtn + "|" + c.link_name, []).append(c)
    fmap = {}
    for dtn in names:
        for fr in sql("""select attached_to_name, count(*) from `tabFile` where attached_to_doctype=%s and attached_to_name in %s and is_folder=0
                group by attached_to_name""", (dtn, names[dtn])):
            fmap[dtn + "|" + fr[0]] = fr[1]
    qmap = {}
    omap = {}
    if kind == "clients":
        for dtn in names:
            for qr in sql("""select party_name, count(*) from `tabQuotation` where quotation_to=%s and party_name in %s and docstatus < 2 group by party_name""", (dtn, names[dtn])):
                qmap[dtn + "|" + qr[0]] = qr[1]
        if names.get("Customer"):
            for orr in sql("""select customer, count(*) from `tabSales Order` where customer in %s and docstatus < 2 group by customer""", (names["Customer"],)):
                omap["Customer|" + orr[0]] = orr[1]
    elif names.get("Supplier"):
        for orr in sql("""select supplier, count(*) from `tabPurchase Order` where supplier in %s and docstatus < 2 group by supplier""", (names["Supplier"],)):
            omap["Supplier|" + orr[0]] = orr[1]
    # business value: this financial year and the year before, from the ledger (ERP bills and Tally entries alike),
    # all companies. Customers: billed (debit); suppliers / subcontractors: purchases booked (credit)
    fy_f = fd.get("fy_from") or ""
    fy_t = fd.get("fy_to") or ""
    if not fy_f or not fy_t:
        tdy = frappe.utils.nowdate()
        yy = int(tdy[:4]) if tdy[5:7] >= "04" else int(tdy[:4]) - 1
        fy_f = str(yy) + "-04-01"
        fy_t = str(yy + 1) + "-03-31"
    py_f = frappe.utils.add_years(fy_f, -1)
    py_t = frappe.utils.add_years(fy_t, -1)
    vmap = {}
    if not HIDE_AMT:
        for ptp in ["Customer", "Supplier"]:
            if not names.get(ptp):
                continue
            col = "debit" if ptp == "Customer" else "credit"
            for gr in sql("select party, sum(case when posting_date between %(f)s and %(t)s then " + col + """ else 0 end),
                    sum(case when posting_date between %(pf)s and %(pt)s then """ + col + """ else 0 end)
                    from `tabGL Entry` where party_type=%(ptp)s and party in %(p)s and is_cancelled=0 and posting_date between %(pf)s and %(t)s
                    group by party""", {"f": fy_f, "t": fy_t, "pf": py_f, "pt": py_t, "ptp": ptp, "p": names[ptp]}):
                vmap[ptp + "|" + gr[0]] = [frappe.utils.flt(gr[1]), frappe.utils.flt(gr[2])]
    # stage (the usual ERPNext meaning): client = enquiry / opportunity / quotation, no sales order yet;
    # customer = has a sales order (or was billed); vendor = has a purchase order
    so1 = {}
    si1 = {}
    opp = {}
    po1 = {}
    billed = {}
    if kind == "clients":
        if names.get("Customer"):
            for x in sql("select customer, count(*) from `tabSales Order` where customer in %s and docstatus=1 group by customer", (names["Customer"],)):
                so1[x[0]] = x[1]
            # billed: an ERP invoice (or a Tally invoice still in draft) or Tally entries in the ledger
            for x in sql("select customer, count(*) from `tabSales Invoice` where customer in %s and docstatus<2 group by customer", (names["Customer"],)):
                si1[x[0]] = x[1]
            for x in sql("select party, count(*) from `tabGL Entry` where party_type='Customer' and party in %s and is_cancelled=0 and debit>0 group by party", (names["Customer"],)):
                si1[x[0]] = si1.get(x[0], 0) + x[1]
        for dtn in names:
            for x in sql("select party_name, count(*) from `tabOpportunity` where opportunity_from=%s and party_name in %s group by party_name", (dtn, names[dtn])):
                opp[dtn + "|" + x[0]] = x[1]
    elif names.get("Supplier"):
        for x in sql("select supplier, count(*) from `tabPurchase Order` where supplier in %s and docstatus=1 group by supplier", (names["Supplier"],)):
            po1[x[0]] = x[1]
        for x in sql("select supplier from `tabPurchase Invoice` where supplier in %s and docstatus<2 group by supplier", (names["Supplier"],)):
            billed[x[0]] = 1
        for x in sql("select party from `tabGL Entry` where party_type='Supplier' and party in %s and is_cancelled=0 group by party", (names["Supplier"],)):
            billed[x[0]] = 1
    out["fy"] = [fy_f, fy_t]
    out["py"] = [str(py_f), str(py_t)]
    for r in rows:
        k0 = r.dt + "|" + r.name
        # where the name came from: made by the Tally sync, made in ERP and tied to a Tally ledger, or ERP only
        r["src"] = "tally" if str(r.get("owner") or "").startswith("tally.") else "linked" if r.get("tally_ledger") else "erp"
        r.pop("owner", None)
        if kind == "clients":
            if r.dt == "Customer" and so1.get(r.name):
                r["stage"] = "customer"
                r["stage_note"] = str(so1[r.name]) + " sales order" + ("s" if so1[r.name] > 1 else "")
            elif r.dt == "Customer" and si1.get(r.name):
                r["stage"] = "customer"
                r["stage_note"] = "billed – no sales order"
            else:
                r["stage"] = "client"
                r["stage_note"] = "quotation given" if qmap.get(k0) else "opportunity" if opp.get(k0) else (("lead · " + (r.get("lead_status") or "")) if r.dt == "Lead" else "no sales order yet")
        else:
            r["stage"] = "vendor" if po1.get(r.name) else "bills" if billed.get(r.name) else "none"
            r["stage_note"] = (str(po1[r.name]) + " purchase order" + ("s" if po1[r.name] > 1 else "")) if po1.get(r.name) else "bills only, no PO" if billed.get(r.name) else "no business yet"
        k = r.dt + "|" + r.name
        vv = vmap.get(k) or [0, 0]
        r["v_fy"] = vv[0]
        r["v_py"] = vv[1]
        cs = cmap.get(k) or []
        r["contacts"] = len(cs)
        first = cs[0] if cs else None
        r["contact"] = (first.cname if first else "") or r.get("contact_name") or ""
        r["designation"] = first.designation if first else ""
        r["mobile"] = (first.mobile if first and first.mobile else "") or r.mobile
        r["email"] = (first.email if first and first.email else "") or r.email
        r["files"] = fmap.get(k) or 0
        r["quotations"] = qmap.get(k) or 0
        r["orders"] = omap.get(k) or 0
    out["rows"] = rows
    out["kind"] = kind
    done = True

if act == "dc_get":
    dtn = fd.get("doctype") or ""
    nm = fd.get("name") or ""
    if dtn not in ("Customer", "Supplier", "Lead") or not frappe.db.exists(dtn, nm):
        frappe.throw("Record not found.")
    d = frappe.get_doc(dtn, nm)
    rec = {"doctype": dtn, "name": nm, "disabled": frappe.utils.cint(d.get("disabled")), "gstin": d.get("gstin") or "",
        "remarks": d.get("sbi_dc_remarks") or "", "referred_by": d.get("sbi_referred_by") or d.get("sbi_ref_name") or "",
        "referred_mobile": d.get("sbi_ref_mobile") or "", "subcontractor": frappe.utils.cint(d.get("sbi_subcontractor"))}
    if dtn == "Customer":
        rec["pname"] = d.customer_name
    elif dtn == "Supplier":
        rec["pname"] = d.supplier_name
    else:
        rec["pname"] = d.company_name or d.lead_name or nm
        rec["lead_status"] = d.status
        rec["lead_contact"] = {"name": d.lead_name or "", "mobile": d.mobile_no or "", "email": d.email_id or "", "designation": d.get("job_title") or ""}
        rec["contact2"] = {"name": d.get("sbi_contact2_name") or "", "mobile": d.get("sbi_contact2_mobile") or ""}
        rec["architect"] = {"name": d.get("sbi_architect_name") or "", "mobile": d.get("sbi_architect_mobile") or "", "email": d.get("sbi_architect_email") or ""}
    rec["tally_ledger"] = d.get("tally_ledger_name") or ""
    rec["src"] = "tally" if str(d.owner or "").startswith("tally.") else "linked" if rec["tally_ledger"] else "erp"
    if dtn == "Customer":
        if frappe.db.exists("Sales Order", {"customer": nm, "docstatus": 1}):
            rec["stage"] = "customer"
            rec["stage_note"] = "has a sales order"
        elif frappe.db.exists("Sales Invoice", {"customer": nm, "docstatus": ["<", 2]}) or frappe.db.exists("GL Entry", {"party_type": "Customer", "party": nm, "is_cancelled": 0}):
            rec["stage"] = "customer"
            rec["stage_note"] = "billed (in Tally / ERP), no sales order"
        else:
            rec["stage"] = "client"
    elif dtn == "Lead":
        rec["stage"] = "client"
    else:
        rec["stage"] = "vendor" if frappe.db.exists("Purchase Order", {"supplier": nm, "docstatus": 1}) else "supplier"
    rec["contacts"] = sql("""select c.name, ifnull(c.first_name, '') first_name, ifnull(c.last_name, '') last_name, ifnull(c.designation, '') designation,
        coalesce(nullif(c.mobile_no, ''), nullif(c.phone, ''), '') mobile, ifnull(c.email_id, '') email, ifnull(c.is_primary_contact, 0) is_primary
        from `tabContact` c join `tabDynamic Link` dl on dl.parent = c.name and dl.parenttype = 'Contact'
        where dl.link_doctype = %s and dl.link_name = %s order by c.is_primary_contact desc, c.creation""", (dtn, nm), as_dict=1)
    rec["addresses"] = sql("""select a.name, a.address_title, a.address_line1, ifnull(a.address_line2, '') address_line2, a.city, ifnull(a.state, '') state,
        ifnull(a.pincode, '') pincode, ifnull(a.gstin, '') gstin from `tabAddress` a join `tabDynamic Link` dl on dl.parent = a.name and dl.parenttype = 'Address'
        where dl.link_doctype = %s and dl.link_name = %s and ifnull(a.disabled, 0)=0 order by a.is_primary_address desc""", (dtn, nm), as_dict=1)
    amt = "base_grand_total" if not HIDE_AMT else "0"
    if dtn in ("Customer", "Lead"):
        rec["quotations"] = sql("select name, transaction_date date, " + amt + """ g, status, docstatus, ifnull(project_name, '') project
            from `tabQuotation` where quotation_to=%s and party_name=%s and docstatus < 2 order by transaction_date desc limit 50""", (dtn, nm), as_dict=1) \
            if frappe.get_meta("Quotation").has_field("project_name") else \
            sql("select name, transaction_date date, " + amt + """ g, status, docstatus, '' project
            from `tabQuotation` where quotation_to=%s and party_name=%s and docstatus < 2 order by transaction_date desc limit 50""", (dtn, nm), as_dict=1)
    if dtn == "Customer":
        rec["orders"] = sql("select so.name, so.transaction_date date, ifnull(so.po_no, '') po_no, so.po_date, " + amt.replace("base_grand_total", "so.base_grand_total") + """ g,
            so.status, so.docstatus, ifnull(so.project, '') project,
            (select count(*) from `tabFile` f where f.attached_to_doctype='Sales Order' and f.attached_to_name=so.name and f.is_folder=0) files
            from `tabSales Order` so where so.customer=%s and so.docstatus < 2 order by so.transaction_date desc limit 50""", nm, as_dict=1)
        rec["invoices"] = sql("select name, posting_date date, " + amt + """ g, status, docstatus, ifnull(project, '') project
            from `tabSales Invoice` where customer=%s and docstatus < 2 order by posting_date desc limit 30""", nm, as_dict=1)
    if dtn == "Supplier":
        rec["orders"] = sql("select po.name, po.transaction_date date, " + amt.replace("base_grand_total", "po.base_grand_total") + """ g, po.status, po.docstatus,
            ifnull(po.project, '') project, """ + ("ifnull(po.sbi_subcontract, 0)" if HAS_POSUB else "0") + """ subcontract
            from `tabPurchase Order` po where po.supplier=%s and po.docstatus < 2 order by po.transaction_date desc limit 50""", nm, as_dict=1)
        rec["invoices"] = sql("select name, posting_date date, ifnull(bill_no, '') bill_no, " + amt + """ g, status, docstatus, ifnull(project, '') project
            from `tabPurchase Invoice` where supplier=%s and docstatus < 2 order by posting_date desc limit 30""", nm, as_dict=1)
    rec["files"] = sql("""select name, file_name, file_url, file_size, creation, owner""" + (", ifnull(sbi_doc_category, 'Other') category" if frappe.get_meta("File").has_field("sbi_doc_category") else ", 'Other' category") +
        (", ifnull(sbi_protected, 0) protected, ifnull(sbi_crypto, '') crypto" if frappe.get_meta("File").has_field("sbi_crypto") else ", 0 protected, '' crypto") + """
        from `tabFile` where attached_to_doctype=%s and attached_to_name=%s and is_folder=0 order by creation""", (dtn, nm), as_dict=1)
    for fl in rec["files"]:
        fl["by"] = frappe.db.get_value("User", fl.owner, "full_name") or fl.owner
    out["rec"] = rec
    out["file_cats"] = PARTY_FILE_CATS
    done = True

if act == "dc_save":
    dtn = fd.get("doctype") or ""
    nm = fd.get("name") or ""
    if dtn not in ("Customer", "Supplier", "Lead") or not frappe.db.exists(dtn, nm):
        frappe.throw("Record not found.")
    data = json.loads(fd.get("data") or "{}")
    vals = {}
    if "remarks" in data and frappe.get_meta(dtn).has_field("sbi_dc_remarks"):
        vals["sbi_dc_remarks"] = (data.get("remarks") or "").strip()[:2000]
    if "referred_by" in data:
        if dtn == "Lead" and frappe.get_meta("Lead").has_field("sbi_ref_name"):
            vals["sbi_ref_name"] = (data.get("referred_by") or "").strip()[:140]
        elif frappe.get_meta(dtn).has_field("sbi_referred_by"):
            vals["sbi_referred_by"] = (data.get("referred_by") or "").strip()[:140]
    if "active" in data and frappe.get_meta(dtn).has_field("disabled"):
        vals["disabled"] = 0 if frappe.utils.cint(data.get("active")) else 1
    if dtn == "Supplier" and "subcontractor" in data and HAS_SUBF:
        vals["sbi_subcontractor"] = 1 if frappe.utils.cint(data.get("subcontractor")) else 0
    if vals:
        frappe.db.set_value(dtn, nm, vals)
    # contacts: add / change; a removed row is only unlinked from this party (the Contact itself stays)
    if "contacts" in data:
        keep = []
        prim_set = False
        for c in data.get("contacts") or []:
            fn = (c.get("first_name") or "").strip()
            if not fn:
                continue
            mob = (c.get("mobile") or "").strip()
            em = (c.get("email") or "").strip()
            if em and ("@" not in em or "." not in em.split("@")[-1]):
                frappe.throw("Email " + em + " does not look right.")
            cn = c.get("name") or ""
            if cn and frappe.db.exists("Contact", cn):
                cd = frappe.get_doc("Contact", cn)
            else:
                cd = frappe.new_doc("Contact")
                cd.append("links", {"link_doctype": dtn, "link_name": nm})
            cd.first_name = fn
            cd.last_name = (c.get("last_name") or "").strip()
            cd.designation = (c.get("designation") or "").strip()
            prim = frappe.utils.cint(c.get("is_primary")) and not prim_set
            if prim:
                prim_set = True
            cd.is_primary_contact = 1 if prim else 0
            cd.set("email_ids", [])
            if em:
                cd.append("email_ids", {"email_id": em, "is_primary": 1})
            cd.set("phone_nos", [])
            if mob:
                cd.append("phone_nos", {"phone": mob, "is_primary_mobile_no": 1})
            cd.flags.ignore_permissions = True
            if cd.is_new():
                cd.insert()
            else:
                cd.save()
            keep.append(cd.name)
        for old in sql("""select c.name from `tabContact` c join `tabDynamic Link` dl on dl.parent = c.name and dl.parenttype = 'Contact'
                where dl.link_doctype = %s and dl.link_name = %s""", (dtn, nm)):
            if old[0] not in keep:
                frappe.db.sql("delete from `tabDynamic Link` where parent=%s and parenttype='Contact' and link_doctype=%s and link_name=%s", (old[0], dtn, nm))
        if dtn in ("Customer", "Supplier") and keep:
            pk = dtn.lower() + "_primary_contact"
            if frappe.get_meta(dtn).has_field(pk):
                pc = keep[0]
                for c in data.get("contacts") or []:
                    if frappe.utils.cint(c.get("is_primary")) and c.get("name") in keep:
                        pc = c.get("name")
                frappe.db.set_value(dtn, nm, pk, pc)
    frappe.get_doc({"doctype": "Comment", "comment_type": "Edit", "reference_doctype": dtn, "reference_name": nm,
        "content": "Details changed in Lite ERP Data Centre by " + user}).insert(ignore_permissions=True)
    out["ok"] = 1
    done = True

if act == "dc_company_files":
    cos = []
    for co in frappe.get_all("Company", fields=["name", "abbr"], order_by="name"):
        g = sql("""select a.gstin from `tabAddress` a join `tabDynamic Link` dl on dl.parent = a.name and dl.parenttype = 'Address'
            where dl.link_doctype = 'Company' and dl.link_name = %s and ifnull(a.gstin, '') != '' limit 1""", co.name)
        files = sql("""select name, file_name, file_url, file_size, creation, owner""" + (", ifnull(sbi_doc_category, 'Other') category" if frappe.get_meta("File").has_field("sbi_doc_category") else ", 'Other' category") +
            (", ifnull(sbi_protected, 0) protected, ifnull(sbi_crypto, '') crypto" if frappe.get_meta("File").has_field("sbi_crypto") else ", 0 protected, '' crypto") + """
            from `tabFile` where attached_to_doctype='Company' and attached_to_name=%s and is_folder=0 order by creation""", co.name, as_dict=1)
        for fl in files:
            fl["by"] = frappe.db.get_value("User", fl.owner, "full_name") or fl.owner
        cos.append({"name": co.name, "abbr": co.abbr, "gstin": g[0][0] if g else "", "files": files})
    out["companies"] = cos
    out["file_cats"] = COMPANY_FILE_CATS
    done = True

if act == "dc_access_get":
    users = sql("""select u.name, u.full_name, ifnull(e.name, '') employee, ifnull(e.designation, '') designation
        from `tabUser` u left join `tabEmployee` e on e.user_id = u.name and e.status = 'Active'
        where u.enabled = 1 and u.user_type = 'System User' and u.name not in ('Administrator', 'Guest')
        order by u.full_name""", as_dict=1)
    owners = []
    for r in sql("select parent from `tabHas Role` where role='Business Owner' and parenttype='User'"):
        owners.append(r[0])
    for u in users:
        u["level"] = "owner" if u.name in owners else (DC_ACCESS.get(u.name) or "")
    out["users"] = users
    done = True

if act == "dc_access_save":
    if not frappe.get_meta("System Settings").has_field("sbi_dc_access"):
        frappe.throw("Run the Lite ERP installer first (the access field is missing).")
    data = json.loads(fd.get("data") or "{}")
    keep = {}
    for k in data:
        lv = data.get(k) or ""
        if lv in ("view", "edit", "full") and frappe.db.exists("User", k):
            keep[k] = lv
    frappe.db.set_value("System Settings", "System Settings", "sbi_dc_access", json.dumps(keep))
    out["ok"] = 1
    out["count"] = len(keep)
    done = True

# ================================================================== files attached to a document (customer PO, quotation, drawings, other)
FILE_CATS = ["Customer PO", "Quotation", "Drawing", "Scanned copy", "Other"]
if act in ("doc_files", "doc_file_cat", "doc_file_del"):
    fdt = fd.get("doctype") or ""
    fnm = fd.get("name") or ""
    if not fdt or not fnm or not frappe.db.exists(fdt, fnm):
        frappe.throw("Open a saved document first.")
    fdoc = frappe.get_doc(fdt, fnm)
    dc_rec = fdt in ("Customer", "Supplier", "Lead", "Company")
    dc_need = 3 if fdt == "Company" else 1
    if fdt == "Company" and DC_LEVEL < 3:
        frappe.throw("Only the owner, or staff given full Data Centre access, can open SBI documents.")
    if not (dc_rec and DC_LEVEL >= dc_need) and not fdoc.has_permission("read"):
        frappe.throw("You cannot open " + fnm + ".")
    can_edit = fdoc.has_permission("write") or fdoc.has_permission("submit")
    if dc_rec:
        can_edit = DC_LEVEL >= (3 if fdt == "Company" else 2)
    if fdt == "Company":
        FILE_CATS = COMPANY_FILE_CATS
    elif dc_rec:
        FILE_CATS = PARTY_FILE_CATS
    has_cat = frappe.get_meta("File").has_field("sbi_doc_category")
    if act in ("doc_file_cat", "doc_file_del"):
        if not can_edit:
            frappe.throw("You cannot change the files of " + fnm + ".")
        fid = fd.get("file") or ""
        frow = frappe.db.get_value("File", fid, ["attached_to_doctype", "attached_to_name"], as_dict=1)
        if not frow or frow.attached_to_doctype != fdt or frow.attached_to_name != fnm:
            frappe.throw("That file is not attached to " + fnm + ".")
        if act == "doc_file_cat":
            cat = fd.get("category") or "Other"
            if cat not in FILE_CATS:
                cat = "Other"
            if has_cat:
                fvals = {"sbi_doc_category": cat}
                # a password-locked file arrives already encrypted in the browser; keep how to unlock it (never the password)
                if frappe.utils.cint(fd.get("protected")) and frappe.get_meta("File").has_field("sbi_crypto"):
                    cr = fd.get("crypto") or ""
                    if not cr.startswith("{") or "\"salt\"" not in cr or "\"iv\"" not in cr:
                        frappe.throw("The lock details of this file are missing.")
                    fvals["sbi_protected"] = 1
                    fvals["sbi_crypto"] = cr[:4000]
                frappe.db.set_value("File", fid, fvals, update_modified=False)
        else:
            frappe.delete_doc("File", fid, ignore_permissions=True)
    files = frappe.get_all("File", filters={"attached_to_doctype": fdt, "attached_to_name": fnm, "is_folder": 0},
        fields=["name", "file_name", "file_url", "is_private", "file_size", "creation", "owner"] + (["sbi_doc_category"] if has_cat else []) +
            (["sbi_protected", "sbi_crypto"] if frappe.get_meta("File").has_field("sbi_crypto") else []),
        order_by="creation asc")
    for fl in files:
        fl["category"] = (fl.get("sbi_doc_category") or "Other") if has_cat else "Other"
        fl["by"] = frappe.db.get_value("User", fl.owner, "full_name") or fl.owner
        fl["protected"] = frappe.utils.cint(fl.get("sbi_protected"))
        fl["crypto"] = fl.get("sbi_crypto") or ""
    out = {"files": files, "categories": FILE_CATS, "can_edit": 1 if can_edit else 0,
        "po_no": fdoc.get("po_no") or "", "po_date": str(fdoc.get("po_date") or "")}
    done = True

# ================================================================== any document: print options, rename the ID
RENAME_DTS = ["Sales Invoice", "Purchase Invoice", "Sales Order", "Purchase Order", "Quotation", "Payment Entry", "Journal Entry",
    "Delivery Note", "Purchase Receipt", "Material Request", "Lead", "Opportunity", "Project", "Customer", "Supplier", "Expense Claim",
    "Employee Advance", "Leave Application", "Attendance Request"]
if act == "doc_print_opts":
    dtn = fd.get("doctype") or ""
    nm = fd.get("name") or ""
    if not dtn or not nm or not frappe.db.exists(dtn, nm):
        frappe.throw("Open a saved document first.")
    pdoc = frappe.get_doc(dtn, nm)
    if not pdoc.has_permission("read"):
        frappe.throw("You cannot open " + nm + ".")
    meta = frappe.get_meta(dtn)
    fmts = []
    for r in frappe.get_all("Print Format", filters={"doc_type": dtn, "disabled": 0}, fields=["name"], order_by="name"):
        fmts.append(r.name)
    lhs = []
    lh_def = ""
    for r in frappe.get_all("Letter Head", filters={"disabled": 0}, fields=["name", "is_default"], order_by="is_default desc, name"):
        lhs.append(r.name)
        if r.is_default and not lh_def:
            lh_def = r.name
    ds = frappe.db.get_value(dtn, nm, "docstatus") if meta.is_submittable else 1
    title = ""
    if meta.title_field and meta.title_field != "name":
        title = str(frappe.db.get_value(dtn, nm, meta.title_field) or "")
    out = {"formats": fmts, "default_format": meta.default_print_format or (fmts[0] if fmts else "Standard"),
        "letterheads": lhs, "default_letterhead": lh_def, "docstatus": ds, "title": title,
        "draft_ok": frappe.utils.cint(frappe.db.get_single_value("Print Settings", "allow_print_for_draft")),
        "cancelled_ok": frappe.utils.cint(frappe.db.get_single_value("Print Settings", "allow_print_for_cancelled")),
        "can_rename": 1 if (dtn in RENAME_DTS and pdoc.has_permission("write")) else 0}
    done = True

if act == "doc_rename":
    dtn = fd.get("doctype") or ""
    old = fd.get("name") or ""
    new = (fd.get("new_name") or "").strip()
    if dtn not in RENAME_DTS:
        frappe.throw("Renaming " + dtn + " is not allowed here.")
    if not old or not frappe.db.exists(dtn, old):
        frappe.throw(dtn + " " + old + " not found.")
    if not frappe.get_doc(dtn, old).has_permission("write"):
        frappe.throw("You cannot change " + old + ".")
    if not new or new == old:
        frappe.throw("Type the new ID.")
    if len(new) > 140:
        frappe.throw("The new ID is too long.")
    for ch in ["%", "#", "?", "\\", "<", ">", "\"", "'"]:
        if ch in new:
            frappe.throw("The new ID cannot contain " + ch)
    if frappe.db.exists(dtn, new):
        frappe.throw(dtn + " " + new + " already exists.")
    if dtn == "Sales Invoice":
        # GST: invoice number up to 16 characters, letters, digits, / and - only, not starting with 0, / or -
        okc = True
        for ch in new:
            if not (ch.isalnum() or ch in "/-"):
                okc = False
        if len(new) > 16 or not okc or new[0] in "0/-":
            frappe.throw("For GST, a sales invoice number must be at most 16 characters: letters, digits, / and - only, and must not start with 0, / or -.")
        for fn in ["irn", "ewaybill"]:
            if frappe.get_meta("Sales Invoice").has_field(fn) and frappe.db.get_value("Sales Invoice", old, fn):
                frappe.throw(old + " already has an " + ("e-invoice (IRN)" if fn == "irn" else "e-way bill") + " with this number. It cannot be renamed.")
    newname = frappe.rename_doc(dtn, old, new, merge=False, ignore_permissions=True)
    frappe.get_doc({"doctype": "Comment", "comment_type": "Edit", "reference_doctype": dtn, "reference_name": newname,
        "content": "ID changed from " + old + " to " + newname + " in Lite ERP by " + user}).insert(ignore_permissions=True)
    out = {"name": newname}
    done = True

# ================================================================== PURCHASE: order -> invoice -> payment / journal entry -> Tally
# Tally hand-over: a voucher marked "Send" goes to Tally on the connector's next run, even when Tally Settings only brings Tally -> ERPNext
TALLY_DTS = ["Purchase Invoice", "Payment Entry", "Journal Entry", "Sales Invoice"]
TALLY_ON = frappe.db.exists("DocType", "Tally Settings") and frappe.get_meta("Purchase Invoice").has_field("tally_sync_status")
if act in ("po_board", "po_invoice", "pi_pay", "pi_jv", "tally_send", "tally_list"):
    def tally_cols(dt_name, alias, on=TALLY_ON):
        if not on or not frappe.get_meta(dt_name).has_field("tally_sync_status"):
            return "'' tally_status, '' tally_error, null tally_on, 0 from_tally"
        fr = "0"
        if frappe.get_meta(dt_name).has_field("tally_guid"):
            fr = "(ifnull(" + alias + ".tally_guid, '') != '')"
        if frappe.get_meta(dt_name).has_field("tally_voucher"):
            fr = "(" + fr + " or ifnull(" + alias + ".tally_voucher, '') != '')"
        return ("ifnull(" + alias + ".tally_sync_status, '') tally_status, ifnull(" + alias + ".tally_sync_error, '') tally_error, " +
            alias + ".tally_synced_on tally_on, " + fr + " from_tally")

    def tally_info(co, on=TALLY_ON):
        if not on:
            return {"on": 0}
        ts = frappe.get_doc("Tally Settings")
        tname = ""
        if ts.company == co:
            tname = ts.tally_company or ""
        for r in ts.get("companies") or []:
            if r.erpnext_company == co and frappe.utils.cint(r.enabled):
                tname = r.tally_company or tname
        seen = ts.last_heartbeat
        mins = None
        if seen:
            mins = int(frappe.utils.time_diff_in_seconds(frappe.utils.now_datetime(), seen) / 60)
        opts = frappe.db.get_value("Custom Field", {"dt": "Purchase Invoice", "fieldname": "tally_sync_status"}, "options") or ""
        return {"on": 1, "enabled": frappe.utils.cint(ts.enabled), "direction": ts.sync_direction or "Tally to ERPNext only",
            "tally_company": tname, "last_seen": str(seen or ""), "minutes": mins,
            "online": 1 if (mins is not None and mins < 15 and frappe.utils.cint(ts.tally_reachable)) else 0,
            "send_ready": 1 if "Send" in opts.split("\n") else 0, "error": ts.last_agent_error or ""}

    def acc_lists(co):
        banks = frappe.db.sql("""select name, account_type from `tabAccount` where company=%s and is_group=0 and ifnull(disabled, 0)=0
            and account_type in ('Bank', 'Cash') order by account_type desc, name""", co, as_dict=1)
        ledgers = []
        for r in frappe.db.sql("""select name from `tabAccount` where company=%s and is_group=0 and ifnull(disabled, 0)=0
                and ifnull(account_type, '') not in ('Payable', 'Receivable') order by name limit 3000""", co):
            ledgers.append(r[0])
        return {"banks": banks, "ledgers": ledgers}

    def pi_children(names, tc=tally_cols):
        pays = {}
        jvs = {}
        if not names:
            return [pays, jvs]
        for r in frappe.db.sql("""select per.reference_name inv, pe.name, pe.posting_date, per.allocated_amount amount, pe.paid_from account,
                pe.reference_no, pe.docstatus, """ + tc("Payment Entry", "pe") + """
                from `tabPayment Entry Reference` per join `tabPayment Entry` pe on pe.name = per.parent
                where per.reference_doctype='Purchase Invoice' and per.reference_name in %s and pe.docstatus < 2
                order by pe.posting_date, pe.creation""", (tuple(names),), as_dict=1):
            if r.inv not in pays:
                pays[r.inv] = []
            pays[r.inv].append(r)
        for r in frappe.db.sql("""select jea.reference_name inv, je.name, je.posting_date, jea.debit amount, ifnull(je.user_remark, '') remark,
                je.docstatus, """ + tc("Journal Entry", "je") + """
                from `tabJournal Entry Account` jea join `tabJournal Entry` je on je.name = jea.parent
                where jea.reference_type='Purchase Invoice' and jea.reference_name in %s and je.docstatus < 2
                order by je.posting_date, je.creation""", (tuple(names),), as_dict=1):
            if r.inv not in jvs:
                jvs[r.inv] = []
            jvs[r.inv].append(r)
        # journal entries made here without a bill link (added to the supplier balance) carry the bill in the remark
        for r in frappe.db.sql("""select je.name, je.posting_date, je.total_debit amount, ifnull(je.user_remark, '') remark, je.docstatus,
                ifnull(je.cheque_no, '') inv, """ + tc("Journal Entry", "je") + """
                from `tabJournal Entry` je where je.cheque_no in %s and je.docstatus < 2 and je.voucher_type='Journal Entry'
                and not exists (select 1 from `tabJournal Entry Account` x where x.parent = je.name and x.reference_name = je.cheque_no)""", (tuple(names),), as_dict=1):
            if r.inv not in jvs:
                jvs[r.inv] = []
            jvs[r.inv].append(r)
        return [pays, jvs]

if act == "po_board":
    if not project:
        frappe.throw("Pick a project.")
    pco = frappe.db.get_value("Project", project, "company") or company
    olist = sql("""select name, supplier party, transaction_date, base_grand_total grand_total, base_net_total net, per_billed, status, docstatus, company,
        ifnull(is_reverse_charge, 0) rcm from `tabPurchase Order` where docstatus < 2 and project=%s and not (docstatus = 0 and ifnull(supplier, '') = '')
        order by creation desc""", project, as_dict=1)
    has_sl = frappe.get_meta("Purchase Order Item").has_field("sbi_sl_no")
    for o in olist:
        o["lines"] = sql("select name, idx, " + ("ifnull(sbi_sl_no, '')" if has_sl else "''") + """ sl, description, qty, uom, rate, amount,
            ifnull(billed_amt, 0) billed from `tabPurchase Order Item` where parent=%s order by idx""", o.name, as_dict=1)
        for ln in o["lines"]:
            ln["description"] = frappe.utils.strip_html(ln.description or "")[:300]
            rate = frappe.utils.flt(ln.rate)
            ln["billed_qty"] = round(frappe.utils.flt(ln.billed) / rate, 3) if rate else 0
            ln["left_qty"] = max(0, round(frappe.utils.flt(ln.qty) - ln["billed_qty"], 3))
        o["invoices"] = []
    bills = sql("""select pi.name, pi.posting_date, pi.supplier party, ifnull(pi.bill_no, '') bill_no, pi.bill_date, pi.base_grand_total grand_total,
        pi.outstanding_amount, pi.status, pi.docstatus, pi.credit_to, ifnull(pi.sbi_stage, '') stage, ifnull(pi.is_reverse_charge, 0) rcm,
        (select max(pii.purchase_order) from `tabPurchase Invoice Item` pii where pii.parent = pi.name) po, """ + tally_cols("Purchase Invoice", "pi") + """
        from `tabPurchase Invoice` pi where pi.project=%s and pi.docstatus < 2 order by pi.posting_date desc, pi.creation desc limit 200""", project, as_dict=1)
    names = []
    for b in bills:
        names.append(b.name)
    ch = pi_children(names)
    other = []
    for b in bills:
        b["payments"] = ch[0].get(b.name, [])
        b["journals"] = ch[1].get(b.name, [])
        placed = False
        for o in olist:
            if b.po and b.po == o.name:
                o["invoices"].append(b)
                placed = True
        if not placed:
            other.append(b)
    out["orders"] = olist
    out["other"] = other
    out["company"] = pco
    out["can_pay"] = 1 if ok else 0
    if ok:
        out["acc"] = acc_lists(pco)
    out["tally"] = tally_info(pco)
    out["today"] = frappe.utils.nowdate()
    done = True

if act == "po_invoice":
    oname = fd.get("order") or ""
    if not oname or not frappe.db.exists("Purchase Order", oname):
        frappe.throw("Purchase order not found.")
    o = frappe.get_doc("Purchase Order", oname)
    if o.docstatus != 1:
        frappe.throw("Purchase order " + oname + " is not submitted yet. Open it and click Submit first.")
    bill_no = (fd.get("bill_no") or "").strip()
    bill_date = fd.get("bill_date") or ""
    post = fd.get("posting_date") or frappe.utils.nowdate()
    if not bill_no:
        frappe.throw("Type the supplier's invoice number.")
    if not bill_date:
        frappe.throw("Give the supplier's invoice date.")
    if bill_date > frappe.utils.nowdate():
        frappe.throw("The supplier's invoice date cannot be in the future.")
    dup = sql("select name from `tabPurchase Invoice` where supplier=%s and bill_no=%s and docstatus < 2 limit 1", (o.supplier, bill_no))
    if dup:
        frappe.throw("Supplier invoice " + bill_no + " of " + o.supplier + " is already entered as " + dup[0][0] + ".")
    want = {}
    for r in json.loads(fd.get("lines") or "[]"):
        want[r.get("row") or ""] = frappe.utils.flt(r.get("qty"))
    prj = o.get("project") or ""
    cc = frappe.db.get_value("Project", prj, "cost_center") if prj else ""
    inv = frappe.call("erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_invoice", source_name=oname)
    keep = []
    for it in inv.items:
        row = it.get("po_detail")
        if row not in want:
            continue
        qv = want[row]
        if qv <= 0:
            continue
        src = None
        for x in o.items:
            if x.name == row:
                src = x
        if src:
            rate = frappe.utils.flt(src.rate)
            left = frappe.utils.flt(src.qty) - (frappe.utils.flt(src.billed_amt) / rate if rate else 0)
            if qv > left + 0.001:
                frappe.throw("Line " + str(src.idx) + ": only " + str(round(left, 3)) + " is left to bill.")
        it.qty = qv
        it.stock_qty = qv * frappe.utils.flt(it.conversion_factor or 1)
        it.received_qty = qv
        it.amount = qv * frappe.utils.flt(it.rate)
        if cc:
            it.cost_center = cc
        if prj:
            it.project = prj
        keep.append(it)
    if not keep:
        frappe.throw("Give the quantity to bill on at least one line.")
    inv.set("items", keep)
    if frappe.get_meta("Purchase Invoice").has_field("is_reverse_charge"):
        inv.is_reverse_charge = frappe.utils.cint(o.get("is_reverse_charge"))
    inv.bill_no = bill_no[:140]
    inv.bill_date = bill_date
    inv.set_posting_time = 1
    inv.posting_date = post
    if prj:
        inv.project = prj
    if cc:
        for tx in inv.get("taxes") or []:
            tx.cost_center = cc
    if frappe.get_meta("Purchase Invoice").has_field("sbi_source_purchase_order"):
        inv.set("sbi_source_purchase_order", oname)
    inv.payment_terms_template = None
    inv.set("payment_schedule", [])
    inv.due_date = post if post > bill_date else bill_date
    inv.insert(ignore_permissions=True)
    if frappe.utils.cint(fd.get("submit")):
        inv.submit()
    out = {"name": inv.name, "doctype": "Purchase Invoice", "docstatus": inv.docstatus, "grand_total": inv.grand_total}
    done = True

if act in ("pi_pay", "pi_jv"):
    if not ok:
        frappe.throw("Only accounts users can record payments and journal entries.")
    iname = fd.get("invoice") or ""
    if not iname or not frappe.db.exists("Purchase Invoice", iname):
        frappe.throw("Purchase invoice not found.")
    pi = frappe.get_doc("Purchase Invoice", iname)
    if pi.docstatus != 1:
        frappe.throw("Purchase invoice " + iname + " is not submitted yet. Submit it first.")
    amt = frappe.utils.flt(fd.get("amount"))
    post = fd.get("posting_date") or frappe.utils.nowdate()
    if amt <= 0:
        frappe.throw("Give the amount.")
    prj = pi.get("project") or ""
    cc = (frappe.db.get_value("Project", prj, "cost_center") if prj else "") or pi.get("cost_center") or frappe.db.get_value("Company", pi.company, "cost_center")
    acc = fd.get("account") or ""
    if not acc or frappe.db.get_value("Account", acc, "company") != pi.company:
        frappe.throw("Choose the account of " + pi.company + ".")
    if act == "pi_pay":
        if amt > frappe.utils.flt(pi.outstanding_amount) + 0.5:
            frappe.throw("Only " + str(frappe.utils.flt(pi.outstanding_amount)) + " is still to pay on " + iname + ".")
        atype = frappe.db.get_value("Account", acc, "account_type")
        if atype not in ("Bank", "Cash"):
            frappe.throw("Pay from a bank or cash account.")
        ref_no = (fd.get("reference_no") or "").strip()
        ref_date = fd.get("reference_date") or post
        if atype == "Bank" and not ref_no:
            frappe.throw("Type the cheque / UTR / reference number of the bank payment.")
        pe = frappe.call("erpnext.accounts.doctype.payment_entry.payment_entry.get_payment_entry", dt="Purchase Invoice", dn=iname,
            party_amount=amt, bank_account=acc)
        pe.posting_date = post
        pe.paid_from = acc
        pe.paid_amount = amt
        pe.received_amount = amt
        pe.base_paid_amount = amt
        pe.base_received_amount = amt
        for rf in pe.references:
            if rf.reference_name == iname:
                rf.allocated_amount = amt
        pe.reference_no = ref_no or ("Cash " + iname)
        pe.reference_date = ref_date
        if atype == "Cash" and frappe.db.exists("Mode of Payment", "Cash"):
            pe.mode_of_payment = "Cash"
        if prj and frappe.get_meta("Payment Entry").has_field("project"):
            pe.project = prj
        if cc and frappe.get_meta("Payment Entry").has_field("cost_center"):
            pe.cost_center = cc
        rem = (fd.get("remark") or "").strip()
        pe.remarks = (rem + " | " if rem else "") + "Paid to " + pi.supplier + " against " + iname + (" (bill " + pi.bill_no + ")" if pi.bill_no else "")
        pe.insert(ignore_permissions=True)
        if frappe.utils.cint(fd.get("submit")):
            pe.submit()
        out = {"name": pe.name, "doctype": "Payment Entry", "docstatus": pe.docstatus}
    else:
        side = fd.get("side") or "less"
        if acc == pi.credit_to:
            frappe.throw("Choose the other account (not the supplier's payable account).")
        if side == "less" and amt > frappe.utils.flt(pi.outstanding_amount) + 0.5:
            frappe.throw("Only " + str(frappe.utils.flt(pi.outstanding_amount)) + " is outstanding on " + iname + ".")
        rem = (fd.get("remark") or "").strip()
        if not rem:
            frappe.throw("Write what this entry is for (e.g. TDS 2% deducted).")
        je = frappe.new_doc("Journal Entry")
        je.voucher_type = "Journal Entry"
        je.company = pi.company
        je.posting_date = post
        je.cheque_no = iname
        je.cheque_date = post
        je.user_remark = rem + " - " + pi.supplier + " bill " + (pi.bill_no or iname) + " (" + iname + ")"
        sup = {"account": pi.credit_to, "party_type": "Supplier", "party": pi.supplier, "cost_center": cc}
        oth = {"account": acc, "cost_center": cc}
        if prj:
            sup["project"] = prj
            oth["project"] = prj
        if side == "less":
            sup["debit_in_account_currency"] = amt
            sup["reference_type"] = "Purchase Invoice"
            sup["reference_name"] = iname
            oth["credit_in_account_currency"] = amt
        else:
            oth["debit_in_account_currency"] = amt
            sup["credit_in_account_currency"] = amt
        je.append("accounts", sup)
        je.append("accounts", oth)
        je.insert(ignore_permissions=True)
        if frappe.utils.cint(fd.get("submit")):
            je.submit()
        out = {"name": je.name, "doctype": "Journal Entry", "docstatus": je.docstatus}
    done = True

if act == "tally_send":
    if not ok:
        frappe.throw("Only accounts users can send vouchers to Tally.")
    if not TALLY_ON:
        frappe.throw("The Tally connector is not set up on this site.")
    ti = tally_info(company or frappe.db.get_default("company"))
    if not ti.get("send_ready"):
        frappe.throw("Run the Lite ERP update once more (the Send to Tally option is not set up).")
    sent = []
    skipped = []
    for pair in json.loads(fd.get("docs") or "[]"):
        dtn = pair[0]
        nm = pair[1]
        if dtn not in TALLY_DTS or not frappe.db.exists(dtn, nm):
            continue
        row = frappe.db.get_value(dtn, nm, ["docstatus", "tally_sync_status", "company"], as_dict=1)
        fromt = False
        if frappe.get_meta(dtn).has_field("tally_guid") and frappe.db.get_value(dtn, nm, "tally_guid"):
            fromt = True
        if frappe.get_meta(dtn).has_field("tally_voucher") and frappe.db.get_value(dtn, nm, "tally_voucher"):
            fromt = True
        if row.docstatus != 1:
            skipped.append(nm + ": submit it first")
        elif fromt:
            skipped.append(nm + ": came from Tally")
        elif row.tally_sync_status == "Synced":
            skipped.append(nm + ": already in Tally")
        else:
            frappe.db.set_value(dtn, nm, {"tally_sync_status": "Send", "tally_sync_error": ""}, update_modified=False)
            sent.append(nm)
    out = {"queued": sent, "skipped": skipped}
    done = True

if act == "tally_list":
    if not ok:
        frappe.throw("Only accounts users can send vouchers to Tally.")
    co = company or frappe.db.get_default("company")
    fdt = fd.get("from_date") or frappe.utils.add_days(frappe.utils.nowdate(), -30)
    tdt = fd.get("to_date") or frappe.utils.nowdate()
    pp = {"c": co, "f": fdt, "t": tdt}
    rows = []
    if TALLY_ON:
        for r in sql("""select 'Purchase Invoice' dt, pi.name, pi.posting_date, pi.supplier party, pi.base_grand_total amount, ifnull(pi.bill_no, '') ref,
                ifnull(pi.project, '') project, pi.docstatus, """ + tally_cols("Purchase Invoice", "pi") + """ from `tabPurchase Invoice` pi
                where pi.company=%(c)s and pi.docstatus=1 and pi.posting_date between %(f)s and %(t)s""", pp, as_dict=1):
            rows.append(r)
        for r in sql("""select 'Payment Entry' dt, pe.name, pe.posting_date, pe.party, pe.base_paid_amount amount, ifnull(pe.reference_no, '') ref,
                ifnull(pe.project, '') project, pe.docstatus, """ + tally_cols("Payment Entry", "pe") + """ from `tabPayment Entry` pe
                where pe.company=%(c)s and pe.docstatus=1 and pe.payment_type='Pay' and pe.party_type='Supplier' and pe.posting_date between %(f)s and %(t)s""", pp, as_dict=1):
            rows.append(r)
        for r in sql("""select 'Journal Entry' dt, je.name, je.posting_date, (select max(x.party) from `tabJournal Entry Account` x where x.parent=je.name
                and x.party_type='Supplier') party, je.total_debit amount, ifnull(je.user_remark, '') ref, '' project, je.docstatus,
                """ + tally_cols("Journal Entry", "je") + """ from `tabJournal Entry` je
                where je.company=%(c)s and je.docstatus=1 and je.posting_date between %(f)s and %(t)s
                and exists (select 1 from `tabJournal Entry Account` x where x.parent=je.name and x.party_type='Supplier')""", pp, as_dict=1):
            rows.append(r)
    keep = []
    for r in rows:
        if not frappe.utils.cint(r.from_tally):
            r["ref"] = (r.ref or "")[:120]
            keep.append(r)
    keep = sorted(keep, key=lambda x: (str(x.posting_date), x.name), reverse=True)
    out = {"rows": keep[:500], "tally": tally_info(co), "from_date": fdt, "to_date": tdt}
    done = True

# ================================================================== STAFF (my attendance, my requests, my details) + HR employees / approvals
DEFAULT_PW = "Sbi@123"
MOD_ROLES = {"hr": ["HR User"], "sales": ["Sales User"], "crm": ["SBI CRM", "Sales User"], "purchase": ["Purchase User"], "projects": ["Projects User"],
    "accounts": ["Accounts User"], "attendance": []}
# staff with no login: suggest a user id each, then give them an "Attendance only" login (SBI Office punch app) in one go
if act == "hr_login_suggest":
    taken = [(x[0] or "").lower() for x in sql("select username from `tabUser` where ifnull(username, '')!=''")]
    rows = []
    for e in sql("""select name, employee_name, first_name, ifnull(cell_number, '') mobile, ifnull(designation, '') designation from `tabEmployee`
            where status='Active' and ifnull(user_id, '')='' and company=%s""" + NO_TEST + """ order by employee_name""", company, as_dict=1):
        base = "".join([ch for ch in (e.first_name or e.employee_name or e.name).strip().lower().split(" ")[0] if ch.isalnum()]) or "staff"
        if len(base) < 3:
            base = "".join([ch for ch in (e.employee_name or "").lower() if ch.isalnum()])[:12] or "staff"
        u = base
        k = 1
        while u in taken:
            k += 1
            u = base + str(k)
        taken.append(u)
        e.username = u
        e.link_user = ""
        rows.append(e)
    # logins that exist but are not linked to any employee (often the same person): offer to link them instead of a new login
    free = sql("""select u.name, ifnull(u.username, '') username, ifnull(u.full_name, '') full_name from `tabUser` u
        where u.enabled=1 and u.user_type='System User' and u.name not in ('Administrator', 'Guest')
        and not exists (select 1 from `tabEmployee` e where e.user_id = u.name) order by u.full_name""", as_dict=1)
    cand = []
    for e in rows:
        en = "".join([ch for ch in (e.employee_name or "").lower() if ch.isalpha()])
        for fu in free:
            un = "".join([ch for ch in (fu.full_name or fu.username or "").lower() if ch.isalpha()])
            if not en or not un:
                continue
            sc = 0
            if un == en:
                sc = 3
            elif len(en) >= 4 and len(un) >= 4 and (un.startswith(en) or en.startswith(un)):
                sc = 2
            else:
                k = 0
                while k < len(un) and k < len(en) and un[k] == en[k]:
                    k += 1
                if k >= 6:
                    sc = 1
            if sc:
                cand.append([sc, e.name, fu.name])
    cand = sorted(cand, key=lambda x: -x[0])
    used_e = []
    used_u = []
    for c in cand:
        if c[1] in used_e or c[2] in used_u:
            continue
        used_e.append(c[1])
        used_u.append(c[2])
        for e in rows:
            if e.name == c[1]:
                e.link_user = c[2]
    out = {"rows": rows, "default_pw": DEFAULT_PW, "free_users": free}
    done = True

if act == "hr_bulk_login":
    made = []
    for r in json.loads(fd.get("rows") or "[]"):
        en = r.get("employee") or ""
        uname = (r.get("username") or "").strip().lower()
        if not en or not uname or not frappe.db.exists("Employee", en):
            continue
        for ch in uname:
            if not (ch.isalnum() or ch in "._-"):
                frappe.throw("User id " + uname + ": only letters, numbers, dot, dash and underscore.")
        emp = frappe.get_doc("Employee", en)
        if emp.user_id:
            continue
        lu = r.get("link_user") or ""
        if lu:
            # an existing login: link it, and make sure it can punch
            if not frappe.db.exists("User", lu):
                frappe.throw("Login " + lu + " not found.")
            other = frappe.db.get_value("Employee", {"user_id": lu}, "name")
            if other:
                frappe.throw("Login " + lu + " already belongs to employee " + other + ".")
            uu = frappe.get_doc("User", lu)
            have = [x.role for x in uu.get("roles") or []]
            add = [rl for rl in STAFF_ROLES if rl not in have and frappe.db.exists("Role", rl)]
            if add:
                for rl in add:
                    uu.append("roles", {"role": rl})
                uu.flags.ignore_permissions = True
                uu.save(ignore_permissions=True)
            frappe.db.set_value("Employee", emp.name, "user_id", lu)
            made.append({"employee": emp.name, "name": emp.employee_name, "username": uu.username or lu, "linked": 1})
            continue
        if frappe.db.get_value("User", {"username": uname}, "name") or frappe.db.exists("User", uname + "@staff.shiv-bharat.com"):
            frappe.throw("User id " + uname + " is already taken – change it.")
        u = frappe.new_doc("User")
        u.email = uname + "@staff.shiv-bharat.com"
        u.first_name = emp.first_name or emp.employee_name
        u.last_name = emp.last_name or ""
        u.username = uname
        u.enabled = 1
        u.user_type = "System User"
        u.send_welcome_email = 0
        if emp.get("cell_number") and u.meta.has_field("mobile_no") and not frappe.db.exists("User", {"mobile_no": emp.cell_number}):
            u.mobile_no = emp.cell_number
        if frappe.db.exists("Workspace", "Lite ERP") and u.meta.has_field("default_workspace"):
            u.default_workspace = "Lite ERP"
        u.new_password = DEFAULT_PW
        if u.meta.has_field("sbi_must_change_password"):
            u.sbi_must_change_password = 1
        for rl in STAFF_ROLES:
            if frappe.db.exists("Role", rl):
                u.append("roles", {"role": rl})
        u.flags.ignore_password_policy = True
        u.insert(ignore_permissions=True)
        frappe.db.set_value("Employee", emp.name, "user_id", u.name)
        made.append({"employee": emp.name, "name": emp.employee_name, "username": uname})
    out = {"made": made, "default_pw": DEFAULT_PW}
    done = True

SELF_FIELDS = ["cell_number", "personal_email", "current_address", "permanent_address", "date_of_birth", "blood_group", "marital_status",
    "person_to_be_contacted", "emergency_phone_number", "relation", "bank_name", "bank_ac_no", "ifsc_code"]
HR_FIELDS = ["employee_number", "first_name", "middle_name", "last_name", "gender", "date_of_birth", "date_of_joining", "company", "designation",
    "department", "cell_number", "personal_email", "company_email", "status", "relieving_date", "reason_for_leaving", "reports_to",
    "current_address", "permanent_address", "blood_group", "marital_status", "person_to_be_contacted", "emergency_phone_number", "relation",
    "bank_name", "bank_ac_no", "ifsc_code", "ctc", "salary_mode"]
EMETA = frappe.get_meta("Employee")
CR_DT = "SBI Employee Change Request"

def_sd = 1
if frappe.get_meta("HR Settings").has_field("sbi_salary_start_day"):
    def_sd = max(1, min(28, frappe.utils.cint(frappe.db.get_single_value("HR Settings", "sbi_salary_start_day")) or 1))
SAL_FROM = ""
SAL_TO = ""
if act in ("me_home", "emp_month"):
    back = frappe.utils.cint(fd.get("back"))
    base = frappe.utils.add_months(frappe.utils.nowdate(), -back)
    if def_sd == 1:
        SAL_FROM = str(frappe.utils.get_first_day(base))
    else:
        if frappe.utils.getdate(base).day < def_sd:
            base = frappe.utils.add_months(base, -1)
        SAL_FROM = str(base)[:8] + ("0" + str(def_sd))[-2:]
    SAL_TO = str(frappe.utils.add_days(frappe.utils.add_months(SAL_FROM, 1), -1))
    if fd.get("from_date") and fd.get("to_date") and act == "emp_month" and fd.get("custom"):
        SAL_FROM = fd.get("from_date")
        SAL_TO = fd.get("to_date")

CK_COLS = "name, log_type, time, latitude, longitude"
ckm = frappe.get_meta("Employee Checkin")
for pair in [["sbi_distance", "distance", "0"], ["sbi_within", "within", "1"], ["sbi_photo", "photo", "''"], ["sbi_address", "address", "''"],
        ["sbi_remarks", "remarks", "''"], ["sbi_accuracy", "accuracy", "0"]]:
    if ckm.has_field(pair[0]):
        CK_COLS = CK_COLS + ", ifnull(" + pair[0] + ", " + pair[2] + ") " + pair[1]

if act in ("me_home", "emp_month"):
    EMPN = ME.name if act == "me_home" and ME else (fd.get("employee") or "")
    if not EMPN:
        frappe.throw("Your login is not linked to an employee. Ask HR to put your login in your Employee record.")
    einfo = frappe.db.get_value("Employee", EMPN, ["name", "employee_name", "employee_number", "designation", "department", "company", "image",
        "cell_number", "date_of_joining", "status", "user_id", "holiday_list"], as_dict=1)
    if not einfo:
        frappe.throw("Employee " + EMPN + " not found.")
    if EMETA.has_field("sbi_face_front"):
        for k in ["sbi_face_front", "sbi_face_left", "sbi_face_right"]:
            einfo[k] = frappe.db.get_value("Employee", EMPN, k) or ""
    inn = ""
    if frappe.get_meta("HR Settings").has_field("sbi_office_in_time"):
        tv = str(frappe.db.get_single_value("HR Settings", "sbi_office_in_time") or "").split(":")
        if tv[0]:
            inn = ("0" + tv[0])[-2:] + ":" + (tv[1] if len(tv) > 1 else "00")[:2]
    grace = frappe.utils.cint(frappe.db.get_single_value("HR Settings", "sbi_late_grace")) if frappe.get_meta("HR Settings").has_field("sbi_late_grace") else 0
    punches = sql("select " + CK_COLS + " from `tabEmployee Checkin` where employee=%s and date(time) between %s and %s order by time", (EMPN, SAL_FROM, SAL_TO), as_dict=1)
    days = {}
    order = []
    for p in punches:
        dkey = str(p.time)[:10]
        if dkey not in days:
            days[dkey] = {"d": dkey, "first_in": "", "last_out": "", "hours": 0.0, "late": 0, "outside": 0, "punches": []}
            order.append(dkey)
        dd = days[dkey]
        t5 = str(p.time)[11:16]
        if p.log_type == "IN" and not dd["first_in"]:
            dd["first_in"] = t5
            if inn and str(p.time)[11:16] > str(frappe.utils.add_to_date(frappe.utils.get_datetime(dkey + " " + inn + ":00"), minutes=grace))[11:16]:
                dd["late"] = 1
        if p.log_type == "OUT":
            dd["last_out"] = t5
        if p.get("within") == 0:
            dd["outside"] = dd["outside"] + 1
        p["t"] = t5
        p["time"] = str(p.time)
        dd["punches"].append(p)
    tot_h = 0.0
    late_n = 0
    for dkey in order:
        dd = days[dkey]
        if dd["first_in"] and dd["last_out"] and dd["last_out"] > dd["first_in"]:
            dd["hours"] = round(frappe.utils.time_diff_in_hours(dkey + " " + dd["last_out"] + ":00", dkey + " " + dd["first_in"] + ":00"), 2)
            tot_h = tot_h + dd["hours"]
        late_n = late_n + dd["late"]
    att = sql("""select attendance_date d, status, ifnull(leave_type, '') leave_type from `tabAttendance` where employee=%s and docstatus=1
        and attendance_date between %s and %s""", (EMPN, SAL_FROM, SAL_TO), as_dict=1)
    for a in att:
        dkey = str(a.d)
        if dkey not in days:
            days[dkey] = {"d": dkey, "first_in": "", "last_out": "", "hours": 0.0, "late": 0, "outside": 0, "punches": []}
            order.append(dkey)
        days[dkey]["att"] = a.status + ((" – " + a.leave_type) if a.leave_type else "")
    hols = []
    hl = einfo.holiday_list or frappe.db.get_value("Company", einfo.company, "default_holiday_list")
    if hl:
        for h in sql("select holiday_date, description from `tabHoliday` where parent=%s and holiday_date between %s and %s", (hl, SAL_FROM, SAL_TO), as_dict=1):
            hols.append({"d": str(h.holiday_date), "description": frappe.utils.strip_html(h.description or "").strip()})
    # Sundays are weekly off
    have_h = {}
    for h in hols:
        have_h[h["d"]] = 1
    sd = frappe.utils.getdate(SAL_FROM)
    while str(sd) <= SAL_TO:
        if sd.weekday() == 6 and str(sd) not in have_h:
            hols.append({"d": str(sd), "description": "Sunday (week off)"})
        sd = frappe.utils.add_days(sd, 1)
    order.sort()
    order.reverse()
    out["employee"] = einfo
    out["from_date"] = SAL_FROM
    out["to_date"] = SAL_TO
    day_rows = []
    n_present = 0
    for k in order:
        day_rows.append(days[k])
        if days[k]["first_in"] or (days[k].get("att") or "").startswith("Present") or (days[k].get("att") or "").startswith("Work"):
            n_present = n_present + 1
    out["days"] = day_rows
    out["holidays"] = hols
    out["summary"] = {"present": n_present, "hours": round(tot_h, 2), "late": late_n}
    out["leaves"] = sql("""select name, leave_type, from_date, to_date, total_leave_days, status, docstatus, ifnull(description, '') description, posting_date
        from `tabLeave Application` where employee=%s and docstatus < 2 order by from_date desc limit 30""", EMPN, as_dict=1)
    arm = frappe.get_meta("Attendance Request")
    out["att_requests"] = sql("""select name, from_date, to_date, reason, ifnull(explanation, '') explanation, half_day, docstatus""" +
        (", ifnull(sbi_status, '') sbi_status, ifnull(sbi_hr_remarks, '') hr_remarks" if arm.has_field("sbi_status") else ", '' sbi_status, '' hr_remarks") +
        """ from `tabAttendance Request` where employee=%s and docstatus < 2 order by from_date desc limit 30""", EMPN, as_dict=1)
    out["changes"] = sql("select name, status, summary, creation, ifnull(hr_remarks, '') hr_remarks from `tab" + CR_DT +
        "` where employee=%s order by creation desc limit 10", EMPN, as_dict=1) if frappe.db.exists("DocType", CR_DT) else []
    out["slips"] = sql("""select name, start_date, end_date, net_pay, status from `tabSalary Slip` where employee=%s and docstatus=1
        order by start_date desc limit 6""", EMPN, as_dict=1) if frappe.db.exists("DocType", "Salary Slip") else []
    out["leave_types"] = frappe.get_all("Leave Type", pluck="name", order_by="name asc") if frappe.db.exists("DocType", "Leave Type") else []
    out["leave_types_free"] = frappe.get_all("Leave Type", filters=[["Leave Type", "is_lwp", "=", 1]], pluck="name") + frappe.get_all("Leave Type", filters=[["Leave Type", "allow_negative", "=", 1], ["Leave Type", "is_lwp", "=", 0]], pluck="name") if frappe.db.exists("DocType", "Leave Type") else []
    reasons = []
    rdf = arm.get_field("reason")
    if rdf and rdf.options:
        for o in rdf.options.split("\n"):
            if o.strip():
                reasons.append(o.strip())
    out["att_reasons"] = reasons
    lb = []
    if frappe.db.exists("DocType", "Leave Allocation"):
        for la in sql("""select leave_type, sum(total_leaves_allocated) alloc from `tabLeave Allocation` where employee=%s and docstatus=1
                and %s between from_date and to_date group by leave_type""", (EMPN, frappe.utils.nowdate()), as_dict=1):
            used = sql("""select ifnull(sum(total_leave_days), 0) from `tabLeave Application` where employee=%s and leave_type=%s and docstatus=1
                and status='Approved' and from_date >= (select min(from_date) from `tabLeave Allocation` where employee=%s and leave_type=%s and docstatus=1
                and %s between from_date and to_date)""", (EMPN, la.leave_type, EMPN, la.leave_type, frappe.utils.nowdate()))[0][0]
            lb.append({"leave_type": la.leave_type, "allocated": frappe.utils.flt(la.alloc), "used": frappe.utils.flt(used),
                "left": frappe.utils.flt(la.alloc) - frappe.utils.flt(used)})
    out["leave_balance"] = lb
    done = True

if act == "me_att_req":
    if not ME:
        frappe.throw("Your login is not linked to an employee.")
    fdt = fd.get("from_date") or ""
    tdt = fd.get("to_date") or fdt
    if not fdt:
        frappe.throw("Choose the date.")
    if tdt < fdt:
        frappe.throw("The To date is before the From date.")
    reason = fd.get("reason") or "On Duty"
    if not (fd.get("explanation") or "").strip():
        frappe.throw("Write a short reason (what work, where).")
    doc = frappe.get_doc({"doctype": "Attendance Request", "employee": ME.name, "company": ME.company, "from_date": fdt, "to_date": tdt,
        "reason": reason, "explanation": (fd.get("explanation") or "")[:1000], "half_day": 1 if fd.get("half_day") in ("1", 1, "true") else 0})
    if doc.half_day:
        doc.half_day_date = fdt
    if frappe.get_meta("Attendance Request").has_field("sbi_status"):
        doc.sbi_status = "Pending"
    doc.insert(ignore_permissions=True)
    out = {"name": doc.name}
    done = True

if act == "me_leave_req":
    if not ME:
        frappe.throw("Your login is not linked to an employee.")
    fdt = fd.get("from_date") or ""
    tdt = fd.get("to_date") or fdt
    if not fdt or not fd.get("leave_type"):
        frappe.throw("Choose the leave type and the date.")
    if tdt < fdt:
        frappe.throw("The To date is before the From date.")
    doc = frappe.get_doc({"doctype": "Leave Application", "employee": ME.name, "company": ME.company, "leave_type": fd.get("leave_type"),
        "from_date": fdt, "to_date": tdt, "description": (fd.get("description") or "")[:1000], "status": "Open",
        "half_day": 1 if fd.get("half_day") in ("1", 1, "true") else 0, "posting_date": frappe.utils.nowdate()})
    if doc.half_day:
        doc.half_day_date = fdt
    appr = frappe.db.get_value("Employee", ME.name, "leave_approver")
    if not appr:
        ha = sql("""select hr.parent from `tabHas Role` hr join `tabUser` u on u.name = hr.parent where hr.parenttype='User'
            and hr.role='HR Manager' and u.enabled=1 and u.name not in ('Administrator', %s) order by u.creation limit 1""", user)
        appr = ha[0][0] if ha else ""
    if appr:
        doc.leave_approver = appr
    doc.insert(ignore_permissions=True)
    out = {"name": doc.name}
    done = True

if act == "me_cancel_req":
    if not ME:
        frappe.throw("Your login is not linked to an employee.")
    kind = fd.get("kind")
    nm = fd.get("name")
    dt_ = "Attendance Request" if kind == "att" else ("Leave Application" if kind == "leave" else CR_DT)
    row = frappe.db.get_value(dt_, nm, ["employee", "docstatus"], as_dict=1)
    if not row or row.employee != ME.name:
        frappe.throw("This request is not yours.")
    if row.docstatus:
        frappe.throw("Already approved or rejected – it cannot be withdrawn.")
    if dt_ == CR_DT and frappe.db.get_value(CR_DT, nm, "status") != "Pending":
        frappe.throw("Already approved or rejected – it cannot be withdrawn.")
    frappe.delete_doc(dt_, nm, ignore_permissions=True)
    out = {"deleted": nm}
    done = True

if act == "me_profile":
    if not ME:
        frappe.throw("Your login is not linked to an employee.")
    flds = []
    fdefs = []
    for f in SELF_FIELDS:
        if EMETA.has_field(f):
            flds.append(f)
            df = EMETA.get_field(f)
            fdefs.append({"fieldname": f, "label": df.label, "fieldtype": df.fieldtype, "options": df.options or ""})
    out["employee"] = frappe.db.get_value("Employee", ME.name, ["name", "employee_name", "employee_number", "image", "designation", "department"] + flds, as_dict=1)
    out["fields"] = fdefs
    out["pending"] = frappe.db.exists(CR_DT, {"employee": ME.name, "status": "Pending"}) if frappe.db.exists("DocType", CR_DT) else None
    done = True

if act == "me_profile_save":
    if not ME:
        frappe.throw("Your login is not linked to an employee.")
    if not frappe.db.exists("DocType", CR_DT):
        frappe.throw("Run the Lite ERP installer again (change requests are not set up).")
    vals = json.loads(fd.get("values") or "{}")
    selfs = []
    for f in SELF_FIELDS:
        if EMETA.has_field(f):
            selfs.append(f)
    cur = frappe.db.get_value("Employee", ME.name, selfs, as_dict=1) or {}
    changes = {}
    for k in vals:
        if k in SELF_FIELDS and EMETA.has_field(k) and str(vals[k] or "").strip() != str(cur.get(k) or "").strip():
            changes[k] = str(vals[k] or "").strip()
    photo = fd.get("photo") or ""
    if not changes and not photo:
        frappe.throw("Nothing was changed.")
    labels = []
    for k in changes:
        labels.append(EMETA.get_field(k).label)
    if photo:
        labels.append("Photo")
    cr = frappe.get_doc({"doctype": CR_DT, "employee": ME.name, "employee_name": ME.employee_name, "status": "Pending",
        "changes": json.dumps(changes), "summary": "Change: " + ", ".join(labels)})
    cr.insert(ignore_permissions=True)
    if photo and "," in photo:
        pf_ = frappe.get_doc({"doctype": "File", "file_name": ME.name + "-photo-request.jpg", "attached_to_doctype": CR_DT, "attached_to_name": cr.name,
            "content": photo.split(",", 1)[1], "decode": True, "is_private": 1})
        pf_.flags.ignore_permissions = True
        pf_.insert(ignore_permissions=True)
        frappe.db.set_value(CR_DT, cr.name, "new_photo", pf_.file_url)
    out = {"name": cr.name}
    done = True

if act == "set_password":
    pw = fd.get("new_password") or ""
    if len(pw) < 8:
        frappe.throw("The new password must have at least 8 letters / numbers.")
    if pw == DEFAULT_PW:
        frappe.throw("Choose a new password, not the default one.")
    hasd = False
    hasa = False
    for ch in pw:
        if ch.isdigit():
            hasd = True
        if ch.isalpha():
            hasa = True
    if not (hasd and hasa):
        frappe.throw("Use letters and numbers in the password (for example Ravi@4521).")
    u = frappe.get_doc("User", user)
    u.new_password = pw
    if u.meta.has_field("sbi_must_change_password"):
        u.sbi_must_change_password = 0
    u.flags.ignore_password_policy = True
    u.save(ignore_permissions=True)
    out = {"changed": 1}
    done = True

# ---------------------------------------------------------------- HR: employees
if act == "emp_list":
    qq = "%" + (fd.get("q") or "") + "%"
    out["employees"] = sql("""select name, employee_name, ifnull(employee_number, '') employee_number, ifnull(designation, '') designation,
        ifnull(department, '') department, status, ifnull(user_id, '') user_id, ifnull(image, '') image, ifnull(cell_number, '') cell_number,
        date_of_joining, company from `tabEmployee` where (employee_name like %s or name like %s or ifnull(employee_number, '') like %s
        or ifnull(cell_number, '') like %s)""" + NO_TEST + """ order by status='Active' desc, employee_name limit 500""", (qq, qq, qq, qq), as_dict=1)
    today = frappe.utils.nowdate()
    tk = {}
    for t in sql("""select employee, min(case when log_type='IN' then time end) first_in, max(case when log_type='OUT' then time end) last_out,
            substring_index(group_concat(log_type order by time desc separator '|'), '|', 1) last_type, count(name) n
            from `tabEmployee Checkin` where date(time)=%s group by employee""", today, as_dict=1):
        tk[t.employee] = t
    lv = {}
    for l in sql("""select employee, leave_type, status from `tabLeave Application` where docstatus < 2 and status in ('Open', 'Approved')
            and %s between from_date and to_date""", today, as_dict=1):
        lv[l.employee] = l
    for l in sql("""select employee, reason from `tabAttendance Request` where docstatus = 1 and %s between from_date and to_date""", today, as_dict=1):
        if l.employee not in lv:
            lv[l.employee] = {"leave_type": l.reason, "status": "Request"}
    inn = ""
    if frappe.get_meta("HR Settings").has_field("sbi_office_in_time"):
        tv = str(frappe.db.get_single_value("HR Settings", "sbi_office_in_time") or "").split(":")
        if tv[0]:
            gr = frappe.utils.cint(frappe.db.get_single_value("HR Settings", "sbi_late_grace"))
            inn = str(frappe.utils.add_to_date(frappe.utils.get_datetime(today + " " + ("0" + tv[0])[-2:] + ":" + (tv[1] if len(tv) > 1 else "00")[:2] + ":00"), minutes=gr))[11:16]
    for e in out["employees"]:
        e["username"] = frappe.db.get_value("User", e.user_id, "username") if e.user_id else ""
        t = tk.get(e.name)
        e["first_in"] = str(t.first_in or "")[11:16] if t else ""
        e["last_out"] = str(t.last_out or "")[11:16] if t else ""
        e["last_type"] = t.last_type if t else ""
        e["late"] = 1 if (inn and e["first_in"] and e["first_in"] > inn) else 0
        e["leave"] = (lv[e.name]["leave_type"] + (" (to approve)" if lv[e.name]["status"] == "Open" else "")) if e.name in lv else ""
    arm = frappe.get_meta("Attendance Request")
    att_pend = sql("select count(*) from `tabAttendance Request` where docstatus=0" + (" and ifnull(sbi_status, '') != 'Rejected'" if arm.has_field("sbi_status") else ""))[0][0]
    out["pending"] = {"att": att_pend, "leave": frappe.db.count("Leave Application", {"docstatus": 0, "status": "Open"}),
        "change": frappe.db.count(CR_DT, {"status": "Pending"}) if frappe.db.exists("DocType", CR_DT) else 0}
    done = True

# HR: reset a staff login to the default password; the person must set a new one at the next login
if act == "emp_reset_pw":
    en = fd.get("employee") or ""
    uid = frappe.db.get_value("Employee", en, "user_id") if en else ""
    if not uid or not frappe.db.exists("User", uid):
        frappe.throw("This employee has no login yet. Give a login first (Login section, then Save employee).")
    if uid in ("Administrator", "Guest"):
        frappe.throw("This login cannot be reset here.")
    if "Business Owner" in [x[0] for x in sql("select role from `tabHas Role` where parenttype='User' and parent=%s", uid)] and not ok:
        frappe.throw("Only Administrator can reset the owner's password.")
    u = frappe.get_doc("User", uid)
    u.enabled = 1
    u.new_password = DEFAULT_PW
    if u.meta.has_field("sbi_must_change_password"):
        u.sbi_must_change_password = 1
    if not u.username:
        base = "".join([ch for ch in (u.first_name or "staff").lower() if ch.isalnum()]) or "staff"
        un = base
        k = 1
        while frappe.db.get_value("User", {"username": un, "name": ["!=", u.name]}, "name"):
            k = k + 1
            un = base + str(k)
        u.username = un
    have = [x.role for x in u.get("roles") or []]
    for rl in STAFF_ROLES:
        if rl not in have and frappe.db.exists("Role", rl):
            u.append("roles", {"role": rl})
    if frappe.db.exists("Workspace", "Lite ERP") and u.meta.has_field("default_workspace"):
        u.default_workspace = "Lite ERP"
    u.flags.ignore_password_policy = True
    u.flags.ignore_permissions = True
    u.save(ignore_permissions=True)
    u.add_comment("Info", "Password reset to the default by " + user + " (Lite ERP HR)")
    out = {"user": u.name, "username": u.username, "password": DEFAULT_PW}
    done = True

if act == "emp_get":
    en = fd.get("employee") or ""
    flds = []
    for f in HR_FIELDS:
        if EMETA.has_field(f):
            flds.append(f)
    out["employee"] = frappe.db.get_value("Employee", en, ["name", "employee_name", "image", "user_id"] + flds, as_dict=1) if en else {}
    out["fields"] = flds
    out["companies"] = frappe.get_all("Company", pluck="name")
    out["designations"] = frappe.get_all("Designation", pluck="name", order_by="name asc", limit_page_length=500)
    out["departments"] = frappe.get_all("Department", pluck="name", order_by="name asc", limit_page_length=500)
    out["genders"] = frappe.get_all("Gender", pluck="name")
    out["login"] = {}
    out["default_pw"] = DEFAULT_PW
    if en and out["employee"] and out["employee"].user_id:
        uid = out["employee"].user_id
        roles = [r[0] for r in sql("select role from `tabHas Role` where parenttype='User' and parent=%s", uid)]
        mods = []
        for m in MOD_ROLES:
            if MOD_ROLES[m] and MOD_ROLES[m][0] in roles:
                if m == "sales" and "SBI CRM" in roles:
                    continue
                mods.append(m)
        out["login"] = {"user": uid, "username": frappe.db.get_value("User", uid, "username") or "", "enabled": frappe.db.get_value("User", uid, "enabled"),
            "modules": mods, "must_change": frappe.db.get_value("User", uid, "sbi_must_change_password") if frappe.get_meta("User").has_field("sbi_must_change_password") else 0}
    done = True

if act == "emp_save":
    v = json.loads(fd.get("values") or "{}")
    en = fd.get("employee") or ""
    # a new employee needs all of these; an existing one can be saved (e.g. to give a login) and completed later
    eno = (v.get("employee_number") or "").strip()
    if not (v.get("first_name") or "").strip():
        frappe.throw("Employee name is needed.")
    if not en:
        if not eno:
            frappe.throw("Employee ID No. is needed.")
        for need in [["gender", "Gender"], ["date_of_birth", "Date of birth"], ["date_of_joining", "Date of joining"], ["company", "Company"]]:
            if not v.get(need[0]):
                frappe.throw(need[1] + " is needed.")
    dup = frappe.db.get_value("Employee", {"employee_number": eno, "name": ["!=", en or "x"]}, "employee_name") if eno else ""
    if dup:
        frappe.throw("Employee ID No. " + eno + " is already used by " + dup + ".")
    photo = fd.get("photo") or ""
    if not en and not photo:
        frappe.throw("Add the employee photo.")
    if en:
        emp = frappe.get_doc("Employee", en)
    else:
        emp = frappe.new_doc("Employee")
        emp.status = "Active"
    for k in HR_FIELDS:
        if k == "status" and not v.get(k):
            continue
        if k == "ctc" and HIDE_AMT:
            continue
        if k in v and EMETA.has_field(k):
            emp.set(k, v.get(k) if v.get(k) not in ("",) else None)
    emp.employee_number = eno or emp.get("employee_number") or None
    if emp.status == "Left" and not emp.relieving_date:
        frappe.throw("Give the relieving date for an employee who has left.")
    emp.flags.ignore_permissions = True
    if en:
        emp.save(ignore_permissions=True)
    else:
        emp.insert(ignore_permissions=True)
    if photo and "," in photo:
        pf_ = frappe.get_doc({"doctype": "File", "file_name": emp.name + "-photo.jpg", "attached_to_doctype": "Employee", "attached_to_name": emp.name,
            "attached_to_field": "image", "content": photo.split(",", 1)[1], "decode": True, "is_private": 0})
        pf_.flags.ignore_permissions = True
        pf_.insert(ignore_permissions=True)
        frappe.db.set_value("Employee", emp.name, "image", pf_.file_url)
    out = {"employee": emp.name}
    # login with a user id (not an e-mail): default password, must change at first login
    if fd.get("create_login") in ("1", 1, "true"):
        uname = (fd.get("username") or "").strip().lower()
        mods = json.loads(fd.get("modules") or "[]")
        if not uname:
            frappe.throw("Type the user id for the login.")
        for ch in uname:
            if not (ch.isalnum() or ch in "._-"):
                frappe.throw("User id can have only letters, numbers, dot, dash and underscore.")
        if not mods:
            frappe.throw("Choose at least one area this person may use (Sales, Purchase, Projects, HR, Accounts or Attendance only).")
        uid = emp.user_id or frappe.db.get_value("User", {"username": uname}, "name")
        other = frappe.db.get_value("User", {"username": uname}, "name")
        if other and other != uid:
            frappe.throw("User id " + uname + " is already taken.")
        if other and frappe.db.get_value("Employee", {"user_id": other, "name": ["!=", emp.name]}, "name"):
            frappe.throw("User id " + uname + " already belongs to another employee.")
        if uid in ("Administrator", "Guest") or (uid and "Business Owner" in [x[0] for x in sql("select role from `tabHas Role` where parenttype='User' and parent=%s", uid)] and not ok):
            frappe.throw("This login (" + uid + ") cannot be changed from HR.")
        if uid:
            u = frappe.get_doc("User", uid)
        else:
            u = frappe.new_doc("User")
            u.email = uname + "@staff.shiv-bharat.com"
            u.flags.is_new_doc = True
        u.first_name = emp.first_name
        u.last_name = emp.last_name or ""
        u.username = uname
        u.enabled = 1
        u.user_type = "System User"
        u.send_welcome_email = 0
        if frappe.db.exists("Workspace", "Lite ERP") and u.meta.has_field("default_workspace"):
            u.default_workspace = "Lite ERP"
        if u.flags.is_new_doc or fd.get("reset_password") in ("1", 1, "true"):
            u.new_password = DEFAULT_PW
            if u.meta.has_field("sbi_must_change_password"):
                u.sbi_must_change_password = 1
        want = []
        for rl in STAFF_ROLES:
            want.append(rl)
        for m in mods:
            for rl in MOD_ROLES.get(m, []):
                if rl not in want:
                    want.append(rl)
        if "sales" in mods and "SBI CRM" in want:
            want.remove("SBI CRM")  # Sales includes CRM
        managed = []
        for m in MOD_ROLES:
            for rl in MOD_ROLES[m]:
                managed.append(rl)
        keep = []
        for r in u.get("roles") or []:
            if r.role not in managed or r.role in want:
                keep.append(r.role)
        u.set("roles", [])
        for w in want:
            if w not in keep:
                keep.append(w)
        for rl in keep:
            if frappe.db.exists("Role", rl):
                u.append("roles", {"role": rl})
        u.flags.ignore_password_policy = True
        if u.flags.is_new_doc:
            u.insert(ignore_permissions=True)
        else:
            u.save(ignore_permissions=True)
        if emp.user_id != u.name:
            emp.reload()
            emp.user_id = u.name
            emp.flags.ignore_permissions = True
            emp.save(ignore_permissions=True)
        if frappe.db.exists("DocType", "Notification Settings"):
            if frappe.db.exists("Notification Settings", u.name):
                frappe.db.set_value("Notification Settings", u.name, "enable_email_notifications", 0)
            else:
                frappe.get_doc({"doctype": "Notification Settings", "name": u.name, "enable_email_notifications": 0}).insert(ignore_permissions=True)
        out["login"] = {"user": u.name, "username": uname, "password": DEFAULT_PW if (u.flags.is_new_doc or fd.get("reset_password") in ("1", 1, "true")) else ""}
    elif fd.get("disable_login") in ("1", 1, "true") and emp.user_id:
        frappe.db.set_value("User", emp.user_id, "enabled", 0)
        out["login"] = {"disabled": 1}
    done = True

# ---------------------------------------------------------------- requests to approve (HR / owner)
if act == "req_list":
    arm = frappe.get_meta("Attendance Request")
    xs = ", ifnull(r.sbi_status, '') sbi_status, ifnull(r.sbi_hr_remarks, '') hr_remarks" if arm.has_field("sbi_status") else ", '' sbi_status, '' hr_remarks"
    out["att"] = sql("""select r.name, r.employee, r.employee_name, r.from_date, r.to_date, r.reason, ifnull(r.explanation, '') explanation, r.half_day,
        r.docstatus, r.creation""" + xs + """ from `tabAttendance Request` r where r.docstatus < 2""" + NO_TEST_EMP.replace(" employee ", " r.employee ") + """ order by r.docstatus asc, r.creation desc limit 60""", as_dict=1)
    out["leave"] = sql("""select name, employee, employee_name, leave_type, from_date, to_date, total_leave_days, status, docstatus,
        ifnull(description, '') description, creation from `tabLeave Application` where docstatus < 2""" + NO_TEST_EMP + """ order by docstatus asc, (status='Open') desc,
        creation desc limit 60""", as_dict=1)
    out["change"] = sql("select name, employee, employee_name, status, summary, changes, ifnull(new_photo, '') new_photo, creation, ifnull(hr_remarks, '') hr_remarks from `tab" + CR_DT +
        "` where 1=1" + NO_TEST_EMP + " order by (status='Pending') desc, creation desc limit 40", as_dict=1) if frappe.db.exists("DocType", CR_DT) else []
    for c in out["change"]:
        lab = []
        ch = json.loads(c.changes or "{}")
        for k in ch:
            df = EMETA.get_field(k)
            lab.append({"label": df.label if df else k, "new": ch[k], "old": str(frappe.db.get_value("Employee", c.employee, k) or "") if df else ""})
        c["items"] = lab
    done = True

if act == "req_action":
    kind = fd.get("kind")
    nm = fd.get("name")
    action = fd.get("do")
    rem = (fd.get("remarks") or "")[:500]
    if action not in ("approve", "reject"):
        frappe.throw("Unknown action.")
    if kind == "att":
        doc = frappe.get_doc("Attendance Request", nm)
        if doc.docstatus != 0:
            frappe.throw("This request is already done.")
        has_st = doc.meta.has_field("sbi_status")
        if action == "approve":
            if has_st:
                doc.sbi_status = "Approved"
                doc.sbi_hr_remarks = rem
            doc.flags.ignore_permissions = True
            doc.submit()
        else:
            if not has_st:
                frappe.throw("Run the Lite ERP installer again to allow rejecting.")
            frappe.db.set_value("Attendance Request", nm, {"sbi_status": "Rejected", "sbi_hr_remarks": rem})
            eu = frappe.db.get_value("Employee", doc.employee, "user_id")
            if eu:
                subj = "Your attendance request for " + frappe.utils.formatdate(doc.from_date) + (" to " + frappe.utils.formatdate(doc.to_date) if str(doc.to_date) != str(doc.from_date) else "") + \
                    " (" + (doc.reason or "") + ") is REJECTED." + ((" HR: " + rem) if rem else "")
                frappe.get_doc({"doctype": "Notification Log", "for_user": eu, "from_user": user, "type": "Alert", "subject": subj,
                    "document_type": "Attendance Request", "document_name": nm}).insert(ignore_permissions=True)
    elif kind == "leave":
        doc = frappe.get_doc("Leave Application", nm)
        if doc.docstatus != 0:
            frappe.throw("This leave is already done.")
        doc.status = "Approved" if action == "approve" else "Rejected"
        if rem:
            doc.description = ((doc.description or "") + "\nHR: " + rem).strip()
        doc.flags.ignore_permissions = True
        doc.submit()
    elif kind == "change":
        cr = frappe.get_doc(CR_DT, nm)
        if cr.status != "Pending":
            frappe.throw("This change is already done.")
        if action == "approve":
            ch = json.loads(cr.changes or "{}")
            for k in ch:
                if k in SELF_FIELDS and EMETA.has_field(k):
                    frappe.db.set_value("Employee", cr.employee, k, ch[k] or None)
            if cr.new_photo:
                frappe.db.set_value("Employee", cr.employee, "image", cr.new_photo)
        frappe.db.set_value(CR_DT, nm, {"status": "Approved" if action == "approve" else "Rejected", "hr_remarks": rem,
            "reviewed_by": user, "reviewed_on": frappe.utils.now_datetime()})
    else:
        frappe.throw("Unknown request type.")
    out = {"ok": 1}
    done = True

# ================================================================== CRM: leads -> opportunities -> quotations -> orders, linked to projects
# ================================================================== CRM lead form: customer, status, construction work, activity log, created by
LEAD_TYPES = ["Civil", "PEB", "Civil + PEB", "Others"]
LEAD_EXTRA = ["sbi_project_title", "sbi_enquiry_date", "sbi_old_ref_no", "sbi_contact2_name", "sbi_contact2_mobile", "sbi_ref_type", "sbi_ref_name", "sbi_ref_mobile", "sbi_architect_name", "sbi_architect_mobile", "sbi_architect_email", "sbi_lead_remarks"]
LEAD_REF_TYPES = ["Reference / friend", "BNI", "SEO / Website", "Google / Social media", "Existing customer", "Architect / Consultant", "Direct / Walk-in", "Phone call", "Other"]

def lead_user_info(u):
    if not u:
        return {}
    ud = frappe.db.get_value("User", u, ["full_name", "email", "mobile_no"], as_dict=1) or {}
    emp = frappe.db.get_value("Employee", {"user_id": u}, ["name", "employee_name", "designation", "department", "cell_number"], as_dict=1) or {}
    return {"user": u, "full_name": ud.get("full_name") or emp.get("employee_name") or u, "email": ud.get("email") or u,
        "mobile": ud.get("mobile_no") or emp.get("cell_number") or "", "employee": emp.get("name") or "", "designation": emp.get("designation") or "",
        "department": emp.get("department") or ""}

if act == "lead_get":
    lmeta = frappe.get_meta("Lead")
    out = {"stages": frappe.get_all("Lead Stage", filters={"is_active": 1}, fields=["name", "indicator_color", "is_lost", "is_converted"], order_by="sequence asc") if frappe.db.exists("DocType", "Lead Stage") else [],
        "acts": frappe.get_all("Lead Activity Type", filters={"is_active": 1}, pluck="name", order_by="sequence asc") if frappe.db.exists("DocType", "Lead Activity Type") else [],
        "types": LEAD_TYPES, "ref_types": LEAD_REF_TYPES, "has_extra": 1 if lmeta.has_field("sbi_ref_type") else 0, "has_work": 1 if lmeta.has_field("sbi_structures") else 0, "has_acts": 1 if lmeta.has_field("sbi_activities") else 0,
        "me": lead_user_info(frappe.session.user),
        "users": frappe.db.sql("""select u.name, u.full_name from `tabUser` u where u.enabled = 1 and u.user_type = 'System User'
            and u.name not in ('Administrator', 'Guest') order by u.full_name""", as_dict=1)}
    ln = fd.get("name") or ""
    if ln:
        d = frappe.get_doc("Lead", ln)
        L = {"name": d.name, "status": d.status, "creation": str(d.creation), "modified": str(d.modified)}
        for k in ["company_name", "first_name", "mobile_no", "phone", "email_id", "job_title", "city", "sbi_project", "sbi_lead_stage", "sbi_lost_reason",
            "sbi_next_followup", "lead_owner", "sbi_work_type", "sbi_total_sqft"] + LEAD_EXTRA:
            L[k] = d.get(k) if lmeta.has_field(k) else ""
        L["structures"] = []
        for r in (d.get("sbi_structures") or []):
            L["structures"].append({"structure": r.structure or "", "work_type": r.work_type or "", "work_other": r.work_other or "", "unit": r.unit or "ft",
                "length": r.length, "width": r.width, "height": r.height, "area_sqft": r.area_sqft, "remarks": r.remarks or ""})
        L["activities"] = []
        for r in (d.get("sbi_activities") or []):
            L["activities"].append({"activity_type": r.activity_type or "", "activity_date": str(r.activity_date or ""), "done_by": r.done_by or "",
                "done_by_name": frappe.db.get_value("User", r.done_by, "full_name") if r.done_by else "", "remarks": r.remarks or "",
                "next_action": r.next_action or "", "next_action_date": str(r.next_action_date or "")})
        L["created_by"] = lead_user_info(d.owner)
        L["owner_info"] = lead_user_info(d.lead_owner) if d.lead_owner else {}
        out["lead"] = L
    done = True

if act == "lead_save":
    lmeta = frappe.get_meta("Lead")
    data = json.loads(fd.get("data") or "{}")
    ln = data.get("name") or ""
    if ln:
        d = frappe.get_doc("Lead", ln)
    else:
        d = frappe.new_doc("Lead")
        d.lead_owner = data.get("lead_owner") or frappe.session.user
        # CRM-A### numbers: the next one after the highest lead number (the series counter can be behind)
        if (d.get("naming_series") or "") == "CRM-A.###":
            top = 0
            for x in frappe.db.sql("select name from `tabLead` where name like 'CRM-A%%'"):
                tail = x[0][5:]
                if tail.isdigit() and int(tail) > top:
                    top = int(tail)
            d.name = "CRM-A" + str(top + 1).zfill(3)
            d.flags.name_set = True
    org = (data.get("company_name") or "").strip()
    person = (data.get("first_name") or "").strip()
    if not org and not person:
        frappe.throw("Give the customer organisation or the contact person.")
    d.company_name = org
    d.first_name = person or org
    d.last_name = ""
    for k in ["mobile_no", "phone", "email_id", "job_title", "city"] + LEAD_EXTRA:
        if lmeta.has_field(k):
            v = data.get(k)
            if k == "sbi_enquiry_date":
                d.set(k, v or None)
            elif k == "sbi_ref_type":
                d.set(k, v if v in LEAD_REF_TYPES else "")
            else:
                d.set(k, (v or "").strip())
    if data.get("lead_owner"):
        d.lead_owner = data.get("lead_owner")
    if lmeta.has_field("sbi_project"):
        sp = data.get("sbi_project") or ""
        d.sbi_project = sp if (sp and frappe.db.exists("Project", sp)) else None
    if lmeta.has_field("sbi_lead_stage"):
        st = data.get("sbi_lead_stage") or ""
        d.sbi_lead_stage = st if (st and frappe.db.exists("Lead Stage", st)) else None
        d.sbi_lost_reason = (data.get("sbi_lost_reason") or "").strip()
    if lmeta.has_field("sbi_structures"):
        rows = []
        types = []
        total = 0.0
        for r in (data.get("structures") or []):
            ln_ = frappe.utils.flt(r.get("length"))
            wd = frappe.utils.flt(r.get("width"))
            ht = frappe.utils.flt(r.get("height"))
            unit = "m" if r.get("unit") == "m" else "ft"
            area = frappe.utils.flt(r.get("area_sqft"))
            if not area and ln_ and wd:
                area = round(ln_ * wd * (10.7639 if unit == "m" else 1), 2)
            wt = r.get("work_type") if r.get("work_type") in LEAD_TYPES else ""
            nm = (r.get("structure") or "").strip()
            if not (nm or wt or ln_ or wd or area or (r.get("remarks") or "").strip()):
                continue
            label = ((r.get("work_other") or "").strip() or "Others") if wt == "Others" else wt
            if label and label not in types:
                types.append(label)
            total = total + area
            rows.append({"structure": nm, "work_type": wt, "work_other": (r.get("work_other") or "").strip() if wt == "Others" else "", "unit": unit,
                "length": ln_, "width": wd, "height": ht, "area_sqft": area, "remarks": (r.get("remarks") or "").strip()})
        d.set("sbi_structures", rows)
        d.sbi_work_type = " / ".join(types)[:140]
        d.sbi_total_sqft = total
    if lmeta.has_field("sbi_activities"):
        for a in (data.get("new_activities") or []):
            if not (a.get("activity_type") or (a.get("remarks") or "").strip()):
                continue
            if a.get("activity_type") and not frappe.db.exists("Lead Activity Type", a.get("activity_type")):
                frappe.throw("Unknown activity: " + a.get("activity_type"))
            d.append("sbi_activities", {"activity_type": a.get("activity_type") or None, "activity_date": a.get("activity_date") or frappe.utils.nowdate(),
                "done_by": frappe.session.user, "remarks": (a.get("remarks") or "").strip(), "next_action": (a.get("next_action") or "").strip(),
                "next_action_date": a.get("next_action_date") or None})
    d.flags.ignore_permissions = True
    if ln:
        d.save(ignore_permissions=True)
    else:
        d.insert(ignore_permissions=True)
    out = {"name": d.name, "stage": d.get("sbi_lead_stage") or "", "status": d.status}
    done = True

if act == "crm_board":
    cproj = fd.get("project") or ""
    cq = (fd.get("q") or "").strip()
    copen = fd.get("show") != "all"
    cfy_f = fd.get("fy_from") or ""
    cfy_t = fd.get("fy_to") or ""
    likeq = "%" + cq + "%"
    has_lp = frappe.get_meta("Lead").has_field("sbi_project")
    has_op = frappe.get_meta("Opportunity").has_field("sbi_project")
    has_qp = frappe.get_meta("Quotation").has_field("sbi_project")
    # leads
    w = ["1=1"]
    args = []
    if copen:
        w.append("status not in ('Converted', 'Do Not Contact', 'Opportunity', 'Quotation')")
    if cproj:
        w.append("ifnull(sbi_project, '') = %s" if has_lp else "1=0")
        if has_lp:
            args.append(cproj)
    if cq:
        if frappe.get_meta("Lead").has_field("sbi_old_ref_no"):
            w.append("(lead_name like %s or ifnull(company_name, '') like %s or ifnull(mobile_no, '') like %s or name like %s or ifnull(sbi_old_ref_no, '') like %s or ifnull(sbi_project_title, '') like %s)")
            args = args + [likeq, likeq, likeq, likeq, likeq, likeq]
        else:
            w.append("(lead_name like %s or ifnull(company_name, '') like %s or ifnull(mobile_no, '') like %s or name like %s)")
            args = args + [likeq, likeq, likeq, likeq]
    if cfy_f and cfy_t:
        w.append("date(creation) between %s and %s")
        args = args + [cfy_f, cfy_t]
    lmeta = frappe.get_meta("Lead")
    lsrc = "utm_source" if lmeta.has_field("utm_source") else ("source" if lmeta.has_field("source") else "")
    out["leads"] = sql("""select name, lead_name, ifnull(company_name, '') company_name, status, """ + ("ifnull(" + lsrc + ", '')" if lsrc else "''") + """ source,
        ifnull(mobile_no, ifnull(phone, '')) phone, ifnull(email_id, '') email_id, ifnull(city, '') city, creation, """ +
        ("ifnull(sbi_project, '')" if has_lp else "''") + """ project, ifnull(lead_owner, '') owner_user, owner,
        """ + ("ifnull(sbi_lead_stage, '') stage, sbi_next_followup next_followup," if lmeta.has_field("sbi_lead_stage") else "'' stage, null next_followup,") +
        ("ifnull(sbi_work_type, '') work_type, ifnull(sbi_total_sqft, 0) sqft" if lmeta.has_field("sbi_work_type") else "'' work_type, 0 sqft") +
        (", ifnull(sbi_ref_type, '') ref_type, ifnull(sbi_ref_name, '') ref_name, ifnull(sbi_project_title, '') project_title" if lmeta.has_field("sbi_ref_type") else ", '' ref_type, '' ref_name, '' project_title") + """ from `tabLead`
        where """ + " and ".join(w) + " order by creation desc limit 80", tuple(args), as_dict=1)
    # opportunities
    w = ["1=1"]
    args = []
    if copen:
        w.append("status in ('Open', 'Replied', 'Quotation')")
    if cproj:
        w.append("ifnull(sbi_project, '') = %s" if has_op else "1=0")
        if has_op:
            args.append(cproj)
    if cq:
        w.append("(ifnull(customer_name, '') like %s or party_name like %s or ifnull(title, '') like %s or name like %s)")
        args = args + [likeq, likeq, likeq, likeq]
    if cfy_f and cfy_t:
        w.append("transaction_date between %s and %s")
        args = args + [cfy_f, cfy_t]
    out["opps"] = sql("""select name, opportunity_from, party_name, ifnull(customer_name, ifnull(title, '')) customer_name, status,
        ifnull(opportunity_amount, 0) amount, ifnull(sales_stage, '') sales_stage, expected_closing, transaction_date, company, """ +
        ("ifnull(sbi_project, '')" if has_op else "''") + """ project from `tabOpportunity` where docstatus < 2 and """ + " and ".join(w) +
        " order by modified desc limit 80", tuple(args), as_dict=1)
    # quotations
    w = ["docstatus < 2"]
    args = []
    if copen:
        w.append("status in ('Draft', 'Open', 'Replied', 'Partially Ordered')")
    if cproj:
        w.append("ifnull(sbi_project, '') = %s" if has_qp else "1=0")
        if has_qp:
            args.append(cproj)
    if cq:
        w.append("(ifnull(customer_name, '') like %s or party_name like %s or name like %s)")
        args = args + [likeq, likeq, likeq]
    if cfy_f and cfy_t:
        w.append("transaction_date between %s and %s")
        args = args + [cfy_f, cfy_t]
    out["quotes"] = sql("""select name, quotation_to, party_name, ifnull(customer_name, '') customer_name, status, docstatus, grand_total,
        transaction_date, valid_till, company, """ + ("ifnull(sbi_project, '')" if has_qp else "''") + """ project from `tabQuotation` where """ +
        " and ".join(w) + " order by modified desc limit 80", tuple(args), as_dict=1)
    # orders (won)
    w = ["docstatus < 2"]
    args = []
    if cfy_f and cfy_t:
        w.append("transaction_date between %s and %s")
        args = args + [cfy_f, cfy_t]
    elif copen:
        w.append("transaction_date >= %s")
        args.append(frappe.utils.add_months(frappe.utils.nowdate(), -12))
    if cproj:
        w.append("ifnull(project, '') = %s")
        args.append(cproj)
    if cq:
        w.append("(ifnull(customer_name, '') like %s or customer like %s or name like %s)")
        args = args + [likeq, likeq, likeq]
    out["orders"] = sql("""select name, customer, ifnull(customer_name, '') customer_name, status, docstatus, grand_total, transaction_date,
        ifnull(project, '') project, company, per_billed from `tabSales Order` where """ + " and ".join(w) + " order by transaction_date desc limit 80",
        tuple(args), as_dict=1)
    pv = 0.0
    for o in out["opps"]:
        pv = pv + frappe.utils.flt(o.amount)
    qv = 0.0
    for o in out["quotes"]:
        qv = qv + frappe.utils.flt(o.grand_total)
    ov = 0.0
    for o in out["orders"]:
        ov = ov + frappe.utils.flt(o.grand_total)
    out["totals"] = {"opps": pv, "quotes": qv, "orders": ov}
    if HIDE_AMT:
        out["totals"] = {"opps": None, "quotes": None, "orders": None}
    out["has_project_link"] = 1 if (has_lp and has_op and has_qp) else 0
    if cproj:
        out["project"] = frappe.db.get_value("Project", cproj, ["name", "project_name", "customer", "company"], as_dict=1)
    done = True


if not done:
    frappe.throw("Unknown action: " + str(act))

MASK_WORDS = ["amount", "amt", "total", "value", "rate", "balance", "paid", "outstanding", "price", "budget", "cost", "spent", "billed", "due",
    "receivable", "payable", "received", "receive", "cash", "income", "expense", "revenue", "profit", "ctc", "salary", "advance", "invoiced",
    "debit", "credit", "opening", "closing", "tax", "gst", "cess", "net", "gross", "fund", "wallet", "pay", "sales", "purchase", "turnover",
    "margin", "collect", "bank", "contract", "money", "given", "issued", "purchased"]
MASK_SKIP = ["per_", "percent", "pct", "qty", "count", "sqft", "_days", "days_", "leave", "idx", "docstatus", "lat", "lng", "distance", "width",
    "length", "height", "area_", "weight", "score", "sl_no", "hour", "minute", "_no", "number", "is_", "has_", "seq", "year", "month"]
MASK_KEEP_ACTS = ["init", "me_home", "me_att_req", "me_leave_req", "me_profile", "me_profile_save", "me_cancel_req", "set_password", "emp_month",
    "hr_mark_att", "hr_office", "hr_site", "req_list", "req_action", "hr_settings_save", "hr_login_suggest", "hr_bulk_login", "emp_reset_pw", "party_find"]

def mask_amounts(root, words=MASK_WORDS, skip=MASK_SKIP, me=user):
    todo = [root]
    while todo:
        o = todo.pop()
        if isinstance(o, dict):
            if o.get("owner") == me:
                continue
            for k in list(o.keys()):
                v = o[k]
                if isinstance(v, dict) or isinstance(v, list):
                    todo.append(v)
                    continue
                if isinstance(v, bool) or not (isinstance(v, int) or isinstance(v, float)):
                    continue
                kl = str(k).lower()
                bad = False
                for w in skip:
                    if w in kl:
                        bad = True
                        break
                if bad:
                    continue
                for w in words:
                    if w in kl:
                        o[k] = None
                        break
        elif isinstance(o, list):
            for v in o:
                if isinstance(v, dict) or isinstance(v, list):
                    todo.append(v)
    return root

PUR_ONLY = ["site_requests", "po_board", "po_invoice", "purchase_stages", "boq_pending", "tally_bills", "tally_search", "tally_link", "pi_dup_check", "tc_new"]
PUR_BOTH = ["inv_check", "dup_resolve_get", "dup_resolve", "dup_drop", "ms_link", "orders", "order_setup", "order_create", "ms_bill", "nonms_bill", "party_gst", "party_new", "party_gstin", "party_update", "party_find"]
PUR_SHOW = PUR_AMT and (act in PUR_ONLY or (act in PUR_BOTH and fd.get("kind") == "purchase"))
if HIDE_AMT and act not in MASK_KEEP_ACTS and not PUR_SHOW:
    out = mask_amounts(out)
    if isinstance(out, dict):
        out["hide_amounts"] = 1

frappe.response["message"] = out
