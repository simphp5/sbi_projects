# SBI Office - punch reminders. Runs every 5 minutes (Scheduler Event, cron */5 * * * *).
# Sends a bell notification (and the user's notification e-mail) N minutes before office start / end
# to staff who have not punched IN yet, or who are still punched IN near the end of the day.
def_val = {"in": "", "out": "", "rem": 15, "name": "the office"}
hm = frappe.get_meta("HR Settings")
for pair in [["in", "sbi_office_in_time"], ["out", "sbi_office_out_time"], ["rem", "sbi_reminder_minutes"], ["name", "sbi_office_name"]]:
    if hm.has_field(pair[1]):
        v = frappe.db.get_single_value("HR Settings", pair[1])
        if v not in (None, ""):
            def_val[pair[0]] = v
# reminders are on by default (15 minutes before) for everyone
rem = frappe.utils.cint(def_val["rem"]) or 15
now = frappe.utils.now_datetime()
today = frappe.utils.nowdate()
jobs = []
# LATE: from one hour after office start, every 30 minutes until office end, staff who have not punched IN
# (and have not applied leave / an attendance request) are asked to punch or apply leave
LATE_AFTER = 60
LATE_EVERY = 30
def_hhmm = {}
for k in ["in", "out"]:
    tp = str(def_val[k] or "").split(":")
    def_hhmm[k] = (("0" + tp[0])[-2:] + ":" + (tp[1] if len(tp) > 1 else "00")[:2]) if tp[0] else ""
# Sundays are weekly off
if frappe.utils.getdate(today).weekday() != 6:
    for pair in [["IN", def_hhmm["in"]], ["OUT", def_hhmm["out"]]]:
        if not pair[1]:
            continue
        send_at = frappe.utils.add_to_date(frappe.utils.get_datetime(today + " " + pair[1] + ":00"), minutes=-rem)
        gap = frappe.utils.time_diff_in_seconds(now, send_at)
        if gap >= 0 and gap < 300:
            jobs.append([pair[0], pair[1]])
    if def_hhmm["in"]:
        start = frappe.utils.get_datetime(today + " " + def_hhmm["in"] + ":00")
        end = frappe.utils.get_datetime(today + " " + (def_hhmm["out"] or "18:00") + ":00")
        for n in range(0, 16):
            t = frappe.utils.add_to_date(start, minutes=LATE_AFTER + LATE_EVERY * n)
            if t >= end:
                break
            gap = frappe.utils.time_diff_in_seconds(now, t)
            if gap >= 0 and gap < 300:
                jobs.append(["LATE", def_hhmm["in"], str(t)[11:16]])
for job in jobs:
    lt = job[0]
    hhmm = job[1]
    at_txt = job[2] if len(job) > 2 else ""
    staff = frappe.db.sql("""select e.name, e.employee_name, e.user_id, e.company, ifnull(e.holiday_list, '') holiday_list,
        (select c.log_type from `tabEmployee Checkin` c where c.employee = e.name and date(c.time) = %s order by c.time desc limit 1) last_type
        from `tabEmployee` e join `tabUser` u on u.name = e.user_id and u.enabled = 1
        where e.status = 'Active' and ifnull(e.user_id, '') != ''""", today, as_dict=1)
    sent = 0
    for e in staff:
        if lt in ("IN", "LATE") and e.last_type:
            continue
        if lt == "OUT" and e.last_type != "IN":
            continue
        hl = e.holiday_list or frappe.db.get_value("Company", e.company, "default_holiday_list")
        if hl and frappe.db.exists("Holiday", {"parent": hl, "holiday_date": today}):
            continue
        if frappe.db.exists("DocType", "Leave Application") and frappe.db.sql("""select name from `tabLeave Application` where employee=%s and docstatus < 2
                and status in ('Open', 'Approved') and %s between from_date and to_date limit 1""", (e.name, today)):
            continue
        if lt == "LATE" and frappe.db.sql("""select name from `tabAttendance Request` where employee=%s and docstatus < 2
                and %s between from_date and to_date limit 1""", (e.name, today)):
            continue
        if lt == "LATE":
            subj = "Not punched IN yet (" + at_txt + "). Office started at " + hhmm + ". Punch IN now, or if you are on leave today, apply for leave in SBI Office."
        elif lt == "IN":
            subj = "Punch IN reminder: office starts at " + hhmm + ". Open SBI Office and punch IN."
        else:
            subj = "Punch OUT reminder: office ends at " + hhmm + ". Open SBI Office and punch OUT before you leave."
        if frappe.db.exists("Notification Log", {"for_user": e.user_id, "subject": subj, "creation": [">=", today + " 00:00:00"]}):
            continue
        frappe.get_doc({"doctype": "Notification Log", "for_user": e.user_id, "from_user": "Administrator", "type": "Alert",
            "subject": subj, "email_content": subj + "<br><br><a href='/sbi_office'>Open SBI Office</a>"}).insert(ignore_permissions=True)
        sent = sent + 1
    frappe.db.commit()

# ATTENDANCE SUMMARY for the owner / HR: one hour after office start (who has punched IN) and 30 minutes after office end (who is still IN)
SUM_ROLES = ["System Manager", "HR Manager", "Business Owner"]
sum_jobs = []
if frappe.utils.getdate(today).weekday() != 6:
    if def_hhmm["in"]:
        sum_jobs.append(["IN", frappe.utils.add_to_date(frappe.utils.get_datetime(today + " " + def_hhmm["in"] + ":00"), minutes=60)])
    if def_hhmm["out"]:
        sum_jobs.append(["OUT", frappe.utils.add_to_date(frappe.utils.get_datetime(today + " " + def_hhmm["out"] + ":00"), minutes=30)])
for sj in sum_jobs:
    gap = frappe.utils.time_diff_in_seconds(now, sj[1])
    if gap < 0 or gap >= 300:
        continue
    at_txt = str(sj[1])[11:16]
    staff = frappe.db.sql("""select e.name, e.employee_name, e.company, ifnull(e.holiday_list, '') holiday_list,
        (select c.log_type from `tabEmployee Checkin` c where c.employee = e.name and date(c.time) = %s order by c.time desc limit 1) last_type,
        (select count(*) from `tabEmployee Checkin` c where c.employee = e.name and date(c.time) = %s) punches
        from `tabEmployee` e join `tabUser` u on u.name = e.user_id and u.enabled = 1
        where e.status = 'Active' and ifnull(e.user_id, '') != '' order by e.employee_name""", (today, today), as_dict=1)
    work = []
    hol = 0
    for e in staff:
        hl = e.holiday_list or frappe.db.get_value("Company", e.company, "default_holiday_list")
        if hl and frappe.db.exists("Holiday", {"parent": hl, "holiday_date": today}):
            hol = hol + 1
            continue
        work.append(e)
    if not work:
        continue
    leave = []
    for e in work:
        if frappe.db.exists("DocType", "Leave Application") and frappe.db.sql("""select name from `tabLeave Application` where employee=%s and docstatus < 2
                and status in ('Open', 'Approved') and %s between from_date and to_date limit 1""", (e.name, today)):
            leave.append(e.employee_name)
    if sj[0] == "IN":
        inn = [e.employee_name for e in work if e.punches]
        notp = [e.employee_name for e in work if not e.punches and e.employee_name not in leave]
        subj = ("Attendance today " + at_txt + ": " + str(len(inn)) + " of " + str(len(work)) + " punched IN. " +
            ("Not punched IN: " + ", ".join(notp) + ". " if notp else "Everyone has punched IN. ") +
            ("On leave: " + ", ".join(leave) + "." if leave else ""))
    else:
        outd = [e.employee_name for e in work if e.last_type == "OUT"]
        still = [e.employee_name for e in work if e.last_type == "IN"]
        nop = [e.employee_name for e in work if not e.punches and e.employee_name not in leave]
        subj = ("Punch OUT today " + at_txt + ": " + str(len(outd)) + " of " + str(len(work)) + " punched OUT. " +
            ("Still IN: " + ", ".join(still) + ". " if still else "") +
            ("Not punched today: " + ", ".join(nop) + ". " if nop else "") +
            ("On leave: " + ", ".join(leave) + "." if leave else ""))
    subj = subj.strip()
    key = ("Attendance today " if sj[0] == "IN" else "Punch OUT today ") + at_txt + ":"
    bosses = frappe.db.sql("""select distinct u.name from `tabUser` u join `tabHas Role` r on r.parent = u.name and r.parenttype = 'User'
        where u.enabled = 1 and u.user_type = 'System User' and u.name not in ('Administrator', 'Guest') and r.role in %s""", (tuple(SUM_ROLES),))
    for b in bosses:
        if frappe.db.sql("""select name from `tabNotification Log` where for_user=%s and subject like %s and creation >= %s limit 1""",
                (b[0], key + "%", today + " 00:00:00")):
            continue
        frappe.get_doc({"doctype": "Notification Log", "for_user": b[0], "from_user": "Administrator", "type": "Alert",
            "subject": subj, "email_content": subj + "<br><br><a href='/sbi_office'>Open SBI Office</a>"}).insert(ignore_permissions=True)
    frappe.db.commit()
