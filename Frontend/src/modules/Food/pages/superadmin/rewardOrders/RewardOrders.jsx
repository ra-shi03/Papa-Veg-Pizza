import React from "react";
import RewardOrdersPanel from "@food/components/rewardOrders/RewardOrdersPanel";
import { adminAPI } from "@food/api";

const fetcher = (params) => adminAPI.getRewardOrders(params).then((res) => res?.data?.data);

/** Super admin: reward orders of every franchise, franchise by franchise, then store by store. */
export default function RewardOrders() {
  return <RewardOrdersPanel fetcher={fetcher} groupBy="franchise" />;
}
