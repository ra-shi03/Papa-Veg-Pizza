import { Truck } from "lucide-react"
import LegalReader from "@food/components/user/LegalReader"
import { API_ENDPOINTS } from "@food/api/config"
import { parseLegalSections } from "@food/constants/termsData"

// The shipping policy comes from the super admin (Pages & Social Media > Shipping Policy).
export default function Shipping() {
  return (
    <LegalReader
      endpoint={API_ENDPOINTS.ADMIN.SHIPPING_PUBLIC}
      parse={(content) => parseLegalSections(content, "Overview")}
      defaultTitle="Shipping Policy"
      headerTitle="Shipping Policy"
      tagline="Delivery areas, time and charges"
      icon={Truck}
      noun="shipping policy"
      searchPlaceholder="Search the policy (e.g. delivery code)"
      helpText="Problem with a delivery?"
    />
  )
}
