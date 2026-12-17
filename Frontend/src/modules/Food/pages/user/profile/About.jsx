import { Link } from "react-router-dom"
import { useState, useEffect } from "react"
import { ArrowLeft, ArrowRight, Heart, Users, Shield, Clock, Star, Award, FileText, Lock, Receipt, Truck, XCircle, Phone, Mail, MessageCircle, Headphones, Leaf, Globe } from "lucide-react"
import { motion } from "framer-motion"
import AnimatedPage from "@food/components/user/AnimatedPage"
import api from "@food/api"
import { API_ENDPOINTS } from "@food/api/config"
import { useCompanyName } from "@food/hooks/useCompanyName"
import { getCachedSettings, loadBusinessSettings } from "@food/utils/businessSettings"

// About Us: everything here comes from the super admin panel (Pages & Social Media > About Us for the text and
// feature cards, Business Setup for the logo and the contact details), so nothing on this page is hard coded.

const iconMap = { Heart, Users, Shield, Clock, Star, Award }

const LEGAL_LINKS = [
  { to: "/user/profile/terms", label: "Terms and Conditions", hint: "Rules for using the app", icon: FileText },
  { to: "/user/profile/privacy", label: "Privacy Policy", hint: "How we protect your data", icon: Lock },
  { to: "/user/profile/refund", label: "Refund Policy", hint: "When and how you get money back", icon: Receipt },
  { to: "/user/profile/shipping", label: "Shipping Policy", hint: "Delivery areas, time and charges", icon: Truck },
  { to: "/user/profile/cancellation", label: "Cancellation Policy", hint: "Cancelling an order", icon: XCircle },
]

const digitsOnly = (v) => String(v || "").replace(/\D/g, "")
const fadeUp = (delay = 0) => ({ initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.4 } })

function Skeleton() {
  return (
    <div className="animate-pulse space-y-5">
      <div className="h-64 rounded-3xl bg-gray-200 dark:bg-gray-800" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 rounded-2xl bg-gray-200 dark:bg-gray-800" />)}
      </div>
      <div className="h-40 rounded-2xl bg-gray-200 dark:bg-gray-800" />
    </div>
  )
}

export default function About() {
  const companyName = useCompanyName()
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [logoBroken, setLogoBroken] = useState(false)
  const [settings, setSettings] = useState(() => getCachedSettings() || {})
  const [aboutData, setAboutData] = useState({ appName: "", version: "", description: "", logo: "", features: [], stats: [] })

  useEffect(() => {
    let alive = true
    api.get(API_ENDPOINTS.ADMIN.ABOUT_PUBLIC)
      .then((res) => { if (alive && res?.data?.success) setAboutData((prev) => ({ ...prev, ...(res.data.data || {}) })) })
      .catch(() => alive && setFailed(true))
      .finally(() => alive && setLoading(false))
    loadBusinessSettings().then((s) => alive && s && setSettings(s)).catch(() => {})
    const onUpdate = () => setSettings(getCachedSettings() || {})
    window.addEventListener("businessSettingsUpdated", onUpdate)
    return () => { alive = false; window.removeEventListener("businessSettingsUpdated", onUpdate) }
  }, [])

  const name = aboutData.appName || companyName || "About"
  // The logo uploaded on the About page first, then the company logo from Business Setup
  const logo = aboutData.logo || settings?.logo?.url || ""
  const features = Array.isArray(aboutData.features) ? [...aboutData.features].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : []
  const stats = Array.isArray(aboutData.stats) ? aboutData.stats.filter((s) => s && (s.value || s.label)) : []

  const contacts = [
    settings.supportPhone && { icon: Phone, label: "Call us", value: settings.supportPhone, href: `tel:${String(settings.supportPhone).replace(/[^\d+]/g, "")}` },
    settings.supportEmail && { icon: Mail, label: "Email us", value: settings.supportEmail, href: `mailto:${settings.supportEmail}` },
    settings.whatsappNumber && { icon: MessageCircle, label: "WhatsApp", value: settings.whatsappNumber, href: `https://wa.me/${digitsOnly(settings.whatsappNumber)}` },
    settings.website && { icon: Globe, label: "Website", value: settings.website.replace(/^https?:\/\//, ""), href: settings.website },
  ].filter(Boolean)

  const card = "bg-white dark:bg-[#1a1a1a] rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm"

  return (
    <AnimatedPage className="min-h-screen bg-gradient-to-b from-gray-50 to-white dark:from-[#0a0a0a] dark:to-[#1a1a1a]">
      <div className="max-w-4xl mx-auto px-4 md:px-6 lg:px-8 py-5 md:py-8 pb-12">
        <div className="flex items-center gap-3 mb-5">
          <Link to="/user/account/profile-details" aria-label="Back" className="h-10 w-10 rounded-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center shadow-sm active:scale-95 transition">
            <ArrowLeft className="h-5 w-5 text-gray-900 dark:text-white" />
          </Link>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">About Us</h1>
        </div>

        {loading ? (
          <Skeleton />
        ) : (
          <div className="space-y-5">
            {/* Hero */}
            <motion.div {...fadeUp(0)} className="relative overflow-hidden rounded-3xl text-white shadow-lg" style={{ background: "linear-gradient(135deg, var(--primary), color-mix(in srgb, var(--primary) 65%, #000))" }}>
              <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
              <div className="absolute -left-10 -bottom-20 h-52 w-52 rounded-full bg-white/5" />
              <div className="relative px-6 py-8 md:py-10 flex flex-col items-center text-center">
                <div className="h-24 w-24 md:h-28 md:w-28 rounded-full bg-white shadow-xl flex items-center justify-center overflow-hidden">
                  {logo && !logoBroken ? (
                    <img src={logo} alt={`${name} logo`} className="h-full w-full object-contain p-2" onError={() => setLogoBroken(true)} />
                  ) : (
                    <span className="text-4xl font-extrabold text-[var(--primary)]">{String(name).trim().charAt(0).toUpperCase() || "P"}</span>
                  )}
                </div>
                <h2 className="mt-4 text-3xl md:text-4xl font-extrabold tracking-tight">{name}</h2>
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur">
                  <Leaf className="h-3.5 w-3.5" /> 100% Vegetarian
                  {aboutData.version ? <span className="opacity-70">· v{aboutData.version}</span> : null}
                </span>
                {aboutData.description ? (
                  <p className="mt-4 max-w-2xl text-sm md:text-base leading-relaxed text-white/90">{aboutData.description}</p>
                ) : (
                  <p className="mt-4 max-w-2xl text-sm text-white/80">{failed ? "We could not load this page. Please check your connection and try again." : "Our story will appear here soon."}</p>
                )}
              </div>
            </motion.div>

            {/* Stats */}
            {stats.length > 0 && (
              <motion.div {...fadeUp(0.1)} className={`${card} grid divide-x divide-gray-100 dark:divide-gray-800 py-4`} style={{ gridTemplateColumns: `repeat(${Math.min(stats.length, 4)}, minmax(0, 1fr))` }}>
                {stats.slice(0, 4).map((s, i) => (
                  <div key={i} className="text-center px-2">
                    <div className="text-xl md:text-2xl font-extrabold text-[var(--primary)]">{s.value}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{s.label}</div>
                  </div>
                ))}
              </motion.div>
            )}

            {/* Features */}
            {features.length > 0 && (
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-3">Why {name}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                  {features.map((feature, index) => {
                    const Icon = iconMap[feature.icon] || Heart
                    return (
                      <motion.div key={index} {...fadeUp(0.15 + index * 0.06)} className={`${card} p-4 md:p-5 flex items-start gap-4`}>
                        <div className={`${feature.bgColor || "bg-orange-100"} rounded-xl p-3 shrink-0`}>
                          <Icon className={`h-6 w-6 ${feature.color || "text-orange-600"}`} />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-base font-semibold text-gray-900 dark:text-white">{feature.title}</h4>
                          <p className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-gray-400">{feature.description}</p>
                        </div>
                      </motion.div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Contact */}
            <motion.div {...fadeUp(0.3)} className={`${card} p-5`}>
              <div className="flex items-center gap-3 mb-4">
                <div className="rounded-xl bg-[var(--primary)]/10 p-2.5"><Headphones className="h-5 w-5 text-[var(--primary)]" /></div>
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">Need help or have a question?</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{settings.supportHours || "We are happy to help"}</p>
                </div>
              </div>
              {contacts.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {contacts.map(({ icon: Icon, label, value, href }) => (
                    <a key={label} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer"
                      className="flex items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-700 p-3 hover:border-[var(--primary)] hover:bg-[var(--primary)]/5 transition-colors">
                      <Icon className="h-5 w-5 text-[var(--primary)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs text-gray-500 dark:text-gray-400">{label}</div>
                        <div className="text-sm font-semibold text-gray-900 dark:text-white truncate">{value}</div>
                      </div>
                    </a>
                  ))}
                </div>
              )}
              <Link to="/user/help" className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-[var(--primary)] py-3 text-sm font-semibold text-white active:scale-[0.99] transition">
                Open Help and Support <ArrowRight className="h-4 w-4" />
              </Link>
            </motion.div>

            {/* Policies */}
            <motion.div {...fadeUp(0.35)} className={`${card} p-2`}>
              <h3 className="px-3 pt-3 pb-1 text-base font-bold text-gray-900 dark:text-white">Legal information</h3>
              {LEGAL_LINKS.map(({ to, label, hint, icon: Icon }) => (
                <Link key={to} to={to} className="flex items-center gap-3 rounded-xl p-3 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors group">
                  <div className="rounded-lg bg-gray-100 dark:bg-gray-800 p-2 group-hover:bg-[var(--primary)]/10 transition-colors">
                    <Icon className="h-5 w-5 text-gray-600 dark:text-gray-400 group-hover:text-[var(--primary)]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-gray-900 dark:text-white">{label}</div>
                    <div className="text-xs text-gray-500">{hint}</div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-gray-400 group-hover:text-[var(--primary)] transition-colors" />
                </Link>
              ))}
            </motion.div>

            <p className="text-center text-xs text-gray-500 pt-2">&copy; {new Date().getFullYear()} {companyName}. All rights reserved.</p>
          </div>
        )}
      </div>
    </AnimatedPage>
  )
}
