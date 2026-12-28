import { useState, useEffect } from "react";
import { storeSocket } from "../../api/storeOrdersApi";

// Live state of the store's socket for the "live" badge. Updates arrive as order_event / store_event on the shared
// socket, which refetches the open lists; the server sends no separate rider-location / delivery-progress events.
export default function useDeliverySocket(_trackedOrderId = null) {
  const [socketConnected, setSocketConnected] = useState(false);

  useEffect(() => {
    const socket = storeSocket();   // the store panel's one signed-in socket
    socket.on("connect", () => setSocketConnected(true));
    socket.on("disconnect", () => setSocketConnected(false));
    return () => socket.disconnect();
  }, []);

  return {
    socketConnected
  };
}
