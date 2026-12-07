import { Check } from "lucide-react"

type Props = { name: string; price: string; highlighted?: boolean }

const features = ["Unlimited projects", "Priority support", "Custom domains", "Analytics"]

export function PricingCard({ name, price, highlighted }: Props) {
  return (
    <div
      className={
        highlighted
          ? "rounded-2xl border-2 border-indigo-500 bg-indigo-50 p-[28px] shadow-lg"
          : "rounded-2xl border border-gray-200 bg-white p-[28px]"
      }
    >
      <h3 className="text-lg font-semibold text-gray-900">{name}</h3>
      <p className="mt-2 text-[40px] font-bold" style={{ color: "#4f46e5" }}>
        {price}
        <span className="text-[14px] font-normal text-gray-500">/mo</span>
      </p>
      <ul className="mt-6 space-y-[10px]">
        {features.map((f) => (
          <li key={f} className="flex items-center gap-2 text-sm text-gray-600">
            <Check className="h-4 w-4 text-green-500" />
            {f}
          </li>
        ))}
      </ul>
      <button
        className={
          highlighted
            ? "mt-8 w-full rounded-lg bg-indigo-600 py-[11px] text-white hover:bg-indigo-700"
            : "mt-8 w-full rounded-lg bg-gray-100 py-[11px] text-gray-900 hover:bg-gray-200"
        }
      >
        Choose {name}
      </button>
    </div>
  )
}
