import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import apiClient from "@/services/api/axios";
import { INV, throwApiError } from "./inventoryApi";

// Adds an ingredient, or (with an _id) changes its levels and details. The stock itself only moves with Update Stock.
export function useSaveIngredient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ _id, ...body }) => {
      try {
        const res = _id ? await apiClient.patch(`${INV}/${_id}`, body) : await apiClient.post(INV, body);
        return res.data;
      } catch (err) {
        throwApiError(err);
      }
    },
    onSuccess: (data, { _id }) => {
      toast.success(_id ? "Ingredient updated" : "Ingredient added. Enter its first count with Update Stock.");
      ["inventory", "inventory-dashboard", "ingredient-details", "recipe-ingredients"].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
    },
    onError: (err) => toast.error(err.message || "Could not save the ingredient"),
  });
}
