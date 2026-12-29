import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import apiClient from "@/services/api/axios"

const URL = "/food/store/menu-stock"
const KEY = ["menu-stock"]
const messageOf = (err, fallback) => err?.response?.data?.message || err?.response?.data?.error || fallback

/** Everything on this store's menu and what is out of stock. Read again every minute, so a product that is back shows as on. */
export const useMenuStock = () => useQuery({
  queryKey: KEY,
  queryFn: async () => (await apiClient.get(URL)).data?.data || { items: [], outCount: 0 },
  refetchInterval: 60000,
})

/** mutate({ productId, inStock, back: "2h" | "tomorrow" | "manual" }) */
export const useSetMenuStock = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ productId, ...body }) => (await apiClient.patch(`${URL}/${productId}`, body)).data,
    onSuccess: (res) => {
      toast.success(res?.message || "Saved")
      return queryClient.invalidateQueries({ queryKey: KEY })
    },
    onError: (err) => toast.error(messageOf(err, "Could not change the menu stock")),
  })
}
