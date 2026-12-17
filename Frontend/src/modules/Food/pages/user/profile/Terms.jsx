import { FileText } from "lucide-react";
import LegalReader from "@food/components/user/LegalReader";
import { API_ENDPOINTS } from "@food/api/config";
import { parseTermsSections } from "@food/constants/termsData";

// The terms come from the super admin (Pages & Social Media > Terms & Conditions > Customer).
export default function Terms() {
  return (
    <LegalReader
      endpoint={API_ENDPOINTS.ADMIN.TERMS_PUBLIC}
      parse={parseTermsSections}
      defaultTitle="Terms & Conditions"
      headerTitle="Terms & Conditions"
      tagline="Please read before you order"
      icon={FileText}
      noun="terms"
      searchPlaceholder="Search the terms (e.g. refund, delivery, OTP)"
      helpText="Have a question about these terms?"
    />
  );
}
