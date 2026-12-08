# Copyright (c) 2026, Velmaska and contributors
"""Install / update Lite ERP + SBI Office on every deploy, and keep their desktop icons and workspace.

1. The installer `lite_erp/dist/lite_erp_console.py` (at the repo root, the same file that can be run
   from System Console) runs by itself whenever its content changes. So a new Lite ERP version is just:
   put the new installer in lite_erp/dist, push, deploy (Update Now + Migrate).
2. The Lite ERP workspace and the Lite ERP / SBI Office desktop icons are site records with no file in
   this app, so the migrate's orphan clean-up removes them. They are put back after every migrate.
"""

import hashlib
import json
import os

import frappe

LITE = "Lite ERP"
LITE_ROUTE = "/desk/lite-erp"
OFFICE = "SBI Office"
OFFICE_ROUTE = "/sbi_office"
LITE_ROLES = ("System Manager", "Accounts Manager", "Accounts User", "Business Owner", "HR Manager", "HR User",
	"SBI Staff", "Employee", "Employee Self Service", "Sales User", "Sales Manager", "Purchase User",
	"Purchase Manager", "Projects User", "Projects Manager")
OFFICE_ROLES = ("Employee", "Employee Self Service", "HR Manager", "HR User", "System Manager", "Business Owner",
	"Accounts Manager", "Accounts User")
ICON_FIELDS = ("label", "bg_color", "link", "link_type", "app", "icon_type", "parent_icon", "icon", "link_to",
	"idx", "standard", "logo_url", "hidden", "name", "restrict_removal", "icon_image")


INSTALLER_KEY = "sbi_lite_erp_installer_sha1"


def installer_path():
	repo_root = os.path.dirname(frappe.get_app_path("sbi_projects"))
	return os.path.join(repo_root, "lite_erp", "dist", "lite_erp_console.py")


def run_installer(force=False):
	"""Run the Lite ERP installer when it is new or changed (force=True runs it anyway)."""
	path = installer_path()
	if not os.path.exists(path):
		print("Lite ERP installer not found: " + path)
		return False
	with open(path, encoding="utf-8") as f:
		src = f.read()
	digest = hashlib.sha1(src.encode("utf-8")).hexdigest()
	if not force and frappe.db.get_global(INSTALLER_KEY) == digest and frappe.db.exists("Server Script", "SBI Lite ERP"):
		return False
	lines = []

	def log(*args):
		text = " ".join(str(a) for a in args)
		lines.append(text)
		print("[Lite ERP] " + text)

	# the installer is written for System Console; it needs only frappe, json and log()
	exec(compile(src, path, "exec"), {"frappe": frappe, "json": json, "log": log, "__name__": "lite_erp_installer"})
	frappe.db.commit()
	frappe.db.set_global(INSTALLER_KEY, digest)
	frappe.db.set_global("sbi_lite_erp_installer_log", "\n".join(lines)[-60000:])
	frappe.db.commit()
	return True


def setup_lite_erp():
	run_installer()
	# Lite ERP was never installed on this site: nothing to keep
	if not frappe.db.exists("Server Script", "SBI Lite ERP"):
		return
	_workspace()
	if frappe.db.exists("DocType", "Desktop Icon"):
		_icon(LITE, LITE_ROUTE, "layout", LITE_ROLES)
		if frappe.db.exists("Web Page", {"route": "sbi_office"}):
			_icon(OFFICE, OFFICE_ROUTE, "map-pin", OFFICE_ROLES)
		frappe.cache.delete_key("desktop_icons")
		frappe.cache.delete_key("bootinfo")
	frappe.db.commit()


def _roles(wanted):
	return [r for r in wanted if frappe.db.exists("Role", r)]


def _workspace():
	if frappe.db.exists("Workspace", LITE):
		ws = frappe.get_doc("Workspace", LITE)
		if not ws.standard and ws.custom_blocks:
			return
	else:
		ws = frappe.new_doc("Workspace")
		ws.label = LITE
	ws.title = LITE
	ws.module = "SBI Projects" if frappe.db.exists("Module Def", "SBI Projects") else "Accounts"
	ws.public = 1
	ws.is_hidden = 0
	ws.standard = 0
	ws.type = "Workspace"
	ws.icon = "layout"
	ws.sequence_id = 0.5
	if frappe.db.exists("Custom HTML Block", LITE):
		ws.content = json.dumps([{"id": "sbiLiteErp01", "type": "custom_block", "data": {"custom_block_name": LITE, "col": 12}}])
		ws.set("custom_blocks", [{"custom_block_name": LITE, "label": LITE}])
	ws.set("shortcuts", [])
	ws.set("roles", [{"role": r} for r in _roles(LITE_ROLES)])
	ws.flags.ignore_links = True
	ws.flags.ignore_permissions = True
	ws.save(ignore_permissions=True)


def _icon(label, route, icon_name, wanted_roles):
	meta = frappe.get_meta("Desktop Icon")
	if frappe.db.exists("Desktop Icon", label):
		doc = frappe.get_doc("Desktop Icon", label)
	else:
		doc = frappe.new_doc("Desktop Icon")
		top = frappe.get_all("Desktop Icon", filters={"parent_icon": ["in", ["", None]]}, pluck="idx")
		doc.idx = max([i or 0 for i in top] or [0]) + 1
	values = {"label": label, "icon_type": "App", "link_type": "External", "link": route, "link_to": None,
		"icon": icon_name, "bg_color": "blue", "app": "sbi_projects", "standard": 1, "hidden": 0, "parent_icon": None}
	for field, value in values.items():
		if meta.has_field(field):
			doc.set(field, value)
	roles = _roles(wanted_roles)
	if meta.has_field("roles"):
		doc.set("roles", [{"role": r} for r in roles])
	doc.flags.ignore_links = True
	doc.flags.ignore_permissions = True
	doc.flags.ignore_mandatory = True
	doc.save(ignore_permissions=True)
	# a non-Administrator owner hides an App icon from everyone else
	frappe.db.set_value("Desktop Icon", doc.name, "owner", "Administrator", update_modified=False)
	_add_to_saved_layouts(doc, roles)


def _add_to_saved_layouts(icon, roles):
	"""Users who once arranged their desktop see their saved copy, not the live icon list."""
	if not frappe.db.exists("DocType", "Desktop Layout"):
		return
	users = {"Administrator"}
	if roles:
		users.update(frappe.get_all("Has Role", filters={"parenttype": "User", "role": ["in", roles]}, pluck="parent"))
	row = {f: icon.get(f) for f in ICON_FIELDS if icon.meta.has_field(f) or f == "name"}
	for name in frappe.get_all("Desktop Layout", pluck="name"):
		if name not in users:
			continue
		raw = frappe.db.get_value("Desktop Layout", name, "layout")
		try:
			layout = json.loads(raw) if raw else None
		except Exception:
			continue
		if not isinstance(layout, list):
			continue
		if any(isinstance(i, dict) and i.get("label") == icon.label for i in layout):
			continue
		layout.append(dict(row, child_icons=[]))
		frappe.db.set_value("Desktop Layout", name, "layout", json.dumps(layout), update_modified=False)


LITE_ROUTE = "/desk/lite-erp"


def landing_path(user=None):
	"""Where a user goes after signing in: staff whose home is the Lite ERP workspace open Lite ERP, everyone else the desk."""
	user = user or frappe.session.user
	if not user or user == "Guest":
		return "/login"
	if frappe.db.get_value("User", user, "default_workspace") == "Lite ERP" and frappe.db.exists("Workspace", "Lite ERP"):
		return LITE_ROUTE
	return "/app"


@frappe.whitelist()
def landing():
	return landing_path()
