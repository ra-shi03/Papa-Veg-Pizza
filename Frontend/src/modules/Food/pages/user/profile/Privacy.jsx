import { Lock } from "lucide-react"
import LegalReader from "@food/components/user/LegalReader"
import { API_ENDPOINTS } from "@food/api/config"
import { parseLegalSections } from "@food/constants/termsData"

// The privacy policy comes from the super admin (Pages & Social Media > Privacy Policy > Customer).
export default function Privacy() {
  return (
    <LegalReader
      endpoint={API_ENDPOINTS.ADMIN.PRIVACY_PUBLIC}
      parse={(content) => parseLegalSections(content, "Overview")}
      defaultTitle="Privacy Policy"
      headerTitle="Privacy Policy"
      tagline="How we use and protect your information"
      icon={Lock}
      noun="privacy policy"
      searchPlaceholder="Search the policy (e.g. location)"
      helpText="Questions about your data?"
    />
  )
}
