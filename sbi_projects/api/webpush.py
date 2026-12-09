# Copyright (c) 2026, Velmaska and contributors
"""Web push for SBI Office on iPhone (Home Screen web app, iOS 16.4+) and phone / desktop browsers.

The page asks for permission and sends its push subscription to ``subscribe``. Every SBI Office
notification (a Notification Log whose message links to /sbi_office) is then sent to that user's
browsers. The Android app (1.2+) fetches the same notifications itself, so it does not need this.

Standards: RFC 8291 (message encryption, aes128gcm) and RFC 8292 (VAPID). Only ``cryptography``
and ``requests`` are used; both come with Frappe.
"""

import base64
import json
import os
import struct
import time
from urllib.parse import urlparse

import frappe
import requests
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

SETTINGS = "SBI Push Settings"
SUBS = "SBI Push Subscription"
CONTACT = "mailto:admin@shiv-bharat.com"
SITE = "https://erp.shiv-bharat.com"


def _b64u(b):
	return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _b64d(s):
	s = (s or "").strip()
	return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _ready():
	return frappe.db.exists("DocType", SETTINGS) and frappe.db.exists("DocType", SUBS)


def _keys():
	"""The site's VAPID key pair (made once, the private key kept encrypted)."""
	from frappe.utils.password import get_decrypted_password

	raw = get_decrypted_password(SETTINGS, SETTINGS, "vapid_private", raise_exception=False)
	pub = frappe.db.get_single_value(SETTINGS, "vapid_public")
	if raw and pub:
		priv = ec.derive_private_key(int.from_bytes(_b64d(raw), "big"), ec.SECP256R1())
		return priv, pub
	priv = ec.generate_private_key(ec.SECP256R1())
	raw = _b64u(priv.private_numbers().private_value.to_bytes(32, "big"))
	pub = _b64u(priv.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
	doc = frappe.get_single(SETTINGS)
	doc.vapid_public = pub
	doc.vapid_private = raw
	doc.flags.ignore_permissions = True
	doc.save(ignore_permissions=True)
	frappe.db.commit()
	return priv, pub


def encrypt(p256dh, auth, payload):
	"""RFC 8291 aes128gcm body for one subscription."""
	ua_pub = _b64d(p256dh)
	auth_secret = _b64d(auth)
	as_priv = ec.generate_private_key(ec.SECP256R1())
	as_pub = as_priv.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
	shared = as_priv.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua_pub))
	ikm = HKDF(algorithm=hashes.SHA256(), length=32, salt=auth_secret, info=b"WebPush: info\x00" + ua_pub + as_pub).derive(shared)
	salt = os.urandom(16)
	cek = HKDF(algorithm=hashes.SHA256(), length=16, salt=salt, info=b"Content-Encoding: aes128gcm\x00").derive(ikm)
	nonce = HKDF(algorithm=hashes.SHA256(), length=12, salt=salt, info=b"Content-Encoding: nonce\x00").derive(ikm)
	body = AESGCM(cek).encrypt(nonce, payload + b"\x02", None)
	return salt + struct.pack("!L", 4096) + bytes([len(as_pub)]) + as_pub + body


def vapid_header(endpoint, priv, pub):
	"""RFC 8292 Authorization header for the push service of this endpoint."""
	u = urlparse(endpoint)
	head = _b64u(json.dumps({"typ": "JWT", "alg": "ES256"}, separators=(",", ":")).encode())
	claims = _b64u(json.dumps({"aud": u.scheme + "://" + u.netloc, "exp": int(time.time()) + 12 * 3600, "sub": CONTACT}, separators=(",", ":")).encode())
	r, s = decode_dss_signature(priv.sign((head + "." + claims).encode(), ec.ECDSA(hashes.SHA256())))
	return "vapid t=" + head + "." + claims + "." + _b64u(r.to_bytes(32, "big") + s.to_bytes(32, "big")) + ", k=" + pub


@frappe.whitelist()
def vapid_key():
	if not _ready():
		return {"key": ""}
	return {"key": _keys()[1]}


@frappe.whitelist()
def subscribe(sub, user_agent=None):
	"""Save this browser's push subscription for the logged-in user."""
	if frappe.session.user == "Guest" or not _ready():
		return {"ok": 0}
	s = json.loads(sub) if isinstance(sub, str) else sub
	endpoint = (s or {}).get("endpoint") or ""
	keys = (s or {}).get("keys") or {}
	if not endpoint.startswith("https://") or not keys.get("p256dh") or not keys.get("auth"):
		frappe.throw("This browser sent an incomplete push subscription.")
	name = frappe.db.get_value(SUBS, {"endpoint": endpoint})
	doc = frappe.get_doc(SUBS, name) if name else frappe.new_doc(SUBS)
	doc.user = frappe.session.user
	doc.endpoint = endpoint
	doc.p256dh = keys.get("p256dh")
	doc.auth = keys.get("auth")
	doc.user_agent = (user_agent or "")[:140]
	doc.flags.ignore_permissions = True
	doc.save(ignore_permissions=True)
	return {"ok": 1, "name": doc.name}


@frappe.whitelist()
def unsubscribe(endpoint):
	if _ready():
		for n in frappe.get_all(SUBS, filters={"endpoint": endpoint, "user": frappe.session.user}, pluck="name"):
			frappe.delete_doc(SUBS, n, ignore_permissions=True)
	return {"ok": 1}


def send_to_user(user, data):
	"""Send one notification ({t, b, u}) to every browser of this user. Returns how many got it."""
	if not _ready():
		return 0
	subs = frappe.get_all(SUBS, filters={"user": user}, fields=["name", "endpoint", "p256dh", "auth"])
	if not subs:
		return 0
	priv, pub = _keys()
	payload = json.dumps(data).encode()
	sent = 0
	for s in subs:
		try:
			r = requests.post(s.endpoint, data=encrypt(s.p256dh, s.auth, payload), timeout=20, headers={
				"Authorization": vapid_header(s.endpoint, priv, pub), "TTL": "21600", "Urgency": "high",
				"Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream"})
			if r.status_code in (404, 410):
				# the browser / phone removed this subscription
				frappe.delete_doc(SUBS, s.name, ignore_permissions=True)
			elif r.status_code < 300:
				sent += 1
				frappe.db.set_value(SUBS, s.name, "last_sent", frappe.utils.now_datetime(), update_modified=False)
			else:
				frappe.db.set_value(SUBS, s.name, "last_error", (str(r.status_code) + " " + (r.text or ""))[:140], update_modified=False)
		except Exception as e:
			frappe.db.set_value(SUBS, s.name, "last_error", str(e)[:140], update_modified=False)
	frappe.db.commit()
	return sent


def _message(doc):
	subj = frappe.utils.strip_html(doc.subject or "")
	cut = subj.find(". ")
	link = SITE + "/sbi_office"
	content = doc.email_content or ""
	i = content.find("/sbi_office#")
	if i >= 0:
		for k in ("punch", "report"):
			if content[i + 12:i + 12 + len(k)] == k:
				link = SITE + "/sbi_office#" + k
	return {"t": (subj[:cut] if cut > 0 else "SBI Office")[:120], "b": (subj[cut + 2:] if cut > 0 else subj)[:500], "u": link}


def on_notification_log(doc, method=None):
	"""Notification Log after_insert: SBI Office notifications also go to the user's browsers."""
	try:
		if doc.get("type") != "Alert" or "sbi_office" not in (doc.get("email_content") or ""):
			return
		if not _ready() or not frappe.db.exists(SUBS, {"user": doc.for_user}):
			return
		frappe.enqueue("sbi_projects.api.webpush.send_log", queue="short", log_name=doc.name, enqueue_after_commit=True)
	except Exception:
		frappe.log_error(title="SBI web push")


def send_log(log_name):
	if not frappe.db.exists("Notification Log", log_name):
		return
	doc = frappe.get_doc("Notification Log", log_name)
	send_to_user(doc.for_user, _message(doc))
