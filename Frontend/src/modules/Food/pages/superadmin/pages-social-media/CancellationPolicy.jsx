import { API_ENDPOINTS } from "@food/api/config"
import PolicyEditor from "./PolicyEditor"

export default function CancellationPolicy() {
  return <PolicyEditor name="Cancellation Policy" endpoint={API_ENDPOINTS.ADMIN.CANCELLATION} />
}
