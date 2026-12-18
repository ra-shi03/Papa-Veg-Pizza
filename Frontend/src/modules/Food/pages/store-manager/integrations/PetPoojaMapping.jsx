import { ArrowLeftRight } from "lucide-react"
import PetPoojaItemMapping from "./PetPoojaItemMapping"
import { Header, Loading, NotConnected, usePetPooja } from "./petPoojaShared"

// Pet Pooja > Item mapping: which Pet Pooja item each of our items, sizes and add-ons is.
export default function PetPoojaMapping() {
  const { s, loading } = usePetPooja()
  if (loading && !s) return <Loading />
  if (!s) return <div className="p-6 text-xs text-zinc-500">Pet Pooja settings could not be loaded.</div>
  return (
    <div className="p-4 md:p-6 space-y-5 max-w-2xl">
      <Header icon={ArrowLeftRight} title="Pet Pooja item mapping" text="Match each of your items, sizes and add-ons to the item in Pet Pooja. Orders are sent with Pet Pooja's own item IDs." />
      {s.setupComplete ? <PetPoojaItemMapping /> : <NotConnected />}
    </div>
  )
}
