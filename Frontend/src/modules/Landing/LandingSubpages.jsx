import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Clock, Mail, MapPin, Phone, Store } from "lucide-react";
import { post, get } from "./landingApi";

/** The terms / privacy text is written by the super admin in the rich editor. Keep the markup, drop anything that can run. */
function cleanHtml(html) {
  if (typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
  doc.querySelectorAll("script,style,iframe,object,embed,link,meta,form,base").forEach((n) => n.remove());
  doc.body.querySelectorAll("*").forEach((el) => {
    [...el.attributes].forEach((a) => {
      const name = a.name.toLowerCase();
      if (name.startsWith("on") || name === "style" || name === "class" || ((name === "href" || name === "src") && /^\s*(javascript|data):/i.test(a.value))) el.removeAttribute(a.name);
    });
    if (el.tagName === "A") { el.setAttribute("rel", "noopener noreferrer"); if (/^https?:/i.test(el.getAttribute("href") || "")) el.setAttribute("target", "_blank"); }
  });
  return doc.body.innerHTML;
}

export function LegalPage({ kind }) {
  const [state, setState] = useState({ loading: true, page: null });
  useEffect(() => {
    let alive = true;
    setState({ loading: true, page: null });
    get(`/food/pages/${kind}`).then((p) => alive && setState({ loading: false, page: p })).catch(() => alive && setState({ loading: false, page: null }));
    return () => { alive = false; };
  }, [kind]);
  const html = useMemo(() => cleanHtml(state.page?.content), [state.page]);
  const title = state.page?.title || (kind === "privacy" ? "Privacy Policy" : "Terms & Conditions");
  return (
    <section className="lp-sec lp-sub">
      <div className="lp-wrap lp-legal">
        <div className="lp-head" data-reveal><span className="lp-eyebrow">Legal</span><h1 className="lp-display lp-h2">{title}</h1></div>
        {state.loading ? <div className="lp-skel" style={{ minHeight: 280 }} aria-label="Loading" /> : html ? <article className="lp-legal__body" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="lp-empty">This page has not been published yet. Please check back soon.</p>}
      </div>
    </section>
  );
}

const BUDGETS = ["Below 25 lakh", "25 to 50 lakh", "50 lakh to 1 crore", "Above 1 crore"];
const empty = { name: "", phone: "", email: "", city: "", state: "", investmentRange: "", hasSpace: "", experience: "", message: "" };

function FranchiseForm() {
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const res = await post("/food/franchise-inquiry", f);
      setDone(res?.reference || "sent");
      setF(empty);
    } catch (ex) {
      setErr(ex.message || "Something went wrong. Please try again.");
    } finally { setBusy(false); }
  };
  if (done) {
    return (
      <div className="lp-form lp-form--done" role="status">
        <span className="lp-form__tick"><Check size={34} /></span>
        <h3 className="lp-display">Request received</h3>
        <p>Thank you for your interest. Our franchise team will call you soon.{done !== "sent" ? <> Your reference is <b>{done}</b>.</> : null}</p>
        <button type="button" className="lp-btn lp-btn--red lp-btn--sm" onClick={() => setDone(null)}>Send another request</button>
      </div>
    );
  }
  return (
    <form className="lp-form" onSubmit={submit} noValidate>
      <div className="lp-form__grid">
        <label>Full name<input required maxLength={80} value={f.name} onChange={set("name")} autoComplete="name" /></label>
        <label>Mobile number<input required inputMode="numeric" maxLength={14} value={f.phone} onChange={set("phone")} autoComplete="tel" placeholder="10 digit number" /></label>
        <label>Email<input required type="email" maxLength={120} value={f.email} onChange={set("email")} autoComplete="email" /></label>
        <label>City for the franchise<input required maxLength={80} value={f.city} onChange={set("city")} /></label>
        <label>State<input maxLength={80} value={f.state} onChange={set("state")} /></label>
        <label>Investment you have in mind
          <select value={f.investmentRange} onChange={set("investmentRange")}><option value="">Select</option>{BUDGETS.map((b) => <option key={b}>{b}</option>)}</select>
        </label>
        <label>Do you have a shop or space?
          <select value={f.hasSpace} onChange={set("hasSpace")}><option value="">Select</option><option value="yes">Yes, I have a space</option><option value="looking">Looking for one</option><option value="no">No</option></select>
        </label>
        <label>Food or business experience<input maxLength={200} value={f.experience} onChange={set("experience")} placeholder="Optional" /></label>
      </div>
      <label>Anything else we should know<textarea rows={4} maxLength={1500} value={f.message} onChange={set("message")} placeholder="Optional" /></label>
      {err ? <p className="lp-form__err" role="alert">{err}</p> : null}
      <button type="submit" className="lp-btn lp-btn--red" disabled={busy}>{busy ? "Sending..." : "Request franchise details"}<ArrowRight size={20} /></button>
    </form>
  );
}

export function ContactIntro({ biz }) {
  const phone = String(biz.supportPhone || "").trim();
  const email = String(biz.supportEmail || "").trim();
  const items = [
    phone ? [Phone, "Call us", phone, `tel:${phone}`] : null,
    email ? [Mail, "Email us", email, `mailto:${email}`] : null,
    biz.address ? [MapPin, "Head office", biz.address, ""] : null,
    biz.supportHours ? [Clock, "Support hours", biz.supportHours, ""] : null,
  ].filter(Boolean);
  return (
      <section className="lp-sec lp-sub">
        <div className="lp-wrap">
          <div className="lp-head" data-reveal><span className="lp-eyebrow">Contact us</span><h1 className="lp-display lp-h2">We would love to hear from you</h1><p className="lp-lead">Questions about an order, feedback, or a franchise enquiry: reach us here.</p></div>
          {items.length ? (
            <div className="lp-contact">
              {items.map(([Icon, label, value, href], i) => (
                <div key={label} className="lp-contact__card" data-reveal style={{ "--i": i }}>
                  <span className="lp-feat__icon"><Icon size={26} /></span>
                  <div><small>{label}</small>{href ? <a href={href}>{value}</a> : <p>{value}</p>}</div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>
  );
}

export function FranchiseSection() {
  return (
      <section className="lp-sec lp-sec--red lp-sec--doodle" id="franchise">
        <div className="lp-wrap lp-fr">
          <div className="lp-fr__copy" data-reveal>
            <span className="lp-eyebrow"><Store size={14} />Franchise</span>
            <h2 className="lp-display lp-h2">Own a Papa Veg Pizza franchise</h2>
            <p className="lp-lead">Join a 100% vegetarian pizza brand with a proven menu, an ordering app, riders and a store team. Tell us about yourself and our franchise team will get in touch.</p>
            <ul className="lp-points">
              <li><Check />Real orders from our own customer app</li>
              <li><Check />Menu, pricing and kitchen flow set up for you</li>
              <li><Check />Support from the head office team</li>
            </ul>
          </div>
          <div data-reveal style={{ "--i": 2 }}><FranchiseForm /></div>
        </div>
      </section>
  );
}
