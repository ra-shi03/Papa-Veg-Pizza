import { Scale } from "lucide-react"
import PolicyPage from "@food/components/PolicyPage"

// Terms & Conditions for stores: the text the super admin publishes (Pages & Social Media > Terms > Store).
export default function StoreTerms() {
  return <PolicyPage load="terms" pageKey="terms_store" fallbackTitle="Terms & Conditions" icon={Scale} testId="store-terms" />
}
