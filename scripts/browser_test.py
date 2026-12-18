# Browser end-to-end test: three people on three "devices" against a local server.
# Run `npm run dev` first, then: python3 scripts/browser_test.py
# Needs: pip install playwright && playwright install chromium
import re, sys, time, datetime
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8787"
RUN = str(int(time.time()))[-5:]  # fresh people each run
results = []
def ok(cond, msg):
    results.append(cond); print(("PASS " if cond else "FAIL ") + msg)

def dev_sign_in(pg, name, check=False):
    pg.fill("#lDev", name); pg.click("form[data-f=dev] button")
    try: pg.wait_for_selector("form[data-f=consent], [data-l=new], #parent:visible", timeout=15000)
    except Exception: pass
    if pg.is_visible("form[data-f=consent]"):
        if check:
            pg.click("form[data-f=consent] .pri"); time.sleep(0.4)
            ok(pg.is_visible("form[data-f=consent]"), "Consent screen can't be skipped without ticking the box")
        pg.check("#cHealth"); pg.click("form[data-f=consent] .pri")
    elif check: ok(False, "Consent screen appears for a new account")

def wait_text(pg, text, timeout=20000):
    try:
        pg.wait_for_function("t => document.body.innerText.includes(t)", arg=text, timeout=timeout); return True
    except Exception:
        return False

# a dose due ten minutes ago, so "I took it" is on offer whatever time the tests run
NOWISH = (datetime.datetime.now() - datetime.timedelta(minutes=10)).strftime("%H:%M")
with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    outside = []
    def page(name):
        ctx = b.new_context(viewport={"width": 1200, "height": 900})
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
        pg.on("request", lambda r: outside.append(r.url) if not r.url.startswith(("http://127.0.0.1", "http://localhost", "data:", "blob:", "file:", "https://accounts.google.com/gsi/", "https://ssl.gstatic.com/_/gsi/", "https://fhir.epic.com/", "mailto:", "https://www.googleapis.com/calendar/")) else None)  # Google sign-in button and its own frame; Epic's test MyChart (faked below)
        return pg

    # --- Sarah sets up her mother ---
    sarah = page("Sarah"); sarah.goto(BASE + "/signin")
    sarah.wait_for_selector("#lDev")
    ok(sarah.eval_on_selector(".fbhero", "e => !!e.querySelector('svg.fbs[data-tod]')"), "The sign-in screen shows the Footbridge scene")
    dev_sign_in(sarah, "Sarah " + RUN, check=True)
    sarah.wait_for_selector("[data-l=new]")
    ok(sarah.locator(".starts [data-l=new]").count() == 3 and sarah.inner_text(".starts .start >> nth=0").startswith("Just me"),
       "A new account starts with three choices, Just me first")
    sarah.click("[data-l=new][data-k=adult]")
    ok(sarah.is_checked("#fP [name=nK][value=adult]"), "Someone I care for opens the form set to adult care")
    sarah.fill("#nN", "Mom"); sarah.fill("#nF", "Margaret Doyle"); sarah.fill("#nR", "Mother"); sarah.click("#fP .pri")
    sarah.wait_for_selector("#recCode")
    code = sarah.input_value("#recCode")
    ok(re.fullmatch(r"[0-9A-Z]{4}(-[0-9A-Z]{1,4})+", code) is not None, f"Sarah adds her mother and gets a recovery code ({code[:9]}...)")
    sarah.click("#mBox .pri")
    ok(not sarah.is_visible("#gate"), "Sign-in screen closes once someone is added")

    # add a medication
    sarah.click("[data-tab=meds]"); sarah.click(".hd [data-a=newMed]")
    sarah.fill("#mN", "Lisinopril"); sarah.fill("#mD", "10 mg tablet"); sarah.fill("#mT", NOWISH); sarah.click("#fM .pri")
    time.sleep(2)

    # --- MyChart: back from Epic's sign-in, records read on this device, reviewed, then added ---
    EPIC = "https://fhir.epic.com/interconnect-fhir-oauth/"
    seen = {}
    def epic(route):
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "authorization, accept, content-type", "access-control-allow-methods": "GET, POST"})
        u = route.request.url
        if u.endswith("/oauth2/token"):
            seen["token"] = route.request.post_data or ""
            return route.fulfill(json={"access_token": "tok-123", "token_type": "Bearer", "patient": "P1"}, headers={"access-control-allow-origin": "*"})
        seen.setdefault("auth", []).append(route.request.headers.get("authorization"))
        if "/Patient/P1" in u:
            body = {"resourceType": "Patient", "name": [{"use": "official", "text": "Margaret Doyle"}], "birthDate": "1946-03-02"}
        elif "MedicationRequest" in u:
            body = {"resourceType": "Bundle", "entry": [
                {"resource": {"resourceType": "MedicationRequest", "medicationReference": {"display": "Lisinopril 10 MG Oral Tablet"}, "dosageInstruction": [{"text": "Take 1 tablet by mouth daily"}]}},
                {"resource": {"resourceType": "MedicationRequest", "medicationCodeableConcept": {"text": "Metformin 500 MG Oral Tablet"}, "dosageInstruction": [{"text": "Take 1 tablet twice daily with meals"}], "reasonCode": [{"text": "Type 2 diabetes"}]}},
                {"resource": {"resourceType": "OperationOutcome"}}]}
        else:
            body = {"resourceType": "Bundle", "entry": [{"resource": {"resourceType": "AllergyIntolerance", "code": {"text": "Penicillin"}, "reaction": [{"manifestation": [{"text": "Hives"}]}]}}]}
        route.fulfill(json=body, headers={"access-control-allow-origin": "*"})
    sarah.route(EPIC + "**", epic)
    pid = sarah.evaluate("S.cur")
    sarah.evaluate("""p => sessionStorage.setItem('fb-mychart', JSON.stringify({state:'st1', verifier:'v'.repeat(64), token:'https://fhir.epic.com/interconnect-fhir-oauth/oauth2/token', base:'https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/', clientId:'test-client', person:p, org:"Epic's test system", at:Date.now()}))""", pid)
    sarah.goto(BASE + "/mychart/callback?code=abc&state=st1")
    ok(wait_text(sarah, "This record is for Margaret Doyle"), "Back from MyChart: the record is read on this device and shown for review")
    ok("code_verifier=" in seen.get("token", "") and "code=abc" in seen.get("token", ""), "The sign-in code is traded with its PKCE verifier")
    ok(all(a == "Bearer tok-123" for a in seen.get("auth", [])) and len(seen.get("auth", [])) == 3, "Patient, medicines and allergies are read with the token")
    ok(sarah.url.rstrip("/") == BASE, "The address bar is tidied after coming back from MyChart")
    rows = sarah.eval_on_selector_all("#fMc input[type=checkbox]", "xs => xs.map(x => x.checked)")
    ok(rows == [False, True, True], "Medicines already on the list start unticked; new ones and allergies start ticked")
    sarah.click("#fMc .pri"); time.sleep(1.5)
    ok(wait_text(sarah, "Metformin 500 MG Oral Tablet") and wait_text(sarah, "No reminder times yet"), "Picked medicines are added, waiting for reminder times")
    ok("Penicillin (hives)" in sarah.input_value("#medAl"), "Allergies are added to the allergy list")
    ok(sarah.evaluate("() => !JSON.stringify({...localStorage, ...sessionStorage}).includes('tok-123')"), "The MyChart token isn't saved anywhere")
    # a MyChart record for someone else (a parent's proxy pick) is caught before anything is added
    def epic2(route):
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "authorization, accept, content-type", "access-control-allow-methods": "GET, POST"})
        u = route.request.url
        if u.endswith("/oauth2/token"):
            return route.fulfill(json={"access_token": "tok-456", "patient": "P2"}, headers={"access-control-allow-origin": "*"})
        body = {"resourceType": "Patient", "name": [{"text": "Brady Cronin"}], "birthDate": "2016-05-04"} if "/Patient/" in u else {"resourceType": "Bundle", "entry": []}
        route.fulfill(json=body, headers={"access-control-allow-origin": "*"})
    sarah.unroute(EPIC + "**"); sarah.route(EPIC + "**", epic2)
    sarah.evaluate("""p => sessionStorage.setItem('fb-mychart', JSON.stringify({state:'st2', verifier:'v'.repeat(64), token:'https://fhir.epic.com/interconnect-fhir-oauth/oauth2/token', base:'https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/', clientId:'test-client', person:p, org:"Epic's test system", at:Date.now()}))""", pid)
    sarah.goto(BASE + "/mychart/callback?code=def&state=st2")
    ok(wait_text(sarah, "This record is for someone else") and wait_text(sarah, "Brady Cronin") and wait_text(sarah, "Choose again in MyChart"),
       "A MyChart record for a different person is caught before anything is added")
    sarah.click("#mBox [data-a=close]")
    sarah.unroute(EPIC + "**")

    # --- invite James ---
    sarah.click("[data-tab=info]"); sarah.select_option("#tRole", "caregiver"); sarah.click("[data-l=invite]")
    sarah.wait_for_selector("#invLink"); link = sarah.input_value("#invLink"); sarah.click("#mBox [data-a=close]")
    ok("/join#" in link, "Sarah creates an invite link")

    james = page("James"); james.goto(link)
    ok(wait_text(james, "You've Been Invited"), "James opens the link and sees the invite")
    ok("#" not in james.url, "The secret is removed from the address bar")
    dev_sign_in(james, "James " + RUN)
    ok(wait_text(james, "Welcome to the team"), "James joins after signing in")
    james.click("[data-tab=meds]")
    ok(wait_text(james, "Lisinopril"), "James can read the medication Sarah added")

    # --- both edit at the same time ---
    james.click("[data-tab=calendar]"); james.click(".hd [data-a=newAppt]")
    james.fill("#aT", "Dr. Patel check-up"); james.click("#fA .pri")
    sarah.click("[data-tab=info]"); sarah.fill("#cN", "CVS Pharmacy"); sarah.fill("#cR", "Pharmacy"); sarah.fill("#cP", "(555) 440-7781"); sarah.click("[data-a=addC]")
    time.sleep(1)
    sarah.click("[data-tab=calendar]")
    ok(wait_text(sarah, "Dr. Patel check-up"), "James's new appointment shows up for Sarah")
    james.click("[data-tab=info]")
    ok(wait_text(james, "CVS Pharmacy"), "Sarah's new contact shows up for James (both edits kept)")

    # --- Margaret joins on her own device ---
    sarah.click("[data-tab=info]"); sarah.select_option("#tRole", "recipient"); sarah.click("[data-l=invite]")
    sarah.wait_for_selector("#invLink"); link2 = sarah.input_value("#invLink")
    sarah.fill("#invTo", "margaret@example.com")
    sarah.route("mailto:**", lambda r: r.abort())
    sarah.click("[data-l=invEmail]"); time.sleep(0.5)
    mailto = sarah.get_attribute("[data-l=invEmail]", "data-mailto") or ""
    from urllib.parse import unquote
    ok(mailto.startswith("mailto:margaret%40example.com?subject=") and link2 in unquote(mailto) and "set up Footbridge for you" in unquote(mailto),
       "Email invite opens a ready-to-send message, worded for the person cared for, with the link in it")
    sarah.click("#mBox [data-a=close]")
    mom = page("Margaret"); mom.goto(link2); mom.wait_for_selector("#lDev"); dev_sign_in(mom, "Margaret " + RUN)
    ok(wait_text(mom, "Your medicines today"), "Margaret lands on her simple screen")
    ok(not mom.is_visible("#caregiver") and not mom.is_visible(".nav") and not mom.is_visible("#vC"), "Margaret never sees the caregiver side or its menus")
    mom.evaluate("document.getElementById('vC').click()"); time.sleep(0.5)
    ok(not mom.is_visible("#caregiver") and mom.is_visible("#parent"), "Even a forced switch keeps Margaret on her own screen")
    ok(not mom.is_visible("[data-a=lockSetup]"), "Margaret's own device has no caregiver lock button")
    mom.reload(); mom.wait_for_selector("#parent:visible", timeout=20000)
    ok(not mom.is_visible("#caregiver"), "After a reload Margaret is still on her own screen")
    mom2 = page("Margaret, second device"); mom2.goto(BASE + "/signin"); mom2.wait_for_selector("#lDev"); dev_sign_in(mom2, "Margaret " + RUN)
    ok(wait_text(mom2, "needs to be approved") and not mom2.is_visible("[data-l=new]") and not mom2.is_visible("form[data-f=unlock]"),
       "On a new device Margaret gets a simple approval screen, with no caregiver setup steps")
    mom2.close()
    mom.click("[data-a=take]")
    ok(wait_text(mom, "Taken at"), "Margaret taps \"I took it\"")
    sarah.click("[data-tab=overview]")
    ok(wait_text(sarah, "Marked by Mom"), "Sarah sees that Margaret took her medicine")

    # --- typed messages both ways: Sarah writes, Margaret writes back and starts her own ---
    sarah.click("[data-tab=msgs]"); sarah.fill("#mTxt", "The eye doctor moved to 2 pm."); sarah.click("[data-a=send]")
    time.sleep(9); mom.reload(); mom.wait_for_selector("#parent:visible", timeout=20000)
    ok(wait_text(mom, "The eye doctor moved to 2 pm."), "Margaret gets Sarah's typed message")
    mom.click("[data-a=upReplyOpen]"); mom.fill("textarea[id^=rp-]", "Thank you, I'll be ready at 1:30."); mom.click("[data-a=upReply]")
    mom.fill("#upTxt", "Could someone bring milk tomorrow?"); mom.focus("[data-a=zoom] >> nth=0")
    sarah.click("[data-tab=calendar]"); sarah.click(".hd [data-a=newAppt]"); sarah.fill("#aT", "Haircut"); sarah.click("#fA .pri")
    time.sleep(10)
    ok(mom.input_value("#upTxt") == "Could someone bring milk tomorrow?", "A half-written message isn't wiped when an update arrives from someone else")
    mom.click("[data-a=upSend]")
    ok(wait_text(mom, "Your reply") and wait_text(mom, "Could someone bring milk tomorrow?") and not mom.is_visible("text=The eye doctor moved to 2 pm."),
       "Margaret types a reply and a message of her own; the note she answered is cleared")
    time.sleep(9); sarah.reload(); sarah.wait_for_selector("[data-tab=overview]"); sarah.click("[data-tab=overview]")
    ok(wait_text(sarah, "Could someone bring milk tomorrow?") and wait_text(sarah, "ready at 1:30"), "Sarah sees both of Margaret's messages on her Overview")
    sarah.click("[data-tab=msgs]")
    ok(wait_text(sarah, "Conversation") and wait_text(sarah, 'reply to "The eye doctor moved to 2 pm."'), "Messages shows them as a conversation")
    sarah.click("[data-tab=overview]"); james.reload(); james.wait_for_selector("[data-tab=overview]", timeout=20000)

    # --- patient portal link syncs to the other caregiver ---
    sarah.click("[data-tab=info]"); sarah.fill("#ptN", "Hartford HealthCare MyChart"); sarah.fill("#ptU", "mychart.hartfordhealthcare.org"); sarah.click("[data-a=addPortal]")
    james.click("[data-tab=overview]"); james.click("[data-tab=info]")
    ok(wait_text(james, "Hartford HealthCare MyChart"), "A MyChart link Sarah adds shows up for James")


    # --- document vault, team plan, "since you last looked", sheets ---
    from PIL import Image as _I
    _I.new("RGB", (1200, 760), (40, 90, 170)).save("/tmp/pl_card.png")
    sarah.click("[data-tab=overview]"); sarah.click("[data-tab=info]")
    sarah.select_option("#dvT", "Insurance card (front)"); sarah.set_input_files("#dvF", "/tmp/pl_card.png"); sarah.click("#dvGo")
    ok(sarah.wait_for_selector("[data-a=docView]", timeout=15000) is not None, "Sarah adds a photo of the insurance card")
    sarah.click("[data-tab=team]"); sarah.click("[data-a=tmCover] >> nth=1")
    sarah.fill("#tkT", "Pick up prescriptions"); sarah.click("#fTask .pri")
    sarah.fill("#exW", "Copay"); sarah.fill("#exA", "30"); sarah.click("#fExp .pri")
    ok(wait_text(sarah, "spent this month") and wait_text(sarah, "owes you"), "Sarah claims a day, adds a to-do and splits an expense")
    time.sleep(9); james.reload(); james.wait_for_selector("[data-tab=overview]")
    ok(wait_text(james, "Since you last looked") and wait_text(james, "added the document"), "James sees what Sarah changed since he last looked")
    james.click("[data-tab=info]"); james.click("[data-a=docView] >> nth=0")
    ok(james.wait_for_selector("img.docimg", timeout=15000) and james.evaluate("document.querySelector('img.docimg').naturalWidth") > 100, "James opens the encrypted document Sarah uploaded")
    james.keyboard.press("Escape"); james.click("[data-tab=team]")
    ok(wait_text(james, "Pick up prescriptions") and james.is_visible(".namechip"), "James sees Sarah's claimed day and to-do")

    # --- caregiver handoff: Sarah hands the shift to James; he reads it and accepts ---
    sarah.click("[data-tab=overview]"); sarah.click("[data-tab=team]")
    ok(wait_text(sarah, "Caregiver handoff"), "Team plan has a Caregiver handoff card")
    sarah.click("[data-a=hoNew]"); sarah.wait_for_selector("#hoTo")
    ok("James " + RUN in sarah.inner_text("#hoTo") and "Sarah " + RUN not in sarah.inner_text("#hoTo") and "Margaret" not in sarah.inner_text("#hoTo"),
       "The handoff can go to another caregiver, not to Sarah herself or the person cared for")
    prev = sarah.inner_text(".hoprev")
    ok("Lisinopril" in prev and "Pick up prescriptions" in prev and "Dr. Patel check-up" in prev,
       "Footbridge fills in medicines, open to-dos and the week's appointments")
    sarah.fill("#hoN", "She napped after lunch. Watch her water tonight.")
    sarah.click("#hoGo")
    ok(wait_text(sarah, "You handed off to James " + RUN) and wait_text(sarah, "waiting to be accepted"), "Sarah sees the handoff waiting for James")
    time.sleep(9); james.reload(); james.wait_for_selector("[data-tab=overview]"); james.click("[data-tab=overview]")
    ok(wait_text(james, "Sarah " + RUN + " handed off to you") and wait_text(james, "Watch her water tonight"), "James gets the handoff on his Overview, with Sarah's note")
    james.click(".hocard [data-a=hoView]"); james.wait_for_selector("#mBox .honote")
    body = james.inner_text("#mBox")
    ok("Lisinopril" in body and "Pick up prescriptions" in body, "James reads the whole handoff")
    james.click("#mBox [data-a=hoAccept]")
    ok(not james.is_visible(".hocard") and james.evaluate("C.activity[0].text") == "James " + RUN + " took over from Sarah " + RUN,
       "James accepts; the card goes away and the activity log says he took over")
    time.sleep(9); sarah.reload(); sarah.wait_for_selector("[data-tab=team]"); sarah.click("[data-tab=team]")
    ok(wait_text(sarah, "Recent handoffs") and wait_text(sarah, "You to James " + RUN) and not sarah.is_visible("[data-a=hoCancel]"), "Sarah sees that James accepted")
    mom.reload(); mom.wait_for_selector("#parent:visible", timeout=20000)
    ok("Watch her water" not in mom.inner_text("body") and "handed off" not in mom.inner_text("body"), "Margaret never sees the handoff")
    james.click("[data-tab=info]"); james.click("[data-a=shER]")
    james.wait_for_selector("#shPrev .sheet")
    ok("Emergency information" in james.text_content("#shPrev") and "Lisinopril" in james.text_content("#shPrev"), "The emergency sheet shows medicines")
    james.keyboard.press("Escape")

    # --- health log and the printable medicine list ---
    james.click("[data-tab=meds]"); james.wait_for_selector("#vK")
    james.fill("#vA", "1320"); james.fill("#vB", "84"); james.click("[data-a=vAdd]")
    ok(wait_text(james, "Enter both numbers"), "A mistyped blood pressure is caught before saving")
    james.fill("#vA", "132"); james.click("[data-a=vAdd]")
    ok(wait_text(james, "132/84"), "James logs a blood pressure reading")
    ok(james.evaluate("C.activity.some(a => /added a health reading$/.test(a.text) && !/132/.test(a.text))"), "The activity feed says a reading was added without the numbers")
    james.click("[data-a=shMeds]"); james.wait_for_selector("#shPrev .sheet")
    sheet = james.text_content("#shPrev")
    ok("Medicine and allergy list" in sheet and "Lisinopril" in sheet and "132/84" in sheet, "The printable medicine list has medicines and recent readings")
    james.keyboard.press("Escape")
    sarah.click("[data-tab=overview]"); sarah.click("[data-tab=meds]")
    ok(wait_text(sarah, "132/84"), "Sarah sees James's reading on her phone")

    # --- members ---
    sarah.click("[data-tab=info]")
    ok(wait_text(sarah, "Person cared for") and wait_text(sarah, "James"), "Care team lists James and Margaret with roles")

    # --- new device: data is locked until the recovery code is entered ---
    laptop = page("Sarah laptop"); laptop.goto(BASE + "/signin"); laptop.wait_for_selector("#lDev"); dev_sign_in(laptop, "Sarah " + RUN)
    ok(wait_text(laptop, "locked on this new device"), "On a new device Sarah's circle starts locked")
    ok(laptop.locator("form[data-f=unlock]").count() == 1 and laptop.is_visible(".devcode") and wait_text(laptop, "one approval unlocks everyone"),
       "One clear choice: approve from another device (one approval covers everyone) or enter a recovery code in a single box")
    laptop.fill("[data-f=unlock] input", "AAAA-BBBB-CCCC-DDDD"); laptop.click("[data-f=unlock] button")
    ok(wait_text(laptop, "didn't open anyone's care info"), "A wrong recovery code says so plainly")
    laptop.fill("[data-f=unlock] input", code.lower()); laptop.click("[data-f=unlock] button")
    ok(wait_text(laptop, "Unlocked"), "The recovery code unlocks it")
    laptop.click("[data-l=open]"); laptop.click("[data-tab=meds]")
    ok(wait_text(laptop, "Lisinopril"), "Care info readable on the new device")
    # --- your devices: from her main device Sarah removes the laptop; it's signed out and forgets its keys ---
    sarah.click("[data-tab=info]"); time.sleep(1.5)
    sarah.click("[data-tab=overview]"); time.sleep(5.5); sarah.click("[data-tab=info]"); time.sleep(2)
    ok(wait_text(sarah, "Your devices") and wait_text(sarah, "This device") and sarah.locator("#devCard [data-l=myDevRm]").count() == 2 and "1970" not in sarah.inner_text("#devCard"),
       "Your devices lists this device and the laptop")
    rm = sarah.locator("#devCard .ctc").filter(has_not=sarah.locator(".tag")).locator("[data-l=myDevRm]")
    rm.click(); ok(wait_text(sarah, "Tap again to remove"), "Removing a device asks for a second tap"); rm.click()
    ok(wait_text(sarah, "Device removed") and sarah.locator("#devCard [data-l=myDevRm]").count() == 1, "The laptop is removed from the list")
    laptop.reload()
    ok(wait_text(laptop, "This device was removed from your account"), "The removed laptop is signed out and told why")
    ok(laptop.evaluate("""() => new Promise(r => { const q = indexedDB.open('footbridge-keys', 1); q.onsuccess = () => { const c = q.result.transaction('keys').objectStore('keys').count(); c.onsuccess = () => r(c.result); }; })""") == 0,
       "The removed laptop's keys are deleted")
    laptop.close()

    # --- Who's free?: Sarah shares busy times from Google Calendar (Google faked here); James sees them ---
    sarah.route("https://www.googleapis.com/calendar/v3/freeBusy", lambda r: r.fulfill(status=204, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "POST"}) if r.request.method == "OPTIONS" else r.fulfill(
        json={"calendars": {"primary": {"busy": [{"start": sarah.evaluate("() => { const d = new Date(); d.setDate(d.getDate()+1); d.setHours(14,0,0,0); return d.toISOString(); }"),
                                                   "end": sarah.evaluate("() => { const d = new Date(); d.setDate(d.getDate()+1); d.setHours(16,0,0,0); return d.toISOString(); }")}]}}},
        headers={"access-control-allow-origin": "*"}))
    sarah.evaluate("""() => { window.google = { accounts: { oauth2: {
        initTokenClient: o => ({ requestAccessToken: () => setTimeout(() => o.callback({ access_token: 'g-token', expires_in: 3600 }), 10) }),
        hasGrantedAllScopes: () => true, revoke: (t, cb) => cb && cb() } } }; }""")
    sarah.click("[data-tab=calendar]")
    ok(wait_text(sarah, "Team availability"), "The Calendar tab has a Team availability card")
    sarah.click("[data-a=gcalConnect]")
    ok(wait_text(sarah, "Busy times shared") and wait_text(sarah, "You share your busy times"), "Sarah connects Google Calendar and shares only her busy times")
    ok(sarah.evaluate("() => !JSON.stringify({...localStorage, ...sessionStorage}).includes('g-token')"), "The Google permission isn't saved anywhere")
    james.reload(); james.wait_for_selector("[data-tab=calendar]", timeout=20000); james.click("[data-tab=calendar]")
    ok(wait_text(james, "sharing busy times"), "James sees that Sarah shares her busy times")
    james.evaluate("() => apptForm({ date: ds(addD(new Date(), 1)), time: '14:30' })")
    ok(wait_text(james, "Who's free then?") and "busy" in james.inner_text("#aFree") and "Sarah" in james.inner_text("#aFree"),
       "When James adds an appointment while Sarah is busy, it says so")
    james.fill("#aH", "18:00"); james.dispatch_event("#aH", "change"); time.sleep(0.3)
    ok("free" in james.inner_text("#aFree .free"), "At a time she's free, it says Sarah is free")
    james.click("#mBox [data-a=close]")
    sarah.click("[data-a=gcalStop]")
    ok(wait_text(sarah, "Stopped sharing") and wait_text(sarah, "Connect Google Calendar"), "Stop sharing removes her busy times")
    sarah.unroute("https://www.googleapis.com/calendar/v3/freeBusy")

    # --- "Me": Sarah adds her own profile; it's listed first, has no simple screen, and her own appointments count as busy ---
    momId = sarah.evaluate("S.cur")
    sarah.evaluate("personForm()"); sarah.check("#fP [name=nK][value=self]")
    ok(sarah.input_value("#nN") != "" and not sarah.is_visible("#nR"), "Choosing Myself fills in your name")
    sarah.fill("#nF", "Sarah Doyle"); sarah.click("#fP .pri")
    sarah.wait_for_selector("#recCode", timeout=20000); sarah.click("#mBox .pri"); time.sleep(1.5)
    ok(sarah.evaluate("document.querySelector('#selP option').textContent").startswith("Me (") and not sarah.is_visible("#vP"),
       "Your own profile is listed first as Me, with no simple screen to switch to")
    # self-care: written for you, with no Messages or Team plan until someone else joins
    sarah.click("[data-tab=overview]")
    ok(wait_text(sarah, "Your day") and not sarah.is_visible("#vC") and not sarah.is_visible(".nav [data-tab=msgs]") and not sarah.is_visible(".nav [data-tab=team]"),
       "Your own profile says Your day, with no view switch, Messages or Team plan")
    sarah.click("[data-tab=alerts]")
    ok(wait_text(sarah, "Your reminders") and wait_text(sarah, "A backup person (optional)"), "Alerts on your own profile is about your reminders and an optional backup")
    sarah.click("#cgMain [data-a=backupInvite]"); sarah.wait_for_selector("#tRole")
    ok(sarah.input_value("#tRole") == "caregiver" and "recipient" not in sarah.eval_on_selector_all("#tRole option", "os => os.map(o => o.value)"),
       "Invite a backup person opens the team invite, with no 'their own screen' option")
    # your own reminders come to your own device: on time, then a gentle 'Did you take…?'
    sarah.evaluate("""async()=>{const k=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
      const b=x=>btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
      const r=await fetch('/api/push/subscribe',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({endpoint:'http://127.0.0.1:8799/p/sarah',p256dh:b(await crypto.subtle.exportKey('raw',k.publicKey)),auth:b(crypto.getRandomValues(new Uint8Array(16)))})});
      window._mySub=(await r.json()).id;}""")
    mine = []
    sarah.on("request", lambda r: mine.append(r.post_data_json) if r.method == "POST" and r.url.endswith("/push") and "cancel" in (r.post_data or "") else None)
    sarah.evaluate("""async () => { C.meds.push({ id: 'sm1', name: 'Atorvastatin', dose: '20 mg', times: ['21:00'], days: [0,1,2,3,4,5,6], left: 30, perDay: 1, note: '' });
      save(); await new Promise(r => setTimeout(r, 1500)); await LIVE.push.syncReminders(C, true); }"""); sarah.wait_for_timeout(1500)
    tags = [i["tag"] for i in (mine[-1]["items"] if mine else [])]
    ok(any(t.startswith("r:") for t in tags) and any(t.startswith("miss:self:") for t in tags) and not any(t.startswith("miss:2") for t in tags),
       "On your own profile, reminders and a 'Did you take…?' follow-up go to your own device")
    sarah.evaluate("async () => { await fetch('/api/push/subscribe/' + window._mySub, { method: 'DELETE' }); }")
    sarah.evaluate("() => { C.appts.push({ id: uid(), title: 'My dentist', date: ds(addD(new Date(), 2)), time: '09:00', place: '', notes: '', questions: '', remind: 60 }); save(); render(); }")
    time.sleep(1)
    sarah.select_option("#selP", momId); time.sleep(1)
    sarah.evaluate("() => apptForm({ date: ds(addD(new Date(), 2)), time: '09:30' })")
    ok("busy" in sarah.inner_text("#aFree") and sarah.locator("#aFree .busy").count() >= 1, "Your own appointments count as busy in Who's free")
    ok(not sarah.evaluate("JSON.stringify(S.people.find(p => p.id === S.cur).appts)").count("My dentist"), "Your own appointments stay on your profile")
    sarah.click("#mBox [data-a=close]")



    # --- notifications: claiming a day sends an encrypted notification to James's device ---
    import http.server, threading
    got = []
    class H(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            n = int(self.headers.get("content-length", 0)); got.append((dict(self.headers), self.rfile.read(n))); self.send_response(201); self.end_headers()
        def log_message(self, *a): pass
    srv = http.server.HTTPServer(("127.0.0.1", 8799), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    james.evaluate("""async()=>{const k=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
      const b=x=>btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
      await fetch('/api/push/subscribe',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({endpoint:'http://127.0.0.1:8799/p/james',p256dh:b(await crypto.subtle.exportKey('raw',k.publicKey)),auth:b(crypto.getRandomValues(new Uint8Array(16)))})})}""")
    time.sleep(11); sarah.click("[data-tab=overview]"); sarah.click("[data-tab=team]"); sarah.click("[data-a=tmCover] >> nth=2")
    for _ in range(40):
        if got: break
        time.sleep(0.25)
    ok(len(got) > 0 and got[0][0].get("Content-Encoding") == "aes128gcm" and b"covering" not in got[0][1], "Claiming a day sends James an encrypted notification")
    # reminders are scheduled a week ahead, with a nudge to the team the day before they run out
    sent = []
    sarah.on("request", lambda r: sent.append(r.post_data_json) if r.method == "POST" and r.url.endswith("/push") and "cancel" in (r.post_data or "") else None)
    # (missed-dose alerts go to everyone for this check; an earlier step pointed them elsewhere)
    sarah.evaluate("async () => { const was = C.alerts; C.alerts = { ...(was || {}), escTo: null }; try { await LIVE.push.syncReminders(C, true); } finally { C.alerts = was; } }"); sarah.wait_for_timeout(1500)
    body = sent[-1] if sent else {"items": []}
    nowS = sarah.evaluate("Date.now() / 1000")
    keepAt = [i["fireAt"] for i in body["items"] if i["tag"] == "keep:"]
    later = [i for i in body["items"] if i["tag"] != "keep:" and i["fireAt"] - nowS > 2 * 86400]
    ok(len(keepAt) > 0 and 5.9 < (keepAt[0] - nowS) / 86400 < 6.1 and len(later) > 0 and all(b"Lisinopril" not in str(i).encode() for i in body["items"]),
       "Reminders are scheduled a week ahead (well past the old day and a half), with a heads-up a day before they run out, all encrypted")
    n = len(sent); sarah.evaluate("async () => { const was = C.alerts; C.alerts = { ...(was || {}), escTo: null }; try { await LIVE.push.syncReminders(C); } finally { C.alerts = was; } }"); sarah.wait_for_timeout(800)
    ok(len(sent) == n, "Nothing is resent when nothing about the reminders changed")
    srv.shutdown()
    sarah.click("[data-tab=alerts]"); ok(sarah.is_visible("#ntH"), "Alerts has a card to turn on notifications for this device")

    # --- per-person access and approving a new device ---
    sarah.click("[data-tab=overview]"); sarah.click("[data-tab=info]")
    sarah.click(f"[data-l=access] >> nth=0"); sarah.wait_for_selector("#fAcc")
    sarah.uncheck("#fAcc input[value=money]"); sarah.click("[data-l=accessOk]")
    ok(wait_text(sarah, "Access updated"), "Sarah turns off Expenses for James")
    time.sleep(2); james.reload(); james.wait_for_function("()=>{try{return LIVE._entries.size>0&&!!C}catch(e){return false}}", timeout=30000); james.click("[data-tab=team]")
    ok(wait_text(james, "You don't have access to Expenses") and james.is_visible(".noacc"), "James no longer sees Expenses")
    james.click("[data-tab=info]"); ok(james.is_visible("#dvH"), "James still sees Documents")
    sarah2 = page("Sarah2"); sarah2.goto(BASE + "/signin"); sarah2.wait_for_selector("#lDev"); dev_sign_in(sarah2, "Sarah " + RUN)
    sarah2.wait_for_selector(".devcode", timeout=20000)
    code2 = sarah2.text_content(".devcode").strip()
    ok(len(code2) == 7, "A new device waits for approval and shows a code")
    sarah.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); sarah.wait_for_selector("#devBar:not([hidden])", timeout=20000)
    ok(code2 in sarah.text_content("#devBar"), "The device Sarah already uses shows the same code")
    sarah.click("#devBar [data-dev=later]"); time.sleep(0.5)
    ok(sarah.is_hidden("#devBar"), "Sarah can put the request aside for now")
    ok(sarah2.is_visible("[data-l=ask]") and wait_text(sarah2, "Step-by-step guide"), "The new device offers to send the request again, with a link to the guide")
    sarah2.click("[data-l=ask]")
    ok(wait_text(sarah2, "Sent."), "Sending the request again says what happens next")
    sarah.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    try:
        sarah.wait_for_selector("#devBar:not([hidden])", timeout=20000); back = True
    except Exception:
        back = False
        print("DEBUG devices:", sarah.evaluate("fetch('/api/devices',{credentials:'include'}).then(r=>r.json()).then(j=>JSON.stringify(j.devices.map(d=>[d.id.slice(0,4),d.label,d.createdAt,d.askedAt,d.admitted])))"),
              "hidden:", sarah.evaluate("document.hidden"), "bar:", sarah.evaluate("document.getElementById('devBar')?.outerHTML.slice(0,200)"), "note:", sarah2.inner_text("#askNote"))
    ok(back, "A request put aside comes back when the new device asks again")
    sarah.click("[data-tab=overview]"); time.sleep(5.5); sarah.click("[data-tab=info]")
    sarah.wait_for_selector("#devCard [data-l=myDevOk]", timeout=20000)
    ok(code2 in sarah.inner_text("#devCard"), "Your devices lists the waiting device with its code and an Approve button")
    if sarah.is_visible("#devBar"): sarah.click("#devBar [data-dev=later]")
    sarah.click("#devCard [data-l=myDevOk]")
    ok(wait_text(sarah2, "Margaret", 30000), "After approval the new device opens Margaret's care info by itself")
    # on a phone, the Unlock care info button stays visible (it used to be hidden with Add person)
    sarah.set_viewport_size({"width": 390, "height": 844}); time.sleep(0.5)
    vis = sarah.evaluate("()=>{const b=document.createElement('button');b.className='ghost addp lockb';b.textContent='x';document.querySelector('.who').append(b);const v=b.offsetParent!==null&&getComputedStyle(b).display!=='none';b.remove();return v}")
    ok(vis, "On a phone, Unlock care info stays visible")
    sarah.set_viewport_size({"width": 1200, "height": 900})

    # --- a locked person nobody can unlock any more can be removed from a new device ---
    ow = page("orphan A"); ow.goto(BASE + "/signin"); ow.wait_for_selector("#lDev"); dev_sign_in(ow, "Orphan " + RUN)
    ow.wait_for_selector("[data-l=new]"); ow.click("[data-l=new][data-k=adult]"); ow.fill("#nN", "Gran"); ow.fill("#nF", "Gran Test"); ow.fill("#nR", "Grandmother"); ow.click("#fP .pri")
    ow.wait_for_selector("#recCode"); ow.click("#mBox .pri"); time.sleep(1)
    ob = page("orphan B"); ob.goto(BASE + "/signin"); ob.wait_for_selector("#lDev"); dev_sign_in(ob, "Orphan " + RUN)
    ob.wait_for_selector(".locklist li", timeout=20000)
    ok(wait_text(ob, "Someone you added on") and wait_text(ob, "Can unlock it:") and "(yours)" in ob.inner_text(".locklist"),
       "A locked person shows when it was added and which device can still unlock it")
    ob.click(".locklist [data-l=lockRm]"); ok(wait_text(ob, "Tap again to delete it for everyone"), "Deleting a locked person takes a second tap")
    ob.click(".locklist [data-l=lockRm]")
    ok(wait_text(ob, "won’t ask to be unlocked") and ob.locator(".locklist li").count() == 0 and not ob.is_visible("form[data-f=unlock]"),
       "Once removed, the new device stops asking to unlock it")
    ow.close(); ob.close()

    # --- user guide ---
    hp = page("help"); hp.goto(BASE + "/help")
    ok(wait_text(hp, "How to use Footbridge") and wait_text(hp, "Send the request again") and wait_text(hp, "Your devices"), "The user guide loads at /help and covers approving a new device")
    hp.click("#lang"); ok(wait_text(hp, "Cómo usar Footbridge") and hp.is_hidden("#en"), "The user guide has a Spanish version")
    hp.close()

    # --- privacy page and account deletion ---
    pp = page("privacy"); pp.goto(BASE + "/privacy")
    ok(wait_text(pp, "Privacy Policy") and wait_text(pp, "Limited Use"), "Privacy policy page loads at /privacy")
    ok(sarah.is_visible("#acctLinks a[href='/privacy']"), "Privacy link is in the app sidebar")
    ok(pp.is_visible("#health") and wait_text(pp, "My Health My Data"), "Privacy policy has a consumer health data section")
    pp.wait_for_function("document.fonts.status === 'loaded'")
    ok(pp.evaluate("[...document.fonts].some(f => f.family.includes('Lexend') && f.status === 'loaded')"), "Fonts load from Footbridge itself")
    csp = (pp.request.get(BASE + "/privacy").headers.get("content-security-policy") or "")
    ok("default-src 'self'" in csp and "frame-ancestors 'none'" in csp, "Pages send a policy that blocks outside trackers")
    sarah.click("[data-l=deleteMe]"); sarah.click("[data-l=deleteMeOk]")
    ok(wait_text(sarah, "Caring for each other") and sarah.is_visible("a[href='/demo']"), "Deleting the account signs Sarah out and returns to the home page")
    james.click("[data-tab=info]"); time.sleep(9); james.reload(); james.wait_for_selector("[data-tab=info]"); james.click("[data-tab=info]")
    ok(wait_text(james, "Your role: Owner"), "Mom's care team passes to James as owner")

    # --- the demo still works without a server ---
    demo_url = "file://" + __file__.rsplit("/scripts/", 1)[0] + "/public/index.html"
    demo = page("demo"); demo.goto(demo_url)
    ok(wait_text(demo, "Caring for Someone", 8000), "Without a server the page runs as the sample demo")

    # --- "See how it works" demo ---
    tryp = page("try"); api_writes = []
    tryp.on("request", lambda r: api_writes.append(r.url) if "/api/" in r.url and r.method != "GET" else None)
    tryp.goto(BASE + "/signin"); tryp.wait_for_selector("a.tryLink"); tryp.click("a.tryLink")
    ok(wait_text(tryp, "nothing here is saved") and "/demo" in tryp.url, "\"See how it works\" opens the demo with a clear banner")
    tryp.click("[data-tab=meds]"); tryp.click(".hd [data-a=newMed]"); tryp.fill("#mN", "Demo pill"); tryp.fill("#mT", "09:00"); tryp.click("#fM .pri")
    ok(wait_text(tryp, "Demo pill"), "You can try changes in the demo")
    tryp.reload(); tryp.wait_for_selector("[data-tab=meds]"); tryp.click("[data-tab=meds]"); time.sleep(0.5)
    ok("Demo pill" not in tryp.inner_text("body") and not api_writes, "Demo changes are never saved or sent")

    # --- Family mode (sample child in the demo) ---
    fam = page("family"); fam.goto(BASE + "/demo"); fam.wait_for_selector("[data-a=pickP][data-id=p3]"); fam.click("[data-a=pickP][data-id=p3]")
    tabs = fam.eval_on_selector_all(".nav [data-tab]", "e => e.filter(x => x.offsetParent).map(x => x.dataset.tab)")
    ok("chores" in tabs and "alerts" not in tabs and "meds" not in tabs, "A child gets Chores instead of Medications and Alerts")
    fam.click("#vP"); fam.click("[data-a=kidSend] >> nth=2")
    ok(fam.locator("[data-a=kidSend].sent").count() == 1 and "Sent" in fam.inner_text(".sentlist"), "The child sees their message was sent")
    fam.click("[data-a=choreDo] >> nth=0")
    fam.click("#vC"); fam.click("[data-tab=overview]")
    ok(wait_text(fam, "Can you pick me up?") and wait_text(fam, "2 of"), "The child's quick message and finished chore show up for the parent")
    fam.click("#cgMain [data-a=ackUp] >> nth=0"); fam.click("#vP")
    ok("Seen by" in fam.inner_text(".sentlist"), "Once a grown-up reads it, the child sees Seen by (name)")
    # typing their own messages: off until a parent turns it on and agrees to the children's notice
    ok(not fam.is_visible("#upTxt") and not fam.is_visible("[data-a=upReplyOpen]"), "A child can't type messages until a parent turns it on")
    fam.click("#vC"); fam.click("[data-tab=msgs]"); fam.click("[data-a=kidTypeOn]"); fam.wait_for_selector("#fKt")
    fam.click("#fKt .pri"); fam.wait_for_timeout(200)
    ok(fam.is_visible("#fKt"), "Turning on typing needs the parent's consent")
    fam.check("#kTc"); fam.click("#fKt .pri"); fam.wait_for_timeout(300)
    ok(fam.evaluate("() => C.kidTyping?.version === CHILD_CONSENT_VERSION && !!C.kidTyping.by") and wait_text(fam, "Turned on by"),
       "The parent's consent is recorded, and Messages says who turned typing on")
    fam.click("#vP"); fam.fill("#upTxt", "Can I go to Maya's after school?"); fam.click("[data-a=upSend]")
    fam.click("#vC"); fam.click("[data-tab=overview]")
    ok(wait_text(fam, "Can I go to Maya's after school?"), "With typing on, the child's own message reaches the parent")
    fam.click("[data-tab=msgs]"); fam.click("[data-a=kidTypeOff]"); fam.click("#vP")
    ok(not fam.is_visible("#upTxt"), "A parent can turn typing off again")
    fam.click("#vC"); fam.click("[data-tab=overview]")
    # adding a child needs a parent's consent
    fam.click("#vC"); fam.evaluate("() => personForm()"); fam.check("#fP [name=nK][value=child]"); fam.fill("#nN", "Max")
    fam.click("#fP .pri"); fam.wait_for_timeout(300)
    ok(fam.is_visible("#fP") and fam.is_visible("#nGc"), "A child can't be added until the parent confirms consent")
    fam.check("#nGc"); fam.click("#fP .pri"); fam.wait_for_timeout(400)
    ok(fam.evaluate("() => C.name === 'Max' && C.guardianConsent?.version === CHILD_CONSENT_VERSION"), "The parent's consent is recorded with the child's profile")
    fam.evaluate("() => { S.people = S.people.filter(p => p.name !== 'Max'); S.cur = S.people.find(p => p.kind === 'child').id; C = S.people.find(p => p.id === S.cur); render(); }")
    # goals, check-ins, achievements, themes
    fam.click("#vP"); before = fam.inner_text(".streak"); fam.click("[data-a=checkIn]")
    ok(wait_text(fam, "Checked in today") and fam.inner_text(".streak") != before, "Checking in grows the child's streak")
    fam.click(".kcustb"); fam.click("[data-a=kTheme][data-t=berry]")
    ok(fam.eval_on_selector(".kroot", "e => e.style.getPropertyValue('--ka')") == "#8a3fa0" and fam.is_visible("#mBox .kcust"), "The child can pick their own colors (the Customize sheet stays open)")
    fam.click("[data-a=kSkin][data-v=pixel]")
    ok(fam.eval_on_selector("#parent", "e => e.classList.contains('skin-pixel')") and fam.eval_on_selector("html", "e => e.dataset.skin") == "pixel", "A big theme changes the whole look")
    fam.click("[data-a=kSkin][data-v='']"); fam.click("#mBox [data-a=close]")
    ok(not fam.eval_on_selector("#parent", "e => e.className.includes('skin-')"), "Classic brings the usual look back")
    ok(fam.locator("[data-a=kSkin][data-v=hero]").count() == 0, "The secret theme is hidden until it's found")
    for _ in range(5): fam.click(".top .brand")
    ok(fam.eval_on_selector("#parent", "e => e.classList.contains('skin-hero')") and wait_text(fam, "Access granted"), "Tapping the bridge logo 5 times unlocks Hero HQ")
    fam.wait_for_timeout(2400); fam.click(".kcustb"); fam.fill("#heroN", "Captain Blaze"); fam.dispatch_event("#heroN", "change"); fam.click("#mBox [data-a=close]")
    ok(wait_text(fam, "CAPTAIN BLAZE") and fam.locator("[data-a=kSkin][data-v=hero]").count() == 1, "The hero name shows on the gadget, and Hero HQ now appears in Customize")
    fam.click(".kcustb"); fam.click("[data-a=kSkin][data-v='']"); fam.click("#mBox [data-a=close]")
    ok(fam.locator(".badge:not(.off)").count() >= 1 and fam.locator(".kbar").count() >= 1, "The child sees goal progress and earned achievements")
    fam.click("#vC"); fam.click("[data-tab=goals]"); fam.fill("[data-ach=first_chore]", "$1 allowance"); fam.press("[data-ach=first_chore]", "Tab")
    ok(wait_text(fam, "$1 allowance"), "A reward linked to an earned achievement shows up to give")
    n = fam.locator("#cgMain [data-a=payReward]").count(); fam.click("#cgMain [data-a=payReward] >> nth=0")
    ok(fam.locator("#cgMain [data-a=payReward]").count() == n - 1, "Marking a reward given clears it")
    fam.click("[data-a=newGoal]"); fam.fill("#gT", "Earn 30 min of tablet time"); fam.fill("#gN", "500"); fam.click("#fG .pri")
    ok(wait_text(fam, "Earn 30 min of tablet time"), "A parent can add a goal")

    # deals: parent counters the child's offer, child accepts
    fam.click("[data-tab=overview]"); fam.click("#cgMain [data-a=dealCounter]"); fam.fill("#kN", "10"); fam.click("#fK .pri")
    fam.click("#vP")
    ok(wait_text(fam, "counter-offer"), "The child sees the parent's counter-offer")
    fam.click("[data-a=dealYes]")
    ok(wait_text(fam, "It's a deal"), "The child can accept, and the goal updates")
    fam.click("button.kgo2"); fam.fill("#dT", "Extra 30 min tablet"); fam.fill("#dN", "6"); fam.click("#fD .pri")
    fam.click("#vC"); fam.click("[data-tab=overview]")
    ok(wait_text(fam, "Extra 30 min tablet") and fam.locator("#cgMain [data-a=dealAccept]").count() == 1, "A goal the child suggests reaches the parent to review")
    # personalization
    fam.click("#vP"); fam.click(".kcustb"); fam.click("[data-a=kLook][data-k=avatar][data-v=dino]"); fam.click("[data-a=kLook][data-k=mode][data-v=dark]"); fam.click("[data-a=kLook][data-k=bg][data-v=mint]"); fam.click("#mBox [data-a=close]")
    ok(fam.eval_on_selector("#parent", "e => getComputedStyle(e).colorScheme") == "dark" and fam.locator(".khi svg[aria-label=Dino]").count() == 1, "The child can choose an avatar, background and dark mode")

    fam.click("#vP"); fam.click("[data-a=lockSetup]"); fam.fill("#lP1", "2468"); fam.fill("#lP2", "2468"); fam.click("#fL .pri"); fam.reload(); fam.wait_for_timeout(1500)
    ok(fam.is_visible("#parent") and not fam.is_visible(".top .sw") and wait_text(fam, "Hi, Ava"), "Locking keeps the device on the child's screen, even after reload")
    fam.click("[data-a=unlock]"); fam.fill("#uP", "0000"); fam.click("#fU .pri")
    ok(wait_text(fam, "isn't right") and not fam.is_visible("#caregiver"), "A wrong PIN doesn't unlock")
    fam.fill("#uP", "2468"); fam.click("#fU .pri")
    ok(fam.is_visible("#caregiver"), "The right PIN unlocks")

    # --- Call/Text buttons: phones only ---
    pctx = b.new_context(**p.devices["iPhone 13"]); ph = pctx.new_page(); ph.on("pageerror", lambda e: errors.append(f"phone: {e}"))
    ph.goto(demo_url); ph.wait_for_timeout(3200); ph.click("[data-a=sso][data-p=Google]"); ph.click("[data-a=gPick] >> nth=0"); ph.click("#vP")
    so = b.new_page(viewport={"width": 390, "height": 844}); so.goto(BASE + "/signin"); so.wait_for_timeout(1200)
    ok(not so.is_visible(".tabs") and so.get_attribute(".gback", "href") == "/", "On a phone, the sign-in screen has no tab bar and links back to the home page")
    so.close()
    ph.click("#vC"); ph.mouse.wheel(0, 3000); ph.wait_for_timeout(300); ph.click(".tabs [data-tab=calendar]"); ph.wait_for_timeout(300)
    ok(ph.evaluate("() => window.scrollY") == 0, "Picking a tab on a phone starts at the top of it")
    ph.click("#vP")
    hrefs = ph.eval_on_selector_all(".note a.callb", "els => els.map(e => e.getAttribute('href'))")
    ok(any(h.startswith("tel:") for h in hrefs) and any(h.startswith("sms:") for h in hrefs), "On a phone, a message shows Call and Text buttons")
    demo.click("[data-a=sso][data-p=Google]"); demo.click("[data-a=gPick] >> nth=0"); demo.click("#vP")
    ok(demo.eval_on_selector_all(".note a.callb", "els => els.length") == 0, "In a desktop browser they stay hidden")



    # --- feedback round: dose correction, undo, per-event claims, lock owner, colors ---
    fb = page("feedback"); fb.goto(BASE + "/demo"); fb.wait_for_selector("[data-tab=meds]")
    fb.click("[data-tab=meds]"); fb.click("td button.stb >> nth=0"); fb.click("[data-a=medSave]")
    # saving either closes the dialog or shows a warning to confirm; wait for one, not a fixed moment
    fb.wait_for_function("() => !document.getElementById('modal').classList.contains('on') || !document.getElementById('mtWarn')?.hidden")
    if fb.is_visible("#mtWarn"): fb.click("[data-a=medSave]")
    fb.wait_for_function("() => !document.getElementById('modal').classList.contains('on')")
    ok(fb.evaluate("Object.values(PL.C.logBy||{}).some(d=>Object.values(d).includes('Sarah'))") and fb.is_visible(".key"), "A caregiver can mark a dose taken, and it records who did")
    n0 = fb.evaluate("PL.C.meds.length"); fb.click("[data-a=delMed] >> nth=0"); fb.click("[data-a=delMedOk]")
    ok(fb.evaluate("PL.C.meds.length") == n0 - 1 and fb.is_visible("#undoBar"), "Removing a medicine asks first, then offers Undo")
    fb.click("[data-a=undoNow]"); ok(fb.evaluate("PL.C.meds.length") == n0, "Undo puts the medicine back")

    # --- medicine records you can trust (audit round) ---
    md = page("medtrust"); md.goto(BASE + "/demo"); md.wait_for_selector("[data-tab=meds]")
    # a dose due later today, recorded now, asks first and offers the real time
    md.evaluate("""()=>{const now=new Date(),h=(now.getHours()+3)%24;if(h<now.getHours())return;PL.C.meds=[{...PL.C.meds[0],times:[String(h).padStart(2,'0')+':00']}];PL.C.log={};PL.render()}""")
    hour = md.evaluate("new Date().getHours()")
    if hour <= 20:
        md.click("[data-tab=overview]"); md.click(".nextup [data-a=medSet]")
        ok(md.is_visible("#mtWarn") and "scheduled for" in md.inner_text("#mtWarn"), "Marking a dose taken hours early asks first")
        ok("Save anyway" in md.inner_text("[data-a=medSave]") and abs(md.evaluate("(() => { const [h, m] = document.getElementById('mtAt').value.split(':').map(Number), n = new Date(); return h * 60 + m - (n.getHours() * 60 + n.getMinutes()); })()")) <= 1,
           "Saving it early takes a second, deliberate tap, with the time filled in as now")
        md.click("[data-a=medSave]"); md.wait_for_timeout(300)
        ok(not md.is_visible("#fMt") and md.evaluate("Object.values(PL.C.log||{}).some(d => Object.values(d).some(v => v && Math.abs(Date.now() - v) < 120e3))"),
           "Save anyway records it as taken now")
        # undo, so the checks below start from the same place
        md.evaluate("() => { PL.C.log = {}; PL.render(); }")
    md.click("[data-tab=meds]"); md.click("td button.stb >> nth=0")
    ok(md.locator("#fMt [name=mtSt]").count() == 4 and md.is_visible("#mtNote"), "The dose dialog offers Taken, Not taken, Refused and Not sure, with a note")
    md.check("#fMt [name=mtSt][value=refused]"); md.fill("#mtNote", "Said it upsets her stomach"); md.click("[data-a=medSave]")
    ok(md.evaluate("Object.values(PL.C.logSt||{}).some(d=>Object.values(d).includes('refused'))") and md.evaluate("Object.values(PL.C.logNote||{}).some(d=>Object.values(d).includes('Said it upsets her stomach'))"),
       "Refused is recorded with its note")
    md.click("[data-tab=overview]")
    ok(md.is_visible("#attnH") or md.is_visible(".allclear"), "The overview opens with what needs attention, or says nothing does")
    # the person cared for: an overdue dose asks, an early one can't be tapped
    md.evaluate("""()=>{const now=new Date(),past=new Date(now-3*3600e3),fut=new Date(+now+3*3600e3),f=d=>String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
      PL.C.meds=[{...PL.C.meds[0],id:'mPast',name:'PastPill',times:[f(past)]},{...PL.C.meds[0],id:'mFut',name:'LaterPill',times:[f(fut)]}];PL.C.log={};PL.C.logSt={};PL.render()}""")
    if 3 <= hour <= 20:
        md.click("#vP"); md.wait_for_timeout(300)
        ok(wait_text(md, "We haven't heard yet") and md.is_visible("[data-a=notSure]"), "On her screen an overdue dose asks whether she took it, with an I'm not sure button")
        ok(md.locator("[data-a=take][data-k^=mFut]").count() == 0 and wait_text(md, "Take at"), "A dose hours away has no button yet, just when to take it")
        md.click("[data-a=notSure]"); md.click("#vC"); md.click("[data-tab=overview]")
        ok(wait_text(md, "isn’t sure"), "Her 'not sure' shows up for the caregiver to check")
    md.close()
    fb.click("[data-tab=team]"); fb.click(".covi [data-a=tmClaimItem] >> nth=0")
    ok(fb.evaluate("Object.values(PL.C.claims).some(v=>v.includes('Sarah'))"), "Each event in a day can be claimed on its own")
    fb.click(".covi [data-a=tmUnclaimItem] >> nth=0"); fb.fill("#ucN", "Work trip"); fb.click("#ucGo")
    ok("Work trip" in fb.evaluate("PL.C.activity[0].text"), "Stepping back asks for a note and tells the team")
    fb.click("[data-tab=overview]"); ok(fb.is_visible("#clH"), "The overview shows who's on what")
    fb.click("[data-a=display]"); fb.check("input[name=cvd][value=on]")
    ok(fb.evaluate("document.documentElement.dataset.cvd") == "on", "Color-blind friendly colors can be turned on")
    fb.check("input[name=cvd][value=std]"); fb.keyboard.press("Escape")
    fb.evaluate("localStorage.setItem('fb-lock',JSON.stringify({cur:'p1',h:'x',by:'Sarah'}))"); fb.reload(); fb.wait_for_selector(".lockwho")
    ok("Sarah" in fb.text_content(".lockwho"), "The lock screen says who set the PIN")
    fb.evaluate("localStorage.removeItem('fb-lock')")


    # --- layouts, requests from the person cared for, everyone's calendar ---
    lay = page("layouts"); lay.goto(BASE + "/demo"); lay.wait_for_selector("[data-tab=meds]")
    lay.click("[data-a=display]"); lay.check("input[name=layout][value=simple]"); lay.keyboard.press("Escape")
    ok(not lay.is_visible("[data-tab=team]") and lay.is_visible("[data-tab=meds]"), "The Simple layout shows just the essentials")
    lay.click("[data-a=display]"); lay.click("[data-a=tabOrder]"); lay.check("#tabOrd li[data-id=team] input"); lay.click("#tabOrd li[data-id=team] [data-a=tabUp]"); lay.click("[data-a=tabSave]")
    order = lay.evaluate("[...document.querySelectorAll('.nav [data-tab]')].filter(b=>b.offsetParent).map(b=>b.dataset.tab)")
    ok("team" in order and order.index("team") < order.index("info"), "Tabs can be turned on and moved")
    lay.evaluate("localStorage.removeItem('fb-display')"); lay.reload(); lay.wait_for_selector("[data-tab=meds]")
    lay.evaluate("PL.view='p';PL.render()"); lay.click("[data-a=rAdd]"); lay.click("[data-a=rAddKind][data-k=doctor]")
    lay.fill("#raT", "Dr. Kim, dentist"); lay.click("#fRA .pri")
    ok(lay.evaluate("PL.C.appts.some(a=>a.title==='Dr. Kim, dentist'&&a.by)"), "The person cared for can add a doctor visit with simple prompts")
    lay.click("[data-a=rMove] >> nth=0"); lay.fill("#rmH", "15:00"); lay.click("#fRM .pri")
    lay.evaluate("PL.view='c';PL.tab='overview';PL.render()")
    ok(lay.is_visible("#rqH"), "Caregivers see the request to move an appointment")
    lay.click("[data-a=rqYes]"); ok(lay.evaluate("PL.C.appts.some(a=>a.time==='15:00')") and not lay.is_visible("#rqH"), "Moving it updates the appointment")
    lay.click("[data-tab=calendar]"); lay.click("[data-a=calAll]")
    ok(wait_text(lay, "Everyone's calendar") and wait_text(lay, "Overlaps with"), "Everyone's calendar shows overlaps between people")

    # --- home page, accessibility and Spanish ---
    hp = page("home"); hp.goto(BASE + "/")
    ok(wait_text(hp, "Caring for each other") and hp.is_visible("a[href='/demo']"), "Visitors get the home page at / with See how it works")
    ok(james.evaluate("fetch('/').then(r=>r.text()).then(t=>t.includes('id=\"cgMain\"'))"), "Signed-in people get the app at /")
    hp.click("#whoB"); opened = hp.is_visible("#whoM a[href='#for-parents']") and hp.get_attribute("#whoB", "aria-expanded") == "true"
    hp.keyboard.press("Escape")
    ok(opened and hp.is_hidden("#whoM") and hp.evaluate("document.activeElement.id") == "whoB", "The Who It's For menu opens, and Escape closes it and returns focus")
    hp.click("#lang"); ok(wait_text(hp, "Cuidarnos unos a otros") and hp.evaluate("document.documentElement.lang") == "es", "Home page switches to Spanish")
    hp.click("#lang")
    a11y = page("a11y"); a11y.goto(BASE + "/demo"); a11y.wait_for_selector("[data-a=newAppt]")
    a11y.focus("[data-a=newAppt]"); a11y.keyboard.press("Enter"); a11y.wait_for_selector("#modal.on")
    ok(a11y.evaluate("document.activeElement.id") == "aT" and a11y.evaluate("document.getElementById('modal').getAttribute('aria-labelledby')") == "mH", "Dialogs are named by their heading and focus the first field")
    for _ in range(12): a11y.keyboard.press("Tab")
    ok(a11y.evaluate("document.getElementById('mBox').contains(document.activeElement)"), "Tab stays inside an open dialog")
    a11y.keyboard.press("Escape")
    ok(a11y.evaluate("document.activeElement.dataset.a") == "newAppt", "Escape closes the dialog and returns focus to the button")
    a11y.click("[data-a=display]"); a11y.check("input[name=text][value=xl]"); a11y.check("input[name=contrast][value=more]")
    ok(a11y.evaluate("document.documentElement.dataset.text") == "xl" and a11y.evaluate("document.documentElement.dataset.contrast") == "more", "Display settings change text size and contrast")
    a11y.reload(); a11y.wait_for_selector("[data-a=newAppt]")
    ok(a11y.evaluate("document.documentElement.dataset.text") == "xl", "Display settings are remembered on this device")
    a11y.click("[data-a=display]"); a11y.check("input[name=text][value=md]"); a11y.check("input[name=contrast][value=std]")
    with a11y.expect_navigation(): a11y.click("input[name=lang][value=es]")
    a11y.wait_for_selector("[data-a=newAppt]")
    ok(wait_text(a11y, "Agregar cita") and wait_text(a11y, "Resumen"), "The app switches to Spanish")
    a11y.evaluate("PL.view='p';PL.render()")
    ok(wait_text(a11y, "Buenos") or wait_text(a11y, "Buenas"), "The simple screen greets them in Spanish")
    a11y.evaluate("localStorage.setItem('fb-lang','en')")
    _ax = [f for f in ("node_modules/axe-core/axe.min.js", "/tmp/fs/node_modules/axe-core/axe.min.js") if __import__("os").path.exists(f)]
    axe = open(_ax[0]).read() if _ax else None
    if axe:
        bad = []
        for url in [BASE + "/", BASE + "/demo", BASE + "/privacy"]:
            ax = b.new_context(bypass_csp=True).new_page(); ax.goto(url); ax.wait_for_timeout(1200); ax.add_script_tag(content=axe)
            bad += ax.evaluate("async()=>(await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>v.id)")
        ok(not bad, "No WCAG A/AA problems found by axe on home, app and privacy pages" + ("" if not bad else ": " + ", ".join(sorted(set(bad)))))
    ok(not outside, "No page contacts any outside server" + ("" if not outside else ": " + ", ".join(sorted(set(u[:80] for u in outside)))))
    ok(not errors, "No script errors" + ("" if not errors else ": " + "; ".join(errors[:3])))
    for n, pg in [("sarah", sarah), ("james", james), ("mom", mom)]:
        pg.screenshot(path=f"/tmp/live_{n}.png", full_page=True)
    # --- demo: sample busy times show who's free ---
    dm = page("Demo calendar"); dm.goto(BASE + "/demo"); dm.wait_for_selector("[data-tab=calendar]"); dm.click("[data-tab=calendar]")
    ok(wait_text(dm, "Team availability") and wait_text(dm, "James"), "The demo shows sample shared busy times")
    dm.evaluate("""() => { const d = new Date(); d.setDate(d.getDate() + ((2 - d.getDay() + 7) % 7 || 7)); apptForm({ date: ds(d), time: '10:30' }); }""")
    txt = dm.inner_text("#aFree")
    ok("James" in txt and "Linda" in txt and txt.count("busy") >= 2, "On a weekday morning the demo shows James and Linda busy")
    dm.evaluate("""() => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); document.getElementById('aD').value = ds(d); document.getElementById('aD').dispatchEvent(new Event('change')); }""")
    ok(dm.locator("#aFree .free").count() == 2, "On a Saturday both are free")
    dm.close()

    # --- a child's own account: invited as a child by default; a wrong role can be fixed; never in the expense split ---
    dad = page("Tim"); dad.goto(BASE + "/signin"); dad.wait_for_selector("#lDev"); dev_sign_in(dad, "Tim " + RUN)
    dad.click("[data-l=new][data-k=child]"); dad.check("#fP [name=nK][value=child]"); dad.fill("#nN", "Brady"); dad.fill("#nF", "Brady Cronin")
    if dad.is_visible("#nGc"): dad.check("#nGc")
    dad.click("#fP .pri"); time.sleep(1)
    if dad.is_visible("#fP .pri"): dad.click("#fP .pri")
    dad.wait_for_selector("#recCode"); dad.click("#mBox .pri"); time.sleep(1.5)
    dad.click("[data-tab=info]")
    ok(dad.input_value("#tRole") == "recipient", "Inviting for a child starts on the child's own screen, not Caregiver")
    dad.select_option("#tRole", "caregiver"); dad.click("[data-l=invite]"); dad.wait_for_selector("#invLink"); klink = dad.input_value("#invLink"); dad.click("#mBox [data-a=close]")
    kid = page("Brady"); kid.goto(klink); kid.wait_for_selector("#lDev"); dev_sign_in(kid, "Brady " + RUN); time.sleep(4)
    dad.reload(); time.sleep(4); dad.click("[data-tab=info]"); time.sleep(1)
    dad.click("[data-l=access]"); dad.wait_for_selector("#accRole"); dad.select_option("#accRole", "recipient"); dad.click("[data-l=accessOk]"); time.sleep(3)
    dad.reload(); time.sleep(4); dad.click("[data-tab=team]"); time.sleep(1)
    ok(dad.evaluate("[...document.querySelectorAll('[name=exS]')].map(x=>x.value)") == ["Tim " + RUN], "The owner can fix a role, and the child is left out of the expense split")
    kid.reload(); time.sleep(5)
    ok(kid.is_visible("#parent") and not kid.is_visible("#caregiver"), "With the fixed role, the child sees only their own screen")
    dad.click("[data-tab=info]"); time.sleep(1)
    dad.click("[data-l=mDevs]"); dad.wait_for_selector("[data-l=mDevRm]")
    dad.click("[data-l=mDevRm]"); dad.click("[data-l=mDevRm]")
    ok(wait_text(dad, "Device removed"), "An owner can remove one of a team member's devices")
    kid.reload()
    ok(wait_text(kid, "needs to be approved"), "That device can no longer open the care info until it's approved again")

    # --- family messages: Tim connects his mother (her own screen) and his son Brady ---
    dad.evaluate("PL.openPersonForm('adult')"); dad.wait_for_selector("#fP")
    dad.fill("#nN", "Gma"); dad.fill("#nF", "Gma Cronin")
    if dad.is_visible("#nR"): dad.fill("#nR", "Mother")
    dad.click("#fP .pri"); dad.wait_for_selector("#recCode"); dad.click("#mBox .pri"); time.sleep(1.5)
    dad.click("[data-tab=info]"); dad.select_option("#tRole", "recipient"); dad.click("[data-l=invite]"); dad.wait_for_selector("#invLink")
    glink = dad.input_value("#invLink"); dad.click("#mBox [data-a=close]")
    gm = page("Gma"); gm.goto(glink); gm.wait_for_selector("#lDev"); dev_sign_in(gm, "Gma " + RUN); gm.wait_for_selector("#parent", timeout=20000)
    dad.reload(); time.sleep(4)
    gid = dad.evaluate("S.people.find(p => p.name === 'Gma').id"); dad.select_option("#selP", gid); dad.click("[data-tab=info]")
    dad.wait_for_selector("#famWho", timeout=15000)
    ok(wait_text(dad, "Family messages") and "Brady" in dad.inner_text("#famWho"), "Care info offers to connect Gma with Brady")
    dad.select_option("#famWho", label="Brady"); dad.click("[data-a=famOn]")
    dad.wait_for_selector("#fFk"); ok(wait_text(dad, "parent or legal guardian"), "Connecting a child asks the parent to confirm first")
    dad.check("#fFkC"); dad.click("#fFk .pri")
    ok(wait_text(dad, "can now message each other", 30000), "Tim connects them")
    gm.reload(); gm.wait_for_selector(".famcard", timeout=30000)
    ok(wait_text(gm, "Messages with Brady"), "Gma's own screen shows her conversation with Brady")
    gm.click(".famcard [data-a=famQuick] >> nth=0"); time.sleep(3)
    dad.reload(); time.sleep(4)
    bid = dad.evaluate("S.people.find(p => p.name === 'Brady').id"); dad.select_option("#selP", bid); dad.click("[data-tab=msgs]")
    ok(wait_text(dad, "Brady and Gma", 20000) and wait_text(dad, "Love you!"), "Tim can read the conversation in Brady's Messages")
    dad.click("#vP"); dad.wait_for_selector(".famcard")
    ok(wait_text(dad, "Messages with Gma") and dad.is_visible(".famcard [data-a=famSeen]"), "Brady's screen shows Gma's message, new")
    dad.click(".famcard [data-a=famQuick] >> nth=1"); time.sleep(3)
    gm.reload(); gm.wait_for_selector(".famcard")
    ok(wait_text(gm, "Thinking of you", 20000), "Brady's reply reaches Gma")
    dad.click("#vC"); dad.select_option("#selP", gid); dad.click("[data-tab=info]"); dad.wait_for_selector("[data-a=famOff]")
    dad.click("[data-a=famOff]"); dad.click("[data-a=famOff]"); time.sleep(3)
    gm.reload(); time.sleep(5)
    ok(gm.locator(".famcard").count() == 0, "Turning it off removes the conversation from Gma's screen")
    b.close()

print(f"\n{results.count(True)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
