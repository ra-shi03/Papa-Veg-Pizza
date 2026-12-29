import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import apiClient from "@/services/api/axios";
import { INV, throwApiError } from "./inventoryApi";

const get = async (url) => {
  try {
    return (await apiClient.get(url)).data?.data || [];
  } catch (err) {
    throwApiError(err);
  }
};

export const useRecipes = () => useQuery({ queryKey: ["recipes"], queryFn: () => get(`${INV}/recipes`) });

/** The store's ingredients to pick from: [{ _id, name, unit }] */
export const useRecipeIngredients = () => useQuery({ queryKey: ["recipe-ingredients"], queryFn: () => get(`${INV}/ingredients`) });

/** What the store sells: [{ name, sizes: ["Medium"] }] */
export const useRecipeProducts = () => useQuery({
  queryKey: ["recipe-products"],
  queryFn: async () => (await get("/food/products/public")).map((p) => ({ name: p.name, sizes: (p.sizes || []).map((s) => s.size).filter(Boolean) })),
  staleTime: 300000,
});

const useRecipeMutation = (mutate, done) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars) => {
      try {
        return (await mutate(vars)).data;
      } catch (err) {
        throwApiError(err);
      }
    },
    onSuccess: () => {
      toast.success(done);
      queryClient.invalidateQueries({ queryKey: ["recipes"] });
    },
    onError: (err) => toast.error(err.message || "Could not save the recipe"),
  });
};

export const useSaveRecipe = () => useRecipeMutation(
  ({ _id, ...body }) => (_id ? apiClient.put(`${INV}/recipes/${_id}`, body) : apiClient.post(`${INV}/recipes`, body)),
  "Recipe saved",
);
export const useDeleteRecipe = () => useRecipeMutation((id) => apiClient.delete(`${INV}/recipes/${id}`), "Recipe deleted");
