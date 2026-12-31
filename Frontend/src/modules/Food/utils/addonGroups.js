// The customize popup shows one section per add-on type: the type name from Super Admin > Add-ons is the heading,
// and the types' Sort Order there is the order of the sections.
import { useEffect, useState } from "react"
import apiClient from "@/services/api/axios"

export function useAddonTypes() {
  const [types, setTypes] = useState([])
  useEffect(() => {
    apiClient.get("/food/admin/addon-types/public")
      .then((res) => setTypes(res?.data?.data || []))
      .catch(() => {}) // sections still show, in the order the add-ons come
  }, [])
  return types
}

export function groupByType(addons = [], types = []) {
  const rank = (type) => {
    const t = String(type).toLowerCase()
    const i = types.findIndex((x) => x.name.toLowerCase() === t || x.slug === t)
    return i === -1 ? types.length : i
  }
  const groups = new Map()
  addons.forEach((a) => {
    const type = a.type || "Extras"
    if (!groups.has(type)) groups.set(type, [])
    groups.get(type).push(a)
  })
  return [...groups].sort(([a], [b]) => rank(a) - rank(b))
}
