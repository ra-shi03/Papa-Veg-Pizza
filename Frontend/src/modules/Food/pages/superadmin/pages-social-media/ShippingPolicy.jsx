import { API_ENDPOINTS } from "@food/api/config"
import PolicyEditor from "./PolicyEditor"

export default function ShippingPolicy() {
  return <PolicyEditor name="Shipping Policy" endpoint={API_ENDPOINTS.ADMIN.SHIPPING} />
}
