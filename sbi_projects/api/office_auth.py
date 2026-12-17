# Copyright (c) 2026, Velmaska and contributors
"""SBI Office: stay signed in on a phone until the person taps "Log out".

After a normal login the app asks ``register`` for a random device key and keeps it on the
phone. When the server session ends (Frappe logs a user out after days without use), the app
sends that key to ``login`` and gets a fresh session without typing the password again.

Only a SHA-256 hash of the key is stored (DocType "SBI Device Login", made by the Lite ERP
installer). "Log out" in the app calls ``forget``; deleting a row (or disabling the user, or
changing the password) also ends that phone's sign-in.
"""

import hashlib
import secrets

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import now_datetime

DT = "SBI Device Login"


def _hash(token):
	return hashlib.sha256((token or "").encode()).hexdigest()


def _ready():
	return frappe.db.exists("DocType", DT)


@frappe.whitelist(methods=["POST"])
def register(device=None):
	"""Give this phone a device key (logged-in users only)."""
	if frappe.session.user == "Guest" or not _ready():
		return {}
	token = secrets.token_urlsafe(32)
	frappe.get_doc({
		"doctype": DT,
		"user": frappe.session.user,
		"token_hash": _hash(token),
		"device": (device or "")[:140],
		"last_used": now_datetime(),
		"password_changed": _pw_stamp(frappe.session.user),
	}).insert(ignore_permissions=True)
	return {"token": token}


@frappe.whitelist(allow_guest=True, methods=["POST"])
@rate_limit(limit=30, seconds=600)
def login(token=None):
	"""Sign this phone in again with its device key."""
	if not token or not _ready():
		return {"ok": 0}
	row = frappe.db.get_value(DT, {"token_hash": _hash(token)}, ["name", "user", "password_changed"], as_dict=True)
	if not row:
		return {"ok": 0}
	enabled = frappe.db.get_value("User", row.user, "enabled")
	# a disabled user, or a password changed after this phone signed in, ends the device sign-in
	if not enabled or (row.password_changed or "") != _pw_stamp(row.user):
		frappe.delete_doc(DT, row.name, ignore_permissions=True, force=True)
		frappe.db.commit()
		return {"ok": 0}
	frappe.local.login_manager.login_as(row.user)
	frappe.db.set_value(DT, row.name, "last_used", now_datetime(), update_modified=False)
	frappe.db.commit()
	return {"ok": 1, "user": row.user}


@frappe.whitelist(methods=["POST"])
def forget(token=None):
	"""Log out on this phone: its device key stops working."""
	if not token or not _ready():
		return {"ok": 1}
	name = frappe.db.get_value(DT, {"token_hash": _hash(token)}, "name")
	if name:
		frappe.delete_doc(DT, name, ignore_permissions=True, force=True)
	return {"ok": 1}


def _pw_stamp(user):
	"""A short fingerprint of the stored password hash: it changes when the password changes, so old phone keys stop working."""
	try:
		ts = frappe.db.sql("""select password from `__Auth` where doctype='User' and name=%s and fieldname='password'""", user)
		return _hash(str(ts[0][0]))[:20] if ts and ts[0][0] else ""
	except Exception:
		return ""
