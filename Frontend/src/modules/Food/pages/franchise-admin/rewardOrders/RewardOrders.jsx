import React from "react";
import RewardOrdersPanel from "@food/components/rewardOrders/RewardOrdersPanel";
import { adminAPI } from "@food/api";

const fetcher = (params) => adminAPI.getRewardOrders(params).then((res) => res?.data?.data);

/** Franchise admin: reward orders of its own stores, store by store. */
export default function RewardOrders() {
  return <RewardOrdersPanel fetcher={fetcher} groupBy="store" />;
}
