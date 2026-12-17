import { Receipt } from "lucide-react"
import LegalReader from "@food/components/user/LegalReader"
import { API_ENDPOINTS } from "@food/api/config"
import { parseLegalSections } from "@food/constants/termsData"

// The refund policy comes from the super admin (Pages & Social Media > Refund Policy).
export default function Refund() {
  return (
    <LegalReader
      endpoint={API_ENDPOINTS.ADMIN.REFUND_PUBLIC}
      parse={(content) => parseLegalSections(content, "Overview")}
      defaultTitle="Refund Policy"
      headerTitle="Refund Policy"
      tagline="When and how you get your money back"
      icon={Receipt}
      noun="refund policy"
      searchPlaceholder="Search the policy (e.g. UPI, wallet)"
      helpText="Need a refund or have a question?"
    />
  )
}
