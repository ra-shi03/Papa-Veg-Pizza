import { XCircle } from "lucide-react"
import LegalReader from "@food/components/user/LegalReader"
import { API_ENDPOINTS } from "@food/api/config"
import { parseLegalSections } from "@food/constants/termsData"

// The cancellation policy comes from the super admin (Pages & Social Media > Cancellation Policy).
export default function Cancellation() {
  return (
    <LegalReader
      endpoint={API_ENDPOINTS.ADMIN.CANCELLATION_PUBLIC}
      parse={(content) => parseLegalSections(content, "Overview")}
      defaultTitle="Cancellation Policy"
      headerTitle="Cancellation Policy"
      tagline="How and when you can cancel an order"
      icon={XCircle}
      noun="cancellation policy"
      searchPlaceholder="Search the policy (e.g. fee, refund)"
      helpText="Need to cancel an order?"
    />
  )
}
