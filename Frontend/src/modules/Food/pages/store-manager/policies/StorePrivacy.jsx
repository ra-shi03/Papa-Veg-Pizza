import { Lock } from "lucide-react"
import PolicyPage from "@food/components/PolicyPage"

// Privacy Policy for stores: the text the super admin publishes (Pages & Social Media > Privacy Policy > Store).
export default function StorePrivacy() {
  return <PolicyPage load="privacy" pageKey="privacy_store" fallbackTitle="Privacy Policy" icon={Lock} testId="store-privacy" />
}
