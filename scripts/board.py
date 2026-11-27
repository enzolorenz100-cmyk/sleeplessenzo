#!/usr/bin/env python3
"""Baut data/board.json aus GitHub-Issues (Label beitritt / checkin). Nur Standardbibliothek."""
import json, os, re, sys, urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

REPO = os.environ.get("GITHUB_REPOSITORY", "enzolorenz100-cmyk/sleeplessenzo")
TOKEN = os.environ.get("GITHUB_TOKEN", "")
HOST = "enzolorenz100-cmyk"          # Enzo: eigene Zeile, nicht im Ranking
PLAETZE = 30
TZ = ZoneInfo("Europe/Berlin")
URL_RE = re.compile(r"^https://[^\s<>\"']{4,300}$")
HANDLE_RE = re.compile(r"^[A-Za-z0-9._]{1,30}$")
AV_DIR = "data/avatare"

def api(path, method="GET", body=None):
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}{path}", method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Accept": "application/vnd.github+json", "User-Agent": "nachtschicht-board",
                 **({"Authorization": f"Bearer {TOKEN}"} if TOKEN else {})})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read() or "null")

def issues(label, state="all"):
    out, page = [], 1
    while True:
        b = api(f"/issues?labels={label}&state={state}&per_page=100&page={page}")
        out += [i for i in b if "pull_request" not in i]
        if len(b) < 100: return out
        page += 1

def felder(body):
    """Issue-Formular-Text -> {Überschrift: Wert}."""
    d = {}
    for blk in re.split(r"^### ", body or "", flags=re.M)[1:]:
        kopf, _, wert = blk.partition("\n")
        wert = wert.strip()
        d[kopf.strip()] = "" if wert == "_No response_" else wert
    return d

def zahl(s):
    s = (s or "").replace(".", "").replace(",", ".").strip()
    try:
        v = float(s); return v if 0 <= v < 1e7 else None
    except ValueError:
        return None

def kurz(s, n): return re.sub(r"\s+", " ", s or "").strip()[:n]

def handle(s):
    h = kurz(s, 40).lstrip("@").strip("/")
    return h if HANDLE_RE.match(h) else ""

def woche(dt):  # Montag 00:00 Berlin der Woche von dt
    t = dt.astimezone(TZ); return (t - timedelta(days=t.weekday())).date()

def baue(beitritte, checkins, jetzt):
    offen = sorted([i for i in beitritte if i["state"] == "open"
                    and not any(l["name"] == "gesperrt" for l in i["labels"])], key=lambda i: i["created_at"])
    leute, seen = {}, set()
    for i in offen:
        f, login = felder(i["body"]), i["user"]["login"]
        if login in seen: continue
        if "[X] Ich bin mindestens 18" not in f.get("Bestätigung", ""): continue
        profil = f.get("Profil-Link", "")
        seen.add(login)
        plat, hd = kurz(f.get("Plattform"), 20), handle(f.get("Handle"))
        leute[login] = {"tiktok": handle(f.get("TikTok-Handle")) or (hd if plat == "TikTok" else ""),
            "instagram": handle(f.get("Instagram-Handle")) or (hd if plat == "Instagram" else ""),"login": login, "name": kurz(f.get("Anzeigename"), 40) or login,
            "handle": kurz(f.get("Handle"), 40).lstrip("@"), "plattform": kurz(f.get("Plattform"), 20),
            "profil": profil if URL_RE.match(profil) else "", "projekt": kurz(f.get("Was baust du gerade?"), 90),
            "host": login == HOST, "seit": i["created_at"][:10], "issue": i["number"], "tage": set(), "lf": None}
    if HOST not in leute:  # Gastgeber-Zeile auch ohne eigenes Beitritts-Issue
        leute[HOST] = {"login": HOST, "name": "Enzo", "handle": "sleeplessenzo", "plattform": "TikTok",
            "profil": "https://www.tiktok.com/@sleeplessenzo", "projekt": "Jarvis, 304 und diese Seite",
            "tiktok": "sleeplessenzo", "instagram": "",
            "host": True, "seit": "2026-11-27", "issue": None, "tage": set(), "lf": None}
    gaeste = [l for l in leute if not leute[l]["host"]]
    mitglieder = set(gaeste[:PLAETZE]) | {l for l in leute if leute[l]["host"]}
    warte = len(gaeste) - min(len(gaeste), PLAETZE)
    for c in sorted(checkins, key=lambda i: i["created_at"]):
        login = c["user"]["login"]
        if login not in mitglieder: continue
        f = felder(c["body"]); link = f.get("Beleg-Link", "")
        t = datetime.fromisoformat(c["created_at"].replace("Z", "+00:00"))
        if URL_RE.match(link): leute[login]["tage"].add(t.astimezone(TZ).date())
        lf = {k: zahl(f.get(lab)) for k, lab in [("woerter", "LocalFlow Wörter (7 Tage)"), ("diktate", "LocalFlow Diktate (7 Tage)"),
              ("minuten", "LocalFlow Sprechminuten (7 Tage)"), ("agent_h", "Agentic Hours (7 Tage)")]}
        if any(v is not None for v in lf.values()) and (jetzt - t).days < 7:
            lf["quelle"] = "localflow" if kurz(f.get("Quelle"), 20).lower() == "localflow" else "selbst"
            leute[login]["lf"] = lf
    heute = jetzt.astimezone(TZ).date(); w0 = woche(jetzt); vw0 = w0 - timedelta(days=7)
    zeilen = []
    for login in mitglieder:
        p = leute[login]; tage = p.pop("tage")
        p["verlauf"] = [1 if (heute - timedelta(days=27 - k)) in tage else 0 for k in range(28)]
        def im(a, b): return sum(1 for d in tage if a <= d < b)
        woch = im(w0, w0 + timedelta(days=7)); vorw = im(vw0, w0)
        streak, ws = 0, w0 if woch >= 3 else vw0
        while im(ws, ws + timedelta(days=7)) >= 3: streak += 1; ws -= timedelta(days=7)
        lf = p["lf"]
        if lf:
            h = (lf.get("minuten") or 0) / 60
            lf["hebel"] = round(lf["agent_h"] / h, 1) if lf.get("agent_h") is not None and h > 0 else None
        p.update({"w": woch, "vw": vorw, "m": im(heute - timedelta(days=29), heute + timedelta(days=1)),
                  "a": len(tage), "streak": streak, "heute": heute in tage})
        zeilen.append(p)
    def rang(key):
        r = sorted([z for z in zeilen if not z["host"]], key=lambda z: (-z[key], -z["streak"], z["seit"]))
        return {z["login"]: k + 1 for k, z in enumerate(r)}
    rw, rv = rang("w"), rang("vw")
    for z in zeilen:
        z["rang"] = rw.get(z["login"]); z["delta"] = (rv[z["login"]] - rw[z["login"]]) if z["vw"] and not z["host"] else None
    zeilen.sort(key=lambda z: (z["host"], z["rang"] or 0))
    # Kennzahlen fürs Lagebild: nur aus den Issues gezählt, keine Besucherdaten.
    def tag(i): return datetime.fromisoformat(i["created_at"].replace("Z", "+00:00")).astimezone(TZ).date()
    gez = [c for c in checkins if c["user"]["login"] in mitglieder]
    lf_zeilen = [z["lf"] for z in zeilen if z.get("lf")]
    kennzahlen = {"beitritt_issues": len(beitritte), "beitritte_heute": sum(1 for i in beitritte if tag(i) == heute),
        "checkins_heute": sum(1 for c in gez if tag(c) == heute), "checkins_7d": sum(1 for c in gez if (heute - tag(c)).days < 7),
        "checkins_abgelehnt_7d": sum(1 for c in checkins if c["user"]["login"] not in mitglieder and (heute - tag(c)).days < 7),
        "aktiv_heute": sum(1 for z in zeilen if z["heute"]), "lf_meldungen": len(lf_zeilen),
        "lf_woerter_7d": sum((l.get("woerter") or 0) for l in lf_zeilen), "agent_h_7d": sum((l.get("agent_h") or 0) for l in lf_zeilen)}
    return {"stand": jetzt.astimezone(TZ).isoformat(timespec="minutes"), "woche_ab": w0.isoformat(),
            "plaetze": PLAETZE, "belegt": len([z for z in zeilen if not z["host"]]), "warteliste": warte,
            "kennzahlen": kennzahlen, "builder": zeilen}

def avatare(daten, jetzt_ts):
    """Profilbild je Builder: TikTok (über unavatar.io), sonst GitHub. Liegt danach im eigenen Repo,
    Besucher laden also nichts von Dritten. Instagram liefert ohne Bezahlschlüssel nichts (gemessen 27.11.: 403)."""
    os.makedirs(AV_DIR, exist_ok=True)
    for z in daten["builder"]:
        alt = [f for f in os.listdir(AV_DIR) if f.startswith(z["login"] + ".")]
        if alt and jetzt_ts - os.path.getmtime(os.path.join(AV_DIR, alt[0])) < 7 * 86400:
            z["avatar"] = f"{AV_DIR}/{alt[0]}"; continue
        quellen = ([f"https://unavatar.io/tiktok/{z['tiktok']}?fallback=false"] if z.get("tiktok") else []) + \
                  [f"https://avatars.githubusercontent.com/{z['login']}?s=240"]
        for url in quellen:
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "nachtschicht-board"}), timeout=25) as r:
                    typ, roh = r.headers.get("Content-Type", ""), r.read(600_000)
                endung = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}.get(typ.split(";")[0])
                if not endung or len(roh) < 500: continue
                for f in alt: os.remove(os.path.join(AV_DIR, f))
                ziel = f"{AV_DIR}/{z['login']}.{endung}"; open(ziel, "wb").write(roh)
                z["avatar"] = ziel; z["avatar_quelle"] = "tiktok" if "unavatar" in url else "github"; break
            except Exception as e:
                print("Avatar fehlgeschlagen", z["login"], url.split("?")[0], e, file=sys.stderr)
        else:
            if alt: z["avatar"] = f"{AV_DIR}/{alt[0]}"

def melde(nr, text):
    try: api(f"/issues/{nr}/comments", "POST", {"body": text})
    except Exception as e: print("Kommentar fehlgeschlagen", nr, e, file=sys.stderr)

if __name__ == "__main__":
    if "--fixture" in sys.argv:
        fx = json.load(open(sys.argv[sys.argv.index("--fixture") + 1]))
        print(json.dumps(baue(fx["beitritte"], fx["checkins"], datetime.fromisoformat(fx["jetzt"])), ensure_ascii=False, indent=1, default=str)); sys.exit()
    jetzt = datetime.now(ZoneInfo("UTC"))
    b, c = issues("beitritt"), issues("checkin")
    daten = baue(b, c, jetzt)
    # Rückmeldung + offene Check-ins schließen (nur mit Token, also nur in der Action)
    if TOKEN:
        mit = {z["login"]: z for z in daten["builder"]}
        for i in b:
            if i["state"] == "open" and i["comments"] == 0:
                z = mit.get(i["user"]["login"])
                melde(i["number"], f"Du bist drin. Platz {daten['belegt']} von {daten['plaetze']} ist belegt, dein Profil steht in wenigen Minuten auf https://sleeplessenzo.com/#board" if z
                      else "Danke! Saison 1 ist voll oder die 18+-Bestätigung fehlt. Du stehst auf der Warteliste.")
        for i in c:
            if i["state"] == "open":
                z = mit.get(i["user"]["login"])
                melde(i["number"], f"Gezählt. Diese Woche: {z['w']} Punkte, Serie: {z['streak']} Wochen." if z
                      else "Nicht gezählt: Du bist noch nicht beigetreten. Erst hier eintragen: https://sleeplessenzo.com/nacht.html")
                api(f"/issues/{i['number']}", "PATCH", {"state": "closed", "state_reason": "completed"})
        daten = baue(b, issues("checkin"), jetzt)
    os.makedirs("data", exist_ok=True)
    avatare(daten, jetzt.timestamp())
    json.dump(daten, open("data/board.json", "w"), ensure_ascii=False, indent=1, default=str)
    print(f"board.json: {daten['belegt']}/{daten['plaetze']} belegt, Warteliste {daten['warteliste']}")
