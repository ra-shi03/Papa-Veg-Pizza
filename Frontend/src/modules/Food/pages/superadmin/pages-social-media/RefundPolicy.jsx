import { API_ENDPOINTS } from "@food/api/config"
import PolicyEditor from "./PolicyEditor"

export default function RefundPolicy() {
  return <PolicyEditor name="Refund Policy" endpoint={API_ENDPOINTS.ADMIN.REFUND} />
}
