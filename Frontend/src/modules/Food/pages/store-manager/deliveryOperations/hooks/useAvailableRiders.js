import { useQuery } from "@tanstack/react-query";
import apiClient from "@/services/api/axios";
import { throwApiError } from "@/services/api/apiError";


export default function useAvailableRiders() {
  return useQuery({
    queryKey: ["available-riders"],
    queryFn: async () => {
      try {
        const response = await apiClient.get("/store/delivery/available-riders");
        
        let apiItems = [];
        if (Array.isArray(response.data)) {
          apiItems = response.data;
        } else if (Array.isArray(response.data?.data)) {
          apiItems = response.data.data;
        } else if (Array.isArray(response.data?.riders)) {
          apiItems = response.data.riders;
        }

        // An empty list is a real answer ("no riders free"), never a reason to show sample riders
        return apiItems;
        
      } catch (err) {
        throwApiError(err, "Could not load riders");
      }
    },
    // who is free changes in the riders' app with no event to the store: re-read every 30 s and on returning to the tab
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
}
