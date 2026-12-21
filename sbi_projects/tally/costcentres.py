# Copyright (c) 2026, Velmaska and contributors
"""Tally cost centres -> ERPNext projects.

Shiv Bharat keeps one Tally cost centre per site / project. Each one is matched to an ERPNext
Project (and stored on it as `tally_cost_centre`), or a new Project is made for it. Voucher
lines that carry a cost centre then get that project and the project's ERPNext cost centre.

Matching, first hit wins:
  1. a Project already linked to this cost centre (tally_cost_centre)
  2. same name as the project (ID or project name), ignoring case, spaces and punctuation
  3. same project code at the start (e.g. "CP036 TAP" -> project "CP036-TAP-Monoslope"), when only
     one project of the company has that code
"""

import re

import frappe
from frappe.utils import cint

from sbi_projects.tally.common import short, write_log

CODE = re.compile(r"^\s*([A-Za-z]{1,4})[\s\-_/]*(\d{2,4})\b")


def squash(text):
	return re.sub(r"[^a-z0-9]", "", (text or "").lower())


def code_of(text):
	m = CODE.match(text or "")
	return (m.group(1).upper() + m.group(2)) if m else ""


def enabled(s):
	return cint(s.get("cost_centre_projects")) and frappe.get_meta("Project").has_field("tally_cost_centre")


class ProjectIndex:
	"""Tally cost centre name -> (project, ERPNext cost centre) for one ERPNext company."""

	def __init__(self, company):
		self.company = company
		self.by_cc = {}
		self.cc_of_project = {}
		if not frappe.get_meta("Project").has_field("tally_cost_centre"):
			return
		for p in frappe.get_all("Project", filters={"company": company, "tally_cost_centre": ["is", "set"]},
				fields=["name", "tally_cost_centre"], limit_page_length=0):
			self.by_cc[squash(p.tally_cost_centre)] = p.name

	def get(self, cc_name):
		"""-> (project, cost_center) or (None, None)"""
		project = self.by_cc.get(squash(cc_name))
		if not project:
			return None, None
		if project not in self.cc_of_project:
			self.cc_of_project[project] = posting_cost_center(project, self.company)
		return project, self.cc_of_project[project]


def posting_cost_center(project, company):
	"""The project's own cost centre for postings. A group cost centre (Lite ERP makes one per project
	with heads under it) gives its 'General' head, else its first head."""
	cc = frappe.db.get_value("Project", project, "cost_center")
	if not cc or frappe.db.get_value("Cost Center", cc, "company") != company:
		return None
	if not cint(frappe.db.get_value("Cost Center", cc, "is_group")):
		return cc
	leaves = frappe.get_all("Cost Center", filters={"parent_cost_center": cc, "is_group": 0, "company": company},
		fields=["name", "cost_center_name"], order_by="name", limit_page_length=0)
	for want in ("general", "material"):
		for leaf in leaves:
			if want in (leaf.cost_center_name or "").lower():
				return leaf.name
	return leaves[0].name if leaves else None


def _root_cost_center(company):
	return frappe.db.get_value("Cost Center", {"company": company, "is_group": 1,
		"parent_cost_center": ["in", ["", None]]}, "name") or \
		frappe.db.get_value("Cost Center", {"company": company, "is_group": 1}, "name")


def _new_cost_center(name, company):
	abbr = frappe.get_cached_value("Company", company, "abbr")
	full = name.strip()[:100] + " - " + abbr
	if frappe.db.exists("Cost Center", full):
		return full
	doc = frappe.get_doc({"doctype": "Cost Center", "cost_center_name": name.strip()[:100], "company": company,
		"parent_cost_center": _root_cost_center(company), "is_group": 0})
	doc.flags.ignore_permissions = True
	doc.insert()
	return doc.name


def match_project(cc_name, company):
	"""Existing project for a Tally cost centre name, or None."""
	key = squash(cc_name)
	if not key:
		return None
	projects = frappe.get_all("Project", filters={"company": company},
		fields=["name", "project_name", "tally_cost_centre"], limit_page_length=0)
	for p in projects:
		if squash(p.tally_cost_centre) == key:
			return p.name
	for p in projects:
		if key in (squash(p.name), squash(p.project_name)):
			return p.name
	code = code_of(cc_name)
	if code:
		hits = [p.name for p in projects if not p.tally_cost_centre and
			code in (code_of(p.project_name), code_of(p.name))]
		if len(hits) == 1:
			return hits[0]
	return None


def sync_cost_centres(s, centres):
	"""Link every Tally cost centre that has no children to a project (made when missing)."""
	parents = {c["parent"].strip().lower() for c in centres if c["parent"]}
	made, linked = [], []
	for c in centres:
		name = (c["name"] or "").strip()
		if not name or name.lower() in parents:
			continue  # a group of cost centres, not a site
		key = "M|CC|" + (s.get("key_prefix") or "") + name
		project = match_project(name, s.company)
		frappe.db.savepoint("tally_cc")
		try:
			if project:
				if (frappe.db.get_value("Project", project, "tally_cost_centre") or "") != name:
					frappe.db.set_value("Project", project, "tally_cost_centre", name, update_modified=False)
					linked.append(project)
				if not frappe.db.get_value("Project", project, "cost_center"):
					frappe.db.set_value("Project", project, "cost_center", _new_cost_center(name, s.company),
						update_modified=False)
				write_log(key, "Import", "Cost Centre", "Linked", "Project", project, name, c.get("guid"),
					message="Tally cost centre " + name + " = project " + project)
				continue
			doc = frappe.new_doc("Project")
			doc.project_name = short(name, 140)
			doc.company = s.company
			doc.status = "Open"
			doc.tally_cost_centre = name
			doc.cost_center = _new_cost_center(name, s.company)
			if doc.meta.has_field("notes"):
				doc.notes = "Made from Tally cost centre '" + name + "' (" + (s.get("tally_company") or "") + ")."
			doc.flags.ignore_permissions = True
			doc.flags.ignore_mandatory = True
			doc.insert()
			made.append(doc.name)
			write_log(key, "Import", "Cost Centre", "Success", "Project", doc.name, name, c.get("guid"),
				message="New project made from Tally cost centre " + name)
		except Exception as e:
			frappe.db.rollback(save_point="tally_cc")
			write_log(key, "Import", "Cost Centre", "Failed", tally_name=name, tally_guid=c.get("guid"),
				message=short(str(e), 1000))
	write_log("M|CCDONE|" + (s.get("rowkey") or "_"), "Import", "Cost Centre", "Success", tally_name=s.get("tally_company"),
		message=str(len(made)) + " project(s) made, " + str(len(linked)) + " linked")
	return made, linked


def cost_centres_read(s):
	"""True once the cost centre list of this Tally company has been read."""
	return bool(frappe.db.exists("Tally Sync Log", {"log_key": "M|CCDONE|" + (s.get("rowkey") or "_")}))


def split_line(line, net, pindex):
	"""A voucher line's amount split by project: [(net, project, cost_center)], the rest without one."""
	out, used = [], 0.0
	if pindex is not None:
		for cc_name, amt in line.get("cc") or []:
			project, cc = pindex.get(cc_name)
			if project:
				# keep the sign of the line (a cost centre amount follows its ledger's side)
				out.append((amt, project, cc))
				used += amt
	rest = round(net - used, 2)
	if rest:
		out.append((rest, None, None))
	return out
