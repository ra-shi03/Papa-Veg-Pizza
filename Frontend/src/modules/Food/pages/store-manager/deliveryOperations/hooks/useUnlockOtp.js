import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import apiClient from "@/services/api/axios";

// Gives the rider five more tries at the customer's delivery OTP after too many wrong ones.
export default function useUnlockOtp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ _id }) => (await apiClient.post(`/store/orders/${_id}/reset-drop-otp`)).data,
    onSuccess: (_, { orderId }) => {
      toast.success(`OTP unlocked for order ${orderId}. The rider can try again.`);
      queryClient.invalidateQueries({ queryKey: ["live-deliveries"] });
    },
    onError: (err) => toast.error(err?.response?.data?.message || err?.response?.data?.error || "Could not unlock the OTP"),
  });
}
